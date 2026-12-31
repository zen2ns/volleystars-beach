// The shared look of everything solid: physically based, slightly faceted, with light soaking
// into skin, leaves and cloth (subsurface scattering) and a fine woven texture on fabric.
import * as THREE from 'three';
import { weaveNormal, noiseTexture } from './textures.js';

export const clock = { value: 0 };                  // seconds, shared by everything that moves in the wind

const HEAD_V = `
  attribute vec3 surf; varying vec3 vSurf; varying vec3 vRest; uniform float uTime;`;
const HEAD_F = `
  varying vec3 vSurf; varying vec3 vRest; uniform sampler2D uWeave; uniform float uFacet;`;

// Adds the light that has travelled through the material. sss: skin-like softness, thin: leaves and cloth.
export const SCATTER = (sss, thin) => `
  #if NUM_DIR_LIGHTS > 0
  {
    vec3 sL = directionalLights[0].direction, sC = directionalLights[0].color;
    float nl = dot(normal, sL), lit = 0.35 + 0.65 * clamp(directLight.color.g / max(sC.g, 1e-3), 0., 1.);
    float wrap = max(0., (nl + .5) / 1.5) - max(0., nl);
    float into = pow(max(0., dot(-geometryViewDir, sL)), 3.), edge = pow(1. - max(0., dot(normal, geometryViewDir)), 2.);
    vec3 soak = vec3(1., .42, .26) * (${sss}) * (wrap * .75 + into * edge * .7);
    soak += vec3(1., .95, .7) * (${thin}) * max(0., -nl) * (.35 + into);
    reflectedLight.directDiffuse += diffuseColor.rgb * RECIPROCAL_PI * sC * soak * lit;
  }
  #endif`;

// For people: each point carries its own roughness, softness and "is cloth".
export function personMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uTime: clock, uWeave: { value: weaveNormal() }, uFacet: { value: 0.22 } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>' + HEAD_V)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vSurf = surf; vRest = position;
        transformed += objectNormal * surf.z * .0004 * sin(uTime * 2.2 + position.y * 9.);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>' + HEAD_F)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSurf.x;')
      .replace('#include <normal_fragment_maps>', `
        vec3 facet = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
        normal = normalize(mix(normal, facet, uFacet));
        if (vSurf.z > .1) {
          vec2 wuv = abs(vRest.x) > .16 && vRest.y > .8 ? vRest.zy : vRest.xy;
          vec2 w = texture2D(uWeave, wuv * 5.).xy * 2. - 1.;
          normal = normalize(normal + vec3(w, 0.) * .3 * vSurf.z);
        }`)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>' + SCATTER('vSurf.y', 'vSurf.z * .25') + `
        { // a thin bright outline from the sky, so people stand out from the sand behind them
          float rim = pow(1. - max(0., dot(normal, geometryViewDir)), 3.) * (.35 + .65 * max(0., dot(normal, (viewMatrix * vec4(0., 1., 0., 0.)).xyz)));
          reflectedLight.directSpecular += vec3(.75, .88, 1.) * rim * .3; }`);
  };
  return m;
}

// For things: painted props. `thin` lets sunlight glow through (leaves, umbrellas, sails).
export function matte({ thin = 0, facet = 0, sway = 0, ...o } = {}) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.8, ...o });
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = clock; s.uniforms.uNoise = { value: noiseTexture() };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; varying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest; uniform sampler2D uNoise;')
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      { vec4 g = texture2D(uNoise, vRest.xz * .23 + vRest.y * .31); float k = g.r * .5 + g.g * .3 + g.b * .2;
        diffuseColor.rgb *= .72 + .56 * k; roughnessFactor = clamp(roughnessFactor + (g.g - .5) * .35, .05, 1.); }`);
    if (sway) s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      { float b = color.a; transformed.x += b * sin(uTime * 1.3 + position.z * .5 + position.x * .3) * ${sway.toFixed(3)}; transformed.y += b * sin(uTime * 2.1 + position.x * .9) * ${(sway * 0.6).toFixed(3)}; }`);
    if (facet) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      normal = normalize(mix(normal, normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))), ${facet.toFixed(2)}));`);
    if (thin) s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>' + SCATTER('0.', thin.toFixed(2)));
  };
  m.customProgramCacheKey = () => ['matte', thin, facet, sway].join();
  return m;
}
