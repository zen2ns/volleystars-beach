// Keyboard and mouse. Presses are remembered until the next game step reads them, so none get lost.
import { emptyInput } from './sim/match.js';

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.press = { hit: false, soft: false, jump: false, dive: false };
    this.held = false;
    this.turn = 0;                                   // where you look: -1 (left) to 1 (right)
    this.active = false;
    this.on = {};                                    // callbacks: pause, help, mute, zoom, unlocked
    this.dx = 0;
    this.sens = 1;
    this.mouse = null;

    addEventListener('keydown', (e) => {
      if (e.repeat) { if (this.active && e.code === 'Space') e.preventDefault(); return; }
      if (e.code === 'KeyP' || e.code === 'Escape') { this.on.pause?.(e.code); return; }
      if (e.code === 'KeyM') this.on.mute?.();
      if (!this.active || e.ctrlKey || e.metaKey || e.altKey) return;
      this.keys.add(e.code);
      if (e.code === 'Space') this.press.jump = true;
      else if (e.code.startsWith('Shift')) this.press.dive = true;
      else if (e.code === 'KeyJ') { this.press.hit = true; this.held = true; }
      else if (e.code === 'KeyK') this.press.soft = true;
      else if (e.code === 'KeyH') this.on.help?.();
      else return;
      e.preventDefault();
    });
    addEventListener('keyup', (e) => { this.keys.delete(e.code); if (e.code === 'KeyJ') this.held = false; });
    canvas.addEventListener('mousedown', (e) => {
      if (!this.active) return;
      e.preventDefault();
      this.lock();
      if (e.button === 0) { this.press.hit = true; this.held = true; }
      if (e.button === 2) this.press.soft = true;
    });
    addEventListener('mouseup', (e) => { if (e.button === 0) this.held = false; });
    addEventListener('contextmenu', (e) => { if (this.active) e.preventDefault(); });
    addEventListener('mousemove', (e) => {
      if (!this.active) return;
      if (this.locked) this.dx += e.movementX;
      else this.mouse = e.clientX;
    });
    canvas.addEventListener('wheel', (e) => { if (this.active) { e.preventDefault(); this.on.zoom?.(Math.sign(e.deltaY)); } }, { passive: false });
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked; this.locked = document.pointerLockElement === canvas;
      if (was && !this.locked && this.active) this.on.unlocked?.();
    });
    addEventListener('blur', () => { if (this.active) this.on.unlocked?.(); });
  }

  // Not every browser or embed allows this; without it, how far left or right the pointer is does the aiming.
  lock() {
    if (this.locked || !this.canvas.requestPointerLock) return;
    try { this.canvas.requestPointerLock()?.catch?.(() => {}); } catch { /* aim with the pointer instead */ }
  }

  setActive(on) {
    this.active = on;
    this.clear();
    if (!on && document.pointerLockElement) document.exitPointerLock();
  }

  clear() {
    this.keys.clear(); this.held = false;
    for (const k in this.press) this.press[k] = false;
    this.dx = 0;
  }

  // Once per frame: mouse movement, left and right only, turns the view.
  updateAim() {
    if (this.locked) this.turn += this.dx * 0.0028 * this.sens;
    else if (this.mouse !== null) {
      const r = this.canvas.getBoundingClientRect();
      this.turn = (((this.mouse - r.left) / r.width) * 2 - 1) * 1.25;
    }
    this.dx = 0;
    this.turn = Math.max(-1, Math.min(1, this.turn));
  }

  // One game step's worth of input.
  read() {
    const i = emptyInput(), k = this.keys, d = (a, b) => (k.has(a) || k.has(b) ? 1 : 0);
    const x = d('KeyD', 'ArrowRight') - d('KeyA', 'ArrowLeft'), z = d('KeyS', 'ArrowDown') - d('KeyW', 'ArrowUp');
    i.mx = x; i.mz = z;
    Object.assign(i, this.press, { hitHeld: this.held, turn: this.turn });
    for (const p in this.press) this.press[p] = false;
    return i;
  }
}
