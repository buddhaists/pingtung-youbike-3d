// 資訊面板：站點看板、騎乘規劃與借還車模擬、儀表板、學習內容
import { LEARN, CO2_PER_KM, SUBSIDY_END, CHAPTERS } from './content.js';
import { fare } from './fare.js';
import { Actors } from './actors.js';
import { pairs } from './util.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const COL = { ok: '#0b8f86', low: '#e0a100', none: '#cf3b2e', off: '#7b8084' };
const TABS = ['stations', 'ride', 'dash', 'learn'];

export class Panels {
  constructor(app) {
    this.app = app; this.tab = 'stations';
    const today = new Date(Date.now() + 288e5).toISOString().slice(0, 10); // 台灣時間
    this.plan = { from: app.byId('501401013'), to: app.byId('501401047'), ebike: false, pay: 'card', tpass: false, subsidy: today <= SUBSIDY_END, route: null };
    this.learnTab = 'know'; this.quizI = 0; this.quizOk = 0; this.phase = 'idle';
    this.buildStations(); this.buildRide(); this.buildDash(); this.buildLearn();
    for (const t of TABS) $(`#tab-${t}`).onclick = () => { app.sound.play('tap'); this.show(t); };
    $('#sheet nav').onkeydown = (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d || e.target.role !== 'tab') return; const t = TABS[(TABS.indexOf(this.tab) + d + 4) % 4]; this.show(t); $(`#tab-${t}`).focus(); };
    $('#sheet-close').onclick = () => this.close();
  }
  open(t) { $('#sheet').dataset.open = true; document.body.dataset.sheet = 1; this.show(t || this.tab); }
  close() { $('#sheet').dataset.open = false; document.body.dataset.sheet = 0; }
  show(t) {
    this.tab = t;
    for (const k of TABS) { const on = k === t; $(`#tab-${k}`).setAttribute('aria-selected', on); $(`#tab-${k}`).tabIndex = on ? 0 : -1; $(`#p-${k}`).hidden = !on; }
    $('.panels').scrollTop = 0;
    if (t === 'dash') this.refreshDash(); if (t === 'ride' && !this.plan.route) this.planRoute();
  }

  // ---------- 站點 ----------
  buildStations() {
    $('#p-stations').innerHTML = `<div id="st-card"></div>
      <div class="search"><label class="sr" for="q">搜尋站點</label><input id="q" type="search" placeholder="搜尋站名或路名" autocomplete="off"></div>
      <div class="key note"><span style="--c:${COL.ok}">車輛充足</span><span style="--c:${COL.low}">剩 1–3 輛</span><span style="--c:${COL.none}">無車可借</span></div>
      <ul class="list" id="st-list"></ul>`;
    $('#q').oninput = () => this.refreshStations();
  }
  refreshStations(scroll) {
    const s = this.app.selected, live = this.app.live, q = $('#q').value.trim().toLowerCase();
    if (s) {
      $('#st-card').innerHTML = `<div class="plateboard"><header><b>${esc(s.name)}</b><small>${esc(s.addr)}</small></header>
        <dl><div><dt>2.0 可借</dt><dd class="y">${s.yb2}</dd></div><div><dt>2.0E 可借</dt><dd class="o">${s.eyb}</dd></div><div><dt>可還空位</dt><dd class="t">${s.empty}</dd></div></dl>
        <footer>車柱 ${s.total}　${s.lat.toFixed(5)}, ${s.lng.toFixed(5)}<br><span class="status" data-live="${live.state}" style="color:inherit">${live.label}</span></footer></div>
        <div class="row"><button class="primary" id="st-fly">飛往站點</button><button id="st-from">設為起點</button><button id="st-to">設為終點</button></div>`;
      $('#st-fly').onclick = () => { this.app.gotoStation(s); if (innerWidth <= 820) this.close(); };
      $('#st-from').onclick = () => this.planFrom(s); $('#st-to').onclick = () => { this.plan.to = s; this.replan(); this.open('ride'); };
      if (scroll) $('.panels').scrollTop = 0;
    }
    const rows = this.app.stations.filter((v) => !q || (v.name + v.addr).toLowerCase().includes(q));
    $('#st-list').innerHTML = rows.map((v) => `<li><button data-id="${v.id}"><i class="dot" style="--c:${COL[Actors.level(v)]}"></i><span class="nm">${esc(v.name)}</span><span class="ct"><b>${v.yb2 + v.eyb}</b> / ${v.total}</span></button></li>`).join('') || '<li class="note">找不到符合的站點，試試路名或公園名稱。</li>';
    $('#st-list').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; this.app.sound.play('tap'); this.app.gotoStation(this.app.byId(b.dataset.id)); $('.panels').scrollTop = 0; if (innerWidth <= 820) this.close(); };
  }

  // ---------- 騎乘 ----------
  buildRide() {
    const opts = this.app.stations.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
    $('#p-ride').innerHTML = `<h2>規劃一趟騎乘</h2>
      <div style="margin-top:10px" class="field"><label for="r-from">起點</label><select id="r-from">${opts}</select></div>
      <div class="field"><label for="r-to">終點</label><select id="r-to">${opts}</select></div>
      <div class="seg" id="r-type" role="group" aria-label="車種"><button data-v="0">2.0 一般車</button><button data-v="1">2.0E 電輔車</button></div>
      <label class="check"><input type="checkbox" id="r-tpass"> 使用 TPASS 月票</label>
      <label class="check"><input type="checkbox" id="r-sub"> 套用縣府 2.0 前 30 分鐘補助</label>
      <p class="note">補助已公告至 2026 年底，續辦與否以屏東縣政府公告為準。</p>
      <canvas class="map" id="r-map" width="680" height="510" role="img" aria-label="站點路線圖"></canvas>
      <dl class="sum" id="r-sum"></dl>
      <div id="r-machine"></div>
      <h3>路線指引</h3><ol class="steps" id="r-steps"></ol>
      <p class="note" style="margin-top:10px">路線依開放街圖道路計算，未納入單行道與即時路況，實際騎乘請遵守現場標誌。時間以一般車時速 12 公里、電輔車 15 公里估算。</p>`;
    $('#r-from').onchange = (e) => { this.plan.from = this.app.byId(e.target.value); this.replan(); }; $('#r-to').onchange = (e) => { this.plan.to = this.app.byId(e.target.value); this.replan(); };
    $('#r-type').onclick = (e) => { const b = e.target.closest('button'); if (b) { this.plan.ebike = b.dataset.v === '1'; this.replan(true); } };
    $('#r-tpass').onchange = (e) => { this.plan.tpass = e.target.checked; this.syncSum(); }; $('#r-sub').onchange = (e) => { this.plan.subsidy = e.target.checked; this.syncSum(); };
    this.syncForm(); this.machine();
  }
  planFrom(s, dock) { if (this.app.ride) return; this.plan.from = s; if (this.plan.to === s) this.plan.to = this.app.byId(s.id === '501401013' ? '501401047' : '501401013'); if (dock?.bike) this.plan.ebike = dock.bike === 2; this.dock = dock || null; this.replan(); this.open('ride'); }
  syncForm() { const p = this.plan; $('#r-from').value = p.from.id; $('#r-to').value = p.to.id; $('#r-tpass').checked = p.tpass; $('#r-sub').checked = p.subsidy; $('#r-type').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', (b.dataset.v === '1') === p.ebike)); }
  replan(keep) { this.phase = 'idle'; this.syncForm(); if (!keep) this.planRoute(); else this.syncSum(); this.machine(); }
  planRoute() {
    const p = this.plan, A = p.from, B = p.to;
    p.route = A === B ? null : this.app.router.route({ x: A.cx - A.nx * 3, z: A.cz - A.nz * 3 }, { x: B.cx - B.nx * 3, z: B.cz - B.nz * 3 });
    this.app.actors.showRoute(p.route); this.base = null; this.syncSum();
    $('#r-steps').innerHTML = p.route ? p.route.steps.map((s) => `<li>${esc(s.name)}<span>${s.d < 1000 ? `${Math.round(s.d / 10) * 10} m` : `${(s.d / 1000).toFixed(1)} km`}</span></li>`).join('') : '<li>請選擇不同的起點與終點。</li>';
  }
  minutes() { return this.plan.route ? (this.plan.route.length / 1000 / (this.plan.ebike ? 15 : 12)) * 60 : 0; }
  syncSum() {
    const r = this.plan.route, km = r ? r.length / 1000 : 0, m = this.minutes();
    $('#r-sum').innerHTML = [['距離', km.toFixed(1), 'km'], ['時間', Math.max(r ? 1 : 0, Math.round(m)), '分'], ['車資', r ? fare(m, this.plan) : 0, '元'], ['減碳', Math.round(km * CO2_PER_KM * 1000), 'g']].map(([a, b, c]) => `<div><dt>${a}</dt><dd>${b} <small>${c}</small></dd></div>`).join('');
  }
  // 站點路線圖
  drawMap() {
    const cv = $('#r-map'), c = cv.getContext('2d'), W = cv.width, H = cv.height, r = this.plan.route, night = document.body.dataset.night;
    if (!this.base || this.baseN !== night) {
      this.baseN = night;
      let x0 = -1300, x1 = 1900, z0 = -1500, z1 = 1700;
      if (r) { x0 = z0 = 1e9; x1 = z1 = -1e9; for (const [x, z] of r.pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); } }
      const pad = 0.16, k = Math.min((W * (1 - pad)) / Math.max(500, x1 - x0), (H * (1 - pad)) / Math.max(400, z1 - z0)), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      this.proj = (x, z) => [(x - cx) * k + W / 2, (z - cz) * k + H / 2];
      const b = this.base = document.createElement('canvas'); b.width = W; b.height = H; const g = b.getContext('2d'), dark = night === '1', city = this.app.city;
      g.fillStyle = dark ? '#1b2b28' : '#ece9dc'; g.fillRect(0, 0, W, H); g.lineJoin = g.lineCap = 'round';
      const trace = (f, close) => { g.beginPath(); pairs(f).forEach((p, i) => { const q = this.proj(p[0], p[1]); i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); }); if (close) g.closePath(); };
      g.fillStyle = dark ? '#28473a' : '#c5d9a6'; for (const [, f] of city.parks) { trace(f, true); g.fill(); }
      g.strokeStyle = g.fillStyle = dark ? '#2c5a68' : '#9ccbd3'; for (const [w, , f] of city.rivers) { g.lineWidth = Math.max(1.5, w * k); trace(f); g.stroke(); } for (const [, f] of city.water) { trace(f, true); g.fill(); }
      for (const [cls, w, , , f] of city.roads) { g.strokeStyle = dark ? (cls < 3 ? '#5b7069' : '#3a4d47') : cls < 3 ? '#fff' : '#fbfaf5'; g.lineWidth = Math.max(cls < 3 ? 2.2 : 0.9, w * k); trace(f); g.stroke(); }
      g.strokeStyle = dark ? '#93a39c' : '#6c756f'; g.lineWidth = 2; g.setLineDash([7, 4]); for (const f of city.rail) { trace(f); g.stroke(); } g.setLineDash([]);
      if (r) { g.beginPath(); r.pts.forEach((p, i) => { const q = this.proj(p[0], p[1]); i ? g.lineTo(...q) : g.moveTo(...q); }); g.lineWidth = 12; g.strokeStyle = dark ? '#0c1a18' : '#17403a'; g.stroke(); g.lineWidth = 6; g.strokeStyle = '#ffc81e'; g.stroke(); }
    }
    c.drawImage(this.base, 0, 0);
    for (const s of this.app.stations) { const [x, y] = this.proj(s.cx, s.cz); c.fillStyle = COL[Actors.level(s)]; c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.arc(x, y, 5.5, 0, 7); c.fill(); c.stroke(); }
    c.font = '700 21px "Microsoft JhengHei","PingFang TC","Noto Sans TC",sans-serif'; c.textBaseline = 'middle';
    for (const [s, l] of [[this.plan.from, '起'], [this.plan.to, '終']]) { const [x, y] = this.proj(s.cx, s.cz); c.fillStyle = '#17241f'; c.beginPath(); c.arc(x, y, 16, 0, 7); c.fill(); c.fillStyle = '#ffc81e'; c.textAlign = 'center'; c.fillText(l, x, y + 1); }
    const h = this.app.actors.hero; if (h) { const [x, y] = this.proj(h.x, h.z); c.fillStyle = '#e8641a'; c.strokeStyle = '#fff'; c.lineWidth = 4; c.beginPath(); c.arc(x, y, 11, 0, 7); c.fill(); c.stroke(); }
  }
  tick() { if (this.tab === 'ride' && $('#sheet').dataset.open === 'true') this.drawMap(); if (this.tab === 'dash' && this.app.n % 60 === 0) this.dashFlight(); }

  // ---------- 車機模擬 ----------
  resetMachine() { this.phase = 'idle'; if (this.dock) { this.app.actors.refreshDocks(); this.dock = null; } this.machine(); }
  machine() {
    const p = this.plan, A = this.app, S = A.sound, e = p.ebike, el = $('#r-machine'), avail = e ? p.from.eyb : p.from.yb2;
    const bal = 200, cost = this.last ? this.last.cost : 0;
    const V = {
      idle: { led: '#35e07c', state: '車輛可借', t: '待機中', s: avail ? '請選擇借車方式' : `此站目前沒有 ${e ? '2.0E' : '2.0'}，仍可體驗模擬流程`, b: [['啟動靠卡', () => { p.pay = 'card'; S.play('wake'); go('tap'); }, 1], ['啟動掃碼', () => { p.pay = 'scan'; S.play('wake'); go('scan'); }]] },
      tap: { led: '#ffc81e', state: '等待感應', t: '請靠卡', s: '將電子票證置於感應區', b: [['感應票卡', () => { S.play('ok'); go('take'); }, 1], ['使用未註冊卡片', () => { S.play('fail'); go('bad'); }]] },
      bad: { led: '#ff5a4a', state: '借車失敗', t: '卡片未註冊', s: '請先加入會員並登錄票證，或改用掃碼', b: [['重新操作', () => { S.play('tap'); go('idle'); }, 1]] },
      scan: { led: '#ffc81e', state: '等待掃碼', t: '請掃描 QR 碼', s: '強光下可改輸入驗證碼解鎖', b: [['掃描解鎖', () => { S.play('ok'); go('take'); }, 1], ['輸入驗證碼', () => { S.play('ok'); go('take'); }]] },
      take: { led: '#35e07c', state: '已解鎖', t: '請取車', s: '雙手握住把手，往後拉出', b: [['拉出車輛，出發', () => this.depart(), 1]] },
      riding: { led: '#dfeaff', state: '騎乘中', t: '騎乘中', s: `前往 ${esc(p.to.name)}`, b: [] },
      dock: { led: '#ffc81e', state: '尚未入柱', t: '抵達站點', s: '車輪對準導引槽，將車鎖插入卡槽', b: [['推入車柱', () => { S.play('lock'); this.setReturn('#ffc81e'); if (p.pay === 'scan') { S.play('ok'); this.setReturn('#35e07c'); go('done'); } else go('retap'); }, 1]] },
      retap: { led: '#ffc81e', state: '還車尚未完成', t: '還車成功請靠卡', s: '使用借車的同一張卡片感應', b: [['感應同一張卡', () => { S.play('ok'); this.setReturn('#35e07c'); go('done'); }, 1], ['直接離開', () => { S.play('fail'); go('forgot'); }]] },
      forgot: { led: '#ff5a4a', state: '未完成扣款', t: '尚未扣款', s: '這筆費用會在下次租借時補扣。請靠卡並確認畫面再離開', b: [['回去靠卡', () => { S.play('tap'); go('retap'); }, 1]] },
      done: { led: '#35e07c', state: '還車完成', t: p.pay === 'scan' ? '還車成功' : `扣款金額 ${cost} 元`, s: p.pay === 'scan' ? `費用 ${cost} 元，請至 App 確認紀錄` : `卡片餘額 ${bal - cost} 元`, b: [['再騎一趟', () => { S.play('tap'); p.from = p.to; p.to = A.byId(p.from.id === '501401013' ? '501401047' : '501401013'); A.actors.refreshDocks(); this.replan(); }, 1], ['看統計', () => this.open('dash')]] },
    };
    const go = (n) => { this.phase = n; this.machine(); };
    const v = V[this.phase];
    el.innerHTML = `<div class="machine" style="--led:${v.led}"><div class="solar" title="車載太陽能板"></div><div class="lcd" role="status"><b>${v.t}</b><span>${v.s}</span></div><div class="leds"><i></i>${v.state}</div><div class="row"></div></div><p class="note" style="margin-top:6px">畫面文字依官方借還步驟；燈號顏色為教學示意，票卡餘額為模擬值。</p>`;
    v.b.forEach(([t, fn, pr]) => { const b = document.createElement('button'); b.textContent = t; if (pr) b.className = 'primary'; b.onclick = fn; el.querySelector('.row').append(b); });
  }
  depart() {
    const p = this.plan, A = this.app;
    if (!p.route) { A.toast('請選擇不同的起點與終點。'); return; }
    const d = this.dock?.s === p.from && this.dock.bike ? this.dock : p.from.docks.find((k) => k.bike === (p.ebike ? 2 : 1));
    A.sound.play('lock'); if (d) A.actors.setDock(d, 0, '#dfeaff'); this.dock = d || null;
    this.phase = 'riding'; this.machine(); A.startRide(p.route, { ebike: p.ebike });
  }
  setReturn(led) { if (this.retDock) this.app.actors.setDock(this.retDock, this.plan.ebike ? 2 : 1, led); }
  arrived(ride, min) {
    const p = this.plan; this.last = { cost: fare(min, p) }; this.dock = null;
    this.retDock = p.to.docks.find((k) => !k.bike) || p.to.docks[0]; this.phase = 'dock';
    this.app.gotoStation(p.to); this.machine(); this.open('ride');
    requestAnimationFrame(() => $('#r-machine').scrollIntoView({ block: 'center' }));
  }

  // ---------- 儀表板 ----------
  buildDash() {
    $('#p-dash').innerHTML = `<h2>城市車況</h2><p class="status" id="d-status"></p><div id="d-city"></div>
      <h3>可借車輛最多的站點</h3><div class="bars" id="d-top"></div>
      <h3>我的騎乘與減碳</h3><dl class="big" id="d-me"></dl><h3>最近幾趟距離（公里）</h3><div class="trips" id="d-trips"></div>
      <p class="note" style="margin-top:8px">減碳量依 YouBike 官方公布「每次平均 1.709 公里、減少 0.178 kgCO₂e」換算，每公里約 104 公克，為估計值。</p>
      <h3>飛行紀錄</h3><dl class="big" id="d-fly"></dl><div class="row" style="margin-top:14px"><button id="d-clear">清除我的紀錄</button></div>`;
    $('#d-clear').onclick = () => { const s = this.app.stats; s.trips = []; s.km = s.min = 0; this.app.store.set('stats', s); this.refreshDash(); this.app.toast('已清除這台裝置上的騎乘紀錄。'); };
  }
  refreshDash() {
    const st = this.app.stations, sum = (k) => st.reduce((a, s) => a + s[k], 0), y = sum('yb2'), e = sum('eyb'), m = sum('empty'), zero = st.filter((s) => !(s.yb2 + s.eyb)).length, me = this.app.stats;
    const d = $('#d-status'); d.textContent = this.app.live.label; d.dataset.live = this.app.live.state;
    $('#d-city').innerHTML = `<dl class="big"><div><dt>可借車輛</dt><dd>${y + e} <small>輛</small></dd></div><div><dt>可還空位</dt><dd>${m} <small>格</small></dd></div></dl>
      <div class="stack" role="img" aria-label="一般車 ${y} 輛、電輔車 ${e} 輛、空位 ${m} 格"><i style="flex:${y};background:#e0a100"></i><i style="flex:${e};background:#d85a14"></i><i style="flex:${m};background:var(--line)"></i></div>
      <div class="key"><span style="--c:#e0a100">2.0 一般車 ${y}</span><span style="--c:#d85a14">2.0E 電輔車 ${e}</span><span style="--c:var(--line)">空位 ${m}</span></div><p class="note" style="margin-top:6px">${st.length} 站中有 ${zero} 站目前無車可借。</p>`;
    const top = [...st].sort((a, b) => b.yb2 + b.eyb - a.yb2 - a.eyb).slice(0, 7), mx = Math.max(1, top[0].yb2 + top[0].eyb);
    $('#d-top').innerHTML = top.map((s) => `<span title="${esc(s.name)}">${esc(s.name)}</span><i style="width:${((s.yb2 + s.eyb) / mx) * 100}%"></i><b>${s.yb2 + s.eyb}</b>`).join('');
    const co = me.km * CO2_PER_KM;
    $('#d-me').innerHTML = `<div><dt>累計距離</dt><dd>${me.km.toFixed(1)} <small>km</small></dd></div><div><dt>累計減碳</dt><dd>${co < 1 ? Math.round(co * 1000) : co.toFixed(2)} <small>${co < 1 ? 'g' : 'kg'}</small></dd></div><div><dt>騎乘次數</dt><dd>${me.trips.length} <small>趟</small></dd></div><div><dt>騎乘時間</dt><dd>${Math.round(me.min)} <small>分</small></dd></div>`;
    const tr = me.trips.slice(-7), tm = Math.max(0.5, ...tr.map((t) => t.km));
    $('#d-trips').innerHTML = tr.length ? tr.map((t) => `<div title="${t.km} 公里，${t.min} 分鐘">${t.km.toFixed(1)}<i style="height:${(t.km / tm) * 78}%"></i></div>`).join('') : '<p class="note">完成一趟模擬騎乘後，紀錄會出現在這裡。</p>';
    this.dashFlight();
  }
  dashFlight() { $('#d-fly').innerHTML = `<div><dt>本次飛行</dt><dd>${(this.app.flown / 1000).toFixed(1)} <small>km</small></dd></div><div><dt>到訪章節</dt><dd>${this.app.visited.size} <small>/ ${CHAPTERS.length}</small></dd></div>`; }

  // ---------- 學習 ----------
  buildLearn() {
    $('#p-learn').innerHTML = `<div class="seg" id="l-seg" role="group" aria-label="學習主題"><button data-v="know">認知</button><button data-v="believe">信念</button><button data-v="act">行動</button><button data-v="quiz">測驗</button></div><div id="l-body"></div>`;
    $('#l-seg').onclick = (e) => { const b = e.target.closest('button'); if (b) { this.learnTab = b.dataset.v; this.app.sound.play('tap'); this.renderLearn(); } };
    this.renderLearn();
  }
  renderLearn() {
    $('#l-seg').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === this.learnTab));
    const L = LEARN, tbl = (r) => `<table class="tbl"><thead><tr>${r[0].map((c) => `<th scope="col">${c}</th>`).join('')}</tr></thead><tbody>${r.slice(1).map((x) => `<tr><th scope="row">${x[0]}</th><td>${x[1]}</td><td>${x[2]}</td></tr>`).join('')}</tbody></table>`, B = $('#l-body');
    if (this.learnTab === 'know') {
      B.innerHTML = `<p>${L.know.lead}</p><h3>從 PBike 到 YouBike 2.0</h3><ol class="time">${L.know.timeline.map(([d, t, p]) => `<li><time>${d}</time><div><b>${t}</b><p>${p}</p></div></li>`).join('')}</ol>
        <h3>太陽能輕樁改變了什麼</h3>${tbl(L.know.compare)}<h3>一般車與電輔車費率</h3>${tbl(L.know.fees)}<p class="note" style="margin-top:8px">${L.know.feeNote}</p>
        <h3>TPASS 通勤月票（元／月）</h3><div class="passes">${L.know.tpass.map(([a, b]) => `<div><b>${a}</b>${b}</div>`).join('')}</div>
        <h3>跨區租還</h3><p>嘉義縣市、臺南、高雄與屏東之間免收調度費。還到其他地區需另付調度費，例如臺中 660 元、臺東 750 元、臺北 910 元。</p>`;
    } else if (this.learnTab === 'believe') B.innerHTML = `<p>${L.believe.lead}</p>${L.believe.cards.map(([a, b]) => `<section class="belief"><h3>${a}</h3><p>${b}</p></section>`).join('')}<p class="ask">${L.believe.question}</p>`;
    else if (this.learnTab === 'act') {
      const done = new Set(this.app.store.get('pledge', []));
      B.innerHTML = `<p>${L.act.lead}</p><div class="pledge">${L.act.pledges.map((p, i) => `<label><input type="checkbox" data-i="${i}" ${done.has(i) ? 'checked' : ''}><span>${p}</span></label>`).join('')}</div><p class="ask" id="l-count"></p>`;
      const upd = () => { $('#l-count').textContent = done.size ? `你已許下 ${done.size} 個承諾。` : '還沒有承諾，先選一個最容易的。'; }; upd();
      B.querySelector('.pledge').onchange = (e) => { const i = +e.target.dataset.i; e.target.checked ? done.add(i) : done.delete(i); this.app.store.set('pledge', [...done]); this.app.sound.play(e.target.checked ? 'ok' : 'tap'); upd(); };
    } else this.renderQuiz(B);
  }
  renderQuiz(B) {
    const Q = LEARN.quiz, i = this.quizI;
    if (i >= Q.length) { B.innerHTML = `<h2>答對 ${this.quizOk} / ${Q.length} 題</h2><p>${this.quizOk === Q.length ? '全部答對，你已經可以教別人怎麼騎了。' : '回到「認知」分頁複習，再試一次。'}</p><div class="row" style="margin-top:12px"><button class="primary">再測一次</button></div>`; B.querySelector('button').onclick = () => { this.quizI = this.quizOk = 0; this.renderQuiz(B); }; return; }
    const q = Q[i];
    B.innerHTML = `<p class="note">第 ${i + 1} 題，共 ${Q.length} 題</p><h2 style="margin-bottom:12px">${q.q}</h2><div class="quiz">${q.o.map((o, k) => `<button data-k="${k}">${o}</button>`).join('')}</div><div id="qz" role="status"></div>`;
    B.querySelector('.quiz').onclick = (e) => {
      const b = e.target.closest('button'); if (!b || b.disabled) return;
      const ok = +b.dataset.k === q.a; this.quizOk += ok; this.app.sound.play(ok ? 'ok' : 'fail');
      B.querySelectorAll('.quiz button').forEach((x) => { x.disabled = true; x.style.opacity = 1; if (+x.dataset.k === q.a) x.dataset.r = 1; }); if (!ok) b.dataset.r = 0;
      $('#qz').innerHTML = `<p><b>${ok ? '答對了。' : '再想想。'}</b>${q.why}</p><div class="row" style="margin-top:10px"><button class="primary">${i + 1 < Q.length ? '下一題' : '看結果'}</button></div>`;
      $('#qz button').onclick = () => { this.quizI++; this.renderQuiz(B); };
    };
  }
}
