// ---------------------------------------------------------------------------
// Shells in flight + armour penetration + post-penetration damage model.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { SHELLS } from './data.js';
import { clamp, smoothstep, DEG, rand } from './utils.js';
import { audio } from './audio.js';
import { MODULE_INFO, CREW_NAMES } from './vehicle.js';

const G = 9.81;
const _inv = new THREE.Matrix4();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _p = new THREE.Vector3();

// segment (origin a, delta d) vs AABB -> {t, axis, sign} | null
function segBox(ax, ay, az, dx, dy, dz, minX, minY, minZ, maxX, maxY, maxZ) {
  let tmin = 0, tmax = 1, axis = -1, sign = 0;
  const o = [ax, ay, az], d = [dx, dy, dz], mn = [minX, minY, minZ], mx = [maxX, maxY, maxZ];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) { if (o[i] < mn[i] || o[i] > mx[i]) return null; continue; }
    let t1 = (mn[i] - o[i]) / d[i], t2 = (mx[i] - o[i]) / d[i];
    let s = -1;
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; s = 1; }
    if (t1 > tmin) { tmin = t1; axis = i; sign = s; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  if (axis < 0) return null; // started inside
  return { t: tmin, axis, sign };
}

export class Ballistics {
  constructor(game) {
    this.game = game;
    this.shells = [];
  }

  spawn(o) {
    o.life = 0; o.dist = 0;
    o.st = o.st || SHELLS[o.type];
    o.color = o.st.tracer;
    o.w = o.type === 'MG' ? 0.5 : o.type === 'HEI' ? 0.7 : o.type === 'BOMB' ? 0 : clamp((o.caliber || 75) / 75, 0.6, 1.6);
    o.len = o.type === 'MG' ? 4 : 8;
    this.shells.push(o);
    return o;
  }

  clear() { this.shells.length = 0; this.game.effects.setTracers([]); }

  update(dt) {
    const game = this.game;
    const tanks = game.tanks;
    const planes = game.planes;
    const vis = [];
    const playerTank = game.player && game.player.alive ? game.player : null;
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const s = this.shells[i];
      s.life += dt;
      const ax = s.x, ay = s.y, az = s.z;
      const grav = s.type === 'ROCKET' ? 1.5 : s.type === 'BOMB' ? G * 1.2 : G;
      s.vy -= grav * dt;
      if (s.type === 'BOMB') { s.vx *= 1 - 0.05 * dt; s.vz *= 1 - 0.05 * dt; }
      const bx = ax + s.vx * dt, by = ay + s.vy * dt, bz = az + s.vz * dt;
      const dx = bx - ax, dy = by - ay, dz = bz - az;
      const segLen = Math.hypot(dx, dy, dz);
      let best = null;
      // ---- tanks
      for (const t of tanks) {
        if (t === s.owner && s.life < 0.25) continue;
        if (t.removed) continue;
        const c = t.pos;
        // bounding-sphere vs segment quick test
        const cx = c.x, cy = c.y + t.dims.H * 0.5, cz = c.z;
        const R = t.radius + 1.5;
        const tt = clamp(((cx - ax) * dx + (cy - ay) * dy + (cz - az) * dz) / (segLen * segLen), 0, 1);
        const qx = ax + dx * tt - cx, qy = ay + dy * tt - cy, qz = az + dz * tt - cz;
        if (qx * qx + qy * qy + qz * qz > R * R) continue;
        const h = this.hitTank(t, ax, ay, az, dx, dy, dz);
        if (h && (!best || h.t < best.t)) best = { ...h, tank: t };
      }
      // ---- planes
      for (const p of planes) {
        if (!p.alive || p.team === s.team) continue;
        const cx = p.pos.x, cy = p.pos.y, cz = p.pos.z;
        const tt = clamp(((cx - ax) * dx + (cy - ay) * dy + (cz - az) * dz) / (segLen * segLen), 0, 1);
        const qx = ax + dx * tt - cx, qy = ay + dy * tt - cy, qz = az + dz * tt - cz;
        const d2 = qx * qx + qy * qy + qz * qz;
        const hitR = p.hitRadius;
        const mine = s.owner && s.owner.isPlayer;
        const prox = s.type === 'HEI' ? (mine ? 9 : 5.5) : (s.type === 'HE' && s.owner && s.owner.def && s.owner.def.type !== 'plane') ? (mine ? 7 : 4) : 0;
        if (d2 < hitR * hitR || (prox && d2 < prox * prox)) {
          if (!best || tt < best.t) best = { t: tt, plane: p, prox: d2 >= hitR * hitR };
        }
      }
      // ---- world
      const wh = game.world.segmentHit(ax, ay, az, bx, by, bz, { step: 3 });
      if (wh && (!best || wh.t < best.t)) best = { ...wh, world: true };
      // advance
      s.dist += segLen * (best ? best.t : 1);
      if (best) {
        const hp = new THREE.Vector3(ax + dx * best.t, ay + dy * best.t, az + dz * best.t);
        this.shells.splice(i, 1);
        if (s.mesh) { game.scene.remove(s.mesh); s.mesh.geometry.dispose(); }
        if (best.tank) this.resolveTankHit(best.tank, s, best, hp);
        else if (best.plane) this.resolvePlaneHit(best.plane, s, hp, best.prox);
        else this.resolveWorldHit(s, best, hp);
        continue;
      }
      s.x = bx; s.y = by; s.z = bz;
      // near miss whoosh for the player
      if (playerTank && s.team !== playerTank.team && !s.whooshed && s.type !== 'MG') {
        const pc = playerTank.pos;
        const d2 = (bx - pc.x) ** 2 + (by - pc.y - 2) ** 2 + (bz - pc.z) ** 2;
        if (d2 < 64) { s.whooshed = true; audio.whoosh(new THREE.Vector3(bx, by, bz)); game.shake(0.12); }
      }
      if (s.type === 'ROCKET' && game.cameraNear(s, 300)) game.effects.puff(bx, by, bz, { cell: 1, life: 1.2, s0: 0.6, s1: 2.2, c0: [0.85, 0.85, 0.85], a0: 0.6, a1: 0, drag: 2 });
      if (s.life > (s.type === 'MG' ? 2.5 : s.type === 'BOMB' ? 20 : 7) || s.y < -40 || Math.abs(s.x) > 700 || Math.abs(s.z) > 700) { this.shells.splice(i, 1); if (s.mesh) game.scene.remove(s.mesh); continue; }
      if (s.type !== 'BOMB') vis.push(s);
      else if (s.mesh) { s.mesh.position.set(s.x, s.y, s.z); s.mesh.lookAt(s.x + s.vx, s.y + s.vy, s.z + s.vz); }
    }
    game.effects.setTracers(vis);
  }

  // ------------------------------------------------------------ tank intersection
  hitTank(t, ax, ay, az, dx, dy, dz) {
    const body = t.model.body;
    _inv.copy(body.matrixWorld).invert();
    _a.set(ax, ay, az).applyMatrix4(_inv);
    _b.set(ax + dx, ay + dy, az + dz).applyMatrix4(_inv);
    const ld = _d.copy(_b).sub(_a);
    const dm = t.dims;
    let best = null;
    // hull
    const hullMinY = Math.max(0.15, dm.hullBottom * 0.35);
    const hb = segBox(_a.x, _a.y, _a.z, ld.x, ld.y, ld.z, -dm.W / 2, hullMinY, -dm.L / 2, dm.W / 2, dm.hullTop, dm.L / 2);
    if (hb) best = { t: hb.t, zone: 'hull', axis: hb.axis, sign: hb.sign };
    const tdef = t.def.m.turret || { type: 'none' };
    // casemate
    if (t.def.m.casemate) {
      const c = t.def.m.casemate;
      const cb = segBox(_a.x, _a.y, _a.z, ld.x, ld.y, ld.z, -c.W / 2, dm.hullTop - 0.05, c.z - c.L / 2, c.W / 2, dm.hullTop + c.H, c.z + c.L / 2);
      if (cb && (!best || cb.t < best.t)) best = { t: cb.t, zone: 'turret', axis: cb.axis, sign: cb.sign, casemate: true };
    } else if (tdef.type !== 'none' && t.def.type !== 'truck' && t.def.type !== 'bunker') {
      // turret local
      const tp = t.model.turret.position;
      const cy = Math.cos(-t.turretYaw), sy = Math.sin(-t.turretYaw);
      const rx = _a.x - tp.x, ry = _a.y - tp.y, rz = _a.z - tp.z;
      const ox = rx * cy + rz * sy, oz = -rx * sy + rz * cy;
      const odx = ld.x * cy + ld.z * sy, odz = -ld.x * sy + ld.z * cy;
      const hw = (tdef.W || 2) / 2, hh = (tdef.H || 1) * (tdef.type === 'open' ? 0.9 : 1), hl = (tdef.L || 2) / 2;
      const tb = segBox(ox, ry, oz, odx, ld.y, odz, -hw, 0, -hl, hw, hh + 0.05, hl);
      if (tb && (!best || tb.t < best.t)) best = { t: tb.t, zone: 'turret', axis: tb.axis, sign: tb.sign, tLocal: true };
    }
    // gun barrel (approx box in gunPivot space, via world matrices)
    if (t.model.barrels && t.def.type !== 'truck') {
      const inv2 = new THREE.Matrix4().copy(t.model.recoil.matrixWorld).invert();
      const ga = _p.set(ax, ay, az).applyMatrix4(inv2);
      const gb = new THREE.Vector3(ax + dx, ay + dy, az + dz).applyMatrix4(inv2);
      const gd = gb.sub(ga);
      const r = (t.def.m.gun?.r || 0.08) * 1.6 + (t.def.m.gun?.twin ? 0.25 : 0);
      const gbx = segBox(ga.x, ga.y, ga.z, gd.x, gd.y, gd.z, -r, -r, 0.55, r, r, t.model.muzzleZ);
      if (gbx && (!best || gbx.t < best.t)) best = { t: gbx.t, zone: 'gun' };
    }
    if (best) {
      best.localPoint = new THREE.Vector3(_a.x + ld.x * best.t, _a.y + ld.y * best.t, _a.z + ld.z * best.t);
      best.localDir = ld.clone().normalize();
    }
    return best;
  }

  // ------------------------------------------------------------ resolve on tank
  resolveTankHit(tank, s, hit, worldPoint) {
    const game = this.game;
    const st = s.st;
    const shooter = s.owner && s.owner.kind ? s.owner : null;
    const effects = game.effects;
    const report = {
      target: tank, shooter, shell: s.type, point: worldPoint, zone: hit.zone, type: 'nonpen',
      modules: [], crewKO: 0, killed: false, ammoRack: false, fire: false, armor: 0, pen: 0, path: [], spall: [],
      entry: hit.localPoint.clone(), dir: hit.localDir.clone(), dist: s.dist,
    };
    if (!tank.alive) {
      effects.impactSparks(worldPoint, hit.localDir.clone().negate(), false);
      audio.hit(worldPoint, false);
      if (st.blast > 0) this.explode(worldPoint, s, null);
      return;
    }
    tank.lastHitBy = { shooter, kind: s.kind || (shooter && shooter.kind === 'plane' ? 'air' : 'gun'), shell: s.type, dist: s.dist, time: game.time };
    report.kind = s.kind;
    const caliberF = clamp((s.caliber || 75) / 75, 0.35, 2.2);
    const dm = tank.dims, A = tank.def.armor;
    // ------------------------------------ barrel hit
    if (hit.zone === 'gun') {
      const dmg = (st.blast > 0 ? 90 : 70) * caliberF;
      this.damageModule(tank, tank.modules.barrel, dmg, shooter, report);
      report.type = 'module';
      effects.impactSparks(worldPoint, hit.localDir.clone().negate(), false);
      audio.hit(worldPoint, true, tank.isPlayer);
      game.onHit(report);
      return;
    }
    // ------------------------------------ armor geometry
    const dirW = new THREE.Vector3(s.vx, s.vy, s.vz).normalize();
    const arm = this.armorAt(tank, hit);
    const { thick, angle, eff, trackZone } = arm;
    const n = arm.n.clone();
    if (hit.tLocal) n.applyAxisAngle(new THREE.Vector3(0, 1, 0), tank.turretYaw); // back to body frame
    const isHE = s.type === 'HE' || s.type === 'BOMB' || s.type === 'ROCKET';
    let pen = s.shell ? s.shell.pen : (s.pen || 20);
    if (!isHE) pen *= 1 - st.decay * (s.dist / 1000);
    report.armor = Math.round(eff); report.pen = Math.round(pen); report.angle = Math.round(angle);
    // track absorbs a bit
    if (trackZone) {
      const tr = hit.localPoint.x < 0 ? tank.modules.trackL : tank.modules.trackR;
      this.damageModule(tank, tr, (isHE ? 110 : 75) * caliberF, shooter, report);
      pen -= 20;
    }
    // ------------------------------------ ricochet
    const overmatch = (s.caliber || 0) > thick * 2.8;
    if (!isHE && !overmatch && angle > st.ric - 4) {
      const p = smoothstep(st.ric - 4, st.ric + 7, angle);
      if (Math.random() < p) {
        report.type = 'ricochet';
        effects.impactSparks(worldPoint, n.clone().transformDirection(tank.model.body.matrixWorld), true);
        audio.ricochet(worldPoint);
        // deflected harmless shell
        const nW = n.clone().transformDirection(tank.model.body.matrixWorld);
        const v = new THREE.Vector3(s.vx, s.vy, s.vz);
        v.sub(nW.clone().multiplyScalar(2 * v.dot(nW))).multiplyScalar(0.45);
        v.x += rand(-20, 20); v.y += rand(0, 30); v.z += rand(-20, 20);
        this.shells.push({ ...s, x: worldPoint.x + nW.x * 0.3, y: worldPoint.y + nW.y * 0.3, z: worldPoint.z + nW.z * 0.3, vx: v.x, vy: v.y, vz: v.z, life: 5.6, type: 'MG', st: SHELLS.MG, shell: { pen: 0, vel: 0 }, owner: null, team: -1, color: s.color, w: s.w * 0.7, ric: true });
        tank.bounces++;
        game.onHit(report);
        return;
      }
    }
    // ------------------------------------ penetration?
    const local = hit.localPoint.clone();
    if (hit.tLocal) {
      // convert turret local point/dir back to body frame for module math: hit.localPoint already in body frame
    }
    const D = hit.localDir.clone();
    if (pen >= eff) {
      report.type = 'pen';
      tank.hitFlash = 1;
      if (isHE) {
        const c = local.clone().addScaledVector(D, 0.35);
        const big = s.type === 'BOMB' ? 2.2 : s.type === 'ROCKET' ? 1.4 : 1;
        this.applyBlast(tank, c, (st.blast * 0.75 + 0.6) * Math.sqrt(caliberF) * big, 170 * caliberF * big, shooter, report);
        this.applySpall(tank, c, D, st.spall + 4, 70, 30 * caliberF, shooter, report);
        report.path.push([local.clone(), c.clone()]);
        effects.explosion(worldPoint, 0.7 * Math.sqrt(caliberF) * big, { dirt: false, scorch: false });
      } else if (s.type === 'MG' && s.owner && s.owner.kind === 'plane') {
        // aircraft cannon strafing: small burst of damage around the impact point
        const gdmg = s.owner.def.guns.dmg * (s.owner.isPlayer ? 1.6 : 1);
        this.applyBlast(tank, local.clone().addScaledVector(D, 0.4), 1.3, gdmg, shooter, report);
        report.path.push([local.clone(), local.clone().addScaledVector(D, 0.8)]);
      } else if (s.type === 'APHE') {
        const fuse = local.clone().addScaledVector(D, st.fuse);
        this.applyPath(tank, local, D, st.fuse, 0.32, st.dmg * caliberF, shooter, report);
        this.applyBlast(tank, fuse, st.blast * Math.sqrt(caliberF), 150 * caliberF, shooter, report);
        this.applySpall(tank, fuse, D, st.spall, st.cone, 32 * caliberF, shooter, report);
        report.path.push([local.clone(), fuse.clone()]);
        report.burst = fuse.clone();
      } else {
        const pathLen = st.path * (s.type === 'HEI' || s.type === 'MG' ? 1 : clamp(0.7 + (pen - eff) / 120, 0.7, 1.4));
        const end = local.clone().addScaledVector(D, pathLen);
        this.applyPath(tank, local, D, pathLen, s.type === 'MG' ? 0.15 : 0.35, st.dmg * caliberF, shooter, report);
        if (st.blast > 0) this.applyBlast(tank, local.clone().addScaledVector(D, 0.4), st.blast, 60 * caliberF, shooter, report);
        this.applySpall(tank, local, D, st.spall, st.cone, 28 * caliberF, shooter, report);
        report.path.push([local.clone(), end]);
      }
      effects.impactSparks(worldPoint, dirW.clone().negate(), false);
      audio.hit(worldPoint, true, tank.isPlayer);
    } else {
      report.type = 'nonpen';
      effects.impactSparks(worldPoint, dirW.clone().negate(), false);
      audio.hit(worldPoint, false, tank.isPlayer);
      if (isHE) {
        // external blast damage only
        report.type = 'he';
        this.externalBlast(tank, worldPoint, st.blast * Math.sqrt(caliberF) * (s.type === 'BOMB' ? 2.5 : 1), pen, shooter, report, true);
        effects.explosion(worldPoint, 0.6 * Math.sqrt(caliberF), { dirt: false, scorch: false });
      } else if (st.blast > 0 && s.type === 'HEI') {
        this.externalBlast(tank, worldPoint, 1.2, pen, shooter, report, true);
      }
      tank.bounces++;
    }
    if (isHE && s.type !== 'HE') this.explode(worldPoint, s, tank);
    game.onHit(report);
  }

  // armour thickness / slope at a hit (shared with the crosshair pen indicator)
  armorAt(tank, hit) {
    if (!hit) return null;
    if (hit.zone === 'gun') return { gun: true, thick: 0, eff: 0, angle: 0, n: new THREE.Vector3(0, 1, 0) };
    const A = tank.def.armor, dm = tank.dims;
    let thick, n = new THREE.Vector3(), trackZone = false;
    let dirL = hit.localDir.clone();
    if (hit.tLocal) {
      const c = Math.cos(-tank.turretYaw), si = Math.sin(-tank.turretYaw);
      dirL = new THREE.Vector3(dirL.x * c + dirL.z * si, dirL.y, -dirL.x * si + dirL.z * c);
    }
    const face = faceName(hit.axis, hit.sign);
    if (hit.zone === 'hull') {
      if (face === 'front') {
        const lower = hit.localPoint.y < dm.hullBottom + tank.def.m.hullH * 0.42;
        const g = (lower ? -A.glacis * 0.55 : A.glacis) * DEG;
        thick = A.hf * (lower ? 0.85 : 1);
        n.set(0, Math.sin(g), Math.cos(g));
      } else if (face === 'rear') { thick = A.hr; n.set(0, 0.15, -1).normalize(); }
      else if (face === 'left' || face === 'right') {
        thick = A.hs; n.set(face === 'left' ? -1 : 1, 0, 0);
        if (hit.localPoint.y < (tank.def.m.trackH || 0.9) * 0.95 && tank.modules.trackL) trackZone = true;
      } else if (face === 'top') { thick = A.top; n.set(0, 1, 0); }
      else { thick = A.top * 0.7; n.set(0, -1, 0); }
    } else {
      if (face === 'front') { const g = (A.tAng || 0) * DEG; thick = A.tf; n.set(0, Math.sin(g), Math.cos(g)); }
      else if (face === 'rear') { thick = A.tr; n.set(0, 0, -1); }
      else if (face === 'left' || face === 'right') { thick = A.ts; n.set(face === 'left' ? -1 : 1, 0, 0); }
      else { thick = Math.max(8, A.top * (tank.def.m.turret?.type === 'open' ? 0.15 : 1)); n.set(0, 1, 0); }
    }
    thick *= tank.armorMul;
    const cosT = clamp(-dirL.dot(n), 0, 1);
    const angle = Math.acos(cosT) / DEG;
    const eff = thick / Math.max(cosT, 0.1);
    return { thick, n, angle, eff, trackZone, face };
  }

  // ------------------------------------------------------------ damage helpers
  moduleList(tank) {
    // returns all crew & modules with body-frame positions
    const out = [];
    const tp = tank.model.turret.position;
    const cy = Math.cos(tank.turretYaw), sy = Math.sin(tank.turretYaw);
    const xf = (m) => {
      if (!m.turret) return new THREE.Vector3(m.x, m.y, m.z);
      if (tank.def.m.casemate || !tank.def.m.turret || tank.def.m.turret.type === 'none') return new THREE.Vector3(m.x, m.y, m.z);
      return new THREE.Vector3(tp.x + m.x * cy + m.z * sy, tp.y + m.y, tp.z - m.x * sy + m.z * cy);
    };
    for (const c of tank.crew) out.push({ ref: c, crew: true, p: xf(c), r: c.r });
    for (const [k, m] of Object.entries(tank.modules)) {
      if (k === 'barrel' || k === 'trackL' || k === 'trackR') continue;
      out.push({ ref: m, crew: false, p: xf(m), r: m.r, key: k });
    }
    return out;
  }

  applyPath(tank, start, dir, len, radius, dmg, shooter, report) {
    for (const m of this.moduleList(tank)) {
      const rel = m.p.clone().sub(start);
      const along = clamp(rel.dot(dir), 0, len);
      const closest = start.clone().addScaledVector(dir, along);
      const d = closest.distanceTo(m.p);
      if (d < m.r + radius) {
        const f = (1 - (along / len) * 0.45) * (1 - d / (m.r + radius) * 0.4);
        this.hitThing(tank, m, dmg * f, shooter, report);
      }
    }
  }
  applyBlast(tank, center, radius, dmg, shooter, report) {
    for (const m of this.moduleList(tank)) {
      const d = m.p.distanceTo(center);
      if (d < radius + m.r) this.hitThing(tank, m, dmg * Math.pow(1 - d / (radius + m.r), 0.6), shooter, report);
    }
  }
  applySpall(tank, start, dir, n, cone, dmg, shooter, report) {
    const list = this.moduleList(tank);
    for (let i = 0; i < n; i++) {
      const sp = cone * DEG * Math.sqrt(Math.random());
      const a = Math.random() * Math.PI * 2;
      // random direction in cone around dir
      const perp1 = new THREE.Vector3(0, 1, 0).cross(dir); if (perp1.lengthSq() < 0.01) perp1.set(1, 0, 0); perp1.normalize();
      const perp2 = dir.clone().cross(perp1).normalize();
      const fd = dir.clone().multiplyScalar(Math.cos(sp)).addScaledVector(perp1, Math.sin(sp) * Math.cos(a)).addScaledVector(perp2, Math.sin(sp) * Math.sin(a));
      const len = 2.8;
      let bestT = Infinity, bestM = null;
      for (const m of list) {
        const rel = m.p.clone().sub(start);
        const along = rel.dot(fd);
        if (along < 0 || along > len) continue;
        const d = start.clone().addScaledVector(fd, along).distanceTo(m.p);
        if (d < m.r && along < bestT) { bestT = along; bestM = m; }
      }
      report.spall.push([start.clone(), start.clone().addScaledVector(fd, bestM ? bestT : len * 0.7)]);
      if (bestM) this.hitThing(tank, bestM, dmg * rand(0.6, 1.2), shooter, report);
    }
  }
  hitThing(tank, m, dmg, shooter, report) {
    if (!tank.alive) return;
    if (m.crew) {
      const wasAlive = m.ref.alive;
      if (!wasAlive) return;
      const ko = tank.damageCrew(m.ref, dmg, shooter, 'crew');
      const entry = report.modules.find((x) => x.ref === m.ref);
      if (entry) entry.state = ko ? 2 : 1;
      else report.modules.push({ ref: m.ref, name: CREW_NAMES[m.ref.role] || m.ref.role, crew: true, state: ko ? 2 : 1 });
      if (ko) report.crewKO++;
      if (!tank.alive) report.killed = true;
    } else this.damageModule(tank, m.ref, dmg, shooter, report);
  }
  damageModule(tank, mod, dmg, shooter, report) {
    if (!mod || !tank.alive) return;
    const before = mod.hp;
    mod.hp = Math.max(0, mod.hp - dmg);
    const destroyed = before > 0 && mod.hp <= 0;
    const state = mod.hp <= 0 ? 2 : mod.hp < mod.max * 0.6 ? 1 : 0;
    if (state === 0 && dmg < 10) return;
    const name = MODULE_INFO[mod.name]?.name || mod.name;
    const entry = report.modules.find((x) => x.ref === mod);
    if (entry) entry.state = Math.max(entry.state, state);
    else report.modules.push({ ref: mod, name, crew: false, state: Math.max(1, state), key: mod.name });
    if (mod.name === 'ammo' && dmg > 20) {
      const total = tank.ammo.reduce((a, b) => a + b, 0), max = tank.ammoMax.reduce((a, b) => a + b, 0) || 1;
      const frac = tank.def.auto ? 0.6 : total / max;
      const chance = destroyed ? 0.4 + 0.55 * frac : (dmg / mod.max) * 0.35 * frac;
      if (Math.random() < chance) {
        report.ammoRack = true; report.killed = true;
        tank.destroy(shooter, 'ammo', true);
        return;
      }
    }
    if ((mod.name === 'fuel' && Math.random() < (destroyed ? 0.55 : 0.2)) || (mod.name === 'engine' && Math.random() < (destroyed ? 0.3 : 0.08))) {
      if (!tank.burning) { tank.igniteFire(shooter); report.fire = true; }
    }
  }

  // HE / bomb / arty blast against a tank from outside
  externalBlast(tank, worldPos, radius, hePen, shooter, report, direct = false) {
    if (!tank.alive) return;
    _inv.copy(tank.model.body.matrixWorld).invert();
    const lp = worldPos.clone().applyMatrix4(_inv);
    const dm = tank.dims;
    const cx = clamp(lp.x, -dm.W / 2, dm.W / 2), cy = clamp(lp.y, 0, dm.H), cz = clamp(lp.z, -dm.L / 2, dm.L / 2);
    const d = Math.hypot(lp.x - cx, lp.y - cy, lp.z - cz);
    if (d > radius) return;
    const p = clamp(1 - d / radius, 0, 1);
    const A = tank.def.armor;
    let thin;
    if (lp.y > dm.hullTop * 0.9) thin = A.top;
    else if (Math.abs(lp.x) > dm.W / 2) thin = A.hs;
    else thin = lp.z > 0 ? A.hf : A.hr;
    const openTop = tank.def.m.turret && tank.def.m.turret.type === 'open';
    if (hePen * (0.4 + p * 0.8) >= thin * tank.armorMul || (openTop && p > 0.3 && lp.y > dm.hullTop * 0.7)) {
      report.type = 'pen';
      const inner = new THREE.Vector3(cx * 0.7, Math.min(cy, dm.hullTop - 0.3), cz * 0.7);
      this.applyBlast(tank, inner, 1.4 + p * 1.2, 150 * p + 40, shooter, report);
      tank.hitFlash = 1;
    } else {
      // tracks & barrel
      if (lp.y < 1.5 && Math.abs(lp.x) > dm.W * 0.3) {
        const tr = lp.x < 0 ? tank.modules.trackL : tank.modules.trackR;
        if (tr) this.damageModule(tank, tr, 90 * p, shooter, report);
      }
      if (tank.modules.barrel && p > 0.4 && lp.y > dm.hullTop) this.damageModule(tank, tank.modules.barrel, 50 * p, shooter, report);
      // concussion
      if (p > 0.6) for (const c of tank.crew) if (c.alive && Math.random() < 0.3) tank.damageCrew(c, 12 * p, shooter, 'blast');
    }
  }

  explode(worldPos, s, exclude) {
    const st = s.st;
    const game = this.game;
    const size = s.type === 'BOMB' ? 2.4 * (s.bombSize || 1) : s.type === 'ROCKET' ? 1.2 : clamp((s.caliber || 75) / 90, 0.5, 1.8);
    const radius = (st.blast || 2) * (s.type === 'BOMB' ? (s.bombSize || 1) : Math.sqrt(clamp((s.caliber || 75) / 75, 0.4, 2.2)));
    const hePen = s.type === 'BOMB' ? 85 * (s.bombSize || 1) : s.type === 'ROCKET' ? 45 : (s.shell ? s.shell.pen : 20);
    for (const t of game.tanks) {
      if (t === exclude || !t.alive) continue;
      if (t.pos.distanceTo(worldPos) > radius + t.radius + 1) continue;
      const report = { target: t, shooter: s.owner && s.owner.kind ? s.owner : null, shell: s.type, point: worldPos.clone(), type: 'he', modules: [], crewKO: 0, killed: false, ammoRack: false, fire: false, path: [], spall: [], splash: true, kind: s.kind };
      t.lastHitBy = { shooter: report.shooter, kind: s.kind || (report.shooter && report.shooter.kind === 'plane' ? 'air' : 'gun'), shell: s.type, dist: s.dist, time: game.time };
      this.externalBlast(t, worldPos, radius, hePen, report.shooter, report);
      if (report.modules.length) game.onHit(report);
    }
    // buildings
    for (const o of game.world.obstacles) {
      if (!o.alive || o.indestructible) continue;
      const d = Math.hypot(o.x - worldPos.x, o.z - worldPos.z) - o.r;
      if (d < radius * 1.5) {
        const dmg = (s.type === 'BOMB' ? 2500 : s.type === 'ROCKET' ? 400 : 60 * size * size + 40) * (1 - clamp(d / (radius * 1.5), 0, 1));
        if (game.world.damageObstacle(o, dmg)) game.onBuildingDestroyed(o, s.owner);
      }
    }
    // trees near big blasts
    if (size > 1.2) for (const tr of game.world.treesNear(worldPos.x, worldPos.z)) {
      if (!tr.alive) continue;
      const dx = tr.x - worldPos.x, dz = tr.z - worldPos.z;
      if (dx * dx + dz * dz < radius * radius * 0.8) game.world.knockTree(tr, dx, dz);
    }
    if (game.player && game.player.alive) {
      const d = game.player.pos.distanceTo(worldPos);
      if (d < 40) game.shake(clamp((1 - d / 40) * size * 0.8, 0, 1.2));
    }
  }

  resolveWorldHit(s, hit, p) {
    const game = this.game, effects = game.effects, st = s.st;
    const isHE = st.blast > 0;
    const water = game.world.waterDepth(p.x, p.z) > 0.2 && hit.type === 'terrain' && p.y <= game.world.waterLevel + 0.3;
    if (water) { effects.waterSplash(p, isHE ? 1.4 : 0.8); audio.thud(p, 0.3); }
    if (hit.type === 'terrain') {
      if (s.type === 'BOMB') { effects.explosion(p, 2.4 * (s.bombSize || 1)); audio.explosion(p, 2.2); }
      else if (s.type === 'ROCKET') { effects.explosion(p, 1.2); audio.explosion(p, 1.1); }
      else if (s.type === 'HE') { effects.explosion(p, clamp((s.caliber || 75) / 110, 0.4, 1.4)); audio.explosion(p, 0.7); }
      else if (s.type !== 'MG' || Math.random() < 0.3) { effects.groundImpact(p, s.type === 'MG' ? 0.3 : clamp((s.caliber || 75) / 90, 0.4, 1.3)); if (s.type !== 'MG') audio.thud(p, 0.35); }
      if (s.type === 'APHE' && s.life > 0.05) effects.explosion(p, 0.35, { scorch: false });
    } else {
      // obstacle
      const o = hit.obstacle;
      effects.impactSparks(p, new THREE.Vector3(0, 1, 0), false);
      if (isHE || s.type === 'BOMB' || s.type === 'ROCKET') { effects.explosion(p, s.type === 'BOMB' ? 2.2 : 0.8); audio.explosion(p, 0.8); }
      else { effects.puff(p.x, p.y, p.z, { cell: 1, life: 1.5, s0: 1.5, s1: 4, c0: [0.85, 0.8, 0.72], a0: 0.8, a1: 0, vy: 1 }); audio.thud(p, 0.4); }
      if (o && o.alive && !o.indestructible) {
        const dmg = s.type === 'MG' ? 4 : isHE ? 120 * clamp((s.caliber || 75) / 75, 0.5, 2.5) : 50;
        if (game.world.damageObstacle(o, dmg)) game.onBuildingDestroyed(o, s.owner);
      }
    }
    if (isHE || s.type === 'BOMB' || s.type === 'ROCKET') this.explode(p, s, null);
    if (s.owner && s.owner.isPlayer) game.onPlayerMiss(s);
  }

  resolvePlaneHit(plane, s, p, prox) {
    const game = this.game;
    let dmg = s.type === 'HEI' ? (prox ? 22 : 38) : s.type === 'MG' ? 10 : s.type === 'HE' ? (prox ? 60 : 140) : 120;
    if (s.owner && s.owner.kind === 'plane') dmg = s.owner.def.guns.dmg;
    if (plane.isPlayer) dmg *= 0.4; // the player's strike plane is deliberately tough
    game.effects.puff(p.x, p.y, p.z, { additive: true, cell: 2, life: 0.15, s0: prox ? 3 : 2, s1: 1, c0: [1, 0.8, 0.4], a0: 1, a1: 0 });
    game.effects.puff(p.x, p.y, p.z, { cell: 1, life: 1, s0: 1.2, s1: 3, c0: [0.25, 0.24, 0.23], a0: 0.8, a1: 0 });
    plane.damage(dmg, s.owner && s.owner.kind ? s.owner : null);
  }
}

function faceName(axis, sign) {
  // sign is the side of the slab we entered from: -1 => min face, +1 => max face
  if (axis === 2) return sign < 0 ? 'rear' : 'front';
  if (axis === 0) return sign < 0 ? 'left' : 'right';
  return sign < 0 ? 'bottom' : 'top';
}
