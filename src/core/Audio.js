// 使用 WebAudio 合成简单音效，避免外部资源依赖。
export class AudioFX {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.enabled = true;
  }

  _ensure() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { this.enabled = false; return; }
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
  }

  resume() {
    this._ensure();
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  _noiseBuffer(dur) {
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  // 距离衰减增益（用于敌人枪声）
  _dist(gain, dist = 0) {
    const f = Math.max(0.05, 1 - dist / 120);
    return gain * f;
  }

  shoot({ dist = 0, kind = 'rifle' } = {}) {
    if (!this.enabled) return;
    this._ensure();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const g = this.ctx.createGain();
    const baseGain = kind === 'pistol' ? 0.5 : kind === 'smg' ? 0.4 : 0.6;
    g.gain.setValueAtTime(this._dist(baseGain, dist), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    g.connect(this.master);

    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer(0.2);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = kind === 'pistol' ? 1400 : 900;
    bp.Q.value = 0.7;
    src.connect(bp); bp.connect(g);
    src.start(t); src.stop(t + 0.2);

    // 低频"砰"
    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(160, t);
    osc.frequency.exponentialRampToValueAtTime(60, t + 0.1);
    og.gain.setValueAtTime(this._dist(0.4, dist), t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    osc.connect(og); og.connect(this.master);
    osc.start(t); osc.stop(t + 0.12);
  }

  reload() { this._click(0.0, 1100); this._click(0.18, 700); this._click(0.36, 1300); }
  _click(delay, freq) {
    if (!this.enabled) return; this._ensure(); if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'triangle'; o.frequency.value = freq;
    g.gain.setValueAtTime(0.25, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + 0.06);
  }

  hit() { this._tone(880, 0.06, 'square', 0.2); }
  hurt() { this._tone(140, 0.18, 'sawtooth', 0.35); }
  pickup() { this._tone(660, 0.08, 'sine', 0.25); setTimeout(() => this._tone(990, 0.08, 'sine', 0.25), 70); }
  empty() { this._tone(200, 0.05, 'square', 0.15); }
  extract() {
    [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => this._tone(f, 0.18, 'sine', 0.3), i * 130));
  }
  death() { this._tone(220, 0.6, 'sawtooth', 0.4); setTimeout(() => this._tone(110, 0.8, 'sawtooth', 0.4), 120); }

  _tone(freq, dur, type, vol) {
    if (!this.enabled) return; this._ensure(); if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur);
  }
}
