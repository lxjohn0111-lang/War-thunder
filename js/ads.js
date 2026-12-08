// ---------------------------------------------------------------------------
// Ad placement (CrazyGames SDK v3):
//  * banners   – only on non-gameplay screens (hangar, results, respawn, pause),
//                in standard sizes, refreshed at most once a minute
//  * midgame   – at natural breaks (game over, between waves, after death,
//                before battles...), spaced by the SDK wrapper (3 min)
//  * rewarded  – always opt-in, each with a clear reward and its own cooldown
// ---------------------------------------------------------------------------
import { SDK } from './sdk.js';
import { profile } from './save.js';
import { $, el, fmtNum } from './utils.js';

const SIZES = [[728, 90], [468, 60], [320, 50]];

// rewarded ad types and their cooldowns (ms)
export const REWARDS = {
  double:   { cd: 0 },          // results: double battle rewards
  backup:   { cd: 0 },          // respawn: backup vehicle
  airstrike:{ cd: 0 },          // respawn: free air strike
  arty:     { cd: 0 },          // pause: free artillery barrage
  crate:    { cd: 600000 },     // free supply crate
  crate2:   { cd: 0 },          // double a crate's reward
  login2:   { cd: 0 },          // double the daily login reward
  credits:  { cd: 240000 },     // supply depot: credits
  rp:       { cd: 240000 },     // supply depot: research points
  booster:  { cd: 900000 },     // supply depot: x2 RP booster
  camo:     { cd: 120000 },     // unlock a camo
  mod:      { cd: 180000 },     // install an upgrade
  research: { cd: 180000 },     // RP toward a vehicle
  buy:      { cd: 180000 },     // credits toward a vehicle
  daily2:   { cd: 0 },          // double a daily task reward
};

class Ads {
  constructor() { this.app = null; this.visible = new Set(); this.timer = null; }
  init(app) { this.app = app; }

  // ------------------------------------------------------------ banners
  ms() { return parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ms')) || 1; }
  showBanner(place, force = false) {
    if (!SDK.ready) return;
    const W = innerWidth, ms = this.ms();
    const portrait = innerHeight > W * 1.1;
    let avail = W - 24;
    if (place === 'bottom' && innerHeight < 460) avail = Math.min(avail, 470); // keep short screens readable
    if (place === 'top') avail = portrait ? 0 : W - (14 + 300 + 14 + 290 + 14) * ms - 24; // gap between the hangar columns
    const size = SIZES.find(([w]) => w <= avail);
    if (!size) { this.hideBanner(place); return; }
    const id = 'ad-' + place;
    let c = $('#' + id);
    if (!c) { c = el('div', 'ad-slot ' + id); c.id = id; document.body.appendChild(c); }
    const key = size.join('x');
    const top = Math.round(64 * ms + 8);
    if (place === 'top') c.style.top = top + 'px';
    const fresh = c.dataset.size === key && !c.hidden && Date.now() - (+c.dataset.t || 0) < 60000;
    c.hidden = false;
    c.style.width = size[0] + 'px'; c.style.height = size[1] + 'px';
    document.documentElement.style.setProperty('--ad-' + place, (place === 'top' ? top + size[1] + 8 : size[1] + 16) + 'px');
    this.visible.add(place);
    if (fresh && !force) return;
    c.dataset.size = key; c.dataset.t = Date.now();
    SDK.requestBanner(id, size[0], size[1]);
    if (!this.timer) this.timer = setInterval(() => this.refresh(), 61000);
  }
  refresh() { for (const p of this.visible) this.showBanner(p, true); }
  relayout() { for (const p of this.visible) this.showBanner(p); }
  hideBanner(place) {
    const c = $('#ad-' + place);
    if (c && !c.hidden) { c.hidden = true; SDK.clearBanner('ad-' + place); }
    this.visible.delete(place);
    document.documentElement.style.setProperty('--ad-' + place, '0px');
    if (!this.visible.size) { clearInterval(this.timer); this.timer = null; }
  }
  hideAll() { for (const p of [...this.visible]) this.hideBanner(p); SDK.clearBanners(); }

  // ------------------------------------------------------------ rewarded
  cooldown(kind) {
    const cd = (REWARDS[kind] || {}).cd || 0;
    const last = (profile.d.adCd || {})[kind] || 0;
    return Math.max(0, cd - (Date.now() - last));
  }
  async reward(kind, grant) {
    if (this.cooldown(kind) > 0) return false;
    const ok = await this.app.rewarded();
    if (!ok) return false;
    profile.d.adCd = profile.d.adCd || {};
    profile.d.adCd[kind] = Date.now();
    grant();
    profile.save();
    return true;
  }
  // an opt-in rewarded button (shows a cooldown when not ready)
  btn(kind, label, cls = 'gold small') {
    const cd = this.cooldown(kind);
    if (cd > 0) return `<button class="btn ad small" data-rw="${kind}" disabled>⏳ ${Math.ceil(cd / 60000)} min</button>`;
    return `<button class="btn ad ${cls}" data-rw="${kind}">${label}</button>`;
  }
  // wire every [data-rw] button inside root to its grant function
  bind(root, grants, after) {
    root.querySelectorAll('[data-rw]').forEach((b) => {
      const kind = b.dataset.rw;
      const fn = grants[kind];
      if (!fn) return;
      b.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (b.disabled) return;
        b.disabled = true;
        const ok = await this.reward(kind, () => fn(b));
        if (!ok) { b.textContent = 'AD UNAVAILABLE'; setTimeout(() => { b.disabled = false; b.textContent = 'TRY AGAIN'; }, 2500); return; }
        if (after) after(kind);
      });
    });
  }
  anyDepotReady() { return ['credits', 'rp', 'booster', 'crate'].some((k) => this.cooldown(k) === 0); }
  depotAmounts() {
    const lvl = profile.d.level;
    return { cr: Math.round((2000 + lvl * 400) / 100) * 100, rp: Math.round((1200 + lvl * 250) / 100) * 100 };
  }
}

export const ads = new Ads();
export { fmtNum };
