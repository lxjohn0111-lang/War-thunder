// ---------------------------------------------------------------------------
// Hangar: 3D garage scene + all the menus (lineup, research, mods, camo,
// operations, profile). Only shown after the player leaves a battle.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { $, $$, el, fmtNum, clamp, makeRng } from './utils.js';
import { VEHICLES, PLANES, NATIONS, NATION_ORDER, TYPE_INFO, SHELLS, MODS, MOD_ORDER, CAMOS, CAMO_ORDER, OPERATIONS, MEDALS, RANK_ROMAN, MAPS, MAP_ORDER, XP_FOR_LEVEL, vehicleList, planeList } from './data.js';
import { profile } from './save.js';
import { audio } from './audio.js';
import { SDK } from './sdk.js';
import { ads } from './ads.js';
import { buildTank, buildPlane, treeGeometries } from './models.js';
import { toon, camoTexture, GRAD3, withOutline } from './toon.js';

export class Hangar {
  constructor(app) {
    this.app = app;
    this.root = $('#menu');
    this.scene = new THREE.Scene();
    this.view = 'hangar';
    this.sel = null;
    this.mode = profile.d.lastMode || 'random';
    this.mapPick = 'random';
    this.rot = 0.6; this.rotVel = 0; this.drag = false;
    this.buildScene();
    this.bindDrag();
  }

  // ===================================================================== 3D
  buildScene() {
    const s = this.scene;
    const bg = document.createElement('canvas'); bg.width = 2; bg.height = 256;
    const g = bg.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, '#5aa6f0'); gr.addColorStop(0.55, '#cfe8ff'); gr.addColorStop(1, '#f6e7c8');
    g.fillStyle = gr; g.fillRect(0, 0, 2, 256);
    const tex = new THREE.CanvasTexture(bg); tex.colorSpace = THREE.SRGBColorSpace;
    s.background = tex;
    s.fog = new THREE.Fog(0xe2eef7, 40, 120);
    s.add(new THREE.HemisphereLight(0xdff0ff, 0x7a8a5a, 1.4));
    s.add(new THREE.AmbientLight(0xffffff, 0.25));
    const sun = new THREE.DirectionalLight(0xfff1d8, 2.4);
    sun.position.set(8, 14, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 50 });
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.035; // no self-shadow acne crawling over the turning tank
    s.add(sun);
    // ground
    const ground = new THREE.Mesh(new THREE.CircleGeometry(80, 48), toon(0x86c552));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
    s.add(ground);
    // concrete pad + turntable
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(7.5, 7.8, 0.3, 40), toon(0xb8b2a6));
    pad.position.y = 0.15; pad.receiveShadow = true; s.add(pad);
    withOutline(pad, 0.05);
    this.turntable = new THREE.Group();
    const tt = new THREE.Mesh(new THREE.CylinderGeometry(5.4, 5.4, 0.18, 96), toon(0x55606e));
    tt.position.y = 0.39; tt.receiveShadow = true; this.turntable.add(tt);
    const stripes = new THREE.Mesh(new THREE.RingGeometry(5.0, 5.35, 128, 1), new THREE.MeshBasicMaterial({ color: 0xffd34d }));
    stripes.rotation.x = -Math.PI / 2; stripes.position.y = 0.495; // smooth ring: no shimmering edge while it turns this.turntable.add(stripes);
    s.add(this.turntable);
    // props
    const rng = makeRng(42);
    const crate = new THREE.BoxGeometry(1.2, 1.2, 1.2);
    const crateM = toon(0xa8743f);
    [[-9, 0.6, -4], [-10.4, 0.6, -3.2], [-9.6, 1.8, -3.6], [9, 0.6, -6], [10.2, 0.6, -5]].forEach(([x, y, z]) => { const m = new THREE.Mesh(crate, crateM); m.position.set(x, y, z); m.rotation.y = rng() * 0.6; m.castShadow = true; s.add(m); withOutline(m, 0.04); });
    const barrel = new THREE.CylinderGeometry(0.45, 0.45, 1.1, 12);
    [[8.6, 0.55, -3.6], [9.3, 0.55, -2.8], [-8.5, 0.55, -6.5]].forEach(([x, y, z]) => { const m = new THREE.Mesh(barrel, toon(0xb5483a)); m.position.set(x, y, z); m.castShadow = true; s.add(m); withOutline(m, 0.04); });
    // tent
    const tent = new THREE.Mesh(new THREE.ConeGeometry(4, 4, 4), toon(0x6b6a3e));
    tent.position.set(-14, 2, -12); tent.rotation.y = 0.4; tent.castShadow = true; s.add(tent); withOutline(tent, 0.06);
    // sandbags
    for (let i = 0; i < 9; i++) {
      const a = -0.9 + i * 0.22;
      const sb = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 6), toon(0xc8b07a));
      sb.scale.set(1.4, 0.6, 0.8); sb.position.set(Math.sin(a) * 12, 0.3, -Math.cos(a) * 12); sb.rotation.y = -a; sb.castShadow = true; s.add(sb);
    }
    // trees
    const tg = treeGeometries('round');
    const tm = toon(0x5aa83f, { flat: true }); const trm = toon(0x6b4a2e);
    for (let i = 0; i < 26; i++) {
      const a = rng() * Math.PI * 2, d = 22 + rng() * 30;
      if (Math.sin(a) > 0.2 && d < 35) continue;
      const grp = new THREE.Group();
      const c = new THREE.Mesh(tg.crown, tm); c.castShadow = true; grp.add(c); withOutline(c, 0.05);
      const t = new THREE.Mesh(tg.trunk, trm); grp.add(t);
      grp.position.set(Math.cos(a) * d, 0, Math.sin(a) * d - 8);
      grp.scale.setScalar(1 + rng() * 0.6);
      s.add(grp);
    }
    // mountains backdrop
    for (let i = 0; i < 9; i++) {
      const m = new THREE.Mesh(new THREE.ConeGeometry(18 + rng() * 10, 22 + rng() * 14, 6), toon(0x7d9a6a, { flat: true }));
      m.position.set(-70 + i * 18, 8, -70 - rng() * 10); s.add(m);
    }
    this.camera = this.app.camera;
  }

  setVehicle(id) {
    this.sel = id;
    if (this.model) { this.turntable.remove(this.model.root); }
    const def = VEHICLES[id] || PLANES[id];
    if (!def) return;
    const owned = profile.d.owned[id];
    if (PLANES[id]) {
      this.model = buildPlane(def);
      this.model.root.position.y = 3.2;
      this.model.root.rotation.x = -0.1;
    } else {
      this.model = buildTank(def, { camo: owned ? owned.camo : 'factory', number: 7 });
      this.model.root.position.y = 0.48;
    }
    this.turntable.add(this.model.root);
    this.model.root.traverse((o) => { if (o.isMesh && !o.userData.isOutline) o.castShadow = true; });
    this.size = Math.max(def.m.L || def.m.len || 6, def.m.wing || 0);
  }

  bindDrag() {
    const c = this.app.canvas;
    let lx = 0;
    c.addEventListener('pointerdown', (e) => { if (!this.active) return; this.drag = true; lx = e.clientX; });
    window.addEventListener('pointermove', (e) => { if (!this.drag) return; this.rotVel = (e.clientX - lx) * 0.01; this.rot += this.rotVel; lx = e.clientX; });
    window.addEventListener('pointerup', () => { this.drag = false; });
  }

  update(dt) {
    if (!this.drag) { this.rotVel *= 0.95; this.rot += this.rotVel + dt * 0.12; }
    this.turntable.rotation.y = this.rot;
    if (this.model && this.model.props) for (const p of this.model.props) p.rotation.z += dt * 12;
    const cam = this.camera;
    const sz = this.size || 6;
    const portrait = this.app.height > this.app.width * 1.1;
    const dist = (7 + sz * 1.05) * (portrait ? 1.7 : 1);
    const xOff = this.app.width > 900 ? -sz * 0.08 : 0;
    cam.position.set(xOff + dist * 0.62, 2.2 + sz * 0.35, dist * 0.82);
    cam.lookAt(xOff, 1.2 + sz * 0.05, 0);
    if (cam.fov !== 40) { cam.fov = 40; cam.updateProjectionMatrix(); }
    if (Math.random() < dt * 0.15) audio.chirp();
  }

  // ===================================================================== UI
  show() {
    this.active = true;
    this.root.classList.add('on');
    const d = profile.d;
    const lu = profile.lineup();
    if (!this.sel || !profile.isOwned(this.sel) || (VEHICLES[this.sel] && VEHICLES[this.sel].nation !== d.nation)) this.sel = lu[0] || vehicleList(d.nation)[0].id;
    this.setVehicle(this.sel);
    this.render();
    audio.setMusic('hangar');
    audio.setAmbience(0.08);
    // first-time hints & daily rewards
    const intro = () => { if (!d.seen.hangarIntro) setTimeout(() => this.hangarIntro(), 300); };
    if (d.login.pending) setTimeout(() => this.app.screens.loginReward(() => { this.render(); intro(); }), 500);
    else intro();
  }
  hangarIntro() {
    const d = profile.d;
    d.seen.hangarIntro = true; profile.save();
    const next = profile.nextResearch(d.nation);
    const can = next && d.rp >= next.cost.rp;
    const m = this.app.screens.modal(`<h2>WELCOME TO THE HANGAR</h2>
      <div style="text-align:left;max-width:440px;margin:0 auto;line-height:1.6">
        <div>🔬 <b>Research</b> new tanks with <b style="color:#6fc8ff">RP</b>, then 🪙 <b>buy</b> them with <b style="color:var(--gold)">credits</b>.</div>
        <div>⚙️ <b>Upgrade</b> engines, turret drives and ammo, and paint wild <b>camos</b>.</div>
        <div>🎖️ Clear <b>Operations</b> for big rewards. One of them unlocks a <b>super-heavy tank</b>!</div>
        <div>📅 Finish <b>daily tasks</b> and open <b>supply crates</b> for bonus loot.</div>
      </div>
      ${next ? `<div class="lvlup" style="font-size:20px;color:${can ? '#9be36b' : 'var(--gold)'}">${can ? `You can research the ${next.name} right now!` : `Next up: ${next.name} (${next.cost.rp.toLocaleString()} RP)`}</div>` : ''}
      <div class="row" style="margin-top:10px">${next ? '<button class="btn gold" id="hiGo">SHOW ME ▶</button>' : ''}<button class="btn" id="hiOk">LET\'S ROLL</button></div>`);
    const go = $('#hiGo', m);
    if (go) go.addEventListener('click', () => { m.remove(); this.view = 'research'; this.treeSel = next.id; this.render(); });
    $('#hiOk', m).addEventListener('click', () => m.remove());
  }
  hide() { ads.hideBanner('top'); this.active = false; this.root.classList.remove('on'); this.root.innerHTML = ''; SDK.clearBanners(); }

  render() {
    const d = profile.d;
    const lvlNeed = XP_FOR_LEVEL(d.level);
    const dailyDot = profile.dailyClaimable() > 0;
    const researchDot = vehicleList(d.nation).some((v) => !profile.isResearched(v.id) && profile.prereqMet(v) && d.rp >= v.cost.rp) || vehicleList(d.nation).some((v) => profile.isResearched(v.id) && !profile.isOwned(v.id) && d.credits >= v.cost.cr);
    this.root.innerHTML = `
      <div class="m-top">
        <div class="m-logo">IRON<span>RUMBLE</span></div>
        <div class="m-tabs">
          ${[['hangar', 'HANGAR', '🏠'], ['research', 'RESEARCH', '🔬'], ['mods', 'UPGRADES', '⚙️'], ['camo', 'CAMO', '🎨'], ['missions', 'MISSIONS', '🎖️'], ['profile', 'PROFILE', '👤']].map(([k, n, ic]) => `<button class="m-tab ${this.view === k ? 'on' : ''}" data-v="${k}" title="${n}"><i>${ic}</i><span>${n}</span>${(k === 'missions' && dailyDot) || (k === 'research' && researchDot) ? '<span class="dot"></span>' : ''}</button>`).join('')}
        </div>
        <div class="m-ad" id="mAdSlot"></div>
        <div class="m-lvl" title="Commander level ${d.level} · ${fmtNum(d.xp)} / ${fmtNum(lvlNeed)} XP"><div class="badge" style="--xp:${clamp(d.xp / lvlNeed * 100, 0, 100).toFixed(1)}%"><b>${d.level}</b></div><small>${Math.floor(clamp(d.xp / lvlNeed * 100, 0, 100))}%</small></div>
        <div class="m-cur cr">🪙 ${fmtNum(d.credits)}</div>
        <div class="m-cur rp">🔬 ${fmtNum(d.rp)}</div>
        <button class="m-icon gift" id="mDepot" title="Free rewards">🎁${ads.anyDepotReady() ? '<span class="cnt">FREE</span>' : ''}</button>
        <button class="m-icon" id="mCrate" title="Supply crates">📦${d.crates ? `<span class="cnt">${d.crates}</span>` : ''}</button>
        <button class="m-icon" id="mSettings" title="Settings">⚙️</button>
      </div>
      <div class="m-view view-${this.view}" id="mView"></div>`;
    $$('.m-tab', this.root).forEach((b) => b.addEventListener('click', () => { audio.click(); this.view = b.dataset.v; this.render(); }));
    $('#mCrate', this.root).addEventListener('click', () => this.crateMenu());
    $('#mDepot', this.root).addEventListener('click', () => { audio.click(); this.app.screens.supplyDepot(() => this.render()); });
    $('#mSettings', this.root).addEventListener('click', () => { audio.click(); this.app.screens.showSettings(); });
    const v = $('#mView', this.root);
    if (this.view === 'hangar') this.renderHangar(v);
    else if (this.view === 'research') this.renderResearch(v);
    else if (this.view === 'mods') this.renderMods(v);
    else if (this.view === 'camo') this.renderCamo(v);
    else if (this.view === 'missions') this.renderMissions(v);
    else if (this.view === 'profile') this.renderProfile(v);
    $$('button', this.root).forEach((b) => b.addEventListener('mouseenter', () => audio.hover()));
    // one banner in the middle of the top bar: same spot on every menu tab, so it stays up while browsing
    if (this.active) ads.showBanner('top'); else ads.hideBanner('top');
  }

  nationTabs(onPick) {
    const d = profile.d;
    return `<div class="nation-tabs">${NATION_ORDER.map((n) => `<button class="nation-tab ${d.nation === n ? 'on' : ''}" style="--nc:${NATIONS[n].css}" data-n="${n}">${NATIONS[n].short}</button>`).join('')}</div>`;
  }
  bindNationTabs(root) {
    $$('.nation-tab', root).forEach((b) => b.addEventListener('click', () => {
      audio.click();
      profile.d.nation = b.dataset.n; profile.save();
      const lu = profile.lineup();
      this.sel = lu[0] || vehicleList(profile.d.nation)[0].id;
      this.setVehicle(this.sel);
      this.render();
    }));
  }

  vehicleInfo(id) {
    const v = VEHICLES[id] || PLANES[id];
    if (!v) return '';
    if (PLANES[id]) {
      return `<div class="vinfo"><div class="vi-name">${v.name}</div><div class="vi-sub">${NATIONS[v.nation].name} · Strike aircraft · Rank <b>${RANK_ROMAN[v.rank]}</b></div>
        <div class="stats">${this.statBar('Speed', v.speed / 65)}${this.statBar('Durability', v.hp / 200)}${this.statBar('Bombs', v.bombs * v.bombSize / 8)}${this.statBar('Rockets', v.rockets / 12)}</div>
        <div class="vi-sub" style="margin-top:8px">Called in during battle with <b>[E]</b> once you have enough Strike Points. Your best owned plane is used.</div></div>`;
    }
    const owned = profile.d.owned[id];
    const maxPen = Math.max(...v.shells.map((s) => s.pen));
    const armorEff = v.armor.hf / Math.cos((v.armor.glacis || 0) * Math.PI / 180);
    return `<div class="vinfo">
      <div class="vi-name">${v.name}</div>
      <div class="vi-sub">${NATIONS[v.nation].name} · ${TYPE_INFO[v.type].icon} ${TYPE_INFO[v.type].name} · Rank <b>${RANK_ROMAN[v.rank]}</b> · BR <b>${v.br.toFixed(1)}</b></div>
      <div class="stats">
      ${this.statBar(`Firepower <b>${maxPen}mm</b>`, maxPen / 420)}
      ${this.statBar(`Armour <b>${Math.round(armorEff)}mm</b>`, armorEff / 600)}
      ${this.statBar(`Speed <b>${v.speed} km/h</b>`, v.speed / 75)}
      ${this.statBar(`Reload <b>${v.auto ? v.auto.rof + '/s' : v.reload + 's'}</b>`, v.auto ? 1 : clamp(1 - (v.reload - 2) / 11, 0.05, 1))}
      </div>
      <div class="shell-list">${v.shells.map((s) => `<span class="shell-chip ${s.special && !(owned && owned.mods.shell) ? 'lock' : ''}" style="color:${SHELLS[s.type].color}">${SHELLS[s.type].name} ${s.pen}mm${s.special && !(owned && owned.mods.shell) ? ' 🔒' : ''}</span>`).join('')}</div>
      <div class="vi-sub" style="margin-top:6px">${TYPE_INFO[v.type].desc} · Crew ${v.crew}</div>
    </div>`;
  }
  statBar(label, f) { return `<div class="stat">${label}<div class="sb"><div style="width:${clamp(f, 0.04, 1) * 100}%"></div></div></div>`; }

  // ------------------------------------------------------------ hangar view
  renderHangar(v) {
    const d = profile.d;
    const lu = profile.lineup();
    const modes = [
      ['random', 'RANDOM BATTLE', '8v8 tickets & zones'],
      ['assault', 'ENDLESS ASSAULT', `Best wave: ${d.stats.bestWave}`],
      ['ops', 'OPERATIONS', 'Story missions'],
      ['training', 'BOOT CAMP', 'Replay the tutorial'],
    ];
    const tasks = d.daily ? d.daily.tasks : [];
    const dailies = tasks.map((t) => `<div class="dline ${t.claimed || t.progress >= t.n ? 'done' : ''}"><span>${t.claimed ? '✔ ' : ''}${t.text}</span><b>${t.progress}/${t.n}</b></div>`).join('');
    const doneN = tasks.filter((t) => t.progress >= t.n).length;
    const maps = ['random'].concat(MAP_ORDER);
    const mapName = this.mapPick === 'random' ? '🎲 Random map' : MAPS[this.mapPick].name;
    const slots = [0, 1, 2, 3].map((i) => {
      const id = lu[i];
      if (!id) return `<div class="lu-slot empty" data-i="${i}">+ ADD VEHICLE</div>`;
      const vv = VEHICLES[id];
      return `<div class="lu-slot ${this.sel === id ? 'sel' : ''}" data-i="${i}" data-id="${id}"><span class="lt">${TYPE_INFO[vv.type].icon}</span><span class="lb">BR ${vv.br.toFixed(1)}</span><img src="${this.app.thumb(id)}"><div class="ln">${vv.name}</div><span class="lchg">change ✎</span></div>`;
    }).join('');
    v.innerHTML = `
      <div class="h-left">${this.nationTabs()}${this.vehicleInfo(this.sel)}
        ${d.booster > 0 ? `<div class="box" style="margin-top:10px"><h4>🔬 RP BOOST ACTIVE</h4><div class="daily">x2 research for ${d.booster} more battle${d.booster > 1 ? 's' : ''}</div></div>` : ''}
      </div>
      <div class="h-right">
        <button class="battle-btn" id="hBattle">TO BATTLE!<small>${this.modeLabel()}</small></button>
        <div class="mode-sel">${modes.map(([k, n, s]) => `<button class="mode-opt ${this.mode === k ? 'on' : ''}" data-m="${k}">${n}<small>${s}</small></button>`).join('')}</div>
        <div class="map-pick"><button data-dir="-1" aria-label="Previous map">◀</button><span>${mapName}</span><button data-dir="1" aria-label="Next map">▶</button></div>
        <div class="box daily-box"><h4>DAILY TASKS ${profile.dailyClaimable() ? '<span class="claim-dot">CLAIM!</span>' : ''}</h4>${dailies}</div>
        <button class="daily-chip" id="hDaily">📅 Daily tasks ${doneN}/${tasks.length}${profile.dailyClaimable() ? ' · <b>CLAIM!</b>' : ''} ▶</button>
      </div>
      <div class="lineup">${slots}</div>`;
    this.bindNationTabs(v);
    $('#hBattle', v).addEventListener('click', () => this.startBattle());
    $$('.mode-opt[data-m]', v).forEach((b) => b.addEventListener('click', () => {
      audio.click();
      if (b.dataset.m === 'ops') { this.view = 'missions'; this.render(); return; }
      this.mode = b.dataset.m; profile.d.lastMode = this.mode; profile.save(); this.render();
    }));
    $$('.map-pick button', v).forEach((b) => b.addEventListener('click', () => {
      audio.click();
      const i = maps.indexOf(this.mapPick);
      this.mapPick = maps[(i + parseInt(b.dataset.dir, 10) + maps.length) % maps.length];
      this.render();
    }));
    $('#hDaily', v).addEventListener('click', () => { audio.click(); this.view = 'missions'; this.render(); });
    $('.daily-box', v).addEventListener('click', () => { audio.click(); this.view = 'missions'; this.render(); });
    $$('.lu-slot', v).forEach((s) => s.addEventListener('click', (e) => {
      audio.click();
      const id = s.dataset.id;
      if (!id || (this.sel === id && e.target.classList.contains('lchg')) || (this.sel === id)) { this.pickVehicle(parseInt(s.dataset.i, 10)); return; }
      this.setVehicle(id); this.render();
    }));
  }
  modeLabel() {
    const lu = profile.lineup();
    const br = profile.lineupBR();
    return { random: `Random battle · BR ${br.toFixed(1)}`, assault: 'Endless Assault', training: 'Boot Camp', ops: 'Operations' }[this.mode] + ` · ${lu.length} vehicle${lu.length !== 1 ? 's' : ''}`;
  }
  pickVehicle(slot) {
    const d = profile.d;
    const lu = profile.lineup();
    const owned = vehicleList(d.nation).filter((v) => profile.isOwned(v.id));
    const extra = profile.isOwned('x_colossus') && VEHICLES.x_colossus.nation === d.nation ? [VEHICLES.x_colossus] : [];
    const list = owned.concat(extra);
    const m = this.app.screens.modal(`<h2>SELECT VEHICLE · SLOT ${slot + 1}</h2>
      <div class="veh-cards">${list.map((vv) => `<div class="vcard ${lu.includes(vv.id) && lu[slot] !== vv.id ? 'used' : ''}" data-id="${vv.id}"><span class="br">BR ${vv.br.toFixed(1)}</span><img src="${this.app.thumb(vv.id)}"><div class="vn">${vv.name}</div><div class="vt">${TYPE_INFO[vv.type].icon} ${TYPE_INFO[vv.type].name}${lu.includes(vv.id) ? ' · IN LINEUP' : ''}</div></div>`).join('')}</div>
      <div class="row">${lu[slot] && lu.length > 1 ? '<button class="btn red small" id="pvRemove">REMOVE FROM SLOT</button>' : ''}<button class="btn" id="pvClose">CLOSE</button></div>
      <p style="font-size:12px">Research and buy more vehicles in the RESEARCH tab.</p>`, 'modal');
    $$('.vcard', m).forEach((c) => c.addEventListener('click', () => {
      const id = c.dataset.id;
      const cur = d.lineup[d.nation];
      const i = cur.indexOf(id);
      if (i >= 0 && cur[slot] && cur[slot] !== id) { const t = cur[slot]; cur[slot] = id; cur[i] = t; }
      else if (i < 0) { if (slot < cur.length) cur[slot] = id; else cur.push(id); }
      profile.save(); audio.click(); m.remove();
      this.setVehicle(id); this.render();
    }));
    const rm = $('#pvRemove', m);
    if (rm) rm.addEventListener('click', () => { d.lineup[d.nation].splice(slot, 1); profile.save(); m.remove(); this.render(); });
    $('#pvClose', m).addEventListener('click', () => m.remove());
  }
  startBattle() {
    audio.click();
    const d = profile.d;
    const lu = profile.lineup();
    if (!lu.length) { this.app.screens.modal(`<h2>NO VEHICLES</h2><p>Add a vehicle to your lineup first.</p><div class="row"><button class="btn" onclick="this.closest('.overlay').remove()">OK</button></div>`); return; }
    const map = this.mapPick === 'random' ? MAP_ORDER[Math.floor(Math.random() * MAP_ORDER.length)] : this.mapPick;
    if (this.mode === 'training') this.app.startBattle({ mode: 'tutorial', map: 'clover', lineup: lu, nation: d.nation });
    else if (this.mode === 'assault') this.app.startBattle({ mode: 'assault', map, lineup: lu, nation: d.nation });
    else this.app.startBattle({ mode: 'random', variant: Math.random() < 0.3 ? 'conquest' : 'domination', map, lineup: lu, nation: d.nation });
  }

  // ------------------------------------------------------------ research view
  renderResearch(v) {
    const d = profile.d;
    const nation = d.nation;
    const rows = [['light', 'LIGHT'], ['medium', 'MEDIUM'], ['heavy', 'HEAVY'], ['mbt', 'MBT'], ['td', 'DESTROYER'], ['spaa', 'ANTI-AIR'], ['plane', 'AIRCRAFT']];
    const list = vehicleList(nation);
    const planes = planeList(nation);
    let grid = `<div></div>${[1, 2, 3, 4, 5].map((r) => `<div class="rk">RANK ${RANK_ROMAN[r]}</div>`).join('')}`;
    for (const [type, label] of rows) {
      const items = type === 'plane' ? planes : list.filter((x) => x.type === type);
      if (!items.length) continue;
      grid += `<div class="ty">${TYPE_INFO[type].icon} ${label}</div>`;
      for (let r = 1; r <= 5; r++) {
        const at = items.filter((x) => x.rank === r);
        grid += `<div class="tcell">${at.map((x) => this.treeCard(x)).join('')}</div>`;
      }
    }
    v.innerHTML = `<div class="tree-wrap"><div class="tree-head">${this.nationTabs()}<div class="tree-hint">${NATIONS[nation].blurb} 🔬 Research with RP, then 🪙 buy with credits.</div></div>
      <div class="tree-body"><div class="tree"><div class="tree-grid">${grid}</div></div><div class="tree-detail" id="trDetail"><div class="box tree-empty">Tap a vehicle to see its stats.</div></div></div></div>`;
    this.bindNationTabs(v);
    $$('.tcard', v).forEach((c) => c.addEventListener('click', () => { audio.click(); $$('.tcard', v).forEach((x) => x.classList.remove('sel')); c.classList.add('sel'); this.treeDetail(c.dataset.id); }));
    if (!document.body.classList.contains('portrait') && this.treeSel && (VEHICLES[this.treeSel] || PLANES[this.treeSel]) && (VEHICLES[this.treeSel] || PLANES[this.treeSel]).nation === nation) this.treeDetail(this.treeSel);
  }
  treeCard(x) {
    const owned = profile.isOwned(x.id), res = profile.isResearched(x.id), avail = profile.prereqMet(x);
    const cls = owned ? 'owned' : res ? 'researched' : avail ? 'available' : 'locked';
    const price = owned ? '<div class="tprice own">OWNED</div>' : res ? `<div class="tprice cr">🪙 ${fmtNum(x.cost.cr)}</div>` : `<div class="tprice rp">${avail ? '' : '🔒 '}🔬 ${fmtNum(x.cost.rp)}</div>`;
    const br = x.br ? `BR ${x.br.toFixed(1)}` : '';
    return `<div class="tcard ${cls} ${this.treeSel === x.id ? 'sel' : ''}" data-id="${x.id}"><img src="${this.app.thumb(x.id)}" alt=""><div class="tt"><div class="tn">${x.name}</div>${price}</div><span class="tbr">${br}</span></div>`;
  }
  treeDetail(id) {
    this.treeSel = id;
    const x = VEHICLES[id] || PLANES[id];
    let det = $('#trDetail');
    if (!det || !x) return;
    let modal = null;
    if (document.body.classList.contains('portrait')) {
      modal = this.app.screens.modal('<div id="trModal"></div><div class="row" style="margin-top:8px"><button class="btn small" id="trClose">CLOSE</button></div>', 'modal tree-modal');
      det = $('#trModal', modal);
      $('#trClose', modal).addEventListener('click', () => modal.remove());
    }
    const d = profile.d;
    const owned = profile.isOwned(id), res = profile.isResearched(id), avail = profile.prereqMet(x);
    let action = '';
    if (owned) action = VEHICLES[id] ? `<button class="btn green small" id="tdUse">VIEW IN HANGAR</button>` : '<div class="vi-sub">Owned – used for air strikes.</div>';
    else if (res) action = `<button class="btn gold small" id="tdBuy" ${d.credits < x.cost.cr ? 'disabled' : ''}>BUY 🪙 ${fmtNum(x.cost.cr)}</button>`;
    else if (avail) action = `<button class="btn blue small" id="tdRes" ${d.rp < x.cost.rp ? 'disabled' : ''}>RESEARCH 🔬 ${fmtNum(x.cost.rp)}</button>`;
    else action = `<div class="vi-sub">🔒 Requires: <b>${(VEHICLES[x.prereq] || PLANES[x.prereq]).name}</b></div>`;
    const needRp = !owned && !res && avail && d.rp < x.cost.rp ? Math.min(x.cost.rp - d.rp, 1500 + d.level * 200) : 0;
    const needCr = !owned && res && d.credits < x.cost.cr ? Math.min(x.cost.cr - d.credits, 2500 + d.level * 400) : 0;
    if (needRp) action += ads.btn('research', `+${fmtNum(needRp)} RP`, 'gold small');
    if (needCr) action += ads.btn('buy', `+${fmtNum(needCr)} CR`, 'gold small');
    det.innerHTML = `${this.vehicleInfo(id)}<div class="row" style="margin-top:8px">${action}</div>`;
    ads.bind(det, {
      research: () => { profile.addRP(needRp); audio.levelUp(); this.toastBig(`+${fmtNum(needRp)} RP`); this.render(); if (modal) { modal.remove(); this.treeDetail(id); } },
      buy: () => { profile.addCredits(needCr); audio.levelUp(); this.toastBig(`+${fmtNum(needCr)} CR`); this.render(); if (modal) { modal.remove(); this.treeDetail(id); } },
    });
    const bind = (sel, fn) => { const b = $(sel, det); if (b) b.addEventListener('click', fn); };
    const close = () => { if (modal) modal.remove(); };
    bind('#tdRes', () => { if (profile.research(id)) { close(); audio.levelUp(); this.app.screens.confetti(); this.toastBig(`${x.name} RESEARCHED!`); this.render(); } });
    bind('#tdBuy', () => {
      if (profile.buy(id)) {
        close(); audio.levelUp(); SDK.happytime(); this.app.screens.confetti();
        this.toastBig(`${x.name} PURCHASED!`);
        if (VEHICLES[id]) { this.setVehicle(id); }
        this.render();
      }
    });
    bind('#tdUse', () => { close(); this.view = 'hangar'; this.setVehicle(id); this.render(); });
    if (VEHICLES[id] || PLANES[id]) this.setVehicle(id);
  }
  toastBig(text) {
    const t = el('div', '', `<div class="an-main" style="color:var(--gold)">${text}</div>`);
    Object.assign(t.style, { position: 'fixed', left: '50%', top: '40%', transform: 'translateX(-50%)', zIndex: 50, pointerEvents: 'none', textAlign: 'center', whiteSpace: 'nowrap', fontFamily: 'var(--head)' });
    t.firstChild.style.animation = 'hitPop 0.5s cubic-bezier(.2,1.8,.4,1)';
    document.body.appendChild(t);
    setTimeout(() => { t.style.transition = 'opacity 0.5s'; t.style.opacity = 0; }, 1600);
    setTimeout(() => t.remove(), 2200);
  }

  // ------------------------------------------------------------ mods view
  renderMods(v) {
    const id = this.sel;
    const x = VEHICLES[id];
    const owned = profile.d.owned[id];
    if (!x || !owned) { v.innerHTML = `<div class="h-left">${this.nationTabs()}</div><div class="grid-view"><div class="box"><h4>Select an owned tank in the hangar first.</h4></div></div>`; this.bindNationTabs(v); return; }
    const rankMul = [0, 1, 2.2, 4.5, 8, 13][x.rank];
    const cards = x.mods.map((k) => {
      const m = MODS[k];
      const cost = Math.round(m.base * rankMul / 50) * 50;
      const has = owned.mods[k];
      const sp = k === 'shell' ? x.shells.find((s) => s.special) : null;
      return `<div class="mod-card ${has ? 'owned' : ''}"><div class="mi">${m.icon}</div><div class="mt"><div class="mn">${m.name}</div><p>${sp ? `Unlocks ${SHELLS[sp.type].long} (${sp.pen}mm pen).` : m.desc}</p></div>${has ? '<div class="inst">✔</div>' : `<div class="mbtns"><button class="btn gold small" data-mod="${k}" data-cost="${cost}" ${profile.d.credits < cost ? 'disabled' : ''}>🪙 ${fmtNum(cost)}</button>${ads.btn('mod', 'FREE', 'blue small').replace('data-rw="mod"', `data-rw="mod" data-k="${k}"`)}</div>`}</div>`;
    }).join('');
    v.innerHTML = `<div class="h-left">${this.nationTabs()}${this.vehicleInfo(id)}</div><div class="grid-view"><div class="box" style="margin-bottom:10px"><h4>UPGRADES · ${x.name}</h4><div style="font-size:12px;color:var(--dim)">Permanent upgrades for this vehicle. Installed instantly.</div></div><div class="mod-grid">${cards}</div></div>`;
    this.bindNationTabs(v);
    $$('[data-mod]', v).forEach((b) => b.addEventListener('click', () => {
      if (profile.buyMod(id, b.dataset.mod, parseInt(b.dataset.cost, 10))) { audio.levelUp(); this.toastBig(`${MODS[b.dataset.mod].name} INSTALLED!`); this.render(); }
    }));
    ads.bind(v, { mod: (b) => { owned.mods[b.dataset.k] = true; audio.levelUp(); this.toastBig(`${MODS[b.dataset.k].name} INSTALLED!`); this.render(); } });
  }

  // ------------------------------------------------------------ camo view
  renderCamo(v) {
    const id = this.sel;
    const x = VEHICLES[id];
    const owned = profile.d.owned[id];
    if (!x || !owned) { v.innerHTML = `<div class="h-left">${this.nationTabs()}</div><div class="grid-view"><div class="box"><h4>Select an owned tank in the hangar first.</h4></div></div>`; this.bindNationTabs(v); return; }
    const nat = NATIONS[x.nation];
    const cards = CAMO_ORDER.map((k) => {
      const c = CAMOS[k];
      const has = owned.camos[k];
      const tex = camoTexture(k, nat.color, nat.color2);
      const url = tex.image.toDataURL();
      const lock = c.lvl && profile.d.level < c.lvl;
      return `<div class="camo-card ${owned.camo === k ? 'on' : ''}"><div class="sw" style="background-image:url(${url})"></div><div class="mn">${c.name}</div>${owned.camo === k ? '<div class="eq">EQUIPPED</div>' : has ? `<button class="btn green small" data-apply="${k}">APPLY</button>` : lock ? `<div class="eq lockd">🔒 Lv ${c.lvl}</div>` : `<div class="mbtns"><button class="btn gold small" data-buy="${k}" ${profile.d.credits < c.cost ? 'disabled' : ''}>🪙 ${fmtNum(c.cost)}</button>${k !== 'gold' ? ads.btn('camo', 'FREE', 'blue small').replace('data-rw="camo"', `data-rw="camo" data-k="${k}"`) : ''}</div>`}</div>`;
    }).join('');
    v.innerHTML = `<div class="h-left">${this.nationTabs()}${this.vehicleInfo(id)}</div><div class="grid-view"><div class="box" style="margin-bottom:10px"><h4>CAMOUFLAGE · ${x.name}</h4><div style="font-size:12px;color:var(--dim)">Look good while you rumble. Crates can drop free camos.</div></div><div class="camo-grid">${cards}</div></div>`;
    this.bindNationTabs(v);
    $$('[data-apply]', v).forEach((b) => b.addEventListener('click', () => { owned.camo = b.dataset.apply; profile.save(); audio.click(); this.setVehicle(id); this.render(); }));
    $$('[data-buy]', v).forEach((b) => b.addEventListener('click', () => {
      const k = b.dataset.buy; const c = CAMOS[k];
      if (profile.d.credits >= c.cost) { profile.addCredits(-c.cost); owned.camos[k] = true; owned.camo = k; profile.save(); audio.levelUp(); this.setVehicle(id); this.render(); }
    }));
    ads.bind(v, { camo: (b) => { owned.camos[b.dataset.k] = true; owned.camo = b.dataset.k; audio.levelUp(); this.setVehicle(id); this.render(); } });
  }

  // ------------------------------------------------------------ missions view
  renderMissions(v) {
    const d = profile.d;
    const unlocked = (i) => i === 0 || (d.ops[OPERATIONS[i - 1].id] || 0) > 0;
    if (!this.opSel) this.opSel = (OPERATIONS.find((o, i) => unlocked(i) && !d.ops[o.id]) || OPERATIONS[0]).id;
    const ops = OPERATIONS.map((o, i) => {
      const st = d.ops[o.id] || 0;
      return `<div class="op ${unlocked(i) ? '' : 'locked'} ${this.opSel === o.id ? 'sel' : ''}" data-op="${o.id}" data-i="${i}"><div class="onum">${i + 1}</div><div class="ot"><div class="on">${o.name}</div><p>${MAPS[o.map].name}</p></div><div class="ostars">${[1, 2, 3].map((k) => `<span class="${k <= st ? 'on2' : ''}">★</span>`).join('')}</div></div>`;
    }).join('');
    const sel = OPERATIONS.find((o) => o.id === this.opSel);
    const si = OPERATIONS.indexOf(sel);
    const dailies = (d.daily ? d.daily.tasks : []).map((t, i) => `<div class="daily ${t.claimed ? 'done' : ''}"><div class="drow"><span>${t.text}</span>${t.claimed ? '<b>✔</b>' : t.progress >= t.n ? `<span class="mbtns"><button class="btn green small" data-claim="${i}">CLAIM</button>${ads.btn('daily2', 'x2', 'blue small').replace('data-rw="daily2"', `data-rw="daily2" data-i="${i}"`)}</span>` : `<b>${t.progress}/${t.n}</b>`}</div><div class="db"><div style="width:${t.progress / t.n * 100}%"></div></div></div>`).join('');
    v.innerHTML = `<div class="ops-view"><div class="ops-map"><h4 class="ops-title">OPERATIONS</h4><div class="ops-list">${ops}</div></div>
      <div class="ops-side">
        <div class="box"><h4>${sel.name.toUpperCase()}</h4><div style="font-size:13px;margin-bottom:6px">${sel.brief}</div>
          <div class="daily">★ Complete the operation</div><div class="daily">★★ ${sel.star2}</div><div class="daily">★★★ ${sel.star3}</div>
          <div class="daily" style="color:var(--gold)">First clear: 🪙 ${fmtNum(sel.reward.cr)} · 🔬 ${fmtNum(sel.reward.rp)}${sel.reward.unlock ? ' · 🎁 ' + VEHICLES[sel.reward.unlock].name : ''}</div>
          <div class="row" style="margin-top:8px"><button class="btn gold" id="opPlay" ${unlocked(si) ? '' : 'disabled'}>${unlocked(si) ? 'PLAY ▶' : '🔒 LOCKED'}</button></div>
        </div>
        <div class="box"><h4>DAILY TASKS <small class="h4s">each: 🪙 + 🔬 + 📦 · streak ${d.login.streak} 🔥</small></h4>${dailies}</div>
      </div></div>`;
    $$('.op', v).forEach((c) => c.addEventListener('click', () => { if (c.classList.contains('locked')) return; audio.click(); this.opSel = c.dataset.op; this.render(); }));
    $('#opPlay', v).addEventListener('click', () => {
      audio.click();
      const lu = profile.lineup();
      if (sel.kind === 'tutorial') this.app.startBattle({ mode: 'tutorial', map: 'clover', lineup: lu, nation: d.nation, opId: sel.id });
      else this.app.startBattle({ mode: 'op', opId: sel.id, map: sel.map, lineup: lu, nation: d.nation });
    });
    $$('[data-claim]', v).forEach((b) => b.addEventListener('click', () => { const r = profile.claimDaily(parseInt(b.dataset.claim, 10)); if (r) { audio.levelUp(); this.toastBig(`+${fmtNum(r.cr)} CR · +${fmtNum(r.rp)} RP · +📦`); this.render(); } }));
    ads.bind(v, { daily2: (b) => { const r = profile.claimDaily(parseInt(b.dataset.i, 10)); if (r) { profile.addCredits(r.cr); profile.addRP(r.rp); audio.levelUp(); this.toastBig(`x2! +${fmtNum(r.cr * 2)} CR · +${fmtNum(r.rp * 2)} RP · +📦`); this.render(); } } });
  }

  // ------------------------------------------------------------ profile view
  renderProfile(v) {
    const d = profile.d;
    const s = d.stats;
    const ownedN = Object.keys(d.owned).length;
    const rows = [['Battles', s.battles], ['Victories', s.wins], ['Win rate', s.battles ? Math.round(s.wins / s.battles * 100) + '%' : '-'], ['Vehicles destroyed', s.kills], ['Ammo racks detonated', s.racks], ['Aircraft shot down', s.planes], ['Zones captured', s.caps], ['Accuracy', s.shots ? Math.round(s.hits / s.shots * 100) + '%' : '-'], ['Best assault wave', s.bestWave], ['Vehicles owned', ownedN], ['Login streak', d.login.streak + ' days']];
    v.innerHTML = `<div class="prof-view"><div class="box" style="max-width:380px"><h4>SERVICE RECORD</h4><table class="stat-table">${rows.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}</table></div>
      <div class="box"><h4>MEDALS</h4><div class="medal-grid">${Object.entries(MEDALS).map(([id, m]) => `<div class="mg ${d.medals[id] ? '' : 'none'}" title="${m.desc}"><div class="mgi">${m.icon}</div><div class="mgt"><b>${m.name}</b><small>${m.desc}</small></div><span>×${d.medals[id] || 0}</span></div>`).join('')}</div></div></div>`;
  }

  // ------------------------------------------------------------ crates
  crateMenu() {
    audio.click();
    const d = profile.d;
    if (d.crates > 0) { this.app.screens.openCrate(() => this.render()); return; }
    const m = this.app.screens.modal(`<h2>SUPPLY CRATES</h2><div class="crate" style="animation:none">📦</div><p>Earn crates every 3 battles, from daily tasks and every 3 commander levels.</p><p>Next battle crate in <b style="color:var(--gold)">${d.battlesToCrate}</b> battle${d.battlesToCrate > 1 ? 's' : ''}.</p>
      <div class="row">${ads.btn('crate', 'FREE CRATE', 'gold')}<button class="btn" id="crClose">CLOSE</button></div>`);
    $('#crClose', m).addEventListener('click', () => m.remove());
    ads.bind(m, { crate: () => { d.crates++; m.remove(); this.app.screens.openCrate(() => this.render()); } });
  }
}
