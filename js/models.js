// ---------------------------------------------------------------------------
// Procedural chunky cartoon models: tanks, planes, props, buildings
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { toon, basic, PartBuilder, withOutline, camoTexture, treadTexture, emblemTexture, GRAD3 } from './toon.js';
import { NATIONS } from './data.js';
import { makeRng } from './utils.js';

const DARK = 0x3b3a36;
const DARKER = 0x2a2926;
const WOOD = 0x8a5a32;
const OLIVE_TARP = 0x6b6a3e;

// ----------------------------------------------------------- shape helpers
function profileGeo(points, depth, bevel = 0.06) {
  // points: [[z,y],...] side profile (z forward), extruded along x (width)
  const s = new THREE.Shape();
  points.forEach(([z, y], i) => (i ? s.lineTo(z, y) : s.moveTo(z, y)));
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: depth - bevel * 2, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: 6 });
  // orient: shape x->z, shape y->y, extrude z->x
  g.translate(0, 0, -(depth - bevel * 2) / 2);
  const m = new THREE.Matrix4().makeRotationY(Math.PI / 2);
  g.applyMatrix4(m);
  // after rotation: shape x maps to -z; flip so +z is front
  g.scale(1, 1, -1);
  // fix winding after mirror
  const idx = g.index;
  if (idx) { for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i + 1); idx.setX(i + 1, idx.getX(i + 2)); idx.setX(i + 2, a); } }
  else { flipWinding(g); }
  g.computeVertexNormals();
  return g;
}
function flipWinding(g) {
  const p = g.attributes.position; const n = g.attributes.normal; const uv = g.attributes.uv;
  for (let i = 0; i < p.count; i += 3) {
    for (const a of [p, n, uv].filter(Boolean)) {
      const s = a.itemSize;
      for (let k = 0; k < s; k++) { const t = a.array[(i + 1) * s + k]; a.array[(i + 1) * s + k] = a.array[(i + 2) * s + k]; a.array[(i + 2) * s + k] = t; }
    }
  }
}
function topProfileGeo(points, height, taper = 0.85, bevel = 0.05) {
  // top-view polygon [[x,z],...] extruded upward with taper (frustum-like)
  const s = new THREE.Shape();
  points.forEach(([x, z], i) => (i ? s.lineTo(x, z) : s.moveTo(x, z)));
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: height, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1 });
  // extrude along +z -> rotate so it goes +y
  g.rotateX(-Math.PI / 2);
  // shape y became -z: mirror back
  g.scale(1, 1, -1);
  const idx = g.index;
  if (idx) { for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i + 1); idx.setX(i + 1, idx.getX(i + 2)); idx.setX(i + 2, a); } }
  else flipWinding(g);
  // taper top vertices toward center
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const f = 1 - (1 - taper) * THREE.MathUtils.clamp(y / height, 0, 1.2);
    p.setX(i, p.getX(i) * f); p.setZ(i, p.getZ(i) * (0.5 + f * 0.5));
  }
  g.computeVertexNormals();
  return g;
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt, rb, h, seg = 12) => new THREE.CylinderGeometry(rt, rb, h, seg);
const sph = (r, ws = 10, hs = 8) => new THREE.SphereGeometry(r, ws, hs);

// =========================================================== TANK
// Returns { root, hull, turret, gunPivot, gun, barrel, wheelsMat, trackMats, materials, dims, muzzle(local), flashPoint }
export function buildTank(def, opts = {}) {
  const nation = NATIONS[def.nation] || NATIONS.verdan;
  const m = def.m;
  const L = m.L, W = m.W, hh = m.hullH, th = m.trackH ?? 0.9;
  const camo = opts.camo || 'factory';
  const teamColor = opts.teamColor;

  if (def.type === 'truck') return buildTruck(def, opts);
  if (def.type === 'atgun') return buildATGun(def, opts);
  if (def.type === 'bunker') return buildBunker(def, opts);

  const paintMat = toon(0xffffff, { map: camoTexture(camo, nation.color, nation.color2), unique: true });
  paintMat.userData.baseColor = 0xffffff;
  const darkMat = toon(DARK, { unique: true });
  const darkerMat = toon(DARKER, { unique: true });
  const accentMat = toon(WOOD, { unique: true });
  const tarpMat = toon(OLIVE_TARP, { unique: true });
  const lightMat = basic(0xfff2b0);
  const tread = treadTexture().clone(); tread.needsUpdate = true;
  tread.repeat.set(L * 1.6, 1);
  const treadR = tread.clone(); treadR.needsUpdate = true;
  const trackMatL = toon(0xffffff, { map: tread, unique: true });
  const trackMatR = toon(0xffffff, { map: treadR, unique: true });

  const root = new THREE.Group();
  const body = new THREE.Group(); // pitch/roll animated
  root.add(body);
  const trackW = W * 0.24;
  const hullW = W - trackW * 2 + 0.25;
  const hullBottom = th * 0.42;

  // ------------------------------------ tracks (rounded capsule profile)
  const tr = th * 0.5;
  const trackGeoShape = new THREE.Shape();
  const hl = L / 2 - tr * 0.7;
  trackGeoShape.moveTo(-hl, 0);
  trackGeoShape.lineTo(hl, 0);
  trackGeoShape.absarc(hl, tr, tr, -Math.PI / 2, Math.PI / 2, false);
  trackGeoShape.lineTo(-hl, tr * 2);
  trackGeoShape.absarc(-hl, tr, tr, Math.PI / 2, Math.PI * 1.5, false);
  const trackGeo = new THREE.ExtrudeGeometry(trackGeoShape, { depth: trackW, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 1, curveSegments: 8 });
  trackGeo.translate(0, 0, -trackW / 2);
  trackGeo.rotateY(-Math.PI / 2);
  const trackMeshes = [];
  [-1, 1].forEach((side) => {
    const g = trackGeo.clone();
    const mesh = new THREE.Mesh(g, side < 0 ? trackMatL : trackMatR);
    mesh.position.set(side * (W / 2 - trackW / 2), 0.02, 0);
    mesh.castShadow = true; mesh.receiveShadow = true;
    withOutline(mesh, 0.04);
    body.add(mesh);
    trackMeshes.push(mesh);
  });

  // ------------------------------------ wheels (one merged mesh, spun in shader)
  const wheelCount = m.wheels || 5;
  const wr = tr * 0.78;
  const wheelGeos = [];
  const centers = [];
  const addWheel = (x, y, z, r, w) => {
    const g = cyl(r, r, w, 14); g.rotateZ(Math.PI / 2);
    const hub = cyl(r * 0.45, r * 0.45, w + 0.06, 8); hub.rotateZ(Math.PI / 2);
    for (const gg of [g, hub]) {
      gg.translate(x, y, z);
      const n = (gg.index ? gg.toNonIndexed() : gg);
      const cnt = n.attributes.position.count;
      const c = new Float32Array(cnt * 3);
      for (let i = 0; i < cnt; i++) { c[i * 3] = x; c[i * 3 + 1] = y; c[i * 3 + 2] = z; }
      n.setAttribute('aCenter', new THREE.BufferAttribute(c, 3));
      const col = new Float32Array(cnt * 3).fill(gg === hub ? 0.55 : 1.0);
      n.setAttribute('color', new THREE.BufferAttribute(col, 3));
      wheelGeos.push(n);
    }
  };
  [-1, 1].forEach((side) => {
    const x = side * (W / 2 - trackW / 2) + side * 0.02;
    for (let i = 0; i < wheelCount; i++) {
      const z = -hl + (i / (wheelCount - 1)) * hl * 2;
      addWheel(x, tr, z * 0.92, wr, trackW + 0.06);
    }
  });
  const wheelGeo = mergeSimple(wheelGeos, ['position', 'normal', 'aCenter', 'color']);
  const wheelMat = toon(0x4a4843, { unique: true, vertexColors: true });
  wheelMat.userData.spin = { value: 0 };
  wheelMat.onBeforeCompile = (sh) => {
    sh.uniforms.uSpin = wheelMat.userData.spin;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aCenter;\nuniform float uSpin;\nmat3 rotX(float a){float c=cos(a),s=sin(a);return mat3(1.,0.,0.,0.,c,s,0.,-s,c);}')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = rotX(uSpin) * vec3(normal);')
      .replace('#include <begin_vertex>', 'vec3 transformed = rotX(uSpin) * (position - aCenter) + aCenter;');
  };
  wheelMat.customProgramCacheKey = () => 'wheelspin';
  const wheels = new THREE.Mesh(wheelGeo, wheelMat);
  wheels.castShadow = true;
  body.add(wheels);

  // ------------------------------------ hull
  const pb = new PartBuilder();
  const hull = new THREE.Group();
  body.add(hull);
  const gl = (m.glacis ?? 0.35) * L * 0.5;
  const top = hullBottom + hh;
  const zf = L / 2, zr = -L / 2;
  const prof = [
    [zr + 0.25, hullBottom], [zf - 0.45, hullBottom], [zf, hullBottom + hh * 0.42], [zf - gl, top], [zr + 0.15, top], [zr, top - hh * 0.35],
  ];
  pb.add('paint', profileGeo(prof, hullW, 0.07));
  // fenders over tracks. Kept clear of every other surface: the track top ends at th + 0.06
  // and the wheel hubs at W/2 + 0.08, and coplanar faces z-fight (flicker) on the turntable.
  [-1, 1].forEach((s) => {
    pb.add('paint', box(trackW + 0.2, 0.08, L * 0.98), [s * (W / 2 - trackW / 2 + 0.04), th + 0.055, 0]);
    if (m.skirt) {
      pb.add('paint', box(0.08, th * 0.55, L * 0.86), [s * (W / 2 + 0.075), th * 0.72, 0]);
    }
  });
  // casemate (TDs)
  let casemate = null;
  if (m.casemate) {
    const c = m.casemate;
    const cProf = [[-c.L / 2, 0], [c.L / 2 - c.H * 0.2, 0], [c.L / 2 - c.H * 0.85, c.H], [-c.L / 2 + 0.2, c.H], [-c.L / 2, c.H * 0.7]];
    pb.add('paint', profileGeo(cProf, c.W, 0.06), [0, top - 0.05, c.z]);
    casemate = { top: top - 0.05 + c.H, z: c.z, L: c.L, H: c.H, W: c.W };
  }
  // details
  const ex = m.extras || [];
  if (ex.includes('exhaust')) [-1, 1].forEach((s) => pb.add('dark', cyl(0.11, 0.11, 0.5, 8), [s * hullW * 0.3, top - 0.05, zr + 0.25], [Math.PI / 2.6, 0, 0]));
  if (ex.includes('spare')) for (let i = 0; i < 3; i++) pb.add('dark', box(hullW * 0.5, 0.06, 0.24), [0, hullBottom + hh * 0.75 + i * 0.01, zf - gl * 0.45 - i * 0.3], [-0.6, 0, 0]);
  if (ex.includes('boxes')) [-1, 1].forEach((s) => pb.add('paint', box(trackW * 0.9, 0.36, 1.0), [s * (W / 2 - trackW / 2), th + 0.24, zr + 0.9]));
  if (ex.includes('jerry')) [-1, 1].forEach((s) => pb.add('tarp', box(0.18, 0.45, 0.32), [s * (W / 2 - trackW * 0.4), th + 0.3, zr + 0.35]));
  if (ex.includes('logs')) { const lg = cyl(0.16, 0.16, hullW * 1.05, 10); lg.rotateZ(Math.PI / 2); pb.add('accent', lg, [0, top + 0.12, zr + 0.3]); }
  if (ex.includes('tarp')) pb.add('tarp', box(hullW * 0.55, 0.22, 0.6), [0, top + 0.08, zr + 0.75]);
  if (ex.includes('lights')) [-1, 1].forEach((s) => { pb.add('dark', cyl(0.13, 0.13, 0.14, 10), [s * hullW * 0.36, hullBottom + hh * 0.6, zf - 0.28], [Math.PI / 2, 0, 0]); pb.add('light', cyl(0.09, 0.09, 0.02, 10), [s * hullW * 0.36, hullBottom + hh * 0.6, zf - 0.2], [Math.PI / 2, 0, 0]); });
  if (ex.includes('smokes')) [-1, 1].forEach((s) => pb.add('dark', box(0.25, 0.2, 0.4), [s * hullW * 0.45, top + 0.1, zf - gl - 0.3]));
  // driver hatch / vision block
  pb.add('dark', box(0.5, 0.08, 0.38), [-hullW * 0.25, top - (gl > 0 ? 0 : 0), zf - gl - 0.2]);
  // tow hooks
  [-1, 1].forEach((s) => pb.add('dark', box(0.12, 0.18, 0.22), [s * hullW * 0.4, hullBottom + 0.12, zf - 0.32]));

  pb.build({
    paint: { mat: paintMat, outline: true, boxUV: 0.35 },
    dark: { mat: darkMat, outline: 0.03 },
    accent: { mat: accentMat, outline: 0.03 },
    tarp: { mat: tarpMat, outline: 0.03 },
    light: { mat: lightMat, outline: false, shadow: false },
  }, hull);

  // ------------------------------------ turret
  const turret = new THREE.Group();
  const gunPivot = new THREE.Group();
  let turretTopY = top;
  const t = m.turret || { type: 'none' };
  const tpb = new PartBuilder();
  let mantletZ = 0;
  if (t.type !== 'none') {
    const tL = t.L, tW = t.W, tH = t.H;
    turret.position.set(0, top - 0.02, t.z || 0);
    if (t.type === 'round' || t.type === 'cast') {
      const g = new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2);
      tpb.add('paint', g, [0, 0, -0.05], [0, 0, 0], [tW / 2, tH * (t.type === 'cast' ? 1.05 : 1.15), tL / 2]);
      tpb.add('paint', cyl(tW / 2, tW / 2 * 1.02, 0.12, 16), [0, 0.04, -0.05], [0, 0, 0], [1, 1, tL / tW]);
      mantletZ = tL / 2 - 0.1;
    } else if (t.type === 'box') {
      const pts = [[-tW / 2, -tL / 2], [tW / 2, -tL / 2], [tW / 2, tL / 2 - 0.25], [tW / 2 - 0.25, tL / 2], [-tW / 2 + 0.25, tL / 2], [-tW / 2, tL / 2 - 0.25]];
      tpb.add('paint', topProfileGeo(pts, tH, 0.86, 0.06));
      mantletZ = tL / 2;
    } else if (t.type === 'wedge') {
      const pts = [[-tW / 2, -tL / 2], [tW / 2, -tL / 2], [tW / 2, tL * 0.1], [tW * 0.12, tL / 2], [-tW * 0.12, tL / 2], [-tW / 2, tL * 0.1]];
      tpb.add('paint', topProfileGeo(pts, tH, 0.8, 0.06));
      mantletZ = tL / 2 - 0.1;
    } else if (t.type === 'open') {
      // open-top ring with low walls
      const ring = cyl(tW / 2, tW / 2 * 1.05, 0.15, 16);
      tpb.add('paint', ring, [0, 0.07, 0]);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
        if (Math.abs(Math.sin(a)) < 0.1 && Math.cos(a) > 0) continue;
        tpb.add('paint', box(tW * 0.48, tH, 0.08), [Math.sin(a) * tW * 0.43, tH / 2 + 0.1, Math.cos(a) * tW * 0.43], [0, a, 0]);
      }
      tpb.add('dark', box(0.4, 0.4, 0.4), [0, 0.35, -0.2]);
      // seats & gunner
      tpb.add('tarp', sph(0.22), [0.35, tH + 0.15, -0.3]);
      mantletZ = tL * 0.2;
    }
    if (t.type !== 'open') {
      // cupola
      tpb.add('paint', cyl(0.32, 0.36, 0.28, 12), [-tW * 0.22, tH + 0.08, -tL * 0.18]);
      tpb.add('dark', cyl(0.3, 0.3, 0.06, 12), [-tW * 0.22, tH + 0.24, -tL * 0.18]);
      // loader hatch
      tpb.add('dark', box(0.5, 0.06, 0.5), [tW * 0.22, tH + 0.02, -tL * 0.15]);
      // bustle stowage
      tpb.add('tarp', box(tW * 0.7, tH * 0.45, 0.4), [0, tH * 0.35, -tL / 2 - 0.18]);
      if (ex.includes('mg')) { tpb.add('dark', cyl(0.035, 0.035, 0.9, 6), [tW * 0.22, tH + 0.28, -tL * 0.1], [Math.PI / 2, 0, 0]); tpb.add('dark', box(0.12, 0.16, 0.3), [tW * 0.22, tH + 0.22, -tL * 0.3]); }
      if (ex.includes('smokes')) [-1, 1].forEach((s) => tpb.add('dark', box(0.18, 0.25, 0.4), [s * tW * 0.47, tH * 0.55, tL * 0.15]));
    }
    turretTopY = top + tH;
    body.add(turret);
    turret.add(gunPivot);
    gunPivot.position.set(0, t.type === 'open' ? tH * 0.75 : tH * 0.48, mantletZ);
  } else {
    // casemate: gun mounted in hull
    turret.position.set(0, 0, 0);
    body.add(turret);
    turret.add(gunPivot);
    const c = casemate;
    gunPivot.position.set(0, top + c.H * 0.45, c.z + c.L / 2 - c.H * 0.5);
    turretTopY = c.top;
    mantletZ = gunPivot.position.z;
  }

  // antenna (separate, sways)
  let antenna = null;
  if (ex.includes('antenna')) {
    const ag = cyl(0.012, 0.02, 2.4, 4); ag.translate(0, 1.2, 0);
    antenna = new THREE.Mesh(ag, basic(0x1b1820));
    if (t.type !== 'none') { antenna.position.set(-(t.W || 2) * 0.4, (t.H || 1) * 0.9, -(t.L || 2) * 0.35); turret.add(antenna); }
    else { antenna.position.set(-hullW * 0.4, top, zr + 0.5); hull.add(antenna); }
  }

  // decal on turret / casemate sides
  const decalTex = emblemTexture(def.nation, opts.number ?? Math.floor(Math.random() * 900 + 100), nation.accent);
  const decalMat = new THREE.MeshBasicMaterial({ map: decalTex, transparent: true, alphaTest: 0.3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const decalGeo = new THREE.PlaneGeometry(1.1, 0.55);
  [-1, 1].forEach((s) => {
    const d = new THREE.Mesh(decalGeo, decalMat);
    if (t.type !== 'none' && t.type !== 'open') {
      d.position.set(s * (t.W / 2) * (t.type === 'round' || t.type === 'cast' ? 0.92 : 0.96), t.H * 0.45, -0.1);
      d.rotation.y = s * Math.PI / 2;
      if (t.type === 'round' || t.type === 'cast') d.rotation.z = s * 0.15;
      turret.add(d);
    } else {
      d.position.set(s * (hullW / 2 + 0.08), hullBottom + hh * 0.55, -L * 0.18);
      d.rotation.y = s * Math.PI / 2;
      hull.add(d);
    }
  });

  if (t.type !== 'none') tpb.build({
    paint: { mat: paintMat, outline: true, boxUV: 0.35 },
    dark: { mat: darkMat, outline: 0.03 },
    tarp: { mat: tarpMat, outline: 0.03 },
  }, turret);

  // ------------------------------------ gun
  const g = m.gun;
  const gpb = new PartBuilder();
  const recoil = new THREE.Group();
  gunPivot.add(recoil);
  const gr = g.r * 1.15;
  // mantlet
  if (t.type === 'open') gpb.add('dark', box(0.5, 0.4, 0.6), [0, 0, 0]);
  else gpb.add('paint', box(Math.max(0.55, gr * 7), Math.max(0.45, gr * 5.2), 0.42), [0, 0, 0.12]);
  const barrels = g.twin ? [-0.22, 0.22] : [0];
  for (const bx of barrels) {
    const len = g.len;
    gpb.add('paint', cyl(gr * 1.25, gr * 1.6, len * 0.35, 12), [bx, 0, 0.3 + len * 0.175], [Math.PI / 2, 0, 0]);
    gpb.add('paint', cyl(gr, gr * 1.2, len * 0.7, 12), [bx, 0, 0.3 + len * 0.35 + len * 0.3], [Math.PI / 2, 0, 0]);
    if (g.sleeve) gpb.add('dark', cyl(gr * 1.5, gr * 1.5, len * 0.3, 12), [bx, 0, 0.3 + len * 0.5], [Math.PI / 2, 0, 0]);
    if (g.brake) {
      gpb.add('dark', box(gr * 4.2, gr * 2.4, gr * 5), [bx, 0, 0.3 + len + gr * 1.5]);
    } else {
      gpb.add('paint', cyl(gr * 1.35, gr * 1.35, 0.18, 12), [bx, 0, 0.3 + len - 0.05], [Math.PI / 2, 0, 0]);
    }
  }
  gpb.build({ paint: { mat: paintMat, outline: 0.035, boxUV: 0.35 }, dark: { mat: darkMat, outline: 0.03 } }, recoil);
  const muzzleZ = 0.3 + g.len + (g.brake ? g.r * 3 : 0.05);

  // boss secondary turret (visual)
  if (m.sub) {
    const sub = new THREE.Group();
    const spb = new PartBuilder();
    spb.add('paint', cyl(0.7, 0.8, 0.6, 12), [0, 0.3, 0]);
    spb.add('paint', cyl(0.08, 0.1, 1.8, 8), [0, 0.35, 0.95], [Math.PI / 2, 0, 0]);
    spb.build({ paint: { mat: paintMat, outline: true, boxUV: 0.35 } }, sub);
    sub.position.set(0, top, L * 0.33);
    hull.add(sub);
    root.userData.subTurret = sub;
  }

  // team marker ring (subtle colored stripe on turret top)
  if (teamColor !== undefined) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.04, 0.5), basic(teamColor));
    stripe.position.set(0, (t.type !== 'none' ? (t.H || 1) + 0.02 : 0), 0);
    if (t.type !== 'none' && t.type !== 'open') turret.add(stripe);
  }

  const materials = { paint: paintMat, dark: darkMat, darker: darkerMat, accent: accentMat, tarp: tarpMat, track: [trackMatL, trackMatR], wheel: wheelMat };
  root.traverse((o) => { if (o.isMesh && !o.userData.isOutline) { o.castShadow = o.castShadow !== false; } });

  return {
    root, body, hull, turret, gunPivot, recoil, wheels, trackMeshes, antenna, materials,
    dims: { L, W, H: turretTopY, hullTop: top, hullBottom, trackW, hullW, turretY: turret.position.y, turretZ: turret.position.z, gunY: gunPivot.position.y, mantletZ },
    muzzleZ, barrels,
    tread: [tread, treadR],
  };
}

function mergeSimple(geos, attrs) {
  let total = 0;
  geos.forEach((g) => (total += g.attributes.position.count));
  const out = new THREE.BufferGeometry();
  for (const a of attrs) {
    const size = geos[0].attributes[a].itemSize;
    const arr = new Float32Array(total * size);
    let o = 0;
    for (const g of geos) { arr.set(g.attributes[a].array, o); o += g.attributes[a].array.length; }
    out.setAttribute(a, new THREE.BufferAttribute(arr, size));
  }
  out.computeBoundingSphere();
  return out;
}

// --------------------------------------------------------- NPC vehicles
function npcBase(def, opts) {
  const root = new THREE.Group(); const body = new THREE.Group(); root.add(body);
  const hull = new THREE.Group(); body.add(hull);
  const turret = new THREE.Group(); body.add(turret);
  const gunPivot = new THREE.Group(); turret.add(gunPivot);
  const recoil = new THREE.Group(); gunPivot.add(recoil);
  return { root, body, hull, turret, gunPivot, recoil };
}

function buildTruck(def, opts) {
  const b = npcBase(def, opts);
  const nation = NATIONS[def.nation];
  const paintMat = toon(nation.color, { unique: true });
  const darkMat = toon(DARK, { unique: true });
  const tarpMat = toon(OLIVE_TARP, { unique: true });
  const pb = new PartBuilder();
  pb.add('paint', box(2.3, 1.1, 1.8), [0, 1.25, 1.8]);           // cab
  pb.add('paint', box(2.2, 0.5, 1.0), [0, 0.95, 2.95]);           // hood
  pb.add('dark', box(1.9, 0.5, 0.06), [0, 1.55, 2.72]);           // windscreen
  pb.add('dark', box(2.4, 0.25, 6.0), [0, 0.7, 0]);               // chassis
  pb.add('tarp', box(2.4, 1.5, 3.6), [0, 1.65, -1.0]);            // cargo cover
  pb.add('dark', box(0.3, 0.2, 0.1), [0.8, 0.95, 3.48]);
  pb.add('dark', box(0.3, 0.2, 0.1), [-0.8, 0.95, 3.48]);
  pb.build({ paint: { mat: paintMat, outline: true }, dark: { mat: darkMat, outline: 0.03 }, tarp: { mat: tarpMat, outline: true } }, b.hull);
  const wheelGeos = [];
  for (const z of [2.2, -0.8, -2.0]) for (const s of [-1, 1]) {
    const g = cyl(0.48, 0.48, 0.4, 12); g.rotateZ(Math.PI / 2); g.translate(s * 1.15, 0.48, z);
    const n = g.toNonIndexed(); const c = new Float32Array(n.attributes.position.count * 3);
    for (let i = 0; i < c.length; i += 3) { c[i] = s * 1.15; c[i + 1] = 0.48; c[i + 2] = z; }
    n.setAttribute('aCenter', new THREE.BufferAttribute(c, 3));
    n.setAttribute('color', new THREE.BufferAttribute(new Float32Array(c.length).fill(1), 3));
    wheelGeos.push(n);
  }
  const wheelMat = toon(0x2e2d2a, { unique: true, vertexColors: true });
  wheelMat.userData.spin = { value: 0 };
  wheelMat.onBeforeCompile = (sh) => {
    sh.uniforms.uSpin = wheelMat.userData.spin;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aCenter;\nuniform float uSpin;\nmat3 rotX(float a){float c=cos(a),s=sin(a);return mat3(1.,0.,0.,0.,c,s,0.,-s,c);}')
      .replace('#include <begin_vertex>', 'vec3 transformed = rotX(uSpin) * (position - aCenter) + aCenter;');
  };
  wheelMat.customProgramCacheKey = () => 'wheelspin';
  const wheels = new THREE.Mesh(mergeSimple(wheelGeos, ['position', 'normal', 'aCenter', 'color']), wheelMat);
  wheels.castShadow = true;
  b.body.add(wheels);
  return { ...b, wheels, trackMeshes: [], antenna: null, materials: { paint: paintMat, dark: darkMat, tarp: tarpMat, wheel: wheelMat, track: [] },
    dims: { L: 6, W: 2.5, H: 2.5, hullTop: 2.4, hullBottom: 0.45, trackW: 0.4, hullW: 2.4, turretY: 2, turretZ: 0, gunY: 0, mantletZ: 0 }, muzzleZ: 0, barrels: [0], tread: [] };
}

function buildATGun(def, opts) {
  const b = npcBase(def, opts);
  const nation = NATIONS[def.nation];
  const paintMat = toon(nation.color, { unique: true });
  const darkMat = toon(DARK, { unique: true });
  const sandMat = toon(0xbfa577, { unique: true });
  // sandbag ring (static, part of hull)
  const pb = new PartBuilder();
  for (let i = 0; i < 9; i++) {
    const a = -1.2 + (i / 8) * 2.4;
    const s = sph(0.45, 8, 6);
    pb.add('sand', s, [Math.sin(a) * 2.4, 0.3, Math.cos(a) * 2.4], [0, a, 0], [1.4, 0.7, 0.8]);
    pb.add('sand', s, [Math.sin(a + 0.15) * 2.4, 0.75, Math.cos(a + 0.15) * 2.4], [0, a, 0], [1.4, 0.7, 0.8]);
  }
  pb.build({ sand: { mat: sandMat, outline: true } }, b.hull);
  const tpb = new PartBuilder();
  tpb.add('paint', box(1.8, 1.2, 0.08), [0, 0.95, 0.4], [-0.15, 0, 0]);    // shield
  tpb.add('dark', box(0.25, 0.3, 2.4), [-0.6, 0.25, -1.1], [0, -0.3, 0]);   // trails
  tpb.add('dark', box(0.25, 0.3, 2.4), [0.6, 0.25, -1.1], [0, 0.3, 0]);
  [-1, 1].forEach((s) => { const w = cyl(0.42, 0.42, 0.22, 12); w.rotateZ(Math.PI / 2); tpb.add('dark', w, [s * 0.85, 0.42, 0.1]); });
  tpb.build({ paint: { mat: paintMat, outline: true }, dark: { mat: darkMat, outline: 0.03 } }, b.turret);
  b.gunPivot.position.set(0, 0.85, 0.3);
  const gpb = new PartBuilder();
  gpb.add('paint', cyl(0.09, 0.12, 3.0, 10), [0, 0, 1.4], [Math.PI / 2, 0, 0]);
  gpb.add('dark', box(0.3, 0.3, 0.7), [0, 0, -0.1]);
  gpb.add('dark', box(0.32, 0.2, 0.3), [0, 0, 2.95]);
  gpb.build({ paint: { mat: paintMat, outline: 0.03 }, dark: { mat: darkMat, outline: 0.03 } }, b.recoil);
  return { ...b, wheels: null, trackMeshes: [], antenna: null, materials: { paint: paintMat, dark: darkMat, sand: sandMat, track: [] },
    dims: { L: 3, W: 2.2, H: 1.6, hullTop: 0.8, hullBottom: 0, trackW: 0.3, hullW: 2.0, turretY: 0, turretZ: 0, gunY: 0.85, mantletZ: 0.3 }, muzzleZ: 3.1, barrels: [0], tread: [] };
}

function buildBunker(def, opts) {
  const b = npcBase(def, opts);
  const concrete = toon(0xa9a49a, { unique: true });
  const darkMat = toon(DARK, { unique: true });
  const pb = new PartBuilder();
  const prof = [[-2.6, 0], [2.6, 0], [2.0, 2.2], [-2.4, 2.2]];
  pb.add('c', profileGeo(prof, 5.0, 0.15));
  pb.add('c', box(5.6, 0.4, 5.8), [0, 2.3, -0.2]);
  pb.add('d', box(2.6, 0.45, 0.3), [0, 1.35, 2.25], [-0.5, 0, 0]);  // firing slit
  pb.build({ c: { mat: concrete, outline: true }, d: { mat: darkMat, outline: false } }, b.hull);
  b.gunPivot.position.set(0, 1.3, 2.0);
  const gpb = new PartBuilder();
  gpb.add('d', cyl(0.11, 0.13, 2.2, 10), [0, 0, 1.0], [Math.PI / 2, 0, 0]);
  gpb.build({ d: { mat: darkMat, outline: 0.03 } }, b.recoil);
  return { ...b, wheels: null, trackMeshes: [], antenna: null, materials: { paint: concrete, dark: darkMat, track: [] },
    dims: { L: 5.2, W: 5.0, H: 2.6, hullTop: 2.4, hullBottom: 0, trackW: 0, hullW: 5, turretY: 0, turretZ: 0, gunY: 1.3, mantletZ: 2.0 }, muzzleZ: 2.2, barrels: [0], tread: [] };
}

// =========================================================== PLANE
export function buildPlane(def, opts = {}) {
  const root = new THREE.Group();
  const m = def.m;
  const color = opts.color ?? def.color;
  const paint = toon(color, { unique: true });
  const under = toon(0x9fc3d6, { unique: true });
  const dark = toon(DARK, { unique: true });
  const glass = toon(0x9ad8ff, { unique: true, emissive: 0x1a3b4f });
  const yellow = toon(0xf2c94c, { unique: true });
  const pb = new PartBuilder();
  const len = m.len, ws = m.wing;
  // fuselage (lathe)
  const pts = [];
  const prof = [[0, 0.02], [0.15, 0.45], [0.3, 0.7], [0.55, 0.72], [0.8, 0.5], [1.0, 0.18]];
  // points ordered with increasing y so the lathe faces point outward
  prof.slice().reverse().forEach(([t, r]) => pts.push(new THREE.Vector2(r * (m.style === 'bomber' ? 1.3 : 1), (0.5 - t) * len)));
  const fus = new THREE.LatheGeometry(pts, 12);
  fus.rotateX(Math.PI / 2);
  pb.add('paint', fus);
  // canopy
  pb.add('glass', sph(0.45, 10, 8), [0, 0.55, len * 0.05], [0, 0, 0], [0.9, 0.8, 1.8]);
  // wings
  const wingT = m.style === 'jet' ? 0.12 : 0.18;
  const wingShape = new THREE.Shape();
  const sweep = m.style === 'jet' ? 1.6 : 0.4;
  wingShape.moveTo(0, 0.9); wingShape.lineTo(ws / 2, 0.9 - sweep); wingShape.lineTo(ws / 2, 0.1 - sweep); wingShape.lineTo(0, -1.0);
  wingShape.lineTo(-ws / 2, 0.1 - sweep); wingShape.lineTo(-ws / 2, 0.9 - sweep); wingShape.closePath();
  const wingGeo = new THREE.ExtrudeGeometry(wingShape, { depth: wingT, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.06, bevelSegments: 1 });
  wingGeo.rotateX(Math.PI / 2);
  pb.add('paint', wingGeo, [0, -0.05, len * 0.08]);
  // wing tips accent
  [-1, 1].forEach((s) => pb.add('yellow', box(0.5, wingT + 0.06, 0.95), [s * (ws / 2 - 0.2), -0.05 - wingT / 2, len * 0.08 + 0.45 - sweep]));
  // tail
  const tailShape = new THREE.Shape();
  tailShape.moveTo(0, 0.5); tailShape.lineTo(ws * 0.2, 0.1); tailShape.lineTo(ws * 0.2, -0.4); tailShape.lineTo(0, -0.6); tailShape.lineTo(-ws * 0.2, -0.4); tailShape.lineTo(-ws * 0.2, 0.1); tailShape.closePath();
  const tailGeo = new THREE.ExtrudeGeometry(tailShape, { depth: 0.1, bevelEnabled: false });
  tailGeo.rotateX(Math.PI / 2);
  pb.add('paint', tailGeo, [0, 0.1, -len * 0.42]);
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0); finShape.lineTo(1.4, 0); finShape.lineTo(0.5, 1.5); finShape.lineTo(-0.1, 1.5); finShape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.1, bevelEnabled: false });
  finGeo.rotateY(-Math.PI / 2); finGeo.translate(0.05, 0, 0);
  pb.add('paint', finGeo, [0, 0.2, -len * 0.5 + 0.1]);
  // engines
  const engines = [];
  if (m.engines === 2 || m.style === 'bomber') {
    [-1, 1].forEach((s) => {
      pb.add('paint', cyl(0.42, 0.36, 2.2, 10), [s * ws * 0.22, -0.05, len * 0.18], [Math.PI / 2, 0, 0]);
      pb.add('dark', cyl(0.36, 0.36, 0.2, 10), [s * ws * 0.22, -0.05, len * 0.18 + 1.1], [Math.PI / 2, 0, 0]);
      engines.push(new THREE.Vector3(s * ws * 0.22, -0.05, len * 0.18 + 1.25));
    });
  } else if (m.style !== 'jet') {
    pb.add('dark', cyl(0.6, 0.65, 0.5, 12), [0, 0, len * 0.47], [Math.PI / 2, 0, 0]);
    engines.push(new THREE.Vector3(0, 0, len * 0.5 + 0.12));
  } else {
    pb.add('dark', cyl(0.35, 0.42, 0.4, 10), [0, 0, -len * 0.5], [Math.PI / 2, 0, 0]);
  }
  // undercarriage stubs / bombs racks
  pb.add('dark', box(0.15, 0.3, 0.6), [0, -0.75, len * 0.1]);
  pb.build({
    paint: { mat: paint, outline: 0.05 }, glass: { mat: glass, outline: 0.03 }, dark: { mat: dark, outline: 0.03 }, yellow: { mat: yellow, outline: 0.03 },
  }, root);
  // propellers
  const props = [];
  for (const e of engines) {
    const p = new THREE.Group();
    const bladeMat = toon(0x2a2926);
    for (let i = 0; i < 3; i++) {
      const bl = new THREE.Mesh(box(0.18, 1.5, 0.05), bladeMat);
      bl.position.y = 0.75; const holder = new THREE.Group(); holder.rotation.z = (i / 3) * Math.PI * 2; holder.add(bl); p.add(holder);
    }
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1.55, 20), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, depthWrite: false }));
    p.add(disc);
    const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.45, 10), yellow);
    spinner.rotation.x = Math.PI / 2; spinner.position.z = 0.18; p.add(spinner);
    p.position.copy(e);
    root.add(p); props.push(p);
  }
  // emblem roundels
  const rt = emblemTexture(def.nation, '', NATIONS[def.nation].accent);
  const rmat = new THREE.MeshBasicMaterial({ map: rt, transparent: true, alphaTest: 0.3, depthWrite: false });
  [-1, 1].forEach((s) => {
    const d = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.9), rmat);
    d.rotation.x = -Math.PI / 2; d.position.set(s * ws * 0.33 + 0.25 * s, 0.1, len * 0.08 - sweep * 0.5);
    root.add(d);
  });
  root.traverse((o) => { if (o.isMesh && !o.userData.isOutline) o.castShadow = true; });
  return { root, props, materials: { paint, under, dark } };
}

// =========================================================== PROPS
export function buildTree(kind, rng, palette) {
  const g = new THREE.Group();
  return g;
}

// Returns merged geometries for instancing: { trunk, crown } per tree style
export function treeGeometries(style) {
  const trunk = cyl(0.22, 0.32, 2.2, 6); trunk.translate(0, 1.1, 0);
  let crown;
  if (style === 'pine') {
    const parts = [];
    for (let i = 0; i < 3; i++) {
      const c = new THREE.ConeGeometry(2.0 - i * 0.5, 2.4, 7); c.translate(0, 2.4 + i * 1.3, 0);
      parts.push({ geo: c });
    }
    crown = mergeGeoList(parts);
  } else if (style === 'round') {
    const parts = [];
    const s1 = new THREE.IcosahedronGeometry(1.9, 1); s1.translate(0, 3.6, 0); parts.push({ geo: s1 });
    const s2 = new THREE.IcosahedronGeometry(1.3, 0); s2.translate(1.0, 3.0, 0.3); parts.push({ geo: s2 });
    const s3 = new THREE.IcosahedronGeometry(1.2, 0); s3.translate(-0.9, 3.1, -0.4); parts.push({ geo: s3 });
    crown = mergeGeoList(parts);
  } else if (style === 'palm') {
    const parts = [];
    for (let i = 0; i < 6; i++) {
      const leaf = new THREE.ConeGeometry(0.5, 3.2, 4); leaf.rotateX(Math.PI / 2); leaf.scale(1, 0.25, 1);
      leaf.translate(0, 0, 1.6); leaf.rotateX(0.35); leaf.rotateY((i / 6) * Math.PI * 2); leaf.translate(0, 4.4, 0);
      parts.push({ geo: leaf });
    }
    crown = mergeGeoList(parts);
    const t2 = cyl(0.18, 0.3, 4.4, 6); t2.translate(0, 2.2, 0);
    return { trunk: t2, crown };
  } else if (style === 'bush') {
    const parts = [];
    const s1 = new THREE.IcosahedronGeometry(1.0, 0); s1.translate(0, 0.6, 0); parts.push({ geo: s1 });
    const s2 = new THREE.IcosahedronGeometry(0.75, 0); s2.translate(0.7, 0.45, 0.2); parts.push({ geo: s2 });
    const s3 = new THREE.IcosahedronGeometry(0.7, 0); s3.translate(-0.6, 0.4, -0.3); parts.push({ geo: s3 });
    crown = mergeGeoList(parts);
    return { trunk: null, crown };
  } else { // poplar / autumn tall
    const s = new THREE.IcosahedronGeometry(1.5, 1); s.scale(1, 1.8, 1); s.translate(0, 4.0, 0);
    crown = mergeGeoList([{ geo: s }]);
  }
  return { trunk, crown };
}
function mergeGeoList(parts) {
  // simple non-indexed merge (position + normal)
  const geos = parts.map((p) => (p.geo.index ? p.geo.toNonIndexed() : p.geo));
  geos.forEach((g) => { if (!g.attributes.normal) g.computeVertexNormals(); });
  return mergeSimple(geos, ['position', 'normal']);
}
export { mergeGeoList, mergeSimple, box, cyl, sph, profileGeo, topProfileGeo };

// --------------------------------------------------------- buildings
// returns { group, hw, hd, h, kind }
export function buildHouse(rng, style = 'cottage', palette) {
  const g = new THREE.Group();
  const walls = palette.walls;
  const roofs = palette.roofs;
  const wallColor = walls[Math.floor(rng() * walls.length)];
  const roofColor = roofs[Math.floor(rng() * roofs.length)];
  const wallMat = toon(wallColor);
  const roofMat = toon(roofColor);
  const darkMat = toon(0x3b3340);
  const woodMat = toon(0x7a4e2d);
  const pb = new PartBuilder();
  let w, d, h, hw, hd;
  if (style === 'barn') {
    w = 7 + rng() * 2; d = 10 + rng() * 3; h = 4.2;
    pb.add('wall', box(w, h, d), [0, h / 2, 0]);
    const roof = new THREE.Shape(); roof.moveTo(-w / 2 - 0.5, 0); roof.lineTo(0, 3.2); roof.lineTo(w / 2 + 0.5, 0); roof.closePath();
    const rg = new THREE.ExtrudeGeometry(roof, { depth: d + 0.8, bevelEnabled: false }); rg.translate(0, 0, -(d + 0.8) / 2);
    pb.add('roof', rg, [0, h, 0]);
    pb.add('wood', box(2.6, 3.2, 0.1), [0, 1.6, d / 2 + 0.05]);
    pb.add('dark', box(0.15, 3.2, 0.12), [0, 1.6, d / 2 + 0.1]);
    hw = w / 2; hd = d / 2;
  } else if (style === 'tower') {
    w = 4.4; d = 4.4; h = 11;
    pb.add('wall', box(w, h, d), [0, h / 2, 0]);
    pb.add('roof', new THREE.ConeGeometry(3.6, 4.5, 4), [0, h + 2.25, 0], [0, Math.PI / 4, 0]);
    for (const s of [-1, 1]) { pb.add('dark', box(1.0, 1.6, 0.1), [0, h - 2, s * (d / 2 + 0.02)]); pb.add('dark', box(0.1, 1.6, 1.0), [s * (w / 2 + 0.02), h - 2, 0]); }
    pb.add('wood', box(1.4, 2.4, 0.1), [0, 1.2, d / 2 + 0.03]);
    hw = w / 2; hd = d / 2;
  } else if (style === 'flat') { // desert/adobe
    w = 6 + rng() * 3; d = 6 + rng() * 3; h = 3.2 + (rng() < 0.4 ? 2.8 : 0);
    pb.add('wall', box(w, h, d), [0, h / 2, 0]);
    pb.add('wall', box(w + 0.3, 0.35, d + 0.3), [0, h + 0.1, 0]);
    for (let i = 0; i < 2; i++) pb.add('dark', box(0.9, 1.0, 0.1), [(i - 0.5) * w * 0.5, h * 0.6, d / 2 + 0.03]);
    pb.add('wood', box(1.2, 2.0, 0.1), [w * 0.3, 1.0, -d / 2 - 0.03]);
    if (rng() < 0.5) pb.add('wood', cyl(0.06, 0.06, 1.0, 5), [w * 0.4, h + 0.4, d * 0.3], [Math.PI / 2, 0, 0]);
    hw = w / 2; hd = d / 2;
  } else if (style === 'cabin') {
    w = 5.5 + rng(); d = 6 + rng() * 2; h = 2.8;
    for (let i = 0; i < 6; i++) { const lg = cyl(0.25, 0.25, d, 6); lg.rotateX(Math.PI / 2); pb.add('wood', lg, [-w / 2 + 0.25, 0.25 + i * 0.46, 0]); pb.add('wood', lg, [w / 2 - 0.25, 0.25 + i * 0.46, 0]); }
    pb.add('wood', box(w - 0.4, h, d - 0.4), [0, h / 2, 0]);
    const roof = new THREE.Shape(); roof.moveTo(-w / 2 - 0.6, 0); roof.lineTo(0, 2.4); roof.lineTo(w / 2 + 0.6, 0); roof.closePath();
    const rg = new THREE.ExtrudeGeometry(roof, { depth: d + 1.0, bevelEnabled: false }); rg.translate(0, 0, -(d + 1.0) / 2);
    pb.add('roof', rg, [0, h, 0]);
    pb.add('wall', box(0.7, 1.8, 0.7), [w * 0.25, h + 1.2, -d * 0.2]); // chimney
    pb.add('dark', box(0.9, 0.9, 0.1), [w * 0.25, 1.5, d / 2 - 0.15]);
    hw = w / 2; hd = d / 2;
  } else { // cottage
    w = 5.5 + rng() * 2.5; d = 6 + rng() * 3; h = 3.0 + (rng() < 0.3 ? 2.6 : 0);
    pb.add('wall', box(w, h, d), [0, h / 2, 0]);
    const roof = new THREE.Shape(); roof.moveTo(-w / 2 - 0.45, -0.05); roof.lineTo(0, 2.6); roof.lineTo(w / 2 + 0.45, -0.05); roof.closePath();
    const rg = new THREE.ExtrudeGeometry(roof, { depth: d + 0.7, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 1 });
    rg.translate(0, 0, -(d + 0.7) / 2);
    pb.add('roof', rg, [0, h, 0]);
    pb.add('wall', box(0.6, 1.6, 0.6), [w * 0.25, h + 1.6, d * 0.2]);
    const floors = h > 4 ? 2 : 1;
    for (let f = 0; f < floors; f++) {
      for (let i = 0; i < 2; i++) {
        pb.add('dark', box(0.85, 0.95, 0.1), [(i - 0.5) * w * 0.5, 1.6 + f * 2.6, d / 2 + 0.03]);
        pb.add('wood', box(1.05, 0.12, 0.16), [(i - 0.5) * w * 0.5, 1.08 + f * 2.6, d / 2 + 0.05]);
        pb.add('dark', box(0.1, 0.95, 0.85), [w / 2 + 0.03, 1.6 + f * 2.6, (i - 0.5) * d * 0.45]);
        pb.add('dark', box(0.1, 0.95, 0.85), [-w / 2 - 0.03, 1.6 + f * 2.6, (i - 0.5) * d * 0.45]);
      }
    }
    pb.add('wood', box(1.1, 2.0, 0.1), [0, 1.0, -d / 2 - 0.03]);
    hw = w / 2; hd = d / 2;
  }
  pb.build({
    wall: { mat: wallMat, outline: 0.06 }, roof: { mat: roofMat, outline: 0.06 }, dark: { mat: darkMat, outline: false }, wood: { mat: woodMat, outline: 0.04 },
  }, g);
  return { group: g, hw, hd, h: h + 2, kind: style };
}

export function buildWindmill(palette) {
  const g = new THREE.Group();
  const pb = new PartBuilder();
  pb.add('wall', cyl(2.0, 3.0, 9, 8), [0, 4.5, 0]);
  pb.add('roof', new THREE.ConeGeometry(2.6, 3, 8), [0, 10.5, 0]);
  pb.add('wood', box(1.2, 2.2, 0.2), [0, 1.1, 2.9]);
  pb.build({ wall: { mat: toon(0xf1e9d2), outline: 0.06 }, roof: { mat: toon(0xb4452f), outline: 0.06 }, wood: { mat: toon(0x7a4e2d), outline: 0.04 } }, g);
  const blades = new THREE.Group();
  const bpb = new PartBuilder();
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    bpb.add('w', box(0.25, 6.2, 0.15), [Math.sin(a) * 3.1, Math.cos(a) * 3.1, 0], [0, 0, -a]);
    bpb.add('s', box(1.3, 4.8, 0.06), [Math.sin(a) * 3.4 + Math.cos(a) * 0.7, Math.cos(a) * 3.4 - Math.sin(a) * 0.7, 0.05], [0, 0, -a]);
  }
  bpb.add('w', cyl(0.5, 0.5, 0.6, 8), [0, 0, -0.1], [Math.PI / 2, 0, 0]);
  bpb.build({ w: { mat: toon(0x6b4a2e), outline: 0.04 }, s: { mat: toon(0xf5efe0), outline: 0.04 } }, blades);
  blades.position.set(0, 8.6, 2.8);
  g.add(blades);
  return { group: g, blades, hw: 3, hd: 3, h: 12 };
}

export function buildCapFlag(letter, letterTex) {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(cyl(0.08, 0.1, 8, 6), toon(0xdddddd));
  pole.position.y = 4; g.add(pole);
  withOutline(pole, 0.03);
  const flagGeo = new THREE.PlaneGeometry(2.4, 1.5, 8, 2);
  flagGeo.translate(1.2, 0, 0);
  const flagMat = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: GRAD3, side: THREE.DoubleSide });
  const flag = new THREE.Mesh(flagGeo, flagMat);
  flag.position.y = 7.1;
  g.add(flag);
  const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: letterTex, depthTest: false, transparent: true }));
  sign.scale.set(2.8, 2.8, 1); sign.position.y = 10.2;
  sign.renderOrder = 10;
  g.add(sign);
  return { group: g, flag, flagMat, sign };
}
