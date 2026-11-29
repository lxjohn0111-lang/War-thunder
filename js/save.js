// ---------------------------------------------------------------------------
// Player profile: currencies, research, owned vehicles, mods, missions...
// Persisted through the CrazyGames data module (falls back to localStorage).
// ---------------------------------------------------------------------------
import { SDK } from './sdk.js';
import { VEHICLES, PLANES, NATION_ORDER, DAILY_POOL, XP_FOR_LEVEL, LEVEL_REWARD, vehicleList } from './data.js';
import { todayKey, makeRng } from './utils.js';

const KEY = 'profile_v1';

function freshProfile() {
  const p = {
    v: 1,
    level: 1, xp: 0,
    credits: 2500, rp: 0,
    nation: 'verdan',
    owned: {},
    researched: {},
    lineup: { verdan: [], sandor: [], frost: [] },
    tutorialDone: false,
    ops: {},
    daily: null,
    login: { last: '', streak: 0 },
    stats: { battles: 0, wins: 0, kills: 0, deaths: 0, racks: 0, planes: 0, caps: 0, bestWave: 0, shots: 0, hits: 0 },
    medals: {},
    booster: 0,
    crates: 1,
    battlesToCrate: 3,
    lastMode: 'random',
    lastMap: null,
    settings: { sens: 1.0, invertY: false, vol: 0.8, music: 0.45, quality: 'auto', fps: false, assist: true },
    seen: {},
  };
  for (const v of Object.values(VEHICLES)) {
    if (v.starter) { p.owned[v.id] = newOwned(); p.researched[v.id] = true; p.lineup[v.nation].push(v.id); }
  }
  for (const pl of Object.values(PLANES)) {
    if (pl.starter) { p.owned[pl.id] = newOwned(); p.researched[pl.id] = true; }
  }
  return p;
}
function newOwned() { return { mods: {}, camo: 'factory', camos: { factory: true }, kills: 0, battles: 0 }; }

class Profile {
  constructor() { this.data = null; this.dirty = false; this.listeners = []; }

  load() {
    let raw = null;
    try { raw = SDK.getItem(KEY); } catch (e) { raw = null; }
    let d = null;
    if (raw) { try { d = JSON.parse(raw); } catch (e) { d = null; } }
    if (typeof window !== 'undefined' && window.__hotProfile && window.__hotProfile.v === 1) d = JSON.parse(JSON.stringify(window.__hotProfile));
    const fresh = freshProfile();
    if (!d || d.v !== 1) d = fresh;
    // merge new defaults
    for (const k of Object.keys(fresh)) if (d[k] === undefined) d[k] = fresh[k];
    d.settings = { ...fresh.settings, ...d.settings };
    d.stats = { ...fresh.stats, ...d.stats };
    for (const n of NATION_ORDER) if (!d.lineup[n]) d.lineup[n] = fresh.lineup[n];
    for (const id of Object.keys(fresh.owned)) if (!d.owned[id]) { d.owned[id] = newOwned(); d.researched[id] = true; }
    this.data = d;
    this.ensureDaily();
    this.save();
    return d;
  }

  save() {
    try { SDK.setItem(KEY, JSON.stringify(this.data)); } catch (e) { console.warn('save failed', e); }
    this.listeners.forEach((f) => f(this.data));
  }
  onChange(f) { this.listeners.push(f); }

  get d() { return this.data; }

  // ----------------------------------------------------------- currencies
  addCredits(n) { this.data.credits = Math.max(0, Math.round(this.data.credits + n)); }
  addRP(n) { this.data.rp = Math.max(0, Math.round(this.data.rp + n)); }
  canAfford(cr = 0, rp = 0) { return this.data.credits >= cr && this.data.rp >= rp; }

  // returns list of level-up reward objects
  addXP(n) {
    const ups = [];
    this.data.xp += Math.round(n);
    while (this.data.level < 60 && this.data.xp >= XP_FOR_LEVEL(this.data.level)) {
      this.data.xp -= XP_FOR_LEVEL(this.data.level);
      this.data.level++;
      const r = LEVEL_REWARD(this.data.level);
      this.addCredits(r.cr); this.addRP(r.rp); this.data.crates += r.crate;
      ups.push({ level: this.data.level, ...r });
    }
    return ups;
  }

  // ----------------------------------------------------------- vehicles
  isOwned(id) { return !!this.data.owned[id]; }
  isResearched(id) { return !!this.data.researched[id]; }
  prereqMet(v) { return !v.prereq || this.isOwned(v.prereq) || this.isResearched(v.prereq); }
  research(id) {
    const v = VEHICLES[id] || PLANES[id];
    if (!v || this.isResearched(id) || !this.prereqMet(v)) return false;
    if (!this.canAfford(0, v.cost.rp)) return false;
    this.addRP(-v.cost.rp);
    this.data.researched[id] = true;
    this.save();
    return true;
  }
  buy(id) {
    const v = VEHICLES[id] || PLANES[id];
    if (!v || this.isOwned(id) || !this.isResearched(id)) return false;
    if (!this.canAfford(v.cost.cr, 0)) return false;
    this.addCredits(-v.cost.cr);
    this.data.owned[id] = newOwned();
    // auto-add to lineup if there is room
    if (VEHICLES[id]) {
      const lu = this.data.lineup[v.nation];
      if (lu.length < 4) lu.push(id);
    }
    this.save();
    return true;
  }
  grantVehicle(id) {
    const v = VEHICLES[id] || PLANES[id];
    if (!v) return;
    this.data.researched[id] = true;
    if (!this.data.owned[id]) this.data.owned[id] = newOwned();
    if (VEHICLES[id]) {
      const lu = this.data.lineup[v.nation];
      if (!lu.includes(id) && lu.length < 4) lu.push(id);
    }
  }
  hasMod(id, mod) { const o = this.data.owned[id]; return !!(o && o.mods[mod]); }
  buyMod(id, mod, cost) {
    const o = this.data.owned[id];
    if (!o || o.mods[mod] || !this.canAfford(cost, 0)) return false;
    this.addCredits(-cost); o.mods[mod] = true; this.save(); return true;
  }
  lineup(nation = this.data.nation) {
    return (this.data.lineup[nation] || []).filter((id) => this.isOwned(id));
  }
  setLineupSlot(nation, idx, id) {
    const lu = this.data.lineup[nation];
    const existing = lu.indexOf(id);
    if (existing >= 0) lu.splice(existing, 1);
    if (id) { if (idx >= lu.length) lu.push(id); else lu.splice(idx, 0, id); }
    while (lu.length > 4) lu.pop();
    this.save();
  }
  bestPlane(nation = this.data.nation) {
    const owned = Object.values(PLANES).filter((p) => p.nation === nation && this.isOwned(p.id));
    owned.sort((a, b) => b.rank - a.rank);
    return owned[0] || PLANES.p_gnat;
  }
  lineupBR(nation = this.data.nation) {
    const lu = this.lineup(nation);
    if (!lu.length) return 1;
    return Math.max(...lu.map((id) => VEHICLES[id].br));
  }
  nextResearch(nation = this.data.nation) {
    const list = vehicleList(nation).filter((v) => !this.isResearched(v.id) && this.prereqMet(v));
    const pri = { medium: 0, heavy: 1, light: 2, td: 3, mbt: 4, spaa: 5 };
    list.sort((a, b) => a.cost.rp - b.cost.rp || (pri[a.type] ?? 9) - (pri[b.type] ?? 9));
    return list[0] || null;
  }

  // ----------------------------------------------------------- daily tasks
  ensureDaily() {
    const key = todayKey();
    if (this.data.daily && this.data.daily.date === key) return;
    const rng = makeRng(Math.floor(Date.now() / 86400000) * 7 + 13);
    const pool = DAILY_POOL.slice();
    const tasks = [];
    for (let i = 0; i < 3; i++) {
      const t = pool.splice(Math.floor(rng() * pool.length), 1)[0];
      const n = t.n[Math.floor(rng() * t.n.length)];
      tasks.push({ id: t.id, text: t.text.replace('{n}', n), n, progress: 0, claimed: false, reward: t.reward });
    }
    this.data.daily = { date: key, tasks };
    // login streak
    const last = this.data.login.last;
    if (last !== key) {
      const y = new Date(Date.now() - 86400000);
      const yKey = `${y.getFullYear()}-${y.getMonth() + 1}-${y.getDate()}`;
      this.data.login.streak = last === yKey ? this.data.login.streak + 1 : 1;
      this.data.login.last = key;
      this.data.login.pending = true;
    }
  }
  progressDaily(id, amount = 1) {
    if (!this.data.daily) return;
    for (const t of this.data.daily.tasks) {
      if (t.id === id && !t.claimed) t.progress = Math.min(t.n, t.progress + amount);
    }
  }
  claimDaily(i) {
    const t = this.data.daily.tasks[i];
    if (!t || t.claimed || t.progress < t.n) return null;
    t.claimed = true;
    this.addCredits(t.reward.cr); this.addRP(t.reward.rp); this.data.crates += 1;
    this.save();
    return t.reward;
  }
  dailyClaimable() { return this.data.daily ? this.data.daily.tasks.filter((t) => !t.claimed && t.progress >= t.n).length : 0; }

  reset() { this.data = freshProfile(); this.ensureDaily(); this.save(); }
}

export const profile = new Profile();
