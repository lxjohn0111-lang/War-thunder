// ---------------------------------------------------------------------------
// Tank: physics, gun handling, crew & module damage model
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { buildTank } from './models.js';
import { SHELLS } from './data.js';
import { clamp, lerp, angleDiff, approach, approachAngle, wrapAngle, DEG, rand, damp } from './utils.js';
import { audio } from './audio.js';
import { toon } from './toon.js';

const G = 9.81;
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();

export const MODULE_INFO = {
  engine: { name: 'Engine', hp: 130 },
  transmission: { name: 'Transmission', hp: 100 },
  fuel: { name: 'Fuel Tank', hp: 80 },
  ammo: { name: 'Ammo Rack', hp: 70 },
  breech: { name: 'Breech', hp: 140 },
  drive: { name: 'Turret Drive', hp: 90 },
  barrel: { name: 'Barrel', hp: 70 },
  trackL: { name: 'Left Track', hp: 70 },
  trackR: { name: 'Right Track', hp: 70 },
};
export const CREW_NAMES = { driver: 'Driver', gunner: 'Gunner', commander: 'Commander', loader: 'Loader', radio: 'Machine Gunner' };

let uid = 1;

export class Tank {
  constructor(game, def, team, opts = {}) {
    this.id = uid++;
    this.game = game;
    this.def = def;
    this.team = team;
    this.isPlayer = !!opts.player;
    this.name = opts.name || def.name;
    this.kind = 'tank';
    this.mods = opts.mods || {};
    this.ai = null;
    this.static = def.speed === 0;
    this.model = buildTank(def, { camo: opts.camo, number: opts.number, teamColor: team === 0 ? 0x3fa9ff : 0xff4a3d });
    game.scene.add(this.model.root);
    const d = this.model.dims;
    this.dims = d;
    this.radius = Math.max(d.W, d.L) * 0.5;
    this.colR = d.W * 0.52;

    // ---------------- kinematics
    this.pos = new THREE.Vector3(opts.x || 0, 0, opts.z || 0);
    this.yaw = opts.yaw || 0;
    this.speed = 0; this.yawRate = 0;
    this.pitch = 0; this.roll = 0; this.pitchVel = 0; this.rollVel = 0; this.kick = 0;
    this.pos.y = game.world.driveHeight(this.pos.x, this.pos.z);
    this.vel = new THREE.Vector3();
    this.turretYaw = 0; this.gunPitch = 0;
    this.aimPoint = new THREE.Vector3(this.pos.x + Math.sin(this.yaw) * 100, this.pos.y + 2, this.pos.z + Math.cos(this.yaw) * 100);
    this.input = { throttle: 0, steer: 0, fire: false, brake: false };
    this.trackOffset = [0, 0];
    this.wheelSpin = 0;
    this.trackMarkDist = 0;

    // ---------------- stats w/ mods
    const engineMul = this.mods.engine ? 1.14 : 1;
    this.maxFwd = Math.max(0.1, (def.speed / 3.6) * 1.12 * engineMul);
    this.maxRev = this.maxFwd * (def.revFrac || 0.4);
    this.accel = def.accel * engineMul;
    this.turnRate = (def.turn || 40) * DEG;
    this.trav = (def.trav || 20) * DEG * (this.mods.turret ? 1.3 : 1) * (this.isPlayer ? 1.25 : 1);
    this.elevSpeed = (def.elevSpeed || 10) * DEG * (this.isPlayer ? 1.3 : 1);
    this.reloadBase = def.reload * (this.mods.loader ? 0.85 : 1);
    this.repairTime = 9 * (this.mods.parts ? 0.6 : 1);
    this.armorMul = this.mods.armor ? 1.12 : 1;
    this.zoomLevels = this.mods.optics ? [2.5, 4.5, 7] : [2.5, 4.5];

    // ---------------- ammo
    this.shells = def.shells.filter((s) => !s.special || this.mods.shell || opts.allSpecial);
    this.ammo = this.shells.map((s, i) => {
      const n = def.auto ? 999 : i === 0 ? Math.round(def.ammo * 0.6) : Math.round(def.ammo * (s.special ? 0.2 : 0.35));
      return n;
    });
    this.ammoMax = this.ammo.slice();
    this.shellIdx = 0; this.nextShellIdx = 0;
    this.reload = this.isPlayer ? 0.5 : rand(0.5, 2);
    this.mag = def.auto ? def.auto.mag : 1;
    this.autoTimer = 0;

    // ---------------- crew & modules
    this.buildDamageModel(opts.crewHp || def.crewHp || 100);

    // ---------------- state
    this.alive = true;
    this.burning = 0;
    this.repairing = 0;
    this.repairCooldown = 0;
    this.smokeTimer = 0;
    this.spotted = false; this.spottedT = 0;
    this.lastHit = null; this.damagers = new Map();
    this.kills = 0; this.assists = 0; this.score = 0; this.caps = 0;
    this.lifeKills = 0;
    this.killTimes = [];
    this.hitFlash = 0;
    this.destroyedT = 0;
    this.respawnT = 0;
    this.capturing = null;
    this.engineRpm = 0;
    this.horn = 0;
    this.sinceFire = 99;
    this.bounces = 0;
    this.updateModelTransform(0);
  }

  get pen() { return this.shells[this.shellIdx]; }
  get shellType() { return SHELLS[this.shells[this.shellIdx]?.type || 'AP']; }

  buildDamageModel(crewHp) {
    const d = this.model.dims, def = this.def;
    const t = def.m.turret || { type: 'none' };
    const hasTurret = t.type !== 'none';
    const hb = d.hullBottom, hh = def.m.hullH, L = d.L, hw = d.hullW;
    const mid = hb + hh * 0.5;
    const tY = d.turretY, tZ = d.turretZ;
    const tH = t.H || 1, tL = t.L || 2, tW = t.W || 2;
    const crewMul = this.isPlayer ? 1.3 : 1;
    const hp = crewHp * crewMul;
    const crew = [];
    const add = (role, x, y, z, turret = false) => crew.push({ role, hp, max: hp, alive: true, x, y, z, r: 0.42, turret, station: role });
    if (def.type === 'truck') add('driver', -0.5, 1.3, 1.8);
    else if (def.type === 'atgun') { add('gunner', -0.4, 0.6, -0.2, true); add('loader', 0.5, 0.6, -0.4, true); }
    else if (def.type === 'bunker') { add('gunner', -0.8, 1.2, 1.2); add('loader', 0.8, 1.2, 1.0); add('commander', 0, 1.2, -0.5); }
    else {
      add('driver', -hw * 0.25, mid, L / 2 - 1.05);
      const crewN = def.crew;
      if (crewN >= 5) add('radio', hw * 0.25, mid, L / 2 - 1.05);
      if (hasTurret) {
        const ty = tH * 0.35;
        add('gunner', -tW * 0.24, ty, 0.25, true);
        add('commander', -tW * 0.18, ty + 0.1, -tL * 0.25, true);
        if (crewN >= 4) add('loader', tW * 0.25, ty, -0.05, true);
        if (def.type === 'boss') { add('loader', tW * 0.3, ty, -tL * 0.3, true); add('gunner', 0.3, ty, 0.6, true); add('radio', 0, mid, L / 2 - 2.2); }
      } else {
        const c = def.m.casemate;
        const cy = d.hullTop + c.H * 0.3;
        add('gunner', -c.W * 0.22, cy, c.z + 0.2);
        add('commander', -c.W * 0.15, cy, c.z - c.L * 0.25);
        if (crewN >= 4) add('loader', c.W * 0.22, cy, c.z - 0.1);
      }
    }
    this.crew = crew;
    const mods = {};
    const M = (name, x, y, z, r, turret = false) => { mods[name] = { name, hp: MODULE_INFO[name].hp, max: MODULE_INFO[name].hp, x, y, z, r, turret }; };
    if (def.type === 'truck') {
      M('engine', 0, 1.0, 2.8, 0.7); M('fuel', 0.9, 0.7, 0.5, 0.4); M('ammo', 0, 1.6, -1.0, 1.1);
      M('trackL', -1.2, 0.5, 0, 0.5); M('trackR', 1.2, 0.5, 0, 0.5);
    } else if (def.type === 'atgun') {
      M('breech', 0, 0.85, 0.1, 0.35, true); M('barrel', 0, 0.85, 1.6, 0.2, true); M('ammo', 0.8, 0.4, -1.0, 0.4);
    } else if (def.type === 'bunker') {
      M('breech', 0, 1.3, 1.4, 0.4); M('barrel', 0, 1.3, 2.6, 0.2); M('ammo', 0, 1.0, -1.2, 0.8);
    } else {
      M('engine', 0, hb + hh * 0.45, -L / 2 + 1.15, 0.75);
      M('transmission', 0, hb + hh * 0.3, L / 2 - 0.5, 0.45);
      mods.fuelL = { ...{ name: 'fuel', hp: 80, max: 80 }, x: -hw * 0.33, y: mid, z: -L * 0.12, r: 0.4 };
      mods.fuelR = { ...{ name: 'fuel', hp: 80, max: 80 }, x: hw * 0.33, y: mid, z: -L * 0.12, r: 0.4 };
      M('ammo', hw * 0.28, hb + hh * 0.38, 0.15, 0.48);
      if (hasTurret && (t.type === 'box' || t.type === 'wedge')) mods.ammo2 = { name: 'ammo', hp: 70, max: 70, x: 0, y: tH * 0.45, z: -tL * 0.45, r: 0.4, turret: true };
      if (hasTurret) {
        M('breech', 0, d.gunY, d.mantletZ - 0.65, 0.36, true);
        M('drive', 0, 0.12, 0, 0.5, true);
      } else {
        M('breech', 0, d.gunY, d.mantletZ - 0.65, 0.36);
      }
      M('barrel', 0, 0, 0, 0.1, true);
      M('trackL', -d.W / 2 + d.trackW / 2, d.hullBottom, 0, 0.5);
      M('trackR', d.W / 2 - d.trackW / 2, d.hullBottom, 0, 0.5);
    }
    this.modules = mods;
  }

  // ---------------------------------------------------------------- helpers
  aliveCrew() { return this.crew.filter((c) => c.alive).length; }
  crewRole(role) { return this.crew.find((c) => c.alive && c.station === role); }
  modOk(name) { const m = this.modules[name]; return !m || m.hp > 0; }
  modState(m) { return m.hp <= 0 ? 2 : m.hp < m.max * 0.6 ? 1 : 0; }
  get immobile() {
    if (this.static) return true;
    if (!this.modOk('engine') || !this.modOk('transmission') || !this.modOk('trackL') || !this.modOk('trackR')) return true;
    if (!this.crewRole('driver')) return true;
    return false;
  }
  get canFire() {
    if (!this.modOk('breech') || !this.modOk('barrel')) return false;
    if (!this.crewRole('gunner')) return false;
    if (this.repairing > 0) return false;
    return this.shells.length > 0;
  }
  get muzzleVel() { return (this.pen?.vel || 500); }

  turretWorldPos(out = new THREE.Vector3()) {
    return this.model.gunPivot.getWorldPosition(out);
  }
  muzzleWorld(out = new THREE.Vector3(), barrelIdx = 0) {
    const bx = this.model.barrels ? this.model.barrels[barrelIdx % this.model.barrels.length] : 0;
    out.set(bx, 0, this.model.muzzleZ);
    return this.model.recoil.localToWorld(out);
  }
  gunDir(out = new THREE.Vector3()) {
    this.model.gunPivot.getWorldQuaternion(_q);
    return out.set(0, 0, 1).applyQuaternion(_q);
  }
  forward(out = new THREE.Vector3()) { return out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  center(out = new THREE.Vector3()) { return out.set(this.pos.x, this.pos.y + this.dims.H * 0.55, this.pos.z); }

  // ---------------------------------------------------------------- update
  update(dt) {
    if (!this.alive) { this.updateWreck(dt); return; }
    const w = this.game.world;
    this.sinceFire += dt;
    this.hitFlash = Math.max(0, this.hitFlash - dt * 4);

    // crew substitution
    this.updateCrew(dt);

    // repairs / fire
    if (this.repairing > 0) {
      this.repairing -= dt;
      if (this.repairing <= 0) this.finishRepair();
    }
    if (this.burning > 0) {
      this.burning -= dt;
      this.fireTick = (this.fireTick || 0) + dt;
      if (this.fireTick > 1) {
        this.fireTick = 0;
        const alive = this.crew.filter((c) => c.alive);
        if (alive.length) { const c = alive[Math.floor(Math.random() * alive.length)]; this.damageCrew(c, 7, this.lastHit?.shooter, 'fire'); }
        if (this.alive && this.isPlayer) audio.fire(this.pos);
      }
      if (this.mods.fpe && this.burning > 0 && this.burnT !== undefined && this.burnT > 3) this.extinguish();
      this.burnT = (this.burnT || 0) + dt;
      this.game.effects.fireSmoke(_v.set(this.pos.x, this.pos.y + this.dims.hullTop, this.pos.z).addScaledVector(this.forward(_v2), -this.dims.L * 0.3), 1.0, true);
    }

    // ---------------- drive
    let throttle = this.input.throttle, steer = this.input.steer;
    if (this.immobile || this.repairing > 0) { throttle = 0; steer = 0; }
    const fwd = this.forward(_v);
    const n = w.normalAt(this.pos.x, this.pos.z, _v2);
    const slope = -(n.x * fwd.x + n.z * fwd.z); // >0 when facing uphill
    const engineF = this.modules.engine && this.modules.engine.hp < this.modules.engine.max * 0.6 ? 0.6 : 1;
    const water = w.waterDepth(this.pos.x, this.pos.z) > 0.4 && w.bridgeHeight(this.pos.x, this.pos.z) === null;
    let target = throttle > 0 ? throttle * this.maxFwd : throttle * this.maxRev;
    target *= engineF * (water ? 0.45 : 1);
    if (Math.sign(target) === Math.sign(this.speed) || this.speed === 0) target *= clamp(1 - slope * Math.sign(target || 1) * 1.8, 0.2, 1.15);
    if (Math.abs(steer) > 0.1 && Math.abs(throttle) > 0.1) target *= 0.85;
    let a;
    if (throttle === 0 || this.input.brake) a = this.input.brake ? 12 : 3.5;
    else if (Math.sign(target) !== Math.sign(this.speed) && Math.abs(this.speed) > 0.3) a = 10;
    else a = this.accel * engineF;
    this.speed = approach(this.speed, this.input.brake ? 0 : target, a * dt);
    // gravity on steep slopes
    if (!this.static && Math.abs(slope) > 0.42) this.speed -= slope * 6 * dt;
    // steering
    const speedFrac = Math.abs(this.speed) / this.maxFwd;
    const targetYawRate = -steer * this.turnRate * (1 - 0.35 * speedFrac) * engineF;
    this.yawRate = approach(this.yawRate, targetYawRate, this.turnRate * 4 * dt);
    this.yaw = wrapAngle(this.yaw + this.yawRate * dt);
    // integrate position
    const nx = this.pos.x + Math.sin(this.yaw) * this.speed * dt;
    const nz = this.pos.z + Math.cos(this.yaw) * this.speed * dt;
    const prevX = this.pos.x, prevZ = this.pos.z;
    this.pos.x = nx; this.pos.z = nz;
    this.collideWorld(dt);
    this.vel.set((this.pos.x - prevX) / dt, 0, (this.pos.z - prevZ) / dt);
    const groundY = w.driveHeight(this.pos.x, this.pos.z);
    this.pos.y = damp(this.pos.y, groundY, 20, dt);

    // ---------------- suspension (pitch / roll from terrain)
    const L = this.dims.L * 0.42, W = this.dims.W * 0.42;
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    const hf = w.driveHeight(this.pos.x + sy * L, this.pos.z + cy * L);
    const hbk = w.driveHeight(this.pos.x - sy * L, this.pos.z - cy * L);
    const hl = w.driveHeight(this.pos.x - cy * W, this.pos.z + sy * W);
    const hr = w.driveHeight(this.pos.x + cy * W, this.pos.z - sy * W);
    const tPitch = Math.atan2(hbk - hf, L * 2);
    const tRoll = Math.atan2(hl - hr, W * 2);
    const accelPitch = clamp((target - this.speed) * 0.006, -0.05, 0.05);
    // spring
    this.pitchVel += ((tPitch - accelPitch + this.kick) - this.pitch) * 60 * dt - this.pitchVel * 9 * dt;
    this.rollVel += (tRoll - this.roll) * 60 * dt - this.rollVel * 9 * dt;
    this.pitch += this.pitchVel * dt; this.roll += this.rollVel * dt;
    this.kick = damp(this.kick, 0, 6, dt);

    // ---------------- turret & gun
    this.aimGun(dt);

    // ---------------- weapons
    if (this.reload > 0) {
      const wasReloading = this.reload > 0;
      this.reload -= dt;
      if (this.reload <= 0 && wasReloading && this.isPlayer && !this.def.auto) audio.reloadDone();
    }
    if (this.def.auto) this.autoTimer -= dt;
    if (this.input.fire) this.tryFire();

    // ---------------- visuals
    this.updateModelTransform(dt);
    this.wheelSpin += (this.speed * dt) / 0.4;
    const turnDiff = this.yawRate * this.dims.W * 0.5;
    this.trackOffset[0] += (this.speed - turnDiff) * dt * 0.35;
    this.trackOffset[1] += (this.speed + turnDiff) * dt * 0.35;
    const mats = this.model.materials;
    if (mats.wheel && mats.wheel.userData.spin) mats.wheel.userData.spin.value = this.wheelSpin;
    if (this.model.tread[0]) { this.model.tread[0].offset.x = -this.trackOffset[0]; this.model.tread[1].offset.x = -this.trackOffset[1]; }
    if (mats.paint && mats.paint.emissive) mats.paint.emissive.setRGB(this.hitFlash * 0.8, this.hitFlash * 0.25, 0);
    if (this.model.antenna) {
      this.model.antenna.rotation.x = clamp(-(this.speed - (this._lastSpeed || 0)) * 0.6 - this.pitchVel * 0.3, -0.5, 0.5);
      this.model.antenna.rotation.z = clamp(this.yawRate * 0.3, -0.4, 0.4);
    }
    this._lastSpeed = this.speed;
    // dust & tracks
    const sp = Math.abs(this.speed) + Math.abs(this.yawRate) * 2;
    if (sp > 1.5) {
      const back = _v.set(-sy, 0, -cy);
      this.game.effects.dustTrail(this.pos.x + back.x * this.dims.L * 0.5, this.pos.y, this.pos.z + back.z * this.dims.L * 0.5, sp, this.vel.x, this.vel.z);
    }
    this.trackMarkDist += sp * dt;
    if (this.trackMarkDist > 1.0 && this.game.cameraNear(this.pos, 140)) {
      this.trackMarkDist = 0;
      const off = this.dims.W / 2 - this.dims.trackW / 2;
      for (const s of [-1, 1]) this.game.effects.trackMark(this.pos.x + cy * off * s, this.pos.z - sy * off * s, this.yaw, this.dims.trackW);
    }
    this.engineRpm = damp(this.engineRpm, clamp(Math.abs(throttle) * 0.7 + Math.abs(this.speed) / this.maxFwd * 0.3, 0.05, 1), 4, dt);
    if (!this.static && this.game.cameraNear(this.pos, 90)) {
      const ex = _v.set(this.pos.x - sy * this.dims.L * 0.5, this.pos.y + this.dims.hullTop + 0.2, this.pos.z - cy * this.dims.L * 0.5);
      this.game.effects.exhaust(ex.x, ex.y, ex.z, this.engineRpm);
    }
  }

  collideWorld(dt) {
    const w = this.game.world;
    if (this.static) return;
    const L = this.dims.L * 0.28;
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    let pushX = 0, pushZ = 0, hit = null;
    for (const s of [-1, 0, 1]) {
      const cx = this.pos.x + sy * L * s, cz = this.pos.z + cy * L * s;
      const res = w.resolveCircle(cx, cz, this.colR);
      if (res.hit) { pushX += res.x - cx; pushZ += res.z - cz; hit = res.hit; }
      else if (Math.abs(res.x - cx) > 0.001 || Math.abs(res.z - cz) > 0.001) { pushX += res.x - cx; pushZ += res.z - cz; }
    }
    if (hit || pushX || pushZ) {
      this.pos.x += pushX; this.pos.z += pushZ;
      if (hit) {
        const impact = Math.abs(this.speed);
        if (impact > 4) {
          if (this.isPlayer) { this.game.shake(0.3 + impact * 0.03); audio.thud(this.pos, 0.5); }
          // ram small buildings
          if (hit.type === 'building' && !hit.indestructible && impact > 6) {
            const mass = this.def.type === 'heavy' || this.def.type === 'boss' ? 2 : this.def.type === 'mbt' ? 1.6 : 1;
            if (this.game.world.damageObstacle(hit, impact * 22 * mass)) this.game.onBuildingDestroyed(hit, this);
            else this.game.effects.buildingDust(new THREE.Vector3(hit.x, hit.y0 + 1, hit.z), 2);
          }
          if (hit.type === 'small' && impact > 3) {
            if (this.game.world.damageObstacle(hit, 400)) this.game.effects.splinters(new THREE.Vector3(hit.x, hit.y0 + 0.5, hit.z), 0xc8b07a);
          }
        }
        this.speed *= Math.pow(0.02, dt);
      }
    }
    // trees & props
    const spd = Math.abs(this.speed);
    for (const t of w.treesNear(this.pos.x, this.pos.z)) {
      if (!t.alive) continue;
      const dx = t.x - this.pos.x, dz = t.z - this.pos.z;
      const rr = this.dims.L * 0.48 + t.r;
      if (dx * dx + dz * dz < rr * rr) {
        // only if roughly inside the hull footprint
        const lx = dx * cy - dz * sy, lz = dx * sy + dz * cy;
        if (Math.abs(lx) < this.dims.W * 0.5 + t.r && Math.abs(lz) < this.dims.L * 0.5 + t.r) {
          const dir = Math.sign(this.speed) || 1;
          w.knockTree(t, sy * dir + dx * 0.05, cy * dir + dz * 0.05);
          this.speed *= t.bush ? 0.97 : 0.86;
          this.game.onTreeKnocked(t, this);
        }
      }
    }
    for (const p of w.propsNear(this.pos.x, this.pos.z)) {
      if (!p.alive || p.solid) continue;
      const dx = p.x - this.pos.x, dz = p.z - this.pos.z;
      const rr = this.dims.L * 0.45 + p.r;
      if (dx * dx + dz * dz < rr * rr) {
        const lx = dx * cy - dz * sy, lz = dx * sy + dz * cy;
        if (Math.abs(lx) < this.dims.W * 0.5 + p.r && Math.abs(lz) < this.dims.L * 0.5 + p.r) {
          w.breakProp(p);
          this.game.onPropBroken(p, this);
          this.speed *= 0.96;
        }
      }
    }
  }

  // compute turret yaw/pitch targets for the current aimPoint
  aimGun(dt) {
    const piv = this.turretWorldPos(_v);
    const ap = this.aimPoint;
    const dx = ap.x - piv.x, dy = ap.y - piv.y, dz = ap.z - piv.z;
    const horiz = Math.hypot(dx, dz);
    const v = this.muzzleVel;
    // ballistic elevation (low arc)
    let el;
    const v2 = v * v, disc = v2 * v2 - G * (G * horiz * horiz + 2 * dy * v2);
    if (disc > 0) el = Math.atan((v2 - Math.sqrt(disc)) / (G * horiz));
    else el = Math.atan2(dy, horiz) + 0.05;
    const worldYaw = Math.atan2(dx, dz);
    // desired world dir
    const dir = _v2.set(Math.sin(worldYaw) * Math.cos(el), Math.sin(el), Math.cos(worldYaw) * Math.cos(el));
    // into body local frame
    this.model.body.getWorldQuaternion(_q).invert();
    dir.applyQuaternion(_q);
    let tYaw = Math.atan2(dir.x, dir.z);
    let tPitch = Math.asin(clamp(dir.y, -1, 1));
    const casemate = this.def.casemate;
    if (casemate) tYaw = clamp(tYaw, -casemate * DEG, casemate * DEG);
    tPitch = clamp(tPitch, this.def.dep * DEG, this.def.maxEl * DEG);
    const driveF = this.modules.drive && this.modules.drive.hp <= 0 ? 0.25 : 1;
    const gunnerF = this.crewRole('gunner') ? 1 : 0;
    if (!this.static || this.def.type === 'atgun' || this.def.type === 'bunker') {
      if (this.def.type === 'bunker') tYaw = clamp(tYaw, -50 * DEG, 50 * DEG);
      this.turretYaw = approachAngle(this.turretYaw, tYaw, this.trav * driveF * gunnerF * dt * (casemate ? 0.6 : 1));
      this.gunPitch = approach(this.gunPitch, tPitch, this.elevSpeed * gunnerF * dt);
    }
    this.desiredYaw = tYaw; this.desiredPitch = tPitch;
    // apply
    if (casemate || !this.def.m.turret || this.def.m.turret.type === 'none') {
      this.model.gunPivot.rotation.set(-this.gunPitch, this.turretYaw, 0, 'YXZ');
    } else {
      this.model.turret.rotation.y = this.turretYaw;
      this.model.gunPivot.rotation.x = -this.gunPitch;
    }
    // casemate TDs: auto-rotate hull toward target when the player isn't steering
    if (casemate && this.isPlayer && Math.abs(this.input.steer) < 0.1 && !this.immobile && this.repairing <= 0) {
      const err = angleDiff(this.yaw, worldYaw);
      if (Math.abs(err) > casemate * DEG * 0.85) this.yawRate = approach(this.yawRate, Math.sign(err) * this.turnRate * 0.8, this.turnRate * 4 * dt);
    }
  }

  aimError() {
    // how far the gun is from the requested direction (radians)
    return Math.abs(angleDiff(this.turretYaw, this.desiredYaw ?? 0)) + Math.abs((this.desiredPitch ?? 0) - this.gunPitch);
  }

  tryFire() {
    if (!this.canFire) return false;
    const def = this.def;
    if (def.auto) {
      if (this.reload > 0 || this.autoTimer > 0) return false;
      this.autoTimer = 1 / def.auto.rof;
      this.mag--;
      this.fireShell(this.mag % (def.auto.twin ? 2 : 1));
      if (this.mag <= 0) { this.mag = def.auto.mag; this.reload = this.reloadBase * (this.crewRole('loader') || this.crew.length < 4 ? 1 : 1.3); }
      return true;
    }
    if (this.reload > 0) return false;
    if (this.ammo[this.nextShellIdx] <= 0) {
      const alt = this.ammo.findIndex((a) => a > 0);
      if (alt < 0) return false;
      this.nextShellIdx = alt;
    }
    this.shellIdx = this.nextShellIdx;
    this.ammo[this.shellIdx]--;
    this.fireShell(0);
    const loaderF = (this.crew.length >= 4 && !this.crewRole('loader')) ? 1.45 : 1;
    this.reload = this.reloadBase * loaderF * (this.isPlayer ? 0.9 : 1);
    return true;
  }

  fireShell(barrelIdx) {
    const s = this.shells[this.shellIdx];
    const st = SHELLS[s.type];
    const muzzle = this.muzzleWorld(new THREE.Vector3(), barrelIdx);
    const dir = this.gunDir(new THREE.Vector3());
    // dispersion
    const moving = Math.abs(this.speed) / this.maxFwd + Math.abs(this.yawRate) / this.turnRate * 0.5;
    let disp = (this.def.auto ? 0.5 : 0.1) * DEG;
    if (!this.def.stab) disp += moving * (this.isPlayer ? 0.5 : 1.2) * DEG;
    if (this.ai) disp += this.ai.inaccuracy * DEG;
    dir.x += (Math.random() - 0.5) * disp * 2; dir.y += (Math.random() - 0.5) * disp * 2; dir.z += (Math.random() - 0.5) * disp * 2;
    dir.normalize();
    this.game.ballistics.spawn({
      x: muzzle.x, y: muzzle.y, z: muzzle.z,
      vx: dir.x * s.vel, vy: dir.y * s.vel, vz: dir.z * s.vel,
      owner: this, team: this.team, shell: s, type: s.type, st, caliber: this.def.caliber,
    });
    // recoil & effects
    const cal = this.def.caliber;
    if (!this.def.auto) {
      this.recoilT = 1;
      const local = this.model.body.worldToLocal(muzzle.clone().add(dir));
      this.kick += -clamp(cal / 1200, 0.01, 0.09) * Math.sign(local.z || 1) * Math.cos(this.turretYaw);
      this.rollVel += clamp(cal / 800, 0.01, 0.15) * Math.sin(this.turretYaw) * 6;
      this.game.effects.muzzleFlash(muzzle, dir, cal);
      if (cal >= 75) this.game.effects.groundBlast(muzzle.clone().setY(this.pos.y), clamp(cal / 100, 0.6, 1.4));
      audio.cannon(muzzle, cal, this.isPlayer);
      if (this.isPlayer) this.game.shake(clamp(cal / 180, 0.2, 0.9));
    } else {
      this.recoilT = 0.5;
      this.game.effects.muzzleFlash(muzzle, dir, cal, 0.6);
      audio.autocannon(muzzle, this.isPlayer);
      if (this.isPlayer) this.game.shake(0.06);
    }
    this.sinceFire = 0;
    this.game.onShotFired(this);
  }

  updateModelTransform(dt) {
    const r = this.model.root;
    r.position.copy(this.pos);
    r.rotation.set(0, this.yaw, 0);
    this.model.body.rotation.set(this.pitch, 0, this.roll, 'YXZ');
    // recoil
    if (this.recoilT > 0) {
      this.recoilT = Math.max(0, this.recoilT - dt * 3.2);
      const k = this.recoilT;
      this.model.recoil.position.z = -Math.sin(k * Math.PI * 0.5) * clamp(this.def.caliber / 150, 0.15, 0.8) * (k > 0.7 ? 1 : k / 0.7);
    } else this.model.recoil.position.z = 0;
    r.updateMatrixWorld(true);
  }

  // ---------------------------------------------------------------- crew logic
  updateCrew(dt) {
    // substitute key roles from spare crew after a short delay
    for (const role of ['driver', 'gunner']) {
      if (!this.crewRole(role)) {
        this.subT = this.subT || {};
        this.subT[role] = (this.subT[role] || 0) + dt;
        if (this.subT[role] > 3.5) {
          const spare = this.crew.find((c) => c.alive && (c.station === 'radio' || c.station === 'loader' || (role === 'gunner' && c.station === 'commander')));
          if (spare) { spare.station = role; this.subT[role] = 0; if (this.isPlayer) this.game.hud.toast(`${CREW_NAMES[role]} replaced`, 'info'); }
        }
      }
    }
  }

  startRepair() {
    if (!this.alive || this.repairing > 0) return false;
    this.repairing = this.repairTime;
    if (this.burning > 0) this.extinguish();
    return true;
  }
  cancelRepair() { this.repairing = 0; }
  needsRepair() {
    return Object.values(this.modules).some((m) => m.hp < m.max * 0.6) || this.burning > 0;
  }
  finishRepair() {
    for (const m of Object.values(this.modules)) m.hp = Math.max(m.hp, m.max);
    for (const c of this.crew) if (c.alive) c.hp = Math.min(c.max, c.hp + c.max * 0.5);
    this.repairing = 0;
    if (this.isPlayer) { this.game.hud.toast('Repairs complete!', 'good'); audio.reloadDone(); }
    this.repairsDone = (this.repairsDone || 0) + 1;
  }
  extinguish() { this.burning = 0; this.burnT = 0; if (this.isPlayer) this.game.hud.toast('Fire extinguished', 'good'); }
  igniteFire(src) {
    if (this.burning > 0) return;
    this.burning = 18; this.burnT = 0;
    if (this.isPlayer) { this.game.hud.toast('🔥 FIRE! Press F to extinguish', 'bad'); audio.warning(); }
  }

  damageCrew(c, dmg, source, how) {
    if (!c.alive || !this.alive) return false;
    c.hp -= dmg;
    if (c.hp <= 0) {
      c.hp = 0; c.alive = false;
      if (this.aliveCrew() < 2 || this.crew.length <= 1 && this.aliveCrew() === 0) this.destroy(source, how || 'crew');
      return true;
    }
    return false;
  }

  repairAmmo(dt) {
    // resupply in friendly zone
    for (let i = 0; i < this.ammo.length; i++) {
      if (this.ammo[i] < this.ammoMax[i]) { this.resupT = (this.resupT || 0) + dt; if (this.resupT > 2) { this.resupT = 0; this.ammo[i]++; } return true; }
    }
    return false;
  }

  // ---------------------------------------------------------------- destruction
  destroy(source, how = 'crew', ammoRack = false) {
    if (!this.alive) return;
    this.alive = false;
    this.destroyedT = 0;
    this.repairing = 0;
    this.burning = 0;
    this.input.fire = false;
    this.ammoRack = ammoRack;
    const pos = this.center(new THREE.Vector3());
    // char the paint
    const burnt = toon(0x2e2a28);
    this.model.root.traverse((o) => {
      if (o.isMesh && !o.userData.isOutline && o.material && o.material.type !== 'MeshBasicMaterial') {
        if (o.material === this.model.materials.wheel) o.material.color.setHex(0x1e1c1a);
        else o.material = burnt;
      }
    });
    this.game.effects.explosion(pos, ammoRack ? 2.6 : 1.4, { dirt: false });
    this.game.effects.spawnDebris(pos, ammoRack ? 14 : 6, ammoRack ? 16 : 9);
    audio.explosion(pos, ammoRack ? 2.5 : 1.3);
    if (ammoRack && this.model.turret && this.def.m.turret && this.def.m.turret.type !== 'none') {
      // turret toss!
      this.tossedTurret = {
        obj: this.model.turret, vy: 14 + Math.random() * 6, vx: (Math.random() - 0.5) * 6, vz: (Math.random() - 0.5) * 6,
        rx: (Math.random() - 0.5) * 6, rz: (Math.random() - 0.5) * 6, t: 0,
      };
      const wp = new THREE.Vector3(); this.model.turret.getWorldPosition(wp);
      const wq = new THREE.Quaternion(); this.model.turret.getWorldQuaternion(wq);
      this.game.scene.attach(this.model.turret);
      this.tossedTurret.obj.position.copy(wp); this.tossedTurret.obj.quaternion.copy(wq);
    }
    this.game.onTankDestroyed(this, source, how, ammoRack);
  }

  updateWreck(dt) {
    this.destroyedT += dt;
    if (this.destroyedT < 25 && this.game.cameraNear(this.pos, 220)) {
      const p = _v.set(this.pos.x, this.pos.y + this.dims.hullTop + 0.3, this.pos.z);
      if (this.destroyedT < 9) this.game.effects.fireSmoke(p, 1.2 - this.destroyedT / 10, true);
      else this.game.effects.wreckSmoke(p);
    }
    // slow down rolling wreck
    if (Math.abs(this.speed) > 0.01) {
      this.speed = approach(this.speed, 0, 6 * dt);
      this.pos.x += Math.sin(this.yaw) * this.speed * dt; this.pos.z += Math.cos(this.yaw) * this.speed * dt;
      this.pos.y = this.game.world.driveHeight(this.pos.x, this.pos.z);
      this.model.root.position.copy(this.pos);
    }
    const t = this.tossedTurret;
    if (t && t.t < 6) {
      t.t += dt;
      const o = t.obj;
      const gy = this.game.world.groundAt(o.position.x, o.position.z) + 0.4;
      if (o.position.y > gy || t.vy > 0) {
        t.vy -= 20 * dt;
        o.position.x += t.vx * dt; o.position.y += t.vy * dt; o.position.z += t.vz * dt;
        o.rotation.x += t.rx * dt; o.rotation.z += t.rz * dt;
        if (Math.random() < 0.6) this.game.effects.puff(o.position.x, o.position.y, o.position.z, { cell: 1, life: 1.2, s0: 1, s1: 2.5, c0: [0.25, 0.23, 0.22], a0: 0.7, a1: 0 });
        if (o.position.y <= gy && t.vy < 0) {
          o.position.y = gy;
          if (Math.abs(t.vy) > 4) { this.game.effects.groundImpact(o.position.clone(), 1.2); audio.thud(o.position, 0.8); t.vy = -t.vy * 0.25; t.vx *= 0.4; t.vz *= 0.4; t.rx *= 0.3; t.rz *= 0.3; }
          else { t.vy = 0; t.t = 99; }
        }
      }
    }
  }

  removeFromScene() {
    this.game.scene.remove(this.model.root);
    if (this.tossedTurret) this.game.scene.remove(this.tossedTurret.obj);
  }
}
