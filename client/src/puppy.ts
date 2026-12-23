import * as THREE from 'three';
import { PUPPY_VARIANTS, PLAYER_COLORS } from './shared/types';

function mat(color: number, opts: Partial<THREE.MeshStandardMaterialParameters> = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...opts });
}
function box(w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
}
function cyl(rt: number, rb: number, h: number, m: THREE.Material, x = 0, y = 0, z = 0, seg = 10) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
}
function sph(r: number, m: THREE.Material, x = 0, y = 0, z = 0, seg = 10) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, seg, seg), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
}

export interface PuppyRig {
  group: THREE.Group;
  update(dt: number, speed: number, steer: number, moving: boolean): void;
  setColor(id: number): void;
}

// A cartoon puppy riding a wheeled office chair.
// The puppy sits at the back of the chair (like driving it), facing +x in local space?
// Convention: local +z is the direction of travel (nose = +z).
export function buildPuppy(variant: number): PuppyRig {
  const color = PUPPY_VARIANTS[variant % PUPPY_VARIANTS.length].color;
  const fur = mat(color, { roughness: 0.95 });
  const cream = mat(0xfff2e0, { roughness: 0.95 });
  const dark = mat(0x3a2a1c, { roughness: 0.9 });
  const group = new THREE.Group();

  // ---- office chair ----
  const chair = new THREE.Group();
  const chairMat = mat(0x5a6b7d, { roughness: 0.6, metalness: 0.3 });
  const post = cyl(0.09, 0.12, 0.35, mat(0x333a44, { metalness: 0.5, roughness: 0.5 }), 0, 0.45, 0);
  const star = cyl(0.3, 0.34, 0.08, chairMat, 0, 0.28, 0, 5);
  chair.add(post, star);
  // wheels (5 caster balls)
  const wheelMat = mat(0x22262e, { roughness: 0.4 });
  const wheels: THREE.Mesh[] = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const w = sph(0.09, wheelMat, Math.cos(a) * 0.32, 0.09, Math.sin(a) * 0.32, 8);
    wheels.push(w);
    chair.add(w);
  }
  // seat + backrest
  const seat = box(0.52, 0.1, 0.5, chairMat, 0, 0.62, 0);
  const back = box(0.52, 0.5, 0.1, chairMat, 0, 0.9, -0.28);
  const armL = box(0.08, 0.06, 0.36, chairMat, -0.3, 0.82, -0.04);
  const armR = box(0.08, 0.06, 0.36, chairMat, 0.3, 0.82, -0.04);
  chair.add(seat, back, armL, armR);
  group.add(chair);

  // ---- puppy (sits on the seat, faces +z = travel) ----
  const pup = new THREE.Group();
  const body = sph(0.24, fur, 0, 0.95, -0.1, 12);
  const head = sph(0.19, fur, 0, 1.2, 0.22, 12);
  const snout = sph(0.09, cream, 0, 1.16, 0.4, 8);
  const nose = sph(0.035, dark, 0, 1.19, 0.48, 6);
  const eyeL = sph(0.028, dark, -0.075, 1.24, 0.38, 6);
  const eyeR = sph(0.028, dark, 0.075, 1.24, 0.38, 6);
  const earL = sph(0.11, fur, -0.17, 1.32, 0.18, 8);
  earL.scale.set(0.6, 1.4, 0.8);
  earL.rotation.z = 0.5;
  const earR = sph(0.11, fur, 0.17, 1.32, 0.18, 8);
  earR.scale.set(0.6, 1.4, 0.8);
  earR.rotation.z = -0.5;
  const tongue = sph(0.03, mat(0xff8fab, { roughness: 0.6 }), 0, 1.1, 0.46, 6);
  const tail = cyl(0.05, 0.02, 0.24, fur, 0, 1.0, -0.34, 6);
  tail.rotation.x = -0.9;
  // paws over the armrests
  const pawL = sph(0.07, cream, -0.24, 0.86, 0.16, 8);
  const pawR = sph(0.07, cream, 0.24, 0.86, 0.16, 8);
  pup.add(body, head, snout, nose, eyeL, eyeR, earL, earR, tongue, tail, pawL, pawR);
  group.add(pup);

  // ---- name tag (colored, set per player) ----
  const tagGeo = new THREE.BoxGeometry(0.5, 0.16, 0.05);
  const tagMat = mat(PLAYER_COLORS[0]);
  const tag = new THREE.Mesh(tagGeo, tagMat);
  tag.position.set(0, 1.55, -0.2);
  group.add(tag);

  // ---- scarf (little santa vibe) ----
  const scarf = cyl(0.2, 0.24, 0.08, mat(0xd43f4f, { roughness: 0.9 }), 0, 1.06, 0.08, 12);
  scarf.scale.set(1, 0.8, 0.8);
  group.add(scarf);

  let t = 0;
  return {
    group,
    update(dt, speed, steer, moving) {
      t += dt * (2 + speed * 0.8);
      const wag = moving ? Math.sin(t * 6) * 0.6 : Math.sin(t * 1.5) * 0.2;
      tail.rotation.x = -0.9 + wag;
      earL.rotation.z = 0.5 + wag * 0.15;
      earR.rotation.z = -0.5 - wag * 0.15;
      pup.position.y = moving ? Math.abs(Math.sin(t * 5)) * 0.03 : Math.sin(t) * 0.015;
      pup.rotation.y = -steer * 0.25;
      chair.rotation.z = steer * 0.05;
      for (const w of wheels) w.rotation.z += (speed * dt) / 0.09;
    },
    setColor(id) {
      (tag.material as THREE.MeshStandardMaterial).color.set(PLAYER_COLORS[id % PLAYER_COLORS.length]);
    },
  };
}
