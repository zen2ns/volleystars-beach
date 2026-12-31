// The sea: rolling normal-mapped water that mirrors the sky, islands and boats (planar reflection).
import * as THREE from 'three';
import { waterNormal, noiseTexture } from './textures.js';
import { SUN, HAZE } from './sky.js';

export const LEVEL = -0.42;

export class Sea {
  constructor(scene) {
    this.target = new THREE.WebGLRenderTarget(640, 360, { type: THREE.HalfFloatType });
    this.cam = new THREE.PerspectiveCamera(); this.cam.layers.set(1);
    this.matrix = new THREE.Matrix4(); this.tick = 0;
    const g = new THREE.PlaneGeometry(260, 420, 64, 80);
    g.rotateX(-Math.PI / 2); g.translate(11 + 130, LEVEL, 0);
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      uniforms: { t: { value: 0 }, waves: { value: waterNormal() }, noise: { value: noiseTexture() }, mirror: { value: this.target.texture }, mirrorM: { value: this.matrix }, mirrorOn: { value: 1 }, sun: { value: SUN }, haze: { value: HAZE } },
      vertexShader: `uniform float t; uniform mat4 mirrorM; varying vec3 w; varying float h; varying vec4 m;
        void main(){ vec3 p = position; float k = smoothstep(12., 34., p.x);
        h = sin(p.x*.32 - t*1.1 + sin(p.z*.13)*1.4)*.5 + sin(p.z*.27 + t*.8 + p.x*.11)*.3 + sin(p.x*.71 - p.z*.4 - t*1.6)*.2;
        m = mirrorM * vec4(p, 1.);
        p.y += h * mix(.04, .24, k); w = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
      fragmentShader: `uniform float t, mirrorOn; uniform sampler2D waves, noise, mirror; uniform vec3 sun, haze; varying vec3 w; varying float h; varying vec4 m;
        void main(){
          float shore = 13.6 + sin(w.z*.22)*.55 + sin(w.z*.71+1.)*.22, swash = sin(t*.65)*.75, d = w.x - shore - swash;
          d += (texture2D(noise, w.xz*.09).g-.5)*.9;
          if (d < 0.) discard;
          vec3 v = cameraPosition - w; float far = length(v); v /= far;
          vec2 a = texture2D(waves, w.xz*.055 + vec2(-t*.022, t*.009)).xy, b = texture2D(waves, w.xz*.17 + vec2(-t*.045, -t*.03)).xy, c2 = texture2D(waves, w.zx*.016 + vec2(t*.004, -t*.008)).xy;
          vec2 r = (a + b*.7 + c2*1.1 - 1.4) * mix(.55, .32, smoothstep(20., 130., far)) * smoothstep(0., 5., d);
          vec3 n = normalize(vec3(r.x, 1., r.y));
          float fres = .02 + .98*pow(1.-max(dot(n, v), 0.), 5.);
          // see-through shallows to deep water
          vec3 c = mix(vec3(.30,.62,.55), vec3(.05,.36,.42), smoothstep(0., 9., d));
          c = mix(c, vec3(.012,.13,.24), smoothstep(7., 65., d));
          c += vec3(.03,.16,.13)*max(h, 0.)*smoothstep(4., 16., d)*(.4 + .6*pow(max(dot(-v, sun), 0.), 2.));    // light through the crests
          vec3 up = mix(vec3(.72,.82,.86), vec3(.2,.42,.68), clamp(reflect(-v, n).y*1.6, 0., 1.));
          vec2 q = m.xy/m.w + r*vec2(.10,.16);
          vec3 sky = mix(up, texture2D(mirror, clamp(q, .002, .998)).rgb, mirrorOn);
          c = mix(c, sky, fres*.9);
          float g = max(dot(reflect(-v, n), sun), 0.);
          c += vec3(1.,.86,.62)*(pow(g, 260.)*7. + pow(g, 28.)*.16);
          // foam: the wet edge, then a few breaking lines rolling in
          float f = texture2D(noise, w.xz*.16 + vec2(-t*.02, 0.)).g, f2 = texture2D(noise, w.xz*.55 - vec2(t*.03, 0.)).b, lace = smoothstep(.36, .68, f*.55 + f2*.5);
          float edge = 1.-smoothstep(.08, .95, d), roll = sin(d*.62 - t*.75 + sin(w.z*.3)*.9 + f*2.5), line = smoothstep(.72, 1., roll)*(1.-smoothstep(4., 24., d));
          float foam = clamp(edge*(.35 + lace*.9) + line*lace*1.05, 0., 1.);
          c = mix(c, vec3(.96,.98,.97), foam);
          c = mix(c, haze, smoothstep(70., 250., far)*.85);
          gl_FragColor = vec4(c, clamp(mix(.35, 1., smoothstep(0., 5.5, d)) + foam*.6, 0., 1.));
        }`,
    });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.renderOrder = 1;
    scene.add(this.mesh);
  }

  // A small picture of the scenery from under the water, looking up.
  reflect(renderer, scene, camera) {
    if (!this.mat.uniforms.mirrorOn.value || this.tick++ % 2) return;
    const c = this.cam, p = camera.position, f = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    c.position.set(p.x, 2 * LEVEL - p.y, p.z);
    c.up.set(0, 1, 0); c.lookAt(p.x + f.x, 2 * LEVEL - p.y - f.y, p.z + f.z);
    c.projectionMatrix.copy(camera.projectionMatrix); c.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    c.updateMatrixWorld();
    this.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    const auto = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.target); renderer.render(scene, c); renderer.setRenderTarget(null);
    renderer.shadowMap.autoUpdate = auto;
  }
}
