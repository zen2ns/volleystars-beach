// Ties it together: runs the match at a fixed 60 steps a second and draws it as often as the screen allows.
import * as THREE from 'three';
import { CONFIG as C } from './config.js';
import { LOOKS, TEAMS } from './looks.js';
import { Match, DT } from './sim/match.js';
import { botInput } from './sim/bot.js';
import { World, FANS } from './render/world.js';
import { Character, STILL, prepare, isBuilt, dismiss } from './render/character.js';
import { B } from './render/rig.js';
import { portrait, takePortrait } from './render/portrait.js';
import { draft } from './sim/stats.js';
import { Post, LEVELS } from './render/post.js';
import { Effects } from './render/effects.js';
import { CameraRig } from './render/cameras.js';
import { Input } from './input.js';
import { UI, loadSettings } from './ui.js';
import { sfx, setMuted, initAudio } from './audio.js';

const params = new URLSearchParams(location.search);
const canvas = document.getElementById('view');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); } catch (e) {
  window.showFail('Your browser could not start 3D graphics. Try Chrome, Edge or Firefox with hardware acceleration turned on.');
  throw e;
}
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const settings = loadSettings();
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(54, 1, 0.08, 400);
// The loading screen (in index.html): how far along we are, from 0 to 1, and a chance for the browser to draw it.
const loading = (share, words) => {
  window.loadTo(share, words);
  return new Promise((ok) => { requestAnimationFrame(() => setTimeout(ok)); setTimeout(ok, 80); });       // the timer is for hidden tabs, which never draw
};
// Everybody in the first match and the people watching are made in the background meanwhile.
let firstDraft = draft(LOOKS, settings.look, settings.teamSize);
const cast = [...new Set([settings.look, ...firstDraft, ...FANS])].map((i) => LOOKS[i]);
prepare(cast, 0);
await loading(0.3, 'Raking the sand');
const world = new World(scene, renderer, true);
const WORDS = ['Raking the sand', 'Raking the sand', 'Filling the sea', 'Planting palm trees', 'Seating the crowd'];
const [crowd] = world.steps.splice(-1);
for (let i = 0; i < world.steps.length; i++) { world.steps[i](); prepare(cast, 0); await loading(0.36 + i * 0.07, WORDS[i + 1]); }
const post = new Post(renderer);
const fx = new Effects(scene);
const rig = new CameraRig(camera);
const input = new Input(canvas);

while (!cast.every(isBuilt)) { prepare(cast, 40); await loading(0.6 + 0.32 * cast.filter(isBuilt).length / cast.length, 'Warming up the players'); }
crowd();

const hero = new Character(LOOKS[settings.look], TEAMS[0]);     // the one standing beside the menu
hero.root.position.set(0.75, 0, 13.2); hero.root.rotation.y = -0.45;
scene.add(hero.root);

let match, people = [], state = 'menu', time = 0, slow = 0, acc = 0, botState = {};
const prev = { b: {}, p: [] };                  // positions one step ago, for smooth drawing
const spin = { axis: new THREE.Vector3(1, 0, 0), speed: 0 };
const view = { p: { x: 0, y: 0, z: 6 }, b: { x: 0, y: 1, z: 6 } };
const useBot = params.has('bot');

function newMatch(demo) {
  const who = firstDraft || draft(LOOKS, settings.look, settings.teamSize); firstDraft = null;       // who everybody is: you, your teammates, the rivals
  match = new Match({
    size: settings.teamSize, difficulty: demo ? 'medium' : settings.difficulty, points: settings.points,
    seed: params.has('seed') ? Number(params.get('seed')) : (Math.random() * 1e9) | 0, human: !demo,
    cards: who.map((i) => LOOKS[i].stats),
  });
  for (const c of people) { scene.remove(c.root); c.dispose(); }
  people = match.players.map((p) => {
    const c = new Character(LOOKS[who[p.id]], TEAMS[p.team.i]);
    scene.add(c.root);
    return c;
  });
  world.setCourt(match.size);
  input.turn = 0; input.mouse = null;
  acc = 0; slow = 0; botState = {};
  fx.tr.length = 0;
  rig.snap = true;
  remember();
}

function remember() {
  const b = match.ball; prev.b = { x: b.x, y: b.y, z: b.z };
  match.players.forEach((p, i) => { prev.p[i] = { x: p.x, y: p.y, z: p.z, yaw: p.yaw }; });
}

// ------------------------------------------------------------------ switching screens

function go(to) {
  state = to;
  input.setActive(to === 'play');
  hero.root.visible = to === 'menu';
  ui.show(to);
}
const start = () => { newMatch(false); go('play'); if (!useBot) input.lock(); };
let pausedAt = 0;
const pause = () => { if (state === 'play') { go('pause'); pausedAt = performance.now(); } };

const ui = new UI(settings, {
  play: start,
  resume: () => { go('play'); input.lock(); },
  menu: () => { newMatch(true); go('menu'); },
  pause,
  setting: (k) => {
    if (k === 'look') { hero.setLook(LOOKS[settings.look], TEAMS[0]); }
    if (k === 'sensitivity') input.sens = settings.sensitivity;
    if (k === 'muted') setMuted(settings.muted);
    if (k === 'quality') applyQuality();
    if (k === 'teamSize' && state === 'menu') newMatch(true);
  },
});
input.on = {
  unlocked: () => { if (!useBot) pause(); },
  pause: (key) => {
    if (state === 'play') pause();
    else if (state === 'pause' && !(key === 'Escape' && performance.now() - pausedAt < 400)) {      // the same Escape that let go of the mouse
      go('play'); input.lock();
    }
  },
  help: () => ui.toggleKeys(),
  mute: () => { settings.muted = !settings.muted; setMuted(settings.muted); ui.sync(); },
  zoom: (d) => { rig.zoom = Math.max(0.75, Math.min(1.7, rig.zoom + d * 0.08)); },
};

// ------------------------------------------------------------------ reacting to the match

function handle(e) {
  const quiet = state === 'menu', me = e.player && e.player.human;
  const play = (n, ...a) => { if (!quiet) sfx[n](...a); };
  switch (e.type) {
    case 'hit': {
      const b = match.ball;
      spin.axis.set(b.vz, 0, -b.vx).normalize(); if (!spin.axis.lengthSq()) spin.axis.set(1, 0, 0);
      spin.speed = e.kind === 'spike' || e.kind === 'serve' ? 14 : e.kind === 'set' ? 1.5 : 5;
      if (e.kind === 'spike' || e.kind === 'serve') { play('spike', e.quality); fx.burst(e.x, e.y, e.z, ['#ffffff', '#ffd23f'], b.hot >= 1 ? 14 : 7); }
      else if (e.kind === 'block') { play('block'); fx.burst(e.x, e.y, e.z, ['#ffffff', '#7fd4ff'], 12); if (me) { ui.pop('Block touch!', 'small good'); rig.shake = 0.12; } }
      else play(e.kind === 'set' || e.kind === 'tip' ? 'set' : 'bump');
      if (me && e.kind !== 'block') {
        if (e.quality >= C.player.perfect) {
          ui.pop(e.mess > 0.45 ? 'Kept it up!' : 'Perfect!', 'small good'); play('perfect');
          if (e.kind === 'spike') { slow = 0.09; rig.shake = 0.22; }
        } else if (e.kind !== 'serve') ui.pop(e.quality <= 0.5 ? 'Mistimed' : e.mess > 0.45 ? 'Kept it up!' : 'Good', 'small');
      }
      break;
    }
    case 'net': case 'tape': play('net'); world.hitNet(e.x, Math.sign(match.ball.vz) * -1 || 1, 0.8); break;
    case 'floor': dentBall(e); play('sand', Math.min(1.4, 0.5 + e.speed / 14)); fx.sand(e.x, e.z, 5 + Math.min(9, e.speed * 0.6), 0.6 + e.speed / 16); break;
    case 'jump': play('jump'); fx.sand(e.player.x, e.player.z, 5, 0.5); break;
    case 'five': {
      const y = fiveHeight(e.a, e.b), near = e.a.human || e.b.human;
      play('five'); fx.burst(e.x, y, e.z, ['#ffffff', '#ffd23f'], near ? 14 : 8, 2.4); if (near && !quiet) ui.pop('High five!', 'small good');
      break;
    }
    case 'bonk':
      if (!e.dazed) { play('bump'); break; }
      play('bonk'); fx.burst(e.x, e.y, e.z, ['#ffffff', '#ffd23f'], 10, 2.2);
      if (me && !quiet) { ui.pop('Bonk!', 'small'); rig.shake = 0.2; }
      break;
    case 'land': fx.sand(e.player.x, e.player.z, 5, 0.5); break;
    case 'dive': fx.sand(e.player.x, e.player.z, 6, 0.8); play('sand', 0.6); break;
    case 'whistle': play('whistle'); break;
    case 'point':
      world.cheer = 1.8;
      play('cheer', e.team === 0 ? 1 : 0.5); if (e.team !== 0) play('aww');
      if (!quiet) ui.point(e, e.team === 0);
      break;
    case 'over':
      if (quiet) { newMatch(true); return; }
      play(e.team === 0 ? 'win' : 'lose'); play('cheer', 1.2);
      confettiLeft = 14;
      ui.over(match); state = 'over'; input.setActive(false);
      break;
  }
}
// Where two people's hands meet: a little above the shorter one's head.
const fiveHeight = (a, b) => 1.72 * Math.min(people[a.id].look.height * 1.04, people[b.id].look.height * 1.04, (people[a.id].look.height + people[b.id].look.height) / 2);

let confettiLeft = 0, confettiT = 0;

function step(inp) {
  remember();
  match.step(inp);
  const ev = match.events; match.events = [];
  for (const e of ev) handle(e);
}

// ------------------------------------------------------------------ drawing

const mix = (a, b, k) => a + (b - a) * k;
const v3 = new THREE.Vector3();

let frame = 0, detail = LEVELS[0];               // how much this computer can handle (see LEVELS in post.js)
renderer.shadowMap.autoUpdate = false;
function draw(dt) {
  const k = state === 'pause' ? 1 : Math.min(1, acc / DT), b = match.ball;
  view.b.x = mix(prev.b.x, b.x, k); view.b.y = mix(prev.b.y, b.y, k); view.b.z = mix(prev.b.z, b.z, k);
  match.players.forEach((p, i) => {
    const a = prev.p[i], c = people[i], x = mix(a.x, p.x, k), y = mix(a.y, p.y, k), z = mix(a.z, p.z, k);
    c.root.position.set(x, y, z);
    const yaw = c.root.rotation.y = a.yaw + Math.atan2(Math.sin(p.yaw - a.yaw), Math.cos(p.yaw - a.yaw)) * k;
    c.pose(bodyState(p, yaw, x, z), dt, time);
    if (p.human) Object.assign(view.p, { x, y, z });
  });
  fx.dizzy(match.players.filter((p) => p.anim === 'dazed').map((p) => {
    const c = people[p.id], t = p.animT, T = C.player.daze; c.root.updateMatrixWorld(); at.setFromMatrixPosition(c.bones[B.head].matrixWorld);
    return { x: at.x, y: at.y + 0.33 * c.look.height, z: at.z, k: Math.min(1, t / 0.2, Math.max(0, (T - t) / 0.2)) };
  }), time);
  if (dt > 0) dig(dt);
  if (hero.root.visible) hero.pose(STILL, dt, time);
  world.update(dt, time);

  if (state === 'menu') rig.menu(time, hero.root);
  else rig.update(dt, view.p, view.b, match.human ? match.viewAngle(input.turn) : 0);

  const playing = state === 'play' || state === 'pause';
  people.forEach((c, i) => { c.root.visible = match.players[i].human || Math.hypot(c.root.position.x - camera.position.x, c.root.position.z - camera.position.z) > 3.3; });   // nobody's head in the lens
  const cue = playing ? match.cue() : null;
  const rally = match.phase === 'rally', f = match.flight, { w, l } = match.court;
  fx.update(dt, time, view.b, b.held ? null : spin, rally ? b.hot : 0, {
    you: playing ? view.p : null, cue,
    team: playing ? match.players.filter((p) => !p.human).map((p) => ({ x: people[p.id].root.position.x, z: people[p.id].root.position.z, c: TEAMS[p.team.i].main })) : [],
    land: playing && rally && f && !f.fault ? { x: f.x, z: f.z, out: Math.abs(f.x) > w + 0.15 || Math.abs(f.z) > l + 0.15 } : null,
  }, rally && b.stick > 0 ? Math.sin(Math.PI * Math.min(1, b.stick / b.stick0)) : 0, match.lastKind === 'spike');
  if (playing) {
    ui.score(match); ui.cue(state === 'play' ? cue : null);
    ui.meter(match.charging, match.meter);
    arrow(rally && camera.position.distanceTo(fx.ball.position) > 1.6);
  }
  if (confettiLeft > 0 && state === 'over' && match.winner === 0 && (confettiT -= dt) < 0) { confettiT = 0.22; confettiLeft--; fx.confetti(view.p.x, view.p.z - 2); }
  world.sand.update(renderer, dt);
  people.forEach((c) => { c.distant = c.root.position.distanceTo(camera.position) > detail.near; });
  for (const c of world.fans) c.distant = c.root.position.distanceTo(camera.position) > detail.near;
  post.render(scene, camera, () => {
    world.sea.reflect(renderer, scene, camera);
    renderer.shadowMap.needsUpdate = ++frame % detail.shadows === 0;      // after the reflection, which must not use it up
  });
}

// ------------------------------------------------------------------ digging into the sand

const at = new THREE.Vector3();
let rolled = { x: 0, z: 0 };
const drag = (m) => Math.atan2(-m.vx, -m.vz);

function dentBall(e) {
  const b = match.ball, v = Math.hypot(b.vx, b.vz), slide = Math.min(1.7, 1 + v * 0.07), deep = Math.min(0.055, 0.022 + e.speed * 0.0026);
  world.sand.press(e.x, e.z, 0.25 * slide, 0.25, Math.atan2(-b.vx, -b.vz), deep);
  fx.grains(e.x, e.z, b.vx * 0.28, b.vz * 0.28, 8 + Math.min(16, e.speed), 0.7 + e.speed / 18);
  rolled = { x: e.x, z: e.z };
}

// Presses a mark wherever a foot or a diving body has come down somewhere new.
function dig(dt) {
  const { sand } = world, b = match.ball;
  people.forEach((c, i) => {
    const p = match.players[i], H = c.look.height, sp = Math.hypot(p.vx, p.vz), yaw = c.root.rotation.y;
    const last = c.dug || (c.dug = {}), landed = p.grounded && c.wasUp; c.wasUp = !p.grounded;
    const spot = (id, far) => { at.setFromMatrixPosition(c.bones[id].matrixWorld); const l = last[id]; if (l && Math.hypot(at.x - l.x, at.z - l.z) < far) return false; last[id] = { x: at.x, z: at.z }; return true; };
    if (p.anim === 'dive' && p.y < 0.25) {
      for (const [id, r] of [[5, 0.12], [8, 0.12], [0, 0.25], [1, 0.27]]) {     // hands, hips, chest (the legs follow in the same groove)
        at.setFromMatrixPosition(c.bones[id].matrixWorld);
        if (at.y < 0.4 * H && spot(id, r * 0.3)) { sand.press(at.x, at.z, r * 1.3, r, drag(p), id < 2 ? -0.06 : -0.028); if (sp > 1) fx.grains(at.x, at.z, p.vx * 0.3, p.vz * 0.3, id < 2 ? 4 : 1, 0.9); }
      }
      return;
    }
    if (!p.grounded) return;
    for (const id of [11, 14]) {                       // left foot, right foot
      at.setFromMatrixPosition(c.bones[id].matrixWorld);
      if (at.y > 0.085 * H + 0.012) { if (at.y > 0.085 * H + 0.05) last[id] = null; continue; }     // lifted: the next step is a new print
      if (!spot(id, 0.32) && !landed) continue;
      const deep = landed ? 0.044 : 0.02 + Math.min(0.01, sp * 0.002);
      sand.press(at.x + Math.sin(yaw) * 0.045 * H, at.z + Math.cos(yaw) * 0.045 * H, 0.18 * H, 0.1 * H, yaw, deep);
      if (sp > 1.8) fx.grains(at.x, at.z, -p.vx * 0.13, -p.vz * 0.13, sp > 3.5 ? 4 : 2, 0.5 + sp * 0.05);      // kicked back as they push off
    }
  });
  if (!b.held && b.y < C.ball.r + 0.02 && Math.hypot(b.x - rolled.x, b.z - rolled.z) > 0.08) { rolled = { x: b.x, z: b.z }; sand.press(b.x, b.z, 0.17, 0.15, drag(b), -0.018); }
}

// What a body needs to know to move well: its own speed, where the ball is, and what it is about to do.
function bodyState(p, yaw, x, z) {
  const sn = Math.sin(yaw), cs = Math.cos(yaw), dx = view.b.x - x, dz = view.b.z - z, rally = match.phase === 'rally';
  let intent = null, call = 9;
  const pl = match.plan;
  if (rally && pl) {
    const left = pl.t - match.time;
    if (pl.player === p && !pl.leave) { intent = { kind: pl.kind, left }; if (!p.human && pl.nth === 1) call = match.time - pl.start; }
    else if (pl.kind === 'attack' && match.blockers.some((q) => q.player === p)) intent = { kind: 'block', left };
  }
  if (call < 0) call = 9;
  const held = match.ball.held === p;
  let five = null;
  if (p.five) {
    const q = p.five.a === p ? p.five.b : p.five.a, mx = (q.x + p.x) / 2 - x, mz = (q.z + p.z) / 2 - z;
    five = { gap: Math.hypot(q.x - p.x, q.z - p.z), clap: p.five.clap, f: mx * sn + mz * cs, s: mx * cs - mz * sn, y: fiveHeight(p, q) };
  }
  let glare = 0;
  if (p.anim === 'angry' && p.thief) { const gx = p.thief.x - x, gz = p.thief.z - z; glare = Math.atan2(gx * cs - gz * sn, gx * sn + gz * cs); }
  return {
    star: p.star, glare,
    speed: Math.hypot(p.vx, p.vz), vf: p.vx * sn + p.vz * cs, vs: p.vx * cs - p.vz * sn, vy: p.vy,
    grounded: p.grounded, anim: p.anim, animT: p.animT, blocking: p.blocking, air: p.air, touch: p.touchKind, touchT: p.touchT, five, holding: held && !match.pendingServe,
    ready: rally && !held ? 1 : match.phase === 'serve' && !held ? 0.75 : 0, calm: match.phase === 'ready' || match.phase === 'point' ? 1 : 0,
    intent, call, mood: match.stats.rallies * 7 + p.id * 3,
    ball: match.phase === 'point' || match.phase === 'over' ? null : { f: dx * sn + dz * cs, s: dx * cs - dz * sn, y: view.b.y },
  };
}

// Points to the ball when it is off screen.
function arrow(rally) {
  if (!rally) return ui.ballArrow(null);
  camera.updateMatrixWorld();
  v3.set(view.b.x, view.b.y, view.b.z).applyMatrix4(camera.matrixWorldInverse);
  const behind = v3.z > 0, W = innerWidth, H = innerHeight;
  const vx = v3.x, vy = v3.y;
  v3.applyMatrix4(camera.projectionMatrix);
  if (!behind && Math.abs(v3.x) < 0.97 && Math.abs(v3.y) < 0.97) return ui.ballArrow(null);
  const a = Math.atan2(behind ? vy : v3.y * H, behind ? vx : v3.x * W);
  const s = Math.min((W / 2 - 60) / Math.abs(Math.cos(a) || 1e-6), (H / 2 - 90) / Math.abs(Math.sin(a) || 1e-6));
  ui.ballArrow({ x: W / 2 + Math.cos(a) * s, y: H / 2 - Math.sin(a) * s, r: Math.PI / 2 - a });
}

let posing = false;                              // a card picture is being taken
function advance(real, show = true) {
  let dt = Math.min(real, 0.1);
  if (state === 'pause') { draw(0); return; }
  if (slow > 0) { slow -= dt; dt *= 0.2; }
  time += dt;
  if (state === 'play') input.updateAim();
  acc += dt;
  while (acc >= DT) {
    acc -= DT;
    let inp;
    if (state === 'play') {
      inp = input.read();
      if (useBot) { inp = botInput(match, botState); input.turn = inp.turn; }
    }
    step(inp);
  }
  if (show) draw(dt);
  if (state === 'menu') {                            // get everybody, and their pictures, ready while the menu is up
    prepare(LOOKS, 5);
    const i = posing ? undefined : [settings.look, ...LOOKS.keys()].find((k) => isBuilt(LOOKS[k]) && !portrait(LOOKS[k]));
    if (i !== undefined) { posing = true; takePortrait(renderer, LOOKS[i]).then((url) => { ui.picture(i, url); posing = false; if (LOOKS.every(portrait)) dismiss(); }); }
  }
}

function resize() {
  if (!innerWidth || !innerHeight) return;         // folded away to nothing: keep the last size
  const high = settings.quality === 'high', most = Math.sqrt((high ? 2.6e6 : 1.3e6) / (innerWidth * innerHeight)), ratio = Math.min(devicePixelRatio, high ? 2 : 1, most);      // up to 1920 x 1350 dots or so
  renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight, false);
  post.resize(innerWidth, innerHeight, ratio, high);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
}
function applyQuality() {
  post.stuck = false; if (post.size && post.level) post.setLevel(0);
  const high = settings.quality === 'high';
  world.sea.mat.uniforms.mirrorOn.value = high && detail.mirror ? 1 : 0;
  world.sun.shadow.mapSize.setScalar(high ? 2048 : 1024);
  if (world.sun.shadow.map) { world.sun.shadow.map.dispose(); world.sun.shadow.map = null; }
  resize();
}

post.onLevel = (l) => { detail = l; world.sea.mat.uniforms.mirrorOn.value = settings.quality === 'high' && l.mirror ? 1 : 0; };
addEventListener('resize', resize);
addEventListener('pointerdown', () => initAudio(), { once: true });
input.sens = settings.sensitivity;
setMuted(settings.muted);
applyQuality();
await loading(0.95, 'Ready to serve');
newMatch(true);
go('menu');

let lastT = 0;
const manual = params.has('manual');            // tests step the game themselves
renderer.setAnimationLoop((t) => {
  const dt = lastT ? (t - lastT) / 1000 : 0;
  lastT = t;
  if (manual) return;
  const a = performance.now(); advance(dt); post.cpu = post.cpu * 0.95 + (performance.now() - a) * 0.05;
});

// The first picture is the slowest one. Draw it behind the loading screen, then lift that.
advance(DT);
await loading(1);
advance(DT);
window.loadDone();

// The graphics card can be taken away (a driver update, waking up from sleep). Pause, and start again when it is back.
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault(); renderer.setAnimationLoop(null); pause();
  window.showFail('The graphics card was interrupted. The game will reload by itself in a moment. If not, refresh the page.');
});
canvas.addEventListener('webglcontextrestored', () => location.reload());

// For testing from the console.
window.game = {
  get match() { return match; }, get people() { return people; }, get state() { return state; }, settings, input, rig, renderer, post, camera, world, scene, ui, start,
  setQuality(q) { settings.quality = q; applyQuality(); },
  step(n = 1, show = true) { for (let i = 0; i < n; i++) advance(DT, show); return state; },
};
