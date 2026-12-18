// ---------------------------------------------------------------------------
// Iron Rumble – application bootstrap, main loop and screen flow.
// The game drops the player straight into a battle after loading; menus only
// appear once a battle has ended (or the player leaves it).
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { SDK } from './sdk.js';
import { profile } from './save.js';
import { audio } from './audio.js';
import { input } from './input.js';
import { HUD } from './hud.js';
import { HitCam } from './hitcam.js';
import { Battle } from './battle.js';
import { Hangar } from './hangar.js';
import { Screens } from './screens.js';
import { VEHICLES, PLANES, OPERATIONS, MAP_ORDER } from './data.js';
import { buildTank, buildPlane } from './models.js';
import { ads } from './ads.js';
import { $, el } from './utils.js';

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

class App {
  constructor() {
    this.canvas = $('#game');
    this.state = 'boot';
    this.paused = false;
    this.adPause = false;
    this.battle = null;
    this.hangar = null;
    this.thumbs = new Map();
    this.input = input;
    this.width = innerWidth; this.height = innerHeight;
    this.fpsEl = el('div', '', '');
    Object.assign(this.fpsEl.style, { position: 'fixed', left: '50%', bottom: '2px', transform: 'translateX(-50%)', zIndex: 60, font: '11px monospace', color: '#fff', textShadow: '0 1px 1px #000', pointerEvents: 'none' });
    document.body.appendChild(this.fpsEl);
  }

  setLoading(p, text) {
    const f = $('#ldFill'), t = $('#ldText');
    if (f) f.style.width = Math.round(p * 100) + '%';
    if (t && text) t.textContent = text;
  }

  detectQuality() {
    const q = profile.d.settings.quality;
    if (q !== 'auto') return q;
    if (SDK.isMobile) return 'low';
    const cores = navigator.hardwareConcurrency || 4;
    if (cores <= 4) return 'medium';
    return 'high';
  }

  async boot() {
    this.setLoading(0.05, 'Contacting HQ...');
    await SDK.init();
    SDK.loadingStart();
    this.setLoading(0.15, 'Loading your garage...');
    profile.load();
    const s = profile.d.settings;
    audio.volume = s.vol; audio.musicVolume = s.music;
    this.isTouch = SDK.isMobile || (('ontouchstart' in window) && !matchMedia('(pointer:fine)').matches);
    this.quality = this.detectQuality();
    this.fpsEl.style.display = s.fps ? '' : 'none';

    // renderer
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: this.quality !== 'low', powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = this.quality !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.3, 2200);
    this.resize();
    addEventListener('resize', () => this.resize());

    this.hud = new HUD($('#hud'));
    this.hud.show(false);
    this.hud.onPause = () => this.togglePause();
    this.hitcam = new HitCam();
    this.screens = new Screens(this);
    ads.init(this);
    input.attach(this.canvas);
    if (this.isTouch) { document.body.classList.add('touch'); input.setupTouch(document.body); input.showTouch(false); }
    input.onLockChange = (locked) => this.onLockChange(locked);

    // SDK events
    SDK.on('adStart', () => { this.adPause = true; audio.setMuted(true); });
    SDK.on('adEnd', () => { this.adPause = false; audio.setMuted(!!SDK.settings.muteAudio); });
    SDK.on('settings', (st) => audio.setMuted(!!st.muteAudio));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) profile.save(); // flush progress to the CrazyGames data module
      if (document.hidden && this.state === 'battle' && !this.paused && this.battle && !this.battle.ended) this.pause();
    });
    addEventListener('pagehide', () => profile.save());

    // first user gesture unlocks audio
    const unlockAudio = () => { audio.init(); audio.setMuted(!!SDK.settings.muteAudio); audio.setVolume(profile.d.settings.vol); audio.setMusicVolume(profile.d.settings.music); if (this.state === 'battle') audio.setMusic('battle'); };
    addEventListener('pointerdown', unlockAudio, { once: false });
    addEventListener('keydown', unlockAudio, { once: true });

    // ---- straight into the action
    this.setLoading(0.35, 'Building the battlefield...');
    await nextFrame();
    const first = this.firstBattleConfig();
    await this.startBattle(first, true);
    this.setLoading(1, 'Ready!');
    SDK.loadingStop();
    $('#loading').classList.add('out');
    setTimeout(() => { const l = $('#loading'); if (l) l.remove(); }, 800);
    this.last = performance.now();
    this.frames = 0; this.fpsT = 0;
    requestAnimationFrame((t) => this.loop(t));
  }

  firstBattleConfig() {
    const d = profile.d;
    const lineup = profile.lineup();
    if (!d.tutorialDone) return { mode: 'tutorial', map: 'clover', lineup, nation: d.nation, opId: 'op1' };
    const map = MAP_ORDER[Math.floor(Math.random() * MAP_ORDER.length)];
    return { mode: 'random', variant: Math.random() < 0.3 ? 'conquest' : 'domination', map, lineup, nation: d.nation };
  }

  nation() { return profile.d.nation; }

  // UI scale: --s for the battle HUD, --ms (CSS zoom) for menus so they always fit
  updateUIScale() {
    const W = innerWidth, H = innerHeight;
    const portrait = H > W * 1.1;
    const cl = (v, a, b) => Math.max(a, Math.min(b, v));
    const ui = { small: 0.88, normal: 1, large: 1.15 }[(profile.d && profile.d.settings.uiSize) || 'normal'] || 1;
    // HUD grows with the screen (Chromebooks / big monitors) and never drops below phone-readable size
    const s = cl(Math.min(W / 1100, H / 620) * ui, 0.68, 1.6);
    // menus are designed for a 1024x576 canvas and zoomed to fill the screen
    const ms = portrait ? cl((W / 520) * ui, 0.7, 1.4) : cl(Math.min(W / 1024, H / 576) * ui, 0.75, 2);
    const r = document.documentElement.style;
    r.setProperty('--s', s.toFixed(3));
    r.setProperty('--ms', ms.toFixed(3));
    const b = document.body.classList;
    b.toggle('portrait', portrait);
    b.toggle('vshort', H / ms < 640);
    b.toggle('vnarrow', W / ms < 1300);
    b.toggle('vtight', W / ms < 1250);
    b.toggle('short', H < 520);
    this.updateRotateHint();
  }
  updateRotateHint() {
    const show = this.isTouch && this.state === 'battle' && innerHeight > innerWidth * 1.1 && !this.rotateDismissed;
    let h = $('#rotateHint');
    if (!show) { if (h) h.remove(); return; }
    if (h) return;
    h = el('div', 'rotate-hint', '<div class="rh-icon">📱</div><b>Turn your phone sideways</b><small>Iron Rumble plays best in landscape</small><button class="btn small">PLAY ANYWAY</button>');
    h.id = 'rotateHint';
    document.body.appendChild(h);
    h.querySelector('button').addEventListener('click', () => { this.rotateDismissed = true; h.remove(); });
  }

  resize() {
    this.updateUIScale();
    ads.relayout();
    this.width = innerWidth; this.height = innerHeight;
    const dprCap = this.quality === 'high' ? 1.5 : this.quality === 'medium' ? 1.25 : 1;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, dprCap));
    this.renderer.setSize(this.width, this.height, false);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
  }

  // ------------------------------------------------------------ flow
  async startBattle(cfg, firstBoot = false) {
    if (!firstBoot) {
      // quick loading curtain
      const curtain = el('div', '', '<div class="ld-inner"><div class="ld-logo"><span class="l1">DEPLOYING</span></div><div class="ld-text">Loading battlefield...</div></div>');
      curtain.id = 'curtain';
      Object.assign(curtain.style, { position: 'fixed', inset: 0, zIndex: 90, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'radial-gradient(circle at 50% 40%, #2c4a6e 0%, #142030 70%)' });
      document.body.appendChild(curtain);
      await nextFrame(); await nextFrame();
      // entering gameplay from the menu: the one pre-battle midgame spot
      await this.midgame('battle-start');
    }
    ads.hideAll();
    if (this.hangar) this.hangar.hide();
    this.screens.clear();
    if (this.battle) { this.battle.dispose(); this.battle = null; }
    if (firstBoot) this.setLoading(0.6, 'Fueling the tanks...');
    await nextFrame();
    this.battle = new Battle(this, cfg);
    if (firstBoot) this.setLoading(0.9, 'Loading shells...');
    // compile shaders before the first frame to avoid hitches
    try { this.renderer.compile(this.battle.scene, this.camera); } catch (e) { /* ignore */ }
    this.state = 'battle';
    this.paused = false; this.lockPaused = false;
    this.updateRotateHint();
    this.hud.show(true);
    input.wantLock = !this.isTouch;
    if (this.isTouch) input.showTouch(true);
    this.screens.showDeploy(true);
    this.deployPending = true;
    SDK.gameplayStart();
    audio.setMusic('battle');
    const c = $('#curtain'); if (c) c.remove();
  }

  endBattle(res) {
    const d = profile.d;
    const st = res.stats;
    d.stats.battles++;
    if (res.win) d.stats.wins++;
    d.stats.kills += st.kills; d.stats.deaths += st.deaths; d.stats.racks += st.racks; d.stats.planes += st.planeKills;
    d.stats.caps += st.caps; d.stats.shots += st.shots; d.stats.hits += st.hits;
    for (const [id, n] of Object.entries(st.medals)) d.medals[id] = (d.medals[id] || 0) + n;
    profile.addCredits(res.credits); profile.addRP(res.rp);
    res.levelUps = profile.addXP(res.xp);
    for (const id of res.lineup) if (d.owned[id]) d.owned[id].battles++;
    if (d.booster > 0) d.booster--;
    d.battlesToCrate--;
    if (d.battlesToCrate <= 0) { d.crates++; d.battlesToCrate = 3; res.crateEarned = true; }
    profile.progressDaily('battles');
    if (res.win) profile.progressDaily('wins');
    // operations
    if (res.opId || res.mode === 'tutorial') {
      const opId = res.opId || 'op1';
      const op = OPERATIONS.find((o) => o.id === opId);
      if (res.win && op) {
        const prev = d.ops[opId] || 0;
        if (!prev) {
          res.firstClear = true;
          profile.addCredits(op.reward.cr); profile.addRP(op.reward.rp);
          if (op.reward.unlock) profile.grantVehicle(op.reward.unlock);
        }
        d.ops[opId] = Math.max(prev, res.stars || 1);
      }
    }
    if (res.mode === 'tutorial') d.tutorialDone = true;
    profile.save();
    if (res.win) SDK.happytime();
    SDK.gameplayStop();
    input.wantLock = false;
    input.unlock();
    if (this.isTouch) input.showTouch(false);
    this.screens.showDeploy(false);
    this.state = 'results';
    this.updateRotateHint();
    // battle finished: auto-launched midgame ad, then the rewards screen
    this.midgame('game-over').then(() => this.screens.showResults(res, () => this.toHangar()));
  }

  leaveBattle() {
    const b = this.battle;
    if (!b) return;
    this.paused = false; this.lockPaused = false;
    if (!b.ended) { b.ended = true; b.winner = 1; b.endReason = 'You left the battle'; }
    this.endBattle(b.buildResults(true));
  }

  async toHangar() {
    this.screens.clear();
    this.screens.showDeploy(false); this.deployPending = false;
    ads.hideAll();
    if (this.battle) { this.battle.dispose(); this.battle = null; }
    this.hud.show(false);
    if (!this.hangar) this.hangar = new Hangar(this);
    this.state = 'hangar';
    this.updateRotateHint();
    this.hangar.show();
  }

  showRespawn(b) {
    this.expectUnlock = true;
    if (b.mode.autoRespawn) { b.respawn(b.lineup[0]); this.relock(); return; }
    this.screens.showRespawn(b);
  }

  // ------------------------------------------------------------ pause & lock
  onLockChange(locked) {
    if (locked) {
      this.screens.showDeploy(false); this.deployPending = false;
      if (this.lockPaused) {
        // the click that grabbed the mouse back shouldn't also fire the gun
        this.lockPaused = false; this.paused = false;
        input.mouse.left = input.mouse.leftPressed = false;
        SDK.gameplayStart();
      }
      return;
    }
    if (this.expectUnlock) { this.expectUnlock = false; return; }
    // the mouse was released (Esc leaves pointer lock / fullscreen in browsers): freeze the
    // battle and ask for a click; the pause menu itself is on P
    if (this.canPause() && !this.paused) this.lockPause();
  }
  canPause() { return this.state === 'battle' && this.battle && !this.battle.ended && (this.battle.state === 'play' || this.battle.state === 'intro'); }
  lockPause() {
    this.paused = true; this.lockPaused = true;
    SDK.gameplayStop();
    this.screens.showDeploy(true, true);
  }
  togglePause() {
    if (!this.canPause()) return;
    if (this.paused && !this.lockPaused) this.resume(); else this.pause();
  }
  pause() {
    if (this.state !== 'battle' || (this.paused && !this.lockPaused)) return;
    this.lockPaused = false;
    this.screens.showDeploy(false); this.deployPending = false;
    this.paused = true;
    if (input.locked) { this.expectUnlock = true; input.unlock(); }
    SDK.gameplayStop();
    this.screens.showPause();
  }
  resume() {
    this.paused = false; this.lockPaused = false;
    this.screens.clear();
    ads.hideAll();
    SDK.gameplayStart();
    this.relock();
  }
  relock() {
    this.expectUnlock = false;
    if (!this.isTouch) input.lock();
  }

  // midgame ad at a natural break; gameplay is stopped around it
  async midgame(where = '') {
    if (!SDK.canShowMidgame()) return false;
    const inBattle = this.state === 'battle';
    if (inBattle) SDK.gameplayStop();
    const ok = await SDK.requestMidgame();
    if (inBattle && this.state === 'battle' && !this.paused && this.battle && !this.battle.ended && this.battle.state !== 'dead') SDK.gameplayStart();
    return ok;
  }

  rewarded() {
    audio.setMuted(true);
    return SDK.requestRewarded().then((ok) => { audio.setMuted(!!SDK.settings.muteAudio); return ok; });
  }

  // ------------------------------------------------------------ thumbnails
  thumb(id) {
    if (this.thumbs.has(id)) return this.thumbs.get(id);
    const def = VEHICLES[id] || PLANES[id];
    if (!def) return '';
    const W = 256, H = 160;
    if (!this.thumbRT) {
      this.thumbRT = new THREE.WebGLRenderTarget(W, H, { samples: 4 });
      this.thumbRT.texture.colorSpace = THREE.SRGBColorSpace;
      this.thumbScene = new THREE.Scene();
      this.thumbScene.add(new THREE.HemisphereLight(0xffffff, 0x667788, 1.6));
      const dl = new THREE.DirectionalLight(0xffffff, 2.2); dl.position.set(4, 6, 5); this.thumbScene.add(dl);
      this.thumbCam = new THREE.PerspectiveCamera(30, W / H, 0.1, 200);
      this.thumbPixels = new Uint8Array(W * H * 4);
      this.thumbCanvas = document.createElement('canvas'); this.thumbCanvas.width = W; this.thumbCanvas.height = H;
    }
    const owned = profile.d.owned[id];
    const m = PLANES[id] ? buildPlane(def) : buildTank(def, { camo: owned ? owned.camo : 'factory', number: 7 });
    const root = m.root;
    if (PLANES[id]) root.rotation.set(0.25, -2.4, 0.15);
    else root.rotation.y = -2.35;
    this.thumbScene.add(root);
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    const c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
    const r = Math.max(size.x, size.y * 1.4, size.z) * 0.5;
    const dist = r / Math.tan((30 * Math.PI / 180) / 2) * 0.85;
    this.thumbCam.position.set(c.x + dist * 0.15, c.y + dist * 0.38, c.z + dist * 0.9);
    this.thumbCam.lookAt(c);
    const prevTarget = this.renderer.getRenderTarget();
    const prevClear = this.renderer.getClearAlpha();
    this.renderer.setRenderTarget(this.thumbRT);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.clear();
    this.renderer.render(this.thumbScene, this.thumbCam);
    this.renderer.readRenderTargetPixels(this.thumbRT, 0, 0, W, H, this.thumbPixels);
    this.renderer.setRenderTarget(prevTarget);
    this.renderer.setClearColor(0x000000, prevClear);
    const g = this.thumbCanvas.getContext('2d');
    const img = g.createImageData(W, H);
    for (let y = 0; y < H; y++) img.data.set(this.thumbPixels.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
    g.putImageData(img, 0, 0);
    const url = this.thumbCanvas.toDataURL();
    this.thumbScene.remove(root);
    root.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    this.thumbs.set(id, url);
    return url;
  }

  // ------------------------------------------------------------ loop
  loop(t) {
    requestAnimationFrame((tt) => this.loop(tt));
    const dt = Math.min(0.1, (t - this.last) / 1000);
    this.last = t;
    this.frames++; this.fpsT += dt;
    if (this.fpsT > 0.5) { this.fpsEl.textContent = `${Math.round(this.frames / this.fpsT)} FPS`; this.frames = 0; this.fpsT = 0; }
    if (this.adPause) { input.endFrame(); return; }
    if (input.hit('KeyP') && !document.querySelector('#screens .overlay .panel:not(.pause)')) this.togglePause();
    // deploy prompt dismissal on touch / first click
    if (this.deployPending && (input.locked || (input.fallback && input.mouse.leftPressed) || (this.isTouch && (input.touch.fire || input.touch.move.x || input.touch.move.y || input.touch.look.dx)))) { this.deployPending = false; this.screens.showDeploy(false); }
    const r = this.renderer;
    if (this.state === 'battle' && this.battle) {
      if (!this.paused) this.battle.update(dt);
      r.render(this.battle.scene, this.camera);
      if (this.hitcam.active) {
        const rect = this.hud.hitcamRect();
        if (rect.w > 10) this.hitcam.render(r, rect);
      }
    } else if (this.state === 'results' && this.battle) {
      this.battle.camCtl.mode = 'orbit';
      if (!this.battle.camCtl.focus) this.battle.camCtl.focus = this.battle.player || { pos: new THREE.Vector3() };
      this.battle.world.update(dt, this.camera.position);
      this.battle.effects.update(dt);
      this.battle.camCtl.update(dt, null);
      r.render(this.battle.scene, this.camera);
    } else if (this.state === 'hangar' && this.hangar) {
      this.hangar.update(dt);
      r.render(this.hangar.scene, this.camera);
    }
    input.endFrame();
  }
}

const app = new App();
window.__app = app;
window.__sdk = SDK; // handy for debugging ads in the console
// keep the viewer's progress across live updates of the hosted page (Claude artifacts)
const hot = window.claude && window.claude.hot;
const start = (data) => {
  if (data && data.profile) window.__hotProfile = data.profile;
  app.boot().then(() => { if (hot && hot.snapshot) hot.snapshot(() => ({ profile: profile.data })); }).catch((e) => {
    console.error(e);
    const t = $('#ldText');
    if (t) t.textContent = 'Failed to start: ' + e.message;
  });
};
if (hot && hot.ready) hot.ready(start); else start((hot && hot.data) || {});
