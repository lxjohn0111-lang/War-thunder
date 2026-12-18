// ---------------------------------------------------------------------------
// In-battle HUD (DOM overlay + canvases)
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { $, $$, el, clamp, fmtTime, fmtNum } from './utils.js';
import { SHELLS, TYPE_INFO, MEDALS, ABILITIES } from './data.js';
import { PLAY_HALF } from './world.js';
import { MODULE_INFO } from './vehicle.js';

const _v = new THREE.Vector3();

export class HUD {
  constructor(root) {
    this.root = root;
    root.innerHTML = `
      <div id="vignetteHit"></div>
      <div id="sniperOverlay"><div class="scope-ring"></div><div class="scope-h"></div><div class="scope-v"></div><div class="scope-ticks"></div><div id="zoomText">x2.5</div></div>
      <div id="nameplates"></div>
      <div class="top-bar">
        <div class="tickets"><div class="tk ally"><div class="tk-fill" id="tkAlly"></div><span id="tkAllyN">0</span></div>
        <div class="timer" id="bTimer">0:00</div>
        <div class="tk enemy"><div class="tk-fill" id="tkEnemy"></div><span id="tkEnemyN">0</span></div></div>
        <div class="zones" id="zones"></div>
      </div>
      <div id="objective" class="objective hidden"></div>
      <div id="killfeed"></div>
      <button id="pauseChip" title="Pause (P)"><span class="k">P</span> PAUSE</button>
      <div id="announce"><div class="an-main"></div><div class="an-sub"></div></div>
      <div id="medals"></div>
      <div id="crosshair">
        <svg viewBox="-60 -60 120 120" width="120" height="120">
          <circle id="reloadRing" r="26" fill="none" stroke-width="4" stroke-linecap="round" transform="rotate(-90)"></circle>
          <g id="cross"><line x1="-16" y1="0" x2="-6" y2="0"/><line x1="16" y1="0" x2="6" y2="0"/><line x1="0" y1="-16" x2="0" y2="-6"/><line x1="0" y1="16" x2="0" y2="6"/></g>
          <circle r="2" id="crossDot"></circle>
        </svg>
        <div id="rangeText"></div>
        <div id="penText"></div>
      </div>
      <div id="gunMarker"></div>
      <div id="leadMarker">◇</div>
      <div id="hitText"><div class="ht-main"></div><div class="ht-sub"></div></div>
      <div id="dmgDirs"></div>
      <div id="scorePops"></div>
      <div id="capBar" class="hidden"><div class="cap-label"></div><div class="cap-track"><div class="cap-fill"></div></div></div>
      <div id="repairBar" class="hidden"><div class="cap-label">🔧 REPAIRING</div><div class="cap-track"><div class="cap-fill"></div></div></div>
      <div id="toasts"></div>
      <div id="bl">
        <canvas id="dmgCanvas" width="170" height="190"></canvas>
        <div id="crewRow"></div>
        <div id="speedo"><b id="spdN">0</b> km/h</div>
      </div>
      <div id="bottomCenter">
        <div id="ammoBar"></div>
        <div id="abilities"></div>
        <div id="spBar"><div class="sp-fill"></div><span>SP <b id="spN">0</b></span></div>
      </div>
      <div id="minimapWrap"><canvas id="minimap" width="220" height="220"></canvas></div>
      <div id="hitcamFrame" class="hidden"><div class="hc-title">HIT CAMERA</div><div class="hc-caption"></div><div class="hc-mods"></div></div>
      <div id="planeHud" class="hidden">
        <div id="planeAim"></div><div id="planeNose">+</div><div id="bombMark">⌖</div>
        <div class="ph-left"><div>SPD <b id="phSpd">0</b></div><div>ALT <b id="phAlt">0</b></div><div>THR <b id="phThr">0</b>%</div></div>
        <div class="ph-right"><div>🔫 GUNS <span class="k">LMB</span></div><div>🚀 <b id="phRkt">0</b> <span class="k">RMB</span></div><div>💣 <b id="phBmb">0</b> <span class="k">SPACE</span></div><div class="dim">Return <span class="k">J</span></div></div>
        <div class="ph-fuel"><div class="ph-fuel-fill"></div><span>FUEL</span></div>
      </div>
      <div id="tutorial" class="hidden"><div class="tu-step"></div><div class="tu-text"></div><div class="tu-keys"></div><div class="tu-prog"></div><div class="tu-btns"><button class="tu-next">Next step ⏭ <span class="k">K</span></button><button class="tu-skip">Skip tutorial</button></div></div>
      <div id="scoreboard" class="hidden"></div>
      <div id="waypoint" class="hidden"><div class="wp-ic">▼</div><div class="wp-t"></div></div>
      <div id="artyHint" class="hidden">💣 Aim the barrage &nbsp; <span class="k">LMB</span> confirm &nbsp; <span class="k">RMB</span> cancel</div>
      <div id="outOfBounds" class="hidden">⚠ RETURN TO THE BATTLE AREA <b></b></div>
    `;
    this.els = {};
    for (const id of ['tkAlly', 'tkEnemy', 'tkAllyN', 'tkEnemyN', 'bTimer', 'zones', 'objective', 'killfeed', 'announce', 'medals', 'crosshair', 'reloadRing', 'rangeText', 'penText', 'gunMarker', 'leadMarker', 'hitText', 'dmgDirs', 'scorePops', 'capBar', 'repairBar', 'toasts', 'dmgCanvas', 'crewRow', 'spdN', 'ammoBar', 'abilities', 'spBar', 'spN', 'minimap', 'hitcamFrame', 'planeHud', 'planeAim', 'planeNose', 'bombMark', 'phSpd', 'phAlt', 'phThr', 'phRkt', 'phBmb', 'tutorial', 'scoreboard', 'sniperOverlay', 'zoomText', 'nameplates', 'vignetteHit', 'artyHint', 'outOfBounds', 'waypoint', 'bl', 'bottomCenter', 'minimapWrap', 'cross', 'crossDot']) this.els[id] = $('#' + id, root);
    this.dmgCtx = this.els.dmgCanvas.getContext('2d');
    this.mmCtx = this.els.minimap.getContext('2d');
    this.plates = [];
    this.medalQueue = [];
    this.medalBusy = false;
    this.hitTextT = 0;
    this.announceT = 0;
    this.lastAmmoKey = '';
    $('.tu-skip', root).addEventListener('click', () => this.onSkipTutorial && this.onSkipTutorial());
    $('.tu-next', root).addEventListener('click', () => this.onSkipStep && this.onSkipStep());
    $('#pauseChip', root).addEventListener('click', () => this.onPause && this.onPause());
  }

  show(v) { this.root.style.display = v ? '' : 'none'; }

  reset(battle) {
    this.battle = battle;
    this.els.killfeed.innerHTML = '';
    this.els.scorePops.innerHTML = '';
    this.els.toasts.innerHTML = '';
    this.els.medals.innerHTML = '';
    this.medalQueue = []; this.medalBusy = false;
    this.els.zones.innerHTML = '';
    for (const p of battle.zones || []) {
      const z = el('div', 'zone', `<svg viewBox="0 0 40 40"><circle class="zr-bg" cx="20" cy="20" r="17"/><circle class="zr" cx="20" cy="20" r="17" transform="rotate(-90 20 20)"/></svg><span>${p.id}</span>`);
      this.els.zones.appendChild(z);
      p.chip = z;
    }
    this.els.tutorial.classList.add('hidden');
    this.els.objective.classList.add('hidden');
    this.els.hitcamFrame.classList.add('hidden');
    this.els.scoreboard.classList.add('hidden');
    this.buildMinimapBase(battle.world);
    for (const p of this.plates) p.el.remove();
    this.plates = [];
    this.lastAmmoKey = '';
    this.setMode('tank');
    const showTickets = !!battle.mode.tickets;
    $('.tickets', this.root).style.display = showTickets ? '' : 'none';
  }

  setMode(m) {
    this.mode = m;
    const tank = m === 'tank';
    this.els.planeHud.classList.toggle('hidden', m !== 'plane');
    for (const k of ['crosshair', 'bl', 'bottomCenter']) this.els[k].style.display = tank ? '' : 'none';
    this.els.gunMarker.style.display = tank ? '' : 'none';
    this.els.leadMarker.style.display = 'none';
    if (m === 'dead') { this.els.crosshair.style.display = 'none'; this.els.sniperOverlay.classList.remove('on'); }
  }

  // ------------------------------------------------------------ minimap
  buildMinimapBase(world) {
    const c = document.createElement('canvas');
    c.width = 220; c.height = 220;
    const g = c.getContext('2d');
    const img = g.createImageData(220, 220);
    const half = PLAY_HALF + 10;
    const b = world.biome;
    const base = new THREE.Color(b.ground[0]), road = new THREE.Color(b.road), rock = new THREE.Color(b.rock), water = new THREE.Color(b.water[0]);
    const col = new THREE.Color();
    for (let j = 0; j < 220; j++) for (let i = 0; i < 220; i++) {
      const x = -half + (i / 220) * half * 2, z = half - (j / 220) * half * 2;
      const h = world.heightAt(x, z);
      col.copy(base);
      const shade = clamp(0.75 + (h - 3) * 0.03, 0.55, 1.25);
      col.multiplyScalar(shade);
      if (world.roadDist(x, z) < 4) col.lerp(road, 0.8);
      if (h < world.waterLevel) col.copy(water);
      const n = world.normalAt(x, z);
      if (n.y < 0.8) col.lerp(rock, 0.6);
      // hillshade
      const hs = clamp(0.85 + (n.x - n.z) * 0.8, 0.6, 1.2);
      col.multiplyScalar(hs);
      const k = (j * 220 + i) * 4;
      img.data[k] = clamp(col.r * 255, 0, 255); img.data[k + 1] = clamp(col.g * 255, 0, 255); img.data[k + 2] = clamp(col.b * 255, 0, 255); img.data[k + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    // buildings
    g.fillStyle = 'rgba(60,50,45,0.85)';
    for (const o of world.obstacles) {
      if (o.type !== 'building') continue;
      const [px, py] = this.mmXY(o.x, o.z);
      g.save(); g.translate(px, py); g.rotate(o.rot || 0);
      const s = 220 / (half * 2);
      g.fillRect(-o.hw * s, -o.hd * s, o.hw * 2 * s, o.hd * 2 * s);
      g.restore();
    }
    // grid
    g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = 1;
    for (let i = 1; i < 6; i++) { g.beginPath(); g.moveTo(i * 220 / 6, 0); g.lineTo(i * 220 / 6, 220); g.stroke(); g.beginPath(); g.moveTo(0, i * 220 / 6); g.lineTo(220, i * 220 / 6); g.stroke(); }
    this.mmBase = c;
  }
  mmXY(x, z) {
    const half = PLAY_HALF + 10;
    return [(x + half) / (half * 2) * 220, (half - z) / (half * 2) * 220];
  }
  drawMinimap(b) {
    const g = this.mmCtx;
    g.clearRect(0, 0, 220, 220);
    g.drawImage(this.mmBase, 0, 0);
    // zones
    for (const z of b.zones || []) {
      const [x, y] = this.mmXY(z.x, z.z);
      g.beginPath(); g.arc(x, y, 9, 0, Math.PI * 2);
      g.fillStyle = z.owner === 0 ? 'rgba(63,169,255,0.55)' : z.owner === 1 ? 'rgba(255,74,61,0.55)' : 'rgba(255,255,255,0.4)';
      g.fill(); g.lineWidth = 2; g.strokeStyle = '#1b1820'; g.stroke();
      g.fillStyle = '#fff'; g.font = 'bold 11px Nunito, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(z.id, x, y + 0.5);
    }
    // arty marker
    if (b.artyMarker) { const [x, y] = this.mmXY(b.artyMarker.x, b.artyMarker.z); g.strokeStyle = '#ff5d5d'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 7, 0, Math.PI * 2); g.stroke(); }
    // tanks
    const me = b.controlled;
    for (const t of b.tanks) {
      if (t.removed) continue;
      const ally = t.team === 0;
      if (!ally && !(t.spotted || !t.alive) ) continue;
      if (!t.alive && !ally) continue;
      const [x, y] = this.mmXY(t.pos.x, t.pos.z);
      if (t === b.player) continue;
      g.save(); g.translate(x, y); g.rotate(-t.yaw + Math.PI);
      g.fillStyle = !t.alive ? 'rgba(40,40,40,0.6)' : ally ? '#3fa9ff' : '#ff4a3d';
      g.strokeStyle = '#1b1820'; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(0, -5); g.lineTo(4, 4); g.lineTo(-4, 4); g.closePath(); g.fill(); g.stroke();
      g.restore();
    }
    for (const p of b.planes) {
      if (!p.alive) continue;
      const [x, y] = this.mmXY(p.pos.x, p.pos.z);
      g.fillStyle = p.team === 0 ? '#9fdcff' : '#ff8a80';
      g.font = '13px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('✈', x, y);
    }
    // player
    const pl = b.player;
    if (pl && !pl.removed) {
      const [x, y] = this.mmXY(pl.pos.x, pl.pos.z);
      // view cone
      const camYaw = b.camCtl.yaw;
      g.save(); g.translate(x, y);
      g.fillStyle = 'rgba(255,255,255,0.18)';
      g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 40, -camYaw - Math.PI / 2 - 0.5, -camYaw - Math.PI / 2 + 0.5); g.closePath(); g.fill();
      g.rotate(-pl.yaw + Math.PI);
      g.fillStyle = pl.alive ? '#ffe14d' : '#555'; g.strokeStyle = '#1b1820'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(0, -8); g.lineTo(6, 6); g.lineTo(0, 3); g.lineTo(-6, 6); g.closePath(); g.fill(); g.stroke();
      g.restore();
    }
    if (b.controlled && b.controlled.kind === 'plane') {
      const p = b.controlled;
      const [x, y] = this.mmXY(p.pos.x, p.pos.z);
      g.fillStyle = '#ffe14d'; g.font = 'bold 16px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('✈', x, y);
    }
  }

  // ------------------------------------------------------------ damage diagram
  drawDamage(t) {
    const g = this.dmgCtx;
    g.clearRect(0, 0, 170, 190);
    if (!t) return;
    const dm = t.dims;
    const s = Math.min(120 / dm.L, 80 / dm.W);
    const cx = 85, cy = 95;
    const col = (m) => (!m ? '#666' : m.hp <= 0 ? '#ff3b30' : m.hp < m.max * 0.6 ? '#ffc93c' : 'rgba(255,255,255,0.18)');
    g.save(); g.translate(cx, cy);
    // tracks
    const tw = dm.trackW * s;
    g.fillStyle = col(t.modules.trackL); g.fillRect(-dm.W / 2 * s, -dm.L / 2 * s, tw, dm.L * s);
    g.fillStyle = col(t.modules.trackR); g.fillRect(dm.W / 2 * s - tw, -dm.L / 2 * s, tw, dm.L * s);
    // hull outline
    g.strokeStyle = '#fff'; g.lineWidth = 2;
    g.strokeRect(-dm.W / 2 * s, -dm.L / 2 * s, dm.W * s, dm.L * s);
    // modules (body frame: z forward is up on canvas)
    const drawMod = (m, label) => {
      if (!m || m.name === 'barrel' || m.name === 'trackL' || m.name === 'trackR') return;
      let x = m.x, z = m.z;
      if (m.turret && !t.def.m.casemate && t.def.m.turret && t.def.m.turret.type !== 'none') {
        const c = Math.cos(t.turretYaw), sn = Math.sin(t.turretYaw);
        const tx = x * c + z * sn, tz = -x * sn + z * c;
        x = tx + t.model.turret.position.x; z = tz + t.model.turret.position.z;
      }
      g.fillStyle = col(m);
      g.beginPath(); g.arc(x * s, -z * s, Math.max(4, m.r * s * 0.8), 0, Math.PI * 2); g.fill();
    };
    for (const m of Object.values(t.modules)) drawMod(m);
    // turret
    if (t.def.m.turret && t.def.m.turret.type !== 'none') {
      g.save(); g.translate(t.model.turret.position.x * s, -t.model.turret.position.z * s); g.rotate(-t.turretYaw);
      g.strokeStyle = '#fff'; g.lineWidth = 2;
      const tr = t.def.m.turret;
      g.beginPath(); g.ellipse(0, 0, tr.W / 2 * s, tr.L / 2 * s, 0, 0, Math.PI * 2); g.stroke();
      g.fillStyle = col(t.modules.barrel);
      g.fillRect(-3, -tr.L / 2 * s - t.def.m.gun.len * s * 0.9, 6, t.def.m.gun.len * s * 0.9);
      g.restore();
    } else if (t.def.m.casemate) {
      g.fillStyle = col(t.modules.barrel);
      g.save(); g.rotate(-t.turretYaw); g.fillRect(-3, -dm.L / 2 * s - t.def.m.gun.len * s * 0.6, 6, t.def.m.gun.len * s * 0.8); g.restore();
    }
    // crew
    for (const c of t.crew) {
      let x = c.x, z = c.z;
      if (c.turret && !t.def.m.casemate && t.def.m.turret && t.def.m.turret.type !== 'none') {
        const cc = Math.cos(t.turretYaw), sn = Math.sin(t.turretYaw);
        const tx = x * cc + z * sn, tz = -x * sn + z * cc;
        x = tx + t.model.turret.position.x; z = tz + t.model.turret.position.z;
      }
      g.fillStyle = !c.alive ? '#111' : c.hp < c.max * 0.5 ? '#ff9f43' : '#6fd3ff';
      g.strokeStyle = !c.alive ? '#ff3b30' : '#1b1820'; g.lineWidth = 2;
      g.beginPath(); g.arc(x * s, -z * s, 5, 0, Math.PI * 2); g.fill(); g.stroke();
    }
    if (t.burning > 0) { g.font = '22px sans-serif'; g.textAlign = 'center'; g.fillText('🔥', 0, -dm.L / 2 * s - 6 + Math.sin(performance.now() / 100) * 2); }
    g.restore();
    // crew row
    const html = t.crew.map((c) => `<span class="crew ${c.alive ? (c.hp < c.max * 0.5 ? 'hurt' : '') : 'dead'}" title="${c.station}">${{ driver: '🚗', gunner: '🎯', commander: '⭐', loader: '📦', radio: '📻' }[c.station] || '👤'}</span>`).join('');
    if (html !== this._crewHtml) { this.els.crewRow.innerHTML = html; this._crewHtml = html; }
  }

  // ------------------------------------------------------------ ammo / abilities
  drawAmmo(t, b) {
    const key = t.shells.map((s, i) => `${s.type}${t.ammo[i]}${i === t.nextShellIdx ? '*' : ''}${i === t.shellIdx ? '!' : ''}`).join('|') + (t.def.auto ? t.mag : '');
    if (key !== this.lastAmmoKey) {
      this.lastAmmoKey = key;
      this.els.ammoBar.innerHTML = t.shells.map((s, i) => {
        const st = SHELLS[s.type];
        return `<div class="ammo ${i === t.nextShellIdx ? 'sel' : ''} ${t.ammo[i] <= 0 ? 'empty' : ''}" style="--c:${st.color}"><span class="ak">${i + 1}</span><b>${st.name}</b><small>${t.def.auto ? `${t.mag}/${t.def.auto.mag}` : t.ammo[i]}</small><i>${s.pen}mm</i></div>`;
      }).join('');
    }
    const sp = Math.floor(b.sp);
    const abil = Object.entries(ABILITIES).map(([k, a]) => {
      const ready = b.sp >= a.cost && b.abilityCd[k] <= 0;
      const free = b.freeStrikes && b.freeStrikes[k] > 0;
      return `<div class="abil ${ready || free ? 'ready' : ''}"><span class="ak">${a.key}</span>${a.icon}<small>${free ? 'FREE' : a.cost + ' SP'}</small></div>`;
    }).join('');
    if (abil !== this._abil) { this.els.abilities.innerHTML = abil; this._abil = abil; }
    this.els.spN.textContent = sp;
    $('.sp-fill', this.els.spBar).style.width = clamp(b.sp / ABILITIES.air.cost * 100, 0, 100) + '%';
  }

  // ------------------------------------------------------------ per frame
  update(dt, b) {
    const t = b.player;
    const ctl = b.controlled;
    // tickets / timer
    if (b.mode.tickets) {
      const max = b.mode.ticketsMax;
      this.els.tkAlly.style.width = clamp(b.tickets[0] / max * 100, 0, 100) + '%';
      this.els.tkEnemy.style.width = clamp(b.tickets[1] / max * 100, 0, 100) + '%';
      this.els.tkAllyN.textContent = Math.ceil(b.tickets[0]);
      this.els.tkEnemyN.textContent = Math.ceil(b.tickets[1]);
    }
    this.els.bTimer.textContent = b.mode.timeLimit ? fmtTime(b.mode.timeLimit - b.time) : fmtTime(b.time);
    // zones
    for (const z of b.zones || []) {
      if (!z.chip) continue;
      const c = $('.zr', z.chip);
      const p = Math.abs(z.progress) / 100;
      c.style.strokeDasharray = `${p * 106.8} 200`;
      c.style.stroke = z.progress > 0 ? '#3fa9ff' : '#ff4a3d';
      z.chip.className = 'zone ' + (z.owner === 0 ? 'ally' : z.owner === 1 ? 'enemy' : '') + (z.contested ? ' contested' : '') + (z.locked ? ' locked' : '');
    }
    // centre-screen hints (artillery aim, AIR STRIKE banner...) sit below the tutorial card
    this.tuMeasureT = (this.tuMeasureT || 0) - dt;
    if (this.tuMeasureT <= 0) {
      this.tuMeasureT = 0.2;
      const t = this.els.tutorial;
      // the Next step / Skip buttons hang below the card, so they count too
      const bottom = t.classList.contains('hidden') ? 0 : Math.ceil(Math.max(t.getBoundingClientRect().bottom, $('.tu-btns', t).getBoundingClientRect().bottom));
      if (bottom !== this.tuBottom) { this.tuBottom = bottom; this.root.style.setProperty('--tu-bottom', bottom + 'px'); }
    }
    // announce/hit text timers
    if (this.hitTextT > 0) { this.hitTextT -= dt; if (this.hitTextT <= 0) this.els.hitText.classList.remove('on'); }
    if (this.announceT > 0) { this.announceT -= dt; if (this.announceT <= 0) this.els.announce.classList.remove('on'); }
    // crosshair & gun marker
    if (ctl && ctl.kind === 'tank' && ctl.alive) {
      const reloadFrac = ctl.def.auto ? (ctl.reload > 0 ? 1 - ctl.reload / ctl.reloadBase : ctl.mag / ctl.def.auto.mag) : 1 - clamp(ctl.reload / ctl.reloadBase, 0, 1);
      const rr = this.els.reloadRing;
      rr.style.strokeDasharray = `${reloadFrac * 163.4} 200`;
      rr.style.stroke = reloadFrac >= 1 ? 'rgba(120,255,140,0.9)' : 'rgba(255,255,255,0.75)';
      // pen color
      const pc = b.aimInfo && b.aimInfo.penColor;
      const color = pc === 'g' ? '#5dff7a' : pc === 'y' ? '#ffd34d' : pc === 'r' ? '#ff4a3d' : '#ffffff';
      this.els.cross.style.stroke = color; this.els.crossDot.style.fill = color;
      this.els.penText.textContent = b.aimInfo && b.aimInfo.penText || '';
      this.els.penText.style.color = color;
      this.els.rangeText.textContent = b.aimInfo && b.aimInfo.dist ? Math.round(b.aimInfo.dist) + ' m' : '';
      // gun marker projection
      const gm = b.gunMarkerScreen;
      if (gm) { this.els.gunMarker.style.transform = `translate(${gm.x}px, ${gm.y}px)`; this.els.gunMarker.style.opacity = gm.ok ? 1 : 0.25; this.els.gunMarker.classList.toggle('ready', reloadFrac >= 1 && ctl.canFire); }
      const lm = b.leadScreen;
      if (lm) { this.els.leadMarker.style.display = ''; this.els.leadMarker.textContent = '◇'; this.els.leadMarker.style.transform = `translate(${lm.x}px, ${lm.y}px)`; } else this.els.leadMarker.style.display = 'none';
      this.els.sniperOverlay.classList.toggle('on', b.camCtl.mode === 'sniper');
      if (b.camCtl.mode === 'sniper') this.els.zoomText.textContent = 'x' + (ctl.zoomLevels[Math.min(b.camCtl.zoomIdx, ctl.zoomLevels.length - 1)]);
      this.els.spdN.textContent = Math.round(Math.abs(ctl.speed) * 3.6);
      this.drawDamage(ctl);
      this.drawAmmo(ctl, b);
      // repair bar
      if (ctl.repairing > 0) {
        this.els.repairBar.classList.remove('hidden');
        $('.cap-fill', this.els.repairBar).style.width = (1 - ctl.repairing / ctl.repairTime) * 100 + '%';
      } else this.els.repairBar.classList.add('hidden');
    } else {
      this.els.sniperOverlay.classList.remove('on');
      this.els.repairBar.classList.add('hidden');
    }
    // plane hud
    if (ctl && ctl.kind === 'plane' && ctl.alive) {
      this.els.phSpd.textContent = Math.round(ctl.speed * 3.6);
      this.els.phAlt.textContent = Math.round(ctl.pos.y - b.world.groundAt(ctl.pos.x, ctl.pos.z));
      this.els.phThr.textContent = Math.round(ctl.throttle * 100);
      this.els.phRkt.textContent = ctl.rockets; this.els.phBmb.textContent = ctl.bombs;
      $('.ph-fuel-fill', this.els.planeHud).style.width = clamp(ctl.fuel / ctl.fuelMax * 100, 0, 100) + '%';
      const nose = b.project(_v.copy(ctl.pos).addScaledVector(ctl.forward(new THREE.Vector3()), 300));
      if (nose) { this.els.planeNose.style.display = ''; this.els.planeNose.style.transform = `translate(${nose.x}px, ${nose.y}px)`; } else this.els.planeNose.style.display = 'none';
      // lock-on marker: the target the plane's aim assist will hit
      const lock = ctl.assistTarget(0.16, 520, 520);
      const ls = lock ? b.project(lock) : null;
      if (ls) { this.els.leadMarker.style.display = ''; this.els.leadMarker.textContent = '◎'; this.els.leadMarker.style.transform = `translate(${ls.x}px, ${ls.y}px)`; }
      else this.els.leadMarker.style.display = 'none';
      const bi = ctl.bombs > 0 ? ctl.bombImpact() : null;
      const bs = bi ? b.project(bi) : null;
      if (bs) { this.els.bombMark.style.display = ''; this.els.bombMark.style.transform = `translate(${bs.x}px, ${bs.y}px)`; } else this.els.bombMark.style.display = 'none';
    }
    // cap bar
    const cz = b.playerZone;
    if (cz && cz.progressVisible) {
      this.els.capBar.classList.remove('hidden');
      $('.cap-label', this.els.capBar).textContent = cz.contested ? `ZONE ${cz.id} CONTESTED` : cz.owner === 0 && cz.progress >= 100 ? `ZONE ${cz.id} SECURED` : `CAPTURING ${cz.id}`;
      const f = $('.cap-fill', this.els.capBar);
      f.style.width = Math.abs(cz.progress) + '%';
      f.style.background = cz.progress >= 0 ? '#3fa9ff' : '#ff4a3d';
    } else this.els.capBar.classList.add('hidden');
    this.updatePlates(b);
    this.drawMinimap(b);
    // waypoint
    const wp = b.waypoint;
    if (wp) {
      const s = b.project(_v.set(wp.x, wp.y, wp.z));
      const W = b.app.width, H = b.app.height;
      let x, y;
      if (s) { x = clamp(s.x, 40, W - 40); y = clamp(s.y, 90, H - 120); } else { x = W / 2; y = H - 140; }
      this.els.waypoint.classList.remove('hidden');
      this.els.waypoint.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
      const d = ctl ? Math.round(Math.hypot(wp.x - ctl.pos.x, wp.z - ctl.pos.z)) : 0;
      this.els.waypoint.querySelector('.wp-t').textContent = `${wp.label} ${d}m`;
    } else this.els.waypoint.classList.add('hidden');
    // out of bounds
    if (b.outOfBounds > 0) { this.els.outOfBounds.classList.remove('hidden'); $('b', this.els.outOfBounds).textContent = Math.ceil(10 - b.outOfBounds); }
    else this.els.outOfBounds.classList.add('hidden');
    // scoreboard
    const showSB = b.showScoreboard;
    this.els.scoreboard.classList.toggle('hidden', !showSB);
    if (showSB) this.drawScoreboard(b);
  }

  updatePlates(b) {
    const cam = b.camera;
    const list = [];
    for (const t of b.tanks) {
      if (!t.alive || t === b.controlled || t.removed) continue;
      const ally = t.team === 0;
      if (!ally && !t.spotted) continue;
      const d = t.pos.distanceTo(cam.position);
      if (d > (ally ? 260 : 600)) continue;
      list.push({ t, d, ally });
    }
    for (const p of b.planes) { if (p.alive && p !== b.controlled) list.push({ t: p, d: p.pos.distanceTo(cam.position), ally: p.team === 0, plane: true }); }
    while (this.plates.length < list.length) {
      const e = el('div', 'plate'); this.els.nameplates.appendChild(e); this.plates.push({ el: e, key: '' });
    }
    for (let i = 0; i < this.plates.length; i++) {
      const p = this.plates[i];
      if (i >= list.length) { p.el.style.display = 'none'; continue; }
      const { t, d, ally, plane } = list[i];
      _v.copy(t.pos); _v.y += plane ? 3 : t.dims.H + 1.6;
      const s = b.project(_v);
      if (!s) { p.el.style.display = 'none'; continue; }
      p.el.style.display = '';
      const icon = plane ? '✈' : TYPE_INFO[t.def.type]?.icon || '■';
      const key = `${ally}${t.name}${Math.round(d / 10)}${t.burning > 0}${t.isTarget}`;
      if (key !== p.key) {
        p.key = key;
        p.el.className = 'plate ' + (ally ? 'ally' : 'enemy') + (t.isTarget ? ' target' : '');
        p.el.innerHTML = ally ? `<span class="pi">${icon}</span>${t.name}` : `<span class="pi">${icon}</span>${t.def.name}${t.burning > 0 ? ' 🔥' : ''}<em>${Math.round(d)}m</em>`;
      }
      const sc = clamp(1.1 - d / 600, 0.65, 1);
      p.el.style.transform = `translate(${s.x}px, ${s.y}px) translate(-50%, -100%) scale(${sc})`;
    }
  }

  drawScoreboard(b) {
    const rows = (team) => b.slots.filter((s) => s.team === team)
      .sort((a, c) => c.score - a.score)
      .map((s) => `<tr class="${s.player ? 'me' : ''} ${s.alive ? '' : 'dead'}"><td>${s.name}</td><td>${s.vehicle || '-'}</td><td>${s.kills}</td><td>${s.assists}</td><td>${s.caps}</td><td>${s.score}</td></tr>`).join('');
    const html = `<div class="sb-team ally"><h3>ALLIES</h3><table><tr><th>Player</th><th>Vehicle</th><th>K</th><th>A</th><th>Cap</th><th>Score</th></tr>${rows(0)}</table></div>
      <div class="sb-team enemy"><h3>ENEMIES</h3><table><tr><th>Player</th><th>Vehicle</th><th>K</th><th>A</th><th>Cap</th><th>Score</th></tr>${rows(1)}</table></div>`;
    if (html !== this._sb) { this.els.scoreboard.innerHTML = html; this._sb = html; }
  }

  // ------------------------------------------------------------ messages
  toast(text, kind = 'info', dur = 2.4) {
    const last = this.els.toasts.lastChild;
    if (last && last.dataset.text === text) { last.classList.remove('out'); clearTimeout(last._t); last._t = setTimeout(() => this.killToast(last), dur * 1000); return; }
    const t = el('div', 'toast ' + kind, text);
    t.dataset.text = text;
    this.els.toasts.appendChild(t);
    while (this.els.toasts.children.length > 4) this.els.toasts.firstChild.remove();
    t._t = setTimeout(() => this.killToast(t), dur * 1000);
  }
  killToast(t) { t.classList.add('out'); setTimeout(() => t.remove(), 400); }

  announce(main, sub = '', color = '#fff', dur = 2.6) {
    const a = this.els.announce;
    $('.an-main', a).textContent = main; $('.an-main', a).style.color = color;
    $('.an-sub', a).textContent = sub;
    a.classList.remove('on'); void a.offsetWidth; a.classList.add('on');
    this.announceT = dur;
  }

  hitText(main, sub, kind) {
    const h = this.els.hitText;
    $('.ht-main', h).textContent = main;
    $('.ht-sub', h).innerHTML = sub || '';
    h.className = 'on ' + kind;
    void h.offsetWidth;
    h.classList.add('pop');
    this.hitTextT = kind === 'kill' ? 2.2 : 1.4;
  }

  scorePop(text, pts, kind = '') {
    const e = el('div', 'spop ' + kind, `<b>${pts > 0 ? '+' + pts : ''}</b> ${text}`);
    this.els.scorePops.prepend(e);
    while (this.els.scorePops.children.length > 6) this.els.scorePops.lastChild.remove();
    setTimeout(() => e.classList.add('out'), 2600);
    setTimeout(() => e.remove(), 3100);
  }

  killfeed(killer, victim, how) {
    const icon = { ammo: '💥', fire: '🔥', crew: '☠', air: '✈', arty: '☄', bomb: '💣', blast: '💥', ram: '🐏' }[how] || '☠';
    const kc = killer ? (killer.team === 0 ? 'ally' : 'enemy') : '';
    const vc = victim.team === 0 ? 'ally' : 'enemy';
    const kn = killer ? `<span class="${kc} ${killer.isPlayer ? 'me' : ''}">${killer.name}</span>` : '';
    const e = el('div', 'kf', `${kn} <i>${icon}</i> <span class="${vc} ${victim.isPlayer ? 'me' : ''}">${victim.name}</span> <small>${victim.def.name}</small>`);
    this.els.killfeed.prepend(e);
    const maxKf = document.body.classList.contains('touch') || document.body.classList.contains('short') ? 3 : 6;
    while (this.els.killfeed.children.length > maxKf) this.els.killfeed.lastChild.remove();
    setTimeout(() => e.classList.add('out'), 7000);
    setTimeout(() => e.remove(), 7600);
  }

  medal(id) {
    const m = MEDALS[id]; if (!m) return;
    this.medalQueue.push(m);
    if (!this.medalBusy) this.nextMedal();
  }
  nextMedal() {
    const m = this.medalQueue.shift();
    if (!m) { this.medalBusy = false; return; }
    this.medalBusy = true;
    const e = el('div', 'medal', `<div class="md-icon">${m.icon}</div><div><b>${m.name}</b><small>${m.desc} · +${m.cr} CR</small></div>`);
    this.els.medals.appendChild(e);
    setTimeout(() => e.classList.add('out'), 2300);
    setTimeout(() => { e.remove(); this.nextMedal(); }, 2700);
  }

  flashDamage(angle) {
    const v = this.els.vignetteHit;
    v.classList.remove('on'); void v.offsetWidth; v.classList.add('on');
    if (angle !== undefined) {
      const d = el('div', 'ddir');
      d.style.transform = `rotate(${angle}rad)`;
      this.els.dmgDirs.appendChild(d);
      setTimeout(() => d.remove(), 1600);
    }
  }

  showHitcam(on, caption = '', mods = [], kind = '') {
    const f = this.els.hitcamFrame;
    f.classList.toggle('hidden', !on);
    document.body.classList.toggle('hc-on', on);
    if (!on) return;
    f.className = 'hc-' + kind;
    $('.hc-caption', f).innerHTML = caption;
    $('.hc-mods', f).innerHTML = mods.map((m) => `<span class="m${m.state}">${m.crew ? '👤' : '⚙'} ${m.name}</span>`).join('');
  }
  hitcamRect() {
    const r = this.els.hitcamFrame.getBoundingClientRect();
    const k = r.width / 300; // frame may be scaled on small screens
    return { x: r.left + 4 * k, y: r.top + 26 * k, w: r.width - 8 * k, h: r.height - 64 * k };
  }

  setObjective(title, lines) {
    const o = this.els.objective;
    if (!title) { o.classList.add('hidden'); return; }
    o.classList.remove('hidden');
    o.innerHTML = `<div class="ob-title">${title}</div>` + lines.map((l) => `<div class="ob-line ${l.done ? 'done' : ''}">${l.done ? '✔' : '•'} ${l.text}</div>`).join('');
  }

  setTutorial(step) {
    const t = this.els.tutorial;
    if (!step) { t.classList.add('hidden'); return; }
    t.classList.remove('hidden');
    $('.tu-step', t).textContent = step.title;
    $('.tu-text', t).innerHTML = step.text;
    $('.tu-keys', t).innerHTML = (step.keys || []).map((k) => `<span class="k">${k}</span>`).join(' ');
    $('.tu-prog', t).textContent = step.progress || '';
    t.classList.remove('bump'); void t.offsetWidth; t.classList.add('bump');
  }
  setTutorialProgress(text) { $('.tu-prog', this.els.tutorial).textContent = text; }
}
