// The camera behind your player, and the menu view.
import * as THREE from 'three';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

const T = new THREE.Vector3();

export class CameraRig {
  constructor(camera) {
    this.cam = camera;
    this.zoom = 1;
    this.pos = new THREE.Vector3(0, 4, 16);
    this.look = new THREE.Vector3(0, 1, 0);
    this.turn = 0;
    this.tilt = 0;
    this.shake = 0;
    this.snap = true;
  }

  // p, b: smoothed positions of you and the ball; turn: how far you look to the right, in radians
  update(dt, p, b, turn = 0) {
    const c = this.cam, wide = clamp(1.5 / c.aspect, 1, 1.7);
    // Very high balls: step back to leave more room, and further when the ball is above or behind you.
    const sky = clamp(b.y - 4.6, 0, 3), over = clamp(b.z - p.z + 1.2, 0, 4) * clamp((b.y - 3.6) / 1.5, 0, 1) * 0.85;
    const z = this.zoom * wide * (1 + sky * 0.13), k = this.snap ? 1e3 : 6;
    this.pos.set(damp(this.pos.x, p.x * 0.86, k, dt), damp(this.pos.y, 3.0 * z + 0.25 + p.y * 0.25, k, dt), damp(this.pos.z, p.z + 5.9 * z + over, k, dt));
    const high = clamp(b.y - 3.2, 0, 5);
    this.look.set(damp(this.look.x, p.x * 0.62 + b.x * 0.22, k, dt), damp(this.look.y, 1.3 + high * 0.45, k * 0.8, dt), damp(this.look.z, p.z - 4.6, k, dt));
    this.turn = damp(this.turn, turn, this.snap ? 1e3 : 16, dt);
    const cs = Math.cos(this.turn), sn = Math.sin(this.turn);       // swing around your player, who stays put on screen
    const swing = (v, to) => { const x = v.x - p.x, z = v.z - p.z; return to.set(p.x + x * cs - z * sn, v.y, p.z + x * sn + z * cs); };
    swing(this.pos, c.position);
    swing(this.look, T);
    // Tilt up just enough to keep a high ball below the top edge, but never so far that your player leaves the picture.
    const e = c.position, fx = T.x - e.x, fz = T.z - e.z, flat = Math.hypot(fx, fz) || 1;
    const ahead = ((b.x - e.x) * fx + (b.z - e.z) * fz) / flat, pitch = Math.atan2(T.y - e.y, flat);
    const need = Math.atan2(b.y - e.y, Math.max(ahead, 0.8)) - 0.32;     // the edge is 0.47 radians from the middle, and the score sits just below it
    this.tilt = damp(this.tilt, Math.max(0, Math.min(need, Math.max(pitch, 0.27)) - pitch), this.snap ? 1e3 : 20, dt);
    T.y = e.y + Math.tan(pitch + this.tilt) * flat;
    c.lookAt(T);
    if (this.shake > 0.001) {
      c.position.x += (Math.random() - 0.5) * this.shake; c.position.y += (Math.random() - 0.5) * this.shake;
      this.shake *= Math.exp(-11 * dt);
    }
    if (c.fov !== 54) { c.fov = 54; c.updateProjectionMatrix(); }
    this.snap = false;
  }

  // Frames the beach with `hero` standing in the free space beside the menu.
  menu(time, hero) {
    const c = this.cam, narrow = c.aspect < 1.05;
    if (narrow) {                                         // tall window: head and shoulders above the menu
      if (c.fov !== 46) { c.fov = 46; c.updateProjectionMatrix(); }
      hero.visible = true; hero.position.x = 0.75;
      const tall = hero.children[0].scale.y - 1; c.position.set(0.5 + Math.sin(time * 0.25) * 0.06, 1.45 + tall, 16.3); c.lookAt(0.52, 0.86 + tall * 1.7, 13.2); c.updateMatrixWorld();
      this.snap = true;
      return;
    }
    if (c.fov !== 46) { c.fov = 46; c.updateProjectionMatrix(); }
    c.position.set(-2.1 + Math.sin(time * 0.25) * 0.12, 1.75, 17.4);
    c.lookAt(-1.05, 1.35, 9);
    c.updateMatrixWorld();
    hero.visible = true;
    const px = innerWidth, free = Math.min(px * 0.05, 72) + 430;            // right edge of the menu
    const d = new THREE.Vector3(((free + px) / 2 / px) * 2 - 1, 0, 0.5).unproject(c).sub(c.position);
    hero.position.x = c.position.x + d.x * ((13.2 - c.position.z) / d.z);
    this.snap = true;
  }
}
