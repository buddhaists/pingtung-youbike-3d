// 站點車位：優先取得 YouBike 公開即時資料；離線或失敗時沿用最近一次資料或內建快照
const API = 'https://apis.youbike.com.tw/tw2/parkingInfo';
const KEY = 'ptub.live';

export class Live {
  constructor(stations, snapshot) { this.stations = stations; this.snapshot = snapshot; this.state = 'snapshot'; this.time = snapshot.slice(0, 16); this.cb = () => {}; this.restore(); }
  restore() {
    try { const c = JSON.parse(localStorage.getItem(KEY)); if (c?.time > this.time) { this.time = c.time; this.fill(new Map(c.rows.map((r) => [r[0], r]))); } } catch { /* 無快取 */ }
  }
  fill(map) { for (const s of this.stations) { const r = map.get(s.id); if (r) [, s.yb2, s.eyb, s.empty, s.total, s.off] = r; } }
  get label() { return { live: `即時資料 ${this.time.slice(11)}`, loading: '更新中', snapshot: `資料快照 ${this.time}` }[this.state]; }
  async refresh() {
    if (this.busy || !navigator.onLine) { if (!navigator.onLine) { this.state = 'snapshot'; this.cb(false); } return; }
    this.busy = true;
    try {
      const ids = this.stations.map((s) => s.id), batches = [];
      for (let i = 0; i < ids.length; i += 20) batches.push(ids.slice(i, i + 20)); // 單次上限 20 站
      const rows = (await Promise.all(batches.map(async (b) => {
        const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ station_no: b }), signal: AbortSignal.timeout(12000), credentials: 'omit', referrerPolicy: 'no-referrer' });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return (await r.json()).retVal.data;
      }))).flat().map((d) => [d.station_no, d.available_spaces_detail.yb2 | 0, d.available_spaces_detail.eyb | 0, d.empty_spaces | 0, d.parking_spaces | 0, d.status === 1 ? 0 : 1]);
      if (!rows.length) throw new Error('沒有資料');
      this.fill(new Map(rows.map((r) => [r[0], r])));
      this.time = new Date(Date.now() + 288e5).toISOString().slice(0, 16).replace('T', ' '); this.state = 'live';
      try { localStorage.setItem(KEY, JSON.stringify({ time: this.time, rows })); } catch { /* 儲存空間不可用 */ }
      this.cb(true);
    } catch (e) { console.info('即時站點資料暫時無法取得，改用快照：', e.message); this.state = 'snapshot'; this.cb(false); }
    this.busy = false;
  }
  begin() { this.refresh(); setInterval(() => document.visibilityState === 'visible' && this.refresh(), 60000); }
}
