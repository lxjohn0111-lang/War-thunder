// ---------------------------------------------------------------------------
// Visual effects: GPU particles, debris, tracers, decals, flash lights
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { particleAtlas, decalTexture, toon } from './toon.js';
import { rand, clamp } from './utils.js';

const MAXP = 5000;

class ParticleLayer {
  constructor(scene, additive) {
    this.n = 0;
    this.max = MAXP;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(MAXP * 3);
    this.col = new Float32Array(MAXP * 4);
    this.size = new Float32Array(MAXP);
    this.cell = new Float32Array(MAXP);
    this.rot = new Float32Array(MAXP);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aCell', new THREE.BufferAttribute(this.cell, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aRot', new THREE.BufferAttribute(this.rot, 1).setUsage(THREE.DynamicDrawUsage));
    g.setDrawRange(0, 0);
    this.geo = g;
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: true,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), map: { value: particleAtlas() }, scale: { value: 600 } },
      vertexShader: `#include <fog_pars_vertex>
        attribute vec4 aColor; attribute float aSize; attribute float aCell; attribute float aRot;
        uniform float scale; varying vec4 vColor; varying float vCell; varying float vRot;
        void main(){ vColor = aColor; vCell = aCell; vRot = aRot;
          vec4 mvPosition = modelViewMatrix * vec4(position,1.0);
          float dz = -mvPosition.z;
          vColor.a *= smoothstep(1.5, 6.0, dz);
          gl_PointSize = min(aSize * scale / max(0.1, dz), 420.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `#include <fog_pars_fragment>
        uniform sampler2D map; varying vec4 vColor; varying float vCell; varying float vRot;
        void main(){
          vec2 p = gl_PointCoord - 0.5; float c = cos(vRot), s = sin(vRot);
          p = vec2(c*p.x - s*p.y, s*p.x + c*p.y) + 0.5;
          if (p.x < 0.0 || p.y < 0.0 || p.x > 1.0 || p.y > 1.0) discard;
          float cx = mod(vCell, 2.0), cy = floor(vCell / 2.0);
          vec2 uv = vec2((cx + p.x) * 0.5, 1.0 - (cy + p.y) * 0.5);
          vec4 t = texture2D(map, uv);
          vec4 col = vColor * t;
          if (col.a < 0.01) discard;
          gl_FragColor = col;
          #include <fog_fragment>
        }`,
    });
    this.points = new THREE.Points(g, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 6 : 5;
    scene.add(this.points);
    this.mat = mat;
    // simulation state
    this.p = [];
  }
  spawn(o) {
    if (this.p.length >= this.max) this.p.shift();
    this.p.push(o);
  }
  update(dt, world) {
    const P = this.p;
    let w = 0;
    for (let i = 0; i < P.length; i++) {
      const q = P[i];
      q.t += dt;
      if (q.t >= q.life) continue;
      const k = q.t / q.life;
      q.vx *= 1 - q.drag * dt; q.vy *= 1 - q.drag * dt; q.vz *= 1 - q.drag * dt;
      q.vy -= q.g * dt;
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      if (q.floor && world) { const gy = world.groundAt(q.x, q.z) + 0.05; if (q.y < gy) { q.y = gy; q.vy *= -0.3; q.vx *= 0.6; q.vz *= 0.6; } }
      q.r += q.rs * dt;
      P[w++] = q;
    }
    P.length = w;
    const n = Math.min(w, this.max);
    for (let i = 0; i < n; i++) {
      const q = P[i];
      const k = q.t / q.life;
      this.pos[i * 3] = q.x; this.pos[i * 3 + 1] = q.y; this.pos[i * 3 + 2] = q.z;
      const c0 = q.c0, c1 = q.c1 || q.c0;
      const fadeIn = q.fin ? clamp(q.t / q.fin, 0, 1) : 1;
      const a = (q.a0 + (q.a1 - q.a0) * k) * fadeIn;
      this.col[i * 4] = c0[0] + (c1[0] - c0[0]) * k;
      this.col[i * 4 + 1] = c0[1] + (c1[1] - c0[1]) * k;
      this.col[i * 4 + 2] = c0[2] + (c1[2] - c0[2]) * k;
      this.col[i * 4 + 3] = a;
      this.size[i] = q.s0 + (q.s1 - q.s0) * (1 - (1 - k) * (1 - k));
      this.cell[i] = q.cell;
      this.rot[i] = q.r;
    }
    this.geo.setDrawRange(0, n);
    for (const a of ['position', 'aColor', 'aSize', 'aCell', 'aRot']) this.geo.attributes[a].needsUpdate = true;
  }
}

const C = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };

export class Effects {
  constructor(scene, world, game) {
    this.scene = scene; this.world = world; this.game = game;
    this.alpha = new ParticleLayer(scene, false);
    this.add = new ParticleLayer(scene, true);
    this.quality = 1;
    // debris chunks
    const dg = new THREE.BoxGeometry(0.35, 0.25, 0.3);
    this.debrisMesh = new THREE.InstancedMesh(dg, toon(0x3a3936), 160);
    this.debrisMesh.castShadow = true;
    this.debrisMesh.count = 0;
    this.debrisMesh.frustumCulled = false;
    scene.add(this.debrisMesh);
    this.debris = [];
    // tracers
    const tg = new THREE.CylinderGeometry(0.09, 0.05, 1, 6, 1, true); tg.rotateX(Math.PI / 2); tg.translate(0, 0, -0.5);
    this.tracerMesh = new THREE.InstancedMesh(tg, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), 400);
    this.tracerMesh.count = 0; this.tracerMesh.frustumCulled = false;
    this.tracerMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(400 * 3), 3);
    scene.add(this.tracerMesh);
    // decals
    this.scorchMesh = this.makeDecalMesh('scorch', 140, 1);
    this.trackMesh = this.makeDecalMesh('track', 2400, 0);
    this.scorchIdx = 0; this.trackIdx = 0;
    // flash lights
    this.lights = [];
    for (let i = 0; i < 3; i++) {
      const l = new THREE.PointLight(0xffb060, 0, 30, 1.6);
      scene.add(l); this.lights.push({ l, t: 0, life: 0, i0: 0 });
    }
    // shock rings
    const rg = new THREE.RingGeometry(0.8, 1, 32); rg.rotateX(-Math.PI / 2);
    this.ringGeo = rg;
    this.rings = [];
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._v = new THREE.Vector3(); this._s = new THREE.Vector3();
  }

  makeDecalMesh(kind, n, order) {
    const g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2);
    const m = new THREE.MeshBasicMaterial({ map: decalTexture(kind), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 - order, polygonOffsetUnits: -2, fog: true });
    const mesh = new THREE.InstancedMesh(g, m, n);
    mesh.count = 0; mesh.frustumCulled = false; mesh.renderOrder = 1 + order;
    this.scene.add(mesh);
    return mesh;
  }

  // ------------------------------------------------------------ primitives
  puff(x, y, z, o = {}) {
    const layer = o.additive ? this.add : this.alpha;
    layer.spawn({
      x, y, z, vx: o.vx || 0, vy: o.vy || 0, vz: o.vz || 0, drag: o.drag ?? 1.5, g: o.g ?? 0,
      t: 0, life: o.life || 1, s0: o.s0 ?? 1, s1: o.s1 ?? 3, a0: o.a0 ?? 0.8, a1: o.a1 ?? 0,
      c0: o.c0 || [1, 1, 1], c1: o.c1, cell: o.cell ?? 1, r: Math.random() * 6.28, rs: o.rs ?? rand(-1, 1), floor: !!o.floor, fin: o.fin || 0,
    });
  }

  flashLight(x, y, z, color = 0xffb060, intensity = 40, life = 0.12, range = 30) {
    let best = this.lights[0];
    for (const L of this.lights) if (L.t >= L.life) { best = L; break; }
    best.l.position.set(x, y, z); best.l.color.set(color); best.l.distance = range;
    best.t = 0; best.life = life; best.i0 = intensity; best.l.intensity = intensity;
  }

  muzzleFlash(pos, dir, caliber = 75, scale = 1) {
    const s = clamp(caliber / 75, 0.4, 1.8) * scale;
    // fire cone
    for (let i = 0; i < 6; i++) {
      const sp = rand(4, 16) * s;
      this.puff(pos.x + dir.x * i * 0.3 * s, pos.y + dir.y * i * 0.3 * s, pos.z + dir.z * i * 0.3 * s, {
        additive: true, cell: i === 0 ? 2 : 0, life: 0.09 + Math.random() * 0.05, s0: (2.2 - i * 0.25) * s, s1: (1.4 - i * 0.15) * s,
        c0: C(0xfff1b0), c1: C(0xff7a20), a0: 1, a1: 0, vx: dir.x * sp, vy: dir.y * sp, vz: dir.z * sp, drag: 6,
      });
    }
    // side blast (muzzle brake)
    const side = new THREE.Vector3(-dir.z, 0, dir.x).normalize();
    for (const sg of [-1, 1]) this.puff(pos.x, pos.y, pos.z, { additive: true, cell: 0, life: 0.08, s0: 1.4 * s, s1: 0.8 * s, c0: C(0xffe08a), c1: C(0xff6a00), a0: 0.9, vx: side.x * 14 * sg, vy: 1, vz: side.z * 14 * sg, drag: 8 });
    // smoke ring
    const n = Math.round(10 * this.quality);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28;
      const sp = rand(2, 7) * s;
      this.puff(pos.x + dir.x * 1.5, pos.y + dir.y * 1.5, pos.z + dir.z * 1.5, {
        cell: 1, life: rand(1.4, 2.6), s0: 1.0 * s, s1: rand(3.5, 6) * s, c0: C(0xe9e4da), c1: C(0xc9c2b6), a0: 0.7, a1: 0,
        vx: dir.x * sp * 1.6 + Math.cos(a) * sp * 0.6, vy: dir.y * sp + Math.sin(a) * sp * 0.4 + 0.6, vz: dir.z * sp * 1.6 + Math.sin(a) * sp * 0.6, drag: 2.2, g: -0.3,
      });
    }
    this.flashLight(pos.x + dir.x * 2, pos.y + dir.y * 2, pos.z + dir.z * 2, 0xffc070, 60 * s, 0.09, 24);
  }

  groundBlast(pos, scale = 1) {
    // dust kicked up around the firing tank
    const n = Math.round(10 * this.quality);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28;
      this.puff(pos.x + Math.cos(a) * 2, pos.y + 0.3, pos.z + Math.sin(a) * 2, {
        cell: 1, life: rand(1, 1.8), s0: 1.2 * scale, s1: 4 * scale, c0: this.dustColor(), a0: 0.55, a1: 0,
        vx: Math.cos(a) * rand(3, 7), vy: rand(0.5, 2), vz: Math.sin(a) * rand(3, 7), drag: 2.5,
      });
    }
  }

  dustColor() {
    const b = this.world.map.biome;
    return b === 'snow' ? C(0xf4f8ff) : b === 'desert' ? C(0xe9cf98) : b === 'autumn' ? C(0xcbb48a) : C(0xc9b896);
  }

  explosion(pos, size = 1, opts = {}) {
    const s = size;
    const q = this.quality;
    // flash
    this.puff(pos.x, pos.y + 0.5, pos.z, { additive: true, cell: 2, life: 0.15, s0: 6 * s, s1: 9 * s, c0: C(0xffffff), c1: C(0xffb040), a0: 1, a1: 0 });
    // fireball
    for (let i = 0; i < Math.round(14 * q * Math.min(2, s)); i++) {
      const a = Math.random() * 6.28, el = Math.random() * 1.2;
      const sp = rand(3, 10) * s;
      this.puff(pos.x, pos.y + 0.5, pos.z, {
        additive: true, cell: 0, life: rand(0.35, 0.7), s0: rand(2, 3.5) * s, s1: rand(4, 6) * s, c0: C(0xfff0a0), c1: C(0xff4a10), a0: 1, a1: 0,
        vx: Math.cos(a) * Math.cos(el) * sp, vy: Math.sin(el) * sp + 2, vz: Math.sin(a) * Math.cos(el) * sp, drag: 4,
      });
    }
    // dark cartoon smoke
    for (let i = 0; i < Math.round(16 * q * Math.min(2, s)); i++) {
      const a = Math.random() * 6.28;
      const sp = rand(1.5, 6) * s;
      this.puff(pos.x + rand(-1, 1) * s, pos.y + rand(0, 2) * s, pos.z + rand(-1, 1) * s, {
        cell: 1, life: rand(1.8, 3.2) * Math.sqrt(s), s0: rand(2, 3) * s, s1: rand(6, 10) * s, c0: C(opts.dirt ? 0x8a7458 : 0x55504c), c1: C(0x9a948c), a0: 0.85, a1: 0,
        vx: Math.cos(a) * sp, vy: rand(2, 6) * s, vz: Math.sin(a) * sp, drag: 1.8, g: -0.6, fin: 0.05,
      });
    }
    // dirt clods
    if (opts.dirt !== false) for (let i = 0; i < Math.round(12 * q * s); i++) {
      const a = Math.random() * 6.28;
      this.puff(pos.x, pos.y + 0.3, pos.z, {
        cell: 3, life: rand(0.8, 1.4), s0: rand(0.4, 0.8) * s, s1: 0.3, c0: C(0x5a4632), a0: 1, a1: 1,
        vx: Math.cos(a) * rand(3, 9) * s, vy: rand(6, 14) * s, vz: Math.sin(a) * rand(3, 9) * s, drag: 0.3, g: 22, floor: true, rs: rand(-8, 8),
      });
    }
    // sparks
    for (let i = 0; i < Math.round(10 * q); i++) {
      const a = Math.random() * 6.28;
      this.puff(pos.x, pos.y + 0.5, pos.z, { additive: true, cell: 0, life: rand(0.4, 0.9), s0: 0.35, s1: 0.1, c0: C(0xffe9a0), c1: C(0xff6a00), a0: 1, a1: 0.2, vx: Math.cos(a) * rand(6, 18), vy: rand(4, 14), vz: Math.sin(a) * rand(6, 18), drag: 0.8, g: 18, floor: true });
    }
    this.shockRing(pos, 6 * s);
    this.flashLight(pos.x, pos.y + 2, pos.z, 0xff9a40, 120 * s, 0.25, 30 * s);
    if (opts.scorch !== false) this.scorch(pos.x, pos.z, 3 + s * 2.5);
  }

  shockRing(pos, radius) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide });
    const m = new THREE.Mesh(this.ringGeo, mat);
    m.position.set(pos.x, pos.y + 0.4, pos.z);
    this.scene.add(m);
    this.rings.push({ m, t: 0, life: 0.35, r: radius });
  }

  impactSparks(pos, normal, ricochet = false) {
    const n = ricochet ? 14 : 8;
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).add(normal.clone().multiplyScalar(1.4)).normalize().multiplyScalar(rand(8, 22));
      this.puff(pos.x, pos.y, pos.z, { additive: true, cell: 0, life: rand(0.2, 0.5), s0: 0.32, s1: 0.08, c0: C(0xfff3c0), c1: C(0xffa030), a0: 1, a1: 0.2, vx: v.x, vy: v.y, vz: v.z, drag: 1.2, g: 14 });
    }
    this.puff(pos.x, pos.y, pos.z, { additive: true, cell: 2, life: 0.1, s0: ricochet ? 2.5 : 3.5, s1: 1, c0: C(0xffffff), c1: C(0xffc060), a0: 1, a1: 0 });
    this.puff(pos.x, pos.y, pos.z, { cell: 1, life: 0.8, s0: 0.8, s1: 2.4, c0: C(0x9b948a), a0: 0.6, a1: 0, vx: normal.x * 2, vy: normal.y * 2 + 0.5, vz: normal.z * 2 });
  }

  groundImpact(pos, big = 1) {
    const col = this.dustColor();
    for (let i = 0; i < Math.round(8 * this.quality); i++) {
      const a = Math.random() * 6.28;
      this.puff(pos.x, pos.y + 0.2, pos.z, { cell: 1, life: rand(0.8, 1.6), s0: 1 * big, s1: rand(2.5, 4) * big, c0: col, a0: 0.8, a1: 0, vx: Math.cos(a) * rand(1, 3), vy: rand(3, 8) * big, vz: Math.sin(a) * rand(1, 3), drag: 2, g: 2 });
    }
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * 6.28;
      this.puff(pos.x, pos.y + 0.2, pos.z, { cell: 3, life: rand(0.6, 1.0), s0: rand(0.25, 0.5), s1: 0.2, c0: C(0x5a4632), a0: 1, a1: 1, vx: Math.cos(a) * rand(2, 5), vy: rand(5, 10), vz: Math.sin(a) * rand(2, 5), drag: 0.3, g: 22, floor: true, rs: 6 });
    }
  }

  waterSplash(pos, big = 1) {
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * 6.28;
      this.puff(pos.x, pos.y, pos.z, { cell: 1, life: rand(0.6, 1.2), s0: 0.8 * big, s1: 2 * big, c0: C(0xe8f8ff), a0: 0.9, a1: 0, vx: Math.cos(a) * rand(0.5, 2.5), vy: rand(6, 14) * big, vz: Math.sin(a) * rand(0.5, 2.5), drag: 0.5, g: 20 });
    }
  }

  fireSmoke(pos, intensity = 1, dark = true) {
    // called every frame for burning things
    if (Math.random() < 0.55 * intensity) this.puff(pos.x + rand(-0.5, 0.5), pos.y, pos.z + rand(-0.5, 0.5), { additive: true, cell: 0, life: rand(0.3, 0.6), s0: rand(1, 1.8) * intensity, s1: 0.4, c0: C(0xffd060), c1: C(0xff4010), a0: 0.95, a1: 0, vy: rand(2, 4), drag: 1 });
    if (Math.random() < 0.3 * intensity) this.puff(pos.x + rand(-0.4, 0.4), pos.y + 0.5, pos.z + rand(-0.4, 0.4), { cell: 1, life: rand(2.2, 3.4), s0: 1.0 * intensity, s1: rand(3.5, 5.5) * intensity, c0: C(dark ? 0x2f2c2a : 0x8a8580), c1: C(0x7a7672), a0: 0.6, a1: 0, vy: rand(2.5, 4.5), vx: 1.2, vz: 0.4, drag: 0.6, fin: 0.1 });
  }
  wreckSmoke(pos) {
    if (Math.random() < 0.18) this.puff(pos.x + rand(-0.5, 0.5), pos.y, pos.z + rand(-0.5, 0.5), { cell: 1, life: rand(3, 5), s0: 1.5, s1: rand(6, 9), c0: C(0x3a3735), c1: C(0x8a8580), a0: 0.6, a1: 0, vy: rand(2, 3.5), vx: 1.0, vz: 0.3, drag: 0.5, fin: 0.2 });
  }

  dustTrail(x, y, z, speed, vx, vz) {
    if (Math.random() > clamp(speed / 12, 0, 1) * 0.6 * this.quality) return;
    const col = this.dustColor();
    this.puff(x + rand(-0.6, 0.6), y + 0.3, z + rand(-0.6, 0.6), { cell: 1, life: rand(1.2, 2.2), s0: 1.0, s1: rand(3, 5), c0: col, a0: 0.45, a1: 0, vx: -vx * 0.2 + rand(-0.5, 0.5), vy: rand(0.4, 1.2), vz: -vz * 0.2 + rand(-0.5, 0.5), drag: 1.5 });
  }
  exhaust(x, y, z, rpm) {
    if (Math.random() > 0.25 + rpm * 0.4) return;
    this.puff(x, y, z, { cell: 1, life: rand(0.8, 1.4), s0: 0.3, s1: 1.2 + rpm, c0: C(0x6a6660), a0: 0.35 + rpm * 0.2, a1: 0, vy: 1.2, drag: 1 });
  }
  splinters(pos, color = 0x8a5a32) {
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * 6.28;
      this.puff(pos.x, pos.y + 0.8, pos.z, { cell: 3, life: rand(0.8, 1.5), s0: rand(0.25, 0.45), s1: 0.2, c0: C(color), a0: 1, a1: 1, vx: Math.cos(a) * rand(2, 6), vy: rand(3, 7), vz: Math.sin(a) * rand(2, 6), drag: 0.4, g: 18, floor: true, rs: rand(-10, 10) });
    }
    this.puff(pos.x, pos.y + 0.5, pos.z, { cell: 1, life: 1.0, s0: 1, s1: 3, c0: this.dustColor(), a0: 0.6, a1: 0, vy: 1 });
  }
  leaves(pos, color) {
    const c = C(color);
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * 6.28;
      this.puff(pos.x + rand(-1, 1), pos.y + rand(2, 5), pos.z + rand(-1, 1), { cell: 3, life: rand(1.5, 2.5), s0: 0.35, s1: 0.3, c0: c, a0: 1, a1: 0.8, vx: Math.cos(a) * rand(1, 3), vy: rand(0, 2), vz: Math.sin(a) * rand(1, 3), drag: 1.5, g: 2.5, rs: rand(-5, 5), floor: true });
    }
  }
  buildingDust(pos, size) {
    for (let i = 0; i < 30; i++) {
      const a = Math.random() * 6.28;
      this.puff(pos.x + Math.cos(a) * size * rand(0.2, 1), pos.y + rand(0, 3), pos.z + Math.sin(a) * size * rand(0.2, 1), { cell: 1, life: rand(2, 3.5), s0: 3, s1: rand(7, 11), c0: C(0xd8cfc0), a0: 0.85, a1: 0, vx: Math.cos(a) * rand(1, 4), vy: rand(0.5, 3), vz: Math.sin(a) * rand(1, 4), drag: 1.2, fin: 0.1 });
    }
  }
  smokeScreen(pos) {
    for (let i = 0; i < 60; i++) {
      const a = rand(-0.8, 0.8);
      this.puff(pos.x + rand(-4, 4), pos.y + rand(0.5, 2), pos.z + rand(-4, 4), { cell: 1, life: rand(10, 14), s0: 3, s1: rand(9, 13), c0: C(0xf0f0f0), c1: C(0xdadada), a0: 0.95, a1: 0, vx: rand(-2, 2), vy: rand(0.2, 1), vz: rand(-2, 2), drag: 0.6, fin: 0.3 });
    }
  }

  // ------------------------------------------------------------ debris
  spawnDebris(pos, n = 8, speed = 10) {
    for (let i = 0; i < n; i++) {
      if (this.debris.length >= 160) this.debris.shift();
      const a = Math.random() * 6.28;
      this.debris.push({ x: pos.x, y: pos.y + 1, z: pos.z, vx: Math.cos(a) * rand(2, speed), vy: rand(5, speed * 1.5), vz: Math.sin(a) * rand(2, speed), rx: Math.random() * 6, ry: Math.random() * 6, rz: 0, sx: rand(0.5, 1.6), t: 0, life: rand(5, 9), smoke: Math.random() < 0.3 });
    }
  }

  // ------------------------------------------------------------ decals
  scorch(x, z, size) {
    const y = this.world.groundAt(x, z);
    const n = this.world.normalAt(x, z);
    this._q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
    const q2 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * 6.28);
    this._q.multiply(q2);
    this._m.compose(this._v.set(x, y + 0.08, z), this._q, this._s.set(size, 1, size));
    const i = this.scorchIdx++ % 140;
    this.scorchMesh.setMatrixAt(i, this._m);
    this.scorchMesh.count = Math.min(140, this.scorchIdx);
    this.scorchMesh.instanceMatrix.needsUpdate = true;
  }
  trackMark(x, z, yaw, w) {
    const y = this.world.driveHeight(x, z);
    const n = this.world.normalAt(x, z);
    this._q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
    const q2 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    this._q.multiply(q2);
    this._m.compose(this._v.set(x, y + 0.06, z), this._q, this._s.set(w, 1, 1.1));
    const i = this.trackIdx++ % 2400;
    this.trackMesh.setMatrixAt(i, this._m);
    this.trackMesh.count = Math.min(2400, this.trackIdx);
    this.trackMesh.instanceMatrix.needsUpdate = true;
  }

  // ------------------------------------------------------------ tracers (rebuilt each frame from shells)
  setTracers(list) {
    const n = Math.min(list.length, 400);
    const up = new THREE.Vector3(0, 0, 1);
    const col = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const s = list[i];
      const dir = this._v.set(s.vx, s.vy, s.vz);
      const sp = dir.length();
      dir.divideScalar(sp || 1);
      this._q.setFromUnitVectors(up, dir);
      const len = Math.min(s.len || 7, sp * 0.03 + 1);
      this._m.compose(new THREE.Vector3(s.x, s.y, s.z), this._q, this._s.set(s.w || 1, s.w || 1, len));
      this.tracerMesh.setMatrixAt(i, this._m);
      col.set(s.color);
      this.tracerMesh.setColorAt(i, col);
    }
    this.tracerMesh.count = n;
    this.tracerMesh.instanceMatrix.needsUpdate = true;
    if (this.tracerMesh.instanceColor) this.tracerMesh.instanceColor.needsUpdate = true;
  }

  update(dt) {
    this.alpha.update(dt, this.world);
    this.add.update(dt, this.world);
    // debris
    const d = this.debris;
    let w = 0;
    for (let i = 0; i < d.length; i++) {
      const b = d[i];
      b.t += dt;
      if (b.t > b.life) continue;
      b.vy -= 20 * dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      const gy = this.world.groundAt(b.x, b.z) + 0.12;
      if (b.y < gy) { b.y = gy; b.vy = Math.abs(b.vy) * 0.3; b.vx *= 0.5; b.vz *= 0.5; if (Math.abs(b.vy) < 1) b.vy = 0; }
      else { b.rx += dt * 6; b.ry += dt * 4; }
      if (b.smoke && b.t < 3) this.puff(b.x, b.y, b.z, { cell: 1, life: 1, s0: 0.4, s1: 1.4, c0: C(0x444040), a0: 0.5, a1: 0, vy: 1 });
      const sc = b.sx * (b.t > b.life - 1 ? (b.life - b.t) : 1);
      this._q.setFromEuler(new THREE.Euler(b.rx, b.ry, b.rz));
      this._m.compose(this._v.set(b.x, b.y, b.z), this._q, this._s.set(sc, sc, sc));
      this.debrisMesh.setMatrixAt(w, this._m);
      d[w++] = b;
    }
    d.length = w;
    this.debrisMesh.count = w;
    this.debrisMesh.instanceMatrix.needsUpdate = true;
    // lights
    for (const L of this.lights) {
      if (L.t < L.life) { L.t += dt; L.l.intensity = L.i0 * Math.max(0, 1 - L.t / L.life); }
      else L.l.intensity = 0;
    }
    // rings
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.t += dt;
      const k = r.t / r.life;
      r.m.scale.setScalar(1 + k * r.r);
      r.m.material.opacity = 0.6 * (1 - k);
      if (k >= 1) { this.scene.remove(r.m); r.m.material.dispose(); this.rings.splice(i, 1); }
    }
  }
}
