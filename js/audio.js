// Tone.js 音景與互動音效；語音使用瀏覽器內建 SpeechSynthesis（zh-TW）
import { clamp } from './util.js';

export class Sound {
  constructor() { this.ready = false; this.muted = false; this.level = 0.7; this.duck = 1; }
  async start() {
    if (this.ready || this.failed || !window.Tone) return;
    const T = window.Tone;
    try {
      await T.start();
      this.out = new T.Gain(this.muted ? 0 : this.level).toDestination();
      this.amb = new T.Gain(1).connect(this.out);
      this.fx = new T.Gain(0.9).connect(this.out);
      const bed = (type, freq, q, kind) => { const g = new T.Gain(0).connect(this.amb), f = new T.Filter({ frequency: freq, type: kind, Q: q }).connect(g); new T.Noise(type).connect(f).start(); return { g, f }; };
      this.wind = bed('pink', 420, 0.6, 'bandpass'); this.water = bed('white', 1500, 0.7, 'bandpass'); this.city = bed('brown', 190, 0.4, 'lowpass');
      // 夜間蟲鳴：高頻音以顫音調幅
      this.cricketG = new T.Gain(0).connect(this.amb);
      const am = new T.Tremolo({ frequency: 17, depth: 1, type: 'square' }).connect(this.cricketG).start();
      const cf = new T.Filter(4300, 'bandpass').connect(am);
      new T.Oscillator(4300, 'triangle').connect(cf).start(); new T.LFO(0.35, 0.2, 1).connect(this.cricketG.gain).start(); this.cricketG.gain.value = 0;
      this.cricketOut = new T.Gain(0).connect(this.amb); this.cricketG.disconnect(); this.cricketG.connect(this.cricketOut);
      this.bird = new T.FMSynth({ harmonicity: 2.2, modulationIndex: 3, envelope: { attack: 0.01, decay: 0.09, sustain: 0.1, release: 0.08 } }).connect(new T.Gain(0.05).connect(this.amb));
      const rev = new T.Reverb({ decay: 5, wet: 0.55 }).connect(this.amb);
      this.pad = new T.PolySynth(T.Synth, { oscillator: { type: 'sine' }, envelope: { attack: 2.4, decay: 1, sustain: 0.6, release: 4 } }).connect(new T.Gain(0.05).connect(rev));
      this.pluck = new T.PolySynth(T.Synth, { oscillator: { type: 'triangle' }, envelope: { attack: 0.005, decay: 0.6, sustain: 0, release: 0.7 } }).connect(new T.Gain(0.045).connect(rev));
      this.beepS = new T.PolySynth(T.Synth, { oscillator: { type: 'square' }, envelope: { attack: 0.002, decay: 0.07, sustain: 0.25, release: 0.05 } }).connect(new T.Gain(0.09).connect(this.fx));
      this.bellS = new T.MetalSynth({ envelope: { attack: 0.001, decay: 0.7, release: 0.3 }, harmonicity: 5.1, modulationIndex: 12, resonance: 5200, octaves: 0.6 }).connect(new T.Gain(0.12).connect(this.fx));
      this.clunk = new T.MembraneSynth({ pitchDecay: 0.02, octaves: 3, envelope: { attack: 0.001, decay: 0.16, sustain: 0 } }).connect(new T.Gain(0.5).connect(this.fx));
      this.tick = new T.NoiseSynth({ noise: { type: 'white' }, envelope: { attack: 0.001, decay: 0.018, sustain: 0 } }).connect(new T.Gain(0.05).connect(this.fx));
      this.ready = true; this.nextBird = 2; this.nextPad = 0; this.nextPluck = 1;
    } catch (e) { this.failed = true; console.warn('音訊無法啟動：', e.message); }
  }
  setMuted(m) { this.muted = m; this.apply(); }
  setLevel(v) { this.level = v; this.apply(); }
  apply() { if (this.ready) this.out.gain.rampTo(this.muted ? 0 : this.level, 0.2); }
  setDuck(on) { if (this.ready) this.amb.gain.rampTo(on ? 0.45 : 1, 0.6); }
  // 依高度、離水距離與日夜混合音景
  update(t, { alt, river, night, ride }) {
    if (!this.ready || this.muted) return;
    if (!this._m || t - this._m > 0.4) {
      this._m = t; const low = clamp(1 - alt / 700, 0, 1), wet = clamp(1 - river / 220, 0, 1) * low;
      this.wind.g.gain.rampTo(0.02 + clamp(alt / 2200, 0, 1) * 0.12 + (ride ? 0.05 : 0), 0.5); this.wind.f.frequency.rampTo(300 + clamp(alt, 0, 1500) * 0.3 + Math.sin(t * 0.3) * 90, 0.5);
      this.water.g.gain.rampTo(wet * 0.05, 0.5); this.city.g.gain.rampTo(low * 0.13, 0.5); this.cricketOut.gain.rampTo(night * low * 0.018, 0.8);
      this.low = low; this.night = night;
    }
    const T = window.Tone, now = T.now();
    if (t > this.nextBird) { this.nextBird = t + 2.5 + Math.random() * 6; if (this.night < 0.4 && this.low > 0.25) { const b = 1900 + Math.random() * 1500, n = 2 + Math.floor(Math.random() * 4); for (let i = 0; i < n; i++) this.bird.triggerAttackRelease(b * (1 + Math.random() * 0.18), 0.06, now + 0.02 + i * 0.14, 0.4 + Math.random() * 0.4); } }
    if (t > this.nextPad) { this.nextPad = t + 9; const C = [['C3', 'G3', 'D4', 'E4'], ['A2', 'E3', 'C4', 'G4'], ['F2', 'C3', 'A3', 'E4'], ['G2', 'D3', 'A3', 'C4']]; this._c = ((this._c ?? -1) + 1) % 4; this.pad.triggerAttackRelease(C[this._c], 8, now + 0.05, 0.5); }
    if (t > this.nextPluck) { this.nextPluck = t + 0.9 + Math.random() * 2.2; const S = ['C5', 'D5', 'E5', 'G5', 'A5', 'C6']; this.pluck.triggerAttackRelease(S[Math.floor(Math.random() * S.length)], 0.3, now + 0.03, 0.25 + Math.random() * 0.4); }
  }
  play(name) {
    if (!this.ready || this.muted) return;
    const n = window.Tone.now() + 0.01, b = (f, d, t = 0) => this.beepS.triggerAttackRelease(f, d, n + t);
    try {
      ({
        tap: () => b('C6', 0.04), wake: () => { b('E5', 0.05); b('A5', 0.06, 0.08); }, ok: () => { b('G5', 0.08); b('C6', 0.08, 0.11); b('E6', 0.16, 0.22); },
        fail: () => { b('E4', 0.14); b('C4', 0.24, 0.18); }, bell: () => { this.bellS.triggerAttackRelease(420, 0.5, n); this.bellS.triggerAttackRelease(420, 0.5, n + 0.16); },
        lock: () => { this.clunk.triggerAttackRelease('A2', 0.1, n); this.clunk.triggerAttackRelease('D3', 0.08, n + 0.09); }, tick: () => this.tick.triggerAttackRelease(0.015, n), person: () => { b('A5', 0.05); b('E6', 0.07, 0.07); },
      })[name]?.();
    } catch { /* 同一時間點重複觸發時 Tone 會拋錯，可忽略 */ }
  }
}

export class Voice {
  constructor() {
    this.syn = window.speechSynthesis || null; this.rate = 1; this.volume = 1; this.muted = false; this.voices = []; this.voice = null; this.token = 0;
    this.onvoices = () => {};
    if (this.syn) { this.load(); this.syn.addEventListener?.('voiceschanged', () => this.load()); addEventListener('pagehide', () => this.syn.cancel()); }
  }
  load() {
    const norm = (v) => v.lang.replace('_', '-').toLowerCase();
    this.voices = this.syn.getVoices().filter((v) => norm(v).startsWith('zh') || norm(v).startsWith('cmn'));
    const score = (v) => (norm(v) === 'zh-tw' || /taiwan|臺灣|台灣/i.test(v.name) ? 100 : norm(v).includes('hant') ? 60 : 0) + (/natural|online|premium|enhanced/i.test(v.name) ? 12 : 0) + (/hsiaochen|曉臻|meijia|美佳|google/i.test(v.name) ? 6 : 0);
    this.voices.sort((a, b) => score(b) - score(a));
    this.voice = this.voices.find((v) => v.name === this.wanted) || this.voices[0] || null;
    this.onvoices(this.voices, this.voice);
  }
  get audible() { return !!(this.syn && this.voice && !this.muted && this.volume > 0); }
  estimate(text) { return (text.length * 0.215 + 0.7) / this.rate; }
  // 唸出一句並在結束時回呼；無語音可用時改以字數估時，字幕仍會推進
  say(text, done) {
    const tk = ++this.token; clearTimeout(this.timer);
    const fin = () => { if (tk !== this.token) return; clearTimeout(this.timer); this.token++; done?.(); };
    if (this.syn) this.syn.cancel();
    if (!this.audible) { this.timer = setTimeout(fin, this.estimate(text) * 1000); return; }
    const u = new SpeechSynthesisUtterance(text);
    u.voice = this.voice; u.lang = 'zh-TW'; u.rate = this.rate; u.volume = this.volume;
    // 有些環境的語音引擎不發聲就立刻回報結束，此時改以字數估時，避免導覽飛快跳過
    const t0 = performance.now(), need = this.estimate(text) * 1000;
    u.onend = () => { if (tk !== this.token) return; const used = performance.now() - t0; if (used > need * 0.35) fin(); else { clearTimeout(this.timer); this.timer = setTimeout(fin, need - used); } };
    u.onerror = (e) => { if (e.error !== 'canceled' && e.error !== 'interrupted' && tk === this.token) { clearTimeout(this.timer); this.timer = setTimeout(fin, this.estimate(text) * 1000); } };
    this.u = u; // 保留參考，避免部分瀏覽器提前回收而不觸發 onend
    setTimeout(() => tk === this.token && this.syn.speak(u), 40);
    this.timer = setTimeout(() => { if (tk === this.token) { this.syn.cancel(); fin(); } }, (this.estimate(text) * 2.2 + 5) * 1000);
  }
  stop() { this.token++; clearTimeout(this.timer); this.syn?.cancel(); }
}
