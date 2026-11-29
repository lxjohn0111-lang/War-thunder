// ---------------------------------------------------------------------------
// Toon rendering helpers: cel materials, ink outlines, geometry merging and
// procedurally painted canvas textures (camo, decals, particles...).
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { makeRng } from './utils.js';

// ------------------------------------------------------------ gradient maps
function makeGradient(steps) {
  const data = new Uint8Array(steps.length * 4);
  steps.forEach((v, i) => { const c = Math.round(v * 255); data.set([c, c, c, 255], i * 4); });
  const t = new THREE.DataTexture(data, steps.length, 1, THREE.RGBAFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}
export const GRAD3 = makeGradient([0.42, 0.74, 1.0]);
export const GRAD4 = makeGradient([0.5, 0.7, 0.88, 1.0]);

const matCache = new Map();
export function toon(color, opts = {}) {
  const key = `${color}|${opts.map ? opts.map.uuid : ''}|${opts.emissive || 0}|${opts.vertexColors ? 1 : 0}|${opts.transparent ? opts.opacity : ''}|${opts.side || 0}|${opts.flat ? 1 : 0}|${opts.grad || 3}`;
  if (!opts.unique && matCache.has(key)) return matCache.get(key);
  const m = new THREE.MeshToonMaterial({
    color, gradientMap: opts.grad === 4 ? GRAD4 : GRAD3,
    map: opts.map || null, vertexColors: !!opts.vertexColors,
    emissive: opts.emissive || 0x000000,
    transparent: !!opts.transparent, opacity: opts.opacity ?? 1,
    side: opts.side || THREE.FrontSide,
  });
  if (opts.flat) m.flatShading = true;
  if (!opts.unique) matCache.set(key, m);
  return m;
}
export function basic(color, opts = {}) {
  return new THREE.MeshBasicMaterial({ color, ...opts });
}

// ------------------------------------------------------------ ink outlines
const outlineMats = new Map();
export function outlineMaterial(thickness = 0.045, color = 0x1b1820) {
  const key = thickness + '_' + color;
  if (outlineMats.has(key)) return outlineMats.get(key);
  const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 oNormal;')
      .replace('#include <begin_vertex>', `vec3 transformed = vec3(position) + oNormal * ${thickness.toFixed(4)};`);
  };
  m.customProgramCacheKey = () => 'outline' + key;
  outlineMats.set(key, m);
  return m;
}

// averaged ("smooth") normals so the pushed-out hull has no cracks at corners
export function addOutlineNormals(geo) {
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const map = new Map();
  const n = pos.count;
  const keyOf = (i) => `${Math.round(pos.getX(i) * 200)},${Math.round(pos.getY(i) * 200)},${Math.round(pos.getZ(i) * 200)}`;
  const keys = new Array(n);
  for (let i = 0; i < n; i++) {
    const k = keyOf(i); keys[i] = k;
    let a = map.get(k);
    if (!a) { a = [0, 0, 0]; map.set(k, a); }
    a[0] += nor.getX(i); a[1] += nor.getY(i); a[2] += nor.getZ(i);
  }
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = map.get(keys[i]);
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    out[i * 3] = a[0] / l; out[i * 3 + 1] = a[1] / l; out[i * 3 + 2] = a[2] / l;
  }
  geo.setAttribute('oNormal', new THREE.BufferAttribute(out, 3));
  return geo;
}

export function withOutline(mesh, thickness = 0.045) {
  if (!mesh.geometry.attributes.oNormal) addOutlineNormals(mesh.geometry);
  const o = new THREE.Mesh(mesh.geometry, outlineMaterial(thickness));
  o.castShadow = false; o.receiveShadow = false;
  o.userData.isOutline = true;
  mesh.add(o);
  return mesh;
}

// ------------------------------------------------------------ geometry merge
// parts: [{ geo, matrix }] -> one non-indexed BufferGeometry with box-projected UVs
const _m3 = new THREE.Matrix3();
const _v = new THREE.Vector3();
export function mergeParts(parts, { boxUV = 0, colors = false } = {}) {
  let total = 0;
  const prepared = parts.map((p) => {
    let g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    if (p.matrix) {
      g.applyMatrix4(p.matrix);
    }
    total += g.attributes.position.count;
    return { g, color: p.color };
  });
  const pos = new Float32Array(total * 3);
  const nor = new Float32Array(total * 3);
  const uv = new Float32Array(total * 2);
  const col = colors ? new Float32Array(total * 3) : null;
  let o = 0;
  const tmpC = new THREE.Color();
  for (const { g, color } of prepared) {
    const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
    if (color !== undefined && col) tmpC.set(color);
    for (let i = 0; i < P.count; i++) {
      const k = o + i;
      pos[k * 3] = P.getX(i); pos[k * 3 + 1] = P.getY(i); pos[k * 3 + 2] = P.getZ(i);
      nor[k * 3] = N.getX(i); nor[k * 3 + 1] = N.getY(i); nor[k * 3 + 2] = N.getZ(i);
      if (boxUV) {
        const nx = Math.abs(N.getX(i)), ny = Math.abs(N.getY(i)), nz = Math.abs(N.getZ(i));
        const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
        if (nx >= ny && nx >= nz) { uv[k * 2] = z * boxUV; uv[k * 2 + 1] = y * boxUV; }
        else if (ny >= nz) { uv[k * 2] = x * boxUV; uv[k * 2 + 1] = z * boxUV; }
        else { uv[k * 2] = x * boxUV; uv[k * 2 + 1] = y * boxUV; }
      } else if (U) { uv[k * 2] = U.getX(i); uv[k * 2 + 1] = U.getY(i); }
      if (col) { col[k * 3] = tmpC.r; col[k * 3 + 1] = tmpC.g; col[k * 3 + 2] = tmpC.b; }
    }
    o += P.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (col) out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.computeBoundingSphere();
  out.computeBoundingBox();
  return out;
}

// Collects parts per material key then builds merged meshes.
export class PartBuilder {
  constructor() { this.groups = new Map(); }
  add(matKey, geo, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1], color) {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2], 'YXZ'));
    m.compose(new THREE.Vector3(...pos), q, new THREE.Vector3(...scale));
    if (!this.groups.has(matKey)) this.groups.set(matKey, []);
    this.groups.get(matKey).push({ geo, matrix: m, color });
    return this;
  }
  addMatrix(matKey, geo, matrix, color) {
    if (!this.groups.has(matKey)) this.groups.set(matKey, []);
    this.groups.get(matKey).push({ geo, matrix, color });
  }
  // materials: { key: { mat, outline: bool, boxUV, shadow } }
  build(materials, parent) {
    const meshes = {};
    for (const [key, parts] of this.groups) {
      const def = materials[key];
      if (!def) continue;
      const geo = mergeParts(parts, { boxUV: def.boxUV || 0, colors: !!def.colors });
      const mesh = new THREE.Mesh(geo, def.mat);
      mesh.castShadow = def.shadow !== false;
      mesh.receiveShadow = def.receive !== false;
      if (def.outline) withOutline(mesh, def.outline === true ? 0.045 : def.outline);
      parent.add(mesh);
      meshes[key] = mesh;
    }
    return meshes;
  }
}

// ------------------------------------------------------------ canvas helpers
export function canvasTex(w, h, draw, { repeat = false, nearest = false, srgb = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  if (nearest) { t.magFilter = THREE.NearestFilter; }
  t.anisotropy = 4;
  return t;
}
const hex = (c) => '#' + new THREE.Color(c).getHexString();
const shade = (c, f) => { const k = new THREE.Color(c); k.multiplyScalar(f); return '#' + k.getHexString(); };

const camoCache = new Map();
export function camoTexture(camo, nationColor, nationColor2) {
  const key = camo + '_' + nationColor;
  if (camoCache.has(key)) return camoCache.get(key);
  const rng = makeRng(camo.length * 999 + nationColor);
  const tex = canvasTex(256, 256, (g, w, h) => {
    const base = hex(nationColor);
    const blob = (cols, n, rmin, rmax, squash = 1) => {
      for (let i = 0; i < n; i++) {
        g.fillStyle = cols[i % cols.length];
        const x = rng() * w, y = rng() * h, r = rmin + rng() * (rmax - rmin);
        for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) {
          g.beginPath();
          const pts = 9;
          for (let k = 0; k <= pts; k++) {
            const a = (k / pts) * Math.PI * 2;
            const rr = r * (0.7 + 0.5 * Math.sin(a * 3 + i));
            const px = x + ox + Math.cos(a) * rr, py = y + oy + Math.sin(a) * rr * squash;
            k ? g.lineTo(px, py) : g.moveTo(px, py);
          }
          g.closePath(); g.fill();
        }
      }
    };
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    switch (camo) {
      case 'woodland': blob(['#4d5b2c', '#3a2f22', '#6f7d3a'], 22, 18, 34); break;
      case 'desert': g.fillStyle = '#c8a36a'; g.fillRect(0, 0, w, h); blob(['#a97f4b', '#e0c48e', '#8e6b3f'], 18, 20, 40, 0.6); break;
      case 'winter': g.fillStyle = '#e8eef2'; g.fillRect(0, 0, w, h); blob([base, shade(nationColor, 0.8)], 14, 14, 30); break;
      case 'tiger': g.fillStyle = '#d98b2b'; g.fillRect(0, 0, w, h); g.fillStyle = '#231a14';
        for (let i = 0; i < 14; i++) { const x = (i / 14) * w + rng() * 8; g.beginPath(); g.moveTo(x, 0); g.quadraticCurveTo(x + 22 * (rng() - 0.5), h * 0.5, x + 10 * (rng() - 0.5), h); g.lineWidth = 6 + rng() * 6; g.strokeStyle = '#231a14'; g.stroke(); } break;
      case 'digital': {
        const cols = [base, shade(nationColor, 0.7), shade(nationColor, 1.25), '#3b3b33'];
        for (let y = 0; y < h; y += 16) for (let x = 0; x < w; x += 16) { g.fillStyle = cols[Math.floor(rng() * cols.length)]; g.fillRect(x, y, 16, 16); }
        break;
      }
      case 'polka': g.fillStyle = '#f2e6c9'; g.fillRect(0, 0, w, h);
        for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) { g.fillStyle = ['#e94f37', '#3f88c5', '#f6ae2d', '#44af69'][(x + y) % 4]; g.beginPath(); g.arc(x * 44 + (y % 2) * 22 + 10, y * 44 + 10, 11, 0, Math.PI * 2); g.fill(); } break;
      case 'flames': g.fillStyle = '#1d1b22'; g.fillRect(0, 0, w, h);
        for (let i = 0; i < 6; i++) { const y0 = i * 44 + 10; const grd = g.createLinearGradient(0, y0, w, y0); grd.addColorStop(0, '#ffde59'); grd.addColorStop(0.5, '#ff7b25'); grd.addColorStop(1, '#d7263d'); g.fillStyle = grd;
          g.beginPath(); g.moveTo(0, y0 + 20); for (let x = 0; x <= w; x += 32) { g.quadraticCurveTo(x + 16, y0 - 12 - rng() * 10, x + 32, y0 + 14); } g.lineTo(w, y0 + 30); g.lineTo(0, y0 + 30); g.fill(); } break;
      case 'candy': for (let i = -h; i < w + h; i += 32) { g.fillStyle = (i / 32) % 2 === 0 ? '#ff7eb6' : '#fff1f8'; g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 16, 0); g.lineTo(i + 16 + h, h); g.lineTo(i + h, h); g.fill(); } break;
      case 'gold': { const grd = g.createLinearGradient(0, 0, w, h); grd.addColorStop(0, '#ffe680'); grd.addColorStop(0.5, '#e5a823'); grd.addColorStop(1, '#fff2b3'); g.fillStyle = grd; g.fillRect(0, 0, w, h);
        g.globalAlpha = 0.25; blob(['#fff8d6', '#b8860b'], 10, 10, 26); g.globalAlpha = 1; break; }
      default: // factory: subtle weathering
        g.globalAlpha = 0.18; blob([shade(nationColor, 0.85), shade(nationColor, 1.12)], 16, 16, 40); g.globalAlpha = 1;
    }
    // grime gradient
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, 'rgba(255,255,255,0.0)'); gr.addColorStop(1, 'rgba(60,45,30,0.12)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }, { repeat: true });
  camoCache.set(key, tex);
  return tex;
}

let treadTex = null;
export function treadTexture() {
  if (treadTex) return treadTex;
  treadTex = canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = '#3a3833'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 4; i++) {
      g.fillStyle = '#2a2825'; g.fillRect(i * 16, 0, 9, h);
      g.fillStyle = '#5a554c'; g.fillRect(i * 16 + 9, 0, 3, h);
    }
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, h * 0.45, w, h * 0.1);
  }, { repeat: true });
  return treadTex;
}

const emblemCache = new Map();
export function emblemTexture(nation, number, accent) {
  const key = nation + number;
  if (emblemCache.has(key)) return emblemCache.get(key);
  const t = canvasTex(256, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    // emblem
    const cx = 64, cy = 64;
    g.lineWidth = 8; g.strokeStyle = '#1b1820'; g.fillStyle = hex(accent);
    if (nation === 'verdan') { // cog
      g.beginPath();
      for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; const r = i % 2 ? 34 : 46; g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); }
      g.closePath(); g.stroke(); g.fill();
      g.fillStyle = '#1b1820'; g.beginPath(); g.arc(cx, cy, 13, 0, Math.PI * 2); g.fill();
    } else if (nation === 'sandor') { // sun
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; g.beginPath(); g.moveTo(cx + Math.cos(a - 0.25) * 24, cy + Math.sin(a - 0.25) * 24); g.lineTo(cx + Math.cos(a) * 50, cy + Math.sin(a) * 50); g.lineTo(cx + Math.cos(a + 0.25) * 24, cy + Math.sin(a + 0.25) * 24); g.closePath(); g.stroke(); g.fill(); }
      g.beginPath(); g.arc(cx, cy, 26, 0, Math.PI * 2); g.stroke(); g.fill();
    } else { // flake
      g.lineCap = 'round';
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; g.save(); g.translate(cx, cy); g.rotate(a);
        g.strokeStyle = '#1b1820'; g.lineWidth = 16; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -46); g.moveTo(0, -28); g.lineTo(-12, -40); g.moveTo(0, -28); g.lineTo(12, -40); g.stroke();
        g.strokeStyle = hex(accent); g.lineWidth = 8; g.stroke(); g.restore(); }
    }
    // number
    g.font = 'bold 76px "Lilita One", Impact, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 10; g.strokeStyle = '#1b1820'; g.strokeText(String(number), 186, 68);
    g.fillStyle = '#f7f1e3'; g.fillText(String(number), 186, 68);
  });
  emblemCache.set(key, t);
  return t;
}

// soft round sprite used by the particle system (white, alpha falloff)
let particleTex = null;
export function particleAtlas() {
  if (particleTex) return particleTex;
  // 4 cells: 0 soft dot, 1 puffy smoke, 2 spark/star, 3 debris chunk
  particleTex = canvasTex(256, 256, (g) => {
    const cell = 128;
    // soft
    let gr = g.createRadialGradient(64, 64, 0, 64, 64, 62);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, cell, cell);
    // puffy cartoon smoke: several overlapping circles with hard-ish edge
    const rng = makeRng(5);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2, r = i === 0 ? 0 : 26;
      const x = cell + 64 + Math.cos(a) * r, y = 64 + Math.sin(a) * r, rad = i === 0 ? 38 : 24 + rng() * 8;
      gr = g.createRadialGradient(x - rad * 0.3, y - rad * 0.3, rad * 0.1, x, y, rad);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.85, 'rgba(225,225,225,0.95)'); gr.addColorStop(1, 'rgba(200,200,200,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
    }
    // star spark
    g.save(); g.translate(64, 128 + 64);
    gr = g.createRadialGradient(0, 0, 0, 0, 0, 60);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.2, 'rgba(255,255,255,0.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    for (let i = 0; i < 4; i++) { g.rotate(Math.PI / 4); g.beginPath(); g.ellipse(0, 0, 60, i % 2 ? 6 : 10, 0, 0, Math.PI * 2); g.fill(); }
    g.beginPath(); g.arc(0, 0, 18, 0, Math.PI * 2); g.fill();
    g.restore();
    // chunk (solid rounded square)
    g.fillStyle = '#fff';
    g.beginPath(); g.moveTo(128 + 30, 128 + 24); g.lineTo(128 + 98, 128 + 34); g.lineTo(128 + 104, 128 + 96); g.lineTo(128 + 26, 128 + 102); g.closePath(); g.fill();
  }, { srgb: false });
  return particleTex;
}

let decalTexCache = {};
export function decalTexture(kind) {
  if (decalTexCache[kind]) return decalTexCache[kind];
  let t;
  if (kind === 'scorch') {
    t = canvasTex(128, 128, (g) => {
      const gr = g.createRadialGradient(64, 64, 4, 64, 64, 62);
      gr.addColorStop(0, 'rgba(20,16,14,0.9)'); gr.addColorStop(0.55, 'rgba(30,24,20,0.6)'); gr.addColorStop(1, 'rgba(30,24,20,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
      const rng = makeRng(9);
      g.fillStyle = 'rgba(15,12,10,0.6)';
      for (let i = 0; i < 12; i++) { const a = rng() * 6.28; g.beginPath(); g.ellipse(64 + Math.cos(a) * 40, 64 + Math.sin(a) * 40, 10, 4, a, 0, 6.28); g.fill(); }
    });
  } else if (kind === 'track') {
    t = canvasTex(32, 64, (g) => {
      g.fillStyle = 'rgba(40,30,20,0.0)'; g.fillRect(0, 0, 32, 64);
      for (let y = 0; y < 64; y += 8) { g.fillStyle = 'rgba(45,35,25,0.55)'; g.fillRect(2, y, 28, 5); }
    });
  } else if (kind === 'ring') {
    t = canvasTex(256, 256, (g) => {
      g.strokeStyle = '#fff'; g.lineWidth = 10;
      g.beginPath(); g.arc(128, 128, 118, 0, Math.PI * 2); g.stroke();
      g.lineWidth = 6; g.setLineDash([18, 14]);
      g.beginPath(); g.arc(128, 128, 100, 0, Math.PI * 2); g.stroke();
      const gr = g.createRadialGradient(128, 128, 30, 128, 128, 118);
      gr.addColorStop(0, 'rgba(255,255,255,0.0)'); gr.addColorStop(1, 'rgba(255,255,255,0.22)');
      g.fillStyle = gr; g.beginPath(); g.arc(128, 128, 118, 0, Math.PI * 2); g.fill();
    });
  } else if (kind === 'flag') {
    t = canvasTex(64, 64, (g) => { g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 64); });
  }
  decalTexCache[kind] = t;
  return t;
}

export function letterTexture(letter, color = '#ffffff') {
  return canvasTex(128, 128, (g) => {
    g.font = 'bold 100px "Lilita One", Impact, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 12; g.strokeStyle = '#1b1820'; g.strokeText(letter, 64, 70);
    g.fillStyle = color; g.fillText(letter, 64, 70);
  });
}
