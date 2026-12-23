// End-to-end multiplayer test for the Cookie Crash server.
//
// Drives 3 scripted WebSocket clients through the full lifecycle:
//   create -> join x2 -> puppy propagate -> start (countdown) -> running
//   -> ctl movement -> throw (cookie broadcast) -> host disconnect
//   -> matchEnd (standings) -> lobby host migration.
//
// Run it against a live server (npm start, default port 3001):
//   node test/e2e.mjs
// Override the port with E2E_WS, e.g. E2E_WS=ws://localhost:4000.
//
// Exit code is 0 only if every assertion passes.

import WebSocket from 'ws';

const URL = process.env.E2E_WS ?? 'ws://localhost:3001';
let passed = 0, failed = 0;
const ok = (m) => { passed++; console.log('  \u2713 ' + m); };
const bad = (m) => { failed++; console.log('  \u2717 ' + m); };
const assert = (cond, m) => (cond ? ok(m) : bad(m));

// Every socket is wrapped in a buffered queue so a message that arrives in the
// gap between two awaits is never lost (which would cause false-positive
// timeouts in a naive next-message test).
function makeSock(room) {
  return new Promise((resolve, reject) => {
    const u = room ? `${URL}/?room=${room}` : `${URL}/`;
    const ws = new WebSocket(u);
    const queue = [];
    let pending = null; // { pred, resolve, reject, timer }
    ws.on('open', () => resolve({
      send: (o) => ws.send(JSON.stringify(o)),
      close: () => ws.close(),
      // Await the next message matching `pred` (served from the buffer if one
      // already matches, otherwise parked as a live waiter).
      next: (pred, label, timeoutMs = 8000) =>
        new Promise((res, rej) => {
          const idx = queue.findIndex(pred);
          if (idx !== -1) {
            const [m] = queue.splice(idx, 1);
            res(m);
            return;
          }
          pending = {
            pred,
            resolve: res,
            reject: rej,
            timer: setTimeout(() => {
              pending = null;
              rej(new Error('timeout waiting for ' + label));
            }, timeoutMs),
          };
        }),
      // Return the NEWEST buffered message matching `pred`; if none is
      // buffered yet, wait until at least one arrives, then return the newest.
      lastOf: (pred, label, timeoutMs = 8000) =>
        new Promise((res, rej) => {
          const newest = () => {
            const ms = queue.filter(pred);
            return ms.length ? ms[ms.length - 1] : null;
          };
          const m = newest();
          if (m) { res(m); return; }
          const timer = setTimeout(() => rej(new Error('timeout waiting for latest ' + label)), timeoutMs);
          const h = () => {
            const n = newest();
            if (n) { clearTimeout(timer); ws.off('message', h); res(n); }
          };
          ws.on('message', h);
        }),
    }));
    ws.on('error', (e) => reject(new Error('connection error: ' + e.message)));
    ws.on('message', (data) => {
      let m;
      try { m = JSON.parse(String(data)); } catch { return; }
      if (pending && pending.pred(m)) {
        clearTimeout(pending.timer);
        pending.resolve(m);
        pending = null;
      } else {
        queue.push(m);
      }
    });
  });
}

async function main() {
  console.log('E2E: 3-client multiplayer (' + URL + ')');

  // 1) A creates a room
  const A = await makeSock(null);
  A.send({ t: 'create', name: 'Piper' });
  const lobbyA = await A.next((m) => m.t === 'lobby', 'A lobby');
  assert(lobbyA.code && lobbyA.code.length === 3, 'A created room, code=' + lobbyA.code);
  assert(lobbyA.me === 0, 'A is slot 0 (host)');
  assert(lobbyA.players.length === 1, 'lobby has 1 player');
  const code = lobbyA.code;

  // 2) B joins by code — both A and B get a fresh 2-player lobby
  const B = await makeSock(code);
  B.send({ t: 'join', name: 'Moose' });
  const lobbyB = await B.next((m) => m.t === 'lobby' && m.players.length === 2, 'B lobby (2 players)');
  assert(lobbyB.players.length === 2, 'B joined -> 2 players');
  assert(lobbyB.me === 1, 'B is slot 1');
  assert(lobbyB.host === 0, 'host still slot 0');
  const lobbyA2 = await A.next((m) => m.t === 'lobby' && m.players.length === 2, 'A lobby (2 players)');
  assert(lobbyA2.players.length === 2, 'A sees 2 players too');

  // 3) C joins
  const C = await makeSock(code);
  C.send({ t: 'join', name: 'Sprocket' });
  const lobbyC = await C.next((m) => m.t === 'lobby' && m.players.length === 3, 'C lobby (3 players)');
  assert(lobbyC.players.length === 3, 'C joined -> 3 players');
  assert(lobbyC.me === 2, 'C is slot 2');
  const lobbyA3 = await A.next((m) => m.t === 'lobby' && m.players.length === 3, 'A lobby (3 players)');
  assert(lobbyA3.players.length === 3, 'A sees 3 players');

  // 4) puppy pick propagates
  A.send({ t: 'puppy', variant: 1 });
  const lobbyPup = await B.next((m) => m.t === 'lobby' && m.players.find((p) => p.id === 0)?.puppy === 1, 'puppy propagated');
  assert(lobbyPup.players.find((p) => p.id === 0).puppy === 1, 'puppy pick propagated to B');

  // 5) start race (only host may)
  A.send({ t: 'start', mode: 'race' });
  const cdA = await A.next((m) => m.t === 'match' && m.phase === 'countdown', 'A countdown');
  assert(cdA.phase === 'countdown', 'A in countdown');
  assert(cdA.mode === 'race', 'mode=race');
  assert(cdA.players.length === 3, 'match has 3 players');

  // 6) wait for running (3 s countdown)
  const runB = await B.next((m) => m.t === 'match' && m.phase === 'running', 'B running', 10000);
  assert(runB.phase === 'running', 'B reached running phase');

  // 7) ctl moves bodies — use A's own snapshot as the "before" baseline
  const beforeA = await A.next((m) => m.t === 'match' && m.phase === 'running', 'A running snapshot', 10000);
  const before = beforeA.players.find((p) => p.id === 0);
  for (const w of [A, B, C]) w.send({ t: 'ctl', throttle: 1, steer: 0.2, drift: false });
  await new Promise((r) => setTimeout(r, 1500));
  const moved = await A.lastOf((m) => m.t === 'match' && m.phase === 'running', 'A match after ctl', 10000);
  const p0 = moved.players.find((p) => p.id === 0);
  const dist = Math.hypot(p0.pos[0] - before.pos[0], p0.pos[2] - before.pos[2]);
  assert(dist > 0.5, `A moved after throttle (delta=${dist.toFixed(2)})`);

  // 8) throw -> cookie broadcast to all 3
  const cookieWaiters = [A, B, C].map((w) => w.next((m) => m.t === 'cookie', 'cookie', 8000));
  A.send({ t: 'throw' });
  const cookieMsgs = await Promise.all(cookieWaiters);
  assert(cookieMsgs.length === 3, 'throw broadcast cookie to all 3 clients');
  assert(cookieMsgs.every((m) => m.by === 0), 'cookie attributed to slot 0');

  // 9) matchEnd via host disconnect mid-race
  const matchEnds = [B, C].map((w) => w.next((m) => m.t === 'matchEnd', 'matchEnd', 10000));
  A.close(); // host leaves mid-match
  const me = await Promise.all(matchEnds);
  assert(me.length === 2, 'matchEnd reached remaining clients');
  assert(me.every((m) => m.reason === 'Host disconnected'), 'reason = Host disconnected');
  assert(me[0].standings.length >= 2, 'standings present');

  // 10) lobby host migration: fresh room, 2 clients, kill host in lobby
  const A2 = await makeSock(null);
  A2.send({ t: 'create', name: 'Zoe' });
  const la = await A2.next((m) => m.t === 'lobby', 'A2 lobby');
  const B2 = await makeSock(la.code);
  B2.send({ t: 'join', name: 'Kip' });
  const hostMsg = B2.next((m) => m.t === 'host', 'B2 host migration', 5000);
  A2.close(); // host leaves lobby
  const hm = await hostMsg;
  assert(hm.t === 'host', 'B2 became host after A2 left lobby');

  B.close(); B2.close(); C.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exitCode = failed === 0 ? 0 : 1;
}

main().catch((e) => {
  failed++;
  console.log('\nFATAL:', e.message);
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exitCode = 1;
});
