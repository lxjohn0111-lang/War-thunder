// ---------------------------------------------------------------------------
// Fully procedural audio (WebAudio). No sound files are needed.
// ---------------------------------------------------------------------------
import { clamp } from './utils.js';

class AudioEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.volume = 0.8;
    this.musicVolume = 0.45;
    this.muted = false;       // SDK mute / ad mute
    this.listener = { x: 0, y: 0, z: 0 };
    this.engineNodes = null;
    this.planeNodes = null;
    this.music = null;
    this.lastPlay = {};
  }

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { this.enabled = false; return; }
    this.ctx = new AC();
    const c = this.ctx;
    this.master = c.createGain();
    this.comp = c.createDynamicsCompressor();
    this.comp.threshold.value = -14; this.comp.knee.value = 12; this.comp.ratio.value = 5;
    this.comp.attack.value = 0.003; this.comp.release.value = 0.25;
    this.master.connect(this.comp); this.comp.connect(c.destination);
    this.sfx = c.createGain(); this.sfx.connect(this.master);
    this.musicBus = c.createGain(); this.musicBus.connect(this.master);
    // reverb
    this.reverb = c.createConvolver();
    this.reverb.buffer = this.makeImpulse(2.2, 2.6);
    this.reverbSend = c.createGain(); this.reverbSend.gain.value = 0.35;
    this.reverbSend.connect(this.reverb); this.reverb.connect(this.sfx);
    // noise buffers
    this.white = this.makeNoise('white', 2);
    this.brown = this.makeNoise('brown', 3);
    this.applyVolumes();
    this.startAmbience();
  }

  applyVolumes() {
    if (!this.ctx) return;
    const m = this.muted ? 0 : 1;
    this.master.gain.setTargetAtTime(m, this.ctx.currentTime, 0.05);
    this.sfx.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.05);
    this.musicBus.gain.setTargetAtTime(this.musicVolume * 0.55, this.ctx.currentTime, 0.1);
  }
  setMuted(m) { this.muted = m; this.applyVolumes(); }
  setVolume(v) { this.volume = v; this.applyVolumes(); }
  setMusicVolume(v) { this.musicVolume = v; this.applyVolumes(); }

  makeNoise(kind, seconds) {
    const c = this.ctx, len = c.sampleRate * seconds;
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
    }
    return buf;
  }
  makeImpulse(seconds, decay) {
    const c = this.ctx, len = c.sampleRate * seconds;
    const buf = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }

  // distance attenuation + low-pass for far sounds
  spatial(pos) {
    if (!pos) return { gain: 1, lp: 20000, delay: 0, pan: 0 };
    const dx = pos.x - this.listener.x, dy = (pos.y || 0) - this.listener.y, dz = pos.z - this.listener.z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const gain = 1 / (1 + d * 0.018);
    const lp = clamp(18000 / (1 + d * 0.025), 500, 18000);
    // pan relative to listener yaw
    const yaw = this.listener.yaw || 0;
    const rx = Math.cos(yaw) * dx - Math.sin(yaw) * dz;
    const pan = clamp(rx / (Math.abs(rx) + 12), -0.8, 0.8);
    return { gain, lp, delay: Math.min(d / 343, 1.2), pan, d };
  }

  out(sp, reverbAmt = 0.3) {
    // returns an input node routed through filter/pan to the sfx bus
    const c = this.ctx;
    const g = c.createGain(); g.gain.value = sp.gain;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = sp.lp;
    const p = c.createStereoPanner ? c.createStereoPanner() : null;
    g.connect(f);
    if (p) { p.pan.value = sp.pan; f.connect(p); p.connect(this.sfx); } else f.connect(this.sfx);
    if (reverbAmt > 0) {
      const r = c.createGain(); r.gain.value = reverbAmt * (sp.d ? Math.min(1, 0.4 + sp.d / 200) : 0.4);
      f.connect(r); r.connect(this.reverbSend);
    }
    return g;
  }

  noise(dest, t, dur, { type = 'lowpass', f0 = 2000, f1 = 200, q = 0.7, vol = 1, attack = 0.002, buf = null, rate = 1 } = {}) {
    const c = this.ctx;
    const src = c.createBufferSource(); src.buffer = buf || this.white; src.playbackRate.value = rate;
    src.loop = true;
    const f = c.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(dest);
    src.start(t, Math.random() * 1.5); src.stop(t + dur + 0.05);
  }
  tone(dest, t, dur, { type = 'sine', f0 = 440, f1 = null, vol = 0.5, attack = 0.005, curve = 'exp' } = {}) {
    const c = this.ctx;
    const o = c.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    if (curve === 'exp') g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    else g.gain.linearRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest);
    o.start(t); o.stop(t + dur + 0.05);
    return o;
  }

  ok(name, minGap = 0.03) {
    if (!this.ctx || !this.enabled) return false;
    const now = this.ctx.currentTime;
    if (this.lastPlay[name] && now - this.lastPlay[name] < minGap) return false;
    this.lastPlay[name] = now;
    return true;
  }

  // =========================================================== SFX
  cannon(pos, caliber = 75, player = false) {
    if (!this.ok('cannon' + (player ? 'p' : ''), 0.02)) return;
    const sp = this.spatial(player ? null : pos);
    if (sp.gain < 0.03) return;
    const t = this.ctx.currentTime + (player ? 0 : sp.delay);
    const big = clamp(caliber / 100, 0.3, 1.6);
    const o = this.out(sp, 0.55);
    this.tone(o, t, 0.5 + big * 0.3, { f0: 110 - big * 30, f1: 28, vol: 0.9 * (player ? 1 : 0.8) });
    this.noise(o, t, 0.9 + big * 0.6, { f0: 3500, f1: 120, vol: 0.9, q: 0.5, buf: this.white });
    this.noise(o, t, 1.6 + big, { f0: 600, f1: 60, vol: 0.6, buf: this.brown, attack: 0.01 });
    if (player) this.noise(o, t, 0.12, { type: 'highpass', f0: 2500, f1: 1200, vol: 0.5 });
  }
  autocannon(pos, player = false) {
    if (!this.ok('ac' + (player ? 'p' : ''), 0.05)) return;
    const sp = this.spatial(player ? null : pos);
    if (sp.gain < 0.03) return;
    const t = this.ctx.currentTime + (player ? 0 : sp.delay);
    const o = this.out(sp, 0.25);
    this.tone(o, t, 0.12, { f0: 180, f1: 60, vol: 0.5 });
    this.noise(o, t, 0.18, { f0: 4000, f1: 400, vol: 0.55 });
  }
  mg(pos, player = false) {
    if (!this.ok('mg' + (player ? 'p' : ''), 0.045)) return;
    const sp = this.spatial(player ? null : pos);
    if (sp.gain < 0.03) return;
    const t = this.ctx.currentTime + (player ? 0 : sp.delay);
    const o = this.out(sp, 0.15);
    this.noise(o, t, 0.07, { f0: 5000, f1: 900, vol: 0.4 });
    this.tone(o, t, 0.05, { type: 'square', f0: 140, f1: 70, vol: 0.12 });
  }
  explosion(pos, size = 1) {
    if (!this.ok('explo', 0.04)) return;
    const sp = this.spatial(pos);
    if (sp.gain < 0.02) return;
    const t = this.ctx.currentTime + sp.delay;
    const o = this.out(sp, 0.7);
    const s = clamp(size, 0.4, 3);
    this.tone(o, t, 0.8 * s, { f0: 80, f1: 22, vol: 1.0 });
    this.noise(o, t, 1.4 * s, { f0: 2400, f1: 80, vol: 1.0, q: 0.4 });
    this.noise(o, t + 0.02, 2.2 * s, { f0: 500, f1: 40, vol: 0.8, buf: this.brown, attack: 0.03 });
    // debris crackle
    for (let i = 0; i < 5; i++) this.noise(o, t + 0.15 + Math.random() * 0.6 * s, 0.05, { type: 'bandpass', f0: 2500 + Math.random() * 2000, f1: 1500, vol: 0.25, q: 2 });
  }
  ricochet(pos) {
    if (!this.ok('ric', 0.05)) return;
    const sp = this.spatial(pos);
    const t = this.ctx.currentTime + sp.delay * 0.3;
    const o = this.out(sp, 0.4);
    const f = 1800 + Math.random() * 1400;
    const osc = this.tone(o, t, 0.55, { f0: f, f1: f * 0.45, vol: 0.32, type: 'sine' });
    const lfo = this.ctx.createOscillator(); const lg = this.ctx.createGain();
    lfo.frequency.value = 38; lg.gain.value = 60; lfo.connect(lg); lg.connect(osc.frequency);
    lfo.start(t); lfo.stop(t + 0.6);
    this.metal(o, t, 0.5, 0.35);
  }
  metal(dest, t, vol = 0.5, dur = 0.6, base = 420 + Math.random() * 200) {
    const parts = [1, 2.76, 5.4, 8.93];
    parts.forEach((m, i) => this.tone(dest, t, dur * (1 - i * 0.18), { type: i % 2 ? 'triangle' : 'square', f0: base * m, vol: vol * 0.22 / (i + 1) }));
  }
  hit(pos, pen = true, player = false) {
    if (!this.ok('hit', 0.04)) return;
    const sp = this.spatial(player ? null : pos);
    const t = this.ctx.currentTime + (player ? 0 : sp.delay * 0.5);
    const o = this.out(sp, 0.4);
    this.metal(o, t, pen ? 0.9 : 0.6, pen ? 0.5 : 0.8, pen ? 260 : 520);
    this.noise(o, t, pen ? 0.45 : 0.2, { f0: 4000, f1: 300, vol: pen ? 0.8 : 0.4 });
    if (pen) this.tone(o, t, 0.3, { f0: 140, f1: 40, vol: 0.7 });
  }
  hitMarker(kind) {
    // UI feedback for the shooter
    if (!this.ok('hm' + kind, 0.05)) return;
    const t = this.ctx.currentTime;
    const o = this.sfx;
    if (kind === 'pen') { this.tone(o, t, 0.09, { type: 'square', f0: 880, vol: 0.09 }); this.tone(o, t + 0.06, 0.12, { type: 'square', f0: 1320, vol: 0.08 }); }
    else if (kind === 'kill') { [660, 880, 1320, 1760].forEach((f, i) => this.tone(o, t + i * 0.06, 0.18, { type: 'square', f0: f, vol: 0.08 })); }
    else if (kind === 'ric') { this.tone(o, t, 0.1, { type: 'triangle', f0: 520, f1: 380, vol: 0.12 }); }
    else if (kind === 'crit') { this.tone(o, t, 0.12, { type: 'square', f0: 990, vol: 0.08 }); }
  }
  reloadDone() {
    if (!this.ok('reload', 0.2)) return;
    const t = this.ctx.currentTime;
    this.noise(this.sfx, t, 0.05, { type: 'bandpass', f0: 2200, f1: 1800, vol: 0.4, q: 3 });
    this.noise(this.sfx, t + 0.09, 0.07, { type: 'bandpass', f0: 1400, f1: 900, vol: 0.5, q: 3 });
    this.metal(this.sfx, t + 0.09, 0.25, 0.25, 700);
  }
  click() { if (!this.ok('click', 0.03)) return; const t = this.ctx.currentTime; this.tone(this.sfx, t, 0.06, { type: 'triangle', f0: 900, f1: 600, vol: 0.18 }); }
  hover() { if (!this.ok('hover', 0.04)) return; const t = this.ctx.currentTime; this.tone(this.sfx, t, 0.04, { type: 'sine', f0: 1500, vol: 0.05 }); }
  coin() {
    if (!this.ok('coin', 0.06)) return;
    const t = this.ctx.currentTime;
    this.tone(this.sfx, t, 0.08, { type: 'square', f0: 988, vol: 0.08 });
    this.tone(this.sfx, t + 0.07, 0.25, { type: 'square', f0: 1319, vol: 0.08 });
  }
  tick() { if (!this.ok('tick', 0.03)) return; this.tone(this.sfx, this.ctx.currentTime, 0.03, { type: 'square', f0: 1800 + Math.random() * 400, vol: 0.04 }); }
  levelUp() {
    if (!this.ok('lvl', 0.5)) return;
    const t = this.ctx.currentTime;
    [523, 659, 784, 1047, 1319].forEach((f, i) => {
      this.tone(this.sfx, t + i * 0.08, 0.5, { type: 'square', f0: f, vol: 0.07 });
      this.tone(this.sfx, t + i * 0.08, 0.5, { type: 'triangle', f0: f * 2, vol: 0.05 });
    });
  }
  fanfare(win = true) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + 0.05;
    const notes = win ? [[392, 0], [523, 0.18], [659, 0.36], [784, 0.54], [659, 0.8], [784, 0.95]] : [[392, 0], [370, 0.3], [349, 0.6], [262, 0.95]];
    notes.forEach(([f, d], i) => {
      const len = i === notes.length - 1 ? 1.4 : 0.35;
      this.tone(this.sfx, t + d, len, { type: 'sawtooth', f0: f, vol: 0.06 });
      this.tone(this.sfx, t + d, len, { type: 'square', f0: f / 2, vol: 0.05 });
    });
    if (win) this.noise(this.sfx, t + 0.95, 1.5, { type: 'highpass', f0: 6000, f1: 3000, vol: 0.15, attack: 0.01 });
  }
  capture(ours = true) {
    if (!this.ok('cap', 0.3)) return;
    const t = this.ctx.currentTime;
    const seq = ours ? [523, 659, 784] : [523, 415, 330];
    seq.forEach((f, i) => this.tone(this.sfx, t + i * 0.12, 0.3, { type: 'triangle', f0: f, vol: 0.15 }));
  }
  warning() {
    if (!this.ok('warn', 0.6)) return;
    const t = this.ctx.currentTime;
    [0, 0.18].forEach((d) => this.tone(this.sfx, t + d, 0.12, { type: 'square', f0: 740, vol: 0.06 }));
  }
  horn() {
    if (!this.ok('horn', 0.4)) return;
    const t = this.ctx.currentTime;
    [0, 0.22].forEach((d, i) => {
      this.tone(this.sfx, t + d, 0.2, { type: 'square', f0: i ? 392 : 466, vol: 0.12, curve: 'lin' });
      this.tone(this.sfx, t + d, 0.2, { type: 'sawtooth', f0: i ? 395 : 470, vol: 0.06, curve: 'lin' });
    });
  }
  whoosh(pos) {
    if (!this.ok('whoosh', 0.15)) return;
    const sp = this.spatial(pos);
    if (sp.gain < 0.1) return;
    this.noise(this.out(sp, 0.1), this.ctx.currentTime, 0.4, { type: 'bandpass', f0: 600, f1: 3000, vol: 0.35, q: 1.2, attack: 0.15 });
  }
  shellFly(pos) {
    // incoming artillery whistle
    if (!this.ok('shellfly', 0.1)) return;
    const sp = this.spatial(pos);
    const t = this.ctx.currentTime;
    this.tone(this.out(sp, 0.2), t, 1.2, { type: 'sine', f0: 1400, f1: 500, vol: 0.12, attack: 0.3 });
  }
  thud(pos, vol = 0.4) {
    if (!this.ok('thud', 0.08)) return;
    const sp = this.spatial(pos);
    const t = this.ctx.currentTime;
    const o = this.out(sp, 0.1);
    this.tone(o, t, 0.25, { f0: 90, f1: 40, vol });
    this.noise(o, t, 0.25, { f0: 1200, f1: 200, vol: vol * 0.7 });
  }
  wood(pos) {
    if (!this.ok('wood', 0.1)) return;
    const sp = this.spatial(pos);
    const t = this.ctx.currentTime;
    const o = this.out(sp, 0.15);
    this.noise(o, t, 0.4, { type: 'bandpass', f0: 900, f1: 300, vol: 0.6, q: 2 });
    this.tone(o, t, 0.15, { type: 'triangle', f0: 220, f1: 120, vol: 0.3 });
    for (let i = 0; i < 4; i++) this.noise(o, t + 0.05 + Math.random() * 0.3, 0.04, { type: 'bandpass', f0: 1800, f1: 1200, vol: 0.3, q: 4 });
  }
  crumble(pos) {
    if (!this.ok('crumble', 0.15)) return;
    const sp = this.spatial(pos);
    const t = this.ctx.currentTime + sp.delay;
    const o = this.out(sp, 0.5);
    this.noise(o, t, 1.6, { f0: 1500, f1: 80, vol: 0.9, buf: this.brown, attack: 0.02 });
    for (let i = 0; i < 8; i++) this.noise(o, t + Math.random() * 1.2, 0.08, { type: 'bandpass', f0: 1200 + Math.random() * 1500, f1: 600, vol: 0.4, q: 2 });
  }
  fire(pos) {
    if (!this.ok('fire', 0.4)) return;
    const sp = this.spatial(pos);
    this.noise(this.out(sp, 0.1), this.ctx.currentTime, 0.6, { type: 'bandpass', f0: 1200, f1: 600, vol: 0.2, q: 0.6, attack: 0.1 });
  }

  // =========================================================== loops
  startAmbience() {
    const c = this.ctx;
    const src = c.createBufferSource(); src.buffer = this.brown; src.loop = true;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 400;
    const g = c.createGain(); g.gain.value = 0.05;
    src.connect(f); f.connect(g); g.connect(this.sfx); src.start();
    this.ambience = { src, f, g };
  }
  setAmbience(v) { if (this.ambience) this.ambience.g.gain.setTargetAtTime(v, this.ctx.currentTime, 0.5); }
  chirp() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const base = 2500 + Math.random() * 1500;
    for (let i = 0; i < 2 + Math.floor(Math.random() * 3); i++)
      this.tone(this.sfx, t + i * 0.11, 0.08, { f0: base, f1: base * 1.4, vol: 0.025 });
  }

  startEngine() {
    if (!this.ctx || this.engineNodes) return;
    const c = this.ctx;
    const o1 = c.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 40;
    const o2 = c.createOscillator(); o2.type = 'square'; o2.frequency.value = 20.5;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 300; f.Q.value = 2;
    const g = c.createGain(); g.gain.value = 0;
    const nsrc = c.createBufferSource(); nsrc.buffer = this.white; nsrc.loop = true;
    const nf = c.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 900; nf.Q.value = 1.5;
    const ng = c.createGain(); ng.gain.value = 0;
    // track clatter AM
    const lfo = c.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 8;
    const lg = c.createGain(); lg.gain.value = 0;
    lfo.connect(lg); lg.connect(ng.gain);
    o1.connect(f); o2.connect(f); f.connect(g); g.connect(this.sfx);
    nsrc.connect(nf); nf.connect(ng); ng.connect(this.sfx);
    o1.start(); o2.start(); nsrc.start(); lfo.start();
    this.engineNodes = { o1, o2, f, g, ng, lfo, lg };
  }
  setEngine(rpm, speed, on = true) {
    const n = this.engineNodes; if (!n) return;
    const t = this.ctx.currentTime;
    const r = clamp(rpm, 0, 1);
    n.o1.frequency.setTargetAtTime(32 + r * 55, t, 0.1);
    n.o2.frequency.setTargetAtTime(16 + r * 27.7, t, 0.1);
    n.f.frequency.setTargetAtTime(180 + r * 700, t, 0.1);
    n.g.gain.setTargetAtTime(on ? 0.11 + r * 0.12 : 0, t, 0.15);
    const s = clamp(Math.abs(speed) / 15, 0, 1);
    n.ng.gain.setTargetAtTime(on ? s * 0.035 : 0, t, 0.1);
    n.lg.gain.setTargetAtTime(on ? s * 0.03 : 0, t, 0.1);
    n.lfo.frequency.setTargetAtTime(3 + s * 14, t, 0.1);
  }
  stopEngine() {
    const n = this.engineNodes; if (!n) return;
    try { n.o1.stop(); n.o2.stop(); n.lfo.stop(); } catch (e) { /* ignore */ }
    n.g.disconnect(); n.ng.disconnect();
    this.engineNodes = null;
  }
  startPlane() {
    if (!this.ctx || this.planeNodes) return;
    const c = this.ctx;
    const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 90;
    const am = c.createOscillator(); am.frequency.value = 30;
    const amg = c.createGain(); amg.gain.value = 0.4;
    const g = c.createGain(); g.gain.value = 0.08;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
    am.connect(amg); amg.connect(g.gain);
    o.connect(f); f.connect(g); g.connect(this.sfx);
    const ns = c.createBufferSource(); ns.buffer = this.white; ns.loop = true;
    const nf = c.createBiquadFilter(); nf.type = 'highpass'; nf.frequency.value = 2000;
    const ng = c.createGain(); ng.gain.value = 0.02;
    ns.connect(nf); nf.connect(ng); ng.connect(this.sfx);
    o.start(); am.start(); ns.start();
    this.planeNodes = { o, am, g, f, ng, ns };
  }
  setPlane(throttle, speed) {
    const n = this.planeNodes; if (!n) return;
    const t = this.ctx.currentTime;
    n.o.frequency.setTargetAtTime(70 + throttle * 80, t, 0.2);
    n.am.frequency.setTargetAtTime(20 + throttle * 30, t, 0.2);
    n.f.frequency.setTargetAtTime(600 + throttle * 1200, t, 0.2);
    n.ng.gain.setTargetAtTime(0.01 + clamp(speed / 80, 0, 1) * 0.05, t, 0.2);
  }
  stopPlane() {
    const n = this.planeNodes; if (!n) return;
    try { n.o.stop(); n.am.stop(); n.ns.stop(); } catch (e) { /* ignore */ }
    n.g.disconnect(); n.ng.disconnect();
    this.planeNodes = null;
  }

  // =========================================================== music
  // A small procedural sequencer. mood: 'hangar' | 'battle' | 'off'
  setMusic(mood) {
    if (!this.ctx) { this.pendingMood = mood; return; }
    if (this.music && this.music.mood === mood) return;
    if (this.music) { clearInterval(this.music.timer); this.music = null; }
    if (mood === 'off') return;
    const bpm = mood === 'battle' ? 112 : 92;
    this.music = { mood, bpm, step: 0, next: this.ctx.currentTime + 0.1, timer: null, intensity: 0.5 };
    this.music.timer = setInterval(() => this.schedule(), 40);
  }
  setIntensity(v) { if (this.music) this.music.intensity = clamp(v, 0, 1); }
  schedule() {
    const m = this.music; if (!m || !this.ctx) return;
    const spb = 60 / m.bpm / 4; // 16th notes
    while (m.next < this.ctx.currentTime + 0.15) {
      this.playStep(m.step, m.next, spb, m);
      m.next += spb; m.step = (m.step + 1) % 256;
    }
  }
  playStep(step, t, spb, m) {
    const bus = this.musicBus;
    const bar = Math.floor(step / 16) % 8, s = step % 16;
    // i - VI - III - VII  (A minor heroic)
    const prog = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62], [57, 60, 64], [53, 57, 60], [50, 53, 57], [52, 56, 59]];
    const chord = prog[bar];
    const hz = (n) => 440 * Math.pow(2, (n - 69) / 12);
    const battle = m.mood === 'battle';
    const I = m.intensity;
    // kick
    if (s % 8 === 0 || (battle && s === 10 && I > 0.5)) this.tone(bus, t, 0.3, { f0: 120, f1: 40, vol: 0.5 });
    // snare (march roll in hangar)
    if (s === 4 || s === 12) this.noise(bus, t, 0.16, { type: 'highpass', f0: 1800, f1: 900, vol: 0.18 });
    if (!battle && (s === 14 || s === 15) && bar % 2 === 1) this.noise(bus, t, 0.06, { type: 'highpass', f0: 2000, f1: 1500, vol: 0.08 });
    if (battle && I > 0.6 && s % 2 === 1) this.noise(bus, t, 0.04, { type: 'highpass', f0: 2600, f1: 2000, vol: 0.05 });
    // hats
    if (s % 2 === 0) this.noise(bus, t, 0.03, { type: 'highpass', f0: 8000, f1: 7000, vol: 0.03 });
    // bass
    if (s % 4 === 0 || (battle && s % 4 === 3)) {
      this.tone(bus, t, spb * 3, { type: 'sawtooth', f0: hz(chord[0] - 24), vol: 0.09, curve: 'lin' });
    }
    // brass stabs / pad
    if (s === 0) chord.forEach((n) => this.tone(bus, t, spb * 14, { type: 'sawtooth', f0: hz(n - 12), vol: 0.018, attack: 0.15, curve: 'lin' }));
    // melody (seeded by bar so it repeats)
    const melodyRhythm = battle ? [0, 3, 6, 8, 10, 12, 14] : [0, 6, 8, 12];
    if (melodyRhythm.includes(s) && (bar < 4 || I > 0.3)) {
      const seed = (bar * 31 + s * 7) % 5;
      const scale = [chord[0], chord[1], chord[2], chord[0] + 12, chord[1] + 12];
      const n = scale[seed];
      this.tone(bus, t, spb * 2.5, { type: 'square', f0: hz(n), vol: battle ? 0.03 : 0.025, curve: 'lin' });
      this.tone(bus, t, spb * 2.5, { type: 'triangle', f0: hz(n + 12), vol: 0.015, curve: 'lin' });
    }
  }
}

export const audio = new AudioEngine();
