// 會動的一切：YouBike 車柱與車輛、人物、騎士、汽機車、站點圖釘
import * as THREE from 'three';
import { Kit, rng, canvasTex, clamp, sharedLambert, pairs } from './util.js';
import { Path, ribbon, newOut, toGeo } from './world.js';
import { TALKERS, TIPS, KIND_LABEL } from './content.js';

const V3 = THREE.Vector3;
const UP = new V3(0, 1, 0), AZ = new V3(0, 0, 1), ONE = new V3(1, 1, 1);
export const P = 1.8; // 人車道具放大倍率，讓空中視角仍可辨識
const YEL = '#ffc81e', ORG = '#f47b20';

// ---- 自行車：車頭朝 +X；白色部件會套用實例色 ----
function bikeFrame() {
  const k = new Kit(), W = '#ffffff', K = '#23272a', G = '#c9ced0';
  k.tube([0.02, 0.32, 0], [-0.2, 0.86, 0], 0.028, W); k.tube([0.02, 0.32, 0], [0.4, 0.62, 0], 0.045, W); // 低跨點下管
  k.tube([0.4, 0.55, 0], [0.36, 0.98, 0], 0.03, W); k.tube([0.42, 0.62, 0], [0.55, 0.33, 0], 0.026, G);
  for (const z of [-0.06, 0.06]) { k.tube([0.02, 0.32, z], [-0.5, 0.33, z], 0.014, W, 4); k.tube([-0.16, 0.74, z], [-0.5, 0.33, z], 0.014, W, 4); k.tube([0.45, 0.62, z], [0.55, 0.33, z], 0.014, G, 4); }
  k.tube([-0.18, 0.8, 0], [-0.24, 0.98, 0], 0.018, G); k.box(0.27, 0.06, 0.17, K, -0.25, 1.0, 0); // 座墊
  k.tube([0.36, 0.98, 0], [0.33, 1.1, 0], 0.02, G);
  for (const s of [-1, 1]) { k.tube([0.33, 1.08, 0], [0.32, 1.12, s * 0.26], 0.015, G, 4); k.tube([0.32, 1.12, s * 0.26], [0.18, 1.12, s * 0.28], 0.02, K, 5); }
  k.box(0.17, 0.2, 0.15, '#eef0ef', 0.43, 0.96, 0); k.box(0.02, 0.09, 0.11, '#22313a', 0.34, 1.02, 0); k.box(0.17, 0.015, 0.14, '#1b3350', 0.43, 1.07, 0, 0, 0, 0.12); // 智慧車機與太陽能板
  // 置物籃
  for (const z of [-0.15, 0.15]) k.box(0.3, 0.2, 0.012, '#5a6063', 0.68, 0.9, z); for (const x of [0.54, 0.82]) k.box(0.012, 0.2, 0.3, '#5a6063', x, 0.9, 0); k.box(0.3, 0.012, 0.3, '#5a6063', 0.68, 0.8, 0);
  // 前後泥除
  for (let i = 0; i < 5; i++) { const a = 0.5 + i * 0.42, b = 1.0 + i * 0.4; k.box(0.17, 0.02, 0.1, W, -0.5 + Math.cos(a + 0.7) * 0.375, 0.33 + Math.sin(a + 0.7) * 0.375, 0, 0, 0, a + 0.7 - 1.57); if (i < 3) k.box(0.17, 0.02, 0.07, W, 0.55 + Math.cos(b) * 0.375, 0.33 + Math.sin(b) * 0.375, 0, 0, 0, b - 1.57); }
  k.box(0.05, 0.05, 0.08, '#d22b2b', -0.87, 0.55, 0); k.ball(0.035, '#fffbe0', 0.86, 0.72, 0, 0);
  k.cyl(0.09, 0.09, 0.03, K, 0.02, 0.32, 0.05, 10, Math.PI / 2);
  return k;
}
function wheelKit(k, x = 0, y = 0, seg = 16) {
  k.add(new THREE.TorusGeometry(0.315, 0.024, 5, seg), '#1f2224', x, y, 0);
  k.add(new THREE.TorusGeometry(0.285, 0.012, 4, seg), '#cfd4d6', x, y, 0);
  for (let i = 0; i < 4; i++) k.box(0.56, 0.008, 0.008, '#b9bfc1', x, y, 0, 0, 0, (i * Math.PI) / 4 + 0.2);
  k.cyl(0.035, 0.035, 0.09, '#8a9092', x, y, 0, 6, Math.PI / 2);
  return k;
}
function dockGeo() {
  const k = new Kit(), g = '#e6e8e6';
  k.box(0.34, 0.05, 0.42, '#7d8283', 0, 0.03, 0); k.box(0.13, 1.0, 0.24, g, 0, 0.52, 0); k.box(0.05, 0.22, 0.26, YEL, -0.055, 0.62, 0);
  k.box(0.1, 0.12, 0.1, '#30363a', -0.1, 0.8, 0); // 卡槽
  k.box(0.26, 0.025, 0.36, '#17325a', 0.02, 1.08, 0, 0, 0, -0.3); k.box(0.28, 0.02, 0.38, '#c6cbcc', 0.02, 1.06, 0, 0, 0, -0.3); // 太陽能板
  for (const z of [-0.09, 0.09]) k.box(1.1, 0.05, 0.03, '#9aa0a1', -0.75, 0.03, z); // 導引槽
  return k.geo();
}
function totemGeo() {
  const k = new Kit();
  k.box(0.9, 0.06, 0.6, '#8b9091', 0, 0.03, 0); k.box(0.7, 2.5, 0.16, '#f4f4ef', 0, 1.3, 0); k.box(0.72, 0.5, 0.18, YEL, 0, 2.3, 0);
  k.box(0.56, 0.9, 0.18, '#26343a', 0, 1.45, 0); k.box(0.72, 0.1, 0.18, '#0d7f83', 0, 0.2, 0);
  k.add(new THREE.TorusGeometry(0.09, 0.02, 5, 12), '#23272a', -0.13, 2.27, 0.1); k.add(new THREE.TorusGeometry(0.09, 0.02, 5, 12), '#23272a', 0.13, 2.27, 0.1);
  return k.geo();
}

class Inst {
  constructor(scene, geo, mat, n, shadow = false) {
    this.m = new THREE.InstancedMesh(geo, mat, n);
    this.m.frustumCulled = false; this.m.castShadow = shadow; this.m.receiveShadow = false;
    this.m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.m.layers.set(1);
    scene.add(this.m);
  }
  set(i, m) { this.m.setMatrixAt(i, m); }
  color(i, c) { this.m.setColorAt(i, c); }
  flush() { this.m.instanceMatrix.needsUpdate = true; }
}

const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

// ---- 人物 ----
class People {
  constructor(scene, n) {
    this.n = n;
    const t = new Kit(); t.add(new THREE.CapsuleGeometry(0.15, 0.34, 3, 8), '#ffffff', 0, 0.3, 0); // 軀幹，原點在髖部
    const h = new Kit(); h.ball(0.115, '#e8b893', 0, 0.71, 0, 2); h.add(new THREE.SphereGeometry(0.125, 10, 6, 0, 6.283, 0, 1.75), '#2a211c', -0.015, 0.725, 0); h.box(0.02, 0.02, 0.02, '#1c1c1c', 0.108, 0.72, 0.045); h.box(0.02, 0.02, 0.02, '#1c1c1c', 0.108, 0.72, -0.045);
    const th = new Kit(); th.cyl(0.07, 0.055, 0.44, '#ffffff', 0, -0.22, 0, 6);
    const sh = new Kit(); sh.cyl(0.052, 0.04, 0.42, '#ffffff', 0, -0.21, 0, 6); sh.box(0.21, 0.07, 0.09, '#f3f3f0', 0.05, -0.43, 0);
    const ar = new Kit(); ar.cyl(0.045, 0.035, 0.3, '#ffffff', 0, -0.15, 0, 5); ar.cyl(0.032, 0.03, 0.24, '#e8b893', 0, -0.4, 0, 5);
    this.torso = new Inst(scene, t.geo(), sharedLambert, n, true); this.head = new Inst(scene, h.geo(), sharedLambert, n);
    this.thigh = new Inst(scene, th.geo(), sharedLambert, n * 2, true); this.shank = new Inst(scene, sh.geo(), sharedLambert, n * 2, true); this.arm = new Inst(scene, ar.geo(), sharedLambert, n * 2);
    const ex = {
      student: new Kit().box(0.17, 0.36, 0.28, '#2f5fa8', -0.22, 0.34, 0).box(0.05, 0.14, 0.2, '#f0b429', -0.32, 0.27, 0),
      tourist: new Kit().cyl(0.25, 0.27, 0.025, '#e9d6a8', 0, 0.79, 0, 14).cyl(0.11, 0.135, 0.11, '#e9d6a8', 0, 0.85, 0, 12).box(0.09, 0.08, 0.13, '#2b2b2b', 0.2, 0.32, 0),
      staff: new Kit().cyl(0.13, 0.13, 0.08, '#f47b20', 0, 0.81, 0, 12).box(0.13, 0.02, 0.18, '#f47b20', 0.13, 0.785, 0).cyl(0.168, 0.168, 0.05, '#f6ff6a', 0, 0.28, 0, 10).cyl(0.168, 0.168, 0.05, '#f6ff6a', 0, 0.42, 0, 10),
      citizen: new Kit().add(new THREE.SphereGeometry(0.145, 10, 5, 0, 6.283, 0, 1.5), '#f4f4ef', 0, 0.745, 0).box(0.2, 0.02, 0.05, '#0d7f83', 0, 0.885, 0),
    };
    this.extra = {};
    for (const k in ex) this.extra[k] = new Inst(scene, ex[k].geo(), sharedLambert, n);
    this.kind = [];
    this.B = new THREE.Matrix4(); this.L = new THREE.Matrix4(); this.R = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.v = new V3(); this.s = new V3(P, P, P);
    for (let i = 0; i < n; i++) this.hide(i);
  }
  dress(i, kind, r) {
    this.kind[i] = kind;
    const c = new THREE.Color(), pick = (a) => a[Math.floor(r() * a.length)];
    const top = { student: ['#f4f4f0', '#dfe9f2', '#bcd2ea'], citizen: ['#0d7f83', '#d9504a', '#6b8f3c', '#39527a', '#c9507a', '#e0a63a'], tourist: ['#e2762b', '#e8d39c', '#4aa3b5', '#c9507a'], staff: ['#f47b20'] }[kind];
    const low = { student: ['#27364f', '#3a3f45'], citizen: ['#39424d', '#6b5f50', '#26343a'], tourist: ['#b99f74', '#7b8a94'], staff: ['#2b3238'] }[kind];
    const a = pick(top), b = pick(low);
    this.torso.color(i, c.set(a));
    for (const s of [0, 1]) { this.arm.color(i * 2 + s, c.set(a)); this.thigh.color(i * 2 + s, c.set(b)); this.shank.color(i * 2 + s, c.set(b)); }
    for (const k in this.extra) this.extra[k].set(i, ZERO);
  }
  hide(i) {
    this.torso.set(i, ZERO); this.head.set(i, ZERO);
    for (const s of [0, 1]) { this.thigh.set(i * 2 + s, ZERO); this.shank.set(i * 2 + s, ZERO); this.arm.set(i * 2 + s, ZERO); }
    for (const k in this.extra) this.extra[k].set(i, ZERO);
  }
  local(x, y, z, rz) { return this.L.compose(this.v.set(x, y, z), this.q.setFromAxisAngle(AZ, rz), ONE); }
  // mode: 'walk' | 'idle' | 'ride'
  pose(i, x, y, z, rot, mode, ph) {
    const { B, R } = this;
    B.compose(this.v.set(x, y, z), this.q.setFromAxisAngle(UP, rot), this.s);
    const ride = mode === 'ride', hipX = ride ? -0.23 : 0, hipY = ride ? 1.05 : 0.9 + (mode === 'walk' ? Math.abs(Math.sin(ph)) * 0.025 : 0), lean = ride ? -0.24 : 0;
    R.multiplyMatrices(B, this.local(hipX, hipY, 0, lean));
    this.torso.set(i, R); this.head.set(i, R); this.extra[this.kind[i]].set(i, R);
    for (const s of [0, 1]) {
      const sd = s ? 1 : -1;
      let a1, a2;
      if (ride) {
        // 兩段式反向運動學：讓腳掌貼合踏板圓周
        const cp = ph + s * Math.PI, px = 0.02 + Math.cos(cp) * 0.15 - hipX, py = 0.37 - Math.sin(cp) * 0.15 - hipY;
        const D = Math.min(0.85, Math.hypot(px, py)), A = 0.44, C = 0.43, base = Math.atan2(px, -py);
        const k1 = Math.acos(clamp((A * A + D * D - C * C) / (2 * A * D), -1, 1)), k2 = Math.acos(clamp((A * A + C * C - D * D) / (2 * A * C), -1, 1));
        a1 = base + k1; a2 = a1 - (Math.PI - k2);
      } else { const w = mode === 'walk' ? Math.sin(ph + s * Math.PI) * 0.5 : 0; a1 = w; a2 = w - (mode === 'walk' ? Math.max(0, -Math.sin(ph + s * Math.PI + 0.7)) * 0.7 : 0); }
      R.multiplyMatrices(B, this.local(hipX, hipY, sd * 0.085, a1)); this.thigh.set(i * 2 + s, R);
      R.multiplyMatrices(B, this.local(hipX + Math.sin(a1) * 0.43, hipY - Math.cos(a1) * 0.43, sd * 0.085, a2)); this.shank.set(i * 2 + s, R);
      const wave = mode === 'idle' && s === 1 ? 2.5 + Math.sin(ph * 3) * 0.3 : null;
      const aa = ride ? 1.02 : mode === 'walk' ? -Math.sin(ph + s * Math.PI) * 0.45 : wave !== null && Math.sin(ph * 0.35) > 0.55 ? wave : 0.05;
      R.multiplyMatrices(B, this.local(hipX + (ride ? 0.12 : 0), hipY + (ride ? 0.47 : 0.5), sd * 0.2, aa)); this.arm.set(i * 2 + s, R);
    }
  }
  flush() { for (const p of [this.torso, this.head, this.thigh, this.shank, this.arm, ...Object.values(this.extra)]) p.flush(); }
}

export class Actors {
  constructor(scene, city, stations, router, world, quality) {
    this.scene = scene; this.city = city; this.stations = stations; this.router = router; this.world = world; this.q = quality;
    this.r = rng(2026);
    this.buildStations(); this.buildPins(); this.buildBoard(); this.buildPeople(); this.buildTraffic(); this.buildTruck();
    this.routeMesh = null;
  }

  // ---------- 站點 ----------
  buildStations() {
    const docks = [];
    const pads = new Kit();
    for (const s of this.stations) {
      const g = this.router.nearestSegment(s.x, s.z);
      let nx = s.x - g.x, nz = s.z - g.z;
      const d = Math.hypot(nx, nz) || 1; nx /= d; nz /= d;
      if (d < 0.5) { nx = Math.sin(g.a); nz = Math.cos(g.a); }
      const off = clamp(d, 8.5, 60), cx = g.x + nx * off, cz = g.z + nz * off;
      const n = Math.min(s.total, 28), rows = n > 14 ? 2 : 1, per = Math.ceil(n / rows), gap = 1.45;
      const ux = Math.cos(g.a), uz = -Math.sin(g.a);
      s.cx = cx; s.cz = cz; s.dir = g.a; s.nx = nx; s.nz = nz; s.docks = [];
      pads.at(cx + nx * (rows - 1) * 2.4, 0, cz + nz * (rows - 1) * 2.4, g.a);
      pads.box(per * gap + 3.2, 0.16, rows * 4.6 + 0.8, '#c9c6bc', 0, 0.36, 0); pads.box(per * gap + 3.4, 0.06, rows * 4.6 + 1, YEL, 0, 0.33, 0);
      const face = Math.atan2(-nz, nx); // 車頭朝離開道路方向
      for (let i = 0; i < n; i++) {
        const row = Math.floor(i / per), t = ((i % per) - (per - 1) / 2) * gap;
        const dk = { x: cx + ux * t + nx * (row * 4.7 + 1.5), z: cz + uz * t + nz * (row * 4.7 + 1.5), a: face, s };
        s.docks.push(dk); docks.push(dk);
      }
      s.totem = { x: cx + ux * (per * gap * 0.5 + 0.9), z: cz + uz * (per * gap * 0.5 + 0.9) };
    }
    this.scene.add(pads.mesh());
    this.docks = docks;
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new V3(P, P, P);
    this.compose = (x, y, z, a) => M.compose(new V3(x, y, z), Q.setFromAxisAngle(UP, a), S);
    this.dockM = new Inst(this.scene, dockGeo(), sharedLambert, docks.length, true);
    this.led = new Inst(this.scene, new THREE.BoxGeometry(0.03, 0.07, 0.2), new THREE.MeshBasicMaterial({ toneMapped: false }), docks.length);
    const tot = new Inst(this.scene, totemGeo(), sharedLambert, this.stations.length, true);
    this.stations.forEach((s, i) => tot.set(i, this.compose(s.totem.x, 0.4, s.totem.z, s.dir)));
    const parked = () => { const k = bikeFrame(); wheelKit(k, 0.55, 0.33, 11); wheelKit(k, -0.5, 0.33, 11); return k.geo(); };
    const pg = parked();
    this.bikes = new Inst(this.scene, pg, sharedLambert, docks.length, true);
    this.refreshDocks();
  }

  // 依即時車輛比例分配畫面中的車柱（畫面最多 28 柱，實際數字以看板為準）
  refreshDocks() {
    for (const s of this.stations) {
      const n = s.docks.length, k = n / Math.max(1, s.total);
      let y = Math.round(s.yb2 * k), e = Math.round(s.eyb * k);
      if (s.yb2 && !y) y = 1; if (s.eyb && !e) e = 1;
      while (y + e > n) { if (y > e) y--; else e--; }
      const order = rng(+s.id.slice(-4));
      const slots = s.docks.map((d) => [order(), d]).sort((a, b) => a[0] - b[0]).map((v) => v[1]);
      slots.forEach((d, i) => { d.bike = i < y ? 1 : i < y + e ? 2 : 0; });
      for (const d of s.docks) d.led = null;
    }
    this.placeDocks();
    if (this.pinColor) this.paintPins();
  }
  // 只繪製鏡頭附近站點的車柱與車輛，其餘以圖釘表示
  placeDocks(cam) {
    if (cam) this.eye = { x: cam.position.x, y: cam.position.y, z: cam.position.z };
    const e = this.eye || { x: 0, y: 5000, z: 0 }, c = new THREE.Color(), off = this._off ||= new THREE.Matrix4().makeTranslation(-0.075, 0.94, 0);
    let n = 0, b = 0;
    for (const s of this.stations) {
      if (Math.hypot(s.cx - e.x, s.cz - e.z, e.y) > 620) continue;
      for (const d of s.docks) {
        const m = this.compose(d.x, 0.42, d.z, d.a);
        this.dockM.set(n, m); this.led.set(n, m.multiply(off)); this.led.color(n, c.set(d.led || (d.bike ? '#35e07c' : '#dfeaff'))); n++;
        // 車尾朝道路，車頭前端靠近車柱
        if (d.bike) { this.bikes.set(b, this.compose(d.x - Math.cos(d.a) * 1.62, 0.44, d.z + Math.sin(d.a) * 1.62, d.a)); this.bikes.color(b, c.set(d.bike === 2 ? ORG : YEL)); b++; }
      }
    }
    this.dockM.m.count = this.led.m.count = n; this.bikes.m.count = b;
    for (const i of [this.dockM, this.led, this.bikes]) { i.flush(); if (i.m.instanceColor) i.m.instanceColor.needsUpdate = true; }
  }
  setDock(d, bike, led) { if (bike !== undefined) d.bike = bike; d.led = led; this.placeDocks(); }

  // ---------- 圖釘 ----------
  buildPins() {
    const n = this.stations.length, pos = new Float32Array(n * 3);
    this.stations.forEach((s, i) => { s.i = i; pos.set([s.cx, 7, s.cz], i * 3); });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.pinColor = new THREE.BufferAttribute(new Float32Array(n * 3), 3); this.pinSel = new THREE.BufferAttribute(new Float32Array(n), 1);
    g.setAttribute('color', this.pinColor); g.setAttribute('sel', this.pinSel);
    this.pinU = { dpr: { value: 1 }, vis: { value: 1 } };
    const m = new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, uniforms: this.pinU, vertexColors: true,
      vertexShader: 'attribute float sel; varying vec3 vC; varying float vS,vA; uniform float dpr; void main(){ vC=color; vS=sel; vec4 v=modelViewMatrix*vec4(position,1.); float d=-v.z; vA=smoothstep(28.,70.,d)*(1.-smoothstep(5200.,6500.,d)); float s=mix(34.,17.,smoothstep(250.,3200.,d))*(1.+sel*.5); gl_PointSize=s*1.5*dpr; gl_Position=projectionMatrix*v; gl_Position.y+=s*.5/600.*gl_Position.w; }',
      fragmentShader: `varying vec3 vC; varying float vS,vA; uniform float vis;
        void main(){ vec2 p=gl_PointCoord*2.-1.; vec2 q=p-vec2(0.,-.22); float r=length(q);
          float drop=min(r-.6, max(abs(p.x)-(.86-p.y)*.62, max(p.y-.86,-p.y)));
          float a=1.-smoothstep(-.03,.05,drop); if(a<.02) discard;
          vec3 c=mix(vec3(1.),vC,1.-smoothstep(-.14,-.09,drop)); 
          float w1=abs(length(q-vec2(-.2,.06))-.14)-.045, w2=abs(length(q-vec2(.2,.06))-.14)-.045;
          float bar=max(abs(q.y+.1)-.045,abs(q.x)-.2); c=mix(c,vec3(1.),1.-smoothstep(-.02,.03,min(min(w1,w2),bar)));
          gl_FragColor=vec4(c,a*vA*vis); 
          #include <colorspace_fragment>
        }`,
    });
    this.pins = new THREE.Points(g, m);
    this.pins.frustumCulled = false; this.pins.renderOrder = 20;
    this.scene.add(this.pins);
    this.paintPins();
    const bm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color('#ffc81e') }, k: { value: 1 } }, vertexShader: 'varying float h; void main(){ h=uv.y; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying float h; uniform vec3 c; uniform float k; void main(){ gl_FragColor=vec4(c,pow(1.-h,2.)*.3*k); }' });
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 5, 130, 20, 1, true), bm);
    this.beam.visible = false; this.scene.add(this.beam);
  }
  static level(s) { const a = s.yb2 + s.eyb; return s.off ? 'off' : a === 0 ? 'none' : a <= 3 ? 'low' : 'ok'; }
  paintPins() {
    const c = new THREE.Color(), C = { ok: '#0b8f86', low: '#e0a100', none: '#cf3b2e', off: '#7b8084' };
    this.stations.forEach((s, i) => { c.set(C[Actors.level(s)]); this.pinColor.setXYZ(i, c.r, c.g, c.b); });
    this.pinColor.needsUpdate = true;
  }

  // ---------- 站點看板（移動到目前選取的站）----------
  buildBoard() {
    const k = new Kit();
    for (const x of [-3.1, 3.1]) k.box(0.3, 6.6, 0.3, '#3a4447', x, 3.3, 0);
    k.box(7.6, 4.9, 0.3, '#22302f', 0, 5.4, 0); k.box(7.6, 0.28, 0.5, YEL, 0, 7.95, 0); k.box(4, 0.1, 1.5, '#17325a', 0, 8.5, 0, 0.5);
    this.board = new THREE.Group();
    this.board.add(k.mesh());
    this.boardTex = canvasTex(1024, 640, () => {});
    const m = new THREE.MeshBasicMaterial({ map: this.boardTex, toneMapped: false });
    for (const s of [1, -1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 4.5), m); p.position.set(0, 5.4, s * 0.17); if (s < 0) p.rotation.y = Math.PI; this.board.add(p); }
    this.board.visible = false;
    this.scene.add(this.board);
  }
  drawBoard(s, stamp) {
    const c = this.boardTex.image.getContext('2d'), F = '"Microsoft JhengHei","PingFang TC","Noto Sans TC",sans-serif';
    c.fillStyle = '#0c1a19'; c.fillRect(0, 0, 1024, 640); c.fillStyle = YEL; c.fillRect(0, 0, 1024, 120);
    c.fillStyle = '#17241f'; c.textBaseline = 'middle'; c.textAlign = 'left'; let z = 62; c.font = `800 ${z}px ${F}`;
    while (c.measureText(s.name).width > 960 && z > 26) { z -= 2; c.font = `800 ${z}px ${F}`; }
    c.fillText(s.name, 32, 62);
    [['2.0 一般車', s.yb2, YEL], ['2.0E 電輔車', s.eyb, '#ff9a4a'], ['可還空位', s.empty, '#6fe0c8']].forEach(([l, v, col], i) => {
      const x = 32 + i * 330; c.fillStyle = '#15302d'; c.fillRect(x, 150, 300, 350);
      c.fillStyle = '#cfe0db'; c.font = `600 42px ${F}`; c.fillText(l, x + 24, 200); c.fillStyle = col; c.font = `800 190px Bahnschrift,"DIN Alternate",${F}`; c.fillText(String(v), x + 24, 370);
    });
    c.fillStyle = '#9db8b1'; c.font = `500 36px ${F}`; c.fillText(stamp, 32, 570);
    this.boardTex.needsUpdate = true;
  }
  select(s, stamp) {
    this.pinSel.array.fill(0);
    if (s) {
      this.pinSel.array[s.i] = 1;
      const rows = s.docks.length > 14 ? 2 : 1, o = rows * 4.7 + 2;
      this.board.position.set(s.cx + s.nx * o, 0.3, s.cz + s.nz * o);
      this.board.rotation.y = Math.atan2(-s.nx, -s.nz);
      this.beam.position.set(s.cx, 65, s.cz);
      this.drawBoard(s, stamp);
    }
    this.board.visible = this.beam.visible = !!s;
    this.pinSel.needsUpdate = true;
  }

  // ---------- 人物與騎士 ----------
  buildPeople() {
    const r = this.r, nW = this.q.walkers, nR = this.q.riders;
    this.people = new People(this.scene, 1 + TALKERS.length + nW + nR);
    this.persons = [];
    let i = 1; // 0 號保留給使用者騎士
    this.people.dress(0, 'citizen', () => 0.05);
    for (const t of TALKERS) { this.people.dress(i, t.kind, r); this.persons.push({ i, ...t, talker: true, mode: 'idle', a: r() * 6.28, ph: r() * 20 }); i++; }
    const kinds = ['student', 'citizen', 'tourist', 'staff', 'citizen', 'student'], NAMES = { student: ['小宇', '佳穎', '柏翰'], citizen: ['美玲', '建宏', '淑芬', '家豪'], tourist: ['Emma', '健太', '小潔'], staff: ['阿勇', '小萍'] };
    const spots = [[-330, 135], [-560, 110], [-270, 47], [-600, -880], [183, -560], [905, -905], [1600, 800], [520, 1300], [-830, 1300], [-640, 690], [-200, 56], [140, -600]];
    for (let n = 0; n < nW; n++) {
      const kind = kinds[n % 6], sp = spots[n % spots.length], node = this.router.nearest(sp[0] + (r() - 0.5) * 160, sp[1] + (r() - 0.5) * 160);
      // 在路口之間隨機漫步，靠路側行走
      this.people.dress(i, kind, r);
      this.persons.push({ i, kind, name: NAMES[kind][n % NAMES[kind].length], text: TIPS[n % TIPS.length], mode: 'walk', node, prev: -1, next: this.step(node, -1), s: 0, ph: r() * 6, v: 1.5 + r() * 0.8, side: r() < 0.5 ? 1 : -1 });
      i++;
    }
    this.wheels = new Inst(this.scene, wheelKit(new Kit()).geo(), sharedLambert, (nR + 1) * 2);
    this.frames = new Inst(this.scene, bikeFrame().geo(), sharedLambert, nR + 1, true);
    const crank = new Kit(); for (const s of [-1, 1]) { crank.box(0.16, 0.02, 0.02, '#8a9092', s * 0.08, 0, s * 0.09); crank.box(0.1, 0.025, 0.09, '#23272a', s * 0.155, 0, s * 0.13); }
    this.cranks = new Inst(this.scene, crank.geo(), sharedLambert, nR + 1);
    this.riders = [];
    const near = this.stations.filter((s) => s.cx > -1700 && s.cx < 2200 && s.cz > -2200 && s.cz < 1900);
    for (let n = 0; n < nR; n++) {
      let route = null;
      for (let t = 0; t < 12 && !route; t++) {
        const a = near[Math.floor(r() * near.length)], b = near[Math.floor(r() * near.length)], d = Math.hypot(a.cx - b.cx, a.cz - b.cz);
        if (d > 380 && d < 1500) { route = this.router.route({ x: a.cx, z: a.cz }, { x: b.cx, z: b.cz }); if (route) { route.a = a; route.b = b; } }
      }
      if (!route) continue;
      const kind = kinds[n % 6], e = r() < 0.4;
      this.people.dress(i, kind, r);
      const rd = { i, slot: n + 1, path: new Path(route.pts), s: r() * route.length * 2, v: (e ? 5.2 : 4.2) * 1.25, kind, e, name: NAMES[kind][n % NAMES[kind].length], a: 0 };
      rd.text = `${e ? '我騎的是 2.0E 電輔車' : '我騎的是 2.0 一般車'}，從「${route.a.name}」到「${route.b.name}」，約 ${(route.length / 1000).toFixed(1)} 公里。${TIPS[(n * 3) % TIPS.length]}`;
      this.riders.push(rd); this.persons.push(rd);
      this.frames.color(rd.slot, new THREE.Color(e ? ORG : YEL));
      i++;
    }
    this.frames.color(0, new THREE.Color(YEL));
    this.hero = null;
    this.placeBike(0, 0, -50, 0, 0, 0, 0, true);
    // 對話圖示
    const g = new THREE.BufferGeometry(), pos = new Float32Array(TALKERS.length * 3);
    TALKERS.forEach((t, j) => pos.set([t.x, 5.4, t.z], j * 3));
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const tex = canvasTex(64, 64, (c) => { c.fillStyle = '#17241f'; c.beginPath(); c.roundRect(4, 4, 56, 44, 14); c.fill(); c.beginPath(); c.moveTo(24, 46); c.lineTo(32, 60); c.lineTo(40, 46); c.fill(); c.fillStyle = YEL; for (const x of [18, 32, 46]) { c.beginPath(); c.arc(x, 26, 4.6, 0, 7); c.fill(); } });
    this.bubbles = new THREE.Points(g, new THREE.PointsMaterial({ map: tex, size: 3.1, transparent: true, depthWrite: false, alphaTest: 0.1 }));
    this.scene.add(this.bubbles);
  }
  step(node, prev) { const o = this.router.adj[node].filter((e) => e[0] !== prev); const l = o.length ? o : this.router.adj[node]; return l[Math.floor(this.r() * l.length)]?.[0] ?? node; }
  placeBike(slot, x, y, z, a, wheel, crank, hide) {
    if (hide) { this.frames.set(slot, ZERO); this.cranks.set(slot, ZERO); this.wheels.set(slot * 2, ZERO); this.wheels.set(slot * 2 + 1, ZERO); return; }
    const B = this.compose(x, y, z, a).clone(), L = this._l ||= new THREE.Matrix4(), T = this._t ||= new THREE.Matrix4();
    this.frames.set(slot, B);
    [0.55, -0.5].forEach((o, j) => { L.makeRotationZ(-wheel); L.setPosition(o, 0.33, 0); this.wheels.set(slot * 2 + j, T.multiplyMatrices(B, L)); });
    L.makeRotationZ(-crank); L.setPosition(0.02, 0.32, 0); this.cranks.set(slot, T.multiplyMatrices(B, L));
  }

  // ---------- 汽機車 ----------
  buildTraffic() {
    const r = this.r, car = new Kit(), sc = new Kit();
    car.box(4.3, 0.75, 1.8, '#ffffff', 0, 0.72, 0); car.box(2.3, 0.62, 1.6, '#2b363c', -0.15, 1.36, 0); car.box(2.0, 0.08, 1.5, '#ffffff', -0.15, 1.7, 0);
    for (const x of [-1.35, 1.35]) for (const z of [-0.85, 0.85]) car.cyl(0.33, 0.33, 0.22, '#1d1f20', x, 0.33, z, 10, Math.PI / 2);
    for (const z of [-0.6, 0.6]) { car.box(0.06, 0.16, 0.36, '#fff7d8', 2.16, 0.78, z); car.box(0.06, 0.16, 0.36, '#d22b2b', -2.16, 0.78, z); }
    for (const x of [-0.6, 0.6]) sc.cyl(0.24, 0.24, 0.12, '#1d1f20', x, 0.24, 0, 10, Math.PI / 2);
    sc.box(0.9, 0.3, 0.3, '#ffffff', -0.25, 0.55, 0); sc.box(0.12, 0.7, 0.36, '#ffffff', 0.45, 0.65, 0, 0, 0, 0.25); sc.box(0.6, 0.1, 0.26, '#26292b', -0.25, 0.78, 0); sc.box(0.08, 0.06, 0.6, '#26292b', 0.4, 1.02, 0);
    sc.add(new THREE.CapsuleGeometry(0.17, 0.36, 3, 7), '#5c6f86', -0.2, 1.18, 0, 0, 0, -0.1); sc.ball(0.17, '#f2f2ee', -0.12, 1.65, 0, 1); sc.box(0.42, 0.13, 0.36, '#39424d', 0.02, 0.88, 0);
    const lines = this.city.roads.filter((f) => f[0] >= 1 && f[0] <= 2 && f[2]).map((f) => ({ w: f[1], path: new Path(pairs(f[4])) })).filter((l) => l.path.length > 220);
    const make = (geo, n, cols, vmin, vmax, lane) => {
      const im = new Inst(this.scene, geo, sharedLambert, n, true), list = [], c = new THREE.Color();
      for (let i = 0; i < n; i++) { const l = lines[Math.floor(r() * lines.length)]; list.push({ i, l, s: r() * l.path.length * 2, v: vmin + r() * (vmax - vmin), lane: l.w * (lane + r() * 0.04) }); im.color(i, c.set(cols[Math.floor(r() * cols.length)])); }
      return { im, list };
    };
    this.traffic = lines.length ? [
      make(car.geo(), this.q.cars, ['#f2f2ee', '#c9ced0', '#4a5358', '#a33a30', '#2d5f86', '#e8c34a'], 8, 13, 0.16),
      make(sc.geo(), this.q.cars, ['#f2f2ee', '#d9504a', '#2f8f9a', '#f0b429', '#39424d'], 7, 12, 0.33),
    ] : [];
  }
  buildTruck() {
    // 調度車：車斗載有黃、橘兩色車輛
    const s = this.stations.find((v) => v.id === '501401013');
    if (!s) return;
    const k = new Kit(), g = new THREE.Group(), ux = Math.cos(s.dir), uz = -Math.sin(s.dir);
    k.box(9, 0.4, 3.2, '#e8e6de', -1, 1.6, 0); k.box(3, 3.2, 3.2, YEL, 5, 2.4, 0); k.box(0.1, 1.2, 2.8, '#26323a', 6.52, 3.1, 0); k.box(1.8, 1, 3.24, '#26323a', 5.4, 3.1, 0);
    for (const z of [-1.55, 1.55]) k.box(9, 0.9, 0.1, '#0d7f83', -1, 2.2, z);
    for (const x of [-3.6, 4.8]) for (const z of [-1.4, 1.4]) k.cyl(0.75, 0.75, 0.5, '#1d1f20', x, 0.75, z, 12, Math.PI / 2);
    g.add(k.mesh());
    const bg = (() => { const b = bikeFrame(); wheelKit(b, 0.55, 0.33, 10); wheelKit(b, -0.5, 0.33, 10); return b.geo(); })();
    const im = new THREE.InstancedMesh(bg, sharedLambert, 6), M = new THREE.Matrix4(), c = new THREE.Color();
    for (let i = 0; i < 6; i++) { M.makeRotationY(Math.PI / 2).scale(new V3(1.5, 1.5, 1.5)); M.setPosition(-4.8 + i * 1.35, 1.8, 0); im.setMatrixAt(i, M); im.setColorAt(i, c.set(i % 3 === 2 ? ORG : YEL)); }
    g.add(im);
    g.position.set(s.cx - s.nx * 5 + ux * 24, 0.3, s.cz - s.nz * 5 + uz * 24); g.rotation.y = s.dir;
    this.scene.add(g);
  }

  // ---------- 規劃路線 ----------
  showRoute(route) {
    if (this.routeMesh) { this.scene.remove(this.routeMesh); this.routeMesh.geometry.dispose(); this.routeMesh = null; }
    if (!route) return;
    const o = newOut(); ribbon(o, route.pts, 3.4, 0.62);
    this.routeMat ||= new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { time: this.world.uTime },
      vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'varying vec2 vU; uniform float time; void main(){ float x=abs(vU.x-.5)*2.; float f=fract(vU.y*1.2-time*.9+x*.28); vec3 c=mix(vec3(.02,.5,.48),vec3(1.,.78,.1),step(.55,f)); gl_FragColor=vec4(c,.92*(1.-smoothstep(.88,1.,x))); }',
    });
    this.routeMesh = new THREE.Mesh(toGeo(o), this.routeMat);
    this.routeMesh.renderOrder = 3;
    this.scene.add(this.routeMesh);
  }

  // ---------- 每幀更新 ----------
  update(dt, t, cam) {
    const pp = this.people, N = this.router.nodes;
    for (const p of this.persons) {
      if (p.mode === 'idle') { p.y = 0.36; pp.pose(p.i, p.x, p.y, p.z, p.a + Math.sin(t * 0.4 + p.ph) * 0.35, 'idle', t + p.ph); continue; }
      if (p.mode !== 'walk') continue;
      const a = N[p.node], b = N[p.next], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 0.01;
      p.s += p.v * dt; p.ph += p.v * dt * 2.1;
      const k = clamp(p.s / L, 0, 1), dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L;
      p.x = a[0] + (b[0] - a[0]) * k - dz * 4.6 * p.side; p.z = a[1] + (b[1] - a[1]) * k + dx * 4.6 * p.side;
      let da = Math.atan2(-dz, dx) - (p.a ?? 0); da = Math.atan2(Math.sin(da), Math.cos(da)); p.a = (p.a ?? 0) + da * Math.min(1, dt * 5);
      p.sx = p.sx === undefined ? p.x : p.sx + (p.x - p.sx) * Math.min(1, dt * 3); p.sz = p.sz === undefined ? p.z : p.sz + (p.z - p.sz) * Math.min(1, dt * 3);
      p.x = p.sx; p.z = p.sz; p.y = 0.34;
      pp.pose(p.i, p.x, p.y, p.z, p.a, 'walk', p.ph);
      if (p.s >= L) { const nx = this.step(p.next, p.node); p.node = p.next; p.next = nx; p.s = 0; }
    }
    for (const r of this.riders) {
      const L = r.path.length; r.s = (r.s + r.v * dt) % (L * 2);
      const back = r.s > L, q = r.path.at(back ? L * 2 - r.s : r.s), dir = back ? q.a + Math.PI : q.a;
      let da = dir - r.a; da = Math.atan2(Math.sin(da), Math.cos(da)); r.a += da * Math.min(1, dt * 6);
      r.x = q.x + Math.sin(dir) * 2.3; r.z = q.z + Math.cos(dir) * 2.3; r.y = 0.34; // 靠右騎乘
      const w = r.s / (0.34 * P);
      this.placeBike(r.slot, r.x, r.y, r.z, r.a, w, w * 0.45);
      pp.pose(r.i, r.x, r.y, r.z, r.a, 'ride', w * 0.45);
    }
    const h = this.hero;
    if (h) { const w = h.s / (0.34 * P); this.placeBike(0, h.x, 0.36, h.z, h.a, w, w * 0.45); pp.pose(0, h.x, 0.36, h.z, h.a, 'ride', w * 0.45); } else { this.placeBike(0, 0, 0, 0, 0, 0, 0, true); pp.hide(0); }
    pp.flush(); this.frames.flush(); this.wheels.flush(); this.cranks.flush();
    for (const { im, list } of this.traffic) {
      for (const c of list) {
        const L = c.l.path.length; c.s = (c.s + c.v * dt) % (L * 2);
        const back = c.s > L, d = back ? L * 2 - c.s : c.s, q = c.l.path.at(d), a = back ? q.a + Math.PI : q.a, e = clamp(Math.min(d, L - d) / 12, 0, 1);
        const m = this.compose(q.x + Math.sin(a) * c.lane, 0.33, q.z + Math.cos(a) * c.lane, a);
        im.set(c.i, e < 1 ? m.clone().scale(new V3(e, e, e)) : m);
      }
      im.flush();
    }
    const low = cam.position.y < 900;
    for (const i of [pp.torso, pp.head, pp.thigh, pp.shank, pp.arm, ...Object.values(pp.extra), this.frames, this.wheels, this.cranks]) i.m.visible = low;
    this.bubbles.visible = cam.position.y < 420;
    const e = this.eye, c = cam.position;
    if (!e || Math.hypot(c.x - e.x, c.y - e.y, c.z - e.z) > 45) this.placeDocks(cam);
    if (this.beam.visible) this.beam.material.uniforms.k.value = clamp((Math.hypot(c.x - this.beam.position.x, c.z - this.beam.position.z) - 90) / 260, 0, 1);
  }

  // ---------- 點選（以螢幕距離判定，觸控友善）----------
  pick(px, py, w, h, cam, tol = 30) {
    const v = new V3(), out = [];
    const test = (x, y, z, max, payload, bias) => {
      v.set(x, y, z); const d = v.distanceTo(cam.position); if (d > max) return;
      v.project(cam); if (v.z > 1) return;
      const s = Math.hypot((v.x * 0.5 + 0.5) * w - px, (-v.y * 0.5 + 0.5) * h - py);
      const near = Math.max(tol, 900 / d); // 近距離時放寬
      if (s < near) out.push({ s: s * bias + d * 0.01, ...payload });
    };
    for (const p of this.persons) if (p.x !== undefined) { test(p.x, (p.y || 0) + 2, p.z, 330, { person: p }, p.talker ? 0.7 : 1); if (p.talker) test(p.x, 5.4, p.z, 330, { person: p }, 0.7); }
    for (const s of this.stations) { const d = Math.hypot(s.cx - cam.position.x, s.cz - cam.position.z); if (d > 70) test(s.cx, 7 + d * 0.012, s.cz, 5500, { station: s }, 1); else for (const k of s.docks) test(k.x, 1.4, k.z, 90, { dock: k, station: s }, 1); }
    out.sort((a, b) => a.s - b.s);
    return out[0] || null;
  }
}
export { KIND_LABEL };
