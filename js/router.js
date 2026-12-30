// 路網最短路徑：以 OSM 道路節點建圖，A* 搜尋
import { pairs } from './util.js';

export class Router {
  constructor(city) {
    this.nodes = []; this.adj = []; this.names = [];
    const key = new Map(), id = (p) => {
      const k = `${Math.round(p[0] * 2)},${Math.round(p[1] * 2)}`;
      let i = key.get(k);
      if (i === undefined) { i = this.nodes.length; key.set(k, i); this.nodes.push(p); this.adj.push([]); }
      return i;
    };
    // 自行車偏好：巷道與自行車道較佳、幹道略貴；國道與快速道路不納入
    const COST = { 1: 1.15, 2: 1.05, 3: 1, 4: 1, 5: 1.05, 6: 0.85 };
    for (const [cls, , name, , f] of city.roads) {
      if (cls === 0) continue;
      const p = pairs(f), n = this.names.push(name || '') - 1;
      for (let i = 1; i < p.length; i++) {
        const a = id(p[i - 1]), b = id(p[i]), d = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
        if (a === b) continue;
        this.adj[a].push([b, d, d * COST[cls], n]); this.adj[b].push([a, d, d * COST[cls], n]);
      }
    }
    // 只保留最大連通區，避免吸附到孤立路段
    const comp = new Int32Array(this.nodes.length).fill(-1);
    let best = 0, bestN = 0, c = 0;
    for (let s = 0; s < comp.length; s++) {
      if (comp[s] >= 0) continue;
      const st = [s]; let n = 0; comp[s] = c;
      while (st.length) { const u = st.pop(); n++; for (const [v] of this.adj[u]) if (comp[v] < 0) { comp[v] = c; st.push(v); } }
      if (n > bestN) { bestN = n; best = c; }
      c++;
    }
    this.main = comp.map((v) => (v === best ? 1 : 0));
  }
  nearest(x, z) {
    let b = -1, bd = 1e12;
    this.nodes.forEach((p, i) => { if (!this.main[i]) return; const d = (p[0] - x) ** 2 + (p[1] - z) ** 2; if (d < bd) { bd = d; b = i; } });
    return b;
  }
  // 最近路段的方向角與垂足
  nearestSegment(x, z) {
    let best = 1e12, out = null;
    for (let a = 0; a < this.nodes.length; a++) for (const [b] of this.adj[a]) {
      if (b < a) continue;
      const p = this.nodes[a], q = this.nodes[b], dx = q[0] - p[0], dz = q[1] - p[1], L2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (z - p[1]) * dz) / L2)), fx = p[0] + dx * t, fz = p[1] + dz * t, d = (x - fx) ** 2 + (z - fz) ** 2;
      if (d < best) { best = d; out = { x: fx, z: fz, a: Math.atan2(-dz, dx), d: Math.sqrt(d) }; }
    }
    return out;
  }
  route(from, to) {
    const s = this.nearest(from.x, from.z), t = this.nearest(to.x, to.z), N = this.nodes.length;
    const g = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), via = new Int32Array(N).fill(-1), T = this.nodes[t];
    const heap = [[0, s]];
    const up = (i) => { while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const down = () => { let i = 0; for (;;) { let m = i; const l = 2 * i + 1; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (l + 1 < heap.length && heap[l + 1][0] < heap[m][0]) m = l + 1; if (m === i) return; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } };
    const done = new Uint8Array(N);
    g[s] = 0;
    while (heap.length) {
      const [, u] = heap[0], last = heap.pop();
      if (heap.length) { heap[0] = last; down(); }
      if (done[u]) continue;
      done[u] = 1;
      if (u === t) break;
      for (const [v, , c, n] of this.adj[u]) {
        const k = g[u] + c;
        if (k < g[v]) { g[v] = k; prev[v] = u; via[v] = n; const p = this.nodes[v]; heap.push([k + 0.85 * Math.hypot(p[0] - T[0], p[1] - T[1]), v]); up(heap.length - 1); }
      }
    }
    if (g[t] === Infinity) return null;
    const pts = [], names = [];
    for (let u = t; u !== -1; u = prev[u]) { pts.push(this.nodes[u]); if (via[u] >= 0) names.push(this.names[via[u]]); }
    pts.reverse(); names.reverse();
    const steps = [];
    let len = 0;
    for (let i = 1; i < pts.length; i++) {
      const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]), n = names[i - 1] || '無名巷道';
      len += d;
      if (steps.length && steps.at(-1).name === n) steps.at(-1).d += d; else steps.push({ name: n, d });
    }
    return { pts: [[from.x, from.z], ...pts, [to.x, to.z]], length: len, steps: steps.filter((x) => x.d > 25) };
  }
}
