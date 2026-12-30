// 進入點：載入資料、建立場景、切換模式與更新儀表
import * as THREE from 'three';
import { World, Path } from './world.js';
import { Landmarks } from './landmarks.js';
import { Actors } from './actors.js';
import { Router } from './router.js';
import { Rig } from './camera.js';
import { Sound, Voice } from './audio.js';
import { Tour } from './tour.js';
import { Live } from './live.js';
import { CHAPTERS, PLACES, KIND_LABEL, CO2_PER_KM } from './content.js';
import { toLatLng, clamp } from './util.js';
import { Panels } from './panels.js';

const $ = (s) => document.querySelector(s);
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(`ptub.${k}`)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(`ptub.${k}`, JSON.stringify(v)); } catch { /* 無痕模式 */ } },
};
const icon = (id) => `<svg><use href="#i-${id}"/></svg>`;
const QUALITY = {
  high: { shadow: 2048, reflect: 768, trees: 1, walkers: 46, riders: 40, cars: 46, lamps: 2600, dpr: 2 },
  mid: { shadow: 1024, reflect: 384, trees: 0.6, walkers: 30, riders: 24, cars: 28, lamps: 1000, dpr: 1.25 },
  low: { shadow: 0, reflect: 0, trees: 0.32, walkers: 16, riders: 14, cars: 14, lamps: 500, dpr: 1.2 },
};
const KIND_COLOR = { student: '#2f5fa8', citizen: '#0b7d76', tourist: '#a8541c', staff: '#8a4b00' };

class App {
  constructor() {
    this.store = store; this.mode = 'intro'; this.selected = null; this.autoHour = true;
    this.stats = store.get('stats', { trips: [], km: 0, min: 0 });
    this.flown = 0; this.visited = new Set();
  }

  async boot() {
    const load = $('#load'), pause = () => new Promise((r) => setTimeout(r, 30));
    const get = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`${u}：${r.status}`); return r.json(); };
    const [city, st] = await Promise.all([get('data/city.json'), get('data/stations.json')]);
    this.city = city; this.stations = st.stations;
    this.live = new Live(this.stations, st.snapshot);

    const canvas = $('#scene');
    const wanted = store.get('quality', 'auto'), weak = matchMedia('(pointer: coarse)').matches || (navigator.deviceMemory || 8) <= 4;
    try { this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); } catch { throw new Error('這台裝置的瀏覽器無法啟用 WebGL，請更新瀏覽器或開啟硬體加速。'); }
    const R = this.renderer, gl = R.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '', slow = /swiftshader|llvmpipe|basic render/i.test(gpu), igpu = /intel(?!.*arc)|radeon\(tm\) graphics|vega \d\b/i.test(gpu);
    this.q = { ...QUALITY[wanted === 'auto' ? (slow ? 'low' : weak || igpu ? 'mid' : 'high') : wanted] };
    R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 0.92;
    R.shadowMap.enabled = this.q.shadow > 0; R.shadowMap.type = THREE.PCFShadowMap;
    this.dpr = Math.min(devicePixelRatio || 1, this.q.dpr);
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(48, 1, 5, 17000);
    this.cam.layers.enable(1);
    this.rig = new Rig(this.cam, canvas);

    load.textContent = '正在建造街廓與建築…'; await pause();
    this.world = new World(this.scene, R, city, this.q);
    load.textContent = '正在放置地標…'; await pause();
    this.landmarks = new Landmarks(this.scene, this.world, city);
    load.textContent = '正在安排車柱、車輛與市民…'; await pause();
    this.router = new Router(city);
    this.actors = new Actors(this.scene, city, this.stations, this.router, this.world, this.q);
    this.riverPts = city.rivers.filter((r) => r[0] >= 10).flatMap((r) => { const o = []; for (let i = 0; i < r[2].length; i += 4) o.push([r[2][i] / 10, r[2][i + 1] / 10]); return o; });

    this.sound = new Sound(); this.voice = new Voice();
    this.tour = new Tour(this.rig, this.voice, {
      line: (t) => { $('#t-line').textContent = t; }, change: () => this.syncTour(), duck: (v) => this.sound.setDuck(v && this.voice.audible),
      chapter: (c) => { this.visited.add(c.id); if (this.autoHour) this.toHour(c.hour); this.select(this.byId(c.station), false); this.panels.refreshDash(); },
      station: (id) => this.stationView(this.byId(id)), fit: () => (innerWidth < innerHeight ? 1.35 : 1), finish: () => { this.panels.open('learn'); this.toast('導覽完成。寫下你的綠色承諾吧。'); },
    });
    this.panels = new Panels(this);
    this.bindUI(); this.buildLabels(); this.resize(); this.setHour(7.5);
    addEventListener('resize', () => this.resize());
    this.live.cb = () => { this.actors.refreshDocks(); if (this.selected) this.actors.drawBoard(this.selected, this.live.label); this.panels.refreshStations(); this.panels.refreshDash(); this.syncManual(); };
    this.live.cb(); this.live.begin();
    this.rig.spin = 1.2;
    window.gsap.ticker.lagSmoothing(0); // 掉幀時鏡頭仍依實際時間前進，與語音保持同步
    this.clock = performance.now(); this.t = 0;
    R.setAnimationLoop(() => this.frame());
    for (const b of ['#go-auto', '#go-free']) $(b).disabled = false;
    load.textContent = this.voice.syn ? '建議開啟喇叭或戴上耳機。' : '此瀏覽器不支援語音，導覽將以字幕進行。';
  }

  byId(id) { return this.stations.find((s) => s.id === id); }

  // ---------- 模式 ----------
  setMode(m) {
    if (this.mode === 'ride' && m !== 'ride') this.endRide(false);
    this.mode = m; document.body.dataset.mode = m;
    if (m !== 'auto') this.tour.pause();
    if (m !== 'manual') this.voice.stop();
    this.rig.setMode(m === 'free' ? 'fly' : 'orbit');
    document.querySelectorAll('[data-mode-btn]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.modeBtn === m));
    this.closePerson(); this.hideChapters();
    if (m === 'auto') { if (!this.tour.started) this.tour.go(0); this.tour.play(); }
    if (m === 'manual') { if (!this.selected) this.select(this.byId('501401013'), false); this.gotoStation(this.selected); this.panels.open('stations'); }
  }
  home() {
    if (this.mode === 'auto') this.tour.pause();
    if (this.mode === 'free') this.setMode('manual');
    if (this.mode === 'ride') this.endRide(false);
    this.panels.close();
    this.rig.flyTo({ x: 0, z: -100, r: innerWidth < innerHeight ? 4800 : 3500, az: -18, el: 40 });
  }
  gotoStation(s) {
    if (this.mode === 'auto') this.setMode('manual');
    if (this.mode === 'free') { this.mode = 'manual'; document.body.dataset.mode = 'manual'; this.rig.setMode('orbit'); document.querySelectorAll('[data-mode-btn]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.modeBtn === 'manual')); }
    this.select(s, false);
    this.rig.flyTo({ ...this.stationView(s), r: 48, el: 24 }, undefined, () => { this.rig.spin = 1.4; });
  }
  // 從道路側望向車柱的鏡位
  stationView(s) { return { x: s.cx + s.nx * 3, y: 2.5, z: s.cz + s.nz * 3, az: (Math.atan2(-s.nx, -s.nz) * 180) / Math.PI + 28 }; }
  select(s, scroll = true) {
    this.selected = s;
    this.actors.select(s, this.live.label);
    this.panels.refreshStations(scroll); this.syncManual();
  }
  stepStation(d) { const i = this.stations.indexOf(this.selected); this.voice.stop(); this.gotoStation(this.stations[(i + d + this.stations.length) % this.stations.length]); }
  sayStation() {
    const s = this.selected; if (!s) return;
    this.voice.say(`${s.name}站，位於${s.addr.replace(/[()（）]/g, '，')}。目前可借一般車 ${s.yb2} 輛，電輔車 ${s.eyb} 輛，可還空位 ${s.empty} 個。`);
  }
  syncManual() { const s = this.selected; if (!s) return; $('#m-name').textContent = s.name; $('#m-num').innerHTML = `2.0 可借 ${s.yb2}　2.0E 可借 ${s.eyb}　空位 ${s.empty}<i>　${this.live.label}</i>`; }

  syncTour() {
    const t = this.tour, c = t.chapter;
    $('#t-title').textContent = c.title; $('#t-topic').textContent = c.topic; $('#t-count').textContent = `${t.c + 1} / ${CHAPTERS.length}`;
    if (!t.playing) $('#t-line').textContent = c.lines[t.l];
    $('#t-play').innerHTML = icon(t.playing ? 'pause' : 'play'); $('#t-play').setAttribute('aria-label', t.playing ? '暫停導覽' : '播放導覽');
    [...$('#t-bar').children].forEach((b, i) => { b.setAttribute('aria-current', i === t.c); b.style.setProperty('--p', `${i < t.c ? 100 : i > t.c ? 0 : ((t.l + 1) / c.lines.length) * 100}%`); });
    document.querySelectorAll('#chapters button').forEach((b, i) => b.setAttribute('aria-current', i === t.c));
  }

  // ---------- 時刻 ----------
  setHour(h) { this.hour = h; this.world.setHour(h); document.body.dataset.night = this.world.night > 0.5 ? 1 : 0; const o = this.fmtHour(); $('#h-time').textContent = o; $('#s-hour-o').textContent = o; if (document.activeElement !== $('#s-hour')) $('#s-hour').value = h; }
  fmtHour() { const h = ((this.hour % 24) + 24) % 24; return `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`; }
  toHour(h) { this.hourTw?.kill(); const k = { h: this.hour }; let d = h - this.hour; if (d > 12) d -= 24; if (d < -12) d += 24; this.hourTw = window.gsap.to(k, { h: this.hour + d, duration: 5, ease: 'sine.inOut', onUpdate: () => this.setHour((k.h + 24) % 24) }); }

  // ---------- 騎乘 ----------
  startRide(route, opt) {
    this.voice.stop(); if (this.mode === 'auto') this.tour.pause();
    this.rig.setMode('orbit'); this.rig.cancel();
    this.mode = 'ride'; document.body.dataset.mode = 'ride'; this.closePerson();
    document.querySelectorAll('[data-mode-btn]').forEach((b) => b.setAttribute('aria-pressed', false));
    const path = new Path(route.pts);
    this.ride = { route, path, opt, s: 0, sec: 0, run: true, x6: 6, off: 0, kmh: opt.ebike ? 15 : 12 };
    this.actors.frames.color(0, new THREE.Color(opt.ebike ? '#f47b20' : '#ffc81e')); this.actors.frames.m.instanceColor.needsUpdate = true;
    const p = path.at(0); this.actors.hero = { x: p.x, z: p.z, a: p.a, s: 0 };
    this.rig.flyTo({ x: p.x, y: 2, z: p.z, r: 24, az: (p.a * 180) / Math.PI - 90, el: 20 }, 1.6, () => { if (this.ride) this.ride.follow = true; });
    $('#r-play').textContent = '暫停'; $('#r-speed').textContent = '時間 ×6';
    if (innerWidth <= 820) this.panels.close();
    this.sound.play('bell');
  }
  updateRide(dt) {
    const r = this.ride; if (!r) return;
    const h = this.actors.hero;
    if (r.run && r.follow) {
      const step = dt * r.x6; r.sec += step; r.s = Math.min(r.path.length, r.s + (step * r.kmh) / 3.6);
      if (r.s >= r.path.length) { this.arrive(); return; }
    }
    const p = r.path.at(r.s), tx = p.x + Math.sin(p.a) * 2, tz = p.z + Math.cos(p.a) * 2, k = 1 - Math.exp(-dt * 8);
    h.x += (tx - h.x) * k; h.z += (tz - h.z) * k; h.s = r.s;
    let da = p.a - h.a; da = Math.atan2(Math.sin(da), Math.cos(da)); h.a += da * (1 - Math.exp(-dt * 7));
    if (r.follow) {
      const g = this.rig.goal; g.x = h.x; g.z = h.z; g.y = 2;
      const want = (h.a * 180) / Math.PI - 90 + r.off; let d = ((want - g.az) % 360 + 540) % 360 - 180;
      if (this.rig.ptr.size) r.off = ((r.off - d) % 360 + 540) % 360 - 180; else g.az += d * (1 - Math.exp(-dt * 2));
    }
    const km = (r.s / r.path.length) * r.route.length / 1000; // 彎道平滑後長度略有不同，里程以規劃路線為準
    $('#r-km').textContent = km.toFixed(2); $('#r-min').textContent = `${Math.floor(r.sec / 60)}:${String(Math.floor(r.sec % 60)).padStart(2, '0')}`; $('#r-co2').textContent = Math.round(km * CO2_PER_KM * 1000);
    $('#r-fill').style.width = `${(r.s / r.path.length) * 100}%`;
  }
  arrive() {
    const r = this.ride, km = r.route.length / 1000, min = km / r.kmh * 60;
    this.stats.trips.push({ km: +km.toFixed(2), min: Math.round(min), d: Date.now() }); this.stats.trips = this.stats.trips.slice(-50);
    this.stats.km += km; this.stats.min += min; store.set('stats', this.stats);
    this.endRide(true); this.panels.arrived(r, min); this.panels.refreshDash();
  }
  endRide(done) {
    if (!this.ride) return;
    this.ride = null; this.actors.hero = null; this.sound.play(done ? 'lock' : 'tap');
    if (!done) this.panels.resetMachine();
    this.mode = 'manual'; document.body.dataset.mode = 'manual';
    document.querySelectorAll('[data-mode-btn]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.modeBtn === 'manual'));
  }

  // ---------- 人物 ----------
  showPerson(p) {
    const el = $('#person');
    this.sound.play('person'); this.person = p;
    el.innerHTML = '<header><small></small><strong></strong><button title="關閉"></button></header><p></p><div class="row"><button class="say">語音播放</button><button class="look">靠近看</button></div>';
    el.style.setProperty('--c', KIND_COLOR[p.kind]);
    el.querySelector('small').textContent = KIND_LABEL[p.kind]; el.querySelector('strong').textContent = p.name.replace(KIND_LABEL[p.kind], '').trim() || p.name; el.querySelector('p').textContent = p.text;
    const x = el.querySelector('header button'); x.innerHTML = icon('close'); x.setAttribute('aria-label', '關閉'); x.onclick = () => this.closePerson();
    el.querySelector('.say').onclick = () => { this.tour.pause(); if (!this.voice.audible) this.toast('目前沒有可用的語音，或已設為靜音。'); this.voice.say(p.text); };
    el.querySelector('.look').onclick = () => { if (this.mode === 'auto') this.tour.pause(); if (this.mode === 'free') this.setMode('manual'); this.rig.flyTo({ x: p.x, y: 2.4, z: p.z, r: 13, az: (p.a * 180) / Math.PI + 90 - 25, el: 12 }, 2); };
    el.hidden = false;
  }
  closePerson() { $('#person').hidden = true; this.person = null; }

  // ---------- 介面綁定 ----------
  bindUI() {
    const start = async (m) => { this.setMode(m); await this.sound.start(); };
    $('#go-auto').onclick = () => start('auto');
    $('#go-free').onclick = () => { start('manual'); this.home(); };
    document.querySelectorAll('[data-mode-btn]').forEach((b) => { b.onclick = () => { this.sound.play('tap'); if (this.mode !== b.dataset.modeBtn) this.setMode(b.dataset.modeBtn); if (b.dataset.modeBtn === 'free') this.toast(matchMedia('(pointer: coarse)').matches ? '左下搖桿前進與轉向，右下按鈕升降，拖曳畫面環視。' : 'W A S D 飛行，拖曳環視，Q E 升降。'); }; });
    $('#btn-home').onclick = () => { this.sound.play('tap'); this.home(); };
    $('#btn-goto').onclick = () => { if (this.mode === 'auto') this.tour.pause(); this.panels.open('stations'); $('#q').focus(); };
    $('#btn-mute').onclick = () => {
      const m = !this.sound.muted; this.sound.setMuted(m); this.voice.muted = m; $('#btn-mute').setAttribute('aria-pressed', m); $('#btn-mute').title = m ? '取消靜音' : '靜音'; $('#btn-mute').firstElementChild.outerHTML = icon(m ? 'mute' : 'sound');
      if (this.tour.playing) this.tour.restartLine(); else if (m) this.voice.stop();
    };
    const set = $('#settings');
    set.onsubmit = (e) => e.preventDefault();
    $('#btn-set').onclick = () => { set.hidden = !set.hidden; $('#btn-set').setAttribute('aria-expanded', !set.hidden); };
    addEventListener('pointerdown', (e) => {
      if (!set.hidden && !e.target.closest('#settings,#btn-set')) { set.hidden = true; $('#btn-set').setAttribute('aria-expanded', false); }
      if (!$('#chapters').hidden && !e.target.closest('#chapters,#t-list')) this.hideChapters();
    });
    // 導覽
    $('#t-play').onclick = () => this.tour.toggle(); $('#t-next').onclick = () => this.tour.next(); $('#t-prev').onclick = () => this.tour.prev();
    $('#t-bar').innerHTML = CHAPTERS.map((c, i) => `<button style="--n:${c.lines.length}" title="${i + 1}. ${c.title}" aria-label="第 ${i + 1} 章 ${c.title}"><span></span></button>`).join('');
    [...$('#t-bar').children].forEach((b, i) => { b.onclick = () => this.tour.go(i); });
    $('#chapters').innerHTML = `<ul class="list">${CHAPTERS.map((c, i) => `<li><button><span class="ct"><b>${i + 1}</b></span><span class="nm">${c.title}<br><span class="note">${c.topic}</span></span></button></li>`).join('')}</ul>`;
    document.querySelectorAll('#chapters button').forEach((b, i) => { b.onclick = () => { this.hideChapters(); this.tour.go(i); }; });
    $('#t-list').onclick = () => { const c = $('#chapters'); c.hidden = !c.hidden; $('#t-list').setAttribute('aria-expanded', !c.hidden); };
    const rate = (v) => { this.voice.rate = v; $('#t-rate').value = v; $('#t-rate-o').textContent = v.toFixed(1); };
    rate(store.get('rate', 1));
    $('#t-rate').oninput = (e) => { $('#t-rate-o').textContent = (+e.target.value).toFixed(1); };
    $('#t-rate').onchange = (e) => { rate(+e.target.value); store.set('rate', this.voice.rate); this.tour.restartLine(); };
    // 站點導覽
    $('#m-prev').onclick = () => this.stepStation(-1); $('#m-next').onclick = () => this.stepStation(1); $('#m-say').onclick = () => { if (!this.voice.audible) this.toast('目前沒有可用的語音，或已設為靜音。'); this.sayStation(); };
    // 騎乘
    $('#r-play').onclick = () => { const r = this.ride; if (!r) return; r.run = !r.run; $('#r-play').textContent = r.run ? '暫停' : '繼續'; };
    $('#r-speed').onclick = () => { const r = this.ride; if (!r) return; r.x6 = { 1: 3, 3: 6, 6: 12, 12: 1 }[r.x6]; $('#r-speed').textContent = `時間 ×${r.x6}`; };
    $('#r-bell').onclick = () => this.sound.play('bell'); $('#r-skip').onclick = () => this.ride && this.arrive();
    // 設定
    $('#s-hour').oninput = (e) => { this.hourTw?.kill(); this.autoHour = false; $('#s-auto').checked = false; this.setHour(+e.target.value); };
    $('#s-auto').onchange = (e) => { this.autoHour = e.target.checked; if (this.autoHour) this.toHour(this.tour.chapter.hour); };
    $('#s-vvol').oninput = (e) => { this.voice.volume = +e.target.value; }; $('#s-vvol').onchange = () => this.tour.restartLine();
    $('#s-avol').oninput = (e) => this.sound.setLevel(+e.target.value);
    this.voice.wanted = store.get('voice', '');
    this.voice.onvoices = (vs, cur) => {
      $('#s-voice').replaceChildren(...(vs.length ? vs : [{ name: '', label: '無中文語音（以字幕導覽）' }]).map((v) => { const o = new Option(v.label || `${v.name}（${v.lang}）`, v.name); o.selected = v === cur; return o; }));
    };
    if (this.voice.syn) this.voice.load(); else this.voice.onvoices([], null);
    $('#s-voice').onchange = (e) => { this.voice.wanted = e.target.value; store.set('voice', e.target.value); this.voice.voice = this.voice.voices.find((v) => v.name === e.target.value) || this.voice.voice; this.tour.restartLine(); };
    $('#s-q').value = store.get('quality', 'auto'); $('#s-q').onchange = (e) => { store.set('quality', e.target.value); location.reload(); };
    $('#s-labels').onchange = (e) => { $('#labels').hidden = !e.target.checked; this.actors.pinU.vis.value = e.target.checked ? 1 : 0; };
    $('#s-full').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch?.(() => this.toast('此瀏覽器不支援全螢幕。'));
    addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); this.install = e; $('#s-install').hidden = false; });
    $('#s-install').onclick = async () => { await this.install?.prompt(); $('#s-install').hidden = true; };
    // 鏡頭互動
    this.rig.onUser = () => {};
    this.rig.onTap = (x, y, type) => {
      const hit = this.actors.pick(x, y, innerWidth, innerHeight, this.cam, type === 'touch' ? 38 : 24);
      if (!hit) { this.closePerson(); return; }
      if (hit.person) this.showPerson(hit.person);
      else if (hit.dock) { this.select(hit.station, false); this.sound.play('tap'); this.panels.planFrom(hit.station, hit.dock); }
      else { this.sound.play('tap'); this.gotoStation(hit.station); if (innerWidth > 820) this.panels.open('stations'); }
    };
    let hover = 0;
    $('#scene').addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse' || e.buttons || performance.now() - hover < 90) return; hover = performance.now(); $('#scene').style.cursor = this.actors.pick(e.clientX, e.clientY, innerWidth, innerHeight, this.cam, 20) ? 'pointer' : ''; });
    addEventListener('keydown', (e) => {
      if (e.target.closest?.('input,select,button') || this.mode === 'intro') return;
      if (e.code === 'Space' && this.mode === 'auto') { e.preventDefault(); this.tour.toggle(); }
      if (e.code === 'KeyH') this.home(); if (e.code === 'KeyM') $('#btn-mute').click(); if (e.code === 'Escape') { this.closePerson(); this.hideChapters(); set.hidden = true; this.panels.close(); }
    });
    // 虛擬搖桿
    const st = $('#stick'), nub = st.firstElementChild;
    const mv = (e) => { const b = st.getBoundingClientRect(); let x = (e.clientX - b.left) / b.width * 2 - 1, y = (e.clientY - b.top) / b.height * 2 - 1; const l = Math.max(1, Math.hypot(x, y)); x /= l; y /= l; this.rig.stick.x = x; this.rig.stick.y = y; nub.style.transform = `translate(${x * 38}px,${y * 38}px)`; };
    st.onpointerdown = (e) => { st.setPointerCapture(e.pointerId); mv(e); }; st.onpointermove = (e) => { if (st.hasPointerCapture(e.pointerId)) mv(e); };
    st.onpointerup = st.onpointercancel = () => { this.rig.stick.x = this.rig.stick.y = 0; nub.style.transform = ''; };
    for (const [id, v] of [['#l-up', 1], ['#l-down', -1]]) { const b = $(id); b.onpointerdown = () => { this.rig.stick.up = v; }; b.onpointerup = b.onpointerleave = b.onpointercancel = () => { this.rig.stick.up = 0; }; b.oncontextmenu = (e) => e.preventDefault(); }
  }
  hideChapters() { $('#chapters').hidden = true; $('#t-list').setAttribute('aria-expanded', false); }
  toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(this.toastT); this.toastT = setTimeout(() => e.classList.remove('on'), 3800); }

  // ---------- 標籤與儀表 ----------
  buildLabels() {
    const box = $('#labels');
    this.tags = [...PLACES.map((p) => ({ ...p, el: Object.assign(document.createElement('span'), { textContent: p.name, className: p.far ? 'far' : '' }) }))];
    this.stTag = { el: Object.assign(document.createElement('span'), { className: 'st' }), y: 13 };
    box.append(...this.tags.map((t) => t.el), this.stTag.el);
  }
  updateLabels() {
    const v = new THREE.Vector3(), W = innerWidth, H = innerHeight, s = this.selected, cp = this.cam.position, shown = [];
    if (s) Object.assign(this.stTag, { x: s.cx, z: s.cz, name: s.name }); if (s && this.stTag.el.textContent !== s.name) this.stTag.el.textContent = s.name;
    for (const t of [this.stTag, ...this.tags]) {
      let ok = t === this.stTag ? !!s : true;
      if (ok) {
        const d = Math.hypot(t.x - cp.x, t.y - cp.y, t.z - cp.z); v.set(t.x, t.y, t.z).project(this.cam);
        ok = v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1 && (t.far || (d < 5200 && d > (t === this.stTag ? 95 : 130)));
        if (ok) {
          const w = (t.w ||= t.el.offsetWidth || 80), x = Math.round((v.x * 0.5 + 0.5) * W - w / 2), y = Math.round((-v.y * 0.5 + 0.5) * H - 42);
          // 重疊時保留優先順序較高者
          if (shown.some((q) => Math.abs(q.x + q.w / 2 - x - w / 2) < (q.w + w) / 2 + 4 && Math.abs(q.y - y) < 30)) ok = false;
          else { shown.push({ x, y, w }); t.el.style.transform = `translate(${x}px,${y}px)`; }
        }
      }
      t.el.style.visibility = ok ? 'visible' : 'hidden';
      if (t === this.stTag && t.last !== t.name) { t.last = t.name; t.w = 0; }
    }
  }
  updateHud() {
    const p = this.cam.position, [la, ln] = toLatLng(p.x, p.z), hd = this.rig.heading();
    $('#h-alt').textContent = Math.round(p.y); $('#h-lat').textContent = `${la.toFixed(4)}°N`; $('#h-lng').textContent = `${ln.toFixed(4)}°E`; $('#h-spd').textContent = Math.round(this.rig.speed * 3.6);
    const c = $('#compass').getContext('2d'), N = { 0: '北', 45: '東北', 90: '東', 135: '東南', 180: '南', 225: '西南', 270: '西', 315: '西北' };
    c.clearRect(0, 0, 520, 68); c.strokeStyle = c.fillStyle = '#fff'; c.shadowColor = 'rgba(6,20,18,.9)'; c.shadowBlur = 5; c.lineWidth = 2; c.textAlign = 'center'; c.font = '700 24px "Microsoft JhengHei","PingFang TC",sans-serif';
    for (let a = Math.ceil((hd - 62) / 15) * 15; a <= hd + 62; a += 15) {
      const x = 260 + (a - hd) * 4.1, k = ((a % 360) + 360) % 360, m = N[k]; c.globalAlpha = 1 - Math.abs(a - hd) / 68;
      c.beginPath(); c.moveTo(x, 66); c.lineTo(x, m ? 44 : 54); c.stroke(); if (m) c.fillText(m, x, 36);
    }
    c.globalAlpha = 1; c.fillStyle = '#ffc81e'; c.beginPath(); c.moveTo(260, 48); c.lineTo(251, 66); c.lineTo(269, 66); c.fill();
  }
  resize() { const w = innerWidth, h = innerHeight; this.cam.aspect = w / h; this.cam.fov = w < h ? 58 : 46; this.cam.updateProjectionMatrix(); this.renderer.setPixelRatio(this.dpr); this.renderer.setSize(w, h, false); this.actors.pinU.dpr.value = this.dpr; }

  // 面板開啟時把畫面中心移到未被遮住的區域
  shiftView(dt) {
    const w = innerWidth, h = innerHeight, open = document.body.dataset.sheet === '1', low = w <= 820 && h > w, k = 1 - Math.exp(-dt * 5), v = (this.view ||= { x: 0, y: 0 });
    v.x += ((open && !low ? Math.min(180, w * 0.21) : 0) - v.x) * k; v.y += ((low ? h * (open ? 0.2 : this.mode === 'auto' ? 0.05 : 0) : 0) - v.y) * k;
    if (Math.abs(v.x) + Math.abs(v.y) < 0.5) { if (this.cam.view?.enabled) this.cam.clearViewOffset(); } else this.cam.setViewOffset(w, h, v.x, v.y, w, h);
  }
  frame() {
    const now = performance.now(), raw = (now - this.clock) / 1000, dt = Math.min(0.05, raw); this.clock = now; this.t += dt;
    this.updateRide(dt); this.rig.update(dt);
    this.shiftView(dt);
    this.world.update(dt, this.t, this.rig.focus, this.rig.dist, this.cam.position.y); this.actors.update(dt, this.t, this.cam);
    this.renderer.render(this.scene, this.cam);
    if (this.mode !== 'intro') this.flown += this.rig.speed * dt;
    this.n = (this.n || 0) + 1;
    if (this.n % 2 === 0) this.updateLabels();
    if (this.n % 6 === 0) { this.updateHud(); this.panels.tick(); }
    if (this.n % 20 === 0) { const p = this.rig.focus; let d = 1e9; for (const r of this.riverPts) d = Math.min(d, Math.hypot(r[0] - p.x, r[1] - p.z)); this.riverD = d; this.world.nearWater = d < this.rig.dist * 1.1 + 60; }
    this.sound.update(this.t, { alt: this.cam.position.y, river: this.riverD ?? 999, night: this.world.night, ride: !!this.ride });
    // 依實際幀率調整解析度，並在持續過慢時關閉水面反射
    if (raw < 0.5) { this.acc = (this.acc || 0) + raw; this.cnt = (this.cnt || 0) + 1; }
    if (this.acc > 2.5) {
      const fps = this.cnt / this.acc; this.fps = fps; this.acc = this.cnt = 0;
      const max = Math.min(devicePixelRatio || 1, this.q.dpr);
      if (fps < 34 && this.dpr > 0.85) { this.dpr = Math.max(0.85, this.dpr * 0.88); this.resize(); } else if (fps > 56 && this.dpr < max) { this.dpr = clamp(this.dpr * 1.08, 0.85, max); this.resize(); }
      if (fps < 22) this.world.skipReflect = true;
    }
  }
}

const app = new App();
window.app = app;
app.boot().catch((e) => { console.error(e); $('#load').textContent = `載入失敗：${e.message}`; });
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch((e) => console.warn('離線快取註冊失敗：', e.message)));
}
