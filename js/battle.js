// ---------------------------------------------------------------------------
// Battle: owns the scene for one match – world, vehicles, rules, scoring.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { World, PLAY_HALF } from './world.js';
import { Effects } from './effects.js';
import { Ballistics } from './ballistics.js';
import { CameraController } from './camera.js';
import { Tank, MODULE_INFO } from './vehicle.js';
import { Plane, BomberAI } from './plane.js';
import { TankAI } from './ai.js';
import { VEHICLES, PLANES, MAPS, BOT_NAMES, SHELLS, ABILITIES, MEDALS } from './data.js';
import { clamp, rand, pick, DEG, angleDiff, damp, smoothstep } from './utils.js';
import { audio } from './audio.js';
import { input } from './input.js';
import { profile } from './save.js';
import { createMode } from './modes.js';

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();

export class Battle {
  constructor(app, cfg) {
    this.app = app;
    this.cfg = cfg;
    this.hud = app.hud;
    this.hitcam = app.hitcam;
    this.camera = app.camera;
    this.scene = new THREE.Scene();
    const map = MAPS[cfg.map] || MAPS.clover;
    this.map = map;
    this.world = new World(this.scene, map, app.quality);
    this.effects = new Effects(this.scene, this.world, this);
    this.effects.quality = app.quality === 'low' ? 0.5 : app.quality === 'medium' ? 0.75 : 1;
    this.ballistics = new Ballistics(this);
    this.camCtl = new CameraController(this.camera, this);
    this.camCtl.sens = profile.d.settings.sens;
    this.camCtl.invertY = profile.d.settings.invertY;
    this.tanks = []; this.planes = [];
    this.slots = [];
    this.time = 0;
    this.timeScale = 1;
    this.slowmo = 0;
    this.sp = 60;
    this.enemySP = 0;
    this.abilityCd = { arty: 0, air: 0 };
    this.freeStrikes = { arty: 0, air: 0 };
    this.artyStrikes = [];
    this.smokes = [];
    this.zones = [];
    this.tickets = [0, 0];
    this.state = 'intro';
    this.introT = 0;
    this.player = null; this.controlled = null;
    this.lineup = cfg.lineup.slice();
    this.used = new Set();
    this.backupUsed = false;
    this.stats = { kills: 0, assists: 0, caps: 0, crits: 0, pens: 0, shots: 0, hits: 0, score: 0, deaths: 0, planeKills: 0, racks: 0, longShots: 0, heKills: 0, supportKills: 0, bounces: 0, trees: 0, buildings: 0, medals: {}, repairs: 0, firstLifeOnly: true };
    this.killStreak = 0;
    this.recentKills = [];
    this.spotT = 0;
    this.outOfBounds = 0;
    this.showScoreboard = false;
    this.aimInfo = {};
    this.usedNames = new Set();
    this.firstBlood = false;
    this.ended = false;
    this.endT = 0;
    this.aiPlayerBias = profile.d.level < 4 ? -140 : -50;
    this.mode = createMode(this, cfg);
    this.hud.reset(this);
    this.mode.setup();
    this.hud.reset(this); // zones may have been created during setup
    this.updateZoneVisuals();
    // player
    if (!this.mode.noPlayerTank) this.spawnPlayer(this.lineup[0]);
    else if (this.mode.spawnPlayerSpecial) this.mode.spawnPlayerSpecial();
    this.camCtl.mode = 'intro';
    this.camCtl.introT = 0;
    if (this.player) this.camCtl.yaw = this.player.yaw;
    this.artyMarkerMesh = null;
    audio.setMusic('battle');
    audio.setIntensity(0.4);
    audio.startEngine();
  }

  // ===================================================================== spawning
  botName() {
    for (let i = 0; i < 50; i++) { const n = pick(BOT_NAMES); if (!this.usedNames.has(n)) { this.usedNames.add(n); return n; } }
    return 'Bot ' + Math.floor(Math.random() * 999);
  }
  makeSlot(team, name, lives = 1, isPlayer = false) {
    const s = { team, name, lives, kills: 0, assists: 0, caps: 0, score: 0, alive: false, tank: null, player: isPlayer, respawnT: 0, vehicle: '' };
    this.slots.push(s);
    return s;
  }
  spawnTank(defId, team, x, z, yaw, opts = {}) {
    const def = VEHICLES[defId];
    const t = new Tank(this, def, team, { x, z, yaw, name: opts.name, player: opts.player, mods: opts.mods, camo: opts.camo, number: opts.number ?? Math.floor(rand(100, 999)), crewHp: opts.crewHp, allSpecial: opts.allSpecial });
    t.slot = opts.slot || null;
    if (t.slot) { t.slot.tank = t; t.slot.alive = true; t.slot.vehicle = def.name; t.name = t.slot.name; }
    if (!opts.player) {
      t.ai = new TankAI(t, this, opts.skill ?? 0.5, opts.role || 'auto');
      if (opts.passive) t.ai.passive = true;
      if (opts.scripted) t.ai.scripted = opts.scripted;
    }
    if (opts.target) t.isTarget = true;
    this.tanks.push(t);
    return t;
  }
  spawnBot(team, defId, spawnIdx, opts = {}) {
    const sp = opts.pos || this.world.spawns[team][spawnIdx % this.world.spawns[team].length];
    const slot = opts.slot || this.makeSlot(team, opts.name || this.botName(), opts.lives ?? 1);
    if (!opts.slot) slot.lives -= 1;
    return this.spawnTank(defId, team, sp.x + rand(-2, 2), sp.z + rand(-2, 2), opts.yaw ?? sp.yaw, { ...opts, slot });
  }
  spawnPlayer(defId) {
    if (!defId) return;
    const sp = this.mode.playerSpawn ? this.mode.playerSpawn() : this.world.spawns[0][4];
    const owned = profile.d.owned[defId];
    if (!this.playerSlot) this.playerSlot = this.makeSlot(0, 'You', 99, true);
    const t = this.spawnTank(defId, 0, sp.x, sp.z, sp.yaw ?? 0, {
      player: true, name: 'You', mods: owned ? owned.mods : {}, camo: owned ? owned.camo : 'factory', number: 7, slot: this.playerSlot, allSpecial: this.mode.allSpecial,
      crewHp: this.mode.playerCrewMul ? (VEHICLES[defId].crewHp || 100) * this.mode.playerCrewMul : undefined,
    });
    t.isPlayer = true;
    this.player = t;
    this.controlled = t;
    this.used.add(defId);
    this.hud.setMode('tank');
    this.camCtl.mode = this.state === 'intro' ? 'intro' : 'third';
    this.camCtl.yaw = t.yaw;
    this.camCtl.pitch = -0.08;
    this.lifeKills = 0;
    t.lifeStart = this.time;
    if (this.state !== 'intro') this.state = 'play';
    return t;
  }
  pickVehicle(br, types, nation) {
    let pool = Object.values(VEHICLES).filter((v) => v.col >= 0 && !v.reward && (!types || types.includes(v.type)) && (!nation || v.nation === nation));
    let near = pool.filter((v) => Math.abs(v.br - br) <= 0.75);
    if (near.length < 3) near = pool.filter((v) => Math.abs(v.br - br) <= 1.5);
    if (!near.length) near = pool;
    return pick(near).id;
  }
  spawnBomber(team, target, def = PLANES.p_enemy_bomber) {
    const side = team === 1 ? 1 : -1;
    const x = rand(-200, 200), z = side * 560;
    const p = new Plane(this, def, team, { x, y: 130, z, yaw: side > 0 ? Math.PI : 0, name: 'Raider' });
    p.ai = new BomberAI(p, this, target);
    this.planes.push(p);
    return p;
  }

  // ===================================================================== zones
  addZone(pt, opts = {}) {
    const z = { id: pt.id, x: pt.x, z: pt.z, r: pt.r, owner: opts.owner ?? -1, progress: opts.progress ?? 0, contested: false, locked: !!opts.locked, idx: this.world.points.indexOf(pt), capturers: [] };
    if (z.owner === 0) z.progress = 100; if (z.owner === 1) z.progress = -100;
    this.zones.push(z);
    return z;
  }
  hideUnusedPoints() {
    this.world.pointVis.forEach((v, i) => {
      const used = this.zones.some((z) => z.idx === i);
      v.group.visible = used; v.ring.visible = used;
    });
  }
  updateZones(dt) {
    this.playerZone = null;
    for (const z of this.zones) {
      if (z.locked) { z.contested = false; continue; }
      let n0 = 0, n1 = 0;
      const inside = [];
      for (const t of this.tanks) {
        if (!t.alive || t.static || t.removed || t.def.type === 'truck') continue;
        const d = Math.hypot(t.pos.x - z.x, t.pos.z - z.z);
        if (d < z.r) { inside.push(t); if (t.team === 0) n0++; else n1++; if (t === this.player) this.playerZone = z; }
      }
      z.contested = n0 > 0 && n1 > 0;
      const prev = z.progress;
      if (!z.contested && (n0 || n1)) {
        const dir = n0 ? 1 : -1;
        const n = Math.min(3, n0 || n1);
        z.progress = clamp(z.progress + dir * dt * (100 / 18) * (0.6 + n * 0.4) * (this.mode.capSpeed || 1), -100, 100);
      }
      if (this.playerZone === z) z.progressVisible = (Math.abs(z.progress) < 100 || z.contested || (z.owner !== 0)) ; else z.progressVisible = false;
      // ownership transitions
      const was = z.owner;
      if (z.progress >= 100 && z.owner !== 0) z.owner = 0;
      else if (z.progress <= -100 && z.owner !== 1) z.owner = 1;
      else if (z.owner === 0 && z.progress < 0) z.owner = -1;
      else if (z.owner === 1 && z.progress > 0) z.owner = -1;
      if (prev > 0 && z.progress <= 0 && was === 0) z.owner = -1;
      if (prev < 0 && z.progress >= 0 && was === 1) z.owner = -1;
      if (z.owner !== was) this.onZoneChanged(z, was, inside);
      // resupply & extinguish in friendly zone
      if (z.owner >= 0) for (const t of inside) if (t.team === z.owner) { t.repairAmmo(dt); }
    }
    this.updateZoneVisuals();
  }
  updateZoneVisuals() {
    for (const z of this.zones) {
      if (z.idx < 0) continue;
      const col = z.owner === 0 ? 0x3fa9ff : z.owner === 1 ? 0xff4a3d : (z.progress > 0 ? 0x9fd0ff : z.progress < 0 ? 0xffb0a8 : 0xffffff);
      this.world.setPointColor(z.idx, z.locked ? 0x777777 : col, z.owner >= 0 ? 1 : Math.abs(z.progress) / 100);
    }
  }
  onZoneChanged(z, was, inside) {
    if (z.owner === 0) {
      audio.capture(true);
      const mine = inside.includes(this.player);
      this.hud.announce(`ZONE ${z.id} CAPTURED`, mine ? 'Nice work, commander!' : 'Our team took the zone', '#6fc8ff');
      for (const t of inside) if (t.team === 0 && t.slot) { t.slot.caps++; t.slot.score += 60; }
      if (mine) { this.addScore(60, `Zone ${z.id} captured`, 'cap'); this.sp += 70; this.stats.caps++; this.medal('capturer'); profile.progressDaily('caps'); }
    } else if (z.owner === 1) {
      audio.capture(false);
      this.hud.announce(`ZONE ${z.id} LOST`, 'The enemy has taken it!', '#ff7a6b');
      for (const t of inside) if (t.team === 1 && t.slot) { t.slot.caps++; t.slot.score += 60; }
    } else if (was === 0) {
      this.hud.toast(`⚠ Zone ${z.id} is being captured!`, 'warn');
    }
    if (this.mode.onZoneChanged) this.mode.onZoneChanged(z, was);
  }

  // ===================================================================== scoring
  addScore(pts, text, kind = '') {
    this.stats.score += pts;
    if (this.playerSlot) this.playerSlot.score += pts;
    this.hud.scorePop(text, pts, kind);
  }
  medal(id) {
    this.stats.medals[id] = (this.stats.medals[id] || 0) + 1;
    this.hud.medal(id);
    audio.coin();
  }
  slotStats(t) {
    const s = t.slot || { name: t.name, kills: t.kills, assists: 0, caps: 0, score: 0, player: t.isPlayer };
    return { name: s.name, vehicle: t.def.name, kills: s.kills, assists: s.assists, caps: s.caps, score: s.score, player: s.player, alive: t.alive };
  }

  // ===================================================================== events
  onShotFired(t) { if (t === this.player) this.stats.shots++; }
  onPlayerMiss() {}

  onHit(r) {
    const tank = r.target;
    const shooter = r.shooter;
    const shooterSlot = shooter ? (shooter.slot || (shooter.ownerSlot) || null) : null;
    const byPlayer = !!(shooterSlot && shooterSlot.player);
    if (shooterSlot && tank.team !== shooterSlot.team) tank.damagers.set(shooterSlot, this.time);
    if (byPlayer && tank.team !== 0) {
      this.stats.hits++;
      const mods = r.modules.filter((m) => m.state >= 1);
      const destroyedMods = r.modules.filter((m) => m.state === 2);
      if (r.type === 'pen') { this.stats.pens++; profile.progressDaily('crits'); }
      if (destroyedMods.length) { this.stats.crits += destroyedMods.length; this.addScore(8 * destroyedMods.length, 'Critical hit', 'crit'); this.sp += 6 * destroyedMods.length; }
      else if (r.type === 'pen' && !r.killed) { this.addScore(4, 'Hit', ''); this.sp += 3; }
      // hit text
      if (!r.killed) {
        let main, sub = '', kind;
        if (r.type === 'ricochet') { main = 'RICOCHET'; kind = 'ric'; sub = `${r.angle}° impact angle – aim flatter!`; audio.hitMarker('ric'); }
        else if (r.type === 'nonpen') { main = 'NON-PENETRATION'; kind = 'nonpen'; sub = `${r.pen}mm vs ${r.armor}mm – find a weaker spot`; audio.hitMarker('ric'); }
        else if (r.type === 'module' || r.type === 'he') { main = mods.length ? 'CRITICAL HIT' : 'HIT'; kind = 'crit'; sub = mods.map((m) => m.name).slice(0, 3).join(' · '); audio.hitMarker('crit'); }
        else { main = r.crewKO ? (r.crewKO > 1 ? `${r.crewKO} CREW KNOCKED OUT` : 'CREW KNOCKED OUT') : mods.length ? 'PENETRATION' : 'PENETRATION'; kind = 'pen'; sub = mods.map((m) => `<span class="s${m.state}">${m.name}</span>`).slice(0, 4).join(' · ') || 'Shell passed through'; audio.hitMarker('pen'); }
        if (r.fire) sub += ' · <span class="s2">🔥 FIRE</span>';
        if (!r.splash || mods.length) this.hud.hitText(main, sub, kind);
      }
      if (!r.splash && r.entry) {
        r.moduleList = this.ballistics.moduleList(tank).map((m) => ({ ...m }));
        this.hitcam.show(r, r.killed ? 3.6 : 2.6);
        const cap = r.killed ? (r.ammoRack ? '💥 AMMO RACK DETONATED' : '☠ TARGET DESTROYED') : r.type === 'ricochet' ? 'RICOCHET' : r.type === 'nonpen' ? `NON-PENETRATION (${r.pen} / ${r.armor} mm)` : `PENETRATION (${r.pen} / ${r.armor} mm)`;
        this.hud.showHitcam(true, `<b>${tank.def.name}</b> · ${cap}`, r.modules, r.killed ? 'kill' : r.type);
        this.hitcamHideT = r.killed ? 3.6 : 2.6;
      }
      if (this.mode.onPlayerHit) this.mode.onPlayerHit(r);
    }
    if (tank === this.player && r.killed && r.entry) {
      // kill cam: show the player exactly how they were knocked out
      r.moduleList = this.ballistics.moduleList(tank).map((m) => ({ ...m }));
      this.hitcam.show(r, 4.2);
      const by = shooterSlot ? `${shooterSlot.name}'s ${shooter.def ? shooter.def.name : ''}` : 'enemy fire';
      this.hud.showHitcam(true, `<b>KILL CAM</b> · ${r.ammoRack ? '💥 your ammo rack detonated' : 'crew knocked out'} · ${by} · ${r.pen} vs ${r.armor} mm`, r.modules, 'kill');
      this.hitcamHideT = 4.2;
    }
    if (tank === this.player) {
      if (r.type === 'ricochet' || r.type === 'nonpen') {
        this.stats.bounces++; profile.progressDaily('bounces');
        this.hud.toast(r.type === 'ricochet' ? '🛡 Bounced!' : '🛡 Armour held!', 'good', 1.4);
        if (this.stats.bounces === 5) this.medal('bouncer');
      }
      for (const m of r.modules) if (m.state === 2) this.hud.toast(m.crew ? `${m.name} knocked out!` : `${m.name} destroyed!`, 'bad');
      const ang = shooter ? Math.atan2(shooter.pos.x - tank.pos.x, shooter.pos.z - tank.pos.z) : null;
      this.hud.flashDamage(ang !== null ? -(ang - this.camCtl.yaw) + Math.PI : undefined);
      this.camCtl.shake(r.type === 'pen' ? 0.6 : 0.35);
      if (r.type === 'pen' && !tank.alive === false) this.playerHurtT = 0.4;
    }
  }

  onTankDestroyed(tank, source, how, ammoRack) {
    const info = tank.lastHitBy || {};
    const killer = source && source.kind ? source : info.shooter || null;
    const killerSlot = killer ? (killer.slot || killer.ownerSlot || null) : null;
    let kind = info.kind || 'gun';
    if (killer && killer.kind === 'plane') kind = 'air';
    const howIcon = ammoRack ? 'ammo' : how === 'fire' ? 'fire' : kind === 'arty' ? 'arty' : kind === 'air' ? (info.shell === 'BOMB' ? 'bomb' : 'air') : 'crew';
    this.hud.killfeed(killerSlot ? { name: killerSlot.name, team: killerSlot.team, isPlayer: killerSlot.player } : null, tank, howIcon);
    if (tank.slot) { tank.slot.alive = false; }
    if (killerSlot && killerSlot.team !== tank.team) {
      killerSlot.kills++; killerSlot.score += 100;
      if (killer) killer.kills = (killer.kills || 0) + 1;
      if (killerSlot.team === 1) this.enemySP += 120;
    }
    // assists
    for (const [slot, t] of tank.damagers) {
      if (slot === killerSlot || this.time - t > 25 || slot.team === tank.team) continue;
      slot.assists++; slot.score += 40;
      if (slot.player) { this.stats.assists++; this.addScore(40, 'Assist', 'assist'); this.sp += 45; }
    }
    if (this.mode.tickets && tank.team >= 0 && !tank.noTicket) this.tickets[tank.team] = Math.max(0, this.tickets[tank.team] - (this.mode.killTickets || 25));
    // player kill
    if (killerSlot && killerSlot.player && tank.team !== 0) this.playerKill(tank, killer, kind, ammoRack, info);
    if (tank === this.player) this.onPlayerDeath(killer, info);
    // bot respawn
    if (tank.slot && !tank.slot.player && tank.slot.lives > 0 && this.mode.botRespawn !== false) tank.slot.respawnT = this.mode.respawnDelay || 14;
    if (this.mode.onKill) this.mode.onKill(tank, killer, killerSlot);
    audio.setIntensity(0.8);
  }

  playerKill(tank, killer, kind, ammoRack, info) {
    this.stats.kills++;
    profile.progressDaily('kills');
    this.killStreak++;
    this.lifeKills = (this.lifeKills || 0) + 1;
    const dist = info.dist || (this.player ? this.player.pos.distanceTo(tank.pos) : 0);
    let pts = 100;
    this.addScore(pts, `${tank.def.name} destroyed`, 'kill');
    this.sp += 110;
    audio.hitMarker('kill');
    const main = ammoRack ? 'AMMO RACK!' : tank.def.type === 'truck' ? 'TRUCK DESTROYED' : 'TARGET DESTROYED';
    this.hud.hitText(main, `${tank.name} · ${tank.def.name}${dist > 10 ? ` · ${Math.round(dist)} m` : ''}`, 'kill');
    this.slowmo = ammoRack ? 0.55 : 0.25;
    if (!this.firstBlood) { this.firstBlood = true; this.medal('first_blood'); }
    this.recentKills.push(this.time);
    this.recentKills = this.recentKills.filter((t) => this.time - t < 20);
    if (this.recentKills.filter((t) => this.time - t < 12).length === 2) this.medal('double_kill');
    if (this.recentKills.length === 3) this.medal('triple_kill');
    if (this.lifeKills === 5) this.medal('rampage');
    if (ammoRack) { this.medal('ammo_rack'); this.stats.racks++; profile.progressDaily('racks'); }
    if (dist > 250 && kind === 'gun') this.medal('sniper');
    if (dist > 150 && kind === 'gun') { this.stats.longShots++; profile.progressDaily('longshots'); }
    if (dist < 20 && kind === 'gun') this.medal('point_blank');
    if (info.shell === 'HE' && kind === 'gun') { this.stats.heKills++; profile.progressDaily('he'); }
    if (kind === 'arty') { this.medal('arty_kill'); this.stats.supportKills++; profile.progressDaily('support'); }
    if (kind === 'air') { this.medal('bomber'); this.stats.supportKills++; profile.progressDaily('support'); }
    if (this.player && tank.def.br > this.player.def.br + 0.4) this.medal('giant_slayer');
    // defender
    for (const z of this.zones) if (z.owner === 0 && Math.hypot(tank.pos.x - z.x, tank.pos.z - z.z) < z.r + 3) { this.medal('defender'); this.addScore(30, 'Zone defended', 'cap'); break; }
    // kill streak rewards
    if (this.killStreak === 3) { this.freeStrikes.arty++; this.hud.announce('KILL STREAK!', 'Free artillery barrage unlocked [Q]', '#ffd34d'); }
    if (this.killStreak === 5) { this.freeStrikes.air++; this.hud.announce('UNSTOPPABLE!', 'Free air strike unlocked [E]', '#ffd34d'); }
  }

  onPlayerDeath(killer, info) {
    this.stats.deaths++;
    this.stats.firstLifeOnly = false;
    this.killStreak = 0;
    this.state = 'dead';
    this.deadT = 0;
    this.camCtl.mode = 'orbit';
    this.camCtl.focus = killer && killer.alive !== false && killer.pos ? killer : this.player;
    this.camCtl.orbitDist = 14;
    this.camCtl.orbitT = 0;
    this.hud.setMode('dead');
    this.app.screens.showDeploy(false); this.app.deployPending = false;
    const kn = killer && killer.slot ? killer.slot.name : 'the enemy';
    this.hud.announce('YOU WERE DESTROYED', killer ? `by ${kn} (${killer.def.name})` : 'Your crew is out of action', '#ff7a6b', 3.2);
    audio.stopEngine();
    input.mouse.left = false;
  }

  onPlaneDestroyed(plane, src, crashed) {
    const srcSlot = src ? (src.slot || src.ownerSlot) : null;
    if (srcSlot && srcSlot.team !== plane.team) {
      srcSlot.kills++; srcSlot.score += 120;
      if (srcSlot.player) {
        this.stats.planeKills++; this.addScore(120, 'Aircraft shot down', 'kill'); this.sp += 90; this.medal('air_ace');
        this.hud.hitText('AIRCRAFT DESTROYED', plane.def.name, 'kill'); audio.hitMarker('kill');
      }
      this.hud.killfeed({ name: srcSlot.name, team: srcSlot.team, isPlayer: srcSlot.player }, { name: plane.name, team: plane.team, isPlayer: plane.isPlayer, def: plane.def }, 'air');
    }
    if (this.mode.onPlaneDown) this.mode.onPlaneDown(plane, src);
    if (plane === this.controlled) { this.hud.announce('AIRCRAFT LOST', crashed ? 'You crashed!' : 'Shot down', '#ff7a6b'); this.planeExitT = 2.2; }
  }
  onPlaneCrashed(plane) { if (plane === this.controlled && !this.planeExitT) this.planeExitT = 2.0; }

  onBuildingDestroyed(o, src) {
    this.effects.buildingDust(new THREE.Vector3(o.x, o.y0 + 1, o.z), Math.max(o.hw, o.hd));
    audio.crumble(new THREE.Vector3(o.x, o.y0, o.z));
    if (src && (src === this.player || src.ownerPlayer)) { this.stats.buildings++; this.addScore(5, 'Building flattened', ''); }
  }
  onTreeKnocked(t, tank) {
    if (this.cameraNear(tank.pos, 80)) {
      if (!t.bush) audio.wood(tank.pos);
      const st = this.world.biome.trees[t.style];
      this.effects.leaves(new THREE.Vector3(t.x, t.y, t.z), st ? st.colors[0] : 0x5aa43e);
    }
    if (tank === this.player && !t.bush) { this.stats.trees++; if (this.stats.trees === 12) this.medal('ram'); }
  }
  onPropBroken(p, tank) {
    if (this.cameraNear(tank.pos, 80)) {
      const col = { fence: 0x9a6b3f, crate: 0xa8743f, barrel: 0xb5483a, hay: 0xe8c55a }[p.kind] || 0x8a5a32;
      this.effects.splinters(new THREE.Vector3(p.x, p.y, p.z), col);
      audio.wood(new THREE.Vector3(p.x, p.y, p.z));
      if (p.kind === 'barrel' && Math.random() < 0.5) { this.effects.explosion(new THREE.Vector3(p.x, p.y + 0.5, p.z), 0.6); audio.explosion(new THREE.Vector3(p.x, p.y, p.z), 0.5); }
    }
  }

  // ===================================================================== helpers
  cameraNear(pos, d) { const c = this.camera.position; const dx = c.x - pos.x, dz = c.z - pos.z; return dx * dx + dz * dz < d * d; }
  shake(a) { this.camCtl.shake(a); }
  project(v) {
    _v3.copy(v).project(this.camera);
    if (_v3.z > 1) return null;
    const w = this.app.width, h = this.app.height;
    return { x: (_v3.x * 0.5 + 0.5) * w, y: (-_v3.y * 0.5 + 0.5) * h };
  }
  smokeBlocks(a, b) {
    for (const s of this.smokes) {
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
      const l2 = dx * dx + dy * dy + dz * dz;
      const t = clamp(((s.x - a.x) * dx + (s.y - a.y) * dy + (s.z - a.z) * dz) / l2, 0, 1);
      const qx = a.x + dx * t - s.x, qy = a.y + dy * t - s.y, qz = a.z + dz * t - s.z;
      if (qx * qx + qy * qy + qz * qz < s.r * s.r) return true;
    }
    return false;
  }

  // aim raycast from the camera
  aimRay() {
    const cam = this.camera;
    const dir = this.camCtl.dir(_v);
    const o = cam.position;
    const maxD = 900;
    const ex = o.x + dir.x * maxD, ey = o.y + dir.y * maxD, ez = o.z + dir.z * maxD;
    let best = null;
    // tanks
    for (const t of this.tanks) {
      if (t === this.controlled || t.removed) continue;
      const c = t.pos;
      const cy = c.y + t.dims.H * 0.5;
      const rx = c.x - o.x, ry = cy - o.y, rz = c.z - o.z;
      const along = rx * dir.x + ry * dir.y + rz * dir.z;
      if (along < 0 || along > maxD) continue;
      const px = o.x + dir.x * along - c.x, py = o.y + dir.y * along - cy, pz = o.z + dir.z * along - c.z;
      if (px * px + py * py + pz * pz > (t.radius + 1.5) ** 2) continue;
      const h = this.ballistics.hitTank(t, o.x, o.y, o.z, ex - o.x, ey - o.y, ez - o.z);
      if (h && (!best || h.t < best.t)) best = { ...h, tank: t };
    }
    const maxT = best ? best.t : 1;
    const wh = this.world.segmentHit(o.x, o.y, o.z, o.x + (ex - o.x) * maxT, o.y + (ey - o.y) * maxT, o.z + (ez - o.z) * maxT, { step: 3 });
    if (wh) return { point: wh.point, dist: wh.t * maxT * maxD, world: true };
    if (best) return { point: new THREE.Vector3(o.x + (ex - o.x) * best.t, o.y + (ey - o.y) * best.t, o.z + (ez - o.z) * best.t), tank: best.tank, hit: best, dist: best.t * maxD };
    return { point: new THREE.Vector3(ex, ey, ez), dist: maxD, none: true };
  }

  // ===================================================================== update
  update(rawDt) {
    let dt = Math.min(rawDt, 0.05);
    if (this.slowmo > 0) { this.slowmo -= rawDt; this.timeScale = damp(this.timeScale, 0.35, 20, rawDt); }
    else this.timeScale = damp(this.timeScale, this.ended ? 0.4 : 1, 6, rawDt);
    dt *= this.timeScale;
    this.time += dt;

    if (this.state === 'intro') {
      this.introT += rawDt;
      if (this.camCtl.mode !== 'intro' || this.introT > 3.4) { this.state = 'play'; this.camCtl.mode = 'third'; if (this.mode.onStart) this.mode.onStart(); }
    }
    this.handleInput(rawDt);

    // AI & entities
    for (const t of this.tanks) if (t.ai && t.alive) t.ai.update(dt);
    for (const t of this.tanks) if (!t.removed) t.update(dt);
    this.collideTanks(dt);
    for (const p of this.planes) { if (p.ai) p.ai.update(dt); p.update(dt); }
    this.planes = this.planes.filter((p) => { if (!p.alive && (p.crashed || p.exited) && p !== this.controlled) { if (!p.removeT) p.removeT = 4; p.removeT -= dt; if (p.removeT <= 0) { p.removeFromScene(); return false; } } return true; });
    this.ballistics.update(dt);
    this.updateArty(dt);
    this.updateSmokes(dt);
    this.updateZones(dt);
    this.updateSlots(dt);
    this.mode.update(dt);
    this.updateSpotting(dt);
    for (const k in this.abilityCd) this.abilityCd[k] = Math.max(0, this.abilityCd[k] - dt);
    this.updateEnemySupport(dt);

    // camera
    const target = this.controlled && (this.controlled.alive || this.controlled.kind === 'tank') ? this.controlled : this.player;
    this.camCtl.update(rawDt, target);
    this.world.update(dt, this.camera.position);
    this.world.followShadow(this.camera.position.x * 0.5 + (target ? target.pos.x : 0) * 0.5, this.camera.position.z * 0.5 + (target ? target.pos.z : 0) * 0.5);
    this.effects.update(dt);
    this.hitcam.update(rawDt);
    if (this.hitcamHideT > 0) { this.hitcamHideT -= rawDt; if (this.hitcamHideT <= 0) this.hud.showHitcam(false); }

    this.updateAim(rawDt);
    // audio listener
    audio.listener.x = this.camera.position.x; audio.listener.y = this.camera.position.y; audio.listener.z = this.camera.position.z;
    audio.listener.yaw = -this.camCtl.yaw + Math.PI;
    const p = this.player;
    if (p && p.alive && this.controlled === p) audio.setEngine(p.engineRpm, p.speed, true);
    else audio.setEngine(0, 0, false);

    this.hud.update(rawDt, this);
    if (this.state === 'dead') this.updateDead(rawDt);
    if (this.planeExitT > 0) { this.planeExitT -= rawDt; if (this.planeExitT <= 0) this.exitPlane(); }
    if (this.ended) {
      this.endT += rawDt;
      if (this.endT > 4.2 && !this.resultsShown) { this.resultsShown = true; this.app.endBattle(this.buildResults()); }
    }
  }

  collideTanks(dt) {
    const T = this.tanks;
    for (let i = 0; i < T.length; i++) {
      const a = T[i]; if (a.removed) continue;
      for (let j = i + 1; j < T.length; j++) {
        const b = T[j]; if (b.removed) continue;
        const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
        const rr = (Math.max(a.dims.W, a.dims.L * 0.75) + Math.max(b.dims.W, b.dims.L * 0.75)) * 0.5;
        const d2 = dx * dx + dz * dz;
        if (!(d2 < rr * rr) || d2 < 1e-4) continue;
        const d = Math.sqrt(d2);
        const push = rr - d;
        const ma = a.static ? 1e6 : a.def.type === 'heavy' || a.def.type === 'boss' ? 3 : 1.5;
        const mb = b.static ? 1e6 : b.def.type === 'heavy' || b.def.type === 'boss' ? 3 : 1.5;
        const fa = mb / (ma + mb), fb = ma / (ma + mb);
        const nx = dx / d, nz = dz / d;
        a.pos.x -= nx * push * fa; a.pos.z -= nz * push * fa;
        b.pos.x += nx * push * fb; b.pos.z += nz * push * fb;
        const rel = (a.vel.x - b.vel.x) * nx + (a.vel.z - b.vel.z) * nz;
        if (rel > 6 && a.alive && b.alive) {
          // ramming
          const dmg = (rel - 5) * 12;
          for (const [t, o] of [[a, b], [b, a]]) {
            const tr = Math.random() < 0.5 ? t.modules.trackL : t.modules.trackR;
            if (tr && t.def.type !== 'boss') tr.hp = Math.max(0, tr.hp - dmg * (o.def.type === 'heavy' ? 1.5 : 1));
            if (t.isPlayer) { this.shake(0.5); this.hud.toast('💥 RAM!', 'warn', 1); }
          }
          audio.thud(a.pos, 0.9);
          if (a.def.type === 'truck' && b.team !== a.team) a.damageCrew(a.crew[0], 999, b, 'ram');
          if (b.def.type === 'truck' && a.team !== b.team) b.damageCrew(b.crew[0], 999, a, 'ram');
        }
        if (rel > 0) { a.speed *= 0.7; b.speed *= 0.7; }
      }
    }
  }

  updateSlots(dt) {
    for (const s of this.slots) {
      if (s.player || s.alive || s.respawnT <= 0) continue;
      s.respawnT -= dt;
      if (s.respawnT <= 0 && s.lives > 0 && !this.ended) {
        s.lives--;
        const defId = this.mode.respawnVehicle ? this.mode.respawnVehicle(s) : this.pickVehicle(this.mode.br || 2, null);
        const old = s.tank;
        if (old && old.alive === false) { old.removeFromScene(); old.removed = true; }
        const idx = Math.floor(Math.random() * 10);
        const t = this.spawnBot(s.team, defId, idx, { slot: s, skill: s.skill ?? this.mode.skill(s.team) });
        t.ai.objective = null;
      }
    }
    // clean up old wrecks (keep scene light)
    for (const t of this.tanks) {
      if (!t.alive && !t.removed && t.destroyedT > 90 && t !== this.player) { t.removeFromScene(); t.removed = true; }
    }
    if (this.tanks.length > 60) this.tanks = this.tanks.filter((t) => !t.removed || t === this.player);
  }

  updateSpotting(dt) {
    this.spotT -= dt;
    for (const t of this.tanks) if (t.spottedT > 0) { t.spottedT -= dt; if (t.spottedT <= 0) t.spotted = false; }
    if (this.spotT > 0) return;
    this.spotT = 0.3;
    const me = this.controlled;
    if (!me || !me.alive) return;
    const eye = me.kind === 'tank' ? me.turretWorldPos(_v) : _v.copy(me.pos);
    eye.y += 0.8;
    for (const e of this.tanks) {
      if (!e.alive || e.team === 0 || e.removed) continue;
      const c = e.center(_v2);
      const d = c.distanceTo(eye);
      if (d > (me.kind === 'plane' ? 700 : 550)) continue;
      if (d < 40 || (this.world.lineOfSight(eye, c) && !this.smokeBlocks(eye, c) && (d < 160 || !this.world.foliageBetween(eye, c)))) { e.spotted = true; e.spottedT = 3; }
    }
  }

  // ===================================================================== input
  handleInput(dt) {
    const c = this.controlled;
    const playing = (this.state === 'play' || this.state === 'intro') && !this.ended && !this.app.paused;
    // scoreboard
    this.showScoreboard = input.down('Tab') && !this.app.paused;
    if (input.hit('Escape') && !this.app.paused) this.app.pause();
    if (!playing) return;
    const m = input.mouse;
    const tl = input.touch;
    const lookScale = this.camCtl.mode === 'sniper' ? 1 / (c && c.zoomLevels ? c.zoomLevels[Math.min(this.camCtl.zoomIdx, c.zoomLevels.length - 1)] : 2.5) * 1.4 : 1;
    // free-cursor fallback: keep turning while the cursor rests near a screen edge
    let edx = 0, edy = 0;
    if (input.fallback && !input.locked && !input.isTouch) {
      const ex = (m.x / this.app.width - 0.5) * 2, ey = (m.y / this.app.height - 0.5) * 2;
      const edge = (v) => Math.sign(v) * Math.max(0, Math.abs(v) - 0.75) / 0.25;
      edx = edge(ex) * 1100 * dt; edy = edge(ey) * 500 * dt;
    }
    if (this.camCtl.mode !== 'intro') this.camCtl.look2(m.dx + tl.look.dx + edx, m.dy + tl.look.dy + edy, lookScale);
    else if (Math.abs(m.dx) + Math.abs(m.dy) > 40) this.camCtl.mode = 'third';
    if (!c || !c.alive) return;

    if (c.kind === 'plane') { this.handlePlaneInput(c, dt); return; }
    // ---------------- tank driving
    let thr = (input.down('KeyW') || input.down('ArrowUp') ? 1 : 0) - (input.down('KeyS') || input.down('ArrowDown') ? 1 : 0) + tl.move.y;
    let steer = (input.down('KeyD') || input.down('ArrowRight') ? 1 : 0) - (input.down('KeyA') || input.down('ArrowLeft') ? 1 : 0) + tl.move.x;
    c.input.throttle = clamp(thr, -1, 1);
    c.input.steer = clamp(steer, -1, 1);
    c.input.brake = input.down('Space');
    if (this.mode.lockPlayer) { c.input.throttle = 0; c.input.steer = 0; }
    // ---------------- weapons
    const fireHeld = ((m.left || m.leftPressed) && (input.locked || input.fallback)) || tl.fire || (input.isTouch && tl.fire);
    c.input.fire = fireHeld && !this.artyAiming && !this.mode.noFire;
    // ammo select
    for (let i = 0; i < 4; i++) if (input.hit('Digit' + (i + 1)) && c.shells[i]) {
      if (c.ammo[i] > 0) { c.nextShellIdx = i; this.hud.toast(`${SHELLS[c.shells[i].type].long} selected`, 'info', 1.2); audio.click(); if (c.reload <= 0) c.reload = c.reloadBase * 0.5; }
      if (this.mode.onAmmoSwitch) this.mode.onAmmoSwitch(i);
    }
    if (input.hit('KeyAmmoCycle')) { let i = c.nextShellIdx; for (let k = 0; k < c.shells.length; k++) { i = (i + 1) % c.shells.length; if (c.ammo[i] > 0) break; } c.nextShellIdx = i; this.hud.toast(`${SHELLS[c.shells[i].type].long} selected`, 'info', 1.2); if (this.mode.onAmmoSwitch) this.mode.onAmmoSwitch(i); }
    // zoom
    if (input.hit('ShiftLeft') || input.hit('ShiftRight') || (m.rightPressed && !this.artyAiming) || input.hit('KeyZoomToggle')) {
      if (this.camCtl.mode === 'sniper') { this.camCtl.setMode('third'); }
      else if (this.camCtl.mode === 'third') { this.camCtl.setMode('sniper'); if (this.mode.onZoom) this.mode.onZoom(); }
      audio.click();
    }
    if (m.wheel) {
      if (this.camCtl.mode === 'sniper') this.camCtl.zoomIdx = clamp(this.camCtl.zoomIdx - Math.sign(m.wheel), 0, c.zoomLevels.length - 1);
      else this.camCtl.distTarget = clamp(this.camCtl.distTarget + m.wheel * 1.5, 7, 24);
    }
    // repair
    if (input.hit('KeyF')) {
      if (c.repairing > 0) { c.cancelRepair(); this.hud.toast('Repair cancelled', 'info'); }
      else if (c.needsRepair()) { c.startRepair(); this.stats.repairs++; this.hud.toast(`🔧 Repairing... (${Math.round(c.repairTime)}s, can't move or shoot)`, 'info'); if (this.mode.onRepair) this.mode.onRepair(); }
      else this.hud.toast('Nothing to repair', 'info', 1.2);
    }
    if (input.hit('KeyH')) audio.horn();
    if (input.hit('KeyG') || input.hit('KeyX')) this.deploySmoke(c);
    // abilities
    if (input.hit('KeyQ')) this.tryArty();
    if (input.hit('KeyE')) this.tryAirStrike();
    if (this.artyAiming) this.updateArtyAim();
  }

  handlePlaneInput(p, dt) {
    const m = input.mouse;
    p.desired.copy(this.camCtl.dir(_v));
    p.input.fire = ((m.left || m.leftPressed) && (input.locked || input.fallback)) || input.touch.fire;
    p.input.rocket = m.right || input.down('KeyR');
    p.input.bomb = input.down('Space');
    p.input.throttleUp = input.down('KeyW') || input.touch.move.y > 0.5;
    p.input.throttleDown = input.down('KeyS') || input.touch.move.y < -0.5;
    p.input.yawBias = (input.down('KeyD') ? 1 : 0) - (input.down('KeyA') ? 1 : 0);
    if (input.hit('KeyJ') || p.fuel <= 0) { if (p.fuel <= 0) this.hud.toast('Out of fuel – returning to your tank', 'info'); this.exitPlane(); }
  }

  // ===================================================================== abilities
  canUse(k) { return (this.freeStrikes[k] > 0) || (this.sp >= ABILITIES[k].cost && this.abilityCd[k] <= 0); }
  spend(k) { if (this.freeStrikes[k] > 0) this.freeStrikes[k]--; else { this.sp -= ABILITIES[k].cost; } this.abilityCd[k] = 20; }

  tryArty() {
    if (this.artyAiming) { this.cancelArty(); return; }
    if (this.mode.noAbilities) return;
    if (!this.canUse('arty')) { this.hud.toast(`Need ${ABILITIES.arty.cost} SP for artillery (earn SP by capturing & fighting)`, 'info'); return; }
    this.artyAiming = true;
    this.hud.els.artyHint.classList.remove('hidden');
    if (!this.artyMarkerMesh) {
      const g = new THREE.RingGeometry(12.5, 14, 40); g.rotateX(-Math.PI / 2);
      this.artyMarkerMesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xff4a3d, transparent: true, opacity: 0.8, depthWrite: false }));
      this.artyMarkerMesh.renderOrder = 3;
      this.scene.add(this.artyMarkerMesh);
    }
    this.artyMarkerMesh.visible = true;
  }
  updateArtyAim() {
    const p = this.aimPoint || this.player.pos;
    const d = Math.hypot(p.x - this.player.pos.x, p.z - this.player.pos.z);
    this.artyMarkerMesh.position.set(p.x, this.world.groundAt(p.x, p.z) + 0.5, p.z);
    this.artyMarkerMesh.material.color.set(d < 25 ? 0xffd34d : 0xff4a3d);
    if (input.mouse.leftPressed || input.touch.fire) {
      this.spend('arty');
      this.artyStrikes.push({ x: p.x, z: p.z, delay: 2.6, shots: 12, t: 0, team: 0, owner: this.player });
      this.hud.toast('💣 Barrage incoming!', 'good');
      this.artyMarker = { x: p.x, z: p.z };
      this.cancelArty(true);
      if (this.mode.onArty) this.mode.onArty();
    }
    if (input.mouse.rightPressed) this.cancelArty();
  }
  cancelArty(keepMarker = false) {
    this.artyAiming = false;
    this.hud.els.artyHint.classList.add('hidden');
    if (this.artyMarkerMesh && !keepMarker) this.artyMarkerMesh.visible = false;
  }
  updateArty(dt) {
    for (let i = this.artyStrikes.length - 1; i >= 0; i--) {
      const a = this.artyStrikes[i];
      a.delay -= dt;
      if (a.delay > 0) {
        if (a.team === 1 && this.player && this.player.alive && Math.random() < dt * 2) { /* warning flicker */ }
        continue;
      }
      a.t -= dt;
      if (a.t <= 0 && a.shots > 0) {
        a.t = 0.28 + Math.random() * 0.2;
        a.shots--;
        const r = Math.sqrt(Math.random()) * 14, ang = Math.random() * Math.PI * 2;
        const x = a.x + Math.cos(ang) * r, z = a.z + Math.sin(ang) * r;
        const y = this.world.groundAt(x, z) + 140;
        this.ballistics.spawn({ x, y, z, vx: rand(-4, 4), vy: -230, vz: rand(-4, 4), owner: a.owner, team: a.team, type: 'HE', st: SHELLS.HE, shell: { pen: 45, vel: 230 }, caliber: 155, kind: 'arty', byPlayer: a.owner === this.player });
        if (Math.random() < 0.4) audio.shellFly(new THREE.Vector3(x, y - 120, z));
      }
      if (a.shots <= 0) { this.artyStrikes.splice(i, 1); if (a.team === 0) { this.artyMarker = null; if (this.artyMarkerMesh) this.artyMarkerMesh.visible = false; } }
    }
  }

  deploySmoke(t) {
    t.smokeCharges = t.smokeCharges ?? 2;
    if (t.smokeCharges <= 0) { this.hud.toast('No smoke grenades left', 'info', 1.2); return; }
    t.smokeCharges--;
    const f = t.forward(new THREE.Vector3());
    const p = t.pos.clone().addScaledVector(f, 9);
    this.effects.smokeScreen(p);
    this.smokes.push({ x: p.x, y: p.y + 2, z: p.z, r: 9, t: 14 });
    audio.whoosh(p);
    this.hud.toast(`💨 Smoke screen (${t.smokeCharges} left)`, 'info', 1.4);
  }
  updateSmokes(dt) { this.smokes = this.smokes.filter((s) => (s.t -= dt) > 0); }

  tryAirStrike() {
    if (this.mode.noAbilities) return;
    if (!this.canUse('air')) { this.hud.toast(`Need ${ABILITIES.air.cost} SP for an air strike`, 'info'); return; }
    if (this.controlled !== this.player || !this.player.alive) return;
    this.spend('air');
    this.enterPlane(profile.bestPlane(this.cfg.nation));
  }
  enterPlane(def, opts = {}) {
    const base = this.player ? this.player.pos : { x: 0, z: -200 };
    const yaw = opts.yaw ?? 0;
    const p = new Plane(this, def, 0, { player: true, x: base.x + (opts.dx ?? -Math.sin(yaw) * 120), y: (opts.y ?? 150), z: base.z + (opts.dz ?? -Math.cos(yaw) * 120), yaw, name: 'You', fuel: opts.fuel ?? 75 });
    p.fuelMax = p.fuel;
    p.ownerPlayer = true;
    p.ownerSlot = this.playerSlot;
    this.planes.push(p);
    if (this.player) { this.player.input.throttle = 0; this.player.input.steer = 0; this.player.input.fire = false; this.player.input.brake = true; }
    this.controlled = p;
    this.camCtl.mode = 'plane';
    this.camCtl.yaw = yaw; this.camCtl.pitch = -0.15;
    this.hud.setMode('plane');
    this.hud.announce('AIR STRIKE', 'Mouse to fly · LMB guns · RMB rockets · SPACE bombs · J return', '#9fdcff', 4);
    audio.stopEngine(); audio.startPlane();
    if (this.mode.onEnterPlane) this.mode.onEnterPlane(p);
    return p;
  }
  exitPlane() {
    const p = this.controlled;
    if (!p || p.kind !== 'plane') return;
    this.planeExitT = 0;
    audio.stopPlane();
    if (p.alive) { p.alive = false; p.exited = true; p.model.root.visible = false; }
    if (this.mode.onExitPlane && this.mode.onExitPlane(p)) return;
    if (this.player && this.player.alive) {
      this.controlled = this.player;
      this.camCtl.mode = 'third';
      this.camCtl.yaw = this.player.yaw;
      this.hud.setMode('tank');
      this.player.input.brake = false;
      audio.startEngine();
    } else if (this.player) {
      this.controlled = this.player;
      this.onPlayerDeath(null, {});
    }
  }

  // enemy team support: artillery on campers + bomber runs
  updateEnemySupport(dt) {
    if (this.mode.noEnemySupport || this.state !== 'play') return;
    this.enemySP += dt * 2.2;
    const p = this.player;
    if (!p || !p.alive || this.controlled !== p) return;
    p.stillT = Math.abs(p.speed) < 0.5 ? (p.stillT || 0) + dt : 0;
    if (this.enemySP > 260 && p.stillT > 14 && Math.random() < dt * 0.15) {
      this.enemySP -= 260;
      this.artyStrikes.push({ x: p.pos.x + rand(-6, 6), z: p.pos.z + rand(-6, 6), delay: 4, shots: 9, t: 0, team: 1, owner: null });
      this.hud.announce('⚠ ENEMY ARTILLERY', 'Move! You have been spotted.', '#ff7a6b', 3);
      audio.warning();
    }
    if (this.enemySP > 420 && this.time > 90 && Math.random() < dt * 0.05) {
      this.enemySP -= 420;
      const allies = this.tanks.filter((t) => t.team === 0 && t.alive && !t.removed);
      const tgt = pick(allies) || p;
      this.spawnBomber(1, tgt);
      this.hud.announce('⚠ ENEMY AIRCRAFT', 'Bombers inbound – anti-air, open fire!', '#ff7a6b', 3);
      audio.warning();
    }
  }

  // ===================================================================== aim
  updateAim(dt) {
    const c = this.controlled;
    this.gunMarkerScreen = null; this.leadScreen = null;
    if (!c || !c.alive || c.kind !== 'tank' || this.state === 'dead') return;
    const freeLook = input.down('KeyC');
    const ray = this.aimRay();
    this.aimPoint = ray.point;
    if (!freeLook) c.aimPoint.copy(ray.point);
    const info = { dist: c.pos.distanceTo(ray.point), penColor: null, penText: '' };
    if (ray.tank && ray.tank.team !== c.team && ray.tank.alive) {
      const a = this.ballistics.armorAt(ray.tank, ray.hit, c);
      if (a) {
        const sh = c.shells[c.nextShellIdx] || c.shells[0];
        const st = SHELLS[sh.type];
        const isHE = sh.type === 'HE';
        let pen = sh.pen * (isHE ? 1 : 1 - st.decay * info.dist / 1000);
        const ricRisk = !isHE && a.angle > st.ric - 6 && (c.def.caliber < a.thick * 2.8);
        if (a.gun) { info.penColor = 'y'; info.penText = 'BARREL'; }
        else if (pen >= a.eff * 1.12 && !ricRisk) info.penColor = 'g';
        else if (pen >= a.eff * 0.85) info.penColor = 'y';
        else info.penColor = 'r';
        if (!a.gun) info.penText = `${Math.round(pen)} / ${Math.round(a.eff)} mm`;
      }
      // lead indicator for moving targets
      const e = ray.tank;
      if (e.vel.lengthSq() > 1) {
        const tof = info.dist / c.muzzleVel;
        const lp = e.center(_v2).addScaledVector(e.vel, tof);
        this.leadScreen = this.project(lp);
      }
    }
    if (!ray.tank) {
      // aircraft lead marker (anti-air help)
      const cd = this.camCtl.dir(new THREE.Vector3());
      let best = null, bestA = 0.14;
      for (const p of this.planes) {
        if (!p.alive || p.team === c.team) continue;
        const to = p.pos.clone().sub(this.camera.position);
        const d = to.length();
        if (d > 700) continue;
        const a = Math.acos(clamp(to.dot(cd) / d, -1, 1));
        if (a < bestA) { bestA = a; best = p; }
      }
      if (best) {
        const tof = best.pos.distanceTo(c.pos) / c.muzzleVel;
        this.leadScreen = this.project(best.pos.clone().addScaledVector(best.vel, tof));
        info.penText = 'AIM AT ◇ TO HIT';
        info.penColor = 'y';
      }
    }
    this.aimInfo = info;
    // gun marker: where the gun currently points (ballistic)
    const mz = c.muzzleWorld(_v);
    const gd = c.gunDir(_v2);
    const d = Math.min(info.dist, 800);
    const tof = d / c.muzzleVel;
    const gp = _v3.copy(mz).addScaledVector(gd, d); gp.y -= 0.5 * 9.81 * tof * tof;
    const s = this.project(gp);
    if (s) this.gunMarkerScreen = { x: s.x, y: s.y, ok: c.aimError() < 0.02 };
  }

  // ===================================================================== death / respawn
  updateDead(dt) {
    this.deadT += dt;
    if (this.deadT > 4 && !this.respawnShown && !this.ended) {
      this.respawnShown = true;
      this.app.showRespawn(this);
    }
  }
  availableVehicles() { return this.lineup.filter((id) => !this.used.has(id)); }
  respawn(defId, backup = false) {
    if (backup) this.backupUsed = true;
    if (this.player) { this.player.removeFromScene(); this.player.removed = true; }
    this.respawnShown = false;
    this.state = 'play';
    this.spawnPlayer(defId);
    audio.startEngine();
    if (this.mode.onRespawn) this.mode.onRespawn();
  }
  spectate() {
    const allies = this.tanks.filter((t) => t.team === 0 && t.alive && !t.removed);
    this.camCtl.mode = 'orbit';
    this.camCtl.focus = pick(allies) || this.player;
    this.camCtl.orbitDist = 18;
  }

  // ===================================================================== end
  endBattle(winner, reason = '') {
    if (this.ended) return;
    this.ended = true;
    this.winner = winner;
    this.endReason = reason;
    this.endT = 0;
    const win = winner === 0;
    this.hud.announce(win ? 'VICTORY!' : 'DEFEAT', reason, win ? '#ffd34d' : '#ff7a6b', 5);
    audio.fanfare(win);
    audio.setMusic('off');
    if (this.player && this.player.alive && win && this.stats.deaths === 0 && !this.mode.noSurvivor) this.medal('survivor');
    // MVP
    const best = this.slots.slice().sort((a, b) => b.score - a.score)[0];
    if (best && best.player && this.stats.score > 150) this.medal('top_gun');
    this.cancelArty();
    input.mouse.left = false;
  }

  buildResults(left = false) {
    const win = !left && this.winner === 0;
    const st = this.stats;
    const ranks = this.lineup.map((id) => VEHICLES[id]?.rank || 1);
    const maxRank = Math.max(1, ...ranks);
    const mult = 1 + (maxRank - 1) * 0.5;
    const base = left ? 0.4 : win ? 1 : 0.6;
    let medalCr = 0;
    for (const [id, n] of Object.entries(st.medals)) medalCr += (MEDALS[id]?.cr || 0) * n;
    const booster = profile.d.booster > 0 ? 2 : 1;
    const score = st.score;
    const res = {
      win, left, mode: this.cfg.mode, opId: this.cfg.opId, map: this.map.name,
      stats: { ...st }, time: this.time,
      credits: Math.round((500 + score * 4.5) * base * mult + medalCr + (win ? 400 * mult : 0)),
      rp: Math.round((280 + score * 2.6) * base * mult * booster),
      xp: Math.round(150 + score * 1.1 * (win ? 1.2 : 1)),
      booster: booster > 1,
      lineup: this.lineup.slice(),
      stars: 0, waves: this.mode.wave || 0,
      reason: this.endReason,
    };
    if (this.mode.stars && win) res.stars = this.mode.stars(res);
    return res;
  }

  dispose() {
    audio.stopEngine(); audio.stopPlane();
    this.ballistics.clear();
    this.scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach((m) => { if (m.map && !m.map.userData?.shared) { /* shared textures kept */ } m.dispose(); }); }
    });
    this.scene.clear();
    this.hitcam.active = false; this.hitcam.clear();
  }
}
