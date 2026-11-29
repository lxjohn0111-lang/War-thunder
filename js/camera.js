// ---------------------------------------------------------------------------
// Camera controller: third-person orbit, gunner sight, plane chase, kill cam
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { clamp, damp, lerp, DEG, angleDiff } from './utils.js';

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();

export class CameraController {
  constructor(camera, battle) {
    this.cam = camera;
    this.battle = battle;
    this.mode = 'third';
    this.yaw = 0; this.pitch = -0.08;
    this.dist = 13; this.distTarget = 13;
    this.zoomIdx = 0;
    this.baseFov = 62;
    this.trauma = 0;
    this.fovKick = 0;
    this.pos = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.focus = null;
    this.introT = 0;
    this.orbitT = 0;
    this.sens = 1;
    this.invertY = false;
    this.t = 0;
  }

  dir(out = new THREE.Vector3()) {
    return out.set(Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch));
  }

  setMode(m) {
    if (m === this.mode) return;
    this.mode = m;
    if (m === 'sniper') this.zoomIdx = Math.max(0, this.zoomIdx);
  }

  shake(a) { this.trauma = clamp(this.trauma + a, 0, 1.2); }

  look2(dx, dy, scale = 1) {
    const s = 0.0022 * this.sens * scale;
    this.yaw -= dx * s;
    this.pitch -= dy * s * (this.invertY ? -1 : 1);
  }

  update(dt, target) {
    this.t += dt;
    const cam = this.cam;
    const world = this.battle.world;
    let fov = this.baseFov;
    if (this.mode === 'intro' && target) {
      // cinematic swoop down onto the player tank
      this.introT += dt;
      const k = clamp(this.introT / 3.2, 0, 1);
      const e = 1 - Math.pow(1 - k, 3);
      const tp = target.pos;
      const behindYaw = target.yaw + Math.PI;
      const startA = behindYaw + 1.6, endA = this.yaw + Math.PI;
      const a = lerp(startA, endA, e);
      const dist = lerp(70, this.dist, e);
      const h = lerp(45, 4.5, e);
      this.pos.set(tp.x + Math.sin(a) * dist, tp.y + h, tp.z + Math.cos(a) * dist);
      this.look.set(tp.x, tp.y + 2.2, tp.z);
      cam.position.copy(this.pos); cam.lookAt(this.look);
      if (k >= 1) this.mode = 'third';
    } else if ((this.mode === 'third' || this.mode === 'sniper') && target) {
      this.pitch = clamp(this.pitch, this.mode === 'sniper' ? -0.35 : -0.75, this.mode === 'sniper' ? 0.5 : 0.62);
      const d = this.dir(_v);
      if (this.mode === 'third') {
        this.dist = damp(this.dist, this.distTarget, 8, dt);
        const pivot = _v2.set(target.pos.x, target.pos.y + 2.4 + target.dims.H * 0.25, target.pos.z);
        const dist = this.dist * (target.def.type === 'boss' ? 1.5 : 1);
        let px = pivot.x - d.x * dist, py = pivot.y - d.y * dist + 1.0, pz = pivot.z - d.z * dist;
        // keep above terrain (and pull in if blocked)
        const gy = world.groundAt(px, pz) + 1.2;
        if (py < gy) py = gy;
        const hit = world.segmentHit(pivot.x, pivot.y, pivot.z, px, py, pz, { step: 2, terrain: true, obstacles: true });
        if (hit && hit.t < 1) { const t = Math.max(0.15, hit.t - 0.08); px = lerp(pivot.x, px, t); py = lerp(pivot.y, py, t) + 0.3; pz = lerp(pivot.z, pz, t); }
        // never let the camera end up inside a tree crown: slide it in toward the tank
        const inTree = (x, y, z) => {
          for (const t of world.treesNear(x, z)) {
            if (!t.alive) continue;
            const cy = t.y + (t.bush ? 0.6 : 3.8) * t.s, r = (t.bush ? 1.3 : 2.7) * t.s;
            if ((x - t.x) ** 2 + (y - cy) ** 2 + (z - t.z) ** 2 < r * r) return true;
          }
          return false;
        };
        for (let k = 0; k < 16 && inTree(px, py, pz); k++) {
          px = lerp(px, pivot.x, 0.14); py = lerp(py, pivot.y + 0.6, 0.14); pz = lerp(pz, pivot.z, 0.14);
        }
        this.pos.set(px, py, pz);
        cam.position.copy(this.pos);
        this.look.copy(this.pos).addScaledVector(d, 50);
        cam.lookAt(this.look);
      } else {
        // gunner sight
        const gp = target.turretWorldPos(_v2);
        const up = target.dims.H - target.dims.gunY - target.dims.turretY > 0 ? 0.5 : 0.4;
        this.pos.set(gp.x, gp.y + up, gp.z);
        // offset slightly forward so the mantlet isn't in view
        this.pos.addScaledVector(d, 1.2);
        cam.position.copy(this.pos);
        this.look.copy(this.pos).addScaledVector(d, 50);
        cam.lookAt(this.look);
        const zl = target.zoomLevels || [2.5, 4.5];
        fov = this.baseFov / zl[Math.min(this.zoomIdx, zl.length - 1)];
      }
    } else if (this.mode === 'plane' && target) {
      this.pitch = clamp(this.pitch, -1.3, 1.3);
      const d = this.dir(_v);
      const p = target.pos;
      const back = 16 + target.def.m.len * 0.6;
      let px = p.x - d.x * back, py = p.y - d.y * back + 3.5, pz = p.z - d.z * back;
      const gy = world.groundAt(px, pz) + 1.5;
      if (py < gy) py = gy;
      this.pos.set(px, py, pz);
      cam.position.copy(this.pos);
      this.look.copy(p).addScaledVector(d, 60);
      cam.lookAt(this.look);
      fov = this.baseFov + clamp((target.speed - target.def.speed) * 0.4, -4, 10);
    } else if (this.mode === 'orbit' && this.focus) {
      this.orbitT += dt;
      const f = this.focus.pos || this.focus;
      const a = this.orbitT * 0.35 + this.yaw;
      const dist = this.orbitDist || 16;
      this.pos.set(f.x + Math.sin(a) * dist, f.y + 6 + Math.sin(this.orbitT * 0.4) * 1.5, f.z + Math.cos(a) * dist);
      const gy = world.groundAt(this.pos.x, this.pos.z) + 2;
      if (this.pos.y < gy) this.pos.y = gy;
      cam.position.copy(this.pos);
      cam.lookAt(f.x, f.y + 2, f.z);
    } else if (this.mode === 'arty' && target) {
      // high top-down view for the artillery marker
      const d = this.dir(_v);
      const p = target.pos;
      this.pos.set(p.x - d.x * 30, p.y + 70, p.z - d.z * 30);
      cam.position.copy(this.pos);
      cam.lookAt(this.artyPoint || p);
    }
    // FOV & shake
    this.fovKick = damp(this.fovKick, 0, 6, dt);
    const tf = fov + this.fovKick;
    if (Math.abs(cam.fov - tf) > 0.01) { cam.fov = this.mode === 'sniper' ? tf : damp(cam.fov, tf, 10, dt); cam.updateProjectionMatrix(); }
    if (this.trauma > 0) {
      const s = this.trauma * this.trauma * (this.mode === 'sniper' ? 0.25 : 1);
      const t = this.t * 40;
      cam.rotateX(Math.sin(t * 1.1) * 0.025 * s);
      cam.rotateY(Math.sin(t * 0.9 + 3) * 0.025 * s);
      cam.rotateZ(Math.sin(t * 1.3 + 7) * 0.035 * s);
      cam.position.x += Math.sin(t * 1.7) * 0.25 * s;
      cam.position.y += Math.sin(t * 2.1 + 1) * 0.25 * s;
      this.trauma = Math.max(0, this.trauma - dt * 1.6);
    }
  }
}
