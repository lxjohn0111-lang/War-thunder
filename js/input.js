// ---------------------------------------------------------------------------
// Input: keyboard, mouse (pointer lock), wheel and touch controls
// ---------------------------------------------------------------------------
import { $, el, clamp } from './utils.js';

class Input {
  constructor() {
    this.keys = new Set();
    this.pressed = new Set();   // keys pressed this frame
    this.mouse = { dx: 0, dy: 0, left: false, right: false, leftPressed: false, rightPressed: false, wheel: 0, x: 0, y: 0 };
    this.locked = false;
    this.fallback = false;   // pointer lock refused (e.g. sandboxed frame): use free-cursor aiming
    this.enabled = true;
    this.touch = { active: false, move: { x: 0, y: 0 }, look: { dx: 0, dy: 0 }, fire: false, zoom: false };
    this.canvas = null;
    this.onLockChange = null;
    this.wantLock = false;
  }

  attach(canvas) {
    this.canvas = canvas;
    const block = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'KeyQ', 'KeyE', 'KeyF', 'KeyR']);
    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      if (block.has(e.code)) e.preventDefault();
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => { this.keys.delete(e.code); });
    window.addEventListener('blur', () => { this.keys.clear(); this.mouse.left = this.mouse.right = false; });
    document.addEventListener('mousemove', (e) => {
      this.mouse.x = e.clientX; this.mouse.y = e.clientY;
      if (this.locked || this.fallback) { this.mouse.dx += e.movementX || 0; this.mouse.dy += e.movementY || 0; }
    });
    canvas.addEventListener('mousedown', (e) => {
      if (e.button === 0) { this.mouse.left = true; this.mouse.leftPressed = true; }
      if (e.button === 2) { this.mouse.right = true; this.mouse.rightPressed = true; }
      if (this.wantLock && !this.locked && !this.fallback) this.lock();
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouse.left = false;
      if (e.button === 2) this.mouse.right = false;
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('wheel', (e) => { if (this.locked) e.preventDefault(); this.mouse.wheel += Math.sign(e.deltaY); }, { passive: false });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      if (this.locked) { this.fallback = false; clearTimeout(this._lockT); }
      if (this.onLockChange) this.onLockChange(this.locked);
    });
    document.addEventListener('pointerlockerror', () => { this.locked = false; this.fallback = true; });
  }

  lock() {
    if (!this.canvas || this.isTouch) return;
    clearTimeout(this._lockT);
    this._lockT = setTimeout(() => { if (!this.locked && this.wantLock) this.fallback = true; }, 900);
    try {
      const p = this.canvas.requestPointerLock({ unadjustedMovement: false });
      if (p && p.catch) p.catch(() => { try { this.canvas.requestPointerLock(); } catch (e) { /* ignore */ } });
    } catch (e) { try { this.canvas.requestPointerLock(); } catch (e2) { /* ignore */ } }
  }
  unlock() { if (document.pointerLockElement) document.exitPointerLock(); }

  down(code) { return this.enabled && this.keys.has(code); }
  hit(code) { return this.enabled && this.pressed.has(code); }

  endFrame() {
    this.pressed.clear();
    this.mouse.dx = 0; this.mouse.dy = 0; this.mouse.wheel = 0;
    this.mouse.leftPressed = false; this.mouse.rightPressed = false;
    this.touch.look.dx = 0; this.touch.look.dy = 0;
    if (this.touch.tapKeys) { this.touch.tapKeys.forEach((k) => this.pressed.delete(k)); }
  }

  // ------------------------------------------------------------ touch UI
  setupTouch(root) {
    this.isTouch = true;
    this.touch.active = true;
    const ui = el('div', 'touch-ui');
    ui.innerHTML = `
      <div class="t-stick" id="tStick"><div class="t-knob" id="tKnob"></div></div>
      <div class="t-look" id="tLook"></div>
      <button class="t-btn t-fire" id="tFire">FIRE</button>
      <button class="t-btn t-zoom" id="tZoom">🔭</button>
      <button class="t-btn t-ammo" id="tAmmo">AMMO</button>
      <button class="t-btn t-repair" id="tRepair">🔧</button>
      <button class="t-btn t-arty" id="tArty">💣</button>
      <button class="t-btn t-air" id="tAir">✈️</button>
      <button class="t-btn t-pause" id="tPause">❚❚</button>`;
    root.appendChild(ui);
    this.touchUI = ui;
    const stick = $('#tStick', ui), knob = $('#tKnob', ui), look = $('#tLook', ui);
    let stickId = null, lookId = null, sx = 0, sy = 0, lx = 0, ly = 0;
    stick.addEventListener('touchstart', (e) => {
      const t = e.changedTouches[0]; stickId = t.identifier;
      const r = stick.getBoundingClientRect(); sx = r.left + r.width / 2; sy = r.top + r.height / 2;
      e.preventDefault();
    }, { passive: false });
    look.addEventListener('touchstart', (e) => { const t = e.changedTouches[0]; lookId = t.identifier; lx = t.clientX; ly = t.clientY; e.preventDefault(); }, { passive: false });
    window.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === stickId) {
          const dx = t.clientX - sx, dy = t.clientY - sy;
          const m = 50, d = Math.min(m, Math.hypot(dx, dy)), a = Math.atan2(dy, dx);
          this.touch.move.x = clamp(dx / m, -1, 1); this.touch.move.y = clamp(-dy / m, -1, 1);
          knob.style.transform = `translate(${Math.cos(a) * d}px, ${Math.sin(a) * d}px)`;
        } else if (t.identifier === lookId) {
          this.touch.look.dx += (t.clientX - lx) * 2.2; this.touch.look.dy += (t.clientY - ly) * 2.2;
          lx = t.clientX; ly = t.clientY;
        }
      }
    }, { passive: false });
    const end = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === stickId) { stickId = null; this.touch.move.x = 0; this.touch.move.y = 0; knob.style.transform = ''; }
        if (t.identifier === lookId) lookId = null;
      }
    };
    window.addEventListener('touchend', end); window.addEventListener('touchcancel', end);
    const hold = (id, prop) => {
      const b = $(id, ui);
      b.addEventListener('touchstart', (e) => { this.touch[prop] = true; e.preventDefault(); }, { passive: false });
      b.addEventListener('touchend', (e) => { this.touch[prop] = false; e.preventDefault(); }, { passive: false });
    };
    hold('#tFire', 'fire');
    const tap = (id, code) => {
      const b = $(id, ui);
      b.addEventListener('touchstart', (e) => { this.pressed.add(code); this.touch.tapKeys = this.touch.tapKeys || new Set(); e.preventDefault(); }, { passive: false });
    };
    tap('#tZoom', 'KeyZoomToggle'); tap('#tAmmo', 'KeyAmmoCycle'); tap('#tRepair', 'KeyF'); tap('#tArty', 'KeyQ'); tap('#tAir', 'KeyE'); tap('#tPause', 'Escape');
  }
  showTouch(v) { if (this.touchUI) this.touchUI.style.display = v ? '' : 'none'; }
}

export const input = new Input();
