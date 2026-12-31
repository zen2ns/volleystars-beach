// The beach: sand, sea, sky, court, net and props.
import * as THREE from 'three';
import { CONFIG as C } from '../config.js';
import { Parts, capsule, paint } from './matte.js';
import { matte, clock } from './surface.js';
import { makeSky, SUN, HAZE } from './sky.js';
import { Sea } from './sea.js';
import { sandNormal, rippleNormal, noiseTexture } from './textures.js';
import { SandMarks, marks, AREA } from './sand.js';
import { palm, grass } from './scenery.js';
import * as T from './props.js';
import { makeLand } from './land.js';
import { Character, STILL } from './character.js';
import { LOOKS } from '../looks.js';

const PEBBLE = new THREE.SphereGeometry(1, 6, 4);
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const wob = (x, z) => Math.sin(x * 0.35 + z * 0.21) * 0.5 + Math.sin(x * 0.13 - z * 0.29 + 2) * 0.5;

export function sandHeight(x, z) {
  const near = 1 - smooth(9, 13, Math.abs(x)) * 1;
  const nz = 1 - smooth(18, 24, Math.abs(z));
  const flat = near * nz;
  let h = wob(x, z) * 0.16 * (1 - flat);
  h += smooth(-13, -30, x) * 3.2;                       // dunes on the land side
  h -= smooth(9.5, 21, x) * 2.4;                        // slopes down into the sea
  return h;
}

const TOWELS = [[3, -7.6, -6.2, '#ffd23f'], [10, -7.5, -4.9, '#19b8a6'], [6, -7.9, 3.7, '#ff8fc0'], [5, -7.6, 5.4, '#5ab8f0'], [8, 8.2, -9.5, '#ffd23f']];      // look, x, z, colour
export const FANS = TOWELS.map((t) => t[0]);

export class World {
  // staged: leaves the building to the caller, one of `steps` at a time, so a loading screen can keep moving.
  constructor(scene, renderer, staged = false) {
    this.scene = scene;
    scene.fog = new THREE.Fog(HAZE, 55, 420);
    this.netShake = 0;
    this.steps = [
      () => { this.lights(); const { dome, light } = makeSky(renderer); scene.add(dome); scene.environment = light; scene.environmentIntensity = 0.5; },
      () => { this.sand = new SandMarks(); this.ground(); },
      () => { this.sea = new Sea(scene); },
      () => this.props(),
      () => this.crowd(),
    ];
    if (!staged) for (const build of this.steps) build();
  }

  lights() {
    const fill = new THREE.HemisphereLight('#bcd8f7', '#e0b27c', 0.42);
    const sun = new THREE.DirectionalLight('#ffdcae', 4.7);
    sun.position.copy(SUN).multiplyScalar(30);
    sun.castShadow = true;
    const c = sun.shadow.camera;
    c.left = -19; c.right = 19; c.top = 17; c.bottom = -17; c.near = 2; c.far = 62;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.035; sun.shadow.radius = 1.6;
    this.scene.add(fill, sun);
    fill.layers.enable(1); sun.layers.enable(1);
    this.sun = sun;
  }

  ground() {
    const g = new THREE.PlaneGeometry(150, 190, 75, 95);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, sandHeight(pos.getX(i), pos.getZ(i)));
    g.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95 });
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uSand: { value: sandNormal() }, uRipple: { value: rippleNormal() }, uNoise: { value: noiseTexture() }, uTime: clock, uMarks: marks });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vW; uniform sampler2D uSand, uRipple, uNoise, uMarks; uniform float uTime; float wet;
          float mark(vec2 p){ return texture2D(uMarks, p*vec2(${(0.5 / AREA.x).toFixed(5)}, -${(0.5 / AREA.z).toFixed(5)}) + .5).r; }`)
        .replace('#include <roughnessmap_fragment>', `
          vec4 n1 = texture2D(uNoise, vW.xz*.031), n2 = texture2D(uNoise, vW.xz*.21), n3 = texture2D(uNoise, vW.xz*1.9);
          float swash = sin(uTime*.65)*.75, shore = 13.6 + sin(vW.z*.22)*.55 + sin(vW.z*.71+1.)*.22 + (texture2D(uNoise, vW.xz*.09).g-.5)*.9;
          wet = smoothstep(shore-2.9, shore-.9, vW.x) ;
          float sheen = smoothstep(shore-1.1, shore + swash*.6, vW.x);
          float dip = texture2D(uSand, vW.xz*.19).a;
          vec3 sand = mix(vec3(.60,.435,.255), vec3(.76,.60,.39), n1.r*.55 + n2.g*.45);
          sand *= .80 + .26*dip + .16*(n3.b-.5) + .20*(n3.a-.5);
          float pit = mark(vW.xz);                                // damp and shaded in a dip, dry and bright on its rim
          sand *= clamp(1. + pit*(pit < 0. ? 6.5 : 4.), .55, 1.12);
          float cloud = smoothstep(.46, .64, texture2D(uNoise, vW.xz*.011 + uTime*vec2(.0035, .0015)).r);     // clouds drifting over, faint on the court
          sand *= 1. - cloud*mix(.09, .34, smoothstep(7., 16., max(abs(vW.x), abs(vW.z)*.72)))*vec3(1., .92, .8);
          sand = mix(sand, sand*vec3(.50,.45,.42), wet);
          diffuseColor.rgb = sand;
          float roughnessFactor = mix(.96, mix(.55, .16, sheen), wet);`)
        .replace('#include <normal_fragment_maps>', `
          { float away = length(vViewPosition), near = 1.-smoothstep(12., 55., away), dune = smoothstep(9.5, 14., -vW.x)*(1.-wet);
            vec2 a = (texture2D(uSand, vW.xz*.19).xy*2.-1.)*.85 + (texture2D(uSand, vW.zx*.071).xy*2.-1.)*.55;
            a += (texture2D(uRipple, vW.zx*vec2(.11,.09)).yx*2.-1.)*dune*.9;
            a *= mix(.25, 1., near)*(1.-wet*.85);
            const float E = .016;
            vec2 m = vec2(mark(vW.xz - vec2(E, 0.)) - mark(vW.xz + vec2(E, 0.)), mark(vW.xz - vec2(0., E)) - mark(vW.xz + vec2(0., E)))/(2.*E);
            a += clamp(m*.85, -.85, .85);
            normal = normalize(normal + (viewMatrix*vec4(a.x, 0., a.y, 0.)).xyz*.62); }`);
    };
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true;
    this.scene.add(m);
  }

  props() {
    const p = new Parts(), back = new Parts(), cloth = new Parts(), leaf = new Parts(), H = sandHeight, on = (z) => (Math.abs(z) > 20 ? back : p);      // back: too far away to need shadows
    const at = (x, z, turn = 0, size = 1, sink = 0) => T.place(on(z), [x, H(x, z) - sink, z], turn, size);
    let seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const [x, z, h, b, s = 1] of [[-13, -14, 6.4, 0.4], [-16.5, -8, 7.6, 0.25, 1.15], [-12.5, 15.5, 6.6, -0.3], [-18, 5, 7.4, 0.45, 1.1], [-20, -20, 8, 0.2, 1.2], [-9, -27, 6.8, 0.35], [4, -34, 7.4, 0.3, 1.1], [-3, -31, 6, -0.3], [-24, 14, 7.6, 0.3, 1.2], [-15, 26, 7, 0.4, 1.1], [3, 34, 7, -0.3]]) palm(on(z), leaf, x, H(x, z) - 0.2, z, h, b, s);
    // grass keeps clear of the tower, the boardwalk, the huts and the bar
    const taken = (x, z) => (Math.abs(x + 13) < 3.4 && Math.abs(z + 2) < 2.4) || (x < -11 && Math.abs(z - 1.9) < 1.1) || (x > -24 && x < -8 && Math.abs(z + 32.6) < 2.8) || (Math.abs(x - 0.4) < 3 && Math.abs(z + 28.3) < 2.8);
    for (let i = 0; i < 260; i++) { const x = -11.5 - r() * 20, z = -40 + r() * 80, s = 0.7 + r() * 0.8; if (!taken(x, z)) grass(leaf, x, H(x, z) - 0.03, z, s, i); }
    for (let i = 0; i < 26; i++) { const x = -11 + r() * 15, z = -27 - r() * 5, s = 0.6 + r() * 0.5; if (!taken(x, z)) grass(leaf, x, H(x, z) - 0.03, z, s, i); }

    // where people have settled down
    const cream = '#f1ebdc', shade = (x, z, c1, c2, lean = 0.18, turn = 0) => T.umbrella(on(z), cloth, [x, H(x, z) - 0.02, z], c1, c2, lean, turn);
    shade(-9.7, -5.5, '#e0a92e', cream); T.towel(cloth, H, -8.6, -6.1, 1.3, ['#c96a86', cream, '#e7a3b4']);
    shade(-9.9, 4.4, '#1f8f86', cream, 0.12); T.towel(cloth, H, -8.9, 5.6, 1.7, ['#d9a93c', cream, '#c9603a']);
    shade(9.6, -12, '#c4566f', cream, -0.15); T.towel(cloth, H, 8.6, -12.6, 0.4, ['#2b8f88', cream, '#83c4ba']);
    shade(9.8, 12.5, '#d1693a', cream, -0.12); shade(-5.6, -22, '#3f86b5', cream); shade(5.2, -22.6, '#e0a92e', cream, -0.1);
    const lounge = (x, z, turn, c) => T.lounger(on(z), cloth, [x, H(x, z), z], turn, c);
    lounge(9.2, 11.2, 1.45, '#e58a4e'); lounge(9.3, 13.6, 1.62, '#e58a4e'); T.sideTable(at(10.2, 12.4));
    lounge(-6.6, -21.4, 0.25, '#4f93bd'); lounge(-4.4, -21.3, -0.1, '#4f93bd'); lounge(4.4, -21.8, 0.1, '#e2b13f'); lounge(6.4, -21.9, -0.2, '#e2b13f');
    T.bag(at(-9.4, -6.9, 0.7), '#4b7da5', cream); T.bag(at(-9.7, 6.5, 1.9), '#c25f45', cream); T.bag(at(8.2, -11.1, -0.6), '#2b8f88', '#f2c230');
    T.cooler(at(-10.4, -4.3, 1.9), '#2f77aa'); T.cooler(at(10.4, 11.4, -1.2), '#d2452f'); T.beachBall(at(-8.7, 7.5), 0.24); T.flipflops(at(-7.6, -7.3, 1), '#e8505b'); T.flipflops(at(8.3, 11.9, -0.8), '#2f8fc0');

    T.tower(at(-13.4, -2, 0, 1, 0.05)); T.boardwalk(p, H, -27, -11.2, 1.9, 1.35);
    ['#dda636', '#2b8f88', '#cc6a83', '#4d8fb8', '#d2703c'].forEach((c, i) => T.hut(at(-22 + i * 3.1, -33 - (i % 2) * 0.7, 0.05 * Math.sin(i * 2.3)), c, i));
    T.bar(at(0.4, -28.5, 0.06));
    T.ropeFence(p, H, [[-12.3, 8.2], [-12.7, 10.6], [-12.9, 13], [-13.2, 17.6], [-13, 20.2], [-12.6, 22.8]]); T.ropeFence(p, H, [[-12.2, -8.6], [-12.4, -11], [-12.8, -16.4], [-12.4, -18.9], [-11.9, -21.4], [-11.7, -23.9]]);

    // by the water
    T.castle(at(8.9, 4.5, -0.9)); T.bucket(at(8.0, 5.5, 0.5), '#d8476a', '#f2c230');
    { const o = at(-10.9, 9.9, 0.55), up = [['#1f8f86', cream, 2.25, 0.27], ['#e8b23a', '#d2452f', 2.5, 0.28], [cream, '#3f86b5', 2.1, 0.26]]; T.boardRack(o); up.forEach(([c, s, l, w], i) => T.surfboard(o, l, w, c, s, [0.36, 0.02, -0.64 + i * 0.64], [0, 0, 0.27])); }
    T.rowboat(T.place(p, [11.1, H(11.1, 20.5) + 0.12, 20.5], -0.9, 1.15), '#3a8fb0');
    for (const [x, z, q] of [[11.3, -30, 1.7], [9.2, -28.6, 1.05], [12.6, -27.4, 0.8], [14.6, -31, 1.4], [16.8, -29, 1.0], [13.2, -33, 1.9], [11, 33, 1.5], [9, 31.5, 1], [13, 31, 0.9], [-12, 11.5, 0.42], [-11.5, -10.4, 0.36], [11.2, 7.9, 0.2], [10.9, -7.2, 0.26], [11.6, 1.2, 0.15]]) T.rock(at(x, z), q, x + z, [0, q * 0.3, 0]);
    for (let i = 0; i < 60; i++) { const x = 10.2 + r() * 2.6, z = -26 + r() * 52, q = 0.02 + r() * 0.035; p.add(PEBBLE, ['#cbb9a0', '#8d8378', '#e7d9c6', '#a08a78'][i % 4], [x, H(x, z) + q * 0.3, z], [q * 1.4, q * 0.6, q], [0, r() * 6, 0]); }
    T.driftwood(at(10.6, 16, 1.2));
    this.scene.add(p.build({ receive: true }), back.build({ cast: false }));
    this.scene.add(cloth.build({ material: matte({ vertexColors: true, thin: 0.75, side: THREE.DoubleSide, roughness: 0.9 }), receive: true }));
    this.scene.add(leaf.build({ material: matte({ vertexColors: true, thin: 0.8, sway: 0.13, side: THREE.DoubleSide, roughness: 0.55 }) }));

    this.scene.add(makeLand());

    this.boats = [];
    const sailMat = matte({ vertexColors: true, thin: 0.6, side: THREE.DoubleSide, roughness: 0.85 }), hullMat = matte({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.6 });
    const float = (x, z, s, turn, b, cl) => {
      const m = new THREE.Group(); m.add(b.build({ cast: false, material: hullMat })); if (cl) m.add(cl.build({ cast: false, material: sailMat }));
      m.traverse((q) => q.layers.enable(1)); m.position.set(x, -0.35, z); m.scale.setScalar(s); m.rotation.y = turn; this.scene.add(m); this.boats.push(m);
    };
    for (const [x, z, c, s, turn] of [[42, -46, '#d2452f', 1.5, -0.7], [70, 6, '#e0a92e', 1.8, 2.2], [38, 34, '#2f8fa8', 1.3, 0.5], [94, -66, '#3f86b5', 1.9, -1.1]]) { const b = new Parts(), cl = new Parts(); T.sailboat(b, cl, c); float(x, z, s, turn, b, cl); }
    for (const [x, z] of [[27, -24], [29, -2], [27, 20]]) { const b = new Parts(); T.buoy(T.place(b, [0, 0, 0])); float(x, z, 1.1, x + z, b); }
    this.gulls = [];
    for (let i = 0; i < 5; i++) { const g = T.gull(); g.userData = { r: 14 + i * 6, h: 9 + i * 1.6, sp: 0.16 + i * 0.02, o: i * 1.7 }; g.scale.setScalar(1.35); this.scene.add(g); this.gulls.push(g); }
  }

  crowd() {
    // a few friends watching from the towels
    const shirt = (main) => ({ main, dark: '#3f8fb0', trim: '#ffffff' });
    this.fans = TOWELS.map(([l, x, z, c]) => {
      const f = new Character(LOOKS[l], shirt(c));
      f.root.position.set(x, sandHeight(x, z), z);
      f.root.rotation.y = Math.atan2(-x, -z * 0.4);
      this.scene.add(f.root);
      return f;
    });
    this.cheer = 0;
  }

  // Lines, posts and net for this team size.
  setCourt(size) {
    if (this.court) { this.scene.remove(this.court); this.court.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); if (o.material.map) o.material.map.dispose(); } }); }
    const { w, l } = C.court.size[size], g = new THREE.Group(), { netTop, netBottom } = C.court;
    const tape = new Parts(), t = 0.09;
    const line = (x, z, a, b) => tape.add(new THREE.BoxGeometry(a, 0.03, b), '#2a5fa8', [x, 0.012, z]);
    line(-w, 0, t, l * 2 + t); line(w, 0, t, l * 2 + t); line(0, -l, w * 2, t); line(0, l, w * 2, t);
    g.add(tape.build({ cast: false, receive: true }));

    const posts = new Parts(), px = w + 0.55;
    for (const s of [-1, 1]) {
      posts.add(new THREE.CylinderGeometry(0.075, 0.075, netTop + 0.25, 12), '#ffffff', [s * px, (netTop + 0.25) / 2, 0]);
      posts.add(capsule(0.16, 1.15), s < 0 ? '#d1693a' : '#1f8f86', [s * px, 0.8, 0]);
      posts.ball('#ffd23f', [s * px, netTop + 0.28, 0], 0.12);
      for (let i = 0; i < 6; i++) posts.add(new THREE.CylinderGeometry(0.018, 0.018, 0.16, 8), i % 2 ? '#ffffff' : '#c9342f', [s * (w + 0.02), netTop + 0.12 + i * 0.16, 0]);
    }
    g.add(posts.build({ receive: true }));

    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const x = cv.getContext('2d'); x.strokeStyle = '#1d1b22'; x.lineWidth = 6; x.strokeRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set((px * 2) / 0.13, (netTop - netBottom) / 0.13); tex.anisotropy = 8;
    this.netGeo = new THREE.PlaneGeometry(px * 2, netTop - netBottom, 40, 6);
    const net = new THREE.Mesh(this.netGeo, new THREE.MeshStandardMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, roughness: 0.9, opacity: 0.85, depthWrite: false }));
    net.position.y = (netTop + netBottom) / 2;
    g.add(net);
    const bandT = new THREE.Mesh(new THREE.BoxGeometry(px * 2, 0.1, 0.035, 40, 1, 1), paint('#ffffff'));
    bandT.position.y = netTop - 0.05; bandT.castShadow = true;
    const bandB = new THREE.Mesh(new THREE.BoxGeometry(px * 2, 0.06, 0.03, 40, 1, 1), paint('#ffd23f'));
    bandB.position.y = netBottom; bandB.castShadow = true;
    g.add(bandT, bandB);
    this.bands = [bandT, bandB];
    this.bandBase = this.bands.map((b) => b.geometry.attributes.position.array.slice());
    this.netW = px;
    this.scene.add(g);
    this.court = g;
  }

  hitNet(x, dir, power) { this.netShake = Math.min(1, power); this.netX = x; this.netDir = dir; this.netT = 0; }

  update(dt, time) {
    clock.value = time; this.sea.mat.uniforms.t.value = time;
    this.boats.forEach((b, i) => { b.position.y = -0.3 + Math.sin(time * 0.9 + i) * 0.14; b.rotation.z = Math.sin(time * 0.7 + i * 2) * 0.06; });
    this.gulls.forEach((g) => {
      const u = g.userData, a = time * u.sp + u.o;
      g.position.set(18 + Math.cos(a) * u.r, u.h + Math.sin(a * 2) * 0.8, -12 + Math.sin(a) * u.r);
      g.rotation.y = -a; const f = Math.sin(time * 6 + u.o) * 0.45 * (Math.sin(a * 3) > -0.3 ? 1 : 0.1);
      for (const c of g.children) if (c.userData.s) c.rotation.z = f * c.userData.s;
    });
    this.cheer = Math.max(0, this.cheer - dt);
    this.fans.forEach((f, i) => f.pose({ ...STILL, mood: i, anim: this.cheer > i * 0.12 ? 'cheer' : i % 2 ? 'sit' : 'idle' }, dt, time));
    // net bulge
    if (this.netGeo && this.netShake > 0.005) {
      this.netT += dt;
      this.netShake *= Math.exp(-3.2 * dt);
      const amp = this.netShake * 0.38 * Math.cos(this.netT * 15) * this.netDir;
      const bend = (attr, base, k) => { for (let i = 0; i < attr.count; i++) { const d = (attr.getX(i) - this.netX) / 1.1; attr.setZ(i, (base ? base[i * 3 + 2] : 0) + amp * k * Math.exp(-d * d)); } attr.needsUpdate = true; };
      bend(this.netGeo.attributes.position, null, 1);
      this.bands.forEach((b, i) => bend(b.geometry.attributes.position, this.bandBase[i], 0.6));
    }
  }
}
