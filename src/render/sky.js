// The sky: worked out once from layered noise, kept as a picture, and used to light everything too.
import * as THREE from 'three';
import { noiseTexture } from './textures.js';

export const SUN = new THREE.Vector3(0.8, 0.52, -0.2).normalize();
export const HAZE = new THREE.Color('#cfe3ea');

const FRAG = `
  uniform sampler2D n; uniform vec3 sun, haze; uniform float disc; varying vec2 vUv;
  float layer(vec2 p){ return texture2D(n, p).r*.55 + texture2D(n, p*2.7+.31).r*.27 + texture2D(n, p*6.1+.7).g*.13 + texture2D(n, p*15.+.2).b*.05; }
  float puff(vec2 p){ float big = texture2D(n, p*.23+.13).r; return smoothstep(.47, .62, layer(p) + (big-.5)*.55); }
  void main(){
    float a = (vUv.x-.5)*6.2831853, e = (vUv.y-.5)*3.14159265;
    vec3 d = vec3(cos(e)*cos(a), sin(e), cos(e)*sin(a));
    float h = max(d.y, 0.), s = max(dot(d, sun), 0.);
    vec3 c = mix(haze, vec3(.26,.53,.80), 1.-exp(-h*5.));
    c = mix(c, vec3(.075,.25,.62), smoothstep(.15, .95, h));
    c += vec3(1.,.72,.42)*pow(s, 7.)*.22 + vec3(1.,.85,.6)*pow(s, 60.)*.5;
    // two layers of cloud, brighter where the sun reaches them
    vec2 p = d.xz/(h+.16)*.26; vec2 l = sun.xz*.012;
    float m = puff(p), shade = clamp((m - puff(p + l))*1.6 + .55, 0., 1.);
    vec3 lit = mix(vec3(.58,.66,.76), vec3(1.25,1.2,1.12), shade) + vec3(1.,.8,.5)*pow(s, 9.)*.6;
    c = mix(c, lit, m*.92*smoothstep(.015, .16, h));
    float wisp = smoothstep(.45, .8, layer(vec2(p.x*.5, p.y*1.9)+.4));
    c = mix(c, vec3(1.05), wisp*.28*smoothstep(.08, .4, h)*(1.-m));
    c = mix(c, vec3(9.,8.2,6.6), disc*smoothstep(.99955, .99985, s)*(1.-m*.6));
    if (d.y < 0.) c = mix(haze, vec3(.62,.52,.36), smoothstep(0., -.25, d.y));     // light bouncing up off the sand
    gl_FragColor = vec4(c, 1.);
  }`;

export function makeSky(renderer) {
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), s = new THREE.Scene();
  const mat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { n: { value: noiseTexture() }, sun: { value: SUN }, haze: { value: HAZE }, disc: { value: 0 } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: FRAG });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); quad.frustumCulled = false; s.add(quad);
  const bake = (w, disc) => {
    const t = new THREE.WebGLRenderTarget(w, w / 2, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    t.texture.wrapS = THREE.RepeatWrapping; t.texture.mapping = THREE.EquirectangularReflectionMapping;
    mat.uniforms.disc.value = disc; renderer.setRenderTarget(t); renderer.render(s, cam); renderer.setRenderTarget(null);
    return t;
  };
  const small = bake(512, 0), pm = new THREE.PMREMGenerator(renderer), light = pm.fromEquirectangular(small.texture).texture;
  small.dispose(); pm.dispose();
  const pano = bake(3072, 1).texture;
  mat.dispose(); quad.geometry.dispose();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: { m: { value: pano } },
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform sampler2D m; varying vec3 d; void main(){ vec3 k = normalize(d); gl_FragColor = vec4(texture2D(m, vec2(atan(k.z, k.x)*.15915494+.5, asin(clamp(k.y,-1.,1.))*.31830989+.5)).rgb, 1.); }`,
  }));
  dome.renderOrder = -1; dome.frustumCulled = false; dome.layers.enable(1);
  return { dome, light };
}
