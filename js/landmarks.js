// 地標模型：依 OSM 平面位置與朝向放置，外觀為意象化重塑
import * as THREE from 'three';
import { Kit, canvasTex, pairs, rng } from './util.js';

const FONT = '"Microsoft JhengHei","PingFang TC","Noto Sans TC",sans-serif';

export class Landmarks {
  constructor(scene, world, city) {
    this.scene = scene; this.world = world; this.city = city;
    this.glass = new THREE.MeshPhongMaterial({ color: 0x9fc6cf, transparent: true, opacity: 0.5, shininess: 120, specular: 0xffffff, emissive: 0xffc777, emissiveIntensity: 0, side: THREE.DoubleSide, depthWrite: false });
    this.lit = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0xffffff, emissiveIntensity: 0 });
    this.lit.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= diffuseColor.rgb;'); };
    world.nightMats.push({ mat: this.glass, day: 0, night: 0.55 }, { mat: this.lit, day: 0.12, night: 1.5 });
    this.glow = [];
    this.station(); this.market(); this.temple(); this.village(); this.gate();
    this.library(); this.hall(); this.countyPark(); this.fuxing(); this.river();
    this.glowPoints();
  }

  group(x, z, rot = 0) {
    const g = new THREE.Group();
    g.position.set(x, 0, z); g.rotation.y = rot;
    this.scene.add(g);
    return g;
  }
  glassBox(g, w, h, d, x, y, z, ry = 0) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), this.glass);
    m.position.set(x, y, z); m.rotation.y = ry; m.renderOrder = 2;
    g.add(m);
    return m;
  }
  sign(g, text, w, h, x, y, z, ry = 0, bg = '#17403a', fg = '#ffffff') {
    const t = canvasTex(1024, Math.round((1024 * h) / w), (c, W, H) => {
      c.fillStyle = bg; c.fillRect(0, 0, W, H);
      c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle';
      let s = H * 0.68;
      c.font = `800 ${s}px ${FONT}`;
      const tw = c.measureText(text).width;
      if (tw > W * 0.9) { s *= (W * 0.9) / tw; c.font = `800 ${s}px ${FONT}`; }
      c.fillText(text, W / 2, H / 2 + s * 0.04);
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t }));
    m.position.set(x, y, z); m.rotation.y = ry;
    g.add(m);
  }
  lamp(g, x, y, z, color = 0xffc070, size = 1) {
    const v = new THREE.Vector3(x, y, z);
    g.updateMatrixWorld(); g.localToWorld(v);
    this.glow.push([v.x, v.y, v.z, color, size]);
  }

  station() {
    const g = this.group(-445, 177, -0.137), k = new Kit(), L = 316;
    // 高架月台層與下方穿堂
    k.box(L, 1.4, 40, '#c9c6bb', 0, 8.4, 0);
    for (const z of [-13.5, 13.5]) k.box(L - 20, 1.1, 7, '#dcd8cb', 0, 10.4, z);
    for (let i = 0; i <= 14; i++) for (const z of [-17, 17]) k.box(1.6, 8, 1.6, '#b9b5a8', -L / 2 + 8 + i * 21.4, 4, z);
    k.box(150, 0.5, 74, '#d6cfbf', 0, 0.35, 0);
    // 拱形屋頂：以連續折板組成波浪
    const seg = 26;
    for (let i = 0; i < seg; i++) {
      const x = -L / 2 + 14 + (i + 0.5) * ((L - 28) / seg), hh = 17.5 + Math.sin((i / (seg - 1)) * Math.PI) * 6 + Math.sin(i * 0.9) * 0.6;
      const N = 8;
      for (let j = 0; j < N; j++) {
        const a0 = (j / N) * Math.PI, a1 = ((j + 1) / N) * Math.PI, R = 23;
        const z0 = -Math.cos(a0) * R, z1 = -Math.cos(a1) * R, y0 = 12 + Math.sin(a0) * (hh - 12), y1 = 12 + Math.sin(a1) * (hh - 12);
        const len = Math.hypot(z1 - z0, y1 - y0);
        k.box((L - 28) / seg - (j > 2 && j < 5 ? 2.4 : 0.5), 0.45, len + 0.3, j % 2 ? '#f4f3ee' : '#e6e4dc', x, (y0 + y1) / 2, (z0 + z1) / 2, -Math.atan2(y1 - y0, z1 - z0));
      }
      if (i % 2 === 0) for (const s of [-1, 1]) k.tube([x, 9, s * 19], [x, 13, s * 23], 0.4, '#f4f3ee');
    }
    for (const s of [-1, 1]) { k.box(56, 0.7, 13, '#f4f3ee', 0, 7.2, s * 29); for (const x of [-26, -9, 9, 26]) k.cyl(0.4, 0.4, 7, '#e6e4dc', x, 3.5, s * 34.5, 8); }
    g.add(k.mesh());
    this.glassBox(g, 110, 7, 30, 0, 4.2, 0);
    this.sign(g, '屏東車站', 22, 4.4, 0, 9.9, 35.8, 0, '#1b4e8a');
    this.sign(g, '屏東車站', 22, 4.4, 0, 9.9, -35.8, Math.PI, '#1b4e8a');
    for (let x = -50; x <= 50; x += 12) for (const s of [-1, 1]) this.lamp(g, x, 6.4, s * 30);
    for (let x = -140; x <= 140; x += 20) for (const s of [-1, 1]) this.lamp(g, x, 12.5, s * 14, 0xdfeaff);
    // 屏東轉運站：月台雨遮與公車
    const b = this.group(-552, 106, -0.157), t = new Kit();
    t.box(96, 0.4, 34, '#8c8d8a', 0, 0.3, 0);
    for (const z of [-10, 4]) { t.box(84, 0.5, 6, '#f0eee6', 0, 5.6, z, 0.08); for (let x = -38; x <= 38; x += 12.6) t.cyl(0.22, 0.22, 5.4, '#2f6f62', x, 2.7, z, 6); t.box(84, 0.5, 4, '#d7d2c4', 0, 0.6, z); }
    [[-28, -4, '#2d8f66'], [-6, -4, '#e8e4da'], [20, -4, '#2d6fae'], [6, 10, '#f0a92e'], [30, 10, '#2d8f66']].forEach(([x, z, c]) => {
      t.box(11.5, 2.7, 2.7, c, x, 2.1, z); t.box(10.6, 1.05, 2.76, '#26323a', x, 2.6, z); t.box(11.6, 0.3, 2.74, '#f4f2ea', x, 1.2, z);
      for (const wx of [-3.6, 3.4]) for (const s of [-1, 1]) t.cyl(0.5, 0.5, 0.35, '#1d1f20', x + wx, 0.6, z + s * 1.25, 10, Math.PI / 2);
    });
    b.add(t.mesh());
    this.sign(b, '屏東轉運站', 16, 2.4, 0, 7.4, 7.2, 0, '#17403a');
  }

  market() {
    const k = new Kit(), lit = new Kit(), r = rng(4), COLS = ['#d23b2b', '#f0b429', '#2f8f6a', '#2f6fb5', '#e2762b', '#f2efe6'];
    // 攤位避開與其他道路交會的路口
    const cross = this.city.roads.filter((q) => q[2] !== '民族路').map((q) => [q[1] / 2 + 3, pairs(q[4])]).filter((q) => q[1].some((v) => v[0] > -460 && v[0] < -50 && v[1] > -40 && v[1] < 140));
    const near = (x, z) => cross.some(([m, p]) => p.some((b, i) => {
      if (!i) return false;
      const a = p[i - 1], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
      return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) < m;
    }));
    for (const [, w, name, , f] of this.city.roads) {
      if (name !== '民族路') continue;
      const p = pairs(f);
      for (let i = 1; i < p.length; i++) {
        const [ax, az] = p[i - 1], [bx, bz] = p[i], L = Math.hypot(bx - ax, bz - az), a = Math.atan2(-(bz - az), bx - ax);
        for (let s = 3; s < L - 2; s += 5.2) {
          const x = ax + ((bx - ax) * s) / L, z = az + ((bz - az) * s) / L;
          if (x < -396 || x > -110 || near(x, z)) continue;
          for (const sd of [-1, 1]) {
            if (r() < 0.12) continue;
            const o = sd * (w / 2 - 0.4), px = x - ((bz - az) / L) * o, pz = z + ((bx - ax) / L) * o, c = COLS[Math.floor(r() * 6)];
            k.at(px, 0.3, pz, a);
            k.box(3.6, 1.1, 1.7, '#c9cdcc', 0, 0.7, 0); k.box(3.7, 0.5, 1.75, c, 0, 0.75, 0);
            for (const [u, v] of [[-1.9, -1.1], [1.9, -1.1], [-1.9, 1.1], [1.9, 1.1]]) k.cyl(0.05, 0.05, 3, '#8f9594', u, 1.5, v, 4);
            k.hip(4.5, 3, 0.7, c, 0, 3, 0);
            for (let q = 0; q < 3; q++) k.box(0.45, 0.35, 0.45, ['#e8a93c', '#9b4a2a', '#dfe6d0'][q], -1 + q, 1.45, 0);
            lit.at(px, 0.3, pz, a).box(3.2, 0.62, 0.08, c === '#f2efe6' ? '#fff3cf' : c, 0, 2.7, -sd * 1.45);
            this.glow.push([px, 3, pz, 0xffc070, 0.8]);
          }
          // 橫越街道的燈籠
          if (Math.floor(s / 5.2) % 3 === 0) for (let u = -4; u <= 4; u++) {
            const o = (u / 4) * (w / 2 + 1), lx = x - ((bz - az) / L) * o, lz = z + ((bx - ax) / L) * o, ly = 6.6 + Math.abs(u) * 0.22;
            lit.at(lx, ly, lz).ball(0.48, u % 2 ? '#e0402c' : '#f4a72b', 0, 0, 0, 1);
            if (u % 2 === 0) this.glow.push([lx, ly, lz, 0xff8040, 0.5]);
          }
        }
      }
    }
    if (k.parts.length) this.scene.add(k.mesh(), lit.mesh(this.lit, false));
  }

  temple() {
    const g = this.group(-447, -47, -0.13), k = new Kit(), O = '#d9792b', R = '#b3261e';
    k.box(44, 1, 34, '#cfc8b8', 0, 0.5, 0);
    const roof = (w, d, y, z) => {
      k.hip(w, d, 3.4, O, 0, y, z, 0.62); k.box(w * 0.62, 0.7, 0.7, '#2f7f6a', 0, y + 3.5, z);
      for (const s of [-1, 1]) { k.box(3.2, 0.5, 0.5, '#2f7f6a', s * (w * 0.34), y + 4.1, z, 0, 0, s * 0.55); k.box(2.6, 0.4, 0.5, '#e8b23a', s * (w / 2 - 0.6), y + 0.5, z + d / 2, 0, 0, s * 0.5); }
      k.ball(0.8, '#f0c23c', 0, y + 4.4, z);
    };
    for (const [w, d, z] of [[34, 9, 9], [36, 13, -7]]) {
      k.box(w - 4, 7, d - 2, '#e8d7b8', 0, 4.4, z);
      for (let x = -w / 2 + 2; x <= w / 2 - 2; x += 5) k.cyl(0.55, 0.55, 7, R, x, 4.4, z + d / 2, 8);
      k.box(w - 2, 1, d, R, 0, 8.1, z); roof(w + 3, d + 4, 8.4, z);
    }
    k.box(18, 3, 7, '#e8d7b8', 0, 13, -7); roof(23, 11, 14.4, -7);
    k.box(6, 5, 0.6, '#7d1a14', 0, 3.6, 13.2); k.cyl(1.3, 0.9, 1.6, '#c79a3a', 0, 1.8, 18, 10);
    g.add(k.mesh());
    this.sign(g, '慈鳳宮', 7, 1.8, 0, 8.1, 15.1, 0, '#7d1a14', '#f6cf5a');
    for (let x = -15; x <= 15; x += 5) this.lamp(g, x, 6.8, 14.8, 0xff7040, 0.9);
  }

  village() {
    const g = this.group(-655, -872), k = new Kit();
    // 園區入口字牆與圍籬
    k.box(24, 0.5, 3, '#bdb5a4', 88, 0.4, 66); k.box(22, 3.6, 0.8, '#8d5a3c', 88, 2.2, 66);
    g.add(k.mesh());
    this.sign(g, '勝利星村', 18, 3, 88, 2.3, 66.45, 0, '#8d5a3c', '#fff2d4');
    for (let i = 0; i < 18; i++) this.lamp(g, -60 + i * 11, 3.2, i % 2 ? -44 : 12, 0xffbf73, 0.9);
    // 將軍之屋門柱與前庭
    const h = this.group(-617, -892), m = new Kit();
    m.box(18, 0.15, 9, '#cbb891', 0, 0.35, 1);
    for (const x of [-2.4, 2.4]) m.box(0.9, 2.7, 0.9, '#c8b896', x, 1.6, 7);
    for (const s of [-1, 1]) m.box(7, 1.5, 0.35, '#c8b896', s * 6.4, 1, 7);
    h.add(m.mesh());
    this.sign(h, '將軍之屋', 3.6, 0.9, 0, 3.6, 7, 0, '#33413c', '#fff2d4');
  }

  gate() {
    const g = this.group(140, -641, 0.12), k = new Kit(), S = '#c3a98a', B = '#a65a3e';
    const sh = new THREE.Shape([new THREE.Vector2(-8, 0), new THREE.Vector2(-2.3, 0), new THREE.Vector2(-2.3, 3.4)]);
    sh.absarc(0, 3.4, 2.3, Math.PI, 0, true);
    sh.lineTo(2.3, 0); sh.lineTo(8, 0); sh.lineTo(7.4, 8.4); sh.lineTo(-7.4, 8.4); sh.closePath();
    const e = new THREE.ExtrudeGeometry(sh, { depth: 7, bevelEnabled: false, curveSegments: 12 });
    e.translate(0, 0.3, -3.5);
    k.add(e, S);
    k.box(15.4, 0.5, 7.6, B, 0, 8.7, 0);
    for (let x = -7; x <= 7; x += 2) for (const z of [-3.4, 3.4]) k.box(1.2, 1.3, 0.7, B, x, 9.6, z);
    for (let z = -1.6; z <= 1.6; z += 1.6) for (const x of [-7.1, 7.1]) k.box(0.7, 1.3, 1, B, x, 9.6, z);
    for (const x of [-7.7, 7.7]) for (const z of [-3.6, 3.6]) k.box(0.7, 8.2, 0.5, B, x * 0.985, 4.4, z);
    k.box(34, 0.2, 26, '#cfc4a8', 0, 0.22, 0);
    for (let i = 0; i < 9; i++) { k.box(1.4, 2.1, 6, '#b99b7b', -10.4 - i * 0.2, 1.1 - i * 0.05, 0); }
    g.add(k.mesh());
    this.sign(g, '朝陽門', 4.2, 1.3, 0, 7, 3.65, 0, '#6b3b28', '#f3dfb4');
    this.sign(g, '朝陽門', 4.2, 1.3, 0, 7, -3.65, Math.PI, '#6b3b28', '#f3dfb4');
    for (const x of [-9, 9]) for (const z of [-6, 6]) this.lamp(g, x, 1, z, 0xffb060, 1.4);
  }

  library() {
    const g = this.group(909, -958, -0.307), k = new Kit(), K = '#2a2e30';
    k.box(40, 20, 26, '#e9e7df', 0, 10, -8); k.box(41, 1, 27, '#d4d1c6', 0, 20.4, -8);
    for (let f = 0; f < 5; f++) for (let x = -17; x <= 17; x += 4.25) k.box(2.6, 1.9, 0.3, '#6e8b95', x, 3 + f * 4, -21.1);
    // 南側挑高玻璃大廳與黑色鋼構
    for (let x = -24; x <= 24; x += 4) { k.box(0.4, 13, 0.4, K, x, 6.5, 22); k.box(0.4, 0.5, 18, K, x, 13, 13.4); k.tube([x, 13, 22], [x, 9.5, 26], 0.16, K, 5); }
    k.box(50, 0.55, 20, K, 0, 13.4, 14); k.box(50, 0.3, 0.4, K, 0, 6.6, 22); k.box(50, 0.3, 0.4, K, 0, 9.8, 22);
    k.box(62, 0.3, 44, '#c9c4b4', 0, 0.25, 6);
    for (let f = 0; f < 2; f++) { k.box(46, 0.35, 12, '#c7a77c', 0, 4.6 + f * 4.4, 11); for (let i = 0; i < 9; i++) k.box(3.4, 2.1, 0.7, ['#a0522d', '#3d6b5c', '#c98a2e'][i % 3], -19 + i * 4.8, 5.9 + f * 4.4 - 4.4 * f * 0, 8 + f * 1.5); }
    // 老樟樹
    for (const [x, z, s] of [[-32, 24, 1.5], [-18, 33, 1.7], [2, 35, 1.4], [20, 33, 1.8], [33, 22, 1.5], [36, 2, 1.6], [-36, 2, 1.6], [-34, -18, 1.4]]) {
      k.cyl(0.5 * s, 0.8 * s, 6 * s, '#5d4a38', x, 3 * s, z, 6); k.ball(4.2 * s, '#4f7f3a', x, 7.6 * s, z); k.ball(3.1 * s, '#5f9144', x + 2.6 * s, 8.6 * s, z + 1.2 * s); k.ball(2.8 * s, '#457433', x - 2.4 * s, 7 * s, z - 1.6 * s);
    }
    g.add(k.mesh());
    this.glassBox(g, 48, 12.6, 17, 0, 6.6, 13.4);
    this.sign(g, '屏東總圖', 13, 2.6, 0, 17, 5.2, 0, '#e9e7df', '#2a2e30');
    for (let x = -20; x <= 20; x += 8) this.lamp(g, x, 8, 14, 0xffd08a, 1.6);
  }

  hall() {
    const g = this.group(1575, 739, -0.536), k = new Kit(), W = '#e9e2d3', T = '#b5654a', D = '#4a4541';
    const slab = (w, h0, h1, d, x, z, c) => {
      // 斜屋頂量體
      const s = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(w / 2, h1), new THREE.Vector2(-w / 2, h0)]);
      const e = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }); e.translate(0, 0, -d / 2);
      k.add(e, c, x, 0, z);
      k.box(Math.hypot(w, h1 - h0) + 1.6, 0.7, d + 1.6, D, x, (h0 + h1) / 2 + 0.4, z, 0, 0, Math.atan2(h1 - h0, w));
    };
    slab(62, 15, 27, 34, -26, -14, W); slab(44, 24, 14, 32, 36, -13, T); k.box(24, 12, 20, D, 2, 28, -16);
    slab(24, 9, 14, 32, -46, 16, T); slab(24, 13, 9, 32, 48, 16, W);
    k.box(130, 0.3, 74, '#cbbfa6', 0, 0.25, 6);
    k.box(66, 0.6, 12, D, 1, 9.4, 8); for (let x = -28; x <= 30; x += 7) k.cyl(0.35, 0.35, 9.2, '#d8cbb2', x, 4.6, 13, 8);
    // 廣場階梯與管風琴意象
    for (let i = 0; i < 5; i++) k.box(50 - i * 6, 0.35, 2.2, '#ddd3bd', 1, 0.5 + i * 0.35, 30 - i * 2.2);
    for (let i = 0; i < 17; i++) { const h = 6 + 5 * Math.abs(Math.sin(i * 0.5)); k.cyl(0.42, 0.3, h, '#d8c078', -15 + i * 2, 10 + h / 2, 5.4, 8); }
    g.add(k.mesh());
    this.glassBox(g, 64, 8.6, 3, 1, 4.7, 5);
    this.sign(g, '屏東演藝廳', 20, 3.2, -46, 6.8, 32.2, 0, '#b5654a', '#fff2dc');
    for (let x = -28; x <= 30; x += 7) this.lamp(g, x, 8.4, 11, 0xffc87c, 1.4);
    for (let i = 0; i < 10; i++) this.lamp(g, -50 + i * 11, 1.2, 38, 0xffb060, 1);
  }

  countyPark() {
    const g = this.group(523, 1262, -0.337), k = new Kit(), C = '#a8a396', C2 = '#8f8b80', r = rng(8);
    // 紙漿廠遺構：柱列、殘梁、下沉地坑與紅磚牆
    k.box(116, 0.25, 62, '#bdb6a3', 0, 0.24, 0);
    for (let i = 0; i < 9; i++) for (let j = 0; j < 4; j++) {
      const h = r() < 0.72 ? 9.5 : 4 + r() * 3, x = -48 + i * 12, z = -24 + j * 16;
      k.box(1.2, h, 1.2, C, x, h / 2, z);
      if (h > 9 && i < 8 && r() < 0.75) k.box(12, 1, 0.9, C2, x + 6, 9.2, z);
      if (h > 9 && j < 3 && r() < 0.6) k.box(0.9, 0.9, 16, C2, x, 8.9, z + 8);
    }
    k.box(30, 0.3, 18, '#5b5a52', -14, 0.4, 0); for (const [w, d, x, z] of [[32, 1, -14, -9.5], [32, 1, -14, 9.5], [1, 20, -30, 0], [1, 20, 2, 0]]) k.box(w, 1.6, d, C, x, 0.9, z);
    k.box(26, 6, 0.8, '#9c5a42', 38, 3, -30); k.box(14, 3.4, 0.8, '#9c5a42', 14, 1.7, -30); k.box(0.8, 5, 20, '#9c5a42', 54, 2.5, -18);
    for (const [x, z, R] of [[30, 6, 7], [44, 20, 5], [-42, 24, 6], [22, 24, 4]]) { k.cyl(R, R, 0.9, '#d2cab5', x, 0.6, z, 28); k.cyl(R - 0.7, R - 0.7, 1.05, '#6f9b45', x, 0.62, z, 28); for (let i = 0; i < 5; i++) k.ball(1.1, ['#c9507a', '#e0a63a', '#5f9144'][i % 3], x + Math.cos(i * 1.25) * R * 0.5, 1.7, z + Math.sin(i * 1.25) * R * 0.5); }
    // 觀景塔
    for (let a = 0; a < 6; a++) k.tube([-62 + Math.cos(a * 1.047) * 5, 0, -10 + Math.sin(a * 1.047) * 5], [-62 + Math.cos(a * 1.047 + 0.6) * 4, 20, -10 + Math.sin(a * 1.047 + 0.6) * 4], 0.32, '#e8e3d4');
    k.cyl(6.4, 6.4, 0.7, '#c07a4a', -62, 12, -10, 20); k.cyl(6.8, 6.8, 0.7, '#c07a4a', -62, 20, -10, 20);
    for (let i = 0; i < 44; i++) { const a = i * 0.36; k.box(2.2, 0.18, 0.9, '#8a5a3a', -62 + Math.cos(a) * 3.2, 0.5 + i * 0.44, -10 + Math.sin(a) * 3.2, 0, -a); }
    g.add(k.mesh());
    this.sign(g, '屏東縣民公園', 18, 2.6, 0, 3, 33, 0, '#6a675d', '#f7f0dc');
    for (let i = 0; i < 9; i++) for (const z of [-24, 24]) this.lamp(g, -48 + i * 12, 1.2, z, i % 2 ? 0xffb060 : 0x9fd8c8, 1.3);
    // 地景劇場：弧形草階
    const t = this.group(180, 1470, 0.2), m = new Kit();
    for (let i = 0; i < 6; i++) { const s = new THREE.RingGeometry(16 + i * 4.4, 19.6 + i * 4.4, 40, 1, Math.PI * 1.05, Math.PI * 0.9); s.rotateX(-Math.PI / 2); m.add(s, i % 2 ? '#7fa650' : '#d2cab5', 0, 0.6 + i * 0.55, 0); }
    m.cyl(13, 13, 0.6, '#c9bfa6', 0, 0.4, 0, 32);
    t.add(m.mesh());
  }

  fuxing() {
    const g = this.group(-795, 1262, 0.2), k = new Kit(), Y = ['#f0b429', '#e2762b', '#2f8f9a', '#d9504a'];
    k.cyl(24, 24, 0.3, '#d9c08e', 0, 0.25, 0, 40);
    for (const [x, z, R, c] of [[-9, -5, 7.5, '#7fb04f'], [9, 3, 6, '#e2944a'], [-2, 12, 4.5, '#3f9a9c']]) { const s = new THREE.SphereGeometry(R, 20, 8, 0, 6.283, 0, Math.PI / 2); s.scale(1, 0.42, 1); k.add(s, c, x, 0.3, z); }
    // 溜滑梯塔與鞦韆
    for (const [x, z] of [[-9, -5]]) { for (const [u, v] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) k.cyl(0.18, 0.18, 9, '#7a5b42', x + u, 6, z + v, 6); k.box(5, 0.3, 5, '#c98a4a', x, 7, z); k.hip(6.4, 6.4, 2, Y[3], x, 10.4, z); k.box(1.9, 0.2, 10, Y[0], x + 7, 3.9, z, 0, Math.PI / 2, 0); k.tube([x + 2, 7.1, z], [x + 13, 0.7, z + 3], 0.75, Y[0], 10); }
    for (const x of [12, 18]) { k.tube([x, 0, -14], [x, 5, -12], 0.15, Y[2]); k.tube([x, 0, -10], [x, 5, -12], 0.15, Y[2]); }
    k.tube([12, 5, -12], [18, 5, -12], 0.15, Y[2]); for (const x of [13.6, 16.4]) { k.box(0.05, 3.6, 0.05, '#555', x, 3.2, -12); k.box(1, 0.1, 0.5, Y[1], x, 1.4, -12); }
    // 溜冰場
    const ring = new THREE.RingGeometry(7, 13, 44); ring.scale(1.7, 1, 1); ring.rotateX(-Math.PI / 2);
    k.add(ring, '#4f8fb0', 42, 0.45, -6);
    g.add(k.mesh());
    this.sign(g, '復興公園', 9, 2, 0, 2.2, 25, 0, '#2f8f9a');
    for (let i = 0; i < 12; i++) this.lamp(g, Math.cos(i * 0.52) * 25, 3, Math.sin(i * 0.52) * 25, 0xffd090, 1.1);
  }

  river() {
    // 萬年溪兩岸步道、欄杆燈與水岸平台
    const k = new Kit();
    for (const [w, name, f] of this.city.rivers) {
      if (name !== '萬年溪') continue;
      const p = pairs(f);
      let acc = 0;
      for (let i = 1; i < p.length; i++) {
        const [ax, az] = p[i - 1], [bx, bz] = p[i], L = Math.hypot(bx - ax, bz - az) || 1, a = Math.atan2(-(bz - az), bx - ax);
        while (acc < L) {
          const x = ax + ((bx - ax) * acc) / L, z = az + ((bz - az) * acc) / L;
          for (const s of [-1, 1]) {
            const nx = (-(bz - az) / L) * s, nz = ((bx - ax) / L) * s, o = w / 2 + 2.6;
            k.at(x + nx * o, 0, z + nz * o, a);
            k.box(0.22, 1.3, 0.22, '#5b4a3a', 0, 0.8, 0); k.box(8, 0.14, 0.14, '#8a6a4c', 0, 1.35, 0);
            k.box(8.1, 0.1, 2.4, '#b58f63', 0, 0.24, s * 1.9);
            if (Math.floor(acc / 8) % 2 === 0) this.glow.push([x + nx * o, 1.7, z + nz * o, s > 0 ? 0xffc070 : 0x8fe0d0, 0.75]);
          }
          acc += 8;
        }
        acc -= L;
      }
    }
    this.scene.add(k.mesh());
    const g = this.group(-650, 599, 0.46), m = new Kit();
    m.box(26, 0.4, 12, '#b58f63', 0, 0.45, 0);
    for (let i = 0; i < 7; i++) { for (const z of [-4, 4]) m.box(0.35, 4.2, 0.35, '#6b4c34', -11 + i * 3.7, 2.6, z); m.box(0.3, 0.3, 10, '#8a6a4c', -11 + i * 3.7, 4.8, 0); }
    for (let z = -4.4; z <= 4.4; z += 1.1) m.box(25, 0.14, 0.2, '#8a6a4c', 0, 5.05, z);
    g.add(m.mesh());
    this.sign(g, '萬年公園', 8, 1.7, 0, 6, 5.2, 0, '#17403a');
  }

  glowPoints() {
    const n = this.glow.length, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), c = new THREE.Color();
    this.glow.forEach(([x, y, z, k, s], i) => { pos.set([x, y, z], i * 3); c.set(k).multiplyScalar(s); col.set([c.r, c.g, c.b], i * 3); });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const m = new THREE.PointsMaterial({ map: this.world.glowTex, size: 9, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
    this.scene.add(new THREE.Points(g, m));
    this.world.nightMats.push({ mat: m, day: 0, night: 0.9, prop: 'opacity' });
  }
}
