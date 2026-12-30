// 鏡頭：環繞（orbit）與自由飛越（fly）共用同一套狀態，支援滑鼠、觸控、鍵盤與虛擬搖桿
import * as THREE from 'three';
import { clamp, lerp } from './util.js';

const LIM = 3000;
export class Rig {
  constructor(cam, dom) {
    this.cam = cam; this.dom = dom;
    this.s = { x: 0, y: 0, z: 0, r: 4200, az: -18, el: 36 };
    this.goal = { ...this.s };
    this.mode = 'orbit'; this.keys = new Set(); this.ptr = new Map(); this.stick = { x: 0, y: 0, up: 0 };
    this.fly = { p: new THREE.Vector3(), yaw: 0, pitch: -0.3, v: new THREE.Vector3() };
    this.onUser = () => {}; this.onTap = () => {}; this.spin = 0; this.tween = null; this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.speed = 0; this.last = new THREE.Vector3();
    dom.addEventListener('pointerdown', (e) => this.down(e)); dom.addEventListener('pointermove', (e) => this.move(e));
    for (const n of ['pointerup', 'pointercancel']) dom.addEventListener(n, (e) => this.up(e, n === 'pointercancel'));
    dom.addEventListener('wheel', (e) => { e.preventDefault(); this.user(); this.zoom(Math.exp(clamp(e.deltaY, -240, 240) * 0.0011)); }, { passive: false });
    dom.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input,select,textarea,button,[role=tab],dialog')) return;
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Equal', 'Minus', 'ShiftLeft'].includes(e.code)) { this.keys.add(e.code); if (e.code.startsWith('Arrow')) e.preventDefault(); if (e.code !== 'ShiftLeft') this.user(); }
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code)); addEventListener('blur', () => this.keys.clear());
  }
  user() { this.cancel(); this.spin = 0; this.onUser(); }
  cancel() { if (this.tween) { this.tween.kill(); this.tween = null; Object.assign(this.goal, this.s); } }
  zoom(k) {
    if (this.mode === 'fly') { const d = this.dir(); this.fly.v.addScaledVector(d, (1 - k) * 6 * this.flySpeed()); return; }
    this.goal.r = clamp(this.goal.r * k, 9, 6200);
  }
  down(e) { this.dom.setPointerCapture?.(e.pointerId); this.ptr.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), b: e.button, shift: e.shiftKey }); this.multi = this.ptr.size > 1; }
  move(e) {
    const p = this.ptr.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    if (!p.moved && Math.hypot(e.clientX - p.sx, e.clientY - p.sy) < 5) return;
    if (!p.moved) { p.moved = true; this.user(); }
    if (this.ptr.size === 2) {
      const [a, b] = [...this.ptr.values()], d0 = Math.hypot(a.x - b.x, a.y - b.y); p.x = e.clientX; p.y = e.clientY;
      const d1 = Math.hypot(a.x - b.x, a.y - b.y); if (d0 > 0) this.zoom(d0 / d1); this.pan(dx / 2, dy / 2); return;
    }
    p.x = e.clientX; p.y = e.clientY;
    if (this.mode === 'fly') { this.fly.yaw -= dx * 0.0032; this.fly.pitch = clamp(this.fly.pitch + dy * 0.0028, -1.45, 0.9); return; }
    if (p.b === 2 || p.b === 1 || p.shift) this.pan(dx, dy);
    else { this.goal.az -= dx * 0.28; this.goal.el = clamp(this.goal.el + dy * 0.2, 4, 88); }
  }
  up(e, cancelled) {
    const p = this.ptr.get(e.pointerId); this.ptr.delete(e.pointerId);
    if (p && !p.moved && !cancelled && !this.multi && performance.now() - p.t < 500 && p.b === 0) this.onTap(e.clientX, e.clientY, e.pointerType);
  }
  pan(dx, dy) {
    if (this.mode === 'fly') return;
    const k = (this.goal.r * 1.1) / this.dom.clientHeight, a = (this.goal.az * Math.PI) / 180;
    this.goal.x = clamp(this.goal.x - (Math.cos(a) * dx + Math.sin(a) * dy) * k, -LIM, LIM); this.goal.z = clamp(this.goal.z + (Math.sin(a) * dx - Math.cos(a) * dy) * k, -LIM, LIM);
  }
  dir() { const f = this.fly, c = Math.cos(f.pitch); return new THREE.Vector3(Math.sin(f.yaw) * c, Math.sin(f.pitch), -Math.cos(f.yaw) * c); }
  flySpeed() { return clamp(this.fly.p.y * 0.75, 24, 620) * (this.keys.has('ShiftLeft') ? 2.4 : 1); }
  setMode(m) {
    if (m === this.mode) return;
    this.cancel();
    if (m === 'fly') { this.fly.p.copy(this.cam.position); const d = this.cam.getWorldDirection(new THREE.Vector3()); this.fly.yaw = Math.atan2(d.x, -d.z); this.fly.pitch = Math.asin(d.y); this.fly.v.set(0, 0, 0); this.mode = m; } else this.fromFly();
  }
  fromFly() {
    // 由飛行姿態換算為環繞狀態，切換時畫面不跳動
    const p = this.fly.p, d = this.dir(), el = clamp(Math.asin(-d.y), 0.08, 1.5), r = clamp(p.y / Math.sin(el), 30, 4000), h = Math.cos(el) * r;
    Object.assign(this.s, { x: p.x + Math.sin(this.fly.yaw) * h, y: 0, z: p.z - Math.cos(this.fly.yaw) * h, r, az: (-this.fly.yaw * 180) / Math.PI, el: (el * 180) / Math.PI });
    Object.assign(this.goal, this.s); this.mode = 'orbit';
  }
  // 以拋物線高度變化飛往指定鏡位
  flyTo(to, dur, done) {
    if (this.mode === 'fly') this.fromFly();
    this.cancel(); this.spin = 0;
    const a = { ...this.s }, b = { y: 0, ...to }; b.az = a.az + ((((b.az - a.az) % 360) + 540) % 360) - 180;
    const dist = Math.hypot(b.x - a.x, b.z - a.z), bump = Math.min(900, dist * 0.42);
    dur = dur ?? clamp(2.2 + dist / 420, 2.4, 6.5); if (this.reduced) dur = 0.01;
    const k = { t: 0 };
    this.tween = window.gsap.to(k, { t: 1, duration: dur, ease: 'power2.inOut', onUpdate: () => {
      const t = k.t, s = this.s, m = lerp(t, t * t * (3 - 2 * t), 0.5);
      s.x = lerp(a.x, b.x, m); s.y = lerp(a.y, b.y, t); s.z = lerp(a.z, b.z, m); s.az = lerp(a.az, b.az, t); s.el = lerp(a.el, b.el, t); s.r = Math.exp(lerp(Math.log(a.r), Math.log(b.r), t)) + Math.sin(t * Math.PI) * bump;
      Object.assign(this.goal, s);
    }, onComplete: () => { this.tween = null; Object.assign(this.s, b); Object.assign(this.goal, b); done?.(); } });
  }
  update(dt) {
    const K = this.keys, on = (...c) => c.some((v) => K.has(v)) ? 1 : 0;
    const st = this.stick;
    if (this.mode === 'fly') {
      const f = this.fly, sp = this.flySpeed(), d = this.dir(), rt = new THREE.Vector3(Math.cos(f.yaw), 0, Math.sin(f.yaw));
      f.yaw += (on('ArrowRight') - on('ArrowLeft')) * dt * 1.1 + st.x * dt * 1.1; f.pitch = clamp(f.pitch + (on('ArrowUp') - on('ArrowDown')) * dt * 0.7, -1.45, 0.9);
      const want = d.clone().multiplyScalar((on('KeyW') - on('KeyS') - st.y) * sp).addScaledVector(rt, (on('KeyD') - on('KeyA')) * sp); want.y += (on('KeyE') - on('KeyQ') + st.up) * sp * 0.7;
      f.v.lerp(want, 1 - Math.exp(-dt * 3.2)); f.p.addScaledVector(f.v, dt); f.p.x = clamp(f.p.x, -4200, 4200); f.p.z = clamp(f.p.z, -4200, 4200); f.p.y = clamp(f.p.y, 7, 3200);
      this.cam.position.copy(f.p); this.cam.lookAt(f.p.clone().add(this.dir())); this.dist = f.p.y * 1.6; this.focus = f.p.clone().addScaledVector(d, f.p.y); this.focus.y = 0;
    } else {
      const g = this.goal, s = this.s, a = (g.az * Math.PI) / 180, v = g.r * 0.75 * dt;
      const fx = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown'), sx = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft');
      if (!this.tween) {
        g.x = clamp(g.x + (Math.cos(a) * sx - Math.sin(a) * fx) * v, -LIM, LIM); g.z = clamp(g.z - (Math.sin(a) * sx + Math.cos(a) * fx) * v, -LIM, LIM);
        g.az += (on('KeyQ') - on('KeyE')) * dt * 50 + (this.reduced ? 0 : this.spin * dt); g.r = clamp(g.r * Math.exp((on('Minus') - on('Equal')) * dt * 1.4), 9, 6200);
        const q = 1 - Math.exp(-dt * 9); for (const c of ['x', 'y', 'z', 'r', 'az', 'el']) s[c] += (g[c] - s[c]) * q;
      }
      const az = (s.az * Math.PI) / 180, el = (s.el * Math.PI) / 180;
      this.cam.position.set(s.x + s.r * Math.cos(el) * Math.sin(az), s.y + s.r * Math.sin(el), s.z + s.r * Math.cos(el) * Math.cos(az)); this.cam.position.y = Math.max(2, this.cam.position.y);
      this.cam.lookAt(s.x, s.y, s.z); this.dist = s.r; this.focus = new THREE.Vector3(s.x, 0, s.z);
    }
    const near = clamp(this.cam.position.y * 0.06, 0.6, 40);
    if (Math.abs(this.cam.near - near) > near * 0.15) { this.cam.near = near; this.cam.updateProjectionMatrix(); }
    this.speed = lerp(this.speed, this.cam.position.distanceTo(this.last) / Math.max(dt, 0.001), 0.12); this.last.copy(this.cam.position);
  }
  heading() { const d = this.cam.getWorldDirection(new THREE.Vector3()); return ((Math.atan2(d.x, -d.z) * 180) / Math.PI + 360) % 360; }
}
