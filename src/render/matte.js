// Collects coloured shapes into single meshes, so a whole beach is a handful of draw calls.
import { simplify } from './simplify.js';
import * as THREE from 'three';
import { mergeGeometries } from '../../vendor/addons/BufferGeometryUtils.js';
import { matte } from './surface.js';

const solid = matte({ vertexColors: true, facet: 0.35 });
export const paint = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...extra });

const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p3 = new THREE.Vector3();
const v = (a) => new THREE.Vector3(...a);

export class Parts {
  constructor() { this.geos = []; }
  // color: one colour, or (point, normal) => THREE.Color. bend: how much each point moves in the wind.
  add(geo, color, pos = [0, 0, 0], scale = [1, 1, 1], rot = [0, 0, 0], bend = null) {
    const g = geo.clone(), n = g.attributes.position.count, arr = new Float32Array(n * 4), local = geo.attributes.position;
    g.deleteAttribute('uv');
    g.applyMatrix4(m4.compose(v(pos), q.setFromEuler(e.set(...rot)), v(typeof scale === 'number' ? [scale, scale, scale] : scale)));
    const one = typeof color === 'function' ? null : new THREE.Color(color), nr = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      (one || color(p3.fromBufferAttribute(g.attributes.position, i), nr.fromBufferAttribute(g.attributes.normal, i))).toArray(arr, i * 4);
      arr[i * 4 + 3] = bend ? bend(p3.fromBufferAttribute(local, i)) : 0;
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 4));
    this.geos.push(g);
    return this;
  }
  ball(color, pos, scale, rot) { return this.add(SPHERE, color, pos, scale, rot); }
  build({ cast = true, receive = false, material = solid } = {}) {
    const geo = mergeGeometries(this.geos);
    this.geos.forEach((g) => g.dispose());
    const mesh = new THREE.Mesh(geo, material);
    const full = geo.index ? geo.index.count : 0;
    if (cast && full > 6000) {                           // a lighter copy for casting the shadow
      const a = geo.attributes, light = simplify({ position: a.position.array, normal: a.normal.array }, geo.index.array, 0, full, 0.05), all = new Uint32Array(full + light.length);
      all.set(geo.index.array); all.set(light, full); geo.setIndex(new THREE.BufferAttribute(all, 1)); geo.setDrawRange(0, full);
      mesh.onBeforeShadow = () => geo.setDrawRange(full, light.length); mesh.onAfterShadow = () => geo.setDrawRange(0, full);
    }
    mesh.castShadow = cast; mesh.receiveShadow = receive;
    return mesh;
  }
}
export const SPHERE = new THREE.SphereGeometry(1, 20, 14);
export const capsule = (r, len) => new THREE.CapsuleGeometry(r, len, 5, 12);
