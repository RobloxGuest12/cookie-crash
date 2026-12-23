import * as THREE from 'three';

export interface CookieEntity {
  id: number;
  mesh: THREE.Group;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  spin: number;
}

const POOL_SIZE = 16;
const GRAV = 9.6; // cookies: server uses GRAV*0.8

function makeCookieMesh(): THREE.Group {
  const g = new THREE.Group();
  const cookie = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.22, 0.09, 14),
    new THREE.MeshStandardMaterial({ color: 0xc98a4b, roughness: 0.9 }),
  );
  cookie.rotation.x = Math.PI / 2;
  cookie.castShadow = true;
  g.add(cookie);
  // chocolate chips
  const chipMat = new THREE.MeshStandardMaterial({ color: 0x4a2c17, roughness: 0.8 });
  for (let i = 0; i < 4; i++) {
    const a = i * 1.7;
    const chip = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 6), chipMat);
    chip.position.set(Math.cos(a) * 0.1, Math.sin(a * 2.3) * 0.1, 0.05);
    g.add(chip);
  }
  g.visible = false;
  return g;
}

export class CookiePool {
  items: CookieEntity[] = [];
  private meshes: THREE.Group[] = [];

  constructor(scene: THREE.Scene) {
    for (let i = 0; i < POOL_SIZE; i++) {
      const m = makeCookieMesh();
      scene.add(m);
      this.meshes.push(m);
    }
  }

  spawn(id: number, by: number, pos: [number, number, number], vel: [number, number, number]) {
    let e = this.items.find((c) => c.id === id);
    if (!e) {
      const mesh = this.meshes.find((m) => !m.visible) ?? this.meshes[0];
      e = { id, mesh, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, spin: 0 };
      this.items.push(e);
    }
    e.x = pos[0]; e.y = pos[1]; e.z = pos[2];
    e.vx = vel[0]; e.vy = vel[1]; e.vz = vel[2];
    e.spin = Math.random() * 6;
    e.mesh.visible = true;
    e.mesh.position.set(pos[0], pos[1], pos[2]);
  }

  kill(id: number) {
    const e = this.items.find((c) => c.id === id);
    if (!e) return;
    e.mesh.visible = false;
    this.items = this.items.filter((c) => c.id !== id);
  }

  clear() {
    for (const e of this.items) e.mesh.visible = false;
    this.items = [];
  }

  // client-side prediction of cookie flight; server is authoritative and
  // re-broadcasts positions in match state updates.
  update(dt: number, onRest: (e: CookieEntity) => void) {
    for (const e of this.items) {
      e.vy -= GRAV * dt;
      e.x += e.vx * dt; e.y += e.vy * dt; e.z += e.vz * dt;
      e.mesh.position.set(e.x, e.y, e.z);
      e.mesh.rotation.z -= e.spin * dt;
    }
    void onRest;
  }
}

export class Bursts {
  private rings: { mesh: THREE.Mesh; t: number }[] = [];
  private scene: THREE.Scene;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  ring(at: [number, number, number], color = 0xffd93d) {
    const mesh = new THREE.Mesh(
      new THREE.TorusGeometry(0.3, 0.06, 6, 16),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 }),
    );
    mesh.position.set(at[0], at[1], at[2]);
    mesh.rotation.x = Math.PI / 2;
    this.scene.add(mesh);
    this.rings.push({ mesh, t: 0 });
  }

  update(dt: number) {
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.t += dt;
      const s = 1 + r.t * 4;
      r.mesh.scale.set(s, s, s);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.9 - r.t * 2.5);
      r.mesh.position.y += dt * 1.5;
      if (r.t > 0.45) {
        this.scene.remove(r.mesh);
        r.mesh.geometry.dispose();
        (r.mesh.material as THREE.Material).dispose();
        this.rings.splice(i, 1);
      }
    }
  }
}
