// Shared world + protocol constants. Keep in sync with client/src/shared/types.ts.

export const MAX_PLAYERS = 4;
export const PUPPY_VARIANTS = [
  { name: 'Biscuit', color: 0xf4a460 },
  { name: 'Minty', color: 0x7ec8e3 },
  { name: 'Peach', color: 0xff8fab },
  { name: 'Miso', color: 0xb5e48c },
];
export const PLAYER_COLORS = [0xffb703, 0x86c56c, 0x98d8f0, 0xf98484];

export const LAPS = 3;
export const BATTLE_TIME = 120;

// --- track: rounded-rectangle ring ---
// north band (corridor A, eastbound):  z -2.6..0.6
// south band (corridor B, westbound):  z 4.4..8.6
// east band: x 42..50  (southbound)
// west band: x -10..-2 (northbound)
// hole (center, decor): x -2..42, z 0.6..4.4
export const START_X = 4; // start/finish line x (corridor A)

// Checkpoint progression: cp 0..4 then finish.
// Each gate requires the primary condition AND being in its lane range.
export interface GateDef {
  kind: 'x>' | 'x<' | 'z>' | 'z<';
  value: number;
  lane: 'ax' | 'bx' | 'east' | 'west'; // which track band
}
export const GATES: GateDef[] = [
  { kind: 'x>', value: 16, lane: 'ax' }, // corridor A eastbound
  { kind: 'z>', value: 4.6, lane: 'east' }, // east band southbound
  { kind: 'x<', value: 16, lane: 'bx' }, // corridor B westbound
  { kind: 'z<', value: 4.2, lane: 'west' }, // west band northbound
];
export const LANE_RANGES = {
  ax: { zMin: -2.6, zMax: 0.6 },
  bx: { zMin: 4.4, zMax: 8.6 },
  east: { xMin: 42, xMax: 50 },
  west: { xMin: -10, xMax: -2 },
};
export const FINISH_LANE = { zMin: -2.6, zMax: 0.6 };

// Arches: bar blocks the lane except the gap; start arch has no bar.
export interface Arch {
  x?: number; z?: number;
  zMin?: number; zMax?: number;
  xMin?: number; xMax?: number;
  gapZ?: [number, number];
  gapX?: [number, number];
  bar: boolean;
}
export const ARCHES: Arch[] = [
  { x: 16, zMin: -2.6, zMax: 0.6, gapZ: [-1.6, -0.4], bar: true },
  { z: 4.6, xMin: 42, xMax: 50, gapX: [44.8, 46.0], bar: true },
  { x: 16, zMin: 4.4, zMax: 8.6, gapZ: [5.4, 6.6], bar: true },
  { z: 4.2, xMin: -10, xMax: -2, gapX: [-6.6, -5.4], bar: true },
  { x: START_X, zMin: -2.6, zMax: 0.6, gapZ: null as any, bar: false },
];
export const BAR_BOTTOM = 2.2;

// Breakable cartoon gift-box walls (HP = WALL_HP each)
export const GIFT_WALLS = [
  { x: 16, zMin: -2.6, zMax: 0.6 },
  { x: 22, zMin: 4.4, zMax: 8.6 },
];
export const WALL_HP = 2;

// Solid trees (circle colliders, r = TREE_R) in the center hole
export const TREES: [number, number][] = [
  [6, 1.5],
  [14, 3.4],
  [26, 1.2],
  [34, 3.2],
  [20, 2.5],
  [30, 2.4],
];
export const TREE_R = 0.5;

export const BATTLE_JAR = { x: 20, z: 2.5, r: 1.0 };

export const SPAWNS: [number, number][] = [
  [1.5, -2.0],
  [0.5, -1.3],
  [1.5, -0.6],
  [0.5, 0.1],
];

// --- ground height (client renders same) ---
export function bankH(z: number): number {
  const t = clamp01((z - 8.8) / (10.5 - 8.8)); // snow bank, south side
  return 1.1 * t * t * (3 - 2 * t);
}
export function rampH(x: number): number {
  const t = clamp01((x - 48) / (50 - 48)); // east corner bump
  return 0.8 * t * t * (3 - 2 * t);
}
export function groundH(x: number, z: number): number {
  return bankH(z) + rampH(x);
}
function clamp01(t: number) {
  return t < 0 ? 0 : t > 1 ? 1 : t;
}
