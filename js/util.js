import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const KX = 111320 * Math.cos((22.6705 * Math.PI) / 180);
export const KZ = 110740;
export const toLatLng = (x, z) => [22.6705 - z / KZ, 120.4905 + x / KX];
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const rng = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
export const pairs = (f) => { const p = []; for (let i = 0; i < f.length; i += 2) p.push([f[i] / 10, f[i + 1] / 10]); return p; };

export function canvasTex(w, h, draw, opts = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = opts.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  if (opts.repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

const tmpC = new THREE.Color();
// 替幾何加上單一頂點色並移除 uv，方便合併成一個 draw call
export function paint(geo, color) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  tmpC.set(color);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) arr.set([tmpC.r, tmpC.g, tmpC.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  g.deleteAttribute('uv');
  return g;
}
// 小型建模器：box/cyl/… 逐一加入再合併
export class Kit {
  constructor() { this.parts = []; this.ox = 0; this.oy = 0; this.oz = 0; this.rot = 0; }
  at(x, y, z, rot = 0) { this.ox = x; this.oy = y; this.oz = z; this.rot = rot; return this; }
  add(geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const g = paint(geo, color);
    if (rx) g.rotateX(rx);
    if (rz) g.rotateZ(rz);
    if (ry) g.rotateY(ry);
    g.translate(x, y, z);
    if (this.rot) g.rotateY(this.rot);
    g.translate(this.ox, this.oy, this.oz);
    this.parts.push(g);
    return this;
  }
  box(w, h, d, c, x, y, z, rx, ry, rz) { return this.add(new THREE.BoxGeometry(w, h, d), c, x, y, z, rx, ry, rz); }
  cyl(r1, r2, h, c, x, y, z, seg = 10, rx, ry, rz) { return this.add(new THREE.CylinderGeometry(r1, r2, h, seg), c, x, y, z, rx, ry, rz); }
  ball(r, c, x, y, z, d = 1) { return this.add(new THREE.IcosahedronGeometry(r, d), c, x, y, z); }
  tube(a, b, r, c, seg = 6) {
    const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b), d = vb.clone().sub(va);
    const g = new THREE.CylinderGeometry(r, r, d.length(), seg);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    const m = va.add(vb).multiplyScalar(0.5);
    return this.add(g, c, m.x, m.y, m.z);
  }
  // 四坡屋頂：w×d 底、h 高，屋脊沿長邊
  hip(w, d, h, c, x, y, z, ridge = 0.45) {
    const alongX = w >= d, L = (alongX ? w : d) / 2, S = (alongX ? d : w) / 2, r = L * ridge;
    const v = [[-L, 0, -S], [L, 0, -S], [L, 0, S], [-L, 0, S], [-r, h, 0], [r, h, 0]];
    const f = [[0, 4, 5], [0, 5, 1], [2, 5, 4], [2, 4, 3], [1, 5, 2], [3, 4, 0]];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(f.flat().flatMap((i) => v[i]), 3));
    g.computeVertexNormals();
    if (!alongX) g.rotateY(Math.PI / 2);
    return this.add(g, c, x, y, z);
  }
  geo() { return mergeGeometries(this.parts, false); }
  mesh(mat, shadow = true) {
    const m = new THREE.Mesh(this.geo(), mat || sharedLambert);
    m.castShadow = m.receiveShadow = shadow;
    return m;
  }
}
export const sharedLambert = new THREE.MeshLambertMaterial({ vertexColors: true });
export { mergeGeometries };
