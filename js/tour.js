// 自動導覽：逐句語音、字幕與鏡位；可暫停、跳章與調速
import { CHAPTERS } from './content.js';

export class Tour {
  constructor(rig, voice, hooks) { this.rig = rig; this.voice = voice; this.h = hooks; this.c = 0; this.l = 0; this.playing = false; this.started = false; }
  get chapter() { return CHAPTERS[this.c]; }
  play() { this.playing = true; this.started = true; this.shot(true); this.speak(); this.h.change(); }
  pause() { if (!this.playing) return; this.playing = false; clearTimeout(this.gap); this.voice.stop(); this.rig.cancel(); this.rig.spin = 0; this.h.duck(false); this.h.change(); }
  toggle() { this.playing ? this.pause() : this.play(); }
  go(c, l = 0) {
    this.c = Math.max(0, Math.min(CHAPTERS.length - 1, c)); this.l = Math.max(0, Math.min(this.chapter.lines.length - 1, l));
    clearTimeout(this.gap); this.voice.stop(); this.shot(true); this.h.chapter(this.chapter);
    if (this.playing) this.speak(); this.h.change();
  }
  next() { this.c < CHAPTERS.length - 1 ? this.go(this.c + 1) : this.go(0); }
  prev() { this.l > 0 ? this.go(this.c) : this.go(this.c - 1); }
  restartLine() { if (this.playing) { clearTimeout(this.gap); this.speak(); } }
  // force：跳轉時取目前句子所屬鏡位；否則只在鏡位起始句切換
  shot(force) {
    const S = this.chapter.shots, i = S.findLastIndex((s) => s.at <= this.l);
    if (!force && S[i].at !== this.l) return;
    const s = S[i].st ? { ...this.h.station(this.chapter.station), ...S[i] } : S[i], dir = (this.c + i) % 2 ? -1 : 1;
    this.rig.flyTo({ x: s.x, y: s.y || 0, z: s.z, r: s.r * this.h.fit(), az: s.az, el: s.el }, undefined, () => { if (this.playing) this.rig.spin = dir * Math.min(3.4, 420 / s.r + 0.9); });
  }
  speak() {
    this.h.duck(true); this.h.line(this.chapter.lines[this.l]);
    this.voice.say(this.chapter.lines[this.l], () => {
      if (!this.playing) return;
      this.h.duck(false);
      this.gap = setTimeout(() => {
        if (this.l < this.chapter.lines.length - 1) { this.l++; this.shot(false); this.speak(); this.h.change(); }
        else if (this.c < CHAPTERS.length - 1) this.go(this.c + 1);
        else { this.playing = false; this.rig.spin = 0; this.h.change(); this.h.finish(); }
      }, this.l === this.chapter.lines.length - 1 ? 1500 : 350);
    });
  }
}
