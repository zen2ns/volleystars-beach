// The ball, markers on the sand, puffs, trails and confetti.
import * as THREE from 'three';
import { CONFIG as C } from '../config.js';
import { paint } from './matte.js';

const R = C.ball.r, N = 420, TRAIL = 16;
const o = new THREE.Object3D(), col = new THREE.Color();

function ballTexture() {
  // classic swirling beach volleyball panels, painted on a sphere map
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512;
  const x = c.getContext('2d'), cols = ['#f2b827', '#f5f1e8', '#2a74b8'];
  for (let px = 0; px < 1024; px += 2) for (let py = 0; py < 512; py += 2) {
    const u = px / 1024, v = py / 512;
    const k = ((u * 6 + Math.sin(v * Math.PI) * 0.9) % 6 + 6) % 6, seam = Math.min(k % 1, 1 - (k % 1));
    x.fillStyle = seam < 0.035 ? '#8a7f70' : cols[Math.floor(k) % 3];
    x.fillRect(px, py, 2, 2);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

const ring = (a, b, color, opacity) => {
  const g = new THREE.RingGeometry(a, b, 40); g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
  m.renderOrder = 2; m.visible = false;
  return m;
};

export class Effects {
  constructor(scene) {
    const bg = new THREE.SphereGeometry(R, 28, 20);
    this.sphere = new THREE.Mesh(bg, paint('#ffffff', { map: ballTexture(), roughness: 0.5 }));
    this.sphere.castShadow = true;
    this.ball = new THREE.Group(); this.ball.add(this.sphere);      // the group is squashed while the ball presses on something
    this.shadow = ring(0, 0.24, '#3a2418', 0.5); this.shadow.visible = true;
    this.land = ring(0.2, 0.27, '#ffffff', 0.8);          // where the ball will come down
    this.spot = ring(0.42, 0.52, '#ffffff', 0.95);        // where you should be
    this.timer = ring(0.94, 1, '#ffffff', 0.9);           // closes in as the ball arrives
    this.you = ring(0.36, 0.43, '#ffffff', 0.9);
    this.arrow = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.22, 4), paint('#ffd23f'));
    this.arrow.rotation.x = Math.PI;
    const tg = new THREE.RingGeometry(0.3, 0.36, 32); tg.rotateX(-Math.PI / 2);     // whose side everyone is on
    this.teams = new THREE.InstancedMesh(tg, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85, depthWrite: false }), 12);
    this.teams.frustumCulled = false; this.teams.renderOrder = 2; scene.add(this.teams);
    scene.add(this.ball, this.shadow, this.land, this.spot, this.timer, this.you, this.arrow);

    const sh = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5, r = i % 2 ? 0.45 : 1; sh[i ? 'lineTo' : 'moveTo'](Math.sin(a) * r, Math.cos(a) * r); }
    const sg = new THREE.ExtrudeGeometry(sh, { depth: 0.35, bevelEnabled: false }); sg.translate(0, 0, -0.175);
    this.stars = new THREE.InstancedMesh(sg, paint('#ffd23f'), 4 * 12);                   // circling above anybody who is dazed
    this.stars.frustumCulled = false; this.stars.count = 0; scene.add(this.stars);
    this.puffs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: '#ffffff' }), N);
    this.puffs.frustumCulled = false;
    this.p = Array.from({ length: N }, () => ({ life: 0 }));
    this.pi = 0;
    this.trail = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, depthWrite: false }), TRAIL);
    this.trail.frustumCulled = false;
    this.tr = [];
    for (let i = 0; i < N; i++) this.puffs.setColorAt(i, col.set('#fff'));
    scene.add(this.puffs, this.trail);
  }

  spawn(x, y, z, vx, vy, vz, size, life, color, g = 6, flat = false) {
    Object.assign(this.p[this.pi], { x, y, z, vx, vy, vz, size, life, max: life, g, flat, color, spin: Math.random() * 9 });
    this.pi = (this.pi + 1) % N;
  }
  // A splash in every direction: a few clumps among a lot of fine grains.
  sand(x, z, n = 8, power = 1) {
    this.grains(x, z, 0, 0, n * 2, power * 1.25);
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, v = (0.5 + Math.random() * 1.4) * power; this.spawn(x, 0.04, z, Math.cos(a) * v, (0.8 + Math.random() * 1.6) * power, Math.sin(a) * v, 0.018 + Math.random() * 0.022, 0.4 + Math.random() * 0.3, Math.random() < 0.5 ? '#d3b88c' : '#b8966a', 8); }
  }
  // Grains thrown up by a foot, a body or the ball, mostly along (dx, dz).
  grains(x, z, dx, dz, n, power = 1) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, v = (0.15 + Math.random() * 0.6) * power, k = 0.3 + Math.random() * 0.7;
      this.spawn(x + Math.cos(a) * 0.06, 0.03, z + Math.sin(a) * 0.06, Math.cos(a) * v + dx * k, (0.5 + Math.random() * 1.5) * power, Math.sin(a) * v + dz * k, 0.008 + Math.random() * 0.014, 0.35 + Math.random() * 0.35, ['#d9c29a', '#bfa076', '#a5845b'][i % 3], 8);
    }
  }
  burst(x, y, z, colors, n = 10, v = 3) {
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, b = Math.random() * 3.14 - 1.57; this.spawn(x, y, z, Math.cos(a) * Math.cos(b) * v, Math.sin(b) * v, Math.sin(a) * Math.cos(b) * v, 0.022 + Math.random() * 0.018, 0.35, colors[i % colors.length], 0); }
  }
  confetti(x, z) {
    const c = ['#ff5d4d', '#ffd23f', '#19b8a6', '#5a4fd6', '#ff8fc0', '#ffffff'];
    for (let i = 0; i < 24; i++) this.spawn(x + (Math.random() - 0.5) * 6, 4 + Math.random() * 2.5, z + (Math.random() - 0.5) * 5, (Math.random() - 0.5) * 2, Math.random() * 1.5, (Math.random() - 0.5) * 2, 0.06 + Math.random() * 0.04, 2.4, c[i % 6], 2.2, true);
  }

  // heads: [{ x, y, z, k }], the top of each dazed head and how big its stars are, 0 to 1
  dizzy(heads, time) {
    let n = 0;
    for (const h of heads) for (let i = 0; i < 4; i++) {
      const a = time * 5.5 + i * Math.PI / 2;
      o.position.set(h.x + Math.cos(a) * 0.31, h.y + 0.13 + Math.sin(a * 2) * 0.025, h.z + Math.sin(a) * 0.31);
      o.rotation.set(0, -a * 1.4, 0.2); o.scale.setScalar(Math.max(1e-4, 0.1 * h.k)); o.updateMatrix(); this.stars.setMatrixAt(n++, o.matrix);
    }
    this.stars.count = n; if (n) this.stars.instanceMatrix.needsUpdate = true;
  }

  // press: 0..1, how hard the ball is pressed right now; flat: true when it is hit forward rather than up
  update(dt, time, b, spin, hot, view, press = 0, flat = false) {
    this.ball.position.set(b.x, b.y - 0.035 * Math.max(0, 1 - Math.max(0, b.y - R) / 0.12), b.z);      // settles into its dent
    const thin = 1 - press * 0.2, wide = 1 + press * 0.09;
    this.ball.scale.set(wide, flat ? wide : thin, flat ? thin : wide);
    if (spin && !press) this.sphere.rotateOnWorldAxis(spin.axis, spin.speed * dt);
    this.shadow.position.set(b.x, 0.03, b.z);
    const s = 1 + Math.max(0, b.y - 0.3) * 0.09;
    this.shadow.scale.set(s, 1, s); this.shadow.material.opacity = 0.72 / s * Math.min(1, Math.max(0, b.y - R) / 0.5);      // at rest the real shadow is enough

    if (hot > 0) this.tr.unshift({ x: b.x, y: b.y, z: b.z, hot }); else if (this.tr.length) this.tr.pop();
    this.tr.length = Math.min(this.tr.length, TRAIL);
    for (let i = 0; i < TRAIL; i++) {
      const t = this.tr[i], k = t ? R * 0.9 * (1 - i / TRAIL) * (t.hot >= 1 ? 1 : 0.7) : 0;
      if (t) o.position.set(t.x, t.y, t.z);
      o.scale.setScalar(Math.max(k, 1e-5)); o.rotation.set(0, 0, 0); o.updateMatrix(); this.trail.setMatrixAt(i, o.matrix);
      this.trail.setColorAt(i, col.set(t && t.hot >= 1 ? (i < 6 ? '#ffe066' : '#ff8f3f') : '#ffffff'));
    }
    this.trail.instanceMatrix.needsUpdate = true; this.trail.instanceColor.needsUpdate = true;

    let live = 0;
    this.p.forEach((p) => {
      let k = 0;
      if (p.life > 0) {
        p.life -= dt; p.vy -= p.g * dt;
        p.x += p.vx * dt; p.y = Math.max(0.04, p.y + p.vy * dt); p.z += p.vz * dt;
        if (p.y <= 0.04) { p.vx *= 0.8; p.vz *= 0.8; }
        k = p.size * Math.min(1, (p.life / p.max) * 2.2);
        o.position.set(p.x, p.y, p.z); o.rotation.set(p.spin + time * (p.flat ? 5 : 0), p.spin, 0);
      }
      if (k < 1e-4) return;
      o.scale.set(k, p.flat ? k * 0.15 : k, k); o.updateMatrix(); this.puffs.setMatrixAt(live, o.matrix); this.puffs.setColorAt(live++, col.set(p.color));
    });
    this.puffs.count = live; if (live) this.puffs.instanceColor.needsUpdate = true;
    this.puffs.instanceMatrix.needsUpdate = true;

    // markers
    this.teams.count = view.team.length;
    view.team.forEach((q, i) => { o.position.set(q.x, 0.032, q.z); o.rotation.set(0, 0, 0); o.scale.setScalar(1); o.updateMatrix(); this.teams.setMatrixAt(i, o.matrix); this.teams.setColorAt(i, col.set(q.c)); });
    if (view.team.length) { this.teams.instanceMatrix.needsUpdate = true; this.teams.instanceColor.needsUpdate = true; }
    const { you, cue, land } = view;
    this.you.visible = !!you;
    this.arrow.visible = this.you.visible && you.y < 0.05;
    if (you) { this.you.position.set(you.x, 0.035, you.z); this.arrow.position.set(you.x, you.y + 2.12 + Math.sin(time * 5) * 0.05, you.z); this.arrow.rotation.y = time * 2; }
    this.land.visible = !!land;
    if (land) { this.land.position.set(land.x, 0.034, land.z); this.land.material.color.set(land.out ? '#ff3f4f' : '#ffffff'); }
    const on = cue && cue.x !== undefined;
    this.spot.visible = this.timer.visible = !!on;
    if (on) {
      const c = cue.kind === 'leave' ? '#ff3f4f' : cue.left < 0.25 ? '#4dff88' : cue.kind.startsWith('block') ? '#7fd4ff' : '#ffd23f';
      this.spot.material.color.set(c); this.timer.material.color.set(c);
      this.spot.position.set(cue.x, 0.038, cue.z); this.timer.position.copy(this.spot.position);
      this.timer.scale.setScalar(0.52 + Math.min(1.1, Math.max(0, cue.left)) * 1.5);
    }
  }
}
