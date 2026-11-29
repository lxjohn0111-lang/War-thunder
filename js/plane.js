// ---------------------------------------------------------------------------
// Aircraft: player-flown strike planes (mouse-aim) and AI bombers
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { buildPlane } from './models.js';
import { SHELLS } from './data.js';
import { clamp, damp, rand, DEG, angleDiff } from './utils.js';
import { audio } from './audio.js';
import { toon } from './toon.js';

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);
let pid = 1000;

export class Plane {
  constructor(game, def, team, opts = {}) {
    this.id = pid++;
    this.kind = 'plane';
    this.game = game;
    this.def = def;
    this.team = team;
    this.isPlayer = !!opts.player;
    this.name = opts.name || def.name;
    this.model = buildPlane(def);
    game.scene.add(this.model.root);
    this.pos = new THREE.Vector3(opts.x || 0, opts.y || 120, opts.z || 0);
    this.quat = new THREE.Quaternion();
    const yaw = opts.yaw || 0;
    this.quat.setFromEuler(new THREE.Euler(0, yaw, 0, 'YXZ'));
    // player planes are tuned to be forgiving: slower, nimbler, tougher, more ordnance
    this.speedMul = this.isPlayer ? 0.85 : 1;
    this.turnMul = this.isPlayer ? 1.4 : 1;
    this.speed = def.speed * this.speedMul;
    this.throttle = 0.8;
    this.hp = def.hp * (this.isPlayer ? 2 : 1);
    this.maxHp = this.hp;
    this.alive = true;
    this.bank = 0;
    this.hitRadius = def.m.wing * 0.38;
    this.bombs = def.bombs + (this.isPlayer ? 2 : 0); this.rockets = Math.round(def.rockets * (this.isPlayer ? 1.5 : 1));
    this.gunHeat = 0; this.gunTimer = 0; this.bombTimer = 0; this.rocketTimer = 0;
    this.desired = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    this.fuel = opts.fuel || 90;
    this.crashed = false;
    this.fallT = 0;
    this.ai = null;
    this.radius = def.m.wing * 0.5;
    this.dims = { H: 2, L: def.m.len, W: def.m.wing };
    this.kills = 0;
    this.lastHit = null;
    this.input = { fire: false, bomb: false, rocket: false, throttleUp: false, throttleDown: false, yawBias: 0 };
    this.vel = new THREE.Vector3();
    this.update(0);
  }

  forward(out = new THREE.Vector3()) { return out.set(0, 0, 1).applyQuaternion(this.quat); }
  up(out = new THREE.Vector3()) { return out.set(0, 1, 0).applyQuaternion(this.quat); }
  center(out = new THREE.Vector3()) { return out.copy(this.pos); }

  update(dt) {
    const w = this.game.world;
    if (!this.alive) { this.updateFalling(dt); return; }
    // ---------------- throttle
    if (this.input.throttleUp) this.throttle = clamp(this.throttle + dt * 0.6, 0.2, 1.1);
    if (this.input.throttleDown) this.throttle = clamp(this.throttle - dt * 0.6, 0.2, 1.1);
    const fwd = this.forward(_v);
    const climb = fwd.y;
    const vmax = this.def.speed * this.speedMul;
    const targetSpeed = vmax * (0.6 + this.throttle * 0.5) - climb * 18;
    this.speed = damp(this.speed, clamp(targetSpeed, vmax * 0.55, vmax * 1.6), 0.8, dt);
    // ---------------- steering toward desired direction
    const d = _v2.copy(this.desired).normalize();
    // ground avoidance assist (looks ahead along the flight path)
    let agl = Infinity;
    for (const t of [0.6, 1.4, 2.4]) {
      const ax = this.pos.x + fwd.x * this.speed * t, az = this.pos.z + fwd.z * this.speed * t;
      agl = Math.min(agl, this.pos.y + fwd.y * this.speed * t - w.groundAt(ax, az));
    }
    const safe = this.isPlayer ? 28 : 30;
    if (agl < safe && d.y < 0.25) { d.y = Math.max(d.y, (safe - agl) / (this.isPlayer ? 35 : 60)); if (this.isPlayer && agl < 12) this.game.hud.toast('PULL UP! (auto)', 'warn', 0.8); }
    // bounds: steer home
    const lim = 620;
    if (Math.abs(this.pos.x) > lim || Math.abs(this.pos.z) > lim) {
      const home = new THREE.Vector3(-this.pos.x, 0, -this.pos.z).normalize();
      d.lerp(home, 0.85).normalize();
      if (this.isPlayer) this.game.hud.toast('Leaving the battle area – turning back', 'warn', 1);
    }
    d.normalize();
    const cross = new THREE.Vector3().crossVectors(fwd, d);
    const right = new THREE.Vector3().crossVectors(fwd, UP).normalize();
    const lateral = clamp(-cross.y * 2.2, -1, 1); // turn amount
    const targetBank = clamp(lateral * 75 * DEG + this.input.yawBias * 30 * DEG, -80 * DEG, 80 * DEG);
    this.bank = damp(this.bank, targetBank, 4, dt);
    // look rotation toward d with bank
    _m.lookAt(new THREE.Vector3(0, 0, 0), d.clone().negate(), UP);
    const look = new THREE.Quaternion().setFromRotationMatrix(_m);
    const bankQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -this.bank);
    look.multiply(bankQ);
    const turn = this.def.turn * this.turnMul * (0.6 + clamp(this.speed / (this.def.speed * this.speedMul), 0.5, 1.2) * 0.4) * dt;
    this.quat.rotateTowards(look, turn);
    // ---------------- integrate
    const f = this.forward(_v);
    this.vel.copy(f).multiplyScalar(this.speed);
    this.pos.addScaledVector(this.vel, dt);
    if (this.pos.y > 420) this.pos.y = 420;
    // ground collision (the player's plane is caught by a safety net instead of crashing)
    const gy = w.groundAt(this.pos.x, this.pos.z);
    if (this.isPlayer) {
      if (this.pos.y < gy + 6) {
        this.pos.y = gy + 6;
        const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0).applyQuaternion(this.quat), -2.4 * dt);
        this.quat.premultiply(q);
      }
      const res = w.resolveCircle(this.pos.x, this.pos.z, 2);
      if (res.hit && res.hit.type === 'building' && this.pos.y < res.hit.y0 + res.hit.h + 4) this.pos.y = res.hit.y0 + res.hit.h + 4;
    } else {
      if (this.pos.y < gy + 1.2) { this.crash(); return; }
      if (this.pos.y < gy + 15) {
        const res = w.resolveCircle(this.pos.x, this.pos.z, 2);
        if (res.hit && res.hit.type === 'building' && this.pos.y < res.hit.y0 + res.hit.h) { this.crash(); return; }
      }
    }
    // ---------------- weapons
    this.gunTimer -= dt; this.bombTimer -= dt; this.rocketTimer -= dt;
    if (this.input.fire && this.def.guns.rof > 0 && this.gunTimer <= 0) this.fireGuns();
    if (this.input.bomb && this.bombs > 0 && this.bombTimer <= 0) this.dropBomb();
    if (this.input.rocket && this.rockets > 0 && this.rocketTimer <= 0) this.fireRocket();
    if (this.isPlayer) this.fuel -= dt;
    // ---------------- visuals
    this.model.root.position.copy(this.pos);
    this.model.root.quaternion.copy(this.quat);
    for (const p of this.model.props) p.rotation.z += dt * (20 + this.throttle * 30);
    if (this.hp < this.maxHp * 0.5) {
      const back = this.forward(_v).multiplyScalar(-this.def.m.len * 0.4).add(this.pos);
      this.game.effects.puff(back.x, back.y, back.z, { cell: 1, life: 2, s0: 1, s1: 4, c0: [0.2, 0.2, 0.2], a0: 0.6, a1: 0, drag: 2 });
      if (this.hp < this.maxHp * 0.25) this.game.effects.puff(back.x, back.y, back.z, { additive: true, cell: 0, life: 0.3, s0: 1.4, s1: 0.4, c0: [1, 0.6, 0.2], a0: 1, a1: 0 });
    }
    if (this.isPlayer) audio.setPlane(this.throttle, this.speed);
  }

  // aim assist: the enemy nearest the nose (within a cone) and its lead point
  assistTarget(cone, range, speed) {
    if (!this.isPlayer) return null;
    const f = this.forward(new THREE.Vector3());
    let best = null, bestA = cone;
    const consider = (pos, vel) => {
      const to = pos.clone().sub(this.pos);
      const d = to.length();
      if (d > range || d < 8) return;
      const a = Math.acos(clamp(to.dot(f) / d, -1, 1));
      if (a < bestA) { bestA = a; best = { pos, vel, d }; }
    };
    for (const t of this.game.tanks) if (t.alive && !t.removed && t.team !== this.team) consider(t.center(new THREE.Vector3()), t.vel);
    for (const p of this.game.planes) if (p.alive && p.team !== this.team) consider(p.pos.clone(), p.vel);
    if (!best) return null;
    return best.pos.clone().addScaledVector(best.vel || new THREE.Vector3(), best.d / speed);
  }
  fireGuns() {
    this.gunTimer = 1 / this.def.guns.rof;
    let f = this.forward(new THREE.Vector3());
    const r = new THREE.Vector3(1, 0, 0).applyQuaternion(this.quat);
    const side = (this.gunSide = -(this.gunSide || 1));
    const origin = this.pos.clone().addScaledVector(r, side * this.def.m.wing * 0.25).addScaledVector(f, 1.5);
    const sp = 520;
    const aim = this.assistTarget(0.16, 520, sp);
    if (aim) f = aim.sub(origin).normalize().lerp(f, 0.25).normalize();
    const spread = aim ? 0.004 : 0.008;
    this.game.ballistics.spawn({
      x: origin.x, y: origin.y, z: origin.z,
      vx: f.x * sp + this.vel.x + rand(-1, 1) * sp * spread, vy: f.y * sp + this.vel.y + rand(-1, 1) * sp * spread, vz: f.z * sp + this.vel.z + rand(-1, 1) * sp * spread,
      owner: this, team: this.team, type: 'MG', st: SHELLS.MG, shell: { pen: this.def.guns.pen, vel: sp }, caliber: 20,
    });
    audio.mg(this.pos, this.isPlayer);
    if (Math.random() < 0.5) this.game.effects.puff(origin.x, origin.y, origin.z, { additive: true, cell: 2, life: 0.05, s0: 1.0, s1: 0.5, c0: [1, 0.85, 0.5], a0: 1, a1: 0 });
  }

  dropBomb() {
    this.bombs--;
    this.bombTimer = 0.35;
    // bomb assist: nudge the drop so it lands on a target near the predicted impact
    let vx = this.vel.x, vz = this.vel.z;
    if (this.isPlayer) {
      const imp = this.bombImpact();
      if (imp) {
        let best = null, bd = 30;
        for (const t of this.game.tanks) {
          if (!t.alive || t.removed || t.team === this.team) continue;
          const d = Math.hypot(t.pos.x - imp.x, t.pos.z - imp.z);
          if (d < bd) { bd = d; best = t; }
        }
        if (best) {
          const fall = Math.max(0.5, Math.sqrt(2 * Math.max(1, this.pos.y - imp.y) / (9.81 * 1.2)));
          vx += (best.pos.x + best.vel.x * fall - imp.x) / fall;
          vz += (best.pos.z + best.vel.z * fall - imp.z) / fall;
        }
      }
    }
    const s = this.game.ballistics.spawn({
      x: this.pos.x, y: this.pos.y - 1.2, z: this.pos.z,
      vx, vy: this.vel.y - 2, vz,
      owner: this, team: this.team, type: 'BOMB', st: SHELLS.BOMB, shell: { pen: 60, vel: 0 }, caliber: 250, bombSize: this.def.bombSize, kind: 'bomb',
    });
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.28 * this.def.bombSize, 1.1 * this.def.bombSize, 4, 8), toon(0x3b3a36));
    m.geometry.rotateX(Math.PI / 2);
    this.game.scene.add(m);
    s.mesh = m;
    audio.whoosh(this.pos);
  }

  fireRocket() {
    this.rockets--;
    this.rocketTimer = 0.18;
    const f = this.forward(new THREE.Vector3());
    const r = new THREE.Vector3(1, 0, 0).applyQuaternion(this.quat);
    const side = (this.rocketSide = -(this.rocketSide || 1));
    const origin = this.pos.clone().addScaledVector(r, side * this.def.m.wing * 0.3).addScaledVector(f, 0.5).add(new THREE.Vector3(0, -0.5, 0));
    const sp = 240;
    const aim = this.assistTarget(0.22, 600, sp);
    if (aim) f.copy(aim.sub(origin).normalize());
    this.game.ballistics.spawn({
      x: origin.x, y: origin.y, z: origin.z,
      vx: f.x * sp + this.vel.x * 0.6, vy: f.y * sp + this.vel.y * 0.6, vz: f.z * sp + this.vel.z * 0.6,
      owner: this, team: this.team, type: 'ROCKET', st: SHELLS.ROCKET, shell: { pen: 90, vel: sp }, caliber: 100, kind: 'rocket',
    });
    audio.whoosh(origin);
  }

  // predicted bomb impact point (for the HUD helper)
  bombImpact() {
    let x = this.pos.x, y = this.pos.y - 1.2, z = this.pos.z;
    let vx = this.vel.x, vy = this.vel.y - 2, vz = this.vel.z;
    const w = this.game.world;
    const dt = 0.05;
    for (let i = 0; i < 400; i++) {
      vy -= 9.81 * 1.2 * dt; vx *= 1 - 0.05 * dt; vz *= 1 - 0.05 * dt;
      x += vx * dt; y += vy * dt; z += vz * dt;
      if (y < w.groundAt(x, z)) return new THREE.Vector3(x, w.groundAt(x, z), z);
    }
    return null;
  }

  damage(dmg, src) {
    if (!this.alive) return;
    this.hp -= dmg;
    this.lastHit = src;
    if (this.isPlayer) { this.game.shake(0.15); this.game.hud.flashDamage(); }
    if (this.hp <= 0) this.destroy(src);
  }
  destroy(src) {
    if (!this.alive) return;
    this.alive = false;
    this.fallT = 0;
    this.spin = rand(2, 4) * (Math.random() < 0.5 ? -1 : 1);
    this.game.effects.explosion(this.pos.clone(), 1.0, { dirt: false, scorch: false });
    audio.explosion(this.pos, 1.0);
    this.game.onPlaneDestroyed(this, src);
  }
  crash() {
    if (this.crashed) return;
    this.crashed = true;
    const wasAlive = this.alive;
    this.alive = false;
    this.pos.y = this.game.world.groundAt(this.pos.x, this.pos.z) + 0.5;
    this.game.effects.explosion(this.pos.clone(), 1.8);
    this.game.effects.spawnDebris(this.pos, 10, 12);
    audio.explosion(this.pos, 1.6);
    this.model.root.visible = false;
    if (wasAlive) this.game.onPlaneDestroyed(this, this.lastHit, true);
    this.game.onPlaneCrashed(this);
  }
  updateFalling(dt) {
    if (this.crashed) return;
    this.fallT += dt;
    this.vel.y -= 14 * dt;
    this.pos.addScaledVector(this.vel, dt);
    this.quat.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), this.spin * dt));
    this.model.root.position.copy(this.pos);
    this.model.root.quaternion.copy(this.quat);
    this.game.effects.fireSmoke(this.pos, 1.0, true);
    if (this.pos.y < this.game.world.groundAt(this.pos.x, this.pos.z) + 1) this.crash();
  }
  removeFromScene() { this.game.scene.remove(this.model.root); }
}

// --------------------------------------------------------- bomber AI
export class BomberAI {
  constructor(plane, game, target) {
    this.plane = plane; this.game = game;
    this.target = target; // {x,z} or tank
    this.phase = 'approach';
    this.dropped = 0;
    this.alt = rand(70, 95);
    this.evade = 0;
  }
  update(dt) {
    const p = this.plane;
    if (!p.alive) return;
    const tgt = this.target && this.target.pos ? this.target.pos : this.target;
    if (this.phase === 'approach' && tgt) {
      const to = new THREE.Vector3(tgt.x - p.pos.x, 0, tgt.z - p.pos.z);
      const dist = to.length();
      to.normalize();
      const wantY = this.game.world.groundAt(p.pos.x, p.pos.z) + this.alt;
      to.y = clamp((wantY - p.pos.y) / 60, -0.3, 0.3);
      p.desired.copy(to);
      // drop when predicted impact near target
      const imp = p.bombImpact();
      if (imp && Math.hypot(imp.x - tgt.x, imp.z - tgt.z) < 14 && p.bombs > 0) p.input.bomb = true;
      else p.input.bomb = false;
      if (p.bombs <= 0 || dist < 10) { this.phase = 'exit'; p.input.bomb = false; this.exitDir = new THREE.Vector3(p.forward().x, 0.15, p.forward().z).normalize(); }
    } else {
      p.desired.copy(this.exitDir || new THREE.Vector3(0, 0.2, 1));
      p.input.bomb = false;
      if (Math.abs(p.pos.x) > 600 || Math.abs(p.pos.z) > 600) { p.alive = false; p.exited = true; p.model.root.visible = false; }
    }
  }
}
