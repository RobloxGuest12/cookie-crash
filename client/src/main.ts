import * as THREE from 'three';
import { Net } from './net';
import { Input } from './input';
import { Sfx } from './audio';
import { buildPuppy, PuppyRig } from './puppy';
import { buildWorld, GiftWall, makePuppySilhouette, groundY } from './world';
import { CookiePool, Bursts } from './effects';
import {
  PUPPY_VARIANTS,
  BATTLE_JAR,
  LAPS,
  FromServer,
  MatchMsg,
  LobbyMsg,
  Vec3,
} from './shared/types';

type AppState = 'menu' | 'about' | 'lobby' | 'game' | 'results';

const SLOTS = 4;

// ---------- DOM ----------
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
function show(id: string) {
  $(id).classList.remove('hidden');
}
function hide(id: string) {
  $(id).classList.add('hidden');
}
function toast(msg: string) {
  const t = $('toast') as HTMLElement;
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout((t as any)._to);
  (t as any)._to = setTimeout(() => t.classList.add('hidden'), 2600);
}

// ---------- three ----------
const canvas = $('scene') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = false;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xbfe3ff);
scene.fog = new THREE.Fog(0xbfe3ff, 40, 95);

const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 200);
scene.add(new THREE.HemisphereLight(0xdfeeff, 0x8a9bb0, 0.9));
const sun = new THREE.DirectionalLight(0xfff4e0, 1.1);
sun.position.set(20, 40, 10);
scene.add(sun);

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// ---------- services ----------
const net = new Net();
const input = new Input();
const sfx = new Sfx();

const quality = () => ($('set-quality') as HTMLSelectElement).value as 'high' | 'low';
let world: { giftWalls: GiftWall[]; jar: THREE.Group } | null = null;
let cookies: CookiePool | null = null;
let bursts: Bursts | null = null;
let built = false;

function ensureWorld() {
  if (built) return;
  world = buildWorld(scene, quality());
  cookies = new CookiePool(scene);
  bursts = new Bursts(scene);
  built = true;
}

function breakWallVisual(seg: number) {
  if (!world) return;
  const w = world.giftWalls[seg];
  if (!w) return;
  // pop the gift boxes then reveal the puppy silhouette left behind
  w.group.traverse((o) => {
    if (o instanceof THREE.Mesh) o.visible = false;
  });
  if (!w.silhouette) {
    const sil = makePuppySilhouette();
    const cz = (w.zMin + w.zMax) / 2;
    sil.position.set(w.x - 0.3, groundY(w.x, cz) + 0.1, cz - (w.zMax - w.zMin) / 2 + 0.4);
    scene.add(sil);
    w.silhouette = sil;
  }
}

// ---------- player rigs ----------
interface PState {
  rig: PuppyRig | null;
  variant: number;
  // display (interpolated)
  x: number; z: number; y: number; yaw: number;
  // target (latest server)
  tx: number; tz: number; ty: number; tyaw: number;
  snap: boolean;
}
const P: PState[] = Array.from({ length: SLOTS }, () => ({
  rig: null, variant: 0, x: 0, z: 0, y: 0, yaw: 0, tx: 0, tz: 0, ty: 0, tyaw: 0, snap: true,
}));
function ensureRig(slot: number, variant: number) {
  if (!P[slot].rig || P[slot].variant !== variant) {
    if (P[slot].rig) scene.remove(P[slot].rig.group);
    P[slot].variant = variant;
    const rig = buildPuppy(variant);
    rig.setColor(slot);
    scene.add(rig.group);
    P[slot].rig = rig;
  }
  P[slot].snap = true;
}

// ---------- app state ----------
let appState: AppState = 'menu';
let mySlot = 0;
let currentMode: 'race' | 'battle' = 'race';
let lastLobby: LobbyMsg | null = null;
let standings: { id: number; score: number; time: number | null }[] = [];
let lastCountdown = -1;
let goFlash = 0;
let lastSeen: Set<number> = new Set();

function switchState(s: AppState) {
  appState = s;
  hide('screen-menu'); hide('screen-about'); hide('screen-lobby'); hide('screen-game'); hide('screen-results');
  if (s === 'menu') show('screen-menu');
  else if (s === 'about') show('screen-about');
  else if (s === 'lobby') { renderLobby(); show('screen-lobby'); }
  else if (s === 'game') show('screen-game');
  else if (s === 'results') { renderResults(); show('screen-results'); }
}

// ---------- lobby ----------
function renderLobby() {
  if (!lastLobby) return;
  const l = lastLobby;
  mySlot = l.me;
  $('lobby-code').textContent = l.code;
  const host = l.host === mySlot;
  // mode radios reflect currentMode
  for (const r of (document.getElementsByName('mode') as NodeListOf<HTMLInputElement>)) r.checked = r.value === currentMode;
  const start = $('btn-start') as HTMLElement;
  start.style.visibility = host ? 'visible' : 'hidden';
  (start as any).disabled = !host;
  // players
  const box = $('lobby-players');
  box.innerHTML = '';
  for (const p of l.players) {
    const row = document.createElement('div');
    row.className = 'player-row';
    const dot = document.createElement('span');
    dot.className = 'dot';
    dot.style.background = PUPPY_VARIANTS[p.puppy % PUPPY_VARIANTS.length].color.toString(16).padStart(6, '0');
    const name = document.createElement('span');
    name.textContent = p.name + (p.id === mySlot ? ' (you)' : '');
    row.appendChild(dot); row.appendChild(name);
    if (p.isHost) {
      const star = document.createElement('span'); star.className = 'star'; star.textContent = 'host';
      row.appendChild(star);
    }
    box.appendChild(row);
  }
}

function renderResults() {
  const meWon = standings.length && standings[0].id === mySlot;
  $('results-title').textContent =
    currentMode === 'battle' ? 'Battle Results' : 'Race Results';
  const list = $('results-list');
  list.innerHTML = '';
  const medal = ['🥇', '🥈', '🥉', '4th'];
  for (let i = 0; i < standings.length; i++) {
    const s = standings[i];
    const l = lastLobby?.players.find((p) => p.id === s.id);
    const row = document.createElement('div');
    row.className = 'result-row' + (s.id === mySlot ? ' me' : '');
    const rank = document.createElement('span'); rank.className = 'rank'; rank.textContent = medal[i] ?? `${i + 1}`;
    const who = document.createElement('span'); who.className = 'who';
    who.textContent = (l?.name ?? `Puppy ${s.id + 1}`) + (s.id === mySlot ? ' (you)' : '');
    const score = document.createElement('span'); score.className = 'score';
    let txt: string;
    if (currentMode === 'race') {
      if (s.time != null) txt = `${fmtTime(s.time)}${s.id === standings[0].id ? '' : ''}`;
      else txt = 'DNC';
    } else {
      txt = `${Math.floor(s.score / 100)} hits`;
    }
    score.textContent = txt;
    row.appendChild(rank); row.appendChild(who); row.appendChild(score);
    list.appendChild(row);
  }
  // rematch is host-only
  const host = lastLobby ? lastLobby.host === mySlot : false;
  const rematch = $('btn-rematch') as HTMLElement;
  rematch.style.visibility = host ? 'visible' : 'hidden';
  void meWon;
}

function fmtTime(t: number) {
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  const cs = Math.floor((t % 1) * 100);
  return `${m}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

// ---------- announce ----------
function announce(text: string, ms = 1400) {
  const el = $('hud-announce') as HTMLElement;
  el.textContent = text;
  el.classList.remove('flash');
  void el.offsetWidth; // restart animation
  el.classList.add('flash');
  clearTimeout((el as any)._a);
  (el as any)._a = setTimeout(() => { el.textContent = ''; }, ms);
}

// ---------- HUD ----------
function updateHUD(m: MatchMsg) {
  const pos = m.players.find((p) => p.id === mySlot);
  const isBattle = m.mode === 'battle';
  $('hud-mode').textContent = isBattle ? 'BATTLE' : 'RACE';
  const hits = $('hud-hits') as HTMLElement;
  if (isBattle) {
    hits.classList.remove('hidden');
    hits.textContent = `Hits ${liveHits}`;
    const tl = Math.max(0, m.timeLeft);
    $('hud-timer').textContent = `${Math.floor(tl / 60)}:${String(Math.floor(tl % 60)).padStart(2, '0')}`;
    hide('hud-lap');
  } else {
    hits.classList.add('hidden');
    $('hud-timer').textContent = '';
    show('hud-lap');
    if (pos) {
      const lap = Math.min(pos.lap + 1, LAPS);
      $('hud-lap').textContent = pos.finished ? 'Finished' : `Lap ${lap}/${LAPS}`;
    }
  }
  // position
  if (!isBattle && pos) {
    const score = (p: (typeof m.players)[number]) =>
      p.finished ? 1e6 : p.lap * 1000 + p.checkpoint * 100;
    const mine = score(pos);
    let rank = 1;
    for (const p of m.players) if (p.id !== mySlot && score(p) > mine) rank++;
    $('hud-position').textContent = `P${rank}/${m.players.length}`;
  } else {
    $('hud-position').textContent = `${mySlot + 1}`;
  }
}
// live client-side hit counter (server does not broadcast per-player hits in match state)
let liveHits = 0;

// ---------- match handlers ----------
function onMatch(m: MatchMsg) {
  ensureWorld();
  lastLobby = lastLobby; // keep
  currentMode = m.mode;
  lastSeen = new Set(m.players.map((p) => p.id));
  if (m.phase === 'countdown') {
    if (appState !== 'game') switchState('game');
    for (let s = 0; s < SLOTS; s++) {
      const p = m.players.find((x) => x.id === s);
      if (p) {
        ensureRig(s, puppyOf(s));
        setTarget(s, p.pos, p.yaw);
      }
      P[s].snap = true;
    }
    const cd = m.timeLeft;
    if (cd !== lastCountdown) { lastCountdown = cd; if (cd > 0) { announce(`${cd}`, 800); sfx.countdown(cd); } }
    announce(m.mode === 'battle' ? 'Battle ready!' : 'Race ready!');
  } else if (m.phase === 'running') {
    if (appState !== 'game') switchState('game');
    for (const p of m.players) {
      ensureRig(p.id, puppyOf(p.id));
      setTarget(p.id, p.pos, p.yaw);
    }
    if (goFlash === 0) { goFlash = 1; announce('GO!', 900); sfx.countdown(0); }
    if (m.winner !== null && lastWinner !== m.winner) {
      lastWinner = m.winner;
      if (m.winner === mySlot) announce('You win! 🎉');
      else announce(`Puppy ${m.winner + 1} leads!`);
    }
  }
  // hide rigs for disconnected slots
  for (let s = 0; s < SLOTS; s++) {
    const rig = P[s].rig;
    if (rig) rig.group.visible = lastSeen.has(s) && m.players.some((p) => p.id === s);
  }
  updateHUD(m);
}
let lastWinner: number | null = null;
function puppyOf(slot: number): number {
  const l = lastLobby?.players.find((p) => p.id === slot);
  return l ? l.puppy : slot % PUPPY_VARIANTS.length;
}
function setTarget(s: number, pos: Vec3, yaw: number) {
  P[s].tx = pos[0]; P[s].tz = pos[2]; P[s].ty = pos[1]; P[s].tyaw = yaw;
}

function onLobby(l: LobbyMsg) {
  lastLobby = l;
  mySlot = l.me;
  lastWinner = null;
  goFlash = 0;
  lastCountdown = -1;
  liveHits = 0;
  if (cookies) cookies.clear();
  if (world) for (const w of world.giftWalls) {
    w.group.visible = true;
    if (w.silhouette) { w.silhouette.visible = false; }
  }
  if (appState === 'results') return; // wait for a button
  switchState('lobby');
}

function onMatchEnd(m: { reason: string; standings: { id: number; score: number; time: number | null }[] }) {
  standings = m.standings.slice().sort((a, b) => b.score - a.score);
  switchState('results');
  const top = standings[0];
  if (top && top.id === mySlot) sfx.win();
  else announce(m.reason, 1600);
}

function onCookie(m: { id: number; by: number; pos: Vec3; vel: Vec3 }) {
  if (!cookies) return;
  cookies.spawn(m.id, m.by, m.pos, m.vel);
  sfx.throw();
}
function onImpact(m: { cookie: number; at: Vec3; hitPlayer: number }) {
  cookies?.kill(m.cookie);
  bursts?.ring(m.at, 0xffd93d);
  sfx.impact();
  if (m.hitPlayer === mySlot) { sfx.hitByOther(); announce('Crashed! 💥', 800); }
}
function onWall(m: { seg: number; by: number }) {
  breakWallVisual(m.seg);
  sfx.wallBreak();
  announce('Wall down! 🎁', 900);
}
function onJar(m: { by: number }) {
  if (bursts && world) bursts.ring([BATTLE_JAR.x, groundY(BATTLE_JAR.x, BATTLE_JAR.z) + 1, BATTLE_JAR.z], 0x9ad4f0);
  liveHits += m.by === mySlot ? 1 : 0;
  if (m.by === mySlot) { sfx.jar(); announce('+100 Jar!', 700); }
}
function onFinish(m: { id: number }) {
  if (m.id === mySlot) { announce('You finished! 🏁', 1400); sfx.win(); }
  else announce(`Puppy ${m.id + 1} finished!`, 1200);
}
function onErr(m: { msg: string }) { toast(m.msg); }

// ---------- net wiring ----------
net.onMsg = (msg: FromServer) => {
  switch (msg.t) {
    case 'lobby': onLobby(msg); break;
    case 'match': onMatch(msg); break;
    case 'matchEnd': onMatchEnd(msg); break;
    case 'cookie': onCookie(msg); break;
    case 'impact': onImpact(msg); break;
    case 'wall': onWall(msg); break;
    case 'jar': onJar(msg); break;
    case 'finish': onFinish(msg); break;
    case 'host': toast('You are now the host'); break;
    case 'err': onErr(msg); break;
  }
};
net.onClose = () => {
  if (appState === 'game' || appState === 'results') toast('Connection lost — reconnecting…');
};

// ---------- menu buttons ----------
const nameInput = $('menu-name') as HTMLInputElement;
function rememberName() { localStorage.setItem('cc-name', nameInput.value.trim()); }
nameInput.value = localStorage.getItem('cc-name') ?? '';

$('btn-create').addEventListener('click', () => {
  sfx.ensure(); sfx.ui(); rememberName();
  const name = nameInput.value.trim() || `Puppy`;
  hide('join-row');
  net.connect(null, name);
  switchState('lobby');
  toast('Creating room…');
});
$('btn-join').addEventListener('click', () => {
  sfx.ui();
  show('join-row');
  (nameInput.value ? null : null);
});
$('btn-join-go').addEventListener('click', () => {
  const code = ($('join-code') as HTMLInputElement).value.trim().toUpperCase();
  if (code.length < 3) { toast('Enter a room code'); return; }
  sfx.ensure(); sfx.ui(); rememberName();
  const name = nameInput.value.trim() || `Puppy`;
  net.connect(code, name);
  switchState('lobby');
});
$('btn-about').addEventListener('click', () => { sfx.ui(); switchState('about'); });
$('btn-about-back').addEventListener('click', () => { sfx.ui(); switchState('menu'); });

// settings
$('set-mute').addEventListener('change', (e) => sfx.setMuted(($('set-mute') as HTMLInputElement).checked));

// ---------- lobby buttons ----------
$('btn-leave').addEventListener('click', () => {
  sfx.ui();
  net.close();
  lastLobby = null;
  switchState('menu');
});
document.getElementsByName('mode').forEach((n) => {
  (n as HTMLInputElement).addEventListener('change', () => {
    currentMode = (document.querySelector('input[name=mode]:checked') as HTMLInputElement).value as 'race' | 'battle';
    sfx.ui();
  });
});
$('btn-start').addEventListener('click', () => {
  sfx.ui();
  net.send({ t: 'start', mode: currentMode });
});
$('btn-puppy').addEventListener('click', () => {
  sfx.ui();
  const list = $('puppy-list');
  list.innerHTML = '';
  for (let i = 0; i < PUPPY_VARIANTS.length; i++) {
    const b = document.createElement('button');
    b.className = 'puppy-opt' + (puppyOf(mySlot) === i ? ' sel' : '');
    b.style.background = '#' + PUPPY_VARIANTS[i].color.toString(16).padStart(6, '0');
    b.title = PUPPY_VARIANTS[i].name;
    b.textContent = PUPPY_VARIANTS[i].name;
    b.addEventListener('click', () => {
      net.send({ t: 'puppy', variant: i });
      sfx.ui();
      hide('puppy-picker');
    });
    list.appendChild(b);
  }
  show('puppy-picker');
});
$('btn-puppy-done').addEventListener('click', () => { sfx.ui(); hide('puppy-picker'); });

// ---------- results buttons ----------
$('btn-rematch').addEventListener('click', () => {
  sfx.ui();
  net.send({ t: 'start', mode: currentMode });
  hide('screen-results');
  switchState('game');
});
$('btn-to-lobby').addEventListener('click', () => {
  sfx.ui();
  switchState('lobby');
});

// ---------- touch controls ----------
document.querySelectorAll<HTMLElement>('.tc').forEach((btn) => {
  const k = btn.dataset.k as keyof Input['touch'] | undefined;
  if (!k) return;
  const down = (e: PointerEvent) => { e.preventDefault(); input.setTouch(k as 'gas', true); };
  const up = (e: PointerEvent) => { e.preventDefault(); input.setTouch(k as 'gas', false); };
  btn.addEventListener('pointerdown', down);
  btn.addEventListener('pointerup', up);
  btn.addEventListener('pointercancel', up);
  btn.addEventListener('pointerleave', up);
});
if (input.isTouch) document.body.classList.add('touch');

// ---------- loop ----------
let ctlAccum = 0;
const ctlInterval = 1 / 30;
let prevT = performance.now();

function sendCtl() {
  if (appState !== 'game') return;
  const st = input.getState();
  net.send({ t: 'ctl', throttle: st.throttle, steer: st.steer, drift: st.drift });
  if (st.throwQueued) { net.send({ t: 'throw' }); input.onRoll?.(); }
}

const camPos = new THREE.Vector3(0, 6, -8);
function updateCamera(dt: number) {
  const me = P[mySlot];
  if (!me.rig || !lastSeen.has(mySlot)) return;
  const fx = Math.sin(me.yaw), fz = Math.cos(me.yaw);
  const target = new THREE.Vector3(me.x - fx * 6.2, me.y + 3.0, me.z - fz * 6.2);
  camPos.lerp(target, 1 - Math.exp(-6 * dt));
  camera.position.copy(camPos);
  camera.lookAt(me.x, me.y + 1.0, me.z);
}

function stepPlayers(dt: number) {
  const k = 1 - Math.exp(-9 * dt);
  for (let s = 0; s < SLOTS; s++) {
    const p = P[s];
    if (!p.rig || !p.rig.group.visible) continue;
    if (p.snap) {
      p.x = p.tx; p.z = p.tz; p.y = p.ty; p.yaw = p.tyaw; p.snap = false;
    } else {
      p.x += (p.tx - p.x) * k;
      p.z += (p.tz - p.z) * k;
      p.y += (p.ty - p.y) * k;
      // shortest-angle yaw lerp
      let d = p.tyaw - p.yaw;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      p.yaw += d * k;
    }
    p.rig.group.position.set(p.x, p.y, p.z);
    p.rig.group.rotation.y = p.yaw;
    const speed = Math.hypot(p.tx - p.x, p.tz - p.z) / Math.max(dt, 1e-3) * 0.5 + 0.2;
    p.rig.update(dt, Math.min(speed, 6), 0, appState === 'game');
  }
}

function frame(now: number) {
  const dt = Math.min(0.05, (now - prevT) / 1000);
  prevT = now;

  ctlAccum += dt;
  while (ctlAccum >= ctlInterval) { ctlAccum -= ctlInterval; sendCtl(); }

  stepPlayers(dt);
  cookies?.update(dt, () => {});
  bursts?.update(dt);
  updateCamera(dt);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

// restore quality choice
const qualitySel = $('set-quality') as HTMLSelectElement;
const muteChk = $('set-mute') as HTMLInputElement;
qualitySel.value = localStorage.getItem('cc-quality') ?? 'low';
qualitySel.addEventListener('change', () => localStorage.setItem('cc-quality', qualitySel.value));
muteChk.checked = localStorage.getItem('cc-mute') === '1';
muteChk.addEventListener('change', () => localStorage.setItem('cc-mute', muteChk.checked ? '1' : '0'));

switchState('menu');
requestAnimationFrame(frame);
