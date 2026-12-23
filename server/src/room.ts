import type WebSocket from 'ws';
import type { Arch } from './shared/types.ts';
import {
  ARCHES,
  BATTLE_JAR,
  BATTLE_TIME,
  FINISH_LANE,
  GATES,
  GIFT_WALLS,
  LANE_RANGES,
  LAPS,
  MAX_PLAYERS,
  PUPPY_VARIANTS,
  SPAWNS,
  TREE_R,
  TREES,
  WALL_HP,
  START_X,
  groundH,
} from './shared/types.ts';

const HZ = 1 / 60;
const BCAST = 20; // broadcast every 3 ticks
const GRAV = 12;
const THROW_CD = 0.45;
const GROUND = 0.6;

function clamp(v: number, a: number, b: number) {
  return Math.max(a, Math.min(b, v));
}

function groundY(x: number, z: number) {
  return GROUND + groundH(x, z);
}
function surfaceNormal(x: number, z: number): [number, number, number] {
  const e = 0.25;
  const gx = (groundH(x + e, z) - groundH(x - e, z)) / (2 * e);
  const gz = (groundH(x, z + e) - groundH(x, z - e)) / (2 * e);
  let nx = -gx, ny = 1, nz = -gz;
  const l = Math.hypot(nx, ny, nz);
  return [nx / l, ny / l, nz / l];
}

export interface SimBody {
  x: number; z: number; y: number;
  vx: number; vz: number; vy: number;
  yaw: number;
  cp: number; lap: number; finished: boolean;
  invUntil: number; disconnected: boolean;
  hits: number; score: number; finishTime: number | null;
}

function newBody(slot: number): SimBody {
  const [sx, sz] = SPAWNS[slot % SPAWNS.length];
  return {
    x: sx, z: sz, y: groundY(sx, sz),
    vx: 0, vz: 0, vy: 0, yaw: 0,
    cp: 0, lap: 0, finished: false,
    invUntil: 0, disconnected: false,
    hits: 0, score: 0, finishTime: null,
  };
}

export class Room {
  code: string;
  hostSlot: number;
  clients: { id: string; ws: WebSocket; slot: number | null; name: string; puppy: number }[] = [];
  mode: 'race' | 'battle' = 'race';
  phase: 'lobby' | 'countdown' | 'running' = 'lobby';
  timer = 0;
  winner: number | null = null;
  bodies: SimBody[] = [newBody(0), newBody(1), newBody(2), newBody(3)];
  cookies: { id: number; by: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; born: number }[] = [];
  wallHp: number[] = GIFT_WALLS.map(() => WALL_HP);
  nextCookieId = 1;
  lastThrow = [-10, -10, -10, -10];
  now = 0;
  firstFinishAt: number | null = null;
  input: ({ throttle: number; steer: number; drift: boolean } | null)[] = [null, null, null, null];
  private bc = 0;
  private timerMs: NodeJS.Timeout;

  constructor(ws: WebSocket) {
    const alphabet = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
    this.code = Array.from({ length: 3 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
    this.hostSlot = this.addPlayer(ws, 'Host');
    this.timerMs = setInterval(() => this.tick(), HZ * 1000);
    this.timerMs.unref?.();
    this.sendLobby(); // creator learns the room code immediately
  }

  destroy() {
    clearInterval(this.timerMs);
  }

  private addPlayerRecord(ws: WebSocket, name: string) {
    let slot = this.clients.findIndex((c) => c.slot === null);
    if (slot === -1) slot = this.clients.length;
    const rec = {
      id: 'c' + Math.floor(Math.random() * 1e9),
      ws,
      slot,
      name: String(name ?? `Puppy ${slot + 1}`).slice(0, 14) || `Puppy ${slot + 1}`,
      puppy: slot % PUPPY_VARIANTS.length,
    };
    this.clients.push(rec);
    return rec;
  }

  private addPlayer(ws: WebSocket, name: string): number {
    if (this.clients.length >= MAX_PLAYERS) throw new Error('room full');
    return this.addPlayerRecord(ws, name).slot;
  }

  removeClient(ws: WebSocket) {
    const c = this.clients.find((x) => x.ws === ws);
    if (!c) return;
    const wasHost = c.slot === this.hostSlot;
    this.clients = this.clients.filter((x) => x.ws !== ws);
    if (this.phase !== 'lobby') {
      if (c.slot !== null) this.bodies[c.slot].disconnected = true;
      if (wasHost) this.finishMatch('Host disconnected', true);
      else this.broadcastState();
    } else {
      if (wasHost) {
        const next = this.clients.find((x) => x.slot !== null);
        if (next) {
          this.hostSlot = next.slot!;
          next.ws.send(JSON.stringify({ t: 'host' }));
        }
      }
      if (this.clients.length === 0) this.destroy();
      this.sendLobby();
    }
  }

  onMsg(ws: WebSocket, msg: any) {
    let c = this.clients.find((x) => x.ws === ws);
    if (!c && msg.t === 'join' && this.phase === 'lobby') {
      if (this.clients.length >= MAX_PLAYERS) throw new Error('room full');
      c = this.addPlayerRecord(ws, String(msg.name));
    }
    if (!c) return;
    switch (msg.t) {
      case 'join':
        if (this.phase === 'lobby') {
          c.name = String(msg.name ?? c.name).slice(0, 14) || c.name;
          this.sendLobby();
        }
        break;
      case 'puppy':
        if (this.phase === 'lobby') {
          c.puppy = clamp(Math.floor(msg.variant), 0, PUPPY_VARIANTS.length - 1);
          this.sendLobby();
        }
        break;
      case 'ready':
        if (this.phase === 'lobby') this.sendLobby();
        break;
      case 'start':
        if (c.slot === this.hostSlot && this.phase === 'lobby') this.startMatch(msg.mode === 'battle' ? 'battle' : 'race');
        break;
      default:
        if (this.phase === 'running') this.onSim(c, msg);
        break;
    }
  }

  private startMatch(mode: 'race' | 'battle') {
    this.mode = mode;
    this.cookies = [];
    this.wallHp = GIFT_WALLS.map(() => WALL_HP);
    for (let i = 0; i < MAX_PLAYERS; i++) this.bodies[i] = newBody(i);
    this.firstFinishAt = null;
    this.winner = null;
    this.now = 0;
    this.timer = 3;
    this.phase = 'countdown';
    this.broadcastState();
    setTimeout(() => {
      if (this.phase !== 'countdown') return;
      this.phase = 'running';
      this.timer = mode === 'battle' ? BATTLE_TIME : 0;
      this.broadcastState();
    }, 3000);
  }

  private finishMatch(reason: string, forceWinner = false) {
    if (this.phase === 'lobby') return;
    this.phase = 'lobby';
    this.cookies = [];
    const standings = this.standings();
    if (forceWinner && this.winner === null) this.winner = standings[0]?.id ?? this.hostSlot;
    this.broadcastState();
    for (const c of this.clients) c.ws.send(JSON.stringify({ t: 'matchEnd', reason, standings }));
    this.sendLobby();
  }

  standings(): { id: number; score: number; time: number | null }[] {
    const rows = this.clients
      .map((c) => c.slot!)
      .filter((s) => s !== null)
      .map((s) => {
        const b = this.bodies[s];
        let score: number;
        if (this.mode === 'race') {
          score = b.finished ? 100000 - (b.finishTime ?? 0) * 10 : b.lap * 1000 + b.cp * 100;
        } else {
          score = b.hits * 100;
        }
        return { id: s, score, time: b.finishTime, sc: score };
      });
    rows.sort((a, b) => b.sc - a.sc);
    return rows.map(({ id, score, time }) => ({ id, score, time }));
  }

  sendLobby() {
    for (const c of this.clients) c.ws.send(JSON.stringify(this.lobbyStateFor(c)));
  }

  private lobbyStateFor(c: (typeof this.clients)[number]) {
    return {
      t: 'lobby',
      code: this.code,
      host: this.hostSlot,
      me: c.slot,
      started: this.phase !== 'lobby',
      players: this.clients.map((p) => ({
        id: p.slot,
        name: p.name,
        puppy: p.puppy,
        ready: p.slot === this.hostSlot,
        isHost: p.slot === this.hostSlot,
      })),
    };
  }

  private matchState() {
    return {
      t: 'match',
      mode: this.mode,
      phase: this.phase,
      timeLeft: this.mode === 'battle' ? this.timer : 0,
      winner: this.winner,
      players: this.clients.map((c) => {
        const b = this.bodies[c.slot!];
        return {
          id: c.slot,
          pos: [b.x, b.y, b.z] as [number, number, number],
          yaw: b.yaw,
          checkpoint: b.cp,
          lap: b.lap,
          finished: b.finished,
        };
      }),
      walls: this.wallHp,
    };
  }

  broadcastState() {
    if (this.phase === 'lobby') return this.sendLobby();
    const s = this.matchState();
    for (const c of this.clients) c.ws.send(JSON.stringify(s));
  }

  private onSim(c: { id: string; ws: WebSocket; slot: number | null; name: string; puppy: number }, msg: any) {
    const slot = c.slot;
    if (slot === null) return;
    if (msg.t === 'ctl') {
      this.input[slot] = {
        throttle: clamp(Number(msg.throttle) || 0, -1, 1),
        steer: clamp(Number(msg.steer) || 0, -1, 1),
        drift: !!msg.drift,
      };
      return;
    }
    if (msg.t === 'throw') {
      const b = this.bodies[slot];
      if (b.disconnected || b.finished) return;
      if (this.now - this.lastThrow[slot] < THROW_CD) return;
      this.lastThrow[slot] = this.now;
      const fx = Math.sin(b.yaw), fz = Math.cos(b.yaw);
      const cx = b.x + fx * 1.1, cz = b.z + fz * 1.1, cy = b.y + 1.0;
      this.cookies.push({
        id: this.nextCookieId++,
        by: slot,
        x: cx, y: cy, z: cz,
        vx: fx * 15, vy: 2.0, vz: fz * 15,
        born: this.now,
      });
      for (const cl of this.clients)
        cl.ws.send(JSON.stringify({
          t: 'cookie',
          id: this.nextCookieId - 1,
          by: slot,
          pos: [cx, cy, cz],
          vel: [fx * 15, 2.0, fz * 15],
        }));
    }
  }

  private tick() {
    this.now += HZ;
    if (this.phase === 'countdown') {
      this.timer -= HZ;
      if (this.timer <= 0) {
        this.phase = 'running';
        this.timer = this.mode === 'battle' ? BATTLE_TIME : 0;
        this.broadcastState();
      }
      return;
    }
    if (this.phase !== 'running') return;

    if (this.mode === 'battle') {
      this.timer -= HZ;
      if (this.timer <= 0) {
        this.timer = 0;
        this.winner = this.standings()[0]?.id ?? this.hostSlot;
        this.finishMatch('time up');
        return;
      }
    }

    // --- players ---
    for (let i = 0; i < MAX_PLAYERS; i++) {
      const c = this.clients.find((x) => x.slot === i);
      if (!c) continue;
      const b = this.bodies[i];
      const inp = this.input[i] ?? { throttle: 0, steer: 0, drift: false };
      if (b.disconnected) { inp.throttle = 0; inp.steer = 0; }

      const fx = Math.sin(b.yaw), fz = Math.cos(b.yaw);
      let sp = b.vx * fx + b.vz * fz;
      const rx = Math.cos(b.yaw), rz = -Math.sin(b.yaw);
      let lat = b.vx * rx + b.vz * rz;
      sp += inp.throttle * 7 * HZ;
      lat *= Math.exp(-(inp.drift ? 1.2 : 4.5) * HZ);
      sp *= Math.exp(-(inp.throttle === 0 ? 1.5 : 0.35) * HZ);
      b.vx = fx * sp + rx * lat;
      b.vz = fz * sp + rz * lat;
      b.yaw += inp.steer * (inp.drift ? 2.6 : 1.8) * HZ * clamp(Math.abs(sp) / 3 + 0.4, 0.4, 1.2);

      b.vy -= GRAV * HZ;
      b.x += b.vx * HZ; b.z += b.vz * HZ; b.y += b.vy * HZ;

      // ground
      const gy = groundY(b.x, b.z) + 0.35;
      if (b.y < gy) {
        const n = surfaceNormal(b.x, b.z);
        const vn = b.vx * n[0] + b.vy * n[1] + b.vz * n[2];
        b.y = gy;
        if (vn < 0) {
          const j = -1.25 * vn;
          b.vx += n[0] * j; b.vy += n[1] * j; b.vz += n[2] * j;
        }
      }
      // trees (center hole)
      for (const [tx, tz] of TREES) {
        const dx = b.x - tx, dz = b.z - tz;
        const d2 = dx * dx + dz * dz;
        const r = TREE_R + 0.45;
        if (d2 < r * r && b.y < GROUND + 1.2) {
          const d = Math.sqrt(d2) || 1;
          b.x = tx + (dx / d) * r;
          b.z = tz + (dz / d) * r;
          b.vx *= -0.2; b.vz *= -0.2;
        }
      }
      // gift-box walls
      for (let w = 0; w < GIFT_WALLS.length; w++) {
        if (this.wallHp[w] <= 0) continue;
        const gw = GIFT_WALLS[w];
        if (b.z > gw.zMin && b.z < gw.zMax && Math.abs(b.x - gw.x) < 0.55) {
          const fromLeft = b.x < gw.x;
          b.x = gw.x + (fromLeft ? -0.55 : 0.55);
          b.vx *= -0.25;
          b.vy = Math.max(b.vy, 1.2);
        }
      }
      // arch bars (only when high enough - the bar spans the lane, gap is open)
      for (const a of ARCHES) {
        if (!a.bar) continue;
        let inSpan = false;
        if (a.x !== undefined) inSpan = Math.abs(b.x - a.x) < 0.4 && b.z >= a.zMin! && b.z <= a.zMax!;
        else inSpan = Math.abs(b.z - a.z!) < 0.4 && b.x >= a.xMin! && b.x <= a.xMax!;
        if (!inSpan) continue;
        if (a.gapZ && b.z >= a.gapZ[0] && b.z <= a.gapZ[1]) continue;
        if (a.gapX && b.x >= a.gapX[0] && b.x <= a.gapX[1]) continue;
        const by = groundY(b.x, b.z) + 2.2;
        if (b.y >= by - 0.6 && b.vy <= 0.5) {
          if (a.x !== undefined) {
            const near = a.gapZ ? (Math.abs(b.z - a.gapZ[0]) < Math.abs(b.z - a.gapZ[1]) ? a.gapZ[0] : a.gapZ[1]) : 0;
            b.z = near + (b.z < near ? 0.7 : -0.7);
          } else {
            const near = a.gapX ? (Math.abs(b.x - a.gapX[0]) < Math.abs(b.x - a.gapX[1]) ? a.gapX[0] : a.gapX[1]) : 0;
            b.x = near + (b.x < near ? 0.7 : -0.7);
          }
        }
      }

      // race progress
      if (this.mode === 'race' && !b.finished) {
        this.raceProgress(b, i);
      }

      // end race when settled
      if (this.mode === 'race' && this.firstFinishAt !== null) {
        const settled = this.clients.every(
          (x) => this.bodies[x.slot!].finished || this.now - this.firstFinishAt! > 20,
        );
        if (settled) this.finishMatch('race done');
      }
    }

    // --- cookies ---
    for (let i = this.cookies.length - 1; i >= 0; i--) {
      const ck = this.cookies[i];
      ck.vy -= GRAV * 0.8 * HZ;
      ck.x += ck.vx * HZ; ck.y += ck.vy * HZ; ck.z += ck.vz * HZ;
      let dead = false;
      const gy = groundY(ck.x, ck.z) + 0.12;
      if (ck.y <= gy && ck.vy < 0) {
        ck.y = gy;
        ck.vy = -ck.vy * 0.55;
        ck.vx *= 0.8; ck.vz *= 0.8;
        if (Math.abs(ck.vy) < 0.4) ck.vy = 0;
        if (Math.abs(ck.vx) + Math.abs(ck.vz) < 0.3) dead = this.now - ck.born > 2;
      }
      // gift-box walls
      for (let w = 0; w < GIFT_WALLS.length; w++) {
        if (this.wallHp[w] <= 0) continue;
        const gw = GIFT_WALLS[w];
        if (Math.abs(ck.x - gw.x) < 0.45 && ck.z > gw.zMin - 0.2 && ck.z < gw.zMax + 0.2) {
          this.wallHp[w] -= 0.5;
          const broke = this.wallHp[w] <= 0;
          ck.x = gw.x + (ck.vx > 0 ? -0.6 : 0.6);
          ck.vx *= -0.35;
          dead = !broke;
          if (broke) for (const cl of this.clients) cl.ws.send(JSON.stringify({ t: 'wall', seg: w, by: ck.by }));
          break;
        }
      }
      // players
      if (!dead) {
        for (let p = 0; p < MAX_PLAYERS; p++) {
          const c = this.clients.find((x) => x.slot === p);
          if (!c || p === ck.by) continue;
          const b = this.bodies[p];
          const dx = b.x - ck.x, dz = b.z - ck.z;
          if (dx * dx + dz * dz < 0.72 * 0.72 && Math.abs(ck.y - (b.y + 0.5)) < 1.4 && this.now > b.invUntil) {
            const len = Math.hypot(ck.vx, ck.vz) || 1;
            b.vx += (ck.vx / len) * 6.5 + (Math.random() - 0.5);
            b.vz += (ck.vz / len) * 6.5 + (Math.random() - 0.5);
            b.vy = 5.5;
            b.yaw += (Math.random() - 0.5) * 1.2;
            b.invUntil = this.now + 1.4;
            const hitter = this.bodies[ck.by];
            hitter.hits++;
            hitter.score += 100;
            b.score = Math.max(-1000, b.score - 25);
            dead = true;
            for (const cl of this.clients)
              cl.ws.send(JSON.stringify({ t: 'impact', cookie: ck.id, at: [ck.x, ck.y, ck.z], hitPlayer: p }));
            for (const cl of this.clients)
              cl.ws.send(JSON.stringify({ t: 'hit', by: ck.by, target: p }));
            break;
          }
        }
      }
      // battle jar
      if (!dead && this.mode === 'battle') {
        const dx = ck.x - BATTLE_JAR.x, dz = ck.z - BATTLE_JAR.z;
        if (dx * dx + dz * dz < BATTLE_JAR.r * BATTLE_JAR.r && ck.y < GROUND + 1.6) {
          const shooter = this.bodies[ck.by];
          shooter.hits++;
          shooter.score += 100;
          dead = true;
          for (const cl of this.clients) cl.ws.send(JSON.stringify({ t: 'jar', by: ck.by }));
        }
      }
      // out of world
      if (ck.x < -14 || ck.x > 54 || ck.z < -6 || ck.z > 12) dead = true;
      if (this.now - ck.born > 4.5) dead = true;
      if (dead) this.cookies.splice(i, 1);
    }

    this.bc++;
    if (this.bc % BCAST === 0) this.broadcastState();
  }

  private gateHit(b: SimBody, g: typeof GATES[number]): boolean {
    let pos = false;
    if (g.kind === 'x>') pos = b.x >= g.value;
    else if (g.kind === 'x<') pos = b.x <= g.value;
    else if (g.kind === 'z>') pos = b.z >= g.value;
    else pos = b.z <= g.value;
    if (!pos) return false;
    // must be inside the correct lane band
    if (g.lane === 'ax') { const l = LANE_RANGES.ax; return b.z >= l.zMin - 0.3 && b.z <= l.zMax + 0.3; }
    if (g.lane === 'bx') { const l = LANE_RANGES.bx; return b.z >= l.zMin - 0.3 && b.z <= l.zMax + 0.3; }
    if (g.lane === 'east') { const l = LANE_RANGES.east; return b.x >= l.xMin - 0.3 && b.x <= l.xMax + 0.3; }
    const l = LANE_RANGES.west; return b.x >= l.xMin - 0.3 && b.x <= l.xMax + 0.3;
  }

  private raceProgress(b: SimBody, slot: number) {
    // advance through checkpoints in order
    while (b.cp < GATES.length && this.gateHit(b, GATES[b.cp])) b.cp++;
    // finish-line crossing with all checkpoints
    if (b.cp >= GATES.length && b.x >= START_X && b.z >= FINISH_LANE.zMin - 0.3 && b.z <= FINISH_LANE.zMax + 0.3) {
      b.cp = 0;
      b.lap++;
      if (b.lap >= LAPS) {
        b.finished = true;
        b.finishTime = this.now;
        if (this.firstFinishAt === null) {
          this.firstFinishAt = this.now;
          this.winner = slot;
          for (const cl of this.clients) cl.ws.send(JSON.stringify({ t: 'finish', id: slot }));
        }
      }
    }
    // anti-cheese: rewind checkpoints if body was flung past the previous gate
    if (b.cp > 0) {
      const prev = GATES[b.cp - 1];
      const violated =
        (prev.kind === 'x>' && b.x < prev.value - 2.5) ||
        (prev.kind === 'x<' && b.x > prev.value + 2.5) ||
        (prev.kind === 'z>' && b.z < prev.value - 2.5) ||
        (prev.kind === 'z<' && b.z > prev.value + 2.5);
      if (violated) b.cp--;
    }
  }
}
