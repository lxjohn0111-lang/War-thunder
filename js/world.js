// ---------------------------------------------------------------------------
// World: terrain, sky, water, vegetation, buildings, obstacles, capture zones,
// raycasting / line of sight and a navigation grid for the AI.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { makeRng, makeNoise2D, fbm, clamp, smoothstep, distToSegment2D, lerp } from './utils.js';
import { toon, GRAD3, GRAD4, withOutline, addOutlineNormals, decalTexture, letterTexture } from './toon.js';
import { treeGeometries, buildHouse, buildWindmill, buildCapFlag, mergeGeoList, box, cyl } from './models.js';

export const WORLD_HALF = 500;
export const PLAY_HALF = 250;
const GRID = 200;              // terrain segments
const CELL = (WORLD_HALF * 2) / GRID;

const BIOMES = {
  meadow: {
    ground: [0x86c552, 0x74b547, 0x9bd15e], dirt: 0xb08a55, road: 0xcfae78, rock: 0x9a958e, bank: 0x9c8a62, high: 0x6f9e48,
    trees: [{ style: 'round', colors: [0x58a83f, 0x6dbb48, 0x4c9637], w: 5 }, { style: 'poplar', colors: [0x478f3a, 0x55a043], w: 2 }, { style: 'bush', colors: [0x5aa43e, 0x6fb84b], w: 3 }],
    trunk: 0x6b4a2e, grass: [0x8fd45a, 0x7cc44e, 0xa6de6a], flowers: [0xffffff, 0xffd84a, 0xff7aa8, 0xc58cff], house: 'cottage',
    walls: [0xf3ead2, 0xf6d7a8, 0xe9e2d0, 0xd9e6f0, 0xf2c6b4], roofs: [0xc0503a, 0x9c4a3a, 0x5a6f8a, 0xb86a3a], water: [0x3fa3d8, 0x6fd0f5], grassDensity: 1,
  },
  desert: {
    ground: [0xeac98a, 0xe0b977, 0xf0d39a], dirt: 0xcf9f62, road: 0xd8b27a, rock: 0xc07a4f, bank: 0xb89a6a, high: 0xd09a5c,
    trees: [{ style: 'palm', colors: [0x6aa03c, 0x7cb048], w: 3 }, { style: 'bush', colors: [0x9aa95a, 0x8b9b4f], w: 4 }],
    trunk: 0x8a6a42, grass: [0xc9c070, 0xb7b360], flowers: [0xffe08a], house: 'flat',
    walls: [0xf0dcb4, 0xe8cfa0, 0xf6e6c8, 0xdcb98a], roofs: [0xc98a5a], water: [0x2fb4c8, 0x7fe6e0], grassDensity: 0.3,
  },
  snow: {
    ground: [0xf4f8fc, 0xe6eef6, 0xffffff], dirt: 0xcfd6de, road: 0xbfb6aa, rock: 0x7f8894, bank: 0xd5e0ea, high: 0xe9f0f7,
    trees: [{ style: 'pine', colors: [0x2f6e55, 0x3a7d60, 0x285f4a], w: 6, snowy: true }, { style: 'bush', colors: [0x4e7d68], w: 1, snowy: true }],
    trunk: 0x5a4030, grass: [0xd8e3ea], flowers: [], house: 'cabin',
    walls: [0x8a5a3a], roofs: [0xf4f8fc, 0x9a3a2f], water: [0xa9dcf0, 0xd8f2fb], grassDensity: 0.15, ice: true,
  },
  autumn: {
    ground: [0xa8b84e, 0xbfae4a, 0x96a845], dirt: 0xa9763f, road: 0xcaa271, rock: 0x938a80, bank: 0x9c8a62, high: 0x8f9a46,
    trees: [{ style: 'round', colors: [0xe8892e, 0xd9532f, 0xf2c14a, 0xc9672a], w: 6 }, { style: 'poplar', colors: [0xf0b43a, 0xd97a2c], w: 2 }, { style: 'pine', colors: [0x3b6e4a], w: 1 }, { style: 'bush', colors: [0xd0742e, 0xb5502b], w: 2 }],
    trunk: 0x5e3f28, grass: [0xc4b44e, 0xd6a24a, 0xa9b84e], flowers: [0xffd84a, 0xff9a3a], house: 'cottage',
    walls: [0xf3ead2, 0xe9d6b0, 0xd8c8b0, 0xf6e2c8], roofs: [0x7a3a2a, 0x5a4a5a, 0x9c5a2a], water: [0x3a8fb8, 0x6cc4e0], grassDensity: 0.8,
  },
};

export const SKIES = {
  day:     { top: 0x4a9df5, hor: 0xd4ecff, sun: 0xfff1d8, sunI: 2.4, hemiS: 0xcbe6ff, hemiG: 0x7a8a5a, hemiI: 1.35, fog: 0xd2e8f8, dir: [0.45, 0.75, 0.35], amb: 0.25 },
  sunset:  { top: 0x4b5aa8, hor: 0xffb47e, sun: 0xffb27a, sunI: 2.3, hemiS: 0xffd0b0, hemiG: 0x7a5a48, hemiI: 1.2, fog: 0xf2bf98, dir: [0.75, 0.32, -0.45], amb: 0.25 },
  morning: { top: 0x6fa8e8, hor: 0xeef4fa, sun: 0xfff4e6, sunI: 2.1, hemiS: 0xe6f2ff, hemiG: 0x9aa8b6, hemiI: 1.45, fog: 0xe4eef7, dir: [-0.5, 0.55, 0.45], amb: 0.3 },
  golden:  { top: 0x5f98dd, hor: 0xffdca6, sun: 0xffd494, sunI: 2.4, hemiS: 0xffe6c0, hemiG: 0x86704a, hemiI: 1.25, fog: 0xf3dcb6, dir: [-0.6, 0.45, -0.3], amb: 0.25 },
};

export class World {
  constructor(scene, mapDef, quality = 'high') {
    this.scene = scene;
    this.map = mapDef;
    this.biome = BIOMES[mapDef.biome];
    this.sky = SKIES[mapDef.time];
    this.quality = quality;
    this.rng = makeRng(mapDef.seed);
    this.noise = makeNoise2D(mapDef.seed);
    this.noise2 = makeNoise2D(mapDef.seed + 77);
    this.group = new THREE.Group();
    scene.add(this.group);
    this.obstacles = [];      // buildings, rocks, walls: { x,z,hw,hd,rot,h,cos,sin,r,type,hp,alive,mesh }
    this.trees = [];
    this.props = [];          // small destructibles (fences, crates, poles)
    this.points = [];         // capture point defs {id, x, z, r}
    this.roads = [];
    this.rivers = [];
    this.animated = [];
    this.time = 0;
    this.waterLevel = 0.0;

    this.layout();
    this.buildHeights();
    this.buildTerrainMesh();
    this.buildSkyAndLights();
    this.buildWater();
    this.buildVillage();
    this.buildVegetation();
    this.buildRocks();
    this.buildProps();
    this.buildClouds();
    this.buildPoints();
    this.buildWeather();
    this.nav = new NavGrid(this);
  }

  // ------------------------------------------------------------ layout
  layout() {
    const r = this.rng;
    const m = this.map;
    // capture points (A west, B center, C east)
    const jitter = () => r.range(-25, 25);
    this.points = [
      { id: 'A', x: -125 + jitter() * 0.5, z: jitter(), r: 15 },
      { id: 'B', x: 0, z: jitter() * 0.4, r: 15 },
      { id: 'C', x: 125 + jitter() * 0.5, z: jitter(), r: 15 },
    ];
    this.spawns = [[], []];
    for (let i = 0; i < 10; i++) {
      const x = -90 + i * 20 + r.range(-3, 3);
      this.spawns[0].push({ x, z: -215 + r.range(-4, 4), yaw: 0 });
      this.spawns[1].push({ x, z: 215 + r.range(-4, 4), yaw: Math.PI });
    }
    // roads: N-S main road through B, E-W road through points
    const P = this.points;
    this.roads.push([[0, -260], [-10, -150], [8, -60], [P[1].x, P[1].z], [-6, 70], [10, 150], [0, 260]]);
    this.roads.push([[-260, P[0].z * 0.5], [P[0].x, P[0].z], [-60, P[1].z * 0.5 - 6], [P[1].x, P[1].z], [60, P[1].z * 0.5 + 5], [P[2].x, P[2].z], [260, P[2].z * 0.5]]);
    this.roads.push([[P[0].x, P[0].z], [-110, -120], [-60, -205]]);
    this.roads.push([[P[2].x, P[2].z], [110, 120], [60, 205]]);
    // rivers
    if (m.river) {
      const pts = [];
      const ang = m.biome === 'autumn' ? 0.6 : 0.0;
      for (let t = -1.2; t <= 1.2; t += 0.04) {
        const along = t * 420;
        const off = Math.sin(t * 5.2 + 1.3) * 28 + Math.sin(t * 11) * 8;
        // river runs roughly N-S between B and C (x≈60)
        let x = 62 + off, z = along;
        const cx = x * Math.cos(ang) - z * Math.sin(ang), cz = x * Math.sin(ang) + z * Math.cos(ang);
        pts.push([cx, cz]);
      }
      this.rivers.push({ pts, w: 11 });
    }
    if (m.lake) this.lake = { x: P[2].x + 10, z: P[2].z + 60, r: 48 };
    if (m.oasis) this.oasis = { x: P[1].x + 35, z: P[1].z + 30, r: 16 };
    if (m.biome === 'desert') {
      this.mesas = [];
      for (let i = 0; i < 9; i++) {
        let x, z, ok = false, tries = 0;
        while (!ok && tries++ < 50) {
          x = r.range(-230, 230); z = r.range(-150, 150);
          ok = P.every((p) => Math.hypot(p.x - x, p.z - z) > 55) && !this.nearRoad(x, z, 22);
        }
        if (ok) this.mesas.push({ x, z, r: r.range(14, 26), h: r.range(9, 16) });
      }
    }
  }

  nearRoad(x, z, d) { return this.roadDist(x, z) < d; }
  roadDist(x, z) {
    let best = 1e9;
    for (const rd of this.roads) for (let i = 0; i < rd.length - 1; i++) {
      const dd = distToSegment2D(x, z, rd[i][0], rd[i][1], rd[i + 1][0], rd[i + 1][1]);
      if (dd < best) best = dd;
    }
    return best;
  }
  riverDist(x, z) {
    let best = 1e9;
    for (const rv of this.rivers) for (let i = 0; i < rv.pts.length - 1; i++) {
      const dd = distToSegment2D(x, z, rv.pts[i][0], rv.pts[i][1], rv.pts[i + 1][0], rv.pts[i + 1][1]);
      if (dd < best) best = dd;
    }
    return best;
  }

  // ------------------------------------------------------------ heights
  rawHeight(x, z) {
    const n = this.noise, n2 = this.noise2;
    let h = 3 + fbm(n, x / 190, z / 190, 4) * 7 + fbm(n2, x / 55, z / 55, 3) * 1.6;
    // flatter center
    const dc = Math.max(Math.abs(x), Math.abs(z));
    // outer mountains
    const edge = smoothstep(PLAY_HALF - 5, 470, dc);
    h += Math.pow(edge, 1.4) * (75 + fbm(n, x / 70, z / 70, 4) * 35);
    // mesas
    if (this.mesas) for (const m of this.mesas) {
      const d = Math.hypot(x - m.x, z - m.z) + fbm(n2, x / 12, z / 12, 2) * 4;
      h += (1 - smoothstep(m.r * 0.75, m.r, d)) * m.h;
    }
    // desert dunes
    if (this.map.biome === 'desert') h += Math.abs(Math.sin(x / 26 + fbm(n, x / 90, z / 90) * 3)) * 1.6 * (1 - edge);
    // flatten capture points & spawns
    for (const p of this.points) {
      const d = Math.hypot(x - p.x, z - p.z);
      const f = smoothstep(p.r + 18, p.r + 2, d);
      h = lerp(h, 3 + fbm(n, p.x / 190, p.z / 190, 4) * 7, f * 0.85);
    }
    for (const sz of [-215, 215]) {
      const f = smoothstep(40, 18, Math.abs(z - sz)) * smoothstep(130, 100, Math.abs(x));
      h = lerp(h, 3.5, f * 0.8);
    }
    // roads: gentle smoothing
    const rd = this.roadDist(x, z);
    if (rd < 9) h = lerp(h, h * 0.9 + 0.3, smoothstep(9, 3, rd));
    // rivers carve
    if (this.rivers.length) {
      const d = this.riverDist(x, z);
      const w = this.rivers[0].w;
      if (d < w + 14) {
        const bed = this.waterLevel - 1.0;
        const t = smoothstep(w + 14, w * 0.4, d);
        h = lerp(Math.max(h, 1.2), bed, t);
      }
    }
    if (this.lake) {
      const d = Math.hypot(x - this.lake.x, z - this.lake.z);
      h = lerp(h, this.waterLevel - 0.1, smoothstep(this.lake.r + 12, this.lake.r - 4, d));
    }
    if (this.oasis) {
      const d = Math.hypot(x - this.oasis.x, z - this.oasis.z);
      h = lerp(h, this.waterLevel - 1.2, smoothstep(this.oasis.r + 8, this.oasis.r - 5, d));
    }
    if (!this.rivers.length && !this.lake && !this.oasis) h = Math.max(h, 0.8);
    return h;
  }

  buildHeights() {
    const N = GRID + 1;
    this.heights = new Float32Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = -WORLD_HALF + i * CELL, z = -WORLD_HALF + j * CELL;
      this.heights[j * N + i] = this.rawHeight(x, z);
    }
  }

  heightAt(x, z) {
    const N = GRID + 1;
    const fx = clamp((x + WORLD_HALF) / CELL, 0, GRID - 0.001), fz = clamp((z + WORLD_HALF) / CELL, 0, GRID - 0.001);
    const i = Math.floor(fx), j = Math.floor(fz);
    const tx = fx - i, tz = fz - j;
    const h = this.heights;
    const a = h[j * N + i], b = h[j * N + i + 1], c = h[(j + 1) * N + i], d = h[(j + 1) * N + i + 1];
    // match the triangle split used by PlaneGeometry (diagonal from (i,j+1) to (i+1,j))
    if (tx + tz <= 1) return a + (b - a) * tx + (c - a) * tz;
    return d + (c - d) * (1 - tx) + (b - d) * (1 - tz);
  }
  groundAt(x, z) {
    // ground including frozen lake surface
    const h = this.heightAt(x, z);
    if (this.biome.ice && h < this.waterLevel) return this.waterLevel;
    return h;
  }
  normalAt(x, z, out = new THREE.Vector3()) {
    const e = 1.5;
    const hl = this.groundAt(x - e, z), hr = this.groundAt(x + e, z), hd = this.groundAt(x, z - e), hu = this.groundAt(x, z + e);
    return out.set(hl - hr, 2 * e, hd - hu).normalize();
  }
  waterDepth(x, z) {
    if (this.biome.ice) return 0;
    return Math.max(0, this.waterLevel - this.heightAt(x, z));
  }
  inPlay(x, z, margin = 0) { return Math.abs(x) < PLAY_HALF - margin && Math.abs(z) < PLAY_HALF - margin; }

  // ------------------------------------------------------------ terrain mesh
  buildTerrainMesh() {
    const b = this.biome;
    const geo = new THREE.PlaneGeometry(WORLD_HALF * 2, WORLD_HALF * 2, GRID, GRID);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const N = GRID + 1;
      const gi = Math.round((x + WORLD_HALF) / CELL), gj = Math.round((z + WORLD_HALF) / CELL);
      pos.setY(i, this.heights[gj * N + gi]);
    }
    const g2 = geo.toNonIndexed();
    g2.computeVertexNormals();
    // flat-shaded vertex colors per triangle
    const p2 = g2.attributes.position;
    const nrm = g2.attributes.normal;
    const colors = new Float32Array(p2.count * 3);
    const c = new THREE.Color();
    const groundCols = b.ground.map((h) => new THREE.Color(h));
    const tmp = new THREE.Color();
    for (let t = 0; t < p2.count; t += 3) {
      const cx = (p2.getX(t) + p2.getX(t + 1) + p2.getX(t + 2)) / 3;
      const cz = (p2.getZ(t) + p2.getZ(t + 1) + p2.getZ(t + 2)) / 3;
      const cy = (p2.getY(t) + p2.getY(t + 1) + p2.getY(t + 2)) / 3;
      // face normal y
      const ax = p2.getX(t + 1) - p2.getX(t), ay = p2.getY(t + 1) - p2.getY(t), az = p2.getZ(t + 1) - p2.getZ(t);
      const bx = p2.getX(t + 2) - p2.getX(t), by = p2.getY(t + 2) - p2.getY(t), bz = p2.getZ(t + 2) - p2.getZ(t);
      let ny = az * bx - ax * bz; const nx = ay * bz - az * by, nz = ax * by - ay * bx;
      ny = Math.abs(ny) / Math.hypot(nx, ny, nz);
      const nv = fbm(this.noise2, cx / 30, cz / 30, 2);
      const k = clamp(nv * 0.5 + 0.5, 0, 0.999) * groundCols.length;
      const i0 = Math.floor(k), i1 = Math.min(groundCols.length - 1, i0 + 1);
      c.copy(groundCols[i0]).lerp(groundCols[i1], k - i0);
      // dirt patches
      const dn = this.noise(cx / 40 + 50, cz / 40);
      if (dn > 0.55) c.lerp(tmp.set(b.dirt), smoothstep(0.55, 0.75, dn) * 0.7);
      // roads
      const rd = this.roadDist(cx, cz);
      if (rd < 5.5) c.lerp(tmp.set(b.road), smoothstep(5.5, 3.5, rd));
      // steep -> rock
      if (ny < 0.8) c.lerp(tmp.set(b.rock), smoothstep(0.8, 0.6, ny));
      // banks / beds
      if (cy < this.waterLevel + 0.6 && (this.rivers.length || this.oasis)) c.lerp(tmp.set(b.bank), smoothstep(this.waterLevel + 0.6, this.waterLevel - 0.3, cy));
      // high ground tint
      if (cy > 20) c.lerp(tmp.set(b.high), smoothstep(20, 45, cy) * 0.6);
      if (this.map.biome !== 'desert' && cy > 55) c.lerp(tmp.set(0xffffff), smoothstep(55, 75, cy));
      // capture zone pads
      for (const p of this.points) {
        const d = Math.hypot(cx - p.x, cz - p.z);
        if (d < p.r + 1) c.lerp(tmp.set(b.dirt), 0.35);
      }
      // subtle random variance
      const v = 0.96 + ((Math.sin(cx * 12.9898 + cz * 78.233) * 43758.5453) % 1 + 1) % 1 * 0.08;
      c.multiplyScalar(v);
      for (let k2 = 0; k2 < 3; k2++) { colors[(t + k2) * 3] = c.r; colors[(t + k2) * 3 + 1] = c.g; colors[(t + k2) * 3 + 2] = c.b; }
    }
    g2.computeVertexNormals();
    g2.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: GRAD4 });
    mat.flatShading = true;
    const mesh = new THREE.Mesh(g2, mat);
    mesh.receiveShadow = true;
    this.group.add(mesh);
    this.terrain = mesh;
    geo.dispose();
  }

  // ------------------------------------------------------------ sky / lights
  buildSkyAndLights() {
    const s = this.sky;
    const sunDir = new THREE.Vector3(...s.dir).normalize();
    this.sunDir = sunDir;
    const skyGeo = new THREE.SphereGeometry(1400, 32, 16);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color(s.top) }, hor: { value: new THREE.Color(s.hor) }, sunCol: { value: new THREE.Color(s.sun) }, sunDir: { value: sunDir } },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*p; gl_Position.z = gl_Position.w*0.9999; }',
      fragmentShader: `uniform vec3 top; uniform vec3 hor; uniform vec3 sunCol; uniform vec3 sunDir; varying vec3 vDir;
        void main(){ float h = clamp(vDir.y,0.0,1.0); vec3 c = mix(hor, top, pow(h,0.55));
          c = mix(c, hor*0.92, smoothstep(0.0,-0.2,vDir.y));
          float sd = max(dot(normalize(vDir), normalize(sunDir)),0.0);
          c += sunCol * (pow(sd, 600.0)*1.5 + pow(sd, 12.0)*0.25);
          float disc = smoothstep(0.9985,0.999,sd); c = mix(c, vec3(1.0,0.98,0.9), disc);
          gl_FragColor = vec4(c,1.0); }`,
    });
    this.skyMesh = new THREE.Mesh(skyGeo, skyMat);
    this.skyMesh.renderOrder = -10;
    this.scene.add(this.skyMesh);
    this.scene.fog = new THREE.Fog(s.fog, 180, 820);
    this.scene.background = new THREE.Color(s.hor);

    this.hemi = new THREE.HemisphereLight(s.hemiS, s.hemiG, s.hemiI);
    this.scene.add(this.hemi);
    this.ambient = new THREE.AmbientLight(0xffffff, s.amb);
    this.scene.add(this.ambient);
    this.sun = new THREE.DirectionalLight(s.sun, s.sunI);
    this.sun.position.copy(sunDir).multiplyScalar(200);
    const shadows = this.quality !== 'low';
    this.sun.castShadow = shadows;
    if (shadows) {
      const sz = this.quality === 'high' ? 2048 : 1024;
      this.sun.shadow.mapSize.set(sz, sz);
      const sc = this.sun.shadow.camera;
      sc.left = -90; sc.right = 90; sc.top = 90; sc.bottom = -90; sc.near = 10; sc.far = 500;
      this.sun.shadow.bias = -0.0006;
      this.sun.shadow.normalBias = 0.6;
    }
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);
  }
  followShadow(x, z) {
    // snap to texel grid to avoid shimmering
    const snap = 2;
    x = Math.round(x / snap) * snap; z = Math.round(z / snap) * snap;
    const y = this.heightAt(x, z);
    this.sun.target.position.set(x, y, z);
    this.sun.position.set(x + this.sunDir.x * 220, y + this.sunDir.y * 220, z + this.sunDir.z * 220);
    this.skyMesh.position.set(x, 0, z);
  }

  // ------------------------------------------------------------ water
  buildWater() {
    if (!this.rivers.length && !this.lake && !this.oasis) return;
    const ice = this.biome.ice;
    const [c1, c2] = this.biome.water;
    const geo = new THREE.PlaneGeometry(WORLD_HALF * 2, WORLD_HALF * 2, 1, 1);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.ShaderMaterial({
      transparent: true, fog: true, depthWrite: false,
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), t: { value: 0 }, c1: { value: new THREE.Color(c1) }, c2: { value: new THREE.Color(c2) }, ice: { value: ice ? 1 : 0 } },
      vertexShader: `#include <fog_pars_vertex>
        varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; vec4 mvPosition = viewMatrix*w; gl_Position = projectionMatrix*mvPosition;
        #include <fog_vertex>
        }`,
      fragmentShader: `#include <fog_pars_fragment>
        uniform float t; uniform vec3 c1; uniform vec3 c2; uniform float ice; varying vec3 vW;
        void main(){
          float w1 = sin(vW.x*0.18 + t*1.1) * sin(vW.z*0.14 - t*0.8);
          float w2 = sin(vW.x*0.05 - vW.z*0.07 + t*0.5);
          float band = smoothstep(0.55, 0.62, w1*0.6 + w2*0.4);
          vec3 col = mix(c1, c2, 0.35 + 0.35*w2);
          col = mix(col, vec3(1.0), band * (ice > 0.5 ? 0.15 : 0.55));
          if (ice > 0.5) { float crack = smoothstep(0.97, 0.99, abs(sin(vW.x*0.31 + sin(vW.z*0.2)*2.0))); col = mix(col, vec3(0.75,0.88,0.95), crack); }
          gl_FragColor = vec4(col, ice > 0.5 ? 0.97 : 0.82);
          #include <fog_fragment>
        }`,
    });
    const water = new THREE.Mesh(geo, mat);
    water.position.y = this.waterLevel + (ice ? 0.02 : -0.15);
    water.renderOrder = 1;
    this.group.add(water);
    this.water = water;
    this.waterMat = mat;
    // bridges where roads cross rivers
    if (this.rivers.length) {
      for (const rd of this.roads) for (let i = 0; i < rd.length - 1; i++) {
        const [ax, az] = rd[i], [bx, bz] = rd[i + 1];
        for (let s = 0; s <= 40; s++) {
          const x = lerp(ax, bx, s / 40), z = lerp(az, bz, s / 40);
          if (this.riverDist(x, z) < 1.5) {
            const ang = Math.atan2(bx - ax, bz - az);
            this.addBridge(x, z, ang);
            s = 41;
          }
        }
      }
    }
  }
  addBridge(x, z, ang) {
    const g = new THREE.Group();
    const wood = toon(0x8a5a32), stone = toon(0xa7a39a);
    const len = 34;
    const deck = new THREE.Mesh(box(8, 0.5, len), wood); deck.position.y = 1.6; g.add(deck); withOutline(deck, 0.05);
    for (const s of [-1, 1]) {
      const rail = new THREE.Mesh(box(0.3, 0.9, len), wood); rail.position.set(s * 3.9, 2.3, 0); g.add(rail); withOutline(rail, 0.04);
      for (let k = -2; k <= 2; k++) { const pil = new THREE.Mesh(cyl(0.5, 0.6, 4, 8), stone); pil.position.set(s * 3, -0.4, k * 7); g.add(pil); }
    }
    g.position.set(x, 0, z); g.rotation.y = ang;
    g.traverse((o) => { if (o.isMesh && !o.userData.isOutline) { o.castShadow = true; o.receiveShadow = true; } });
    this.group.add(g);
    this.bridges = this.bridges || [];
    this.bridges.push({ x, z, ang, len, hw: 4, y: 1.85 });
  }
  bridgeHeight(x, z) {
    if (!this.bridges) return null;
    for (const b of this.bridges) {
      const dx = x - b.x, dz = z - b.z;
      const c = Math.cos(-b.ang), s = Math.sin(-b.ang);
      const lx = dx * c + dz * s, lz = -dx * s + dz * c;
      if (Math.abs(lx) < b.hw && Math.abs(lz) < b.len / 2) {
        const g = this.heightAt(x, z);
        const ramp = smoothstep(b.len / 2, b.len / 2 - 5, Math.abs(lz));
        return Math.max(g, lerp(g, b.y, ramp));
      }
    }
    return null;
  }
  driveHeight(x, z) {
    const bh = this.bridgeHeight(x, z);
    const g = this.groundAt(x, z);
    return bh !== null ? Math.max(bh, g) : g;
  }

  // ------------------------------------------------------------ obstacles
  addObstacle(o) {
    o.cos = Math.cos(o.rot || 0); o.sin = Math.sin(o.rot || 0);
    o.r = Math.hypot(o.hw, o.hd);
    o.alive = true;
    o.y0 = o.y0 ?? this.heightAt(o.x, o.z) - 0.5;
    this.obstacles.push(o);
    return o;
  }

  buildVillage() {
    const r = this.rng; const b = this.biome; const P = this.points;
    const centers = [];
    if (this.map.village === 'center') centers.push({ x: P[1].x, z: P[1].z, n: 16 });
    if (this.map.village === 'oasis') centers.push({ x: P[1].x, z: P[1].z, n: 18 });
    if (this.map.village === 'north') centers.push({ x: P[0].x, z: P[0].z, n: 10 }, { x: P[1].x, z: P[1].z, n: 8 });
    // scattered farms
    centers.push({ x: P[0].x + r.range(-20, 20), z: P[0].z + r.range(50, 80) * (r() < 0.5 ? -1 : 1), n: 3 });
    centers.push({ x: P[2].x + r.range(-20, 20), z: P[2].z + r.range(50, 80) * (r() < 0.5 ? -1 : 1), n: 3 });
    for (const c of centers) {
      let placed = 0, tries = 0;
      while (placed < c.n && tries++ < 300) {
        const a = r() * Math.PI * 2, d = r.range(20, 62);
        const x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d;
        if (!this.inPlay(x, z, 20)) continue;
        if (this.roadDist(x, z) < 9) continue;
        if (this.rivers.length && this.riverDist(x, z) < 20) continue;
        if (this.lake && Math.hypot(x - this.lake.x, z - this.lake.z) < this.lake.r + 10) continue;
        if (this.oasis && Math.hypot(x - this.oasis.x, z - this.oasis.z) < this.oasis.r + 9) continue;
        if (P.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + 9)) continue;
        if (Math.abs(z) > 170) continue;
        if (this.obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + 9)) continue;
        const ground = this.heightAt(x, z);
        const slope = Math.abs(this.heightAt(x + 5, z) - this.heightAt(x - 5, z)) + Math.abs(this.heightAt(x, z + 5) - this.heightAt(x, z - 5));
        if (slope > 4 || ground < this.waterLevel + 0.5) continue;
        let style = b.house;
        if (style === 'cottage' && r() < 0.18) style = 'barn';
        if (style === 'cottage' && placed === 0 && c.n > 10) style = 'tower';
        const house = buildHouse(r, style, b);
        // face toward nearest road
        const rot = Math.round(Math.atan2(c.x - x, c.z - z) / (Math.PI / 2)) * (Math.PI / 2) + r.range(-0.08, 0.08);
        house.group.position.set(x, ground - 0.3, z);
        house.group.rotation.y = rot;
        house.group.traverse((o) => { if (o.isMesh && !o.userData.isOutline) { o.castShadow = true; o.receiveShadow = true; } });
        this.group.add(house.group);
        this.addObstacle({ x, z, hw: house.hw, hd: house.hd, rot, h: house.h, type: 'building', hp: style === 'tower' ? 2200 : 900, mesh: house.group, kind: style });
        placed++;
      }
    }
    // windmill landmark (meadow / autumn)
    if (this.map.biome === 'meadow' || this.map.biome === 'autumn') {
      for (let t = 0; t < 60; t++) {
        const x = r.range(-160, -60), z = r.range(-100, 100);
        if (this.roadDist(x, z) < 12 || P.some((p) => Math.hypot(p.x - x, p.z - z) < 35)) continue;
        if (this.obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + 10)) continue;
        const wm = buildWindmill(this.biome);
        const y = this.heightAt(x, z);
        wm.group.position.set(x, y - 0.3, z);
        wm.group.rotation.y = r() * Math.PI * 2;
        wm.group.traverse((o) => { if (o.isMesh && !o.userData.isOutline) { o.castShadow = true; o.receiveShadow = true; } });
        this.group.add(wm.group);
        this.animated.push({ obj: wm.blades, kind: 'windmill' });
        this.addObstacle({ x, z, hw: 3, hd: 3, rot: 0, h: 12, type: 'building', hp: 99999, mesh: wm.group, kind: 'windmill', indestructible: true });
        break;
      }
    }
  }

  // ------------------------------------------------------------ vegetation
  treeOk(x, z, clear = 6) {
    if (this.roadDist(x, z) < clear + 2) return false;
    if (this.rivers.length && this.riverDist(x, z) < this.rivers[0].w + 2) return false;
    if (this.lake && Math.hypot(x - this.lake.x, z - this.lake.z) < this.lake.r + 3) return false;
    if (this.oasis && Math.hypot(x - this.oasis.x, z - this.oasis.z) < this.oasis.r + 1) return false;
    for (const p of this.points) if (Math.hypot(p.x - x, p.z - z) < p.r + clear) return false;
    if (Math.abs(z) > 195 && Math.abs(z) < 240 && Math.abs(x) < 120) return false;
    for (const o of this.obstacles) if (Math.hypot(o.x - x, o.z - z) < o.r + 2.5) return false;
    return true;
  }

  buildVegetation() {
    const r = this.rng, b = this.biome;
    const styles = b.trees;
    const totalW = styles.reduce((s, t) => s + t.w, 0);
    const counts = { high: 1, medium: 0.75, low: 0.5 }[this.quality] || 1;
    const nTrees = Math.round((this.map.biome === 'desert' ? 260 : 820) * counts);
    const nOuter = Math.round(380 * counts);
    const perStyle = styles.map(() => []);
    const pickStyle = () => { let k = r() * totalW; for (let i = 0; i < styles.length; i++) { k -= styles[i].w; if (k <= 0) return i; } return 0; };
    let made = 0, tries = 0;
    while (made < nTrees && tries++ < nTrees * 12) {
      const x = r.range(-PLAY_HALF + 4, PLAY_HALF - 4), z = r.range(-PLAY_HALF + 4, PLAY_HALF - 4);
      const forest = fbm(this.noise2, x / 70 + 9, z / 70 - 3, 3);
      const oasisBoost = this.oasis ? Math.hypot(x - this.oasis.x, z - this.oasis.z) < this.oasis.r + 22 : false;
      if (forest < 0.08 && r() > 0.06 && !oasisBoost) continue;
      if (!this.treeOk(x, z)) continue;
      let si = pickStyle();
      if (oasisBoost) si = 0;
      perStyle[si].push({ x, z, s: r.range(0.8, 1.35), rot: r() * Math.PI * 2, c: r.int(0, styles[si].colors.length - 1) });
      made++;
    }
    // oasis palms ring
    if (this.oasis) for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2, d = this.oasis.r + r.range(2, 8);
      const x = this.oasis.x + Math.cos(a) * d, z = this.oasis.z + Math.sin(a) * d;
      perStyle[0].push({ x, z, s: r.range(0.9, 1.3), rot: r() * 6.28, c: 0 });
    }
    // outer decorative ring (mountains)
    for (let i = 0; i < nOuter; i++) {
      const x = r.range(-WORLD_HALF + 20, WORLD_HALF - 20), z = r.range(-WORLD_HALF + 20, WORLD_HALF - 20);
      if (Math.max(Math.abs(x), Math.abs(z)) < PLAY_HALF + 8) continue;
      if (this.heightAt(x, z) > 60) continue;
      const si = styles.findIndex((s) => s.style !== 'bush');
      perStyle[si >= 0 ? si : 0].push({ x, z, s: r.range(1.0, 1.6), rot: r() * 6.28, c: r.int(0, 1), outer: true });
    }
    // build instanced meshes (inner trees get ink outlines, far decorative ones don't)
    this.treeMeshes = [];
    styles.forEach((st, si) => {
      const all = perStyle[si];
      if (!all.length) return;
      const geos = treeGeometries(st.style);
      if (st.snowy) addSnowCaps(geos.crown);
      addOutlineNormals(geos.crown);
      const crownMat = toon(0xffffff, { vertexColors: !!st.snowy, flat: true, unique: true });
      const trunkMat = toon(b.trunk);
      for (const outer of [false, true]) {
        const list = all.filter((t) => !!t.outer === outer);
        if (!list.length) continue;
        const crown = new THREE.InstancedMesh(geos.crown, crownMat, list.length);
        crown.castShadow = !outer; crown.receiveShadow = true;
        const crownOut = outer ? null : new THREE.InstancedMesh(geos.crown, outlineInstMat(), list.length);
        const trunk = geos.trunk ? new THREE.InstancedMesh(geos.trunk, trunkMat, list.length) : null;
        if (trunk) trunk.castShadow = !outer;
        const ref = { crown, crownOut, trunk };
        const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color();
        list.forEach((t, i) => {
          const y = this.heightAt(t.x, t.z) - 0.2;
          q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.rot);
          m4.compose(new THREE.Vector3(t.x, y, t.z), q, new THREE.Vector3(t.s, t.s, t.s));
          crown.setMatrixAt(i, m4); if (crownOut) crownOut.setMatrixAt(i, m4);
          if (trunk) trunk.setMatrixAt(i, m4);
          col.set(st.colors[t.c % st.colors.length]).multiplyScalar(0.92 + r() * 0.16);
          crown.setColorAt(i, col);
          if (!outer) this.trees.push({ x: t.x, z: t.z, y, s: t.s, rot: t.rot, idx: i, style: si, ref, alive: true, fall: 0, r: st.style === 'bush' ? 1.0 : 0.7, bush: st.style === 'bush' });
        });
        crown.instanceMatrix.needsUpdate = true;
        if (crown.instanceColor) crown.instanceColor.needsUpdate = true;
        this.group.add(crown); if (crownOut) this.group.add(crownOut);
        if (trunk) this.group.add(trunk);
        this.treeMeshes.push(ref);
      }
    });
    // spatial hash for trees
    this.treeGrid = new Map();
    for (const t of this.trees) {
      const k = this.gkey(t.x, t.z);
      if (!this.treeGrid.has(k)) this.treeGrid.set(k, []);
      this.treeGrid.get(k).push(t);
    }
    // grass tufts
    this.buildGrass();
  }
  gkey(x, z) { return (Math.floor(x / 12) + 100) * 1000 + (Math.floor(z / 12) + 100); }
  treesNear(x, z) {
    const out = [];
    const cx = Math.floor(x / 12), cz = Math.floor(z / 12);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const l = this.treeGrid.get((cx + i + 100) * 1000 + (cz + j + 100));
      if (l) for (const t of l) out.push(t);
    }
    return out;
  }

  knockTree(t, dirX, dirZ) {
    if (!t.alive) return false;
    t.alive = false;
    t.fall = 0.0001;
    t.fallAxis = new THREE.Vector3(dirZ, 0, -dirX).normalize();
    this.fallingTrees = this.fallingTrees || [];
    this.fallingTrees.push(t);
    return true;
  }
  updateTrees(dt) {
    if (!this.fallingTrees || !this.fallingTrees.length) return;
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion();
    for (let i = this.fallingTrees.length - 1; i >= 0; i--) {
      const t = this.fallingTrees[i];
      t.fall = Math.min(1, t.fall + dt * (0.6 + t.fall * 3));
      const ang = (Math.PI / 2 - 0.12) * t.fall * t.fall;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.rot);
      q2.setFromAxisAngle(t.fallAxis, ang);
      q2.multiply(q);
      const sc = t.bush ? t.s * (1 - t.fall * 0.7) : t.s;
      m4.compose(new THREE.Vector3(t.x, t.y - (t.bush ? t.fall * 0.5 : 0), t.z), q2, new THREE.Vector3(sc, sc, sc));
      const tm = t.ref;
      tm.crown.setMatrixAt(t.idx, m4); tm.crown.instanceMatrix.needsUpdate = true;
      if (tm.crownOut) { tm.crownOut.setMatrixAt(t.idx, m4); tm.crownOut.instanceMatrix.needsUpdate = true; }
      if (tm.trunk) { tm.trunk.setMatrixAt(t.idx, m4); tm.trunk.instanceMatrix.needsUpdate = true; }
      if (t.fall >= 1) this.fallingTrees.splice(i, 1);
    }
  }

  buildGrass() {
    const b = this.biome;
    const q = { high: 1, medium: 0.6, low: 0.25 }[this.quality] || 1;
    const n = Math.round(7000 * q * b.grassDensity);
    if (n < 10) return;
    // tuft: 3 thin blades
    const parts = [];
    for (let i = 0; i < 3; i++) {
      const c = new THREE.ConeGeometry(0.16, 0.9 + i * 0.15, 3, 1, true);
      c.translate(0, 0.45, 0); c.rotateZ((i - 1) * 0.35); c.rotateY(i * 2.1);
      parts.push({ geo: c });
    }
    const geo = mergeGeoList(parts);
    const mat = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: GRAD3 });
    this.grassTime = { value: 0 };
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = this.grassTime;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace('#include <begin_vertex>', `vec3 transformed = vec3(position);
          vec4 ip = instanceMatrix * vec4(0.,0.,0.,1.);
          float sway = sin(uTime*1.8 + ip.x*0.15 + ip.z*0.11) * 0.18 * position.y;
          transformed.x += sway; transformed.z += sway*0.5;`);
    };
    mat.customProgramCacheKey = () => 'grass';
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    const m4 = new THREE.Matrix4(), qq = new THREE.Quaternion(), col = new THREE.Color();
    const r = this.rng;
    let k = 0;
    for (let i = 0; i < n * 3 && k < n; i++) {
      const x = r.range(-PLAY_HALF, PLAY_HALF), z = r.range(-PLAY_HALF, PLAY_HALF);
      if (this.roadDist(x, z) < 4) continue;
      const y = this.heightAt(x, z);
      if (y < this.waterLevel + 0.2) continue;
      if (this.noise(x / 25, z / 25) < -0.25) continue;
      const s = r.range(0.7, 1.4);
      qq.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * 6.28);
      m4.compose(new THREE.Vector3(x, y - 0.05, z), qq, new THREE.Vector3(s, s * r.range(0.8, 1.3), s));
      mesh.setMatrixAt(k, m4);
      const flower = b.flowers.length && r() < 0.07;
      col.set(flower ? r.pick(b.flowers) : r.pick(b.grass));
      mesh.setColorAt(k, col);
      k++;
    }
    mesh.count = k;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    this.grass = mesh;
  }

  buildRocks() {
    const r = this.rng; const b = this.biome;
    const geo = new THREE.IcosahedronGeometry(1, 0);
    const mat = toon(b.rock, { flat: true });
    const n = this.map.biome === 'desert' ? 70 : 55;
    const list = [];
    for (let i = 0, tries = 0; i < n && tries < 2000; tries++) {
      const x = r.range(-PLAY_HALF + 10, PLAY_HALF - 10), z = r.range(-PLAY_HALF + 10, PLAY_HALF - 10);
      if (!this.treeOk(x, z, 8)) continue;
      const s = r.range(1.2, 3.8);
      list.push({ x, z, s, rot: r() * 6.28, sy: r.range(0.6, 1.1) });
      i++;
    }
    // outer ring boulders
    for (let i = 0; i < 120; i++) {
      const x = r.range(-WORLD_HALF, WORLD_HALF), z = r.range(-WORLD_HALF, WORLD_HALF);
      if (Math.max(Math.abs(x), Math.abs(z)) < PLAY_HALF + 6) continue;
      list.push({ x, z, s: r.range(3, 8), rot: r() * 6.28, sy: r.range(0.5, 1), outer: true });
    }
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    addOutlineNormals(geo);
    const out = new THREE.InstancedMesh(geo, outlineInstMat(0.06), list.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
    list.forEach((k, i) => {
      const y = this.heightAt(k.x, k.z);
      q.setFromEuler(new THREE.Euler(r() * 0.4, k.rot, r() * 0.4));
      m4.compose(new THREE.Vector3(k.x, y + k.s * 0.2, k.z), q, new THREE.Vector3(k.s, k.s * k.sy, k.s * r.range(0.8, 1.2)));
      mesh.setMatrixAt(i, m4); out.setMatrixAt(i, m4);
      if (!k.outer) this.addObstacle({ x: k.x, z: k.z, hw: k.s * 0.75, hd: k.s * 0.75, rot: 0, h: k.s * k.sy + k.s * 0.2, type: 'rock', round: true, indestructible: true, y0: y - 1 });
    });
    mesh.castShadow = true; mesh.receiveShadow = true;
    this.group.add(mesh); this.group.add(out);
  }

  buildProps() {
    const r = this.rng; const b = this.biome;
    // fences along the E-W road segments near farms, hay bales, crates, tank traps
    const fenceGeo = (() => {
      const parts = [];
      const p1 = box(0.15, 1.2, 0.15); p1.translate(-1.5, 0.6, 0); parts.push({ geo: p1 });
      const p2 = box(0.15, 1.2, 0.15); p2.translate(1.5, 0.6, 0); parts.push({ geo: p2 });
      const r1 = box(3.2, 0.14, 0.08); r1.translate(0, 0.85, 0); parts.push({ geo: r1 });
      const r2 = box(3.2, 0.14, 0.08); r2.translate(0, 0.45, 0); parts.push({ geo: r2 });
      return mergeGeoList(parts);
    })();
    const fenceSpots = [];
    for (const rd of this.roads) for (let i = 0; i < rd.length - 1; i++) {
      const [ax, az] = rd[i], [bx, bz] = rd[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const ang = Math.atan2(bx - ax, bz - az);
      const nx = (bz - az) / len, nz = -(bx - ax) / len;
      for (let d = 6; d < len - 6; d += 3.2) {
        if (this.noise(ax / 20 + d / 40, az / 20) < 0.1) continue;
        for (const side of [-1, 1]) {
          const x = ax + (bx - ax) * (d / len) + nx * 7.5 * side, z = az + (bz - az) * (d / len) + nz * 7.5 * side;
          if (!this.inPlay(x, z, 4) || this.points.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + 4)) continue;
          if (this.rivers.length && this.riverDist(x, z) < 14) continue;
          if (this.obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + 1.5)) continue;
          fenceSpots.push({ x, z, rot: ang + Math.PI / 2 });
        }
      }
    }
    const props = [];
    const kinds = [];
    const fence = { geo: fenceGeo, mat: toon(this.map.biome === 'snow' ? 0x6b4a32 : 0x9a6b3f), list: fenceSpots.slice(0, 500), r: 1.2, kind: 'fence' };
    kinds.push(fence);
    // hay / crates / barrels / hedgehogs
    const hayGeo = cyl(0.9, 0.9, 1.4, 12); hayGeo.rotateZ(Math.PI / 2); hayGeo.translate(0, 0.9, 0);
    const crateGeo = box(1.2, 1.2, 1.2); crateGeo.translate(0, 0.6, 0);
    const barrelGeo = cyl(0.42, 0.42, 1.1, 10); barrelGeo.translate(0, 0.55, 0);
    const hedgeParts = [];
    for (let i = 0; i < 3; i++) { const g = box(0.22, 2.2, 0.22); g.rotateZ(0.95); g.rotateY((i / 3) * Math.PI); g.translate(0, 0.75, 0); hedgeParts.push({ geo: g }); }
    const hedgeGeo = mergeGeoList(hedgeParts);
    const sandGeo = (() => { const parts = []; for (let i = 0; i < 4; i++) { const s = new THREE.SphereGeometry(0.5, 7, 5); s.scale(1.3, 0.55, 0.75); s.translate((i - 1.5) * 1.15, 0.28, 0); parts.push({ geo: s }); const s2 = new THREE.SphereGeometry(0.5, 7, 5); s2.scale(1.3, 0.55, 0.75); s2.translate((i - 1.0) * 1.15, 0.75, 0); if (i < 3) parts.push({ geo: s2 }); } return mergeGeoList(parts); })();
    const scatter = (n, near, filter) => {
      const out = [];
      for (let i = 0, t = 0; i < n && t < n * 30; t++) {
        const c = r.pick(near);
        const x = c.x + r.range(-c.d, c.d), z = c.z + r.range(-c.d, c.d);
        if (!this.inPlay(x, z, 6)) continue;
        if (this.roadDist(x, z) < 6) continue;
        if (this.obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + 2)) continue;
        if (this.waterDepth(x, z) > 0.1) continue;
        if (filter && !filter(x, z)) continue;
        out.push({ x, z, rot: r() * 6.28 });
        i++;
      }
      return out;
    };
    const villages = this.obstacles.filter((o) => o.type === 'building').map((o) => ({ x: o.x, z: o.z, d: 14 }));
    if (!villages.length) villages.push({ x: 0, z: 0, d: 60 });
    const pts = this.points.map((p) => ({ x: p.x, z: p.z, d: 30 }));
    if (this.map.biome !== 'snow') kinds.push({ geo: hayGeo, mat: toon(this.map.biome === 'desert' ? 0xd9b56a : 0xe8c55a), list: scatter(this.map.biome === 'desert' ? 10 : 30, [{ x: 0, z: 0, d: 200 }], (x, z) => this.noise(x / 50, z / 50) > 0.2 && !this.points.some((p) => Math.hypot(p.x - x, p.z - z) < 25)), r: 1.0, kind: 'hay' });
    kinds.push({ geo: crateGeo, mat: toon(0xa8743f), list: scatter(40, villages.concat(pts)), r: 0.8, kind: 'crate' });
    kinds.push({ geo: barrelGeo, mat: toon(0xb5483a), list: scatter(30, villages.concat(pts)), r: 0.5, kind: 'barrel' });
    kinds.push({ geo: hedgeGeo, mat: toon(0x5a5650), list: scatter(26, pts, (x, z) => this.points.every((p) => Math.hypot(p.x - x, p.z - z) > p.r + 3)), r: 1.0, kind: 'hedgehog', solid: true });
    kinds.push({ geo: sandGeo, mat: toon(this.map.biome === 'snow' ? 0xc9c3b0 : 0xc8b07a), list: scatter(30, pts, (x, z) => this.points.every((p) => Math.hypot(p.x - x, p.z - z) > p.r + 2)), r: 2.2, kind: 'sandbag', solid: true });
    this.propMeshes = [];
    for (const k of kinds) {
      if (!k.list.length) continue;
      addOutlineNormals(k.geo);
      const mesh = new THREE.InstancedMesh(k.geo, k.mat, k.list.length);
      const out = new THREE.InstancedMesh(k.geo, outlineInstMat(0.035), k.list.length);
      mesh.castShadow = true; mesh.receiveShadow = true;
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
      const idx = this.propMeshes.length;
      k.list.forEach((p, i) => {
        const y = this.heightAt(p.x, p.z);
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.rot);
        m4.compose(new THREE.Vector3(p.x, y - 0.05, p.z), q, new THREE.Vector3(1, 1, 1));
        mesh.setMatrixAt(i, m4); out.setMatrixAt(i, m4);
        const rec = { x: p.x, z: p.z, y, rot: p.rot, r: k.r, kind: k.kind, alive: true, mesh: idx, idx: i, solid: !!k.solid };
        this.props.push(rec);
        if (k.solid) this.addObstacle({ x: p.x, z: p.z, hw: k.kind === 'sandbag' ? 2.4 : 0.9, hd: k.kind === 'sandbag' ? 0.6 : 0.9, rot: p.rot, h: k.kind === 'sandbag' ? 1.1 : 1.4, type: 'small', hp: 300, prop: rec, y0: y - 0.2 });
      });
      this.group.add(mesh); this.group.add(out);
      this.propMeshes.push({ mesh, out });
    }
    this.propGrid = new Map();
    for (const p of this.props) {
      const k = this.gkey(p.x, p.z);
      if (!this.propGrid.has(k)) this.propGrid.set(k, []);
      this.propGrid.get(k).push(p);
    }
  }
  propsNear(x, z) {
    const out = [];
    const cx = Math.floor(x / 12), cz = Math.floor(z / 12);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const l = this.propGrid.get((cx + i + 100) * 1000 + (cz + j + 100));
      if (l) for (const t of l) out.push(t);
    }
    return out;
  }
  breakProp(p) {
    if (!p.alive) return false;
    p.alive = false;
    const m = this.propMeshes[p.mesh];
    const m4 = new THREE.Matrix4().makeScale(0, 0, 0);
    m.mesh.setMatrixAt(p.idx, m4); m.out.setMatrixAt(p.idx, m4);
    m.mesh.instanceMatrix.needsUpdate = true; m.out.instanceMatrix.needsUpdate = true;
    const o = this.obstacles.find((ob) => ob.prop === p);
    if (o) o.alive = false;
    return true;
  }

  buildClouds() {
    const r = this.rng;
    const mat = toon(0xffffff, { flat: true });
    const geo = new THREE.IcosahedronGeometry(1, 1);
    this.clouds = new THREE.Group();
    for (let i = 0; i < 22; i++) {
      const c = new THREE.Group();
      const n = r.int(4, 7);
      for (let k = 0; k < n; k++) {
        const s = r.range(8, 16);
        const m = new THREE.Mesh(geo, mat);
        m.scale.set(s * 1.3, s * 0.75, s);
        m.position.set((k - n / 2) * 9 + r.range(-3, 3), r.range(-2, 4), r.range(-6, 6));
        c.add(m);
      }
      c.position.set(r.range(-900, 900), r.range(150, 230), r.range(-900, 900));
      this.clouds.add(c);
    }
    this.scene.add(this.clouds);
  }

  buildPoints() {
    this.pointVis = [];
    const ringTex = decalTexture('ring');
    for (const p of this.points) {
      const y = this.heightAt(p.x, p.z);
      const ringMat = new THREE.MeshBasicMaterial({ map: ringTex, color: 0xffffff, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, fog: true });
      const ring = new THREE.Mesh(new THREE.PlaneGeometry(p.r * 2.2, p.r * 2.2), ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(p.x, y + 0.25, p.z);
      ring.renderOrder = 2;
      this.group.add(ring);
      const flag = buildCapFlag(p.id, letterTexture(p.id));
      flag.group.position.set(p.x, y, p.z);
      this.group.add(flag.group);
      this.pointVis.push({ ring, ringMat, ...flag });
    }
  }
  setPointColor(i, color, progress = 1) {
    const v = this.pointVis[i]; if (!v) return;
    v.ringMat.color.set(color);
    v.flagMat.color.set(color);
    v.flag.position.y = 2 + 5.1 * progress;
  }

  buildWeather() {
    const kind = this.map.biome === 'snow' ? 'snow' : this.map.biome === 'autumn' ? 'leaves' : this.map.biome === 'desert' ? 'dust' : 'pollen';
    const n = kind === 'snow' ? 1500 : 300;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { pos[i * 3] = (Math.random() - 0.5) * 120; pos[i * 3 + 1] = Math.random() * 50; pos[i * 3 + 2] = (Math.random() - 0.5) * 120; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const color = { snow: 0xffffff, leaves: 0xe8862e, dust: 0xf0d8a8, pollen: 0xfffbe0 }[kind];
    const dot = document.createElement('canvas'); dot.width = dot.height = 32;
    const dg = dot.getContext('2d');
    if (kind === 'leaves') { dg.fillStyle = '#fff'; dg.beginPath(); dg.ellipse(16, 16, 14, 7, 0.6, 0, Math.PI * 2); dg.fill(); }
    else { const gr = dg.createRadialGradient(16, 16, 0, 16, 16, 15); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); dg.fillStyle = gr; dg.fillRect(0, 0, 32, 32); }
    const dotTex = new THREE.CanvasTexture(dot);
    const mat = new THREE.PointsMaterial({ color, map: dotTex, size: kind === 'snow' ? 0.45 : kind === 'leaves' ? 0.55 : 0.22, transparent: true, opacity: kind === 'dust' ? 0.5 : 0.95, depthWrite: false, alphaTest: 0.05 });
    this.weather = new THREE.Points(geo, mat);
    this.weather.frustumCulled = false;
    this.weatherKind = kind;
    this.scene.add(this.weather);
  }

  // ------------------------------------------------------------ per frame
  update(dt, cam) {
    this.time += dt;
    if (this.grassTime) this.grassTime.value = this.time;
    if (this.waterMat) this.waterMat.uniforms.t.value = this.time;
    for (const a of this.animated) if (a.kind === 'windmill') a.obj.rotation.z += dt * 0.6;
    if (this.clouds) for (const c of this.clouds.children) { c.position.x += dt * 4; if (c.position.x > 1000) c.position.x = -1000; }
    for (const v of this.pointVis) {
      const t = this.time * 3 + v.group.position.x;
      const p = v.flag.geometry.attributes.position;
      if (!v.flag.userData.base) v.flag.userData.base = Float32Array.from(p.array);
      const base = v.flag.userData.base;
      for (let i = 0; i < p.count; i++) {
        const x = base[i * 3];
        p.setZ(i, Math.sin(t + x * 1.6) * 0.18 * x);
      }
      p.needsUpdate = true;
      v.ring.rotation.z += dt * 0.15;
    }
    this.updateTrees(dt);
    this.updateCollapses(dt);
    if (this.weather && cam) {
      const p = this.weather.geometry.attributes.position;
      const fall = this.weatherKind === 'snow' ? 3.2 : this.weatherKind === 'leaves' ? 1.6 : 0.4;
      for (let i = 0; i < p.count; i++) {
        let y = p.getY(i) - fall * dt;
        let x = p.getX(i) + Math.sin(this.time + i) * dt * (this.weatherKind === 'leaves' ? 1.5 : 0.5) + dt * 1.2;
        let z = p.getZ(i);
        if (y < cam.y - 20) y += 50;
        if (y > cam.y + 30) y -= 50;
        if (x - cam.x > 60) x -= 120; if (x - cam.x < -60) x += 120;
        if (z - cam.z > 60) z -= 120; if (z - cam.z < -60) z += 120;
        p.setXYZ(i, x, y, z);
      }
      p.needsUpdate = true;
    }
  }

  // ------------------------------------------------------------ destruction
  damageObstacle(o, dmg) {
    if (!o.alive || o.indestructible || o.type === 'rock') return false;
    o.hp -= dmg;
    if (o.hp <= 0) {
      o.alive = false;
      if (o.prop) { this.breakProp(o.prop); return true; }
      if (o.mesh) { o.collapse = 0.0001; this.collapsing = this.collapsing || []; this.collapsing.push(o); }
      return true;
    }
    return false;
  }
  updateCollapses(dt) {
    if (!this.collapsing) return;
    for (let i = this.collapsing.length - 1; i >= 0; i--) {
      const o = this.collapsing[i];
      o.collapse = Math.min(1, o.collapse + dt * 0.7);
      const t = o.collapse;
      o.mesh.position.y = o.y0 + 0.2 - t * t * o.h * 0.75;
      o.mesh.rotation.z = t * 0.12; o.mesh.rotation.x = t * 0.08;
      o.mesh.scale.y = 1 - t * 0.5;
      if (t >= 1) { this.collapsing.splice(i, 1); o.h = 1.2; o.rubble = true; }
    }
  }

  // ------------------------------------------------------------ physics queries
  // push circle (x,z,r) out of static obstacles; returns {x,z,hit}
  resolveCircle(x, z, r, out = { x: 0, z: 0, hit: null }) {
    out.x = x; out.z = z; out.hit = null;
    for (const o of this.obstacles) {
      if (!o.alive && !o.rubble) continue;
      if (o.rubble) continue;
      const dx = out.x - o.x, dz = out.z - o.z;
      if (dx * dx + dz * dz > (o.r + r) * (o.r + r)) continue;
      if (o.round) {
        const d = Math.hypot(dx, dz), min = o.hw + r;
        if (d < min && d > 0.001) { out.x = o.x + (dx / d) * min; out.z = o.z + (dz / d) * min; out.hit = o; }
        continue;
      }
      // local space
      const lx = dx * o.cos - dz * o.sin, lz = dx * o.sin + dz * o.cos;
      const cx = clamp(lx, -o.hw, o.hw), cz = clamp(lz, -o.hd, o.hd);
      let px = lx - cx, pz = lz - cz;
      let d = Math.hypot(px, pz);
      if (d < r) {
        let nx, nz, push;
        if (d < 0.0001) {
          // inside box: push along smallest penetration axis
          const ox = o.hw - Math.abs(lx), oz = o.hd - Math.abs(lz);
          if (ox < oz) { nx = Math.sign(lx) || 1; nz = 0; push = ox + r; } else { nx = 0; nz = Math.sign(lz) || 1; push = oz + r; }
        } else { nx = px / d; nz = pz / d; push = r - d; }
        const wx = nx * o.cos + nz * o.sin, wz = -nx * o.sin + nz * o.cos;
        out.x += wx * push; out.z += wz * push; out.hit = o;
      }
    }
    // bounds
    const lim = PLAY_HALF + 25;
    out.x = clamp(out.x, -lim, lim); out.z = clamp(out.z, -lim, lim);
    return out;
  }

  // segment vs static world. returns {t, point, normal, type, obstacle} or null
  segmentHit(ax, ay, az, bx, by, bz, { terrain = true, obstacles = true, step = 2 } = {}) {
    let best = null;
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-6) return null;
    if (obstacles) {
      for (const o of this.obstacles) {
        if (!o.alive && !o.rubble) continue;
        // quick reject
        const d = distToSegment2D(o.x, o.z, ax, az, bx, bz);
        if (d > o.r + 0.5) continue;
        const top = o.y0 + 0.5 + o.h;
        if (Math.min(ay, by) > top) continue;
        let t;
        if (o.round) t = raySphere(ax, ay, az, dx, dy, dz, o.x, this.heightAt(o.x, o.z) + o.hw * 0.4, o.z, o.hw);
        else t = rayOBB(ax, ay, az, dx, dy, dz, o, o.y0, top);
        if (t !== null && t >= 0 && t <= 1 && (!best || t < best.t)) best = { t, type: o.type, obstacle: o };
      }
    }
    if (terrain) {
      const n = Math.max(1, Math.ceil(len / step));
      let prevT = 0, prevAbove = ay - this.groundAt(ax, az);
      const maxT = best ? best.t : 1;
      for (let i = 1; i <= n; i++) {
        const t = i / n;
        if (t > maxT + 1 / n) break;
        const x = ax + dx * t, y = ay + dy * t, z = az + dz * t;
        const above = y - this.groundAt(x, z);
        if (above < 0) {
          // refine
          let lo = prevT, hi = t;
          for (let k = 0; k < 6; k++) {
            const mid = (lo + hi) / 2;
            const mx = ax + dx * mid, my = ay + dy * mid, mz = az + dz * mid;
            if (my - this.groundAt(mx, mz) < 0) hi = mid; else lo = mid;
          }
          if (!best || hi < best.t) best = { t: hi, type: 'terrain' };
          break;
        }
        prevT = t; prevAbove = above;
      }
    }
    if (best) {
      best.point = new THREE.Vector3(ax + dx * best.t, ay + dy * best.t, az + dz * best.t);
      if (best.type === 'terrain') best.normal = this.normalAt(best.point.x, best.point.z);
      best.dist = best.t * len;
    }
    return best;
  }

  lineOfSight(a, b) {
    const h = this.segmentHit(a.x, a.y, a.z, b.x, b.y, b.z, { step: 4 });
    return !h;
  }

  // dense foliage between two points? (for spotting concealment)
  foliageBetween(a, b) {
    let n = 0;
    const steps = 6;
    for (let i = 1; i < steps; i++) {
      const x = a.x + (b.x - a.x) * (i / steps), z = a.z + (b.z - a.z) * (i / steps);
      for (const t of this.treesNear(x, z)) {
        if (!t.alive) continue;
        if ((t.x - x) ** 2 + (t.z - z) ** 2 < 9) { n++; if (n >= 2) return true; }
      }
    }
    return false;
  }
}

// ---------------------------------------------------------------- helpers
function raySphere(ax, ay, az, dx, dy, dz, cx, cy, cz, r) {
  const ox = ax - cx, oy = ay - cy, oz = az - cz;
  const a = dx * dx + dy * dy + dz * dz;
  const b = 2 * (ox * dx + oy * dy + oz * dz);
  const c = ox * ox + oy * oy + oz * oz - r * r;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  const t = (-b - Math.sqrt(disc)) / (2 * a);
  return t;
}
function rayOBB(ax, ay, az, dx, dy, dz, o, yMin, yMax) {
  // transform into box local (yaw only)
  const rx = ax - o.x, rz = az - o.z;
  const lx = rx * o.cos - rz * o.sin, lz = rx * o.sin + rz * o.cos;
  const ldx = dx * o.cos - dz * o.sin, ldz = dx * o.sin + dz * o.cos;
  let tmin = -Infinity, tmax = Infinity;
  const slab = (p, d, mn, mx) => {
    if (Math.abs(d) < 1e-9) { if (p < mn || p > mx) { tmin = Infinity; } return; }
    let t1 = (mn - p) / d, t2 = (mx - p) / d;
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
    if (t1 > tmin) tmin = t1; if (t2 < tmax) tmax = t2;
  };
  slab(lx, ldx, -o.hw, o.hw);
  slab(ay, dy, yMin, yMax);
  slab(lz, ldz, -o.hd, o.hd);
  if (tmin > tmax || tmax < 0) return null;
  return tmin >= 0 ? tmin : 0;
}

function addSnowCaps(geo) {
  const n = geo.attributes.normal, p = geo.attributes.position;
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i += 3) {
    const ny = (n.getY(i) + n.getY(i + 1) + n.getY(i + 2)) / 3;
    const c = ny > 0.45 ? [1.6, 1.6, 1.6] : [1, 1, 1];
    for (let k = 0; k < 3; k++) col.set(c, (i + k) * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
}

let _outInst = new Map();
function outlineInstMat(th = 0.05) {
  if (_outInst.has(th)) return _outInst.get(th);
  const m = new THREE.MeshBasicMaterial({ color: 0x1b1820, side: THREE.BackSide });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 oNormal;')
      .replace('#include <begin_vertex>', `vec3 transformed = vec3(position) + oNormal * ${th.toFixed(3)};`);
  };
  m.customProgramCacheKey = () => 'outinst' + th;
  _outInst.set(th, m);
  return m;
}

// =========================================================== NAV GRID (A*)
export class NavGrid {
  constructor(world) {
    this.world = world;
    this.cell = 5;
    this.n = Math.ceil((PLAY_HALF * 2) / this.cell);
    this.cost = new Float32Array(this.n * this.n);
    for (let j = 0; j < this.n; j++) for (let i = 0; i < this.n; i++) {
      const x = -PLAY_HALF + (i + 0.5) * this.cell, z = -PLAY_HALF + (j + 0.5) * this.cell;
      let c = 1;
      const nrm = world.normalAt(x, z);
      if (nrm.y < 0.82) c = 999;
      else if (nrm.y < 0.92) c = 3;
      const wd = world.waterDepth(x, z);
      if (wd > 0.1 && world.bridgeHeight(x, z) === null) c = Math.max(c, 6);
      if (Math.abs(x) > PLAY_HALF - 6 || Math.abs(z) > PLAY_HALF - 6) c = 999;
      this.cost[j * this.n + i] = c;
    }
    for (const o of world.obstacles) {
      if (!o.alive) continue;
      const r = o.r + 2.5;
      const i0 = this.toI(o.x - r), i1 = this.toI(o.x + r), j0 = this.toI(o.z - r), j1 = this.toI(o.z + r);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        if (i < 0 || j < 0 || i >= this.n || j >= this.n) continue;
        const x = -PLAY_HALF + (i + 0.5) * this.cell, z = -PLAY_HALF + (j + 0.5) * this.cell;
        const res = world.resolveCircle(x, z, 2.4);
        if (res.hit) this.cost[j * this.n + i] = 999;
      }
    }
  }
  toI(v) { return Math.floor((v + PLAY_HALF) / this.cell); }
  center(i) { return -PLAY_HALF + (i + 0.5) * this.cell; }
  blocked(i, j) { return i < 0 || j < 0 || i >= this.n || j >= this.n || this.cost[j * this.n + i] >= 999; }

  nearestFree(i, j) {
    if (!this.blocked(i, j)) return [i, j];
    for (let r = 1; r < 8; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
      if (!this.blocked(i + di, j + dj)) return [i + di, j + dj];
    }
    return [i, j];
  }

  findPath(sx, sz, tx, tz, maxIter = 6000) {
    const n = this.n;
    let [si, sj] = this.nearestFree(this.toI(sx), this.toI(sz));
    let [ti, tj] = this.nearestFree(this.toI(tx), this.toI(tz));
    const start = sj * n + si, goal = tj * n + ti;
    if (start === goal) return [{ x: tx, z: tz }];
    const g = new Float32Array(n * n).fill(Infinity);
    const came = new Int32Array(n * n).fill(-1);
    const closed = new Uint8Array(n * n);
    const heap = new MinHeap();
    g[start] = 0;
    heap.push(start, 0);
    const h = (k) => { const i = k % n, j = (k / n) | 0; return Math.hypot(i - ti, j - tj); };
    let it = 0, found = false;
    while (heap.size && it++ < maxIter) {
      const cur = heap.pop();
      if (cur === goal) { found = true; break; }
      if (closed[cur]) continue;
      closed[cur] = 1;
      const ci = cur % n, cj = (cur / n) | 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ni = ci + di, nj = cj + dj;
        if (this.blocked(ni, nj)) continue;
        if (di && dj && (this.blocked(ci + di, cj) || this.blocked(ci, cj + dj))) continue;
        const k = nj * n + ni;
        const step = (di && dj ? 1.414 : 1) * this.cost[k];
        const ng = g[cur] + step;
        if (ng < g[k]) { g[k] = ng; came[k] = cur; heap.push(k, ng + h(k) * 1.1); }
      }
    }
    if (!found) return [{ x: tx, z: tz }];
    const cells = [];
    for (let k = goal; k !== -1 && k !== start; k = came[k]) cells.push(k);
    cells.reverse();
    // simplify: keep every few cells, smooth with line-of-walk checks
    const pts = cells.map((k) => ({ x: this.center(k % n), z: this.center((k / n) | 0) }));
    const out = [];
    let anchor = { x: sx, z: sz };
    let i = 0;
    while (i < pts.length) {
      let j = Math.min(pts.length - 1, i + 8);
      while (j > i && !this.walkable(anchor, pts[j])) j--;
      out.push(pts[j]);
      anchor = pts[j];
      i = j + 1;
    }
    out.push({ x: tx, z: tz });
    return out;
  }
  walkable(a, b) {
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    const steps = Math.ceil(d / (this.cell * 0.5));
    for (let s = 1; s <= steps; s++) {
      const x = a.x + (b.x - a.x) * (s / steps), z = a.z + (b.z - a.z) * (s / steps);
      const i = this.toI(x), j = this.toI(z);
      if (this.blocked(i, j) || this.cost[j * this.n + i] > 4) return false;
    }
    return true;
  }
}

class MinHeap {
  constructor() { this.k = []; this.p = []; }
  get size() { return this.k.length; }
  push(key, pri) {
    const k = this.k, p = this.p;
    k.push(key); p.push(pri);
    let i = k.length - 1;
    while (i > 0) {
      const par = (i - 1) >> 1;
      if (p[par] <= p[i]) break;
      [k[par], k[i]] = [k[i], k[par]]; [p[par], p[i]] = [p[i], p[par]];
      i = par;
    }
  }
  pop() {
    const k = this.k, p = this.p;
    const top = k[0];
    const lk = k.pop(), lp = p.pop();
    if (k.length) {
      k[0] = lk; p[0] = lp;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < k.length && p[l] < p[m]) m = l;
        if (r < k.length && p[r] < p[m]) m = r;
        if (m === i) break;
        [k[m], k[i]] = [k[i], k[m]]; [p[m], p[i]] = [p[i], p[m]];
        i = m;
      }
    }
    return top;
  }
}
