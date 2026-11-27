/* Синтез звука на WebAudio (без файлов) */

import { G, clamp } from './state.js';

var AU = {
  ctx: null, master: null, noiseBuf: null,
  engineOsc: null, engineGain: null, engineFilter: null,
  sirenOsc: null, sirenGain: null,
  init() {
    if (this.ctx) { this.resume(); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = G.muted ? 0 : 0.5;
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    } catch (e) { /* без звука */ }
  },
  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); },
  setMuted(m) { G.muted = m; if (this.master) this.master.gain.value = m ? 0 : 0.5; },
  tone(f0, f1, dur, type, vol) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  },
  noise(dur, cutoff, vol, delay) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + (delay || 0);
    const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.master); src.start(t); src.stop(t + dur + 0.02);
  },
  gun(kind) {
    if (kind === 'pistol') { this.noise(0.13, 2000, 0.5); this.tone(240, 60, 0.09, 'square', 0.18); }
    else if (kind === 'smg') { this.noise(0.08, 2400, 0.38); this.tone(300, 90, 0.06, 'square', 0.12); }
    else if (kind === 'rifle') { this.noise(0.16, 1500, 0.6); this.tone(160, 40, 0.14, 'square', 0.22); }
  },
  boom() { this.noise(1.1, 500, 0.9); this.tone(110, 25, 1.0, 'sine', 0.6); this.noise(0.4, 3000, 0.4); },
  punch() { this.noise(0.07, 500, 0.4); },
  thud() { this.noise(0.12, 350, 0.5); },
  blip() { this.tone(880, 1350, 0.09, 'sine', 0.22); },
  cash() { this.tone(1100, 1650, 0.1, 'sine', 0.25); this.tone(1500, 2100, 0.12, 'sine', 0.2); },
  hurt() { this.tone(210, 90, 0.16, 'sawtooth', 0.3); },
  horn() { this.tone(395, 395, 0.35, 'square', 0.22); this.tone(497, 497, 0.35, 'square', 0.18); },
  ui() { this.tone(620, 940, 0.06, 'sine', 0.15); },
  alarm() { this.tone(950, 950, 0.18, 'square', 0.2); setTimeout(() => this.tone(720, 720, 0.18, 'square', 0.2), 200); },
  engineStart() {
    if (!this.ctx || this.engineOsc) return;
    this.engineOsc = this.ctx.createOscillator(); this.engineOsc.type = 'sawtooth';
    this.engineFilter = this.ctx.createBiquadFilter(); this.engineFilter.type = 'lowpass'; this.engineFilter.frequency.value = 700;
    this.engineGain = this.ctx.createGain(); this.engineGain.gain.value = 0.0;
    this.engineOsc.connect(this.engineFilter); this.engineFilter.connect(this.engineGain); this.engineGain.connect(this.master);
    this.engineOsc.start();
  },
  engineSet(on, speed) {
    if (!this.ctx) return;
    if (on && !this.engineOsc) this.engineStart();
    if (this.engineOsc) {
      this.engineOsc.frequency.value = 55 + Math.abs(speed) * 6.5;
      this.engineGain.gain.value = on ? 0.055 : 0.0;
      if (!on) { const o = this.engineOsc; this.engineOsc = null; setTimeout(() => { try { o.stop(); } catch (e) {} }, 120); }
    }
  },
  sirenSet(on) {
    if (!this.ctx) return;
    if (on && !this.sirenOsc) {
      this.sirenOsc = this.ctx.createOscillator(); this.sirenOsc.type = 'square';
      this.sirenGain = this.ctx.createGain(); this.sirenGain.gain.value = 0.045;
      this.sirenOsc.connect(this.sirenGain); this.sirenGain.connect(this.master); this.sirenOsc.start();
    }
    if (!on && this.sirenOsc) { const o = this.sirenOsc; this.sirenOsc = null; try { o.stop(); } catch (e) {} }
  },
  sirenTick(t) { if (this.sirenOsc) this.sirenOsc.frequency.value = (Math.floor(t * 2.2) % 2) ? 960 : 680; },
  thunder() { this.noise(2.4, 220, 0.5); this.tone(72, 28, 1.9, 'sine', 0.32); },
  rainSet(v) {
    if (!this.ctx) return;
    if (v > 0.02 && !this.rainSrc) {
      this.rainSrc = this.ctx.createBufferSource(); this.rainSrc.buffer = this.noiseBuf; this.rainSrc.loop = true;
      const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2600; f.Q.value = 0.4;
      this.rainGain = this.ctx.createGain(); this.rainGain.gain.value = 0;
      this.rainSrc.connect(f); f.connect(this.rainGain); this.rainGain.connect(this.master); this.rainSrc.start();
    }
    if (this.rainSrc) {
      this.rainGain.gain.value = 0.045 * v;
      if (v <= 0.02) { const s = this.rainSrc; this.rainSrc = null; try { s.stop(); } catch (e) {} }
    }
  },
  heliSet(on) {
    if (!this.ctx) return;
    if (on && !this.heliSrc) {
      this.heliSrc = this.ctx.createBufferSource(); this.heliSrc.buffer = this.noiseBuf; this.heliSrc.loop = true;
      const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 190;
      this.heliGain = this.ctx.createGain(); this.heliGain.gain.value = 0;
      this.heliOsc = this.ctx.createOscillator(); this.heliOsc.type = 'sawtooth'; this.heliOsc.frequency.value = 31;
      this.heliOscGain = this.ctx.createGain(); this.heliOscGain.gain.value = 0.35;
      this.heliSrc.connect(f); f.connect(this.heliGain);
      this.heliOsc.connect(this.heliOscGain); this.heliOscGain.connect(this.heliGain);
      this.heliGain.connect(this.master);
      this.heliSrc.start(); this.heliOsc.start();
    }
    if (!on && this.heliSrc) {
      const s = this.heliSrc, o = this.heliOsc; this.heliSrc = null; this.heliOsc = null;
      try { s.stop(); } catch (e) {} try { o.stop(); } catch (e) {}
    }
  },
  heliTick(t, dist) {
    if (!this.heliGain) return;
    const near = clamp(0.16 - dist * 0.0011, 0.02, 0.16);
    this.heliGain.gain.value = near * (0.65 + 0.35 * Math.sin(t * 34));
  },
};

export { AU };
