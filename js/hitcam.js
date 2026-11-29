// ---------------------------------------------------------------------------
// X-ray hit camera: picture-in-picture view of the shell's path through the
// target with every damaged module and crew member highlighted.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { clamp } from './utils.js';

const COL = { ok: 0x8fd18a, dmg: 0xffc93c, dead: 0xff3b30, crewOk: 0x9fd8ff, crewDmg: 0xff9f43, crewDead: 0x241c1c, hull: 0x9fd6ff };

export class HitCam {
  constructor() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x10202c);
    this.cam = new THREE.PerspectiveCamera(36, 1.6, 0.1, 100);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x334455, 2.2));
    const dl = new THREE.DirectionalLight(0xffffff, 1.5); dl.position.set(3, 5, 2); this.scene.add(dl);
    // grid floor
    const grid = new THREE.GridHelper(20, 20, 0x2c4a5e, 0x1b3444);
    grid.position.y = -0.01;
    this.scene.add(grid);
    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.active = false;
    this.t = 0;
    this.duration = 3.2;
    this.report = null;
    this.rect = { x: 0, y: 0, w: 320, h: 200 };
  }

  show(report, duration = 3.2) {
    this.clear();
    this.report = report;
    this.active = true;
    this.t = 0;
    this.duration = duration;
    const tank = report.target;
    const dm = tank.dims, def = tank.def;
    // hull ghost
    const hullMat = new THREE.MeshBasicMaterial({ color: COL.hull, transparent: true, opacity: 0.1, depthWrite: false });
    const edgeMat = new THREE.LineBasicMaterial({ color: COL.hull, transparent: true, opacity: 0.75 });
    const addBox = (w, h, d, x, y, z, ry = 0, parent = this.root) => {
      const g = new THREE.BoxGeometry(w, h, d);
      const m = new THREE.Mesh(g, hullMat); m.position.set(x, y, z); m.rotation.y = ry;
      const e = new THREE.LineSegments(new THREE.EdgesGeometry(g), edgeMat); m.add(e);
      parent.add(m);
      return m;
    };
    const hullMinY = Math.max(0.15, dm.hullBottom * 0.35);
    addBox(dm.W, dm.hullTop - hullMinY, dm.L, 0, (dm.hullTop + hullMinY) / 2, 0);
    const t = def.m.turret || { type: 'none' };
    if (def.m.casemate) {
      const c = def.m.casemate;
      addBox(c.W, c.H, c.L, 0, dm.hullTop + c.H / 2, c.z);
    } else if (t.type !== 'none' && def.type !== 'truck' && def.type !== 'bunker') {
      const tg = new THREE.Group();
      tg.position.copy(tank.model.turret.position);
      tg.rotation.y = tank.turretYaw;
      this.root.add(tg);
      addBox(t.W, t.H, t.L, 0, t.H / 2, 0, 0, tg);
      // gun
      const gl = def.m.gun.len;
      const gun = addBox(0.18, 0.18, gl, 0, dm.gunY, dm.mantletZ + gl / 2 + 0.3, 0, tg);
      gun.rotation.x = -tank.gunPitch;
    }
    // modules & crew (positions in body frame at the moment of the hit)
    const list = report.moduleList || [];
    const sph = new THREE.SphereGeometry(1, 14, 10);
    const capsule = new THREE.CapsuleGeometry(0.22, 0.45, 4, 8);
    for (const m of list) {
      const hit = report.modules.find((x) => x.ref === m.ref);
      let color;
      if (m.crew) color = !m.ref.alive ? COL.crewDead : hit ? COL.crewDmg : COL.crewOk;
      else color = m.ref.hp <= 0 ? COL.dead : (hit || m.ref.hp < m.ref.max * 0.6) ? COL.dmg : COL.ok;
      const mat = new THREE.MeshLambertMaterial({ color, emissive: hit ? new THREE.Color(color).multiplyScalar(0.35) : 0x000000, transparent: !hit, opacity: hit ? 1 : 0.55 });
      const mesh = new THREE.Mesh(m.crew ? capsule : sph, mat);
      mesh.position.copy(m.p);
      if (!m.crew) mesh.scale.setScalar(m.r * 0.85);
      if (m.crew && !m.ref.alive) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.05, 6, 20), new THREE.MeshBasicMaterial({ color: COL.dead }));
        ring.rotation.x = Math.PI / 2; mesh.add(ring);
      }
      this.root.add(mesh);
    }
    // shell path
    const pathMat = new THREE.MeshBasicMaterial({ color: 0xffe066 });
    const addBeam = (a, b, r, mat) => {
      const len = a.distanceTo(b);
      if (len < 0.01) return;
      const g = new THREE.CylinderGeometry(r, r, len, 6); g.rotateX(Math.PI / 2); g.translate(0, 0, len / 2);
      const m = new THREE.Mesh(g, mat);
      m.position.copy(a); m.lookAt(b);
      this.root.add(m);
      return m;
    };
    const entry = report.entry || new THREE.Vector3();
    const dir = report.dir || new THREE.Vector3(0, 0, -1);
    // incoming trajectory
    addBeam(entry.clone().addScaledVector(dir, -4), entry, 0.05, new THREE.MeshBasicMaterial({ color: report.type === 'ricochet' ? 0xb0b0b0 : 0xffe066 }));
    if (report.type === 'ricochet') {
      const out = dir.clone(); out.y = Math.abs(out.y) + 0.6; out.normalize();
      addBeam(entry, entry.clone().addScaledVector(out, 3), 0.04, new THREE.MeshBasicMaterial({ color: 0xb0b0b0 }));
    }
    for (const [a, b] of report.path || []) addBeam(a, b, 0.07, pathMat);
    const spallMat = new THREE.MeshBasicMaterial({ color: 0xff7b30 });
    for (const [a, b] of report.spall || []) addBeam(a, b, 0.025, spallMat);
    if (report.burst) {
      const burst = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 8), new THREE.MeshBasicMaterial({ color: 0xff8a3d, transparent: true, opacity: 0.6 }));
      burst.position.copy(report.burst); this.root.add(burst);
      this.burst = burst;
    }
    // impact marker
    const mk = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    mk.position.copy(entry); this.root.add(mk);
    // camera framing: from the shooter's side
    this.camDir = dir.clone().negate();
    this.camDir.y = Math.max(0.35, this.camDir.y + 0.35);
    this.camDir.normalize();
    this.camDist = Math.max(dm.L, dm.W * 1.6) * 1.55 + 2;
    this.center = new THREE.Vector3(0, dm.H * 0.45, 0);
  }

  clear() {
    for (const c of [...this.root.children]) {
      this.root.remove(c);
      c.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    }
    this.burst = null;
  }

  update(dt) {
    if (!this.active) return;
    this.t += dt;
    if (this.t > this.duration) { this.active = false; this.clear(); return; }
    const a = Math.sin(this.t * 0.8) * 0.5;
    const d = this.camDir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), a);
    this.cam.position.copy(this.center).addScaledVector(d, this.camDist);
    this.cam.lookAt(this.center);
    if (this.burst) { const k = (this.t * 2) % 1; this.burst.scale.setScalar(1 + k * 2); this.burst.material.opacity = 0.6 * (1 - k); }
  }

  render(renderer, rect) {
    if (!this.active) return;
    const h = renderer.domElement.clientHeight;
    this.cam.aspect = rect.w / rect.h; this.cam.updateProjectionMatrix();
    renderer.setScissorTest(true);
    renderer.setScissor(rect.x, h - rect.y - rect.h, rect.w, rect.h);
    renderer.setViewport(rect.x, h - rect.y - rect.h, rect.w, rect.h);
    renderer.render(this.scene, this.cam);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, renderer.domElement.clientWidth, h);
  }
}
