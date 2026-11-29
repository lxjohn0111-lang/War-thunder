// ---------------------------------------------------------------------------
// Tank AI: perception, target selection, aiming with lead, navigation
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { clamp, angleDiff, rand, DEG, wrapAngle } from './utils.js';

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();

export class TankAI {
  constructor(tank, game, skill = 0.5, role = 'auto') {
    this.tank = tank; this.game = game;
    this.skill = clamp(skill, 0, 1);
    this.inaccuracy = 1.6 - this.skill * 1.3;
    this.reaction = 1.3 - this.skill * 0.9;
    this.role = role === 'auto' ? (tank.def.type === 'light' ? 'flanker' : tank.def.type === 'td' ? 'sniper' : tank.def.type === 'heavy' || tank.def.type === 'boss' ? 'tank' : tank.def.type === 'spaa' ? 'aa' : 'brawler') : role;
    this.path = null; this.pathIdx = 0; this.repathT = 0;
    this.target = null; this.targetT = 0; this.reactT = 0;
    this.thinkT = Math.random() * 0.4;
    this.objective = null;
    this.stuckT = 0; this.reverseT = 0; this.reverseSteer = 1;
    this.errX = 0; this.errY = 0; this.errZ = 0; this.errT = 0;
    this.aimOffset = new THREE.Vector3();
    this.strafeDir = Math.random() < 0.5 ? 1 : -1; this.strafeT = 0;
    this.holdT = 0;
    this.scripted = null; // { path:[{x,z}], loop } for convoys
    this.passive = false;
    this.weakSpot = Math.random() < this.skill * 0.7;
  }

  // ---------------------------------------------------------------- perception
  think() {
    const t = this.tank, g = this.game;
    const myPos = t.center(_v);
    let best = null, bestScore = -Infinity;
    const range = t.def.type === 'spaa' ? 380 : 480;
    if (t.def.type === 'spaa' || this.role === 'aa') {
      for (const p of g.planes) {
        if (!p.alive || p.team === t.team) continue;
        const d = p.pos.distanceTo(myPos);
        if (d > 520) continue;
        const score = 2000 - d;
        if (score > bestScore) { bestScore = score; best = p; }
      }
    }
    if (!best) for (const e of g.tanks) {
      if (!e.alive || e.team === t.team || e.removed) continue;
      const ep = e.center(_v2);
      const d = ep.distanceTo(myPos);
      if (d > range) continue;
      // LOS from our turret
      const eye = t.turretWorldPos(new THREE.Vector3()); eye.y += 0.6;
      if (!g.world.lineOfSight(eye, ep)) {
        // check top of target too
        const top = ep.clone(); top.y += e.dims.H * 0.4;
        if (!g.world.lineOfSight(eye, top)) continue;
      }
      if (d > 140 && g.world.foliageBetween(myPos, ep) && Math.random() > 0.35) continue;
      if (g.smokeBlocks && g.smokeBlocks(eye, ep)) continue;
      e.spotted = true; e.spottedT = 2.5;
      let score = 1000 - d;
      if (e === this.target) score += 220;
      if (e.isPlayer) score += 40 + (g.aiPlayerBias || 0);
      if (e.def.type === 'truck') score += 150;
      if (!e.canFire) score -= 200;
      // threat: enemy guns pointing at us
      const toMe = myPos.clone().sub(ep).normalize();
      const gd = e.gunDir ? e.gunDir(new THREE.Vector3()) : null;
      if (gd && gd.dot(toMe) > 0.97) score += 160;
      if (score > bestScore) { bestScore = score; best = e; }
    }
    if (best !== this.target) {
      this.target = best;
      this.reactT = this.reaction + rand(0, 0.5);
      this.pickAimOffset();
    }
    if (best) this.targetT = 4; else this.targetT -= 0.35;
  }

  pickAimOffset() {
    const e = this.target;
    if (!e || e.kind === 'plane') { this.aimOffset.set(0, 0, 0); return; }
    // weak spots: lower front hull, turret ring, side over tracks
    if (this.weakSpot && Math.random() < 0.7) {
      const choice = Math.random();
      if (choice < 0.4) this.aimOffset.set(0, -e.dims.H * 0.15, 0);       // lower hull
      else if (choice < 0.75) this.aimOffset.set(0, e.dims.hullTop * 0.15, 0); // turret ring
      else this.aimOffset.set(rand(-0.6, 0.6), 0, 0);
    } else this.aimOffset.set(rand(-0.6, 0.6), rand(-0.4, 0.5), rand(-0.6, 0.6));
  }

  // ---------------------------------------------------------------- objective
  chooseObjective() {
    const t = this.tank, g = this.game;
    if (g.mode && g.mode.aiObjective) {
      const o = g.mode.aiObjective(t, this);
      if (o) { this.objective = o; return; }
    }
    this.objective = { x: t.pos.x, z: t.pos.z };
  }

  setPathTo(x, z) {
    this.path = this.game.world.nav.findPath(this.tank.pos.x, this.tank.pos.z, x, z);
    this.pathIdx = 0;
    this.repathT = 6 + Math.random() * 4;
  }

  // ---------------------------------------------------------------- update
  update(dt) {
    const t = this.tank, g = this.game;
    if (!t.alive) return;
    t.input.fire = false;
    this.thinkT -= dt;
    if (this.thinkT <= 0) {
      this.thinkT = 0.3 + Math.random() * 0.15;
      this.think();
      // objective refresh
      this.objT = (this.objT || 0) - 0.35;
      if (this.objT <= 0 || !this.objective) { this.objT = 5 + Math.random() * 3; const prev = this.objective; this.chooseObjective(); if (!prev || Math.hypot(prev.x - this.objective.x, prev.z - this.objective.z) > 8) this.setPathTo(this.objective.x, this.objective.z); }
    }
    if (this.passive) { t.input.throttle = 0; t.input.steer = 0; this.aimAt(dt); return; }

    // repair when crippled
    if ((t.immobile || !t.canFire) && t.repairing <= 0 && !t.static) {
      const near = this.target && this.target.pos && this.target.pos.distanceTo(t.pos) < 35;
      if (!near || t.burning > 0) t.startRepair();
    }
    if (t.burning > 0 && t.repairing <= 0 && Math.random() < dt * 0.5) t.startRepair();

    this.aimAt(dt);
    this.drive(dt);
  }

  aimAt(dt) {
    const t = this.tank, e = this.target, g = this.game;
    if (this.reactT > 0) this.reactT -= dt;
    this.errT -= dt;
    if (this.errT <= 0) { this.errT = 0.6 + Math.random(); const s = this.inaccuracy; this.errX = rand(-s, s); this.errY = rand(-s, s) * 0.6; this.errZ = rand(-s, s); }
    if (!e || (e.alive === false)) {
      // look where we drive / toward objective
      const look = this.objective ? _v.set(this.objective.x, t.pos.y + 2, this.objective.z) : _v.set(t.pos.x + Math.sin(t.yaw) * 50, t.pos.y + 2, t.pos.z + Math.cos(t.yaw) * 50);
      if (t.static && g.mode && g.mode.defendDir) look.set(t.pos.x + g.mode.defendDir.x * 60, t.pos.y + 2, t.pos.z + g.mode.defendDir.z * 60);
      t.aimPoint.lerp(look, 1 - Math.exp(-2 * dt));
      return;
    }
    const tc = e.center(_v);
    if (e.kind !== 'plane') tc.add(_v2.copy(this.aimOffset).applyAxisAngle(new THREE.Vector3(0, 1, 0), e.yaw || 0));
    const dist = tc.distanceTo(t.pos);
    const v = t.muzzleVel;
    const tof = dist / v;
    const lead = this.skill > 0.25 ? (0.55 + this.skill * 0.45) : 0.3;
    const ev = e.vel || _v2.set(0, 0, 0);
    tc.x += ev.x * tof * lead; tc.y += (ev.y || 0) * tof * lead; tc.z += ev.z * tof * lead;
    const errScale = dist * 0.012 * (e.kind === 'plane' ? (e.isPlayer ? 3.5 : 2) : 1);
    tc.x += this.errX * errScale; tc.y += this.errY * errScale; tc.z += this.errZ * errScale;
    t.aimPoint.lerp(tc, 1 - Math.exp(-6 * dt));
    // fire decision
    const aligned = t.aimError() < (t.def.auto ? 0.08 : 0.03 + 1.5 / Math.max(dist, 20));
    const inRange = dist < (t.def.auto ? 420 : 520);
    if (aligned && inRange && this.reactT <= 0 && t.canFire && this.targetT > 0) {
      if (t.def.auto || t.reload <= 0) t.input.fire = true;
    }
    // ammo choice
    if (!t.def.auto && e.kind !== 'plane') {
      const heIdx = t.shells.findIndex((s) => s.type === 'HE');
      const apIdx = 0;
      const thin = e.def.armor.hs < 20 || e.def.type === 'truck' || e.def.type === 'atgun' || (e.def.m.turret && e.def.m.turret.type === 'open');
      t.nextShellIdx = thin && heIdx >= 0 ? heIdx : apIdx;
    }
  }

  drive(dt) {
    const t = this.tank, g = this.game, e = this.target;
    if (t.static) { t.input.throttle = 0; t.input.steer = 0; return; }
    // reversing out of being stuck
    if (this.reverseT > 0) {
      this.reverseT -= dt;
      t.input.throttle = -1; t.input.steer = this.reverseSteer;
      return;
    }
    let goal = null, wantSpeed = 1;
    const dist = e && e.alive !== false ? e.pos.distanceTo(t.pos) : 999;
    const engage = e && e.kind !== 'plane' && dist < (this.role === 'sniper' ? 380 : 260) && this.targetT > 0;

    if (this.scripted) {
      const sp = this.scripted;
      const wp = sp.path[sp.idx];
      if (wp) {
        if (Math.hypot(wp.x - t.pos.x, wp.z - t.pos.z) < 8) { sp.idx++; if (sp.idx >= sp.path.length) { if (sp.loop) sp.idx = 0; else if (sp.onEnd) sp.onEnd(t); } }
        goal = sp.path[Math.min(sp.idx, sp.path.length - 1)];
        wantSpeed = sp.speed || 0.7;
      }
    } else if (engage) {
      const holdStill = this.role === 'sniper' || this.role === 'tank' || (this.role === 'brawler' && t.reload < 1.2);
      const objD = this.objective ? Math.hypot(this.objective.x - t.pos.x, this.objective.z - t.pos.z) : 0;
      if (this.role === 'flanker' && dist > 40) {
        // circle around target
        this.strafeT -= dt;
        if (this.strafeT <= 0) { this.strafeT = 3 + Math.random() * 3; if (Math.random() < 0.4) this.strafeDir *= -1; }
        const to = Math.atan2(e.pos.x - t.pos.x, e.pos.z - t.pos.z);
        const a = to + this.strafeDir * 1.2;
        goal = { x: t.pos.x + Math.sin(a) * 30, z: t.pos.z + Math.cos(a) * 30 };
        wantSpeed = 0.9;
      } else if (holdStill && objD < 70) {
        // angle the hull toward the enemy (~25 deg) and stop
        const to = Math.atan2(e.pos.x - t.pos.x, e.pos.z - t.pos.z);
        const angleTarget = this.role === 'tank' ? to + 0.42 * this.strafeDir : to;
        const err = angleDiff(t.yaw, angleTarget);
        t.input.throttle = 0;
        t.input.steer = Math.abs(err) > 0.12 ? -Math.sign(err) * 0.8 : 0;
        if (t.def.casemate) t.input.steer = Math.abs(angleDiff(t.yaw, to)) > 0.1 ? -Math.sign(angleDiff(t.yaw, to)) : 0;
        t.input.brake = Math.abs(err) < 0.12;
        this.stuckT = 0;
        return;
      } else {
        wantSpeed = 0.55;
      }
    }
    t.input.brake = false;
    if (!goal) {
      if (!this.path || this.pathIdx >= this.path.length) {
        if (this.objective) {
          const d = Math.hypot(this.objective.x - t.pos.x, this.objective.z - t.pos.z);
          if (d < 6) { t.input.throttle = 0; t.input.steer = 0; return; }
          this.repathT -= dt;
          if (this.repathT <= 0) this.setPathTo(this.objective.x, this.objective.z);
          goal = this.objective;
        } else { t.input.throttle = 0; t.input.steer = 0; return; }
      } else {
        goal = this.path[this.pathIdx];
        if (Math.hypot(goal.x - t.pos.x, goal.z - t.pos.z) < 7) { this.pathIdx++; goal = this.path[Math.min(this.pathIdx, this.path.length - 1)]; }
      }
    }
    // separation from allies
    let sx = 0, sz = 0;
    for (const o of g.tanks) {
      if (o === t || !o.alive || o.removed) continue;
      const dx = t.pos.x - o.pos.x, dz = t.pos.z - o.pos.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < 100 && d2 > 0.01) { const d = Math.sqrt(d2); sx += (dx / d) * (10 - d); sz += (dz / d) * (10 - d); }
    }
    const gx = goal.x - t.pos.x + sx * 0.6, gz = goal.z - t.pos.z + sz * 0.6;
    const desired = Math.atan2(gx, gz);
    const err = angleDiff(t.yaw, desired);
    const gd = Math.hypot(gx, gz);
    t.input.steer = clamp(-err * 2.2, -1, 1);
    let thr = wantSpeed * clamp(1.4 - Math.abs(err) * 1.2, 0, 1);
    if (Math.abs(err) > 1.9 && gd < 25) { thr = -0.6; t.input.steer = clamp(err * 2, -1, 1); }
    if (this.objective && !this.scripted && Math.hypot(this.objective.x - t.pos.x, this.objective.z - t.pos.z) < 7) thr = 0;
    t.input.throttle = thr;
    // stuck detection
    if (Math.abs(thr) > 0.3 && Math.abs(t.speed) < 0.6 && !t.immobile && t.repairing <= 0) {
      this.stuckT += dt;
      if (this.stuckT > 1.6) { this.stuckT = 0; this.reverseT = 1.4 + Math.random(); this.reverseSteer = Math.random() < 0.5 ? 1 : -1; this.repathT = 0; this.path = null; }
    } else this.stuckT = Math.max(0, this.stuckT - dt);
  }
}
