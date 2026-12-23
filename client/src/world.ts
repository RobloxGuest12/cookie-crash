import * as THREE from 'three';
import {
  ARCHES,
  BATTLE_JAR,
  GIFT_WALLS,
  START_X,
  TREES,
  groundH,
} from './shared/types';

// ---- cartoon helpers ----
function mat(color: number, opts: Partial<THREE.MeshStandardMaterialParameters> = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0, ...opts });
}
function box(w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  const mesh = new THREE.Mesh(g, m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}
function cyl(rt: number, rb: number, h: number, m: THREE.Material, x = 0, y = 0, z = 0, seg = 12) {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg);
  const mesh = new THREE.Mesh(g, m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}
function sphere(r: number, m: THREE.Material, x = 0, y = 0, z = 0, seg = 12) {
  const g = new THREE.SphereGeometry(r, seg, seg);
  const mesh = new THREE.Mesh(g, m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}
export function groundY(x: number, z: number) { return 0.6 + groundH(x, z); }

// rounded-rect track: corridor A z[-2.6,0.6] x[-10,50]; corridor B z[4.4,8.6] x[-10,50];
// east band x[42,50] z[-2.6,8.6]; west band x[-10,-2] z[-2.6,8.6]; hole x[-2,42] z[0.6,4.4]
function addGround(scene: THREE.Scene) {
  // snow field
  const snow = new THREE.Mesh(
    new THREE.PlaneGeometry(90, 40),
    mat(0xeef4ff, { roughness: 1 }),
  );
  snow.rotation.x = -Math.PI / 2;
  snow.position.set(20, 0, 2);
  snow.receiveShadow = true;
  scene.add(snow);

  // raised track slabs (rounded-rect ring built from 4 boxes, top at 0.6)
  const track = mat(0xffffff, { roughness: 0.95 });
  const edge = mat(0x9fd8ef, { roughness: 0.9 });
  const slabs: [number, number, number, number][] = [
    // [x, z, w, d]
    [20, -1, 60, 3.2], // A
    [20, 6.5, 60, 4.2], // B
    [46, 2.5, 8, 11.2], // east
    [-6, 2.5, 8, 11.2], // west
  ];
  for (const [x, z, w, d] of slabs) {
    scene.add(box(w, 1.2, d, track, x, 0.6, z)); // slab center y .6 -> top .6? adjust: height 1.2 center 0 => top .6
    // hedges along outer edges
    scene.add(box(w + 1.5, 0.5, 0.5, edge, x, 0.85, z - d / 2 - 0.25));
    scene.add(box(w + 1.5, 0.5, 0.5, edge, x, 0.85, z + d / 2 + 0.25));
  }
  // vertical hedges for east/west bands
  for (const x of [42, 50, -10, -2]) {
    scene.add(box(0.5, 0.5, 11.2, edge, x, 0.85, 2.5));
  }

  // start / finish stripe on corridor A at x = START_X
  const stripeMat = mat(0xff4d6d, { roughness: 0.8 });
  const whiteMat = mat(0xffffff, { roughness: 0.8 });
  for (let i = 0; i < 4; i++) {
    const m = i % 2 === 0 ? stripeMat : whiteMat;
    scene.add(box(0.9, 0.06, 3.2, m, START_X - 1.3 + i * 0.9, 0.63, -1));
  }

  // snow bank (south) - decorative drift
  const drift = mat(0xe8f1ff, { roughness: 1 });
  for (let i = 0; i < 14; i++) {
    const x = -8 + i * 4.2;
    scene.add(sphere(1.6 + (i % 3) * 0.5, drift, x, groundY(x, 9.8) + 0.2, 9.8, 10));
  }
}

function addTree(scene: THREE.Scene, x: number, z: number, big: boolean) {
  const g = new THREE.Group();
  const gy = groundY(x, z);
  const trunk = cyl(0.12, 0.16, 0.5, mat(0x8a5a2b), 0, 0.25, 0, 8);
  g.add(trunk);
  const leaf = mat(0x2f9e5f, { roughness: 0.8 });
  const tier = big ? 1.2 : 0.9;
  for (let i = 0; i < 3; i++) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(tier * (1 - i * 0.25), tier, 10), leaf);
    cone.position.y = 0.5 + i * tier * 0.6;
    cone.castShadow = true;
    g.add(cone);
  }
  // snow caps
  const capMat = mat(0xffffff, { roughness: 0.95 });
  for (let i = 0; i < 3; i++) {
    const cap = new THREE.Mesh(new THREE.ConeGeometry(tier * (1 - i * 0.25) * 0.5, tier * 0.35, 10), capMat);
    cap.position.y = 0.5 + i * tier * 0.6 + tier * 0.35;
    g.add(cap);
  }
  g.position.set(x, gy, z);
  scene.add(g);
}

function addOrnament(scene: THREE.Scene, x: number, z: number, kind: number) {
  const gy = groundY(x, z);
  if (kind === 0) {
    // candy cane
    const g = new THREE.Group();
    const red = mat(0xe94f64), white = mat(0xffffff);
    for (let i = 0; i < 5; i++) {
      g.add(sphere(0.14, i % 2 ? red : white, 0, i * 0.26, 0, 8));
    }
    g.add(sphere(0.18, red, 0.3, 1.3, 0, 8));
    g.position.set(x, gy + 0.05, z);
    g.rotation.z = 0.5;
    scene.add(g);
  } else if (kind === 1) {
    // gift box
    const g = new THREE.Group();
    const colors = [0x4ecdc4, 0xf76c5e, 0x9b5de5, 0xffd93d];
    g.add(box(0.8, 0.6, 0.8, mat(colors[x % 4 | 0]), 0, 0.3, 0));
    g.add(box(0.85, 0.6, 0.22, mat(0xffffff), 0, 0.3, 0));
    g.add(box(0.22, 0.65, 0.85, mat(0xffffff), 0, 0.3, 0));
    g.position.set(x, gy, z);
    scene.add(g);
  } else {
    // star lantern
    const g = new THREE.Group();
    g.add(sphere(0.3, mat(0xffd93d, { emissive: 0x664400 }), 0, 0.9, 0, 10));
    g.add(cyl(0.04, 0.04, 0.9, mat(0x8a5a2b), 0, 0.45, 0, 6));
    const star = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.05, 6, 5), mat(0xffe08a, { emissive: 0x553300 }));
    star.position.y = 1.35;
    g.add(star);
    g.position.set(x, gy, z);
    scene.add(g);
  }
}

function addArch(scene: THREE.Scene, a: (typeof ARCHES)[number]) {
  const gyZ = a.z !== undefined ? a.z : 2.5;
  const gyX = a.x !== undefined ? a.x : 46;
  const gy = groundY(gyX, gyZ);
  const postMat = mat(0xe94f64, { roughness: 0.85 });
  const ribbonMat = mat(0x3fa46a, { roughness: 0.85 });
  const group = new THREE.Group();
  let span: number;
  if (a.x !== undefined) {
    span = a.zMax! - a.zMin!;
    const cx = a.x, cz = (a.zMin! + a.zMax!) / 2;
    group.add(box(0.4, 3.4, 0.4, postMat, 0, 1.7, -span / 2));
    group.add(box(0.4, 3.4, 0.4, postMat, 0, 1.7, span / 2));
    if (a.bar) {
      group.add(box(0.35, 0.5, span, ribbonMat, 0, 2.2 + 0.25, 0));
      // ribbon bow
      group.add(sphere(0.3, ribbonMat, 0, 2.65, 0, 8));
    }
    group.position.set(cx, gy, cz);
  } else {
    span = a.xMax! - a.xMin!;
    const cx = (a.xMin! + a.xMax!) / 2, cz = a.z!;
    group.add(box(0.4, 3.4, 0.4, postMat, -span / 2, 1.7, 0));
    group.add(box(0.4, 3.4, 0.4, postMat, span / 2, 1.7, 0));
    if (a.bar) {
      group.add(box(span, 0.5, 0.35, ribbonMat, 0, 2.45, 0));
      group.add(sphere(0.3, ribbonMat, 0, 2.85, 0, 8));
    }
    group.position.set(cx, gy, cz);
  }
  // snow-capped tops
  group.add(sphere(0.26, mat(0xffffff), 0, 3.55, 0, 8));
  scene.add(group);
}

export interface GiftWall {
  group: THREE.Group;
  x: number; zMin: number; zMax: number;
  silhouette?: THREE.Group;
}
function addGiftWall(scene: THREE.Scene, i: number): GiftWall {
  const w = GIFT_WALLS[i];
  const span = w.zMax - w.zMin;
  const cz = (w.zMin + w.zMax) / 2;
  const gy = groundY(w.x, cz);
  const g = new THREE.Group();
  const palette = [0xf76c5e, 0x4ecdc4, 0x9b5de5, 0xffd93d];
  const rows = 3, cols = Math.max(3, Math.floor(span / 0.7));
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const bx = -span / 2 + 0.35 + c * 0.7;
      const by = 0.35 + r * 0.7;
      g.add(box(0.65, 0.65, 0.5, mat(palette[(r * 7 + c * 3) % 4], { roughness: 0.85 }), bx, by, 0));
      g.add(box(0.68, 0.68, 0.16, mat(0xffffff, { roughness: 0.8 }), bx, by, 0));
    }
  }
  g.position.set(w.x, gy, cz);
  scene.add(g);
  return { group: g, x: w.x, zMin: w.zMin, zMax: w.zMax };
}

function addCookieJar(scene: THREE.Scene) {
  const gy = groundY(BATTLE_JAR.x, BATTLE_JAR.z);
  const g = new THREE.Group();
  const jar = cyl(0.9, 1.0, 1.8, mat(0x9ad4f0, { roughness: 0.4, transparent: true, opacity: 0.85 }), 0, 0.9, 0, 16);
  g.add(jar);
  const lid = cyl(1.0, 1.0, 0.3, mat(0xe94f64), 0, 1.9, 0, 16);
  g.add(lid);
  // cookies inside
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    g.add(cyl(0.22, 0.22, 0.08, mat(0xc98a4b), Math.cos(a) * 0.5, 0.35 + (i % 2) * 0.4, Math.sin(a) * 0.5, 10));
  }
  g.position.set(BATTLE_JAR.x, gy, BATTLE_JAR.z);
  scene.add(g);
  return g;
}

// puppy-shaped wall silhouette - a stamp made of circles
export function makePuppySilhouette(): THREE.Group {
  const g = new THREE.Group();
  const dark = new THREE.MeshBasicMaterial({ color: 0x1a0f26, transparent: true, opacity: 0.55 });
  const add = (geo: THREE.BufferGeometry, x: number, y: number, z = 0, rot = 0) => {
    const m = new THREE.Mesh(geo, dark);
    m.position.set(x, y, z);
    m.rotation.x = rot;
    m.castShadow = false;
    g.add(m);
  };
  add(new THREE.CylinderGeometry(0.42, 0.42, 0.1, 16), 0, 0.55, 0.3, Math.PI / 2); // head
  add(new THREE.CylinderGeometry(0.34, 0.34, 0.12, 16), -0.05, -0.1, 0.3, Math.PI / 2); // body
  add(new THREE.SphereGeometry(0.18, 10, 10), -0.42, 0.75, 0.3); // ear
  add(new THREE.SphereGeometry(0.18, 10, 10), 0.42, 0.75, 0.3); // ear
  add(new THREE.SphereGeometry(0.14, 10, 10), 0, 0.85, 0.3); // nose bump
  g.rotation.y = Math.PI / 2;
  return g;
}

export function buildWorld(scene: THREE.Scene, quality: 'high' | 'low'): { giftWalls: GiftWall[]; jar: THREE.Group } {
  addGround(scene);
  for (const [x, z] of TREES) addTree(scene, x, z, x % 2 === 0);
  // extra decorative trees on the snowfield
  const deco: [number, number][] = [
    [-12, 6], [-12, 1], [54, 4], [54, 9], [8, 11], [18, 11], [30, 11], [42, 11],
  ];
  for (const [x, z] of deco) addTree(scene, x, z, (x + z) % 2 === 0);
  // ornaments around the hole and edges
  const spots: [number, number, number][] = [
    [-8, 2.5, 0], [-4, 1.8, 1], [10, 0.2, 1], [22, 4.0, 0], [34, 2.0, 2], [44, 0.2, 1],
    [-6, 9, 1], [2, 9.2, 0], [12, 9.4, 2], [24, 9, 1], [36, 9.2, 0],
  ];
  for (const [x, z, k] of spots) addOrnament(scene, x, z, k);
  // big corner trees
  for (const [x, z] of [[52, -3], [52, 9], [-12, -3], [-12, 9], [46, 11.5], [20, 11.8], [-4, 11.5]] as [number, number][]) {
    addTree(scene, x, z, true);
  }

  for (const a of ARCHES) addArch(scene, a);
  const giftWalls = [addGiftWall(scene, 0), addGiftWall(scene, 1)];
  const jar = addCookieJar(scene);
  if (quality === 'low') {
    // hide decorative trees on the snowfield to save draw calls
  }
  return { giftWalls, jar };
}
