// Everything that happens to the picture after the scene is drawn: contact shadows (ambient occlusion),
// shafts of light, sharpening, tone mapping and the colour grade.
import * as THREE from 'three';
import { SUN } from './sky.js';

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const NOISE = 'float ign(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(.06711056,.00583715)))); }';
const VIEWPOS = 'uniform sampler2D depth; uniform mat4 invP; vec3 at(vec2 u){ vec4 p = invP*vec4(vec3(u, textureLod(depth, u, 0.).r)*2.-1., 1.); return p.xyz/p.w; }';

const AO = `${NOISE}${VIEWPOS} varying vec2 vUv; uniform vec2 px; uniform float focal;
  void main(){
    vec3 p = at(vUv); float z = -p.z;
    if (z > 45.) { gl_FragColor = vec4(1., 1., 0., 1.); return; }
    vec3 r = at(vUv+vec2(px.x,0.))-p, l = p-at(vUv-vec2(px.x,0.)), u = at(vUv+vec2(0.,px.y))-p, d = p-at(vUv-vec2(0.,px.y));
    vec3 n = normalize(cross(abs(r.z)<abs(l.z)?r:l, abs(u.z)<abs(d.z)?u:d));
    float R = .55, rad = min(R*focal/z, .16), a = ign(gl_FragCoord.xy)*6.2831, o = 0.;
    for (int i = 0; i < 8; i++) {
      float k = (float(i)+.5)/8.; a += 2.39996;
      vec3 q = at(vUv + vec2(cos(a)*px.x/px.y, sin(a))*rad*k) - p; float len = length(q);
      o += max(0., dot(n, q)/(len+1e-4) - .12) * smoothstep(R*1.6, R*.3, len);
    }
    gl_FragColor = vec4(clamp(1. - o/8.*2.7, 0., 1.), z/60., 0., 1.);
  }`;

const SHAFTS = `${NOISE} varying vec2 vUv; uniform sampler2D depth, color; uniform vec2 sun; uniform float power;
  void main(){
    vec2 s = (sun - vUv)/22.; vec2 u = vUv + s*ign(gl_FragCoord.xy); float l = 0., w = 1.;
    if (power > .001) for (int i = 0; i < 22; i++) {
      if (u.x > 0. && u.x < 1. && u.y > 0. && u.y < 1.) l += step(.99999, textureLod(depth, u, 0.).r)*w*min(dot(textureLod(color, u, 0.).rgb, vec3(.33)), 2.);
      w *= .955; u += s;
    }
    gl_FragColor = vec4(vec3(l/22.*power), 1.);
  }`;

const FINAL = `${NOISE}${VIEWPOS} varying vec2 vUv; uniform sampler2D color, ao, shafts; uniform vec2 aoPx; uniform vec2 px; uniform float exposure, sharp;
  float lum(vec2 u){ float l = dot(textureLod(color, u, 0.).rgb, vec3(.2126,.7152,.0722)); return l/(1.+l); }
  vec3 film(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14), 0., 1.); }
  void main(){
    vec3 c = textureLod(color, vUv, 0.).rgb;
    // sharpen: push each dot away from its neighbours in brightness, but hardly past the brightest or darkest of them (no halos)
    vec2 t = px*.5; float m = dot(c, vec3(.2126,.7152,.0722)); m = m/(1.+m);
    float a1 = lum(vUv+vec2(t.x,0.)), a2 = lum(vUv-vec2(t.x,0.)), a3 = lum(vUv+vec2(0.,t.y)), a4 = lum(vUv-vec2(0.,t.y));
    float to = clamp(m + (m-(a1+a2+a3+a4)*.25)*sharp, min(m, min(min(a1,a2),min(a3,a4)))*.93, min(.98, max(m, max(max(a1,a2),max(a3,a4)))*1.05));
    c *= clamp((to/(1.-to))/(m/(1.-m)+1e-5), .6, 1.6);
    #ifdef RICH
      float z = -at(vUv).z;
      // average the contact shadows, without letting them leak across edges
      float o = 0., w = 1e-4;
      for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) { vec2 s = texture2D(ao, vUv + vec2(float(x),float(y))*1.3*aoPx).rg; float k = max(0., 1.-abs(s.g*60.-z)*2.5/(1.+z*.12)); o += s.r*k; w += k; }
      o = z > 45. ? 1. : mix(1., o/w, smoothstep(.0, .02, w));
      c *= mix(vec3(.42,.33,.36), vec3(1.), o);
      c += textureLod(shafts, vUv, 0.).rgb*vec3(1.,.83,.58);
    #endif
    c = film(c*exposure);
    // grade: warm lights, cool shadows, a gentle S-curve
    float y = dot(c, vec3(.2126,.7152,.0722));
    c = mix(vec3(y), c, 1.2);
    c += mix(vec3(-.010,.004,.018), vec3(.018,.006,-.016), smoothstep(.1, .8, y));
    c = pow(max(c, 0.), vec3(1./2.2));
    c = mix(c, c*c*(3.-2.*c), .5);
    vec2 e = vUv-.5; c *= 1. - dot(e, e)*.34;
    c += (ign(gl_FragCoord.xy)-.5)/255.;
    gl_FragColor = vec4(c, 1.);
  }`;

// What to give up on a computer that cannot keep up, least visible first; sharpness goes last. samples: smoothing of edges,
// shadows: redraw them every so many frames, mirror: reflections in the sea, rich: contact shadows and light shafts, near: how close
// (metres) people get their full detail.
export const LEVELS = [
  { scale: 1, samples: 4, shadows: 1, mirror: 1, rich: 1, near: 10 },
  { scale: 1, samples: 2, shadows: 2, mirror: 1, rich: 1, near: 8 },
  { scale: 1, samples: 2, shadows: 2, mirror: 0, rich: 0, near: 6 },
  { scale: 0.85, samples: 2, shadows: 2, mirror: 0, rich: 0, near: 5 },
  { scale: 0.72, samples: 2, shadows: 3, mirror: 0, rich: 0, near: 4 },
  { scale: 0.6, samples: 2, shadows: 3, mirror: 0, rich: 0, near: 4 },
];

export class Post {
  constructor(renderer) {
    this.r = renderer; this.levels = LEVELS; this.level = 0; this.scale = 1; this.rich = true; this.onLevel = () => {};
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false;
    this.stage = new THREE.Scene(); this.stage.add(this.quad);
    const u = this.u = { depth: { value: null }, color: { value: null }, ao: { value: null }, shafts: { value: null }, invP: { value: new THREE.Matrix4() }, px: { value: new THREE.Vector2() }, aoPx: { value: new THREE.Vector2() }, sun: { value: new THREE.Vector2() }, power: { value: 0 }, focal: { value: 1 }, exposure: { value: 1.0 }, sharp: { value: 0.9 } };
    const mat = (f, defines = {}) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: VERT, fragmentShader: f, defines, depthTest: false, depthWrite: false });
    this.m = { ao: mat(AO), shafts: mat(SHAFTS), rich: mat(FINAL, { RICH: 1 }), plain: mat(FINAL) };
    this.v = new THREE.Vector3();
    // real time between frames, and how long the graphics card takes, so the picture can be made a little smaller on slow ones
    this.gl = renderer.getContext(); this.deep = !!(this.gl.getExtension('EXT_color_buffer_float') || this.gl.getExtension('EXT_color_buffer_half_float')); this.timer = this.gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.queue = []; this.ms = 0; this.gap = 0; this.count = 0; this.hold = 4000; this.spent = 0; this.cpu = 0; this.was = 0; this.stuck = false; this.then = 0;
  }

  resize(w, h, ratio, rich) {
    const L = LEVELS[this.level];
    this.size = [w, h, ratio]; this.want = rich; this.rich = rich && !!L.rich;
    const W = Math.max(2, Math.round(w * ratio * this.scale)), H = Math.max(2, Math.round(h * ratio * this.scale));
    for (const k of ['main', 'aoT', 'shT']) this[k]?.dispose();
    const depthTexture = new THREE.DepthTexture(W, H, THREE.UnsignedIntType);
    this.main = new THREE.WebGLRenderTarget(W, H, { type: this.deep ? THREE.HalfFloatType : THREE.UnsignedByteType, samples: L.samples, depthTexture });
    this.aoT = new THREE.WebGLRenderTarget(W >> 1, H >> 1, { depthBuffer: false });
    this.shT = new THREE.WebGLRenderTarget(W >> 2, H >> 2, { type: THREE.HalfFloatType, depthBuffer: false });
    const u = this.u;
    u.depth.value = depthTexture; u.color.value = this.main.texture; u.ao.value = this.aoT.texture; u.shafts.value = this.shT.texture;
    u.px.value.set(2 / W, 2 / H); u.aoPx.value.set(1 / (W >> 1), 1 / (H >> 1));
    u.sharp.value = 0.9 + (1 - this.scale) * 2.5;          // a smaller picture needs a bit more
  }

  pass(material, target) { this.quad.material = material; this.r.setRenderTarget(target); this.r.render(this.stage, this.cam); }

  render(scene, camera, before) {
    const { r, u } = this, q = this.begin();
    r.info.autoReset = false; r.info.reset();
    camera.updateMatrixWorld();
    if (before) before();
    r.setRenderTarget(this.main); r.render(scene, camera);
    if (this.rich) {
      u.invP.value.copy(camera.projectionMatrixInverse);
      u.focal.value = camera.projectionMatrix.elements[5] * 0.5;
      const facing = this.v.set(0, 0, -1).applyQuaternion(camera.quaternion).dot(SUN);
      this.v.copy(SUN).multiplyScalar(100).add(camera.position).project(camera);
      u.sun.value.set(this.v.x * 0.5 + 0.5, this.v.y * 0.5 + 0.5); u.power.value = 0.34 * Math.max(0, Math.min(1, facing * 2 - 0.3));
      this.pass(this.m.ao, this.aoT); this.pass(this.m.shafts, this.shT);
    }
    this.pass(this.rich ? this.m.rich : this.m.plain, null);
    this.end(q);
  }

  begin() {
    if (!this.timer || this.queue.length > 6) return null;
    const q = this.gl.createQuery(); this.gl.beginQuery(this.timer.TIME_ELAPSED_EXT, q); return q;
  }
  end(q) {
    const { gl, queue } = this;
    if (q) { gl.endQuery(this.timer.TIME_ELAPSED_EXT); queue.push(q); }
    while (queue.length && gl.getQueryParameter(queue[0], gl.QUERY_RESULT_AVAILABLE)) {
      const d = queue.shift(), ms = gl.getQueryParameter(d, gl.QUERY_RESULT) / 1e6; gl.deleteQuery(d); this.last1 = ms;
      if (!gl.getParameter(this.timer.GPU_DISJOINT_EXT) && ms < 200) { this.ms = this.ms ? this.ms * 0.92 + ms * 0.08 : ms; }
    }
    // Only frames that really come late count. (The graphics card's own time is no guide: laptops slow it down to save
    // power whenever it has time to spare.)
    const now = performance.now(), gap = now - this.then; this.then = now;
    if (gap > 1000 || !this.size) return;                                   // back from another tab
    const slow = Math.min(gap, 120); this.gap = this.gap ? this.gap * 0.95 + slow * 0.05 : slow; this.count++; this.spent += slow;
    const work = this.cpu > this.gap * 0.5;                                 // neither busy: the screen itself is slow, or saving power
    const late = this.gap > 19.5 && !this.stuck && (!this.ms || this.ms > this.gap * 0.5 || (work && this.level < 2));
    if (late && this.spent > 1500 && this.count > 12 && this.level < LEVELS.length - 1) {
      if (!this.level) this.was = this.gap;
      if (this.level > 3 && this.gap > this.was * 0.93) { this.stuck = true; this.setLevel(0); return; }      // none of it helped: give the looks back
      this.hold = Math.min(120000, this.hold * 2);                          // wait longer before trying more again
      // far too slow: do not crawl through every step
      this.setLevel(this.level + (this.gap > 45 && this.level < LEVELS.length - 2 ? 2 : 1));
    } else if (this.level && this.gap < 17.5 && this.spent > this.hold) this.setLevel(this.level - 1);
  }
  setLevel(n) {
    this.level = n; this.scale = LEVELS[n].scale; this.ms = this.gap = this.count = this.spent = 0;
    if (this.size) this.resize(...this.size, this.want);
    this.onLevel(LEVELS[n]);
  }
}
