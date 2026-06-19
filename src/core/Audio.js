// 使用 WebAudio 合成所有音效与环境音，避免外部资源依赖。
export class AudioFX {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.reverb = null;
    this.enabled = true;
    this.volume = 0.7;
    this._ambient = null;
  }

  _ensure() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { this.enabled = false; return; }
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(this.ctx.destination);

    // 卷积混响尾音（程序化脉冲响应）
    this.reverb = this.ctx.createConvolver();
    this.reverb.buffer = this._impulse(1.4, 2.6);
    this.reverbGain = this.ctx.createGain();
    this.reverbGain.gain.value = 0.32;
    this.reverb.connect(this.reverbGain);
    this.reverbGain.connect(this.master);
  }

  setVolume(v) {
    this.volume = v;
    if (this.master) this.master.gain.value = v;
  }

  resume() {
    this._ensure();
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  _impulse(dur, decay) {
    const rate = this.ctx.sampleRate;
    const len = Math.floor(rate * dur);
    const buf = this.ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }

  _noiseBuffer(dur) {
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  _dist(gain, dist = 0) {
    const f = Math.max(0.05, 1 - dist / 120);
    return gain * f;
  }

  // 分层枪声：高频脆击 + 中频枪身 + 低频砰 + 混响尾。
  shoot({ dist = 0, kind = 'rifle' } = {}) {
    if (!this.enabled) return;
    this._ensure();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const baseGain = kind === 'pistol' ? 0.5 : kind === 'smg' ? 0.42 : 0.62;

    // 中频枪身
    const body = this.ctx.createGain();
    body.gain.setValueAtTime(this._dist(baseGain, dist), t);
    body.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    body.connect(this.master);
    if (this.reverb && dist < 60) body.connect(this.reverb);
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer(0.2);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = kind === 'pistol' ? 1500 : 950;
    bp.Q.value = 0.7;
    src.connect(bp); bp.connect(body);
    src.start(t); src.stop(t + 0.2);

    // 高频脆击（瞬态）
    const crackG = this.ctx.createGain();
    crackG.gain.setValueAtTime(this._dist(baseGain * 0.7, dist), t);
    crackG.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
    crackG.connect(this.master);
    const crackSrc = this.ctx.createBufferSource();
    crackSrc.buffer = this._noiseBuffer(0.05);
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 3500;
    crackSrc.connect(hp); hp.connect(crackG);
    crackSrc.start(t); crackSrc.stop(t + 0.05);

    // 低频砰
    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(170, t);
    osc.frequency.exponentialRampToValueAtTime(55, t + 0.11);
    og.gain.setValueAtTime(this._dist(0.42, dist), t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
    osc.connect(og); og.connect(this.master);
    osc.start(t); osc.stop(t + 0.13);
  }

  // 撞击音：按材质区分。
  impact(surface = 'concrete') {
    if (!this.enabled) return; this._ensure(); if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (surface === 'metal') {
      this._tone(2200 + Math.random() * 600, 0.12, 'triangle', 0.12);
      this._tone(3400, 0.08, 'sine', 0.08);
    } else if (surface === 'wood') {
      this._tone(420, 0.07, 'square', 0.12);
    } else {
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.14, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      g.connect(this.master);
      const s = this.ctx.createBufferSource();
      s.buffer = this._noiseBuffer(0.1);
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 1200;
      s.connect(lp); lp.connect(g);
      s.start(t); s.stop(t + 0.1);
    }
  }

  footstep(crouch = false) {
    if (!this.enabled) return; this._ensure(); if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(crouch ? 0.05 : 0.12, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    g.connect(this.master);
    const s = this.ctx.createBufferSource();
    s.buffer = this._noiseBuffer(0.13);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 380 + Math.random() * 120;
    s.connect(lp); lp.connect(g);
    s.start(t); s.stop(t + 0.13);
  }

  heartbeat() {
    if (!this.enabled) return; this._ensure(); if (!this.ctx) return;
    const beat = (delay) => {
      const t = this.ctx.currentTime + delay;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(70, t);
      o.frequency.exponentialRampToValueAtTime(38, t + 0.14);
      g.gain.setValueAtTime(0.34, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      o.connect(g); g.connect(this.master);
      o.start(t); o.stop(t + 0.16);
    };
    beat(0); beat(0.22);
  }

  // 环境音：低频风 + 偶发远处枪声 / 鸟鸣。
  startAmbient() {
    if (!this.enabled) return; this._ensure(); if (!this.ctx || this._ambient) return;
    const wind = this.ctx.createBufferSource();
    wind.buffer = this._noiseBuffer(4);
    wind.loop = true;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 420;
    const g = this.ctx.createGain();
    g.gain.value = 0.06;
    // 缓慢起伏
    const lfo = this.ctx.createOscillator();
    const lfoG = this.ctx.createGain();
    lfo.frequency.value = 0.08; lfoG.gain.value = 0.03;
    lfo.connect(lfoG); lfoG.connect(g.gain);
    wind.connect(lp); lp.connect(g); g.connect(this.master);
    wind.start(); lfo.start();
    this._ambient = { wind, lfo, g };
    this._scheduleAmbientEvent();
  }

  _scheduleAmbientEvent() {
    if (!this._ambient) return;
    const delay = 4000 + Math.random() * 9000;
    this._ambTimer = setTimeout(() => {
      if (!this.ctx) return;
      if (Math.random() < 0.6) {
        this.shoot({ kind: Math.random() < 0.5 ? 'rifle' : 'smg', dist: 70 + Math.random() * 40 });
        if (Math.random() < 0.5) setTimeout(() => this.shoot({ kind: 'rifle', dist: 80 }), 120 + Math.random() * 200);
      } else {
        // 鸟鸣
        const f = 1800 + Math.random() * 1400;
        this._tone(f, 0.08, 'sine', 0.05);
        setTimeout(() => this._tone(f * 1.2, 0.06, 'sine', 0.04), 90);
      }
      this._scheduleAmbientEvent();
    }, delay);
  }

  stopAmbient() {
    clearTimeout(this._ambTimer);
    if (this._ambient) {
      try { this._ambient.wind.stop(); this._ambient.lfo.stop(); } catch (e) { /* ignore */ }
      this._ambient = null;
    }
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

  hit(crit = false) { this._tone(crit ? 1200 : 880, 0.06, 'square', crit ? 0.28 : 0.2); }
  kill() { this._tone(660, 0.08, 'square', 0.2); setTimeout(() => this._tone(990, 0.1, 'square', 0.18), 60); }
  hurt() { this._tone(140, 0.18, 'sawtooth', 0.35); }
  pickup() { this._tone(660, 0.08, 'sine', 0.25); setTimeout(() => this._tone(990, 0.08, 'sine', 0.25), 70); }
  empty() { this._tone(200, 0.05, 'square', 0.15); }
  deploy() { [392, 523, 659].forEach((f, i) => setTimeout(() => this._tone(f, 0.16, 'sine', 0.22), i * 110)); }
  extractTick() { this._tone(880, 0.05, 'sine', 0.12); }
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
