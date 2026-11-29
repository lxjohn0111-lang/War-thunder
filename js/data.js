// ---------------------------------------------------------------------------
// Static game data: nations, vehicles, shells, mods, maps, medals, missions
// Everything here is original content for Iron Rumble.
// ---------------------------------------------------------------------------

export const NATIONS = {
  verdan: { id: 'verdan', name: 'Verdan Union', short: 'VERDAN', color: 0x5f7a3a, color2: 0x3f5428, accent: 0xf2c94c, emblem: 'cog', css: '#7fa14a', blurb: 'Balanced tanks with dependable guns.' },
  sandor: { id: 'sandor', name: 'Sandoria', short: 'SANDOR', color: 0xc9a066, color2: 0x8f6a3a, accent: 0xd9482b, emblem: 'sun', css: '#d8ad6a', blurb: 'Fast hunters with sharp penetration.' },
  frost:  { id: 'frost',  name: 'Frostmark', short: 'FROST', color: 0x8a9aa6, color2: 0x5c6b78, accent: 0x6fd3ff, emblem: 'flake', css: '#9fb4c4', blurb: 'Thick armour and huge cannons.' },
};
export const NATION_ORDER = ['verdan', 'sandor', 'frost'];

export const TYPE_INFO = {
  light:  { name: 'Light Tank', icon: '◆', desc: 'Fast scout. Flank & capture.' },
  medium: { name: 'Medium Tank', icon: '■', desc: 'All-rounder. Fight anywhere.' },
  heavy:  { name: 'Heavy Tank', icon: '⬢', desc: 'Thick armour. Lead the push.' },
  td:     { name: 'Tank Destroyer', icon: '▲', desc: 'Huge gun, thin skin. Snipe.' },
  spaa:   { name: 'Anti-Air', icon: '✦', desc: 'Shreds aircraft. Fragile.' },
  mbt:    { name: 'Main Battle Tank', icon: '★', desc: 'Top tier. Fast, armoured, deadly.' },
  plane:  { name: 'Strike Aircraft', icon: '✈', desc: 'Called in with Strike Points.' },
  truck:  { name: 'Supply Truck', icon: '▪', desc: '' },
  atgun:  { name: 'AT Gun', icon: '⊥', desc: '' },
  bunker: { name: 'Bunker', icon: '▬', desc: '' },
  boss:   { name: 'Super-Heavy', icon: '☠', desc: 'A walking fortress.' },
};

// Shell archetypes. pen values on vehicles are at point blank; decay is per 1000 m.
export const SHELLS = {
  AP:     { name: 'AP',     long: 'Armour Piercing',          color: '#ffd34d', ric: 68, decay: 0.30, path: 3.0, dmg: 120, fuse: 0,   blast: 0,   spall: 5, cone: 18, tracer: 0xffe08a },
  APHE:   { name: 'APHE',   long: 'AP High-Explosive',        color: '#ff9f43', ric: 66, decay: 0.32, path: 1.1, dmg: 70,  fuse: 1.1, blast: 1.9, spall: 7, cone: 26, tracer: 0xffb36b },
  HE:     { name: 'HE',     long: 'High-Explosive',           color: '#ff5d5d', ric: 89, decay: 0.0,  path: 0,   dmg: 0,   fuse: 0,   blast: 2.4, spall: 9, cone: 45, tracer: 0xff8a6b },
  HEAT:   { name: 'HEAT',   long: 'Shaped Charge',            color: '#c77dff', ric: 77, decay: 0.0,  path: 1.8, dmg: 130, fuse: 0,   blast: 0.8, spall: 5, cone: 16, tracer: 0xd7a6ff },
  APDS:   { name: 'APDS',   long: 'AP Discarding Sabot',      color: '#4dd2ff', ric: 74, decay: 0.22, path: 3.6, dmg: 150, fuse: 0,   blast: 0,   spall: 6, cone: 14, tracer: 0x9fe8ff },
  APFSDS: { name: 'APFSDS', long: 'Fin-Stabilised Dart',      color: '#56f0a6', ric: 82, decay: 0.10, path: 4.2, dmg: 170, fuse: 0,   blast: 0,   spall: 8, cone: 16, tracer: 0xa6ffd5 },
  HEI:    { name: 'HEI',    long: 'Autocannon HE-Incendiary', color: '#ff7b54', ric: 70, decay: 0.40, path: 0.8, dmg: 28,  fuse: 0,   blast: 0.7, spall: 1, cone: 30, tracer: 0xff9c6b },
  MG:     { name: 'MG',     long: 'Machine Gun',              color: '#ffe8a3', ric: 60, decay: 0.5,  path: 0.4, dmg: 14,  fuse: 0,   blast: 0,   spall: 0, cone: 10, tracer: 0xfff0b0 },
  BOMB:   { name: 'BOMB',   long: 'Aerial Bomb',              color: '#ff5d5d', ric: 90, decay: 0,    path: 0,   dmg: 0,   fuse: 0,   blast: 9.0, spall: 0, cone: 0,  tracer: 0x333333 },
  ROCKET: { name: 'RKT',    long: 'Rocket',                   color: '#ff5d5d', ric: 85, decay: 0,    path: 0,   dmg: 0,   fuse: 0,   blast: 4.0, spall: 0, cone: 0,  tracer: 0xffc070 },
};

export const MODS = {
  parts:  { name: 'Field Repair Kit', icon: '🔧', desc: 'Repairs 40% faster.', base: 500 },
  fpe:    { name: 'Fire Suppression', icon: '🧯', desc: 'Fires are put out automatically.', base: 700 },
  engine: { name: 'Engine Tune-Up',   icon: '⚙️', desc: '+14% top speed & acceleration.', base: 900 },
  turret: { name: 'Turret Drive',     icon: '🔄', desc: '+30% turret traverse speed.', base: 800 },
  loader: { name: 'Loader Drills',    icon: '💪', desc: '-15% reload time.', base: 1100 },
  armor:  { name: 'Add-on Armour',    icon: '🛡️', desc: '+12% armour on all plates.', base: 1200 },
  optics: { name: 'Gunner Optics',    icon: '🔭', desc: 'Extra zoom & longer spotting.', base: 600 },
  shell:  { name: 'Special Ammo',     icon: '💥', desc: 'Unlocks this vehicle\'s special shell.', base: 1400 },
};
export const MOD_ORDER = ['parts', 'fpe', 'engine', 'turret', 'loader', 'optics', 'armor', 'shell'];

export const RANK_COST = {
  1: { rp: 1400, cr: 3200 },
  2: { rp: 3800, cr: 9000 },
  3: { rp: 8500, cr: 21000 },
  4: { rp: 16000, cr: 42000 },
  5: { rp: 28000, cr: 70000 },
};
export const RANK_ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];

// Default per-type crew layout & stats
const TYPE_DEF = {
  light:  { crew: 3, turn: 52, accel: 6.2, rev: 0.45, trav: 38, elev: 16, dep: -9, maxEl: 22, top: 16 },
  medium: { crew: 5, turn: 40, accel: 4.8, rev: 0.40, trav: 26, elev: 12, dep: -8, maxEl: 20, top: 18 },
  heavy:  { crew: 5, turn: 30, accel: 3.4, rev: 0.33, trav: 18, elev: 8,  dep: -6, maxEl: 18, top: 25 },
  td:     { crew: 4, turn: 36, accel: 4.4, rev: 0.40, trav: 22, elev: 9,  dep: -7, maxEl: 18, top: 15 },
  spaa:   { crew: 3, turn: 46, accel: 5.4, rev: 0.45, trav: 70, elev: 50, dep: -5, maxEl: 80, top: 8 },
  mbt:    { crew: 4, turn: 46, accel: 6.4, rev: 0.55, trav: 40, elev: 20, dep: -9, maxEl: 20, top: 30 },
  truck:  { crew: 1, turn: 40, accel: 4.0, rev: 0.40, trav: 0,  elev: 0,  dep: 0,  maxEl: 0,  top: 4 },
  atgun:  { crew: 2, turn: 0,  accel: 0,   rev: 0,    trav: 22, elev: 10, dep: -5, maxEl: 15, top: 5 },
  bunker: { crew: 3, turn: 0,  accel: 0,   rev: 0,    trav: 20, elev: 8,  dep: -5, maxEl: 10, top: 60 },
  boss:   { crew: 8, turn: 20, accel: 2.4, rev: 0.3,  trav: 12, elev: 6,  dep: -5, maxEl: 15, top: 60 },
};

function V(o) {
  const d = TYPE_DEF[o.type];
  const v = {
    crew: d.crew, turn: d.turn, accel: d.accel, revFrac: d.rev, trav: d.trav, elevSpeed: d.elev,
    dep: d.dep, maxEl: d.maxEl, ammo: 40, mods: ['parts', 'fpe', 'engine', 'turret', 'loader', 'optics', 'armor'],
    ...o,
  };
  v.armor = { top: d.top, ...o.armor };
  if (v.shells.some((s) => s.special)) v.mods = [...v.mods, 'shell'];
  if (!v.cost) v.cost = RANK_COST[v.rank];
  return v;
}
// shell helper
const S = (type, pen, vel, extra = {}) => ({ type, pen, vel, ...extra });

export const VEHICLES = {
  // ============================== VERDAN UNION ==============================
  v_sprocket: V({ id: 'v_sprocket', nation: 'verdan', name: 'Sprocket', type: 'light', rank: 1, br: 1.0, starter: true, col: 0,
    speed: 58, reload: 2.6, caliber: 37, crew: 3,
    shells: [S('AP', 58, 520), S('HE', 6, 470)],
    armor: { hf: 25, hs: 15, hr: 15, tf: 30, ts: 20, tr: 20, glacis: 30, tAng: 10 },
    m: { L: 5.0, W: 2.7, hullH: 0.95, trackH: 0.85, wheels: 4, glacis: 0.32, turret: { type: 'round', L: 1.8, W: 1.7, H: 0.8, z: 0.15 }, gun: { len: 2.0, r: 0.06, brake: false }, extras: ['jerry', 'lights', 'antenna', 'exhaust'] } }),
  v_badger: V({ id: 'v_badger', nation: 'verdan', name: 'Badger', type: 'medium', rank: 1, br: 1.3, starter: true, col: 1,
    speed: 44, reload: 3.8, caliber: 75,
    shells: [S('APHE', 66, 430), S('HE', 14, 400)],
    armor: { hf: 50, hs: 30, hr: 25, tf: 55, ts: 35, tr: 35, glacis: 40, tAng: 5 },
    m: { L: 5.8, W: 3.0, hullH: 1.15, trackH: 0.95, wheels: 5, glacis: 0.36, turret: { type: 'cast', L: 2.3, W: 2.1, H: 0.95, z: 0.0 }, gun: { len: 2.3, r: 0.085, brake: false }, extras: ['spare', 'boxes', 'mg', 'antenna', 'exhaust', 'lights'] } }),
  v_mule: V({ id: 'v_mule', nation: 'verdan', name: 'Mule', type: 'spaa', rank: 2, br: 2.0, col: 4, prereq: 'v_sprocket',
    speed: 52, reload: 5.0, caliber: 20, auto: { rof: 9, mag: 60, twin: true },
    shells: [S('HEI', 28, 560)],
    armor: { hf: 18, hs: 12, hr: 10, tf: 12, ts: 8, tr: 8, glacis: 30, tAng: 0 },
    m: { L: 5.4, W: 2.8, hullH: 0.95, trackH: 0.85, wheels: 5, glacis: 0.3, turret: { type: 'open', L: 2.2, W: 2.2, H: 0.6, z: -0.3 }, gun: { len: 1.8, r: 0.04, twin: true }, extras: ['jerry', 'boxes', 'exhaust'] } }),
  v_warden: V({ id: 'v_warden', nation: 'verdan', name: 'Warden', type: 'medium', rank: 2, br: 2.3, col: 1, prereq: 'v_badger',
    speed: 46, reload: 4.2, caliber: 76,
    shells: [S('APHE', 104, 560), S('HE', 15, 480), S('APDS', 150, 700, { special: true })],
    armor: { hf: 63, hs: 38, hr: 30, tf: 76, ts: 50, tr: 45, glacis: 50, tAng: 8 },
    m: { L: 6.0, W: 3.1, hullH: 1.2, trackH: 1.0, wheels: 5, glacis: 0.4, turret: { type: 'cast', L: 2.5, W: 2.3, H: 1.0, z: 0.05 }, gun: { len: 3.0, r: 0.085, brake: true }, extras: ['spare', 'boxes', 'mg', 'antenna', 'exhaust', 'tarp', 'lights'] } }),
  v_hornet: V({ id: 'v_hornet', nation: 'verdan', name: 'Hornet', type: 'td', rank: 2, br: 2.7, col: 3, prereq: 'v_badger',
    speed: 42, reload: 4.6, caliber: 90, casemate: 14,
    shells: [S('APHE', 130, 600), S('HE', 18, 500)],
    armor: { hf: 70, hs: 25, hr: 20, tf: 70, ts: 25, tr: 20, glacis: 48, tAng: 30 },
    m: { L: 6.0, W: 3.0, hullH: 1.0, trackH: 0.95, wheels: 5, glacis: 0.3, turret: { type: 'none' }, casemate: { L: 3.0, W: 2.4, H: 0.9, z: 0.2 }, gun: { len: 3.4, r: 0.1, brake: true }, extras: ['spare', 'jerry', 'exhaust', 'logs'] } }),
  v_bulwark: V({ id: 'v_bulwark', nation: 'verdan', name: 'Bulwark', type: 'heavy', rank: 3, br: 3.3, col: 2, prereq: 'v_warden',
    speed: 36, reload: 6.2, caliber: 85,
    shells: [S('APHE', 140, 560), S('HE', 18, 480), S('APDS', 200, 720, { special: true })],
    armor: { hf: 102, hs: 70, hr: 50, tf: 120, ts: 85, tr: 70, glacis: 32, tAng: 10 },
    m: { L: 6.8, W: 3.4, hullH: 1.35, trackH: 1.05, wheels: 6, glacis: 0.33, skirt: true, turret: { type: 'box', L: 2.8, W: 2.6, H: 1.1, z: 0.1 }, gun: { len: 3.4, r: 0.1, brake: true }, extras: ['spare', 'boxes', 'mg', 'antenna', 'exhaust', 'tarp', 'lights'] } }),
  v_lancer: V({ id: 'v_lancer', nation: 'verdan', name: 'Lancer', type: 'medium', rank: 3, br: 3.7, col: 1, prereq: 'v_warden',
    speed: 52, reload: 4.0, caliber: 76,
    shells: [S('APHE', 142, 640), S('HE', 15, 520), S('APDS', 210, 780, { special: true })],
    armor: { hf: 80, hs: 45, hr: 35, tf: 95, ts: 60, tr: 50, glacis: 56, tAng: 15 },
    m: { L: 6.2, W: 3.2, hullH: 1.15, trackH: 1.0, wheels: 5, glacis: 0.45, turret: { type: 'wedge', L: 2.7, W: 2.3, H: 0.95, z: 0.0 }, gun: { len: 3.8, r: 0.08, brake: true }, extras: ['spare', 'boxes', 'mg', 'antenna', 'exhaust', 'lights'] } }),
  v_paladin: V({ id: 'v_paladin', nation: 'verdan', name: 'Paladin', type: 'heavy', rank: 4, br: 4.3, col: 2, prereq: 'v_bulwark',
    speed: 34, reload: 8.0, caliber: 105,
    shells: [S('APHE', 215, 600), S('HE', 22, 500), S('HEAT', 300, 560, { special: true })],
    armor: { hf: 150, hs: 90, hr: 60, tf: 200, ts: 110, tr: 80, glacis: 46, tAng: 15 },
    m: { L: 7.2, W: 3.6, hullH: 1.4, trackH: 1.1, wheels: 7, glacis: 0.4, skirt: true, turret: { type: 'cast', L: 3.1, W: 2.9, H: 1.2, z: 0.1 }, gun: { len: 4.2, r: 0.12, brake: true }, extras: ['spare', 'boxes', 'mg', 'antenna', 'exhaust', 'tarp', 'lights'] } }),
  v_viper: V({ id: 'v_viper', nation: 'verdan', name: 'Viper', type: 'td', rank: 4, br: 4.7, col: 3, prereq: 'v_hornet',
    speed: 56, reload: 5.2, caliber: 90,
    shells: [S('APDS', 280, 820), S('HE', 20, 520), S('HEAT', 320, 600, { special: true })],
    armor: { hf: 50, hs: 25, hr: 20, tf: 40, ts: 25, tr: 15, glacis: 55, tAng: 20 },
    m: { L: 6.4, W: 3.1, hullH: 1.0, trackH: 0.95, wheels: 5, glacis: 0.42, turret: { type: 'open', L: 2.6, W: 2.4, H: 0.8, z: 0.0 }, gun: { len: 4.4, r: 0.1, brake: true }, extras: ['spare', 'jerry', 'boxes', 'exhaust'] } }),
  v_titan: V({ id: 'v_titan', nation: 'verdan', name: 'Titan', type: 'mbt', rank: 5, br: 5.7, col: 2, prereq: 'v_paladin', stab: true,
    speed: 62, reload: 6.0, caliber: 120,
    shells: [S('APFSDS', 400, 1000), S('HEAT', 360, 640), S('HE', 26, 560)],
    armor: { hf: 220, hs: 80, hr: 40, tf: 300, ts: 120, tr: 70, glacis: 66, tAng: 25 },
    m: { L: 7.4, W: 3.7, hullH: 1.15, trackH: 1.05, wheels: 6, glacis: 0.52, skirt: true, turret: { type: 'wedge', L: 3.4, W: 3.1, H: 0.95, z: 0.0 }, gun: { len: 4.8, r: 0.11, brake: false, sleeve: true }, extras: ['boxes', 'mg', 'antenna', 'exhaust', 'smokes', 'lights'] } }),

  // ================================ SANDORIA ================================
  s_dingo: V({ id: 's_dingo', nation: 'sandor', name: 'Dingo', type: 'light', rank: 1, br: 1.0, starter: true, col: 0,
    speed: 66, reload: 2.4, caliber: 40,
    shells: [S('AP', 64, 540), S('HE', 6, 480)],
    armor: { hf: 20, hs: 14, hr: 10, tf: 25, ts: 14, tr: 14, glacis: 40, tAng: 20 },
    m: { L: 4.8, W: 2.6, hullH: 0.9, trackH: 0.8, wheels: 4, glacis: 0.36, turret: { type: 'wedge', L: 1.8, W: 1.6, H: 0.75, z: 0.1 }, gun: { len: 2.1, r: 0.06 }, extras: ['jerry', 'tarp', 'antenna', 'exhaust'] } }),
  s_jackal: V({ id: 's_jackal', nation: 'sandor', name: 'Jackal', type: 'medium', rank: 1, br: 1.7, col: 1, prereq: 's_dingo',
    speed: 50, reload: 3.2, caliber: 57,
    shells: [S('APHE', 88, 560), S('HE', 10, 460)],
    armor: { hf: 40, hs: 25, hr: 20, tf: 45, ts: 25, tr: 25, glacis: 42, tAng: 10 },
    m: { L: 5.6, W: 2.9, hullH: 1.05, trackH: 0.9, wheels: 5, glacis: 0.4, turret: { type: 'box', L: 2.2, W: 2.0, H: 0.85, z: 0.05 }, gun: { len: 2.8, r: 0.07 }, extras: ['jerry', 'boxes', 'tarp', 'antenna', 'exhaust', 'lights'] } }),
  s_cobra: V({ id: 's_cobra', nation: 'sandor', name: 'Cobra', type: 'spaa', rank: 2, br: 2.3, col: 4, prereq: 's_dingo',
    speed: 54, reload: 3.0, caliber: 40, auto: { rof: 2.2, mag: 8 },
    shells: [S('HEI', 62, 600)],
    armor: { hf: 20, hs: 14, hr: 10, tf: 15, ts: 10, tr: 8, glacis: 35, tAng: 0 },
    m: { L: 5.4, W: 2.8, hullH: 0.95, trackH: 0.85, wheels: 5, glacis: 0.33, turret: { type: 'open', L: 2.3, W: 2.2, H: 0.7, z: -0.2 }, gun: { len: 2.6, r: 0.06, brake: true }, extras: ['jerry', 'boxes', 'exhaust'] } }),
  s_scorpion: V({ id: 's_scorpion', nation: 'sandor', name: 'Scorpion', type: 'td', rank: 2, br: 2.3, col: 3, prereq: 's_jackal',
    speed: 54, reload: 3.6, caliber: 75, casemate: 16,
    shells: [S('APHE', 108, 600), S('HE', 14, 500)],
    armor: { hf: 45, hs: 20, hr: 15, tf: 45, ts: 20, tr: 15, glacis: 50, tAng: 25 },
    m: { L: 5.6, W: 2.8, hullH: 0.95, trackH: 0.85, wheels: 5, glacis: 0.32, turret: { type: 'none' }, casemate: { L: 2.6, W: 2.2, H: 0.8, z: 0.25 }, gun: { len: 3.3, r: 0.08, brake: true }, extras: ['jerry', 'tarp', 'exhaust'] } }),
  s_sphinx: V({ id: 's_sphinx', nation: 'sandor', name: 'Sphinx', type: 'medium', rank: 2, br: 3.0, col: 1, prereq: 's_jackal',
    speed: 52, reload: 3.8, caliber: 75,
    shells: [S('APHE', 115, 610), S('HE', 14, 500), S('APDS', 170, 760, { special: true })],
    armor: { hf: 60, hs: 35, hr: 25, tf: 70, ts: 40, tr: 35, glacis: 56, tAng: 12 },
    m: { L: 6.0, W: 3.0, hullH: 1.1, trackH: 0.95, wheels: 5, glacis: 0.46, turret: { type: 'wedge', L: 2.5, W: 2.2, H: 0.9, z: 0.0 }, gun: { len: 3.4, r: 0.08, brake: true }, extras: ['jerry', 'boxes', 'tarp', 'mg', 'antenna', 'exhaust'] } }),
  s_mirage: V({ id: 's_mirage', nation: 'sandor', name: 'Mirage', type: 'light', rank: 3, br: 3.7, col: 0, prereq: 's_sphinx',
    speed: 74, reload: 3.4, caliber: 76,
    shells: [S('APDS', 165, 760), S('HE', 15, 520), S('HEAT', 240, 600, { special: true })],
    armor: { hf: 25, hs: 16, hr: 12, tf: 30, ts: 18, tr: 15, glacis: 55, tAng: 25 },
    m: { L: 5.6, W: 2.9, hullH: 0.95, trackH: 0.85, wheels: 5, glacis: 0.45, turret: { type: 'wedge', L: 2.4, W: 2.0, H: 0.8, z: -0.1 }, gun: { len: 3.6, r: 0.075, brake: true }, extras: ['jerry', 'tarp', 'antenna', 'exhaust', 'smokes'] } }),
  s_pharaoh: V({ id: 's_pharaoh', nation: 'sandor', name: 'Pharaoh', type: 'td', rank: 4, br: 4.3, col: 3, prereq: 's_scorpion',
    speed: 32, reload: 9.0, caliber: 128, casemate: 10,
    shells: [S('APHE', 235, 620), S('HE', 30, 520)],
    armor: { hf: 180, hs: 80, hr: 50, tf: 220, ts: 80, tr: 50, glacis: 40, tAng: 20 },
    m: { L: 7.4, W: 3.6, hullH: 1.2, trackH: 1.1, wheels: 7, glacis: 0.3, skirt: true, turret: { type: 'none' }, casemate: { L: 3.6, W: 3.0, H: 1.25, z: -0.3 }, gun: { len: 5.0, r: 0.13, brake: true }, extras: ['jerry', 'tarp', 'boxes', 'exhaust', 'spare'] } }),
  s_sirocco: V({ id: 's_sirocco', nation: 'sandor', name: 'Sirocco', type: 'medium', rank: 4, br: 5.0, col: 1, prereq: 's_mirage', stab: true,
    speed: 62, reload: 5.0, caliber: 105,
    shells: [S('APDS', 290, 860), S('HE', 22, 560), S('HEAT', 330, 620, { special: true })],
    armor: { hf: 95, hs: 40, hr: 30, tf: 140, ts: 60, tr: 40, glacis: 60, tAng: 20 },
    m: { L: 6.8, W: 3.3, hullH: 1.1, trackH: 1.0, wheels: 6, glacis: 0.48, turret: { type: 'wedge', L: 3.0, W: 2.7, H: 0.95, z: 0.0 }, gun: { len: 4.6, r: 0.1, sleeve: true }, extras: ['jerry', 'boxes', 'tarp', 'mg', 'antenna', 'exhaust', 'smokes'] } }),
  s_sultan: V({ id: 's_sultan', nation: 'sandor', name: 'Sultan', type: 'mbt', rank: 5, br: 5.7, col: 2, prereq: 's_sirocco', stab: true,
    speed: 68, reload: 5.6, caliber: 120,
    shells: [S('APFSDS', 420, 1020), S('HEAT', 350, 650), S('HE', 26, 560)],
    armor: { hf: 200, hs: 70, hr: 40, tf: 270, ts: 110, tr: 60, glacis: 68, tAng: 28 },
    m: { L: 7.3, W: 3.6, hullH: 1.1, trackH: 1.0, wheels: 6, glacis: 0.55, skirt: true, turret: { type: 'wedge', L: 3.5, W: 3.0, H: 0.9, z: -0.05 }, gun: { len: 4.9, r: 0.11, sleeve: true }, extras: ['boxes', 'mg', 'antenna', 'exhaust', 'smokes', 'tarp'] } }),

  // ================================ FROSTMARK ================================
  f_pup: V({ id: 'f_pup', nation: 'frost', name: 'Pup', type: 'light', rank: 1, br: 1.0, starter: true, col: 0,
    speed: 54, reload: 3.0, caliber: 45,
    shells: [S('APHE', 60, 500), S('HE', 8, 460)],
    armor: { hf: 30, hs: 20, hr: 15, tf: 35, ts: 25, tr: 25, glacis: 32, tAng: 15 },
    m: { L: 4.9, W: 2.7, hullH: 0.95, trackH: 0.85, wheels: 4, glacis: 0.33, turret: { type: 'round', L: 1.9, W: 1.8, H: 0.8, z: 0.1 }, gun: { len: 2.2, r: 0.065 }, extras: ['logs', 'antenna', 'exhaust', 'lights'] } }),
  f_husky: V({ id: 'f_husky', nation: 'frost', name: 'Husky', type: 'medium', rank: 1, br: 1.7, col: 1, prereq: 'f_pup',
    speed: 48, reload: 4.0, caliber: 76,
    shells: [S('APHE', 78, 480), S('HE', 15, 440)],
    armor: { hf: 45, hs: 40, hr: 40, tf: 52, ts: 52, tr: 52, glacis: 60, tAng: 20 },
    m: { L: 5.9, W: 3.1, hullH: 1.15, trackH: 0.95, wheels: 5, glacis: 0.5, turret: { type: 'round', L: 2.4, W: 2.3, H: 0.95, z: 0.15 }, gun: { len: 2.8, r: 0.085 }, extras: ['logs', 'jerry', 'spare', 'antenna', 'exhaust'] } }),
  f_blizzard: V({ id: 'f_blizzard', nation: 'frost', name: 'Blizzard', type: 'spaa', rank: 2, br: 2.7, col: 4, prereq: 'f_pup',
    speed: 50, reload: 4.5, caliber: 25, auto: { rof: 7, mag: 50, twin: true },
    shells: [S('HEI', 40, 580)],
    armor: { hf: 30, hs: 20, hr: 15, tf: 15, ts: 10, tr: 10, glacis: 50, tAng: 0 },
    m: { L: 5.6, W: 2.9, hullH: 1.0, trackH: 0.9, wheels: 5, glacis: 0.4, turret: { type: 'open', L: 2.3, W: 2.3, H: 0.7, z: -0.2 }, gun: { len: 2.0, r: 0.045, twin: true }, extras: ['logs', 'exhaust', 'jerry'] } }),
  f_walrus: V({ id: 'f_walrus', nation: 'frost', name: 'Walrus', type: 'heavy', rank: 2, br: 2.7, col: 2, prereq: 'f_husky',
    speed: 36, reload: 5.0, caliber: 76,
    shells: [S('APHE', 84, 500), S('HE', 15, 450)],
    armor: { hf: 75, hs: 75, hr: 60, tf: 95, ts: 75, tr: 75, glacis: 30, tAng: 10 },
    m: { L: 6.6, W: 3.4, hullH: 1.4, trackH: 1.05, wheels: 6, glacis: 0.3, turret: { type: 'box', L: 2.8, W: 2.6, H: 1.15, z: 0.15 }, gun: { len: 2.9, r: 0.09 }, extras: ['logs', 'spare', 'mg', 'antenna', 'exhaust', 'lights'] } }),
  f_mammoth: V({ id: 'f_mammoth', nation: 'frost', name: 'Mammoth', type: 'heavy', rank: 3, br: 3.7, col: 2, prereq: 'f_walrus',
    speed: 36, reload: 11.5, caliber: 122,
    shells: [S('APHE', 175, 520), S('HE', 32, 460)],
    armor: { hf: 120, hs: 90, hr: 60, tf: 150, ts: 110, tr: 90, glacis: 52, tAng: 20 },
    m: { L: 7.0, W: 3.5, hullH: 1.35, trackH: 1.05, wheels: 6, glacis: 0.42, turret: { type: 'cast', L: 3.0, W: 2.9, H: 1.15, z: 0.1 }, gun: { len: 4.2, r: 0.13, brake: true }, extras: ['logs', 'spare', 'mg', 'antenna', 'exhaust', 'jerry'] } }),
  f_glacier: V({ id: 'f_glacier', nation: 'frost', name: 'Glacier', type: 'td', rank: 3, br: 4.0, col: 3, prereq: 'f_husky',
    speed: 38, reload: 10.0, caliber: 152, casemate: 10,
    shells: [S('APHE', 140, 480), S('HE', 40, 440)],
    armor: { hf: 75, hs: 60, hr: 60, tf: 75, ts: 60, tr: 60, glacis: 30, tAng: 20 },
    m: { L: 6.8, W: 3.4, hullH: 1.2, trackH: 1.05, wheels: 6, glacis: 0.28, turret: { type: 'none' }, casemate: { L: 3.6, W: 3.0, H: 1.35, z: 0.4 }, gun: { len: 3.6, r: 0.15, brake: true }, extras: ['logs', 'spare', 'exhaust', 'jerry'] } }),
  f_yeti: V({ id: 'f_yeti', nation: 'frost', name: 'Yeti', type: 'heavy', rank: 4, br: 5.0, col: 2, prereq: 'f_mammoth',
    speed: 38, reload: 10.5, caliber: 122,
    shells: [S('APHE', 232, 560), S('HE', 32, 480), S('HEAT', 330, 560, { special: true })],
    armor: { hf: 200, hs: 90, hr: 60, tf: 240, ts: 140, tr: 90, glacis: 56, tAng: 30 },
    m: { L: 7.2, W: 3.6, hullH: 1.25, trackH: 1.05, wheels: 6, glacis: 0.5, turret: { type: 'round', L: 3.1, W: 3.1, H: 1.1, z: 0.0 }, gun: { len: 4.6, r: 0.13, brake: true }, extras: ['logs', 'spare', 'mg', 'antenna', 'exhaust'] } }),
  f_avalanche: V({ id: 'f_avalanche', nation: 'frost', name: 'Avalanche', type: 'mbt', rank: 5, br: 5.7, col: 2, prereq: 'f_yeti', stab: true, crew: 3,
    speed: 60, reload: 6.5, caliber: 125,
    shells: [S('APFSDS', 410, 990), S('HEAT', 380, 640), S('HE', 28, 560)],
    armor: { hf: 230, hs: 80, hr: 40, tf: 310, ts: 140, tr: 60, glacis: 68, tAng: 30 },
    m: { L: 7.0, W: 3.6, hullH: 1.05, trackH: 1.0, wheels: 6, glacis: 0.55, skirt: true, turret: { type: 'round', L: 3.3, W: 3.2, H: 0.9, z: -0.05 }, gun: { len: 4.9, r: 0.11, sleeve: true }, extras: ['logs', 'boxes', 'mg', 'antenna', 'exhaust', 'smokes'] } }),

  // ============================ SPECIAL / NPC ==============================
  x_colossus: V({ id: 'x_colossus', nation: 'frost', name: 'Colossus', type: 'boss', rank: 5, br: 6.0, col: -1, reward: true,
    speed: 26, reload: 7.0, caliber: 150, crewHp: 260,
    shells: [S('APHE', 320, 640), S('HE', 40, 520)],
    armor: { hf: 260, hs: 160, hr: 100, tf: 330, ts: 200, tr: 140, glacis: 45, tAng: 20, top: 60 },
    m: { L: 10.5, W: 5.0, hullH: 1.9, trackH: 1.5, wheels: 9, glacis: 0.35, skirt: true, turret: { type: 'box', L: 4.4, W: 4.0, H: 1.6, z: 0.4 }, gun: { len: 6.4, r: 0.18, brake: true, twin: false }, sub: true, extras: ['spare', 'boxes', 'mg', 'antenna', 'exhaust', 'logs', 'lights'] } }),
  n_truck: V({ id: 'n_truck', nation: 'sandor', name: 'Supply Truck', type: 'truck', rank: 1, br: 1, col: -1,
    speed: 40, reload: 99, caliber: 0, shells: [], crewHp: 90,
    armor: { hf: 6, hs: 4, hr: 4, tf: 4, ts: 4, tr: 4, glacis: 20, tAng: 0 },
    m: { L: 6.0, W: 2.5, hullH: 1.0, trackH: 0.8 } }),
  n_atgun: V({ id: 'n_atgun', nation: 'frost', name: 'AT Gun', type: 'atgun', rank: 2, br: 2, col: -1,
    speed: 0, reload: 5.5, caliber: 76, crewHp: 70,
    shells: [S('APHE', 110, 560), S('HE', 15, 480)],
    armor: { hf: 12, hs: 5, hr: 5, tf: 12, ts: 5, tr: 5, glacis: 25, tAng: 25 },
    m: { L: 3.0, W: 2.2, hullH: 0.6, trackH: 0.6 } }),
  n_bunker: V({ id: 'n_bunker', nation: 'frost', name: 'Bunker', type: 'bunker', rank: 3, br: 3, col: -1,
    speed: 0, reload: 6.5, caliber: 88, crewHp: 140,
    shells: [S('APHE', 150, 600), S('HE', 18, 480)],
    armor: { hf: 160, hs: 160, hr: 120, tf: 160, ts: 160, tr: 120, glacis: 10, tAng: 0, top: 120 },
    m: { L: 6.0, W: 5.0, hullH: 2.2, trackH: 0 } }),
};

// ---------------------------------------------------------------- aircraft
export const PLANES = {
  p_gnat:     { id: 'p_gnat', nation: 'verdan', name: 'Gnat', rank: 1, starter: true, speed: 48, turn: 1.25, hp: 90, guns: { rof: 14, dmg: 20, pen: 18 }, bombs: 2, bombSize: 1.0, rockets: 4, color: 0x6c8a43, m: { wing: 10, len: 7.5, engines: 1, style: 'fighter' } },
  p_thawk:    { id: 'p_thawk', nation: 'verdan', name: 'Thunderhawk', rank: 3, speed: 54, turn: 1.15, hp: 150, guns: { rof: 10, dmg: 34, pen: 35 }, bombs: 4, bombSize: 1.35, rockets: 8, color: 0x4f6b34, cost: { rp: 7000, cr: 18000 }, prereq: 'p_gnat', m: { wing: 13, len: 9.5, engines: 2, style: 'attacker' } },
  p_falcon:   { id: 'p_falcon', nation: 'sandor', name: 'Falcon', rank: 1, starter: true, speed: 52, turn: 1.35, hp: 80, guns: { rof: 16, dmg: 18, pen: 16 }, bombs: 2, bombSize: 0.9, rockets: 6, color: 0xc89b5c, m: { wing: 9.5, len: 7.2, engines: 1, style: 'fighter' } },
  p_simoom:   { id: 'p_simoom', nation: 'sandor', name: 'Simoom', rank: 3, speed: 60, turn: 1.25, hp: 130, guns: { rof: 12, dmg: 30, pen: 30 }, bombs: 2, bombSize: 1.5, rockets: 12, color: 0xb98848, cost: { rp: 7000, cr: 18000 }, prereq: 'p_falcon', m: { wing: 11, len: 9.0, engines: 1, style: 'jet' } },
  p_snowbird: { id: 'p_snowbird', nation: 'frost', name: 'Snowbird', rank: 1, starter: true, speed: 46, turn: 1.2, hp: 110, guns: { rof: 12, dmg: 22, pen: 20 }, bombs: 2, bombSize: 1.1, rockets: 4, color: 0x8b9ba8, m: { wing: 10.5, len: 7.8, engines: 1, style: 'fighter' } },
  p_owl:      { id: 'p_owl', nation: 'frost', name: 'Polar Owl', rank: 3, speed: 50, turn: 1.05, hp: 200, guns: { rof: 8, dmg: 40, pen: 45 }, bombs: 6, bombSize: 1.3, rockets: 6, color: 0x6e7f8c, cost: { rp: 7000, cr: 18000 }, prereq: 'p_snowbird', m: { wing: 14, len: 10, engines: 2, style: 'attacker' } },
  p_enemy_bomber: { id: 'p_enemy_bomber', nation: 'frost', name: 'Raider Bomber', rank: 2, speed: 38, turn: 0.6, hp: 105, guns: { rof: 0, dmg: 0, pen: 0 }, bombs: 4, bombSize: 1.2, rockets: 0, color: 0x5d6670, m: { wing: 16, len: 11, engines: 2, style: 'bomber' } },
};

export function vehicleList(nation) {
  return Object.values(VEHICLES).filter((v) => v.nation === nation && v.col >= 0);
}
export function planeList(nation) {
  return Object.values(PLANES).filter((p) => p.nation === nation && p.id !== 'p_enemy_bomber');
}
export function getVehicle(id) { return VEHICLES[id] || PLANES[id]; }

// ---------------------------------------------------------------- abilities
export const ABILITIES = {
  arty:   { name: 'Artillery Barrage', key: 'Q', cost: 180, icon: '💣', desc: 'Shell an area after a short delay.' },
  air:    { name: 'Air Strike', key: 'E', cost: 320, icon: '✈️', desc: 'Take the controls of a strike plane.' },
};

// ---------------------------------------------------------------- maps
export const MAPS = {
  clover: { id: 'clover', name: 'Clover Valley', biome: 'meadow', seed: 1337, time: 'day', desc: 'Rolling farmland, a windmill village and a lazy river.', river: true, village: 'center' },
  dunes:  { id: 'dunes', name: 'Dune Hollow', biome: 'desert', seed: 4242, time: 'sunset', desc: 'Golden dunes, sandstone mesas and an oasis town.', river: false, oasis: true, village: 'oasis' },
  frost:  { id: 'frost', name: 'Frostbite Ridge', biome: 'snow', seed: 9001, time: 'morning', desc: 'Snowy pines, a frozen lake and quiet cabins.', lake: true, village: 'north' },
  autumn: { id: 'autumn', name: 'Amber Woods', biome: 'autumn', seed: 777, time: 'golden', desc: 'Orange forests around a sleepy market town.', river: true, village: 'center' },
};
export const MAP_ORDER = ['clover', 'dunes', 'frost', 'autumn'];

// ---------------------------------------------------------------- medals
export const MEDALS = {
  first_blood:  { name: 'First Blood', icon: '🩸', desc: 'First kill of the battle', cr: 300 },
  double_kill:  { name: 'Double Strike', icon: '✌️', desc: '2 kills within 12 s', cr: 250 },
  triple_kill:  { name: 'Triple Threat', icon: '🔥', desc: '3 kills within 20 s', cr: 600 },
  rampage:      { name: 'Rampage', icon: '👑', desc: '5 kills in one life', cr: 900 },
  ammo_rack:    { name: 'KA-BOOM!', icon: '💥', desc: 'Detonate an ammo rack', cr: 350 },
  sniper:       { name: 'Long Shot', icon: '🎯', desc: 'Kill from over 250 m', cr: 300 },
  point_blank:  { name: 'Knife Fight', icon: '🗡️', desc: 'Kill from under 20 m', cr: 200 },
  bouncer:      { name: 'Bulletproof', icon: '🛡️', desc: 'Bounce 5 enemy shells', cr: 300 },
  defender:     { name: 'Defender', icon: '🏰', desc: 'Kill an enemy on your point', cr: 250 },
  capturer:     { name: 'Flag Runner', icon: '🚩', desc: 'Capture a zone', cr: 150 },
  air_ace:      { name: 'Sky Cleaner', icon: '🦅', desc: 'Shoot down an aircraft', cr: 400 },
  bomber:       { name: 'Air Mail', icon: '📦', desc: 'Kill a tank from the air', cr: 350 },
  arty_kill:    { name: 'Rain of Steel', icon: '☄️', desc: 'Kill with artillery', cr: 300 },
  survivor:     { name: 'Iron Will', icon: '🎖️', desc: 'Win without being destroyed', cr: 600 },
  top_gun:      { name: 'MVP', icon: '🏆', desc: 'Most score in the battle', cr: 800 },
  giant_slayer: { name: 'Giant Slayer', icon: '🦣', desc: 'Kill a higher-rated vehicle', cr: 300 },
  ram:          { name: 'Battering Ram', icon: '🐏', desc: 'Destroy a tree line... with your face', cr: 100 },
};

// ---------------------------------------------------------------- daily tasks
export const DAILY_POOL = [
  { id: 'kills', text: 'Destroy {n} enemy vehicles', n: [6, 8, 10], reward: { cr: 2500, rp: 1200 } },
  { id: 'wins', text: 'Win {n} battles', n: [2, 3], reward: { cr: 3000, rp: 1500 } },
  { id: 'caps', text: 'Capture {n} zones', n: [3, 4, 5], reward: { cr: 2000, rp: 1000 } },
  { id: 'racks', text: 'Detonate {n} ammo racks', n: [2, 3], reward: { cr: 2500, rp: 1300 } },
  { id: 'longshots', text: 'Score {n} kills beyond 150 m', n: [2, 3], reward: { cr: 2200, rp: 1100 } },
  { id: 'bounces', text: 'Bounce {n} enemy shells', n: [6, 10], reward: { cr: 1800, rp: 900 } },
  { id: 'battles', text: 'Play {n} battles', n: [3, 4], reward: { cr: 1800, rp: 900 } },
  { id: 'crits', text: 'Land {n} penetrating hits', n: [15, 25], reward: { cr: 2000, rp: 1000 } },
  { id: 'support', text: 'Get {n} kills with air or artillery', n: [1, 2], reward: { cr: 2600, rp: 1300 } },
  { id: 'he', text: 'Destroy {n} vehicles with HE', n: [2, 3], reward: { cr: 2400, rp: 1200 } },
];

// ---------------------------------------------------------------- camos
export const CAMOS = {
  factory:  { name: 'Factory', cost: 0 },
  woodland: { name: 'Woodland', cost: 1500 },
  desert:   { name: 'Desert Storm', cost: 1500 },
  winter:   { name: 'Winter Wash', cost: 1500 },
  tiger:    { name: 'Tiger Stripes', cost: 3500 },
  digital:  { name: 'Pixel Camo', cost: 4000 },
  polka:    { name: 'Polka Party', cost: 2500 },
  flames:   { name: 'Hot Rod', cost: 6000 },
  candy:    { name: 'Candy Shop', cost: 5000 },
  gold:     { name: 'Golden Legend', cost: 25000, lvl: 20 },
};
export const CAMO_ORDER = ['factory', 'woodland', 'desert', 'winter', 'polka', 'tiger', 'digital', 'candy', 'flames', 'gold'];

// ---------------------------------------------------------------- operations (campaign)
export const OPERATIONS = [
  { id: 'op1', name: 'Boot Camp', map: 'clover', kind: 'tutorial', brief: 'Learn to drive, shoot and win. Every legend starts somewhere.', star2: 'Finish without being destroyed', star3: 'Finish in under 6 minutes', reward: { cr: 3000, rp: 1500 } },
  { id: 'op2', name: 'Farm Defense', map: 'clover', kind: 'assault', waves: 3, brief: 'Raiders want our grain silo. Hold zone A through 3 waves.', star2: 'Lose no allies... well, few (≤2)', star3: 'Never lose the zone', reward: { cr: 4000, rp: 2200 } },
  { id: 'op3', name: 'Convoy Crash', map: 'dunes', kind: 'convoy', trucks: 6, brief: 'A supply convoy is crossing the dunes. Stop at least 5 of 6 trucks!', star2: 'Destroy all 6 trucks', star3: 'Also destroy every escort', reward: { cr: 4500, rp: 2500 } },
  { id: 'op4', name: 'Duel at Dawn', map: 'frost', kind: 'duel', brief: 'An enemy ace in a heavy tank waits in the village. Find his weak spots.', star2: 'Win in under 3 minutes', star3: 'Win without repairing', reward: { cr: 5000, rp: 2800 } },
  { id: 'op5', name: 'Breakthrough', map: 'autumn', kind: 'breakthrough', brief: 'Push through the woods and take zones A, B and C in order.', star2: 'Capture all within 8 minutes', star3: 'Get 5+ kills', reward: { cr: 6000, rp: 3200 } },
  { id: 'op6', name: 'Flak Alley', map: 'clover', kind: 'flak', planes: 10, need: 7, loaner: 'spaa', brief: 'Bombers inbound! Take an AA tank and shoot down 7 of 10 raiders. Shells burst near planes, so just get close.', star2: 'Shoot down 9 raiders', star3: 'Base takes no bomb hits', reward: { cr: 6000, rp: 3400 } },
  { id: 'op7', name: 'Hammer From the Sky', map: 'dunes', kind: 'airstrike', targets: 6, brief: 'Fly a strike plane. Destroy 6 ground targets. Guns, rockets and bombs lock onto targets near your nose.', star2: 'Destroy 9 targets', star3: 'Do not lose a plane', reward: { cr: 6500, rp: 3600 } },
  { id: 'op8', name: 'Bunker Busters', map: 'frost', kind: 'bunkers', brief: 'A fortified line blocks the pass. Destroy every bunker and AT gun.', star2: 'Under 7 minutes', star3: 'Without being destroyed', reward: { cr: 7500, rp: 4000 } },
  { id: 'op9', name: 'Last Stand', map: 'autumn', kind: 'assault', waves: 6, brief: 'Six waves. One zone. No retreat.', star2: 'Hold the zone the whole time', star3: 'Survive with your first vehicle', reward: { cr: 9000, rp: 5000 } },
  { id: 'op10', name: 'The Colossus', map: 'frost', kind: 'boss', brief: 'The enemy\'s super-heavy "Colossus" is rolling out. Stop it. Reward: the Colossus itself!', star2: 'Hit its ammo rack (weak spot)', star3: 'Win without being destroyed', reward: { cr: 15000, rp: 8000, unlock: 'x_colossus' } },
];

// ---------------------------------------------------------------- bot names
export const BOT_NAMES = [
  'Crusty', 'Major Mayhem', 'BigIronBob', 'TankYouVeryMuch', 'Sgt.Sprinkles', 'Rustbucket', 'Clank', 'ShellShocker', 'Gravel Gus',
  'Captain Kaboom', 'Mudflap', 'Diesel Dan', 'Treads McGee', 'Boom Boom', 'Lt. Wobble', 'ArmorDillo', 'Sir Rattles', 'Bolt',
  'Pvt.Potato', 'Hatch', 'Cogsworth', 'Nuts & Bolts', 'IronMaiden', 'Scrapyard', 'Tumbleweed', 'Old Smokey', 'Rumbles',
  'Lady Ricochet', 'Fender', 'Sprocketeer', 'Barrel Roll', 'Dusty', 'Pistons', 'Grease Monkey', 'Bulldozer Betty', 'Tracksuit',
  'Gearhead', 'Crankshaft', 'Muzzle Mike', 'Cpt. Chonk', 'Wrecking Ralph', 'Turret Tom', 'Mortimer', 'Iron Ivy', 'Tin Can Ted',
  'Sergeant Sauce', 'Kettle', 'Hammerhead', 'Blitzy', 'Snorkel', 'Brick', 'Dent', 'Chief Chug', 'Shrapnelle', 'Overmatch Otto',
];

export const XP_FOR_LEVEL = (l) => Math.round(600 + l * 420 + l * l * 18);
export const LEVEL_REWARD = (l) => ({ cr: 1500 + l * 400, rp: 600 + l * 200, crate: l % 3 === 0 ? 1 : 0 });
