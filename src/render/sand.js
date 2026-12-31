// Marks in the sand. A height map of the court area that feet, dives and the ball press into; the sand's shader
// reads it to shade every dip and raised rim. Marks fill in again slowly.
import * as THREE from 'three';
import { noiseTexture } from './textures.js';

export const AREA = { x: 7.5, z: 12 };                 // half size of the marked area, metres
const W = 1024, H = 1638, MAX = 96, FILL = 20;         // FILL: seconds for a mark to fade by about two thirds

export const marks = { value: null };                  // the height map, in metres, for the sand's shader

export class SandMarks {
  constructor() {
    this.map = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, format: THREE.RedFormat, depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    marks.value = this.map.texture;
    this.cam = new THREE.OrthographicCamera(-AREA.x, AREA.x, AREA.z, -AREA.z, -1, 1);
    const blend = { transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
    const geo = new THREE.PlaneGeometry(2, 2);
    this.deep = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1); this.deep.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('deep', this.deep);
    this.quads = new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({
      ...blend, uniforms: { n: { value: noiseTexture() } },
      vertexShader: 'attribute float deep; varying vec2 vP, vW; varying float vD; void main(){ vP = position.xy; vD = deep; vec4 w = instanceMatrix*vec4(position, 1.); vW = w.xy; gl_Position = projectionMatrix*viewMatrix*w; }',
      // a hollow with a pushed-up rim, its edge broken up a little so no two look stamped
      fragmentShader: `varying vec2 vP, vW; varying float vD; uniform sampler2D n;
        void main(){ float q = length(vP) + (texture2D(n, vW*.9).g - .5)*.42 + (texture2D(n, vW*2.3).b - .5)*.2;
          float dip = 1. - smoothstep(.25, .68, q), rim = smoothstep(.5, .72, q)*(1. - smoothstep(.74, .98, q)), a = 1. - smoothstep(.72, .98, q);
          if (vD < 0.) { a *= smoothstep(-.35, .15, vP.y); rim *= .6; }          // dragged along: leave the groove behind open
          gl_FragColor = vec4(abs(vD)*(rim*.42 - dip)*(vD < 0. ? smoothstep(-.35, .15, vP.y) : 1.), 0., 0., a); }`,
    }), MAX);
    this.quads.frustumCulled = false; this.quads.count = 0;
    this.stage = new THREE.Scene(); this.stage.add(this.quads);
    this.wipe = new THREE.Mesh(new THREE.PlaneGeometry(AREA.x * 2, AREA.z * 2), new THREE.ShaderMaterial({ ...blend, uniforms: { k: { value: 0 } }, vertexShader: 'void main(){ gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.); }', fragmentShader: 'uniform float k; void main(){ gl_FragColor = vec4(0., 0., 0., k); }' }));
    this.fade = new THREE.Scene(); this.fade.add(this.wipe);
    this.o = new THREE.Object3D(); this.wait = 0; this.fresh = true;
  }

  // Press a hollow: a, b are half its length and width (rim included), yaw the way it points, deep its depth in metres.
  // A negative depth is a drag: its back end joins the groove already there (yaw: see drag in main.js).
  press(x, z, a, b, yaw, deep) {
    const i = this.quads.count;
    if (i >= MAX || Math.abs(x) > AREA.x - a || Math.abs(z) > AREA.z - a) return;
    const { o } = this;
    o.position.set(x, -z, 0); o.rotation.set(0, 0, yaw); o.scale.set(b, a, 1); o.updateMatrix();   // map: right = +x, up = -z
    this.quads.setMatrixAt(i, o.matrix); this.deep.array[i] = deep; this.quads.count = i + 1;
  }

  // Once per frame, before the scene is drawn.
  update(r, dt) {
    this.wait += dt;
    const fill = this.wait > 0.5;
    if (!this.fresh && !fill && !this.quads.count) return;
    const auto = r.autoClear, shadows = r.shadowMap.autoUpdate; r.autoClear = false; r.shadowMap.autoUpdate = false;
    r.setRenderTarget(this.map);
    if (this.fresh) { const a = r.getClearAlpha(); r.setClearAlpha(0); r.clearColor(); r.setClearAlpha(a); this.fresh = false; }
    if (fill) { this.wipe.material.uniforms.k.value = 1 - Math.exp(-this.wait / FILL); this.wait = 0; r.render(this.fade, this.cam); }
    if (this.quads.count) { this.quads.instanceMatrix.needsUpdate = true; this.deep.needsUpdate = true; r.render(this.stage, this.cam); this.quads.count = 0; }
    r.setRenderTarget(null); r.autoClear = auto; r.shadowMap.autoUpdate = shadows;
  }
}
