import * as THREE from 'three';
import type { Jeep } from './jeep';

const MODES = [
  { dist: 7.6, height: 2.7, look: 1.4 },
  { dist: 15, height: 5.5, look: 1.2 },
];

/** Chase camera with mouse orbit that drifts back behind the car, plus a hood view. */
export class ChaseCam {
  mode = 0;
  private yaw = 0;
  private pos = new THREE.Vector3();
  private orbitYaw = 0;
  private orbitPitch = 0;
  private dragging = false;
  private idle = 0;
  private zoom = 1;
  private shake = 0;
  private first = true;

  constructor(readonly camera: THREE.PerspectiveCamera, dom: HTMLElement) {
    dom.addEventListener('pointerdown', (e) => { this.dragging = true; dom.setPointerCapture(e.pointerId); });
    dom.addEventListener('pointerup', () => { this.dragging = false; this.idle = 0; });
    dom.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      this.orbitYaw -= e.movementX * 0.006;
      this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + e.movementY * 0.004, -0.25, 0.9);
    });
    dom.addEventListener('wheel', (e) => { this.zoom = THREE.MathUtils.clamp(this.zoom * (1 + Math.sign(e.deltaY) * 0.1), 0.6, 2.2); }, { passive: true });
  }

  cycle() { this.mode = (this.mode + 1) % 3; this.first = true; }
  bump(amount: number) { this.shake = Math.min(1, this.shake + amount); }

  update(dt: number, jeep: Jeep, groundAt: (x: number, z: number) => number) {
    const cam = this.camera;
    const sp = jeep.speed;
    this.shake *= Math.exp(-dt * 6);
    const sx = (Math.random() - 0.5) * this.shake * 0.25, sy = (Math.random() - 0.5) * this.shake * 0.25;

    if (!this.dragging) {
      this.idle += dt;
      if (this.idle > 1.5) {
        const k = Math.min(1, dt * 1.8);
        this.orbitYaw += (Math.atan2(Math.sin(-this.orbitYaw), Math.cos(-this.orbitYaw))) * k;
        this.orbitPitch *= 1 - k;
      }
    }
    const near = this.mode === 2 ? 0.12 : 0.4;
    if (cam.near !== near) { cam.near = near; cam.updateProjectionMatrix(); }

    if (this.mode === 2) {
      // the driver's seat (right-hand drive): the dash, the wheel turning, the bonnet ahead, the head rolling
      // and pitching with the body
      const p = new THREE.Vector3(-0.4 + sx * 0.1, 1.86 + sy * 0.1, -0.2);
      jeep.group.localToWorld(p);
      const t = new THREE.Vector3(-0.4 + this.orbitYaw * -8, 1.62 - this.orbitPitch * 6, 12);
      jeep.group.localToWorld(t);
      cam.position.copy(p);
      cam.up.set(0, 1, 0).applyQuaternion(jeep.group.quaternion);
      cam.lookAt(t);
      cam.up.set(0, 1, 0);
      if (cam.fov !== 70) { cam.fov = 70; cam.updateProjectionMatrix(); }
      return;
    }

    // follow the direction of travel when moving forward, the heading otherwise
    let target = jeep.yaw;
    if (jeep.forwardSpeed > 2) target = Math.atan2(jeep.vel.x, jeep.vel.z);
    let d = target - this.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.yaw += d * Math.min(1, dt * (this.first ? 100 : 3.2));


    const m = MODES[this.mode];
    const dist = (m.dist + sp * 0.06) * this.zoom;
    const yaw = this.yaw + this.orbitYaw;
    const pitch = 0.18 + this.orbitPitch;
    const want = new THREE.Vector3(
      jeep.pos.x - Math.sin(yaw) * Math.cos(pitch) * dist,
      jeep.pos.y + m.height * this.zoom + Math.sin(pitch) * dist * 0.6,
      jeep.pos.z - Math.cos(yaw) * Math.cos(pitch) * dist,
    );
    if (this.first) { this.pos.copy(want); this.first = false; }
    this.pos.lerp(want, Math.min(1, dt * 7));
    const floor = groundAt(this.pos.x, this.pos.z) + 1.1;
    if (this.pos.y < floor) this.pos.y = floor;

    cam.position.set(this.pos.x + sx, this.pos.y + sy, this.pos.z);
    cam.lookAt(jeep.pos.x + Math.sin(this.yaw) * 2, jeep.pos.y + m.look, jeep.pos.z + Math.cos(this.yaw) * 2);
    const fov = 58 + Math.min(14, sp * 0.4);
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 3); cam.updateProjectionMatrix(); }
  }
}
