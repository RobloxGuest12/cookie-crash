// Shared world + protocol types. Keep in sync with server/src/shared/types.ts.
// (Imported by both the client and, via path alias, the server.)

export type Vec3 = [number, number, number];

export const MAX_PLAYERS = 4;
export const PUPPY_VARIANTS = [
  { name: 'Biscuit', color: 0xf4a460 },
  { name: 'Minty', color: 0x7ec8e3 },
  { name: 'Peach', color: 0xff8fab },
  { name: 'Miso', color: 0xb5e48c },
] as const;
export const PLAYER_COLORS = [0xffb703, 0x86c56c, 0x98d8f0, 0xf98484];

export const LAPS = 3;
export const BATTLE_TIME = 120;

export const START_X = 4;

export interface GateDef {
  kind: 'x>' | 'x<' | 'z>' | 'z<';
  value: number;
  lane: 'ax' | 'bx' | 'east' | 'west';
}
export const GATES: GateDef[] = [
  { kind: 'x>', value: 16, lane: 'ax' },
  { kind: 'z>', value: 4.6, lane: 'east' },
  { kind: 'x<', value: 16, lane: 'bx' },
  { kind: 'z<', value: 4.2, lane: 'west' },
];
export const LANE_RANGES = {
  ax: { zMin: -2.6, zMax: 0.6 },
  bx: { zMin: 4.4, zMax: 8.6 },
  east: { xMin: 42, xMax: 50 },
  west: { xMin: -10, xMax: -2 },
};
export const FINISH_LANE = { zMin: -2.6, zMax: 0.6 };

export interface Arch {
  x?: number; z?: number;
  zMin?: number; zMax?: number;
  xMin?: number; xMax?: number;
  gapZ?: [number, number] | null;
  gapX?: [number, number] | null;
  bar: boolean;
}
export const ARCHES: Arch[] = [
  { x: 16, zMin: -2.6, zMax: 0.6, gapZ: [-1.6, -0.4], bar: true },
  { z: 4.6, xMin: 42, xMax: 50, gapX: [44.8, 46.0], bar: true },
  { x: 16, zMin: 4.4, zMax: 8.6, gapZ: [5.4, 6.6], bar: true },
  { z: 4.2, xMin: -10, xMax: -2, gapX: [-6.6, -5.4], bar: true },
  { x: START_X, zMin: -2.6, zMax: 0.6, gapZ: null, bar: false },
];
export const BAR_BOTTOM = 2.2;

export const GIFT_WALLS = [
  { x: 16, zMin: -2.6, zMax: 0.6 },
  { x: 22, zMin: 4.4, zMax: 8.6 },
];
export const WALL_HP = 2;

export const TREES: [number, number][] = [
  [6, 1.5], [14, 3.4], [26, 1.2], [34, 3.2], [20, 2.5], [30, 2.4],
];
export const TREE_R = 0.5;

export const BATTLE_JAR = { x: 20, z: 2.5, r: 1.0 };

export const SPAWNS: [number, number][] = [
  [1.5, -2.0], [0.5, -1.3], [1.5, -0.6], [0.5, 0.1],
];

export function bankH(z: number): number {
  const t = clamp01((z - 8.8) / (10.5 - 8.8));
  return 1.1 * t * t * (3 - 2 * t);
}
export function rampH(x: number): number {
  const t = clamp01((x - 48) / (50 - 48));
  return 0.8 * t * t * (3 - 2 * t);
}
export function groundH(x: number, z: number): number {
  return bankH(z) + rampH(x);
}
function clamp01(t: number) {
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

// ---- messages ----
export interface CtlMsg { t: 'ctl'; throttle: number; steer: number; drift: boolean }
export interface ThrowMsg { t: 'throw' }
export interface JoinMsg { t: 'join'; name: string }
export interface CreateMsg { t: 'create' }
export type ToServer = CtlMsg | ThrowMsg | JoinMsg | CreateMsg | { t: 'puppy'; variant: number } | { t: 'start'; mode: 'race' | 'battle' };

export interface LobbyMsg {
  t: 'lobby';
  code: string;
  host: number;
  me: number;
  started: boolean;
  players: { id: number; name: string; puppy: number; ready: boolean; isHost: boolean }[];
}
export interface MatchMsg {
  t: 'match';
  mode: 'race' | 'battle';
  phase: 'countdown' | 'running' | 'lobby';
  timeLeft: number;
  winner: number | null;
  players: { id: number; pos: Vec3; yaw: number; checkpoint: number; lap: number; finished: boolean }[];
  walls: number[];
}
export interface CookieMsg { t: 'cookie'; id: number; by: number; pos: Vec3; vel: Vec3 }
export interface ImpactMsg { t: 'impact'; cookie: number; at: Vec3; hitPlayer: number }
export interface WallMsg { t: 'wall'; seg: number; by: number }
export interface JarMsg { t: 'jar'; by: number }
export interface HitMsg { t: 'hit'; by: number; target: number }
export interface FinishMsg { t: 'finish'; id: number }
export interface MatchEndMsg { t: 'matchEnd'; reason: string; standings: { id: number; score: number; time: number | null }[] }
export interface HostMsg { t: 'host' }
export interface ErrMsg { t: 'err'; msg: string }
export type FromServer =
  | LobbyMsg | MatchMsg | CookieMsg | ImpactMsg | WallMsg | JarMsg
  | HitMsg | FinishMsg | MatchEndMsg | HostMsg | ErrMsg;
