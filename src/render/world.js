// The beach: sand, sea, sky, court, net and props.
import * as THREE from 'three';
import { CONFIG as C } from '../config.js';
import { Parts, capsule, paint } from './matte.js';
import { matte, clock } from './surface.js';
import { makeSky, SUN, HAZE } from './sky.js';
import { Sea } from './sea.js';
import { sandNormal, rippleNormal, noiseTexture } from './textures.js';
import { SandMarks, marks, AREA } from './sand.js';
import { rock, hill, palm, grass, umbrella, sail } from './scenery.js';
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

export class World {
  constructor(scene, renderer) {
    this.scene = scene;
    scene.fog = new THREE.Fog(HAZE, 55, 420);
    this.lights();
    const { dome, light } = makeSky(renderer);
    scene.add(dome); scene.environment = light; scene.environmentIntensity = 0.5;
    this.sand = new SandMarks();
    this.ground();
    this.sea = new Sea(scene);
    this.props();
    this.crowd();
    this.netShake = 0;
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
    const p = new Parts(), cloth = new Parts(), leaf = new Parts(), wood = ['#c9b79c', '#bda98c', '#d2c2a8', '#b5a286'];
    let seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const [x, z, h, b, s = 1] of [[-13, -14, 6.4, 0.4], [-16.5, -8, 7.6, 0.25, 1.15], [-12.5, 15.5, 6.6, -0.3], [-18, 5, 7.4, 0.45, 1.1], [-20, -20, 8, 0.2, 1.2], [-9, -27, 6.8, 0.35], [4, -34, 7.4, 0.3, 1.1], [-3, -31, 6, -0.3], [-24, 14, 7.6, 0.3, 1.2], [-15, 26, 7, 0.4, 1.1], [3, 34, 7, -0.3]]) palm(p, leaf, x, sandHeight(x, z) - 0.2, z, h, b, s);
    for (let i = 0; i < 230; i++) { const x = -11.5 - r() * 20, z = -40 + r() * 80; if (Math.abs(x + 13.5) < 2.4 && Math.abs(z + 2) < 2.6) continue; grass(leaf, x, sandHeight(x, z) - 0.03, z, 0.7 + r() * 0.8, i); }
    for (let i = 0; i < 26; i++) { const x = -11 + r() * 15, z = -27 - r() * 5; grass(leaf, x, sandHeight(x, z) - 0.03, z, 0.6 + r() * 0.5, i); }

    const towel = (x, z, a, c1, c2) => {
      for (let i = 0; i < 9; i++) { const k = i - 4, tx = x + Math.sin(a) * k * 0.21, tz = z + Math.cos(a) * k * 0.21; p.add(new THREE.BoxGeometry(0.95, 0.022, 0.212, 6, 1, 1), i % 4 === 1 ? c1 : c2, [tx, sandHeight(tx, tz) + 0.03 + Math.sin(k * 1.7) * 0.007, tz], 1, [0, a, Math.sin(k * 2.3) * 0.012]); }
    };
    const shade = (x, z, c1, c2, lean = 0.18) => umbrella(p, cloth, x, sandHeight(x, z), z, c1, c2, lean);
    shade(-9.7, -5.5, '#e0a92e', '#f1ebdc'); towel(-8.6, -6.1, 1.3, '#c96a86', '#efe7da');
    shade(-9.9, 4.4, '#1f8f86', '#f1ebdc', 0.12); towel(-8.9, 5.6, 1.7, '#d9a93c', '#efe7da');
    shade(9.6, -12, '#c4566f', '#f1ebdc', -0.15); towel(8.6, -12.6, 0.4, '#2b8f88', '#efe7da');
    shade(9.8, 12.5, '#e0a92e', '#d1693a', -0.12);
    shade(-5, -22, '#3f86b5', '#f1ebdc'); shade(3.6, -23, '#e0a92e', '#f1ebdc', -0.1);
    // things people bring
    const bag = (x, z, c) => { const y = sandHeight(x, z); p.ball(c, [x, y + 0.17, z], [0.26, 0.2, 0.15]); p.add(new THREE.TorusGeometry(0.13, 0.013, 5, 12, Math.PI), '#6b4a34', [x, y + 0.3, z]); };
    bag(-9.4, -6.9, '#4b6d8f'); bag(-9.7, 6.4, '#a4553f');
    p.add(new THREE.BoxGeometry(0.62, 0.34, 0.4), '#2f6f9e', [-10.3, sandHeight(-10.3, -4.2) + 0.17, -4.2], 1, [0, 0.4, 0]); p.add(new THREE.BoxGeometry(0.66, 0.08, 0.44), '#ece7dc', [-10.3, sandHeight(-10.3, -4.2) + 0.38, -4.2], 1, [0, 0.4, 0]);

    // lifeguard hut, board by board
    const hx = -13.5, hz = -2, hy = sandHeight(hx, hz);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.add(new THREE.CylinderGeometry(0.07, 0.085, 2.1, 7), '#8f775c', [hx + sx * 1.05, hy + 0.65, hz + sz * 1.05]);
    for (const s of [-1, 1]) for (const d of [-1, 1]) p.add(new THREE.BoxGeometry(0.05, 0.09, 2.5), '#8f775c', [hx + s * 1.05, hy + 0.85, hz], 1, [d * 0.55, 0, 0]);
    for (let i = 0; i < 11; i++) p.add(new THREE.BoxGeometry(0.24, 0.07, 2.9), wood[i % 4], [hx - 1.25 + i * 0.25, hy + 1.65, hz]);
    for (let i = 0; i < 9; i++) p.add(new THREE.BoxGeometry(2.05, 0.155, 2.05), i < 2 ? '#c9572f' : ['#ebe5d8', '#e2dbcb'][i % 2], [hx, hy + 1.78 + i * 0.163, hz], [1 + (i % 2) * 0.006, 1, 1 + (i % 2) * 0.006]);
    p.add(new THREE.BoxGeometry(0.08, 0.74, 1.27), '#f3eee3', [hx + 1.03, hy + 2.6, hz]); p.add(new THREE.BoxGeometry(0.1, 0.6, 1.13), '#2b4a58', [hx + 1.035, hy + 2.6, hz]); p.add(new THREE.BoxGeometry(0.12, 0.6, 0.05), '#f3eee3', [hx + 1.035, hy + 2.6, hz]);
    for (let i = 0; i < 5; i++) p.add(new THREE.CylinderGeometry(1.75 - i * 0.36, 2.05 - i * 0.36, 0.17, 4), i % 2 ? '#a9472a' : '#b9502f', [hx, hy + 3.3 + i * 0.165, hz], 1, [0, Math.PI / 4, 0]);
    for (const s of [-1, 1]) { p.add(new THREE.BoxGeometry(0.05, 0.05, 2.8), '#8f775c', [hx + 1.35, hy + 2.3, hz + s * 0.0]); p.add(new THREE.BoxGeometry(0.05, 0.75, 0.05), '#8f775c', [hx + 1.35, hy + 1.95, hz + s * 1.35]); }
    for (let i = 0; i < 6; i++) p.add(new THREE.BoxGeometry(0.75, 0.05, 0.2), wood[i % 4], [hx + 1.45 + i * 0.24, hy + 1.45 - i * 0.3, hz], 1, [0, Math.PI / 2, 0]);
    for (const s of [-1, 1]) p.add(new THREE.BoxGeometry(2.1, 0.09, 0.05), '#8f775c', [hx + 2.05, hy + 0.7, hz + s * 0.4], 1, [0, 0, -0.9]);
    p.add(new THREE.TorusGeometry(0.27, 0.075, 8, 18), (q, n) => new THREE.Color(Math.floor((Math.atan2(q.y - hy - 2.35, q.z - hz + 1.02) / Math.PI + 1) * 4) % 2 ? '#c9452f' : '#f3eee3'), [hx + 1.4, hy + 2.0, hz - 1.0], 1, [0, Math.PI / 2, 0]);

    // beach huts behind the far court
    ['#d9a93c', '#2b8f88', '#c4667f', '#4d8fb8', '#cf6f3c'].forEach((c, i) => {
      const x = -22 + i * 3.1, z = -33 - (i % 2) * 0.8, y = sandHeight(x, z), k = new THREE.Color(c).lerp(new THREE.Color('#cdbfa8'), 0.18);
      for (let s = 0; s < 11; s++) p.add(new THREE.BoxGeometry(0.2, 2.3, 2.2), s % 2 ? k : '#e9e2d4', [x - 1.0 + s * 0.2, y + 1.1, z], [1, 1, 1 + (s % 2) * 0.01]);
      p.add(new THREE.BoxGeometry(0.86, 1.62, 0.1), '#f3eee3', [x, y + 0.75, z + 1.1]); p.add(new THREE.BoxGeometry(0.74, 1.5, 0.12), k.clone().multiplyScalar(0.7), [x, y + 0.75, z + 1.11]);
      for (const s of [-1, 1]) p.add(new THREE.BoxGeometry(1.6, 0.1, 2.6), '#7d6a58', [x + s * 0.62, y + 2.72, z], 1, [0, 0, -s * 0.7]);
      p.add(new THREE.CylinderGeometry(1.24, 1.24, 2.1, 3), '#e9e2d4', [x, y + 2.42, z], [1, 1, 0.68], [-Math.PI / 2, 0, 0]);
    });

    // sandcastle, bucket, surfboards, rocks, driftwood
    const sc = [8.9, 4.5], sy = sandHeight(...sc), wetSand = '#b98f5c';
    p.add(new THREE.CylinderGeometry(0.62, 0.82, 0.4, 14), wetSand, [sc[0], sy + 0.18, sc[1]]);
    for (const [a, b, h] of [[0.4, 0.3, 0.6], [-0.4, 0.3, 0.5], [0.05, -0.4, 0.75], [0, 0, 0.95]]) { p.add(new THREE.CylinderGeometry(0.16, 0.2, h, 10), '#c49b67', [sc[0] + a, sy + 0.3 + h / 2, sc[1] + b]); p.add(new THREE.ConeGeometry(0.2, 0.26, 10), wetSand, [sc[0] + a, sy + 0.42 + h, sc[1] + b]); }
    p.add(new THREE.CylinderGeometry(0.2, 0.15, 0.34, 14, 1, true), '#c7415f', [sc[0] - 0.9, sy + 0.17, sc[1] + 0.8]); p.add(new THREE.CylinderGeometry(0.185, 0.185, 0.02, 12), wetSand, [sc[0] - 0.9, sy + 0.28, sc[1] + 0.8]);
    for (const [x, z, c, s] of [[-10.6, 9.5, '#1f8f86', '#f1ebdc'], [-11.2, 9.8, '#e0a92e', '#c9452f'], [-11.8, 10, '#e9e2d4', '#3f86b5']]) { const y = sandHeight(x, z); p.ball(c, [x, y + 1.05, z], [0.29, 1.35, 0.045], [-0.12, 0.7, 0.05]); p.ball(s, [x + 0.02, y + 1.05, z + 0.02], [0.055, 1.27, 0.045], [-0.12, 0.7, 0.05]); }
    for (const [x, z, q] of [[11.3, -30, 1.7], [9.2, -28.6, 1.1], [12.6, -27.6, 0.8], [14.6, -31, 1.4], [16.8, -29, 1.0], [11, 33, 1.5], [9, 31.5, 1], [-12, 11.5, 0.45], [-11.3, -10.5, 0.35], [11.2, 7.6, 0.22], [10.9, -7.2, 0.28], [11.6, 1.2, 0.16]]) rock(p, x, sandHeight(x, z) + q * 0.2, z, q, x + z);
    for (let i = 0; i < 60; i++) { const x = 10.2 + r() * 2.6, z = -26 + r() * 52, q = 0.02 + r() * 0.035; p.add(PEBBLE, ['#cbb9a0', '#8d8378', '#e7d9c6', '#a08a78'][i % 4], [x, sandHeight(x, z) + q * 0.3, z], [q * 1.4, q * 0.6, q], [0, r() * 6, 0]); }
    p.add(new THREE.CylinderGeometry(0.07, 0.13, 2.4, 7), '#a89880', [10.6, sandHeight(10.6, 16) + 0.08, 16], 1, [Math.PI / 2, 0, 0.5]);
    const solid = p.build({ receive: true }); this.scene.add(solid);
    this.scene.add(cloth.build({ material: matte({ vertexColors: true, thin: 0.75, side: THREE.DoubleSide, roughness: 0.9 }), receive: false }));
    const green = leaf.build({ material: matte({ vertexColors: true, thin: 0.8, sway: 0.13, side: THREE.DoubleSide, roughness: 0.55 }) }); this.scene.add(green);

    // headlands and islands
    const far = new Parts();
    for (const [x, z, a, b, c, q] of [[95, -125, 34, 11, 16, 3], [128, -98, 22, 7, 12, 8], [150, 60, 28, 9, 15, 5], [60, -165, 40, 8, 14, 11]]) hill(far, x, -1, z, a, b, c, q);
    for (const [x, z, a, b, c, q] of [[-62, -115, 46, 17, 26, 2], [-15, -135, 40, 11, 20, 9], [-100, -60, 38, 19, 24, 4], [-95, 50, 40, 18, 24, 6]]) hill(far, x, -1.5, z, a, b, c, q, false);
    const isles = far.build({ cast: false, material: matte({ vertexColors: true, facet: 0.5, roughness: 0.95 }) }); isles.layers.enable(1); this.scene.add(isles);

    this.boats = [];
    const sailMat = matte({ vertexColors: true, thin: 0.6, side: THREE.DoubleSide, roughness: 0.85 });
    for (const [x, z, c, s] of [[42, -46, '#c9452f', 1.5], [70, 6, '#e0a92e', 1.8], [38, 34, '#ece6da', 1.3], [58, -82, '#3f86b5', 1.9]]) {
      const b = new Parts(), cl = new Parts(), m = new THREE.Group();
      b.ball('#ece6da', [0, 0, 0], [0.8, 0.55, 2.1]); b.ball(c, [0, 0.1, 0], [0.83, 0.3, 2.14]); b.add(new THREE.BoxGeometry(0.95, 0.06, 2.3), '#a98a63', [0, 0.42, 0]);
      b.add(new THREE.CylinderGeometry(0.035, 0.055, 4.9, 7), '#8f775c', [0, 2.6, 0.25]); b.add(new THREE.CylinderGeometry(0.03, 0.03, 2.1, 6), '#8f775c', [0, 0.95, -0.85], 1, [Math.PI / 2, 0, 0]);
      cl.add(sail(3.9, 2.0, 0.28), '#f0eadc', [0, 1.0, 0.2]); cl.add(sail(3.2, -1.5, 0.22), c, [0, 0.9, 0.34]);
      m.add(b.build({ cast: false }), cl.build({ cast: false, material: sailMat }));
      m.traverse((q) => q.layers.enable(1));
      m.position.set(x, -0.35, z); m.scale.setScalar(s); m.rotation.y = z * 0.3;
      this.scene.add(m); this.boats.push(m);
    }
    this.gulls = [];
    for (let i = 0; i < 5; i++) {
      const g = new THREE.Group(), body = new Parts().ball('#eceae4', [0, 0, 0], [0.1, 0.09, 0.3]).ball('#eceae4', [0, 0.03, 0.27], [0.06, 0.06, 0.09]).ball('#d98a35', [0, 0.02, 0.38], [0.018, 0.018, 0.05]).build({ cast: false });
      g.add(body);
      for (const s of [-1, 1]) { const w = new THREE.Group(); w.add(new Parts().ball('#dfe2e4', [s * 0.42, 0, 0], [0.44, 0.018, 0.12]).ball('#3f434c', [s * 0.84, 0, -0.03], [0.14, 0.018, 0.06]).build({ cast: false })); w.userData.s = s; g.add(w); }
      g.userData = { r: 14 + i * 6, h: 9 + i * 1.6, sp: 0.16 + i * 0.02, o: i * 1.7 };
      g.scale.setScalar(1.5);
      this.scene.add(g); this.gulls.push(g);
    }
  }

  crowd() {
    // a few friends watching from the towels
    const shirt = (main) => ({ main, dark: '#3f8fb0', trim: '#ffffff' });
    this.fans = [[3, -7.6, -6.2, '#ffd23f'], [10, -7.5, -4.9, '#19b8a6'], [6, -7.9, 3.7, '#ff8fc0'], [5, -7.6, 5.4, '#5ab8f0'], [8, 8.2, -9.5, '#ffd23f']].map(([l, x, z, c]) => {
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
    if (this.court) { this.scene.remove(this.court); this.court.traverse((o) => o.isMesh && o.geometry.dispose()); }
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
