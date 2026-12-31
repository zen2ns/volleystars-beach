// Head and shoulders pictures of the players for their cards, taken with the same models as the game.
import * as THREE from 'three';
import { Character, STILL } from './character.js';
import { TEAMS } from '../looks.js';

const W = 240, H = 240, done = new Map();
let stage, cam, target;

export const portrait = (look) => done.get(look);

const BRIGHT = Uint8Array.from({ length: 256 }, (_, i) => 255 * Math.pow(i / 255, 1 / 2.2));

// Resolves to the picture's address. Reads it back without making the game wait for the graphics card.
export async function takePortrait(renderer, look) {
  if (done.has(look)) return done.get(look);
  if (!stage) {
    stage = new THREE.Scene(); cam = new THREE.PerspectiveCamera(13, W / H, 0.1, 20);
    const key = new THREE.DirectionalLight('#ffe9cc', 3); key.position.set(3, 4, 5);
    const rim = new THREE.DirectionalLight('#bfe0ff', 1.6); rim.position.set(-4, 3, -3);
    stage.add(new THREE.HemisphereLight('#dcecff', '#e6bd8c', 1.5), key, rim);
    target = new THREE.WebGLRenderTarget(W, H, { samples: 4 });
  }
  const c = new Character(look, TEAMS[0]); c.phase = 0; c.habit = 4; c.habitT = 99;
  for (let i = 0; i < 40; i++) c.pose({ ...STILL, mood: 0 }, 0.03, 0);
  c.root.rotation.y = -0.22; stage.add(c.root); c.root.updateMatrixWorld(true);
  const o = new THREE.Vector3().setFromMatrixPosition(c.bones[2].matrixWorld), px = new Uint8Array(W * H * 4);
  cam.position.set(0, o.y + 0.16, o.z + 3.5); cam.lookAt(0, o.y + 0.08, 0);
  const color = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha(), shadows = renderer.shadowMap.autoUpdate;
  renderer.shadowMap.autoUpdate = false; renderer.setClearColor(0, 0); renderer.setRenderTarget(target); renderer.clear(); renderer.render(stage, cam);
  const read = renderer.readRenderTargetPixelsAsync(target, 0, 0, W, H, px);
  renderer.setRenderTarget(null); renderer.setClearColor(color, alpha); renderer.shadowMap.autoUpdate = shadows;
  stage.remove(c.root); c.dispose();
  await read;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const x = cv.getContext('2d'), img = x.createImageData(W, H);
  for (let r = 0; r < H; r++) for (let i = 0; i < W * 4; i += 4) {         // flip, undo the edge blending with nothing, and brighten for the screen
    const s = (H - 1 - r) * W * 4 + i, d = r * W * 4 + i, a = px[s + 3];
    for (let k = 0; k < 3; k++) img.data[d + k] = a ? BRIGHT[Math.min(255, Math.round(255 * px[s + k] / a))] : 0;
    img.data[d + 3] = a;
  }
  x.putImageData(img, 0, 0);
  const url = URL.createObjectURL(await new Promise((ok) => cv.toBlob(ok))); done.set(look, url);
  return url;
}
