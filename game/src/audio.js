// audio.js — every sound is synthesized live with WebAudio: no audio files,
// no network. A thud, a creak, a pop, a boom and a chime, each built from
// oscillators and filtered noise.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.lastThud = 0;
  }

  /** Flip the mute and report the new state, for the toolbar button. */
  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  ensure() {
    if (!this.ctx) {
      try {
        this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      } catch { this.ctx = null; }
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }

  /** Short filtered-noise burst, the body of a thud or a boom. */
  noiseBurst(duration, filterFreq, gain, when = 0) {
    const ctx = this.ensure();
    if (!ctx || this.muted) return;
    const t = ctx.currentTime + when;
    const len = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = filterFreq;
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(gain, t);
    amp.gain.exponentialRampToValueAtTime(0.001, t + duration);
    src.connect(filter); filter.connect(amp); amp.connect(ctx.destination);
    src.start(t); src.stop(t + duration);
  }

  /** A pitched blip that slides down, the body of a pop or a creak. */
  tone(freqFrom, freqTo, duration, type, gain, when = 0) {
    const ctx = this.ensure();
    if (!ctx || this.muted) return;
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freqFrom, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqTo), t + duration);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(gain, t);
    amp.gain.exponentialRampToValueAtTime(0.001, t + duration);
    osc.connect(amp); amp.connect(ctx.destination);
    osc.start(t); osc.stop(t + duration);
  }

  /** Impact thud, loudness by collision strength (throttled so piles stay quiet). */
  thud(strength) {
    const now = performance.now();
    if (now - this.lastThud < 60) return;
    this.lastThud = now;
    const v = Math.min(1, strength / 900);
    this.noiseBurst(0.12, 320 + v * 500, 0.12 + v * 0.35);
    this.tone(140, 55, 0.14, 'sine', 0.15 + v * 0.3);
  }

  creak() { this.tone(320, 180, 0.16, 'sawtooth', 0.05); }
  pop() { this.tone(520, 900, 0.09, 'triangle', 0.18); this.noiseBurst(0.06, 2400, 0.12); }
  click() { this.tone(880, 660, 0.05, 'square', 0.06); }

  boom() {
    this.noiseBurst(0.7, 900, 0.6);
    this.noiseBurst(0.4, 240, 0.5, 0.03);
    this.tone(120, 28, 0.6, 'sine', 0.55);
  }

  /** Little rising arpeggio when a challenge is finished. */
  chime() {
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, f, 0.35, 'triangle', 0.16, i * 0.09));
  }

  whoosh() { this.noiseBurst(0.45, 1200, 0.14); }
}
