// ---------------------------------------------------------------------------
// Game modes: random battles (domination / conquest), interactive tutorial,
// endless assault and the 10 campaign operations.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { VEHICLES, PLANES, OPERATIONS } from './data.js';
import { clamp, rand, pick, randInt } from './utils.js';
import { profile } from './save.js';
import { audio } from './audio.js';
import { toon } from './toon.js';

export function createMode(b, cfg) {
  if (cfg.mode === 'tutorial') return new TutorialMode(b, cfg);
  if (cfg.mode === 'assault') return new AssaultMode(b, cfg, Infinity);
  if (cfg.mode === 'op') {
    const op = OPERATIONS.find((o) => o.id === cfg.opId);
    switch (op.kind) {
      case 'tutorial': return new TutorialMode(b, cfg);
      case 'assault': return new AssaultMode(b, cfg, op.waves, op);
      case 'convoy': return new ConvoyMode(b, cfg, op);
      case 'duel': return new DuelMode(b, cfg, op);
      case 'breakthrough': return new BreakthroughMode(b, cfg, op);
      case 'flak': return new FlakMode(b, cfg, op);
      case 'airstrike': return new AirstrikeMode(b, cfg, op);
      case 'bunkers': return new BunkersMode(b, cfg, op);
      case 'boss': return new BossMode(b, cfg, op);
    }
  }
  return new Domination(b, cfg);
}

// ============================================================= base
class Mode {
  constructor(b, cfg, op) {
    this.b = b; this.cfg = cfg; this.op = op;
    this.br = profile.lineupBR(cfg.nation);
    this.tickets = false;
    this.timeLimit = 0;
    this.title = op ? op.name : 'Battle';
  }
  skill(team) {
    const lvl = profile.d.level;
    const base = clamp(0.22 + this.br * 0.07 + lvl * 0.004, 0.15, 0.78);
    return clamp(base + rand(-0.12, 0.1) - (team === 0 ? 0.05 : 0), 0.1, 0.9);
  }
  respawnVehicle(slot) { return this.b.pickVehicle(this.br, null); }
  setup() {}
  update() {}
  aliveCount(team, filter) { return this.b.tanks.filter((t) => t.team === team && t.alive && !t.removed && (!filter || filter(t))).length; }
  pendingLives(team) { return this.b.slots.filter((s) => s.team === team && !s.player && !s.alive && s.lives > 0).length; }
  playerOut() { const b = this.b; return (!b.player || !b.player.alive) && b.availableVehicles().length === 0 && (b.backupUsed || true) && b.state === 'dead'; }
  timeUp() { return this.timeLimit && this.b.time >= this.timeLimit; }
  zoneObjective(t, ai, zones) {
    const team = t.team;
    if (ai.zoneBias === undefined) ai.zoneBias = rand(-40, 40);
    let best = null, bestS = -Infinity;
    for (const z of zones) {
      if (z.locked) continue;
      const d = Math.hypot(z.x - t.pos.x, z.z - t.pos.z);
      let s = -d + ai.zoneBias * (z.id === 'A' ? 1 : z.id === 'C' ? -1 : 0);
      if (z.owner !== team) s += 160;
      const losing = team === 0 ? z.progress < 100 && z.owner === 0 : z.progress > -100 && z.owner === 1;
      if (losing) s += 220;
      if (ai.role === 'flanker' && z.id !== 'B') s += 50;
      if (ai.role === 'tank' && z.id === 'B') s += 50;
      if (s > bestS) { bestS = s; best = z; }
    }
    if (!best) return null;
    // all ours -> push toward the enemy
    if (best.owner === team && zones.every((z) => z.owner === team)) {
      const enemies = this.b.tanks.filter((e) => e.alive && e.team !== team && !e.removed && (team === 1 || e.spotted));
      if (enemies.length) { const e = enemies.sort((a, c) => a.pos.distanceTo(t.pos) - c.pos.distanceTo(t.pos))[0]; return { x: e.pos.x + rand(-15, 15), z: e.pos.z + rand(-15, 15) }; }
    }
    if (!ai.zoneOff || ai.zoneOffFor !== best.id) { ai.zoneOff = { x: rand(-0.6, 0.6) * best.r, z: rand(-0.6, 0.6) * best.r }; ai.zoneOffFor = best.id; }
    return { x: best.x + ai.zoneOff.x, z: best.z + ai.zoneOff.z };
  }
  spawnTeams(nAllies, nEnemies, lives = 2, opts = {}) {
    const b = this.b;
    for (let i = 0; i < nAllies; i++) b.spawnBot(0, opts.allyVeh ? opts.allyVeh(i) : b.pickVehicle(this.br, opts.types), i < 4 ? i : i + 1, { lives, skill: this.skill(0) });
    for (let i = 0; i < nEnemies; i++) b.spawnBot(1, opts.enemyVeh ? opts.enemyVeh(i) : b.pickVehicle(this.br, opts.types), i, { lives, skill: this.skill(1) });
  }
  objectiveLines() { return []; }
  refreshObjective() { this.b.hud.setObjective(this.title, this.objectiveLines()); }
}

// ============================================================= DOMINATION / CONQUEST
class Domination extends Mode {
  constructor(b, cfg) {
    super(b, cfg);
    this.conquest = cfg.variant === 'conquest';
    this.title = this.conquest ? 'Conquest' : 'Domination';
    this.tickets = true;
    this.ticketsMax = this.conquest ? 450 : 600;
    this.killTickets = 25;
    this.timeLimit = 15 * 60;
    this.bleedT = 0;
  }
  setup() {
    const b = this.b, P = b.world.points;
    b.tickets = [this.ticketsMax, this.ticketsMax];
    if (this.conquest) b.addZone(P[1]); else P.forEach((p) => b.addZone(p));
    b.hideUnusedPoints();
    const size = b.app.quality === 'low' ? 6 : 8;
    this.spawnTeams(size - 1, size, 2);
  }
  onStart() { this.b.hud.announce(this.conquest ? 'CONQUEST' : 'DOMINATION', this.conquest ? 'Hold zone B to drain enemy tickets' : 'Capture and hold the zones!', '#fff', 3); }
  aiObjective(t, ai) { return this.zoneObjective(t, ai, this.b.zones); }
  update(dt) {
    const b = this.b;
    if (b.ended || b.state === 'intro') return;
    this.bleedT += dt;
    if (this.bleedT >= 1) {
      this.bleedT = 0;
      const own0 = b.zones.filter((z) => z.owner === 0).length, own1 = b.zones.filter((z) => z.owner === 1).length;
      const rate = this.conquest ? 2.2 : 1.6;
      if (own0 > own1) b.tickets[1] -= (own0 - own1) * rate;
      if (own1 > own0) b.tickets[0] -= (own1 - own0) * rate;
      b.tickets[0] = Math.max(0, b.tickets[0]); b.tickets[1] = Math.max(0, b.tickets[1]);
    }
    if (b.tickets[1] <= 0) return b.endBattle(0, 'Enemy tickets depleted');
    if (b.tickets[0] <= 0) return b.endBattle(1, 'Our tickets ran out');
    if (this.aliveCount(1) === 0 && this.pendingLives(1) === 0) return b.endBattle(0, 'Enemy team wiped out');
    if (this.aliveCount(0) === 0 && this.pendingLives(0) === 0 && this.playerOut()) return b.endBattle(1, 'Our team was wiped out');
    if (this.timeUp()) return b.endBattle(b.tickets[0] >= b.tickets[1] ? 0 : 1, 'Time is up');
    const lowest = Math.min(b.tickets[0], b.tickets[1]) / this.ticketsMax;
    audio.setIntensity(0.4 + (1 - lowest) * 0.6);
  }
}

// ============================================================= TUTORIAL
class TutorialMode extends Mode {
  constructor(b, cfg) {
    super(b, cfg, OPERATIONS[0]);
    this.title = 'Boot Camp';
    this.step = -1;
    this.autoRespawn = true;
    this.noEnemySupport = true;
    this.noSurvivor = true;
    this.lookAcc = 0;
    this.botRespawn = false;
    this.br = 1;
    this.capSpeed = 2.5;
    this.playerCrewMul = 2;
    this.penHits = 0;
  }
  skill() { return 0.15; }
  playerSpawn() { return { x: -6, z: -205, yaw: 0 }; }
  setup() {
    const b = this.b;
    this.zone = b.addZone(b.world.points[1], { locked: true });
    b.hideUnusedPoints();
    b.hud.onSkipTutorial = () => this.skipAll();
    b.hud.onSkipStep = () => this.skipStep();
    // beacon
    const g = new THREE.CylinderGeometry(2.5, 2.5, 60, 20, 1, true);
    this.beacon = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xffe14d, transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false }));
    this.beacon.visible = false;
    b.scene.add(this.beacon);
    b.sp = 0;
  }
  setBeacon(x, z) {
    if (x === null) { this.beacon.visible = false; this.b.waypoint = null; return; }
    const y = this.b.world.groundAt(x, z);
    this.beacon.position.set(x, y + 30, z); this.beacon.visible = true;
    this.b.waypoint = { x, y: y + 3, z, label: 'GO HERE' };
  }
  onStart() { this.next(); }
  ahead(dist, side = 0) {
    const p = this.b.player.pos, cy = this.b.camCtl.yaw;
    let x = p.x + Math.sin(cy) * dist + Math.cos(cy) * side, z = p.z + Math.cos(cy) * dist - Math.sin(cy) * side;
    const w = this.b.world;
    for (let k = 0; k < 12 && w.resolveCircle(x, z, 4).hit; k++) { x += 5; }
    return { x, z };
  }
  steps() {
    const tk = this.b.player;
    const he = tk ? tk.shells.findIndex((s) => s.type === 'HE') + 1 : 2;
    const touch = this.b.app.isTouch;
    return [
      { title: 'WELCOME, COMMANDER!', text: 'This is your tank. Let\'s learn the basics in 2 minutes.<br>Move the <b>mouse</b> to look around.', keys: touch ? ['DRAG RIGHT SIDE'] : ['MOUSE'] },
      { title: 'DRIVE', text: 'Drive to the <b>yellow beacon</b>.', keys: touch ? ['LEFT STICK'] : ['W', 'A', 'S', 'D'] },
      { title: 'OPEN FIRE', text: 'Aim at the old target tank and <b>fire!</b><br>The ring around the crosshair shows your reload.', keys: touch ? ['FIRE'] : ['LEFT CLICK'] },
      { title: 'GUNNER SIGHT', text: 'Use the <b>gunner sight</b> for long shots. Scroll to zoom.', keys: touch ? ['🔭'] : ['RIGHT CLICK', 'SHIFT'] },
      { title: 'ARMOUR & WEAK SPOTS', text: 'Armour is thick at the front (<span style="color:#ff4a3d">red</span> crosshair) and thin on the sides (<span style="color:#5dff7a">green</span>).<br>Shoot this tank in its long <b>side</b>!', keys: [] },
      { title: 'HIGH-EXPLOSIVE', text: `Press <b>${he}</b> to load <b>HE</b>. It wrecks trucks and light armour. Destroy both trucks!`, keys: [String(he)] },
      { title: 'REPAIRS', text: 'Boom! A mine broke your track.<br>Press <b>F</b> to repair (you can\'t move while repairing).', keys: touch ? ['🔧'] : ['F'] },
      { title: 'CAPTURE THE ZONE', text: 'Zones win battles. Drive into <b>zone B</b> and hold it.', keys: [] },
      { title: 'CALL ARTILLERY', text: 'You earned <b>Strike Points</b>! Press <b>Q</b>, aim at the enemy guns and <b>left click</b>.', keys: touch ? ['💣', 'FIRE'] : ['Q', 'LEFT CLICK'] },
      { title: 'FINAL EXAM', text: 'Three light tanks are rolling in. Destroy them!<br><small>Optional: press <b>E</b> to fly a strike plane. It steers itself where you look and won\'t crash.</small>', keys: [] },
    ];
  }
  next() {
    this.step++;
    const st = this.steps()[this.step];
    if (!st) return;
    this.b.hud.setTutorial({ ...st, title: `${this.step + 1}/10 · ${st.title}` });
    audio.coin();
    this.enter(this.step);
  }
  enter(i) {
    const b = this.b, tk = b.player;
    const W = b.world;
    if (i === 1) this.setBeacon(-8, -160);
    if (i === 2) {
      this.setBeacon(null);
      const a = this.ahead(55);
      this.dummy = b.spawnTank('v_sprocket', 1, a.x, a.z, b.camCtl.yaw + Math.PI / 2, { passive: true, name: 'Target Dummy', crewHp: 30, target: true, skill: 0 });
      this.dummy.ai.passive = true; this.dummy.noGun = true;
      this.dummy.shells = [];
    }
    if (i === 4) {
      const a = this.ahead(50, 6);
      const t = b.spawnTank('v_warden', 1, a.x, a.z, 0, { passive: true, name: 'Armoured Target', crewHp: 32, target: true, skill: 0 });
      // mostly broadside: the long side is easy to hit, the front still shows red
      t.yaw = Math.atan2(tk.pos.x - t.pos.x, tk.pos.z - t.pos.z) + 1.2;
      this.penHits = 0; this.bounced = 0; this.armorT = 0;
      t.shells = []; t.ai.passive = true;
      this.armored = t;
    }
    if (i === 5) {
      const c = this.ahead(55), cy = b.camCtl.yaw;
      const sx = Math.cos(cy), sz = -Math.sin(cy);
      const path = [{ x: c.x - sx * 45, z: c.z - sz * 45 }, { x: c.x + sx * 45, z: c.z + sz * 45 }];
      this.trucks = [0, 1].map((k) => b.spawnTank('n_truck', 1, path[0].x - sx * k * 14, path[0].z - sz * k * 14, Math.atan2(sx, sz), { name: 'Truck', target: true, scripted: { path: path.map((p) => ({ ...p })), idx: 1, speed: 0.3, loop: false, onEnd: (t) => { t.ai.scripted.path.reverse(); t.ai.scripted.idx = 0; } }, crewHp: 50 }));
    }
    if (i === 6) {
      tk.modules.trackL.hp = 0;
      b.effects.explosion(tk.pos.clone().add(new THREE.Vector3(1, 0, 1)), 0.8);
      audio.explosion(tk.pos, 0.8);
      b.shake(0.7);
      this.repairBase = tk.repairsDone || 0;
    }
    if (i === 7) { this.zone.locked = false; this.setBeacon(this.zone.x, this.zone.z); }
    if (i === 8) {
      this.setBeacon(null);
      b.sp = Math.max(b.sp, 200);
      const z = this.zone;
      this.guns = [[-12, 70], [10, 75]].map(([dx, dz]) => b.spawnTank('n_atgun', 1, z.x + dx, z.z + dz, Math.PI, { passive: true, name: 'AT Gun', target: true, crewHp: 40 }));
      this.guns.forEach((g) => { g.shells = []; });
      this.artyUsed = false;
    }
    if (i === 9) {
      const z = this.zone;
      this.enemies = [0, 1, 2].map((k) => b.spawnBot(1, pick(['s_dingo', 'f_pup', 'v_sprocket']), 0, { pos: { x: z.x - 25 + k * 25, z: z.z + 120, yaw: Math.PI }, skill: 0.08, lives: 0, crewHp: 55 }));
      this.allies = [0, 1].map((k) => b.spawnBot(0, pick(['v_badger', 's_dingo']), 2 + k * 3, { skill: 0.35, lives: 0 }));
      b.sp = Math.max(b.sp, 330);
      for (const e of this.enemies) { e.spotted = true; e.spottedT = 5; }
      b.hud.announce('ENEMY PLATOON INBOUND', 'Destroy all 3 tanks!', '#ffd34d');
    }
  }
  aiObjective(t, ai) {
    if (this.step >= 9) return { x: this.zone.x + rand(-8, 8), z: this.zone.z + rand(-8, 8) };
    return { x: t.pos.x, z: t.pos.z };
  }
  onArty() { this.artyUsed = true; this.artyT = 6; }
  turnSide() {
    const t = this.armored, p = this.b.player;
    if (t && t.alive) t.yaw = Math.atan2(p.pos.x - t.pos.x, p.pos.z - t.pos.z) + Math.PI / 2;
  }
  onPlayerHit(r) {
    if (this.step !== 4 || r.target !== this.armored) return;
    if (r.type === 'pen') this.penHits++;
    else if (r.type === 'ricochet' || r.type === 'nonpen') { this.bounced++; this.turnSide(); this.b.hud.toast('It turned its side to you. Try again!', 'info', 2.5); }
  }
  update(dt) {
    const b = this.b, tk = b.player;
    if (b.ended || this.step < 0 || !tk) return;
    if (b.app.input.hit('KeyK')) { this.skipStep(); return; } // K: skip the current step (works on every step)
    const i = this.step;
    if (i === 0) {
      this.lookAcc += Math.abs(b.app.input.mouse.dx) + Math.abs(b.app.input.mouse.dy) + Math.abs(b.app.input.touch.look.dx) * 0.5;
      b.hud.setTutorialProgress(`${Math.min(100, Math.round(this.lookAcc / 8))}%`);
      if (this.lookAcc > 800) this.next();
    } else if (i === 1) {
      const d = Math.hypot(tk.pos.x + 8, tk.pos.z + 160);
      b.hud.setTutorialProgress(`${Math.round(d)} m`);
      if (d < 9) this.next();
    } else if (i === 2) { if (!this.dummy.alive) this.delayNext(1.5); }
    else if (i === 3) { if (b.camCtl.mode === 'sniper') { this.sniperT = (this.sniperT || 0) + dt; if (this.sniperT > 1.5) this.next(); } }
    else if (i === 4) {
      const t = this.armored;
      this.armorT += dt;
      if (t.alive && (this.penHits >= 2 || (this.penHits >= 1 && this.armorT > 12))) t.destroy(tk, 'crew');
      if (t.alive && this.armorT > 20 && !this.helped) { this.helped = true; this.turnSide(); b.hud.toast('Tip: aim at the middle of its long side', 'info', 4); }
      b.hud.setTutorialProgress(this.penHits ? `${this.penHits} penetrating hit${this.penHits > 1 ? 's' : ''}!` : this.bounced ? 'Bounced! Aim for the side' : '');
      if (!t.alive) this.delayNext(1.5);
    }
    else if (i === 5) { const left = this.trucks.filter((t) => t.alive).length; b.hud.setTutorialProgress(`${2 - left}/2 trucks`); if (left === 0) this.delayNext(1.2); }
    else if (i === 6) { if ((tk.repairsDone || 0) > this.repairBase) this.delayNext(0.8); }
    else if (i === 7) { b.hud.setTutorialProgress(`${Math.max(0, Math.round(this.zone.progress))}%`); if (this.zone.owner === 0) this.delayNext(1.5); }
    else if (i === 8) { if (this.artyUsed) { this.artyT -= dt; if (this.artyT <= 0) this.next(); } }
    else if (i === 9) {
      const left = this.enemies.filter((t) => t.alive).length;
      b.hud.setTutorialProgress(`${3 - left}/3 destroyed`);
      if (left === 0) { b.hud.setTutorial(null); b.endBattle(0, 'Boot Camp complete! Welcome to the front.'); }
    }
    if (this.nextT > 0) { this.nextT -= dt; if (this.nextT <= 0) this.next(); }
  }
  delayNext(t) { if (!(this.nextT > 0)) this.nextT = t; }
  clearEnemies() {
    for (const t of this.b.tanks) if (t.team === 1 && !t.removed) { t.alive = false; t.removeFromScene(); t.removed = true; if (t.slot) t.slot.alive = false; }
  }
  // finish the current step (cleaning up its targets) and move on to the next one
  skipStep() {
    const b = this.b, tk = b.player;
    if (b.ended || this.step < 0) return;
    this.nextT = 0;
    this.skipped = true;
    const i = this.step;
    if (i >= 9) { this.finish('Boot Camp complete! Welcome to the front.'); return; }
    this.setBeacon(null);
    if (i === 2 || i === 4 || i === 5 || i === 8) this.clearEnemies();
    if (i === 6 && tk) { for (const m of Object.values(tk.modules)) m.hp = m.max; tk.repairing = 0; }
    if (i === 7) { this.zone.locked = false; this.zone.progress = 100; this.zone.owner = 0; b.updateZoneVisuals(); }
    if (i === 8) this.artyUsed = true;
    this.next();
  }
  // leave the tutorial entirely
  skipAll() {
    if (this.b.ended) return;
    this.skipped = true;
    this.finish('Boot Camp skipped. Welcome to the front!');
  }
  finish(reason) {
    this.clearEnemies();
    this.setBeacon(null);
    this.b.hud.setTutorial(null);
    this.b.endBattle(0, reason);
  }
  stars(res) {
    if (this.skipped) return 1;
    let s = 1;
    if (res.stats.deaths === 0) s++;
    if (res.time < 360) s++;
    return s;
  }
}

// ============================================================= ASSAULT (waves)
class AssaultMode extends Mode {
  constructor(b, cfg, waves, op) {
    super(b, cfg, op);
    this.waves = waves;
    this.title = op ? op.name : 'Endless Assault';
    this.wave = 0;
    this.breakT = 6;
    this.botRespawn = false;
    this.allyDeaths = 0;
    this.zoneHeld = true;
    this.noEnemySupport = true;
  }
  playerSpawn() { const z = this.b.world.points[1]; return { x: z.x + 6, z: z.z - 30, yaw: 0 }; }
  setup() {
    const b = this.b;
    this.zone = b.addZone(b.world.points[1], { owner: 0 });
    b.hideUnusedPoints();
    this.allies = [];
    for (let i = 0; i < 3; i++) {
      const z = this.zone;
      const t = b.spawnBot(0, b.pickVehicle(this.br, ['medium', 'heavy', 'td']), 0, { pos: { x: z.x - 15 + i * 15, z: z.z - 20, yaw: 0 }, lives: 0, skill: 0.55 });
      this.allies.push(t.slot);
    }
    this.refreshObjective();
  }
  objectiveLines() {
    return [
      { text: `Hold zone B · Wave ${this.wave}${this.waves !== Infinity ? '/' + this.waves : ''}` },
      { text: this.breakT > 0 ? `Next wave in ${Math.ceil(this.breakT)}s` : `Enemies left: ${this.aliveCount(1)}` },
    ];
  }
  aiObjective(t, ai) {
    const z = this.zone;
    if (t.team === 1) return { x: z.x + rand(-8, 8), z: z.z + rand(-8, 8) };
    return { x: z.x + rand(-10, 10), z: z.z - rand(0, 14) };
  }
  startWave() {
    const b = this.b;
    this.wave++;
    const n = Math.min(2 + this.wave, 8);
    const br = this.br + (this.wave > 3 ? 0.4 : 0) + (this.wave > 6 ? 0.4 : 0);
    for (let i = 0; i < n; i++) b.spawnBot(1, b.pickVehicle(br, this.wave < 2 ? ['light', 'medium'] : null), i * 2 % 10, { lives: 0, skill: clamp(0.2 + this.wave * 0.07, 0.2, 0.85) });
    if (this.wave >= 3 && this.wave % 2 === 1) setTimeout(() => { if (!b.ended) { b.spawnBomber(1, this.zone); b.hud.announce('⚠ BOMBERS', 'Enemy aircraft approaching the zone!', '#ff7a6b'); } }, 15000);
    b.hud.announce(`WAVE ${this.wave}`, `${n} enemy vehicles incoming!`, '#ffd34d');
    audio.warning();
    audio.setIntensity(0.5 + Math.min(0.5, this.wave * 0.08));
  }
  onKill(v) { if (v.team === 0 && !v.isPlayer) this.allyDeaths++; }
  onZoneChanged(z) { if (z.owner !== 0) this.zoneHeld = false; }
  update(dt) {
    const b = this.b;
    if (b.ended || b.state === 'intro') return;
    if (this.zone.progress < 100) this.zoneHeld = false;
    if (this.breakT > 0) {
      this.breakT -= dt;
      if (this.breakT <= 0) this.startWave();
    } else if (this.aliveCount(1) === 0) {
      if (this.wave >= this.waves) return b.endBattle(0, `All ${this.waves} waves repelled!`);
      this.breakT = 10;
      b.hud.announce(`WAVE ${this.wave} CLEARED`, 'Repair & resupply – next wave in 10s', '#6fc8ff');
      b.addScore(50 + this.wave * 10, `Wave ${this.wave} cleared`, 'cap');
      b.app.midgame('wave'); // natural break between waves
      b.sp += 80;
      // revive allies & refill player
      for (const s of this.allies) if (!s.alive) { const z = this.zone; b.spawnBot(0, b.pickVehicle(this.br, ['medium', 'heavy']), 0, { pos: { x: z.x + rand(-15, 15), z: z.z - 25, yaw: 0 }, slot: s, skill: 0.55 }); }
      if (b.player && b.player.alive) { b.player.ammo = b.player.ammoMax.slice(); }
      if (this.waves === Infinity) profile.d.stats.bestWave = Math.max(profile.d.stats.bestWave, this.wave);
    }
    if (this.zone.owner === 1) return b.endBattle(this.waves === Infinity && this.wave > 1 ? 0 : 1, this.waves === Infinity ? `The zone fell on wave ${this.wave}` : 'The zone has fallen');
    if (this.playerOut() && this.aliveCount(0) === 0) return b.endBattle(this.waves === Infinity && this.wave > 3 ? 0 : 1, `Defenders wiped out on wave ${this.wave}`);
    this.objT = (this.objT || 0) - dt;
    if (this.objT <= 0) { this.objT = 0.5; this.refreshObjective(); }
  }
  stars(res) {
    let s = 1;
    if (this.op && this.op.id === 'op9') { if (this.zoneHeld) s++; if (res.stats.deaths === 0) s++; }
    else { if (this.allyDeaths <= 2) s++; if (this.zoneHeld) s++; }
    return s;
  }
}

// ============================================================= CONVOY
class ConvoyMode extends Mode {
  constructor(b, cfg, op) { super(b, cfg, op); this.botRespawn = false; this.killed = 0; this.escaped = 0; this.noEnemySupport = true; }
  playerSpawn() { return { x: -20, z: -110, yaw: 0 }; }
  setup() {
    const b = this.b, W = b.world;
    const road = W.roads[1].map(([x, z]) => ({ x, z }));
    road[0] = { x: -245, z: road[0].z }; road[road.length - 1] = { x: 245, z: road[road.length - 1].z };
    this.path = road;
    this.trucks = [];
    for (let i = 0; i < this.op.trucks; i++) {
      const t = b.spawnTank('n_truck', 1, -235 - i * 18, road[0].z, Math.PI / 2, { name: `Truck ${i + 1}`, target: true, scripted: { path: road.map((p) => ({ ...p })), idx: 1, speed: 0.5, loop: false, onEnd: (tk) => this.escape(tk) } });
      t.noTicket = true;
      this.trucks.push(t);
    }
    this.escorts = [];
    for (let i = 0; i < 3; i++) {
      const t = b.spawnBot(1, b.pickVehicle(this.br, ['light', 'medium']), 0, { pos: { x: -210 - i * 25, z: road[0].z + 8, yaw: Math.PI / 2 }, lives: 0, skill: this.skill(1) });
      this.escorts.push(t);
    }
    for (let i = 0; i < 2; i++) b.spawnBot(0, b.pickVehicle(this.br, ['medium', 'td']), 0, { pos: { x: 10 + i * 15, z: -115, yaw: 0 }, lives: 0, skill: 0.5 });
    this.refreshObjective();
  }
  escape(t) {
    if (!t.alive) return;
    t.alive = false; t.removeFromScene(); t.removed = true;
    this.escaped++;
    this.b.hud.toast('⚠ A truck escaped!', 'bad');
  }
  aiObjective(t, ai) {
    const lead = this.trucks.find((tr) => tr.alive && !tr.removed);
    if (t.team === 1) return lead ? { x: lead.pos.x + rand(-10, 10), z: lead.pos.z + 12 } : { x: t.pos.x, z: t.pos.z };
    return lead ? { x: lead.pos.x + 40, z: lead.pos.z - 25 } : { x: 0, z: 0 };
  }
  onKill(v) { if (v.def.type === 'truck') { this.killed++; this.b.addScore(30, 'Convoy hit', 'cap'); } }
  objectiveLines() { return [{ text: `Trucks destroyed: ${this.killed}/${this.op.trucks} (need 5)`, done: this.killed >= 5 }, { text: `Escaped: ${this.escaped}` }, { text: `Escorts: ${this.escorts.filter((e) => e.alive).length} left` }]; }
  update(dt) {
    const b = this.b;
    if (b.ended) return;
    this.objT = (this.objT || 0) - dt;
    if (this.objT <= 0) { this.objT = 0.5; this.refreshObjective(); }
    const remaining = this.trucks.filter((t) => t.alive && !t.removed).length;
    if (this.escaped > this.op.trucks - 5) return b.endBattle(1, 'Too many trucks escaped');
    if (remaining === 0) return b.endBattle(this.killed >= 5 ? 0 : 1, this.killed >= 5 ? 'Convoy destroyed!' : 'The convoy got through');
    if (this.playerOut()) return b.endBattle(1, 'You are out of vehicles');
  }
  stars(res) { let s = 1; if (this.killed >= 6) s++; if (s === 2 && this.escorts.every((e) => !e.alive)) s++; return s; }
}

// ============================================================= DUEL
class DuelMode extends Mode {
  constructor(b, cfg, op) { super(b, cfg, op); this.noAbilities = true; this.noEnemySupport = true; this.botRespawn = false; }
  playerSpawn() { return { x: 0, z: -150, yaw: 0 }; }
  setup() {
    const b = this.b;
    // the ace must be beatable: its side or rear has to be penetrable by our best gun
    const bestPen = Math.max(...b.lineup.map((id) => Math.max(...VEHICLES[id].shells.filter((s) => !s.special || (profile.d.owned[id] && profile.d.owned[id].mods.shell)).map((s) => s.pen))));
    const br = this.br + 0.5;
    const pool = Object.values(VEHICLES).filter((v) => (v.type === 'heavy' || v.type === 'medium') && !v.reward && v.col >= 0 && Math.min(v.armor.hs, v.armor.hr) < bestPen * 0.9);
    pool.sort((a, c) => (Math.abs(a.br - br) - (a.type === 'heavy' ? 0.4 : 0)) - (Math.abs(c.br - br) - (c.type === 'heavy' ? 0.4 : 0)));
    const def = pool[0] || VEHICLES.v_badger;
    const P = b.world.points[1];
    this.ace = b.spawnBot(1, def.id, 0, { pos: { x: P.x + 10, z: P.z + 20, yaw: Math.PI }, lives: 0, skill: 0.78, name: 'Baron von Clank', crewHp: 120, role: 'tank' });
    this.ace.isTarget = true;
    this.refreshObjective();
  }
  onStart() { this.b.hud.announce('DUEL AT DAWN', `${this.ace.def.name} heavy tank spotted in the village`, '#ffd34d'); }
  aiObjective(t) { return { x: this.b.world.points[1].x + rand(-20, 20), z: this.b.world.points[1].z + rand(-10, 25) }; }
  objectiveLines() { return [{ text: `Destroy the ace's ${this.ace.def.name}`, done: !this.ace.alive }, { text: 'Tip: flank him or hit the lower plate' }]; }
  update() {
    const b = this.b;
    if (b.ended) return;
    if (!this.ace.alive) return b.endBattle(0, 'The ace has been defeated!');
    if (this.playerOut()) return b.endBattle(1, 'The ace was too strong... this time');
  }
  stars(res) { let s = 1; if (res.time < 180) s++; if (res.stats.repairs === 0) s++; return s; }
}

// ============================================================= BREAKTHROUGH
class BreakthroughMode extends Mode {
  constructor(b, cfg, op) { super(b, cfg, op); this.timeLimit = 12 * 60; this.noEnemySupport = false; }
  setup() {
    const b = this.b, P = b.world.points;
    this.zs = [b.addZone(P[0], { owner: 1 }), b.addZone(P[1], { owner: 1, locked: true }), b.addZone(P[2], { owner: 1, locked: true })];
    b.hideUnusedPoints();
    for (const z of this.zs) {
      for (let i = 0; i < 2; i++) b.spawnBot(1, b.pickVehicle(this.br, ['medium', 'heavy', 'td']), 0, { pos: { x: z.x + rand(-12, 12), z: z.z + 18 + rand(0, 10), yaw: Math.PI }, lives: 0, skill: this.skill(1) });
      if (z.id !== 'A') { const g = b.spawnTank('n_atgun', 1, z.x + rand(-15, 15), z.z + 25, Math.PI, { name: 'AT Gun', skill: 0.5 }); g.noTicket = true; }
    }
    for (let i = 0; i < 3; i++) b.spawnBot(0, b.pickVehicle(this.br, null), i, { lives: 1, skill: 0.5 });
    this.refreshObjective();
  }
  respawnVehicle() { return this.b.pickVehicle(this.br, null); }
  current() { return this.zs.find((z) => z.owner !== 0); }
  aiObjective(t, ai) {
    const z = this.current();
    if (!z) return null;
    if (t.team === 1) return { x: z.x + rand(-10, 10), z: z.z + rand(-5, 15) };
    return { x: z.x + rand(-8, 8), z: z.z + rand(-8, 8) };
  }
  onZoneChanged(z) {
    if (z.owner === 0) {
      const i = this.zs.indexOf(z);
      if (this.zs[i + 1]) {
        this.zs[i + 1].locked = false;
        this.b.hud.announce(`ZONE ${this.zs[i + 1].id} UNLOCKED`, 'Push forward!', '#6fc8ff');
        const nz = this.zs[i + 1];
        for (let k = 0; k < 2; k++) this.b.spawnBot(1, this.b.pickVehicle(this.br, null), k * 3, { lives: 0, skill: this.skill(1) });
      }
    }
    this.refreshObjective();
  }
  objectiveLines() { return this.zs.map((z) => ({ text: `Capture zone ${z.id}${z.locked ? ' (locked)' : ''}`, done: z.owner === 0 })); }
  update() {
    const b = this.b;
    if (b.ended) return;
    if (this.zs.every((z) => z.owner === 0)) return b.endBattle(0, 'Breakthrough achieved!');
    if (this.timeUp()) return b.endBattle(1, 'We ran out of time');
    if (this.playerOut() && this.aliveCount(0) === 0 && this.pendingLives(0) === 0) return b.endBattle(1, 'The assault failed');
  }
  stars(res) { let s = 1; if (res.time < 480) s++; if (res.stats.kills >= 5) s++; return s; }
}

// ============================================================= FLAK
class FlakMode extends Mode {
  constructor(b, cfg, op) {
    super(b, cfg, op);
    this.noEnemySupport = true; this.botRespawn = false; this.allSpecial = true;
    this.down = 0; this.escaped = 0; this.spawned = 0; this.baseHits = 0;
    this.waveT = 6;
    const spaa = { verdan: 'v_mule', sandor: 's_cobra', frost: 'f_blizzard' }[cfg.nation] || 'v_mule';
    b.lineup = [spaa, spaa];
  }
  playerSpawn() { return { x: 0, z: -175, yaw: 0 }; }
  setup() {
    const b = this.b;
    this.base = { x: 0, z: -200 };
    for (let i = 0; i < 4; i++) { const t = b.spawnTank(b.pickVehicle(this.br, ['medium', 'heavy']), 0, -40 + i * 26, -205, 0, { name: 'Parked', passive: true, skill: 0 }); t.ai.passive = true; }
    b.waypoint = null;
    this.refreshObjective();
  }
  onStart() { this.b.hud.announce('FLAK ALLEY', 'Shoot down the bombers before they hit the base!', '#ffd34d'); }
  aiObjective(t) { return t.team === 1 ? { x: this.base.x + rand(-20, 20), z: this.base.z + 30 } : { x: t.pos.x, z: t.pos.z }; }
  onPlaneDown(p, src) { if (p.team === 1) this.down++; this.refreshObjective(); }
  objectiveLines() { return [{ text: `Bombers shot down: ${this.down}/${this.op.planes} (need ${this.op.need})`, done: this.down >= this.op.need }, { text: `Bombs on base: ${this.baseHits}` }]; }
  update(dt) {
    const b = this.b;
    if (b.ended || b.state === 'intro') return;
    this.waveT -= dt;
    if (this.waveT <= 0 && this.spawned < this.op.planes) {
      const n = Math.min(this.op.planes - this.spawned, this.spawned % 2 ? 3 : 2);
      for (let i = 0; i < n; i++) {
        const p = b.spawnBomber(1, { x: this.base.x + rand(-25, 25), z: this.base.z + rand(-10, 10) });
        p.pos.x = rand(-160, 160) + i * 30; p.pos.y = 110 + i * 10;
        p._bombs0 = p.bombs;
      }
      this.spawned += n;
      this.waveT = 24;
      b.hud.announce('⚠ BOMBERS INBOUND', `${n} raiders from the north`, '#ff7a6b');
      audio.warning();
      if (this.spawned >= 5 && !this.tanksSent) { this.tanksSent = true; for (let k = 0; k < 3; k++) b.spawnBot(1, b.pickVehicle(this.br, ['light']), k * 3, { lives: 0, skill: 0.3 }); }
    }
    // track bomb drops on base and escapes
    for (const p of b.planes) {
      if (p.team !== 1) continue;
      if (p._bombs0 !== undefined && p.bombs < p._bombs0) { const d = Math.hypot(p.pos.x - this.base.x, p.pos.z - this.base.z); if (d < 90) this.baseHits += p._bombs0 - p.bombs; p._bombs0 = p.bombs; this.refreshObjective(); }
      if (p.exited && !p._counted) { p._counted = true; this.escaped++; }
    }
    if (this.escaped > this.op.planes - this.op.need) return b.endBattle(1, 'Too many bombers got through');
    if (this.down >= this.op.planes || (this.spawned >= this.op.planes && this.down + this.escaped >= this.op.planes)) return b.endBattle(this.down >= this.op.need ? 0 : 1, this.down >= this.op.need ? 'The skies are clear!' : 'Too many bombers got through');
    if (this.playerOut()) return b.endBattle(1, 'Your AA guns were destroyed');
  }
  stars(res) { let s = 1; if (this.down >= 9) s++; if (this.baseHits === 0) s++; return s; }
}

// ============================================================= AIR STRIKE
class AirstrikeMode extends Mode {
  constructor(b, cfg, op) {
    super(b, cfg, op);
    this.noPlayerTank = true; this.noAbilities = true; this.noEnemySupport = true; this.botRespawn = false;
    this.timeLimit = 300; this.lives = 4; this.lost = 0; this.destroyed = 0;
  }
  setup() {
    const b = this.b, P = b.world.points;
    this.targets = [];
    const add = (defId, x, z, yaw, extra = {}) => { const t = b.spawnTank(defId, 1, x, z, yaw, { name: VEHICLES[defId].name, target: true, skill: 0.35, ...extra }); t.noTicket = true; this.targets.push(t); return t; };
    for (const p of P) {
      add('n_atgun', p.x + rand(-10, 10), p.z + rand(10, 20), Math.PI);
      add(b.pickVehicle(this.br, ['light', 'medium']), p.x + rand(-15, 15), p.z + rand(-15, 15), Math.PI);
    }
    const road = b.world.roads[0].map(([x, z]) => ({ x, z })).reverse();
    for (let i = 0; i < 4; i++) add('n_truck', road[1].x, road[1].z + 20 + i * 18, Math.PI, { scripted: { path: road.map((p) => ({ ...p })), idx: 2, speed: 0.4, loop: true } });
    const aa = { verdan: 's_cobra', sandor: 'f_blizzard', frost: 'v_mule' }[this.cfg.nation];
    add(aa, P[1].x + 25, P[1].z + 30, Math.PI);
    this.refreshObjective();
  }
  spawnPlayerSpecial() {
    const b = this.b;
    b.playerSlot = b.playerSlot || b.makeSlot(0, 'You', 99, true);
    const p = b.enterPlane(profile.bestPlane(this.cfg.nation), { y: 160, dx: 0, dz: 0, fuel: 9999 });
    p.pos.set(0, 160, -330);
    b.camCtl.mode = 'plane';
    b.state = 'play';
  }
  onExitPlane(p) {
    const b = this.b;
    this.lost++;
    if (this.lost >= this.lives) { b.endBattle(1, 'All aircraft lost'); return true; }
    this.respawnPlaneT = 1.5; // game time, so pausing doesn't skip it
    b.hud.toast(`Spare aircraft: ${this.lives - this.lost}`, 'info');
    return true;
  }
  aiObjective(t) { return { x: t.pos.x, z: t.pos.z }; }
  onKill(v, killer, slot) { if (v.team === 1 && slot && slot.player) { this.destroyed++; this.refreshObjective(); } }
  tickRespawn(dt) {
    if (!(this.respawnPlaneT > 0)) return;
    this.respawnPlaneT -= dt;
    if (this.respawnPlaneT <= 0 && !this.b.ended) { const np = this.b.enterPlane(profile.bestPlane(this.cfg.nation), { y: 160, dx: 0, dz: 0, fuel: 9999 }); np.pos.set(0, 160, -330); }
  }
  objectiveLines() { return [{ text: `Ground targets: ${this.destroyed}/6 (9 for ★★)`, done: this.destroyed >= 6 }, { text: `Time: ${Math.max(0, Math.ceil(this.timeLimit - this.b.time))}s · Spare planes: ${this.lives - this.lost - 1}` }, { text: 'Fire when a target is near your nose: shots lock on' }]; }
  update(dt) {
    const b = this.b;
    if (b.ended) return;
    this.tickRespawn(dt);
    for (const t of this.targets) if (t.alive) { t.spotted = true; t.spottedT = 1; }
    this.objT = (this.objT || 0) - dt;
    if (this.objT <= 0) { this.objT = 0.5; this.refreshObjective(); }
    if (this.destroyed >= 9) return b.endBattle(0, 'Target area obliterated!');
    if (this.timeUp()) return b.endBattle(this.destroyed >= 6 ? 0 : 1, this.destroyed >= 6 ? 'Strike successful!' : 'Not enough targets destroyed');
  }
  stars(res) { let s = 1; if (this.destroyed >= 9) s++; if (this.lost === 0) s++; return s; }
}

// ============================================================= BUNKERS
class BunkersMode extends Mode {
  constructor(b, cfg, op) { super(b, cfg, op); this.timeLimit = 10 * 60; this.botRespawn = false; }
  setup() {
    const b = this.b;
    this.targets = [];
    const xs = [-150, -75, 0, 75, 150];
    xs.forEach((x, i) => {
      let z = 70 + rand(-10, 10);
      const w = b.world;
      // nudge away from obstacles
      for (let k = 0; k < 10 && w.resolveCircle(x, z, 4).hit; k++) z += 6;
      if (i % 2 === 0 || i === 2) { const t = b.spawnTank('n_bunker', 1, x, z, Math.PI, { name: 'Bunker', target: true, skill: 0.55 }); t.noTicket = true; this.targets.push(t); }
      const g = b.spawnTank('n_atgun', 1, x + rand(-18, 18), z + rand(-6, 6), Math.PI, { name: 'AT Gun', target: true, skill: 0.5 }); g.noTicket = true; this.targets.push(g);
    });
    for (let i = 0; i < 3; i++) b.spawnBot(1, b.pickVehicle(this.br, ['medium', 'heavy']), i * 3, { lives: 0, skill: this.skill(1) });
    for (let i = 0; i < 3; i++) b.spawnBot(0, b.pickVehicle(this.br, null), i, { lives: 1, skill: 0.55 });
    this.defendDir = new THREE.Vector3(0, 0, -1);
    this.refreshObjective();
  }
  aiObjective(t) {
    if (t.team === 1) return { x: rand(-100, 100), z: 40 + rand(0, 30) };
    const alive = this.targets.filter((x) => x.alive);
    const tg = alive.sort((a, c) => a.pos.distanceTo(t.pos) - c.pos.distanceTo(t.pos))[0];
    return tg ? { x: tg.pos.x + rand(-20, 20), z: tg.pos.z - 50 } : null;
  }
  objectiveLines() { const left = this.targets.filter((t) => t.alive).length; return [{ text: `Fortifications left: ${left}/${this.targets.length}`, done: left === 0 }, { text: 'Bunkers have thick walls – flank or use HE on the gun slit!' }]; }
  onKill() { this.refreshObjective(); }
  update() {
    const b = this.b;
    if (b.ended) return;
    for (const t of this.targets) if (t.alive) { t.spotted = true; t.spottedT = 1; }
    if (this.targets.every((t) => !t.alive)) return b.endBattle(0, 'The fortified line is broken!');
    if (this.timeUp()) return b.endBattle(1, 'We ran out of time');
    if (this.playerOut()) return b.endBattle(1, 'You are out of vehicles');
  }
  stars(res) { let s = 1; if (res.time < 420) s++; if (res.stats.deaths === 0) s++; return s; }
}

// ============================================================= BOSS
class BossMode extends Mode {
  constructor(b, cfg, op) { super(b, cfg, op); this.botRespawn = true; this.rackHit = false; this.noEnemySupport = true; }
  setup() {
    const b = this.b;
    const road = b.world.roads[0].map(([x, z]) => ({ x, z })).reverse();
    road[0].z = 220;
    this.boss = b.spawnTank('x_colossus', 1, 0, 215, Math.PI, { name: 'COLOSSUS', target: true, skill: 0.6, scripted: { path: road.map((p) => ({ ...p })), idx: 1, speed: 0.55, loop: false, onEnd: () => this.reached = true } });
    this.boss.slot = b.makeSlot(1, 'COLOSSUS', 0);
    this.boss.slot.alive = true; this.boss.slot.tank = this.boss;
    for (let i = 0; i < 4; i++) b.spawnBot(1, b.pickVehicle(this.br, ['medium', 'heavy']), i * 2, { lives: 1, skill: this.skill(1) });
    for (let i = 0; i < 4; i++) b.spawnBot(0, b.pickVehicle(this.br, null), i, { lives: 2, skill: 0.55 });
    b.sp = 200;
    this.refreshObjective();
  }
  onStart() { this.b.hud.announce('☠ THE COLOSSUS ☠', 'Stop it before it reaches our base!', '#ff7a6b', 4); audio.warning(); }
  aiObjective(t) {
    const p = this.boss.pos;
    if (t.team === 1) return { x: p.x + rand(-25, 25), z: p.z - 20 + rand(-10, 10) };
    return { x: p.x + rand(-60, 60), z: p.z - 60 };
  }
  onPlayerHit(r) { if (r.target === this.boss && r.modules.some((m) => m.key === 'ammo')) this.rackHit = true; }
  objectiveLines() {
    const crew = this.boss.crew.filter((c) => c.alive).length;
    return [{ text: `Destroy the Colossus · crew left ${crew}/${this.boss.crew.length}`, done: !this.boss.alive }, { text: `Distance to our base: ${Math.max(0, Math.round(this.boss.pos.z + 190))} m` }, { text: 'Weak spots: sides, rear and the ammo rack. Bombs work too!' }];
  }
  update(dt) {
    const b = this.b;
    if (b.ended) return;
    this.objT = (this.objT || 0) - dt;
    if (this.objT <= 0) { this.objT = 0.5; this.refreshObjective(); }
    if (!this.boss.alive) { if (this.boss.ammoRack) this.rackHit = true; return b.endBattle(0, 'The Colossus has fallen! It\'s yours now.'); }
    if (this.reached || this.boss.pos.z < -180) return b.endBattle(1, 'The Colossus reached our base');
    if (this.playerOut()) return b.endBattle(1, 'You are out of vehicles');
  }
  stars(res) { let s = 1; if (this.rackHit) s++; if (res.stats.deaths === 0) s++; return s; }
}
