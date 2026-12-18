// ---------------------------------------------------------------------------
// Ad placement (CrazyGames SDK v3):
//  * banners   – only where the player stays a while: the menu top bar (same
//                spot on every menu tab) and the results screen; standard
//                sizes, refreshed at most once a minute
//  * midgame   – entering a battle from the menu, and automatically when a
//                battle ends; the CrazyGames SDK decides how often they show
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
  constructor() { this.app = null; this.wanted = new Set(); this.visible = new Set(); this.timer = null; }
  init(app) { this.app = app; }

  // ------------------------------------------------------------ banners
  ms() { return parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ms')) || 1; }
  // where the banner goes: {size, top, left} in screen px, or null when it doesn't fit
  place(place) {
    const W = innerWidth, H = innerHeight;
    if (place === 'bottom') {
      const avail = Math.min(W - 24, H < 460 ? 470 : W); // keep short screens readable
      const size = SIZES.find(([w]) => w <= avail);
      return size && { size, bottom: 8, left: W / 2 };
    }
    // 'top': the middle of the menu's top bar, the same spot on every menu tab
    const bar = $('.m-top'), slot = $('#mAdSlot');
    const body = document.body.classList;
    body.remove('ad-squeeze');
    if (!bar || !slot || H > W * 1.1) return null; // portrait: no room
    const inBar = () => {
      const br = bar.getBoundingClientRect(), sr = slot.getBoundingClientRect();
      const k = br.width > 0 ? W / br.width : 1; // engines that report un-zoomed rects
      const barTop = br.top * k, barH = br.height * k;
      const lo = sr.left * k + 4, hi = sr.right * k - 4; // free span between the tab icons and the commander badge
      for (const [w, h] of SIZES) {
        if (h > barH - 6) continue;
        // centred on the screen when it fits there, else centred in the free span
        let cx = W / 2;
        if (cx - w / 2 < lo || cx + w / 2 > hi) cx = (lo + hi) / 2;
        if (cx - w / 2 < lo || cx + w / 2 > hi) continue;
        return { barTop, barH, p: { size: [w, h], top: Math.round(barTop + (barH - h) / 2), left: Math.round(cx), inBar: true } };
      }
      return { barTop, barH, p: null };
    };
    let m = inBar();
    if (m.p) return m.p;
    // still too tight: fold the active tab's label away (icons stay) and try again
    body.add('ad-squeeze');
    const m2 = inBar();
    if (m2.p) return m2.p;
    body.remove('ad-squeeze');
    m = inBar();
    const { barTop, barH } = m;
    // too narrow for the bar: a strip right under it (the menu views move down to make room)
    if (H < 480) return null;
    const size = SIZES.find(([w, h]) => w <= W - 24 && h <= 60);
    return size && { size, top: Math.round(barTop + barH + 5), left: W / 2, inBar: false };
  }
  showBanner(place, force = false) {
    if (!SDK.ready) return;
    this.wanted.add(place);
    const p = this.place(place);
    if (!p) { this.clearSlot(place); return; }
    const { size } = p;
    const id = 'ad-' + place;
    let c = $('#' + id);
    if (!c) { c = el('div', 'ad-slot ' + id); c.id = id; document.body.appendChild(c); }
    const key = size.join('x');
    const fresh = c.dataset.size === key && !c.hidden && Date.now() - (+c.dataset.t || 0) < 60000;
    c.hidden = false;
    c.style.width = size[0] + 'px'; c.style.height = size[1] + 'px';
    c.style.left = p.left + 'px';
    if (place === 'top') {
      c.style.top = p.top + 'px';
      const rs = document.documentElement.style;
      // modals keep clear of the banner; the menu views only move down when it sits under the bar
      rs.setProperty('--ad-top', (p.top + size[1] + 6) + 'px');
      rs.setProperty('--ad-strip', p.inBar ? '0px' : (size[1] + 10) / this.ms() + 'px');
    } else {
      document.documentElement.style.setProperty('--ad-bottom', size[1] + 16 + 'px');
    }
    this.visible.add(place);
    if (fresh && !force) return;
    c.dataset.size = key; c.dataset.t = Date.now();
    SDK.requestBanner(id, size[0], size[1]);
    if (!this.timer) this.timer = setInterval(() => this.refresh(), 61000);
  }
  refresh() { for (const p of this.visible) this.showBanner(p, true); }
  // after a resize: every banner the current screen wants is placed again (it may fit now, or no longer)
  relayout() { for (const p of [...this.wanted]) this.showBanner(p); }
  hideBanner(place) {
    this.wanted.delete(place);
    if (place === 'top') document.body.classList.remove('ad-squeeze');
    this.clearSlot(place);
  }
  clearSlot(place) {
    const c = $('#ad-' + place);
    if (c && !c.hidden) { c.hidden = true; SDK.clearBanner('ad-' + place); }
    this.visible.delete(place);
    document.documentElement.style.setProperty('--ad-' + place, '0px');
    if (place === 'top') document.documentElement.style.setProperty('--ad-strip', '0px');
    if (!this.visible.size) { clearInterval(this.timer); this.timer = null; }
  }
  hideAll() { for (const p of new Set([...this.visible, ...this.wanted])) this.hideBanner(p); SDK.clearBanners(); }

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
