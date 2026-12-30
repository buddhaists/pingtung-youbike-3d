// 將 OpenStreetMap（ODbL）與 YouBike 公開站點清單轉成網站使用的輕量資料。
// 用法：node tools/build-map-data.mjs <osm.json> <osm-landuse.json> <station-yb2.json>
// 輸出：data/city.json、data/stations.json
// 座標系：以屏東市中心為原點，單位公尺，x 向東、z 向南；輸出為 0.1 公尺整數。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [osmFile, landFile, stationFile] = process.argv.slice(2);
if (!stationFile) {
  console.error('用法：node tools/build-map-data.mjs <osm.json> <osm-landuse.json> <station-yb2.json>');
  process.exit(1);
}
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const CENTER = [22.6705, 120.4905];
const KX = 111320 * Math.cos((CENTER[0] * Math.PI) / 180);
const KZ = 110740;
const BOX = { x0: -3300, x1: 3000, z0: -3000, z1: 2500 };

const toXZ = (g) => [(g.lon - CENTER[1]) * KX, -(g.lat - CENTER[0]) * KZ];
const q = (v) => Math.round(v * 10);
const flat = (pts) => pts.flatMap(([x, z]) => [q(x), q(z)]);
const inBox = ([x, z], m = 0) => x > BOX.x0 - m && x < BOX.x1 + m && z > BOX.z0 - m && z < BOX.z1 + m;
let seed = 20230201;
const rnd = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const elements = JSON.parse(fs.readFileSync(osmFile)).elements;
const landuse = JSON.parse(fs.readFileSync(landFile)).elements;

// ---- 佔用網格：避免填充建物壓到道路、水域、公園與地標 ----
const CELL = 2;
const GW = Math.ceil((BOX.x1 - BOX.x0) / CELL);
const GH = Math.ceil((BOX.z1 - BOX.z0) / CELL);
const occ = new Uint8Array(GW * GH);
const cellAt = (x, z) => {
  const i = Math.floor((x - BOX.x0) / CELL);
  const j = Math.floor((z - BOX.z0) / CELL);
  return i < 0 || j < 0 || i >= GW || j >= GH ? -1 : j * GW + i;
};
const markDisc = (x, z, r) => {
  for (let dz = -r; dz <= r; dz += CELL)
    for (let dx = -r; dx <= r; dx += CELL)
      if (dx * dx + dz * dz <= r * r) {
        const c = cellAt(x + dx, z + dz);
        if (c >= 0) occ[c] = 1;
      }
};
const markLine = (pts, r) => {
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1];
    const [bx, bz] = pts[i];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / CELL));
    for (let k = 0; k <= n; k++) markDisc(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n, r);
  }
};
const inPoly = (x, z, p) => {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++)
    if (p[i][1] > z !== p[j][1] > z && x < ((p[j][0] - p[i][0]) * (z - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c;
  return c;
};
const bounds = (p) => p.reduce((b, [x, z]) => [Math.min(b[0], x), Math.min(b[1], z), Math.max(b[2], x), Math.max(b[3], z)], [1e9, 1e9, -1e9, -1e9]);
const markPoly = (p, pad = 0) => {
  const [x0, z0, x1, z1] = bounds(p);
  for (let z = z0; z <= z1; z += CELL)
    for (let x = x0; x <= x1; x += CELL)
      if (inPoly(x, z, p)) {
        const c = cellAt(x, z);
        if (c >= 0) occ[c] = 1;
      }
  if (pad) markLine([...p, p[0]], pad);
};

// ---- 幾何工具 ----
const splitInBox = (pts) => {
  const out = [];
  let cur = [];
  for (const p of pts) {
    if (inBox(p, 300)) cur.push(p);
    else {
      if (cur.length > 1) out.push(cur);
      cur = [];
    }
  }
  if (cur.length > 1) out.push(cur);
  return out;
};
const openRing = (p) => {
  const a = p[0];
  const b = p[p.length - 1];
  return Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.5 ? p.slice(0, -1) : p;
};
// 將關聯的外圈線段首尾相接成封閉環
const joinOuter = (members) => {
  const segs = members.filter((m) => m.role !== 'inner' && m.geometry).map((m) => m.geometry.map(toXZ));
  const rings = [];
  while (segs.length) {
    let ring = segs.shift();
    let grown = true;
    while (grown && Math.hypot(ring[0][0] - ring.at(-1)[0], ring[0][1] - ring.at(-1)[1]) > 0.5) {
      grown = false;
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        const e = ring.at(-1);
        if (Math.hypot(s[0][0] - e[0], s[0][1] - e[1]) < 0.5) ring = ring.concat(s.slice(1));
        else if (Math.hypot(s.at(-1)[0] - e[0], s.at(-1)[1] - e[1]) < 0.5) ring = ring.concat(s.slice(0, -1).reverse());
        else continue;
        segs.splice(i, 1);
        grown = true;
        break;
      }
    }
    rings.push(ring);
  }
  return rings;
};
const polysOf = (e) => (e.type === 'relation' ? joinOuter(e.members || []) : e.geometry ? [e.geometry.map(toXZ)] : []).map(openRing).filter((p) => p.length > 2 && p.some((v) => inBox(v)));

// ---- 分類 ----
const ROAD = {
  motorway: [0, 20], trunk: [0, 18], primary: [1, 17], secondary: [1, 15], tertiary: [2, 12],
  motorway_link: [2, 9], trunk_link: [2, 9], primary_link: [2, 9], secondary_link: [2, 8],
  unclassified: [3, 8.5], residential: [3, 7.5], living_street: [4, 5], pedestrian: [5, 5], cycleway: [6, 3.6],
};
const RIVER = { 殺蛇溪: 22, 牛稠溪: 26, 萬年溪: 14, 武洛溪: 24, 麟洛溪: 18, 崇蘭新圳: 6, 會社寮溪: 6, 大武營溪: 6 };
// 由 js/landmarks.js 以專屬模型呈現的建物，不放入一般建物
const CUSTOM = new Set([629510929, 142232077, 256453448, 799525102, 1049883208, 270311100, 18011403, 1284842703, 1284842706]);
const CUSTOM_CLEAR = [
  [-552, 106, 62, 24],   [-450, 175, 185, 48], [905, -960, 50, 50], [1560, 745, 75, 65], [-450, -50, 40, 40],
  [523, 1262, 66, 46], [140, -640, 30, 30], [-590, -90, 28, 28], [200, 1450, 420, 300],
];

const city = { center: CENTER, scale: [KX, KZ], roads: [], rail: [], rivers: [], water: [], parks: [], fields: [], pitches: [], buildings: [], fill: [], trees: [] };
const villageRing = elements.find((e) => e.id === 1049883208).geometry.map(toXZ);
const waterPolys = [];
const parkPolys = [];

for (const e of elements) {
  const t = e.tags || {};
  if (t.highway && ROAD[t.highway] && e.geometry) {
    if (t.tunnel === 'yes') continue;
    const [cls, w] = ROAD[t.highway];
    for (const pts of splitInBox(e.geometry.map(toXZ))) {
      city.roads.push([cls, w, t.name || 0, t.bridge ? 1 : 0, flat(pts)]);
      markLine(pts, w / 2 + 1.5);
    }
  } else if (t.railway === 'rail' && e.geometry && t.service !== 'crossover') {
    for (const pts of splitInBox(e.geometry.map(toXZ))) {
      city.rail.push(flat(pts));
      markLine(pts, 11);
    }
  } else if (t.waterway && e.geometry && !t.tunnel) {
    const w = RIVER[t.name] || (t.waterway === 'river' ? 14 : 4);
    for (const pts of splitInBox(e.geometry.map(toXZ))) {
      if (e.geometry.length > 3 && Math.hypot(pts[0][0] - pts.at(-1)[0], pts[0][1] - pts.at(-1)[1]) < 1) continue;
      city.rivers.push([w, t.name || 0, flat(pts)]);
      markLine(pts, w / 2 + 6);
    }
  } else if (t.natural === 'water') {
    if (t.water === 'river') continue; // 河道面與中心線重疊，統一以河寬帶狀面呈現
    for (const p of polysOf(e)) {
      waterPolys.push(p);
      city.water.push([t.name || 0, flat(p)]);
      markPoly(p, 3);
    }
  } else if (t.leisure === 'park' || t.leisure === 'garden') {
    for (const p of polysOf(e)) {
      parkPolys.push(p);
      city.parks.push([t.name || 0, flat(p)]);
      markPoly(p, 2);
    }
  } else if (t.leisure === 'pitch' || t.leisure === 'track') {
    for (const p of polysOf(e)) {
      city.pitches.push(flat(p));
      markPoly(p, 2);
    }
  } else if (['farmland', 'grass', 'forest', 'recreation_ground'].includes(t.landuse)) {
    for (const p of polysOf(e)) {
      city.fields.push([t.landuse === 'farmland' ? 1 : 0, flat(p)]);
      markPoly(p);
    }
  }
}

const campus = [];
const urban = [];
for (const e of landuse) {
  const t = e.tags || {};
  for (const p of polysOf(e)) {
    if (/school|university|hospital|college/.test(t.amenity || '') || t.landuse === 'military' || t.aeroway) {
      campus.push(p);
      markPoly(p);
    } else if (/residential|commercial|retail/.test(t.landuse || '')) urban.push(p);
  }
}

for (const e of elements) {
  const t = e.tags || {};
  if (!t.building || CUSTOM.has(e.id)) continue;
  for (const p of polysOf(e)) {
    const cx = p.reduce((a, v) => a + v[0], 0) / p.length;
    const cz = p.reduce((a, v) => a + v[1], 0) / p.length;
    markPoly(p, 3);
    if (CUSTOM_CLEAR.slice(0, 6).some(([x, z, rx, rz]) => Math.abs(cx - x) < rx * 0.8 && Math.abs(cz - z) < rz * 0.8)) continue;
    const [x0, z0, x1, z1] = bounds(p);
    const area = (x1 - x0) * (z1 - z0);
    const village = (inPoly(cx, cz, villageRing) || (cx > -930 && cx < -440 && cz > -1080 && cz < -740)) && area < 900;
    let lv = parseFloat(t['building:levels']) || 0;
    if (!lv) lv = t.building === 'roof' ? 1 : area > 9000 ? 3 : area > 1500 ? 4 : area > 300 ? 3 : 2;
    city.buildings.push([village ? 1 : 0, village ? 1 : lv, flat(p)]);
  }
}
for (const [x, z, rx, rz] of CUSTOM_CLEAR) markPoly([[x - rx, z - rz], [x + rx, z - rz], [x + rx, z + rz], [x - rx, z + rz]]);
markPoly(villageRing, 4);

// ---- 站點 ----
const rawStations = JSON.parse(fs.readFileSync(stationFile)).filter((s) => s.district_tw === '屏東市' && s.station_no.startsWith('5014'));
const stations = rawStations.map((s) => {
  const [x, z] = toXZ({ lat: +s.lat, lon: +s.lng });
  markDisc(x, z, 14);
  return {
    id: s.station_no, name: s.name_tw, addr: s.address_tw, lat: +s.lat, lng: +s.lng,
    x: +x.toFixed(1), z: +z.toFixed(1), total: s.parking_spaces,
    yb2: s.available_spaces_detail.yb2, eyb: s.available_spaces_detail.eyb, empty: s.empty_spaces,
  };
});

// ---- 沿街填充建物（程序生成，非真實輪廓）----
const roadsByRank = [...city.roads].sort((a, b) => a[0] - b[0]);
const inUrban = (x, z) => urban.some((p) => inPoly(x, z, p));
for (const [cls, w, , bridge, f] of roadsByRank) {
  if (cls > 4 || bridge) continue;
  for (let i = 2; i < f.length; i += 2) {
    const ax = f[i - 2] / 10, az = f[i - 1] / 10, bx = f[i] / 10, bz = f[i + 1] / 10;
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 12) continue;
    const ux = (bx - ax) / len, uz = (bz - az) / len;
    for (const side of [-1, 1]) {
      const nx = -uz * side, nz = ux * side;
      let s = 3;
      while (s < len - 8) {
        const bw = Math.min(len - s - 1, 10 + rnd() * (cls < 3 ? 18 : 13));
        const bd = 11 + rnd() * 5;
        const off = w / 2 + 2.2 + bd / 2 + (cls < 3 ? 1.5 : 0);
        const cx = ax + ux * (s + bw / 2) + nx * off;
        const cz = az + uz * (s + bw / 2) + nz * off;
        s += bw + (rnd() < 0.16 ? 5 : 0.4);
        if (!inBox([cx, cz], -20)) continue;
        // 離市中心越遠、且不在住商用地內者越稀疏，呈現市郊農田景觀
        const dist = Math.hypot(cx - 100, cz + 100);
        if (!inUrban(cx, cz) && rnd() < Math.min(0.96, Math.max(0, (dist - 1300) / 1500))) continue;
        let free = true;
        for (let u = -0.5; u <= 0.501 && free; u += 0.25)
          for (let v = -0.5; v <= 0.501 && free; v += 0.25) {
            // 四周內縮 1.6 公尺，讓相鄰的連棟透天厝可以緊貼
            const c = cellAt(cx + ux * (bw - 3.2) * u + nx * (bd - 3.2) * v, cz + uz * (bw - 3.2) * u + nz * (bd - 3.2) * v);
            if (c < 0 || occ[c]) free = false;
          }
        if (!free) continue;
        const core = Math.max(0, 1 - Math.hypot(cx + 100, cz + 300) / 1700);
        let floors = 2 + Math.floor(rnd() * 2.4 + core * 1.4 + (cls < 3 ? 1 : 0));
        if (cls < 3 && rnd() < 0.045 + core * 0.05) floors = 8 + Math.floor(rnd() * 7);
        const ang = Math.atan2(-uz, ux) + (side > 0 ? 0 : Math.PI); // 正面朝向道路
        city.fill.push(q(cx), q(cz), q(bw), q(bd), floors, Math.round(ang * 1000), Math.floor(rnd() * 64));
        for (let u = -0.5; u <= 0.5; u += Math.min(0.5, CELL / bw))
          for (let v = -0.5; v <= 0.5; v += CELL / bd) {
            const c = cellAt(cx + ux * bw * u + nx * bd * v, cz + uz * bw * u + nz * bd * v);
            if (c >= 0) occ[c] = 1;
          }
      }
    }
  }
}

// ---- 樹木：公園內與主要道路兩側 ----
const wetOrRoad = new Uint8Array(GW * GH);
occ.fill(0);
for (const [, w, , , f] of city.roads) { const p = []; for (let i = 0; i < f.length; i += 2) p.push([f[i] / 10, f[i + 1] / 10]); markLine(p, w / 2 + 1); }
for (const [w, , f] of city.rivers) { const p = []; for (let i = 0; i < f.length; i += 2) p.push([f[i] / 10, f[i + 1] / 10]); markLine(p, w / 2 + 4); }
for (const f of city.rail) { const p = []; for (let i = 0; i < f.length; i += 2) p.push([f[i] / 10, f[i + 1] / 10]); markLine(p, 9); }
for (const p of waterPolys) markPoly(p, 3);
for (const f of city.pitches) { const p = []; for (let i = 0; i < f.length; i += 2) p.push([f[i] / 10, f[i + 1] / 10]); markPoly(p, 2); }
for (const [, , f] of city.buildings) { const p = []; for (let i = 0; i < f.length; i += 2) p.push([f[i] / 10, f[i + 1] / 10]); markPoly(p, 3); }
for (const s of stations) markDisc(s.x, s.z, 16);
for (const [x, z, rx, rz] of CUSTOM_CLEAR.slice(0, 8)) markPoly([[x - rx, z - rz], [x + rx, z - rz], [x + rx, z + rz], [x - rx, z + rz]]);
wetOrRoad.set(occ);
const treeOk = (x, z) => { const c = cellAt(x, z); return c >= 0 && !wetOrRoad[c]; };
for (const p of parkPolys) {
  const [x0, z0, x1, z1] = bounds(p);
  const step = (x1 - x0) * (z1 - z0) > 60000 ? 17 : 12;
  for (let x = x0; x < x1; x += step)
    for (let z = z0; z < z1; z += step) {
      const tx = x + rnd() * step * 0.9, tz = z + rnd() * step * 0.9;
      if (rnd() < 0.72 && inPoly(tx, tz, p) && treeOk(tx, tz)) city.trees.push(q(tx), q(tz), Math.floor(rnd() * 10));
    }
}
for (const p of campus) {
  const [x0, z0, x1, z1] = bounds(p);
  for (let x = x0; x < x1; x += 24)
    for (let z = z0; z < z1; z += 24) {
      const tx = x + rnd() * 20, tz = z + rnd() * 20;
      if (rnd() < 0.5 && inPoly(tx, tz, p) && treeOk(tx, tz)) city.trees.push(q(tx), q(tz), Math.floor(rnd() * 10));
    }
}
for (const [cls, w, , bridge, f] of city.roads) {
  if (cls !== 1 || bridge) continue;
  for (let i = 2; i < f.length; i += 2) {
    const ax = f[i - 2] / 10, az = f[i - 1] / 10, bx = f[i] / 10, bz = f[i + 1] / 10;
    const len = Math.hypot(bx - ax, bz - az);
    for (let s = 14; s < len - 8; s += 30)
      for (const side of [-1, 1]) {
        const tx = ax + ((bx - ax) * s) / len - ((bz - az) / len) * side * (w / 2 + 1.6);
        const tz = az + ((bz - az) * s) / len + ((bx - ax) / len) * side * (w / 2 + 1.6);
        if (treeOk(tx, tz)) city.trees.push(q(tx), q(tz), 10);
      }
  }
}

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'city.json'), JSON.stringify(city));
fs.writeFileSync(path.join(OUT, 'stations.json'), JSON.stringify({ snapshot: rawStations[0].updated_at, source: 'https://www.youbike.com.tw/region/pthg/', stations }, null, 1));
console.log({
  roads: city.roads.length, rail: city.rail.length, rivers: city.rivers.length, water: city.water.length, parks: city.parks.length,
  buildings: city.buildings.length, village: city.buildings.filter((b) => b[0]).length, fill: city.fill.length / 7, trees: city.trees.length / 3,
  stations: stations.length, kb: Math.round(fs.statSync(path.join(OUT, 'city.json')).size / 1024),
});
