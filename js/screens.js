// ---------------------------------------------------------------------------
// Overlay screens: deploy prompt, respawn, pause, results, settings, crates
// ---------------------------------------------------------------------------
import { $, $$, el, fmtNum, clamp, rand } from './utils.js';
import { VEHICLES, PLANES, TYPE_INFO, MEDALS, OPERATIONS, RANK_ROMAN, CAMOS, XP_FOR_LEVEL, vehicleList } from './data.js';
import { profile } from './save.js';
import { audio } from './audio.js';
import { SDK } from './sdk.js';
import { input } from './input.js';
import { ads } from './ads.js';

export class Screens {
  constructor(app) {
    this.app = app;
    this.root = $('#screens');
  }
  clear() { this.root.innerHTML = ''; ads.hideBanner('bottom'); }
  overlay(html, cls = '') {
    this.clear();
    const o = el('div', 'overlay', `<div class="panel ${cls}">${html}</div>`);
    this.root.appendChild(o);
    $$('button', o).forEach((b) => { b.addEventListener('mouseenter', () => audio.hover()); b.addEventListener('click', () => audio.click()); });
    return o;
  }
  modal(html, cls = 'modal') {
    const o = el('div', 'overlay', `<div class="panel ${cls}">${html}</div>`);
    o.style.zIndex = 40;
    this.root.appendChild(o);
    $$('button', o).forEach((b) => { b.addEventListener('mouseenter', () => audio.hover()); b.addEventListener('click', () => audio.click()); });
    return o;
  }

  // ------------------------------------------------------------ deploy prompt
  showDeploy(show, resume = false) {
    let d = $('#deploy');
    if (!show) { if (d) d.remove(); return; }
    if (d) { if (d.dataset.resume === String(resume)) return; d.remove(); }
    const k = (t) => `<span class="k">${t}</span>`;
    const main = resume ? 'CLICK TO RESUME' : this.app.isTouch ? 'TAP TO FIGHT!' : 'CLICK TO FIGHT!';
    const sub = this.app.isTouch ? '' : resume ? `Paused while the mouse is free · ${k('P')} pause menu`
      : `${k('WASD')} drive · ${k('Mouse')} aim · ${k('Click')} fire · ${k('Right-click')} zoom · ${k('P')} pause`;
    d = el('div', '', `<div class="dp-main">${main}</div>${sub ? `<div class="dp-sub">${sub}</div>` : ''}`);
    d.id = 'deploy'; d.dataset.resume = String(resume);
    document.body.appendChild(d);
  }

  // ------------------------------------------------------------ respawn
  showRespawn(b) {
    input.unlock();
    const avail = b.availableVehicles();
    const cards = b.lineup.map((id) => {
      const v = VEHICLES[id];
      const used = !avail.includes(id);
      return `<div class="vcard ${used ? 'used' : ''}" data-id="${id}"><span class="br">BR ${v.br.toFixed(1)}</span><img src="${this.app.thumb(id)}"><div class="vn">${v.name}</div><div class="vt">${TYPE_INFO[v.type].icon} ${TYPE_INFO[v.type].name}${used ? ' · USED' : ''}</div></div>`;
    }).join('');
    const canBackup = !b.backupUsed && avail.length === 0;
    const o = this.overlay(`
      <h2>CHOOSE YOUR NEXT VEHICLE</h2>
      <div class="sub">${avail.length ? 'Back into the fight, commander!' : 'Your lineup is exhausted.'}</div>
      <div class="veh-cards">${cards}</div>
      <div class="row">
        ${canBackup ? ads.btn('backup', 'BACKUP VEHICLE', 'gold') : ''}
        ${avail.length && !b.adAirGranted ? ads.btn('airstrike', '✈️ RESPAWN WITH A FREE AIR STRIKE', 'blue small') : ''}
        ${avail.length === 0 ? '<button class="btn" id="rsSpec">SPECTATE</button>' : ''}
        <button class="btn red small" id="rsLeave">LEAVE BATTLE</button>
      </div>`, 'respawn');
    $$('.vcard', o).forEach((c) => c.addEventListener('click', () => { if (c.classList.contains('used')) return; this.clear(); ads.hideAll(); b.respawn(c.dataset.id); this.app.relock(); }));
    ads.bind(o, {
      backup: () => { this.clear(); ads.hideAll(); b.respawn(b.lineup[0], true); this.app.relock(); },
      airstrike: (btn) => { b.freeStrikes.air++; b.adAirGranted = true; btn.textContent = '✔ FREE AIR STRIKE READY [E]'; audio.coin(); },
    });
    const sp = $('#rsSpec', o);
    if (sp) sp.addEventListener('click', () => { this.clear(); b.spectate(); this.spectateBar(b); });
    $('#rsLeave', o).addEventListener('click', () => this.confirmLeave(b));
  }
  spectateBar(b) {
    const d = el('div', '', `<div class="row" style="position:fixed;left:50%;bottom:18px;transform:translateX(-50%)"><button class="btn small" id="spNext">NEXT ALLY ▶</button><button class="btn red small" id="spLeave">LEAVE BATTLE</button></div>`);
    this.root.appendChild(d);
    $('#spNext', d).addEventListener('click', () => b.spectate());
    $('#spLeave', d).addEventListener('click', () => this.confirmLeave(b));
  }
  confirmLeave(b) {
    const m = this.modal(`<h2>LEAVE BATTLE?</h2><p>You'll keep a reduced share of the rewards you earned so far.</p><div class="row"><button class="btn" id="lvNo">STAY</button><button class="btn red" id="lvYes">LEAVE</button></div>`);
    $('#lvNo', m).addEventListener('click', () => m.remove());
    $('#lvYes', m).addEventListener('click', () => { m.remove(); this.app.leaveBattle(); });
  }

  // ------------------------------------------------------------ pause
  showPause() {
    const o = this.overlay(`
      <h2>PAUSED</h2>
      <button class="btn gold" id="psResume">RESUME</button>
      ${this.app.battle && this.app.battle.mode.skipAll ? '<button class="btn blue" id="psStep">NEXT TUTORIAL STEP ⏭</button><button class="btn blue" id="psSkip">SKIP WHOLE TUTORIAL</button>' : ''}
      ${this.app.battle && !this.app.battle.adArtyGranted && !this.app.battle.mode.noAbilities ? ads.btn('arty', '💣 FREE ARTILLERY STRIKE', 'gold') : ''}
      <button class="btn" id="psSettings">SETTINGS</button>
      <button class="btn" id="psControls">CONTROLS</button>
      <button class="btn red" id="psLeave">LEAVE BATTLE</button>`, 'pause');
    const sk = $('#psSkip', o);
    if (sk) sk.addEventListener('click', () => { this.app.resume(); this.app.battle.mode.skipAll(); });
    const st = $('#psStep', o);
    if (st) st.addEventListener('click', () => { this.app.battle.mode.skipStep(); this.app.resume(); });
    ads.bind(o, { arty: (btn) => { const bt = this.app.battle; bt.freeStrikes.arty++; bt.adArtyGranted = true; btn.textContent = '✔ FREE BARRAGE READY [Q]'; audio.coin(); } });
    $('#psResume', o).addEventListener('click', () => this.app.resume());
    $('#psSettings', o).addEventListener('click', () => this.showSettings());
    $('#psControls', o).addEventListener('click', () => this.showControls());
    $('#psLeave', o).addEventListener('click', () => this.app.battle && this.confirmLeave(this.app.battle));
  }
  showControls() {
    const rows = [
      ['W A S D', 'Drive'], ['Mouse', 'Aim turret / camera'], ['Left click', 'Fire (hold to auto-fire)'], ['Right click / Shift', 'Gunner sight'], ['Mouse wheel', 'Zoom'],
      ['1 2 3', 'Select shell type'], ['F', 'Repair / extinguish'], ['G', 'Smoke screen'], ['Q', 'Artillery strike'], ['E', 'Air strike (fly a plane)'], ['C (hold)', 'Free look'],
      ['Space', 'Brake / drop bombs (plane)'], ['Tab', 'Scoreboard'], ['H', 'Horn!'], ['J', 'Leave plane'], ['P', 'Pause'],
    ];
    const m = this.modal(`<h2>CONTROLS</h2><div class="ctl-grid">${rows.map(([k, v]) => `<div class="ctl"><span class="k">${k}</span><span>${v}</span></div>`).join('')}</div><div class="row" style="margin-top:12px"><button class="btn gold" id="ctOk">GOT IT</button></div>`);
    $('#ctOk', m).addEventListener('click', () => m.remove());
  }

  // ------------------------------------------------------------ settings
  showSettings() {
    const s = profile.d.settings;
    const m = this.modal(`<h2>SETTINGS</h2>
      <div class="setting"><span>Mouse sensitivity</span><input type="range" id="stSens" min="0.3" max="2.5" step="0.05" value="${s.sens}"></div>
      <div class="setting"><span>Invert Y axis</span><input type="checkbox" id="stInv" ${s.invertY ? 'checked' : ''}></div>
      <div class="setting"><span>Sound volume</span><input type="range" id="stVol" min="0" max="1" step="0.05" value="${s.vol}"></div>
      <div class="setting"><span>Music volume</span><input type="range" id="stMus" min="0" max="1" step="0.05" value="${s.music}"></div>
      <div class="setting"><span>Interface size</span><select id="stUi"><option value="small">Small</option><option value="normal">Normal</option><option value="large">Large</option></select></div>
      <div class="setting"><span>Graphics quality</span><select id="stQ"><option value="auto">Auto</option><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></div>
      <div class="setting"><span>Show FPS</span><input type="checkbox" id="stFps" ${s.fps ? 'checked' : ''}></div>
      <div class="row" style="margin-top:14px"><button class="btn red small" id="stReset">RESET PROGRESS</button><button class="btn gold" id="stOk">DONE</button></div>
      <p style="font-size:11px">Quality changes apply from the next battle.</p>`);
    $('#stQ', m).value = s.quality;
    $('#stUi', m).value = s.uiSize || 'normal';
    const apply = () => {
      s.sens = parseFloat($('#stSens', m).value); s.invertY = $('#stInv', m).checked;
      s.vol = parseFloat($('#stVol', m).value); s.music = parseFloat($('#stMus', m).value);
      s.quality = $('#stQ', m).value; s.fps = $('#stFps', m).checked;
      s.uiSize = $('#stUi', m).value; this.app.resize();
      audio.setVolume(s.vol); audio.setMusicVolume(s.music);
      if (this.app.battle) { this.app.battle.camCtl.sens = s.sens; this.app.battle.camCtl.invertY = s.invertY; }
      this.app.fpsEl.style.display = s.fps ? '' : 'none';
      profile.save();
    };
    $$('input,select', m).forEach((i) => i.addEventListener('input', apply));
    $('#stOk', m).addEventListener('click', () => { apply(); m.remove(); });
    $('#stReset', m).addEventListener('click', () => {
      const c = this.modal(`<h2>RESET EVERYTHING?</h2><p>All vehicles, currencies and progress will be lost.</p><div class="row"><button class="btn" id="rsN">CANCEL</button><button class="btn red" id="rsY">RESET</button></div>`);
      $('#rsN', c).addEventListener('click', () => c.remove());
      $('#rsY', c).addEventListener('click', () => { profile.reset(); location.reload(); });
    });
  }

  // ------------------------------------------------------------ results
  showResults(res, onContinue) {
    const d = profile.d;
    const op = res.opId ? OPERATIONS.find((o) => o.id === res.opId) : null;
    const st = res.stats;
    const medals = Object.entries(st.medals).map(([id, n]) => `<span class="rm">${MEDALS[id].icon} ${MEDALS[id].name}${n > 1 ? ' ×' + n : ''}</span>`).join('');
    const stars = op ? `<div class="res-stars">${[1, 2, 3].map((i) => `<span class="${i <= res.stars ? 'on' : ''}" style="animation-delay:${0.4 + i * 0.25}s">★</span>`).join('')}</div>` : '';
    const opNote = op && res.firstClear ? `<div class="lvlup note-gold">FIRST CLEAR: +${fmtNum(op.reward.cr)} CR · +${fmtNum(op.reward.rp)} RP${op.reward.unlock ? ' · ' + VEHICLES[op.reward.unlock].name.toUpperCase() + ' UNLOCKED!' : ''}</div>` : '';
    const next = profile.nextResearch(this.app.nation());
    const nextHtml = next ? `<div class="res-next"><b>Next:</b> ${next.name} <small>(${TYPE_INFO[next.type].name}, Rank ${RANK_ROMAN[next.rank]})</small><div class="bar"><div id="resNextBar"></div></div><small id="resNextTxt"></small></div>` : '';
    const ups = res.levelUps || [];
    const o = this.overlay(`
      <div class="res-cols">
        <div class="res-left">
          <div class="res-banner ${res.win ? 'win' : 'lose'}">${res.left ? 'RETREAT' : res.win ? 'VICTORY!' : 'DEFEAT'}</div>
          <div class="res-reason">${op ? op.name + ' · ' : ''}${res.map} · ${res.reason || ''}</div>
          ${stars}
          <div class="res-grid">
            <div class="res-stat"><b>${st.kills}</b><small>Kills</small></div>
            <div class="res-stat"><b>${st.assists}</b><small>Assists</small></div>
            <div class="res-stat"><b>${st.caps}</b><small>Captures</small></div>
            <div class="res-stat"><b>${st.score}</b><small>Score</small></div>
          </div>
          <div class="res-mini">🎯 ${st.hits} hits · 💥 ${st.crits} crits · ✈ ${st.planeKills} aircraft · ${res.waves ? `🌊 ${res.waves} waves` : `🛡 ${st.bounces} bounced`}</div>
          ${medals ? `<div class="res-medals">${medals}</div>` : ''}
        </div>
        <div class="res-right">
          <div class="res-rewards">
            <div class="reward cr"><b id="rwCr">0</b><small>Credits</small></div>
            <div class="reward rp"><b id="rwRp">0</b><small>Research${res.booster ? ' x2' : ''}</small></div>
            <div class="reward xp"><b id="rwXp">0</b><small>XP</small></div>
          </div>
          ${opNote}
          ${res.crateEarned ? '<div class="lvlup note-crate">📦 +1 SUPPLY CRATE!</div>' : ''}
          ${ups.map((u) => `<div class="lvlup">⭐ LEVEL ${u.level}! +${fmtNum(u.cr)} CR · +${fmtNum(u.rp)} RP${u.crate ? ' · +📦' : ''}</div>`).join('')}
          ${nextHtml}
          <div class="row res-btns">
            ${ads.btn('double', 'DOUBLE REWARDS', 'gold')}
            <button class="btn green" id="rsCont">CONTINUE ▶</button>
          </div>
        </div>
      </div>`, 'results');
    // count up
    const count = (id, to, dur = 1200) => {
      const e = $('#' + id, o); const t0 = performance.now();
      const step = () => { const k = clamp((performance.now() - t0) / dur, 0, 1); e.textContent = '+' + fmtNum(to * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(step); };
      step();
    };
    setTimeout(() => { count('rwCr', res.credits); count('rwRp', res.rp); count('rwXp', res.xp); audio.coin(); }, 400);
    const tickT = setInterval(() => audio.tick(), 70); setTimeout(() => clearInterval(tickT), 1500);
    if (res.win) { this.confetti(); if (ups.length) setTimeout(() => audio.levelUp(), 1600); }
    if (next) setTimeout(() => {
      const bar = $('#resNextBar', o); if (!bar) return;
      const pct = clamp(d.rp / next.cost.rp * 100, 0, 100);
      bar.style.width = pct + '%';
      $('#resNextTxt', o).textContent = d.rp >= next.cost.rp ? `Ready to research! (${fmtNum(next.cost.rp)} RP)` : `${fmtNum(d.rp)} / ${fmtNum(next.cost.rp)} RP`;
    }, 600);
    ads.bind(o, { double: (btn) => {
      profile.addCredits(res.credits); profile.addRP(res.rp);
      res.credits *= 2; res.rp *= 2;
      count('rwCr', res.credits, 700); count('rwRp', res.rp, 700); audio.levelUp();
      btn.textContent = 'DOUBLED!';
    } });
    ads.showBanner('bottom');
    $('#rsCont', o).addEventListener('click', () => { ads.hideBanner('bottom'); onContinue(); });
  }

  confetti() {
    const c = document.createElement('canvas');
    c.id = 'confetti'; c.width = innerWidth; c.height = innerHeight;
    document.body.appendChild(c);
    const g = c.getContext('2d');
    const cols = ['#ffd34d', '#ff9f2e', '#3fa9ff', '#5dd66b', '#ff4a3d', '#f7f1e3'];
    const P = Array.from({ length: 160 }, () => ({ x: Math.random() * c.width, y: -20 - Math.random() * c.height * 0.5, vx: rand(-2, 2), vy: rand(2, 6), r: rand(0, 6), vr: rand(-0.2, 0.2), s: rand(6, 12), c: cols[Math.floor(Math.random() * cols.length)] }));
    const t0 = performance.now();
    const step = () => {
      g.clearRect(0, 0, c.width, c.height);
      for (const p of P) { p.x += p.vx; p.y += p.vy; p.vy += 0.05; p.r += p.vr; g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.fillStyle = p.c; g.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); g.restore(); }
      if (performance.now() - t0 < 4500) requestAnimationFrame(step); else c.remove();
    };
    step();
  }

  // ------------------------------------------------------------ crate
  openCrate(onDone) {
    const d = profile.d;
    if (d.crates <= 0) return;
    d.crates--;
    const roll = Math.random();
    let reward;
    if (roll < 0.38) reward = { cr: Math.round(rand(1500, 4500) * (1 + d.level * 0.05) / 100) * 100, label: '' };
    else if (roll < 0.72) reward = { rp: Math.round(rand(1000, 3200) * (1 + d.level * 0.05) / 100) * 100 };
    else if (roll < 0.9) reward = { booster: 3 };
    else {
      const locked = Object.keys(CAMOS).filter((k) => CAMOS[k].cost > 0 && k !== 'gold');
      reward = { camo: locked[Math.floor(Math.random() * locked.length)] };
    }
    const m = this.modal(`<h2>SUPPLY CRATE</h2><div class="crate-stage" id="crStage"><div class="crate">📦</div></div><div class="row" id="crRow" style="visibility:hidden">${ads.btn('crate2', 'DOUBLE IT!', 'blue')}<button class="btn gold" id="crOk">AWESOME!</button></div>`);
    const tick = setInterval(() => audio.tick(), 90);
    setTimeout(() => {
      clearInterval(tick);
      let txt = '';
      if (reward.cr) { profile.addCredits(reward.cr); txt = `<span style="color:var(--gold)">+${fmtNum(reward.cr)} CR</span>`; }
      if (reward.rp) { profile.addRP(reward.rp); txt = `<span style="color:#6fc8ff">+${fmtNum(reward.rp)} RP</span>`; }
      if (reward.booster) { d.booster += reward.booster; txt = `<span style="color:#c77dff">RP BOOST x2</span><div style="font-size:16px;font-family:var(--body)">for ${reward.booster} battles</div>`; }
      if (reward.camo) {
        // grant camo on the currently displayed vehicle
        const id = this.app.hangar ? this.app.hangar.sel : null;
        const o = id && d.owned[id];
        if (o) { o.camos[reward.camo] = true; txt = `<span style="color:#ff7eb6">${CAMOS[reward.camo].name.toUpperCase()}</span><div style="font-size:16px;font-family:var(--body)">camo for ${VEHICLES[id].name}</div>`; }
        else { profile.addCredits(3000); txt = '<span style="color:var(--gold)">+3,000 CR</span>'; }
      }
      profile.save();
      $('#crStage', m).innerHTML = `<div class="burst"></div><div class="crate-reward">${txt}</div>`;
      audio.levelUp();
      $('#crRow', m).style.visibility = 'visible';
    }, 1500);
    ads.bind(m, { crate2: (btn) => {
      if (reward.cr) profile.addCredits(reward.cr);
      else if (reward.rp) profile.addRP(reward.rp);
      else if (reward.booster) d.booster += reward.booster;
      else profile.addCredits(3000);
      btn.textContent = '✔ DOUBLED!'; audio.levelUp();
    } });
    $('#crOk', m).addEventListener('click', () => { m.remove(); onDone && onDone(); });
  }

  // Supply depot: free rewards for watching an ad
  supplyDepot(onDone) {
    const d = profile.d;
    const amt = ads.depotAmounts();
    const card = (icon, title, sub, btn) => `<div class="offer"><div class="of-ic">${icon}</div><b>${title}</b><small>${sub}</small>${btn}</div>`;
    const m = this.modal(`<h2>🎁 SUPPLY DEPOT</h2><p>Watch a short ad to grab free supplies. Offers refill over time.</p>
      <div class="offers">
        ${card('🪙', `+${fmtNum(amt.cr)} CR`, 'Credits to buy tanks', ads.btn('credits', 'GET'))}
        ${card('🔬', `+${fmtNum(amt.rp)} RP`, 'Research points', ads.btn('rp', 'GET'))}
        ${card('⚡', 'x2 RP BOOST', 'For your next 3 battles', ads.btn('booster', 'GET'))}
        ${card('📦', 'SUPPLY CRATE', 'Credits, RP, boosts or camo', ads.btn('crate', 'GET'))}
      </div>
      <div class="row" style="margin-top:12px"><button class="btn" id="dpClose">CLOSE</button></div>`);
    $('#dpClose', m).addEventListener('click', () => { m.remove(); onDone && onDone(); });
    const done = (btn, txt) => { btn.textContent = txt; audio.levelUp(); };
    ads.bind(m, {
      credits: (b) => { profile.addCredits(amt.cr); done(b, '✔ ADDED'); },
      rp: (b) => { profile.addRP(amt.rp); done(b, '✔ ADDED'); },
      booster: (b) => { d.booster += 3; done(b, '✔ ACTIVE'); },
      crate: () => { d.crates++; m.remove(); this.openCrate(onDone); },
    });
  }

  loginReward(onDone) {
    const d = profile.d;
    const day = d.login.streak;
    const cr = 1000 + Math.min(day, 7) * 500;
    const crate = day % 3 === 0 ? 1 : 0;
    const days = [1, 2, 3, 4, 5, 6, 7].map((i) => `<div style="flex:1;padding:6px;border-radius:10px;border:3px solid var(--ink);background:${i <= Math.min(day, 7) ? 'rgba(255,211,77,0.3)' : 'rgba(0,0,0,0.3)'}"><small>DAY ${i}</small><div style="font-family:var(--head);color:var(--gold)">${fmtNum(1000 + i * 500)}</div></div>`).join('');
    const m = this.modal(`<h2>DAILY SUPPLY DROP</h2><p>Login streak: <b style="color:var(--gold)">${day} day${day > 1 ? 's' : ''}</b></p><div class="row" style="flex-wrap:nowrap;gap:4px">${days}</div><div class="crate-reward" style="margin:12px 0;color:var(--gold)">+${fmtNum(cr)} CR${crate ? ' +📦' : ''}</div><div class="row">${ads.btn('login2', `CLAIM x2 (+${fmtNum(cr * 2)})`, 'blue')}<button class="btn gold" id="lgOk">CLAIM</button></div>`);
    const claim = (mult) => {
      profile.addCredits(cr * mult); d.crates += crate; d.login.pending = false; profile.save();
      audio.coin(); m.remove(); onDone && onDone();
    };
    $('#lgOk', m).addEventListener('click', () => claim(1));
    ads.bind(m, { login2: () => claim(2) });
  }
}
