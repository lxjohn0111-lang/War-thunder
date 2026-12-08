// ---------------------------------------------------------------------------
// CrazyGames SDK v3 wrapper.
// Every call is guarded so the game runs identically when the SDK is missing
// (offline, ad-blocked, self-hosted) – it simply falls back to localStorage
// and skips ads.
// ---------------------------------------------------------------------------
const LS_PREFIX = 'ironrumble_';

class CrazySDK {
  constructor() {
    this.sdk = null;
    this.ready = false;
    this.env = 'none';
    this.adPlaying = false;
    this.gameplayActive = false;
    this.lastMidgameAt = -Infinity;
    this.listeners = { adStart: [], adEnd: [], settings: [], auth: [] };
    this.settings = { muteAudio: false, disableChat: false };
    this.user = null;
    this.isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || ('ontouchstart' in window && navigator.maxTouchPoints > 1);
  }

  on(evt, fn) { (this.listeners[evt] ||= []).push(fn); }
  emit(evt, ...a) { (this.listeners[evt] || []).forEach((f) => { try { f(...a); } catch (e) { console.warn(e); } }); }

  async init() {
    const w = window;
    if (!w.CrazyGames || !w.CrazyGames.SDK) {
      console.info('[SDK] CrazyGames SDK not present – running standalone');
      return false;
    }
    this.sdk = w.CrazyGames.SDK;
    try {
      await Promise.race([
        this.sdk.init(),
        new Promise((_, rej) => setTimeout(() => rej(new Error('SDK init timeout')), 6000)),
      ]);
      this.env = this.sdk.environment || 'unknown';
      this.ready = this.env !== 'disabled';
      console.info('[SDK] environment:', this.env);
    } catch (e) {
      console.warn('[SDK] init failed', e);
      this.ready = false;
      return false;
    }
    if (!this.ready) return false;
    try {
      this.settings = { ...this.settings, ...(this.sdk.game.settings || {}) };
      this.sdk.game.addSettingsChangeListener((s) => {
        this.settings = { ...this.settings, ...s };
        this.emit('settings', this.settings);
      });
    } catch (e) { /* older sdk */ }
    try {
      const sys = this.sdk.user && this.sdk.user.systemInfo;
      if (sys && sys.device && sys.device.type) this.isMobile = sys.device.type !== 'desktop';
    } catch (e) { /* ignore */ }
    try {
      if (this.sdk.user && this.sdk.user.isUserAccountAvailable) {
        this.user = await this.sdk.user.getUser();
        this.sdk.user.addAuthListener((u) => { this.user = u; this.emit('auth', u); });
      }
    } catch (e) { /* ignore */ }
    return true;
  }

  // -------------------------------------------------- loading / gameplay
  loadingStart() { this._call(() => this.sdk.game.loadingStart()); }
  loadingStop() { this._call(() => this.sdk.game.loadingStop()); }
  gameplayStart() {
    if (this.gameplayActive) return;
    this.gameplayActive = true;
    this._call(() => this.sdk.game.gameplayStart());
  }
  gameplayStop() {
    if (!this.gameplayActive) return;
    this.gameplayActive = false;
    this._call(() => this.sdk.game.gameplayStop());
  }
  happytime() { this._call(() => this.sdk.game.happytime()); }

  // -------------------------------------------------- ads
  // midgame ads are rate limited (CrazyGames asks for ≥ 3 min spacing)
  // CrazyGames enforces the real ad frequency on its side, so we request a midgame at
  // every natural break; this only stops two requests firing for the same break.
  canShowMidgame() { return this.ready && !this.adPlaying && performance.now() - this.lastMidgameAt > 8000; }

  requestMidgame() {
    return new Promise((resolve) => {
      if (!this.canShowMidgame()) return resolve(false);
      this.lastMidgameAt = performance.now();
      this._ad('midgame', resolve);
    });
  }

  // resolves true when the reward should be granted
  requestRewarded() {
    return new Promise((resolve) => {
      if (!this.ready) {
        // Standalone build: grant the reward so the feature still works.
        return resolve(true);
      }
      this._ad('rewarded', (ok) => {
        // never follow a rewarded ad straight away with a midgame ad
        if (ok) this.lastMidgameAt = performance.now();
        resolve(ok);
      });
    });
  }

  _ad(type, resolve) {
    let done = false;
    const finish = (ok) => {
      if (done) return; done = true;
      if (this.adPlaying) { this.adPlaying = false; this.emit('adEnd'); }
      resolve(ok);
    };
    console.info('[SDK] requestAd', type);
    try {
      this.sdk.ad.requestAd(type, {
        adStarted: () => { console.info('[SDK] ad started', type); this.adPlaying = true; this.emit('adStart'); },
        adFinished: () => { console.info('[SDK] ad finished', type); finish(true); },
        adError: (err) => { console.info('[SDK] ad error', type, err); finish(false); },
      });
    } catch (e) {
      finish(false);
    }
  }

  // -------------------------------------------------- persistent data
  getItem(key) {
    if (this.ready && this.sdk.data) {
      try {
        const v = this.sdk.data.getItem(key);
        if (v !== null && v !== undefined) return v;
      } catch (e) { /* fall through */ }
    }
    try { return localStorage.getItem(LS_PREFIX + key); } catch (e) { return null; }
  }
  setItem(key, value) {
    if (this.ready && this.sdk.data) {
      try { this.sdk.data.setItem(key, value); } catch (e) { /* ignore */ }
    }
    try { localStorage.setItem(LS_PREFIX + key, value); } catch (e) { /* ignore */ }
  }

  // -------------------------------------------------- banners (menus only)
  requestBanner(id, width, height) {
    this._call(() => this.sdk.banner.requestBanner({ id, width, height }));
  }
  showBanner(containerId) {
    this._call(() => this.sdk.banner.requestResponsiveBanner(containerId));
  }
  clearBanner(id) { this._call(() => this.sdk.banner.clearBanner(id)); }
  clearBanners() { this._call(() => this.sdk.banner.clearAllBanners()); }

  _call(fn) {
    if (!this.ready) return;
    try {
      const r = fn();
      if (r && typeof r.catch === 'function') r.catch((e) => console.info('[SDK]', e));
    } catch (e) { console.info('[SDK]', e); }
  }
}

export const SDK = new CrazySDK();
