/**
 * Tiny procedural audio engine — no external assets.
 * Gunshots, footsteps, UI pings and a low wind bed are synthesized with WebAudio.
 */
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    this.muted = false;
    this.started = false;
    this.ambient = null;
  }

  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.55;
      this.master.connect(this.ctx.destination);

      const len = this.ctx.sampleRate * 2;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        last = 0.985 * last + 0.015 * white;
        data[i] = last * 0.9 + white * 0.1;
      }
      this.noiseBuffer = buf;
      this._startAmbient();
      this.started = true;
    } catch (err) {
      console.warn("Audio unavailable", err);
    }
  }

  resume() {
    this.init();
    if (this.ctx && this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.cancelScheduledValues(this.ctx.currentTime);
      this.master.gain.linearRampToValueAtTime(muted ? 0 : 0.55, this.ctx.currentTime + 0.15);
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  _startAmbient() {
    if (!this.ctx) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 420;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.048;
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.frequency.value = 0.085;
    lfoGain.gain.value = 0.028;
    lfo.connect(lfoGain).connect(gain.gain);
    src.connect(filter).connect(gain).connect(this.master);
    src.start();
    lfo.start();
    this.ambient = { src, gain, lfo };
  }

  _noise(duration, gainValue, filterType = "lowpass", frequency = 2200, q = 0.7, when = 0) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + when;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.playbackRate.value = 0.85 + Math.random() * 0.4;
    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(frequency, t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(90, frequency * 0.2), t + duration);
    filter.Q.value = q;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(gainValue, t + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    src.connect(filter).connect(gain).connect(this.master);
    src.start(t);
    src.stop(t + duration + 0.05);
  }

  _tone(freq, duration, gainValue, type = "sine", when = 0, endFreq = null) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq !== null) osc.frequency.exponentialRampToValueAtTime(endFreq, t + duration);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(gainValue, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain).connect(this.master);
    osc.start(t);
    osc.stop(t + duration + 0.03);
  }

  shot(kind = "m416") {
    this.resume();
    if (kind === "kar98") {
      this._noise(0.42, 0.55, "lowpass", 3800, 0.8);
      this._noise(0.12, 0.22, "highpass", 2200, 0.7);
      this._tone(92, 0.3, 0.38, "sine", 0, 36);
      this._tone(180, 0.08, 0.12, "sawtooth", 0, 60);
    } else {
      this._noise(0.16, 0.3, "lowpass", 3000, 0.8);
      this._noise(0.05, 0.1, "highpass", 1800, 0.6);
      this._tone(118, 0.12, 0.2, "sine", 0, 52);
    }
  }

  distantShot() {
    this._noise(0.2, 0.045, "lowpass", 520, 0.6);
    this._tone(82, 0.15, 0.03, "sine", 0, 44);
  }

  hit(headshot = false) {
    this._tone(headshot ? 1550 : 1080, 0.045, headshot ? 0.12 : 0.075, "triangle");
    if (headshot) this._tone(2100, 0.08, 0.05, "sine", 0.04);
  }

  kill() {
    this._tone(440, 0.08, 0.07, "triangle");
    this._tone(660, 0.1, 0.06, "triangle", 0.07);
    this._tone(880, 0.18, 0.05, "triangle", 0.14);
  }

  reload() {
    this._noise(0.045, 0.025, "bandpass", 2500, 2);
    this._tone(520, 0.03, 0.025, "square", 0.12);
    this._tone(350, 0.04, 0.03, "square", 0.55);
    this._noise(0.05, 0.025, "bandpass", 1900, 2, 0.9);
  }

  empty() {
    this._tone(680, 0.035, 0.035, "square");
    this._tone(480, 0.04, 0.025, "square", 0.06);
  }

  hurt() {
    this._tone(68, 0.28, 0.16, "sine", 0, 36);
    this._noise(0.18, 0.07, "lowpass", 300, 0.8);
  }

  heal() {
    this._tone(420, 0.16, 0.025, "sine", 0, 760);
    this._tone(700, 0.2, 0.018, "sine", 0.16, 1040);
  }

  step(sprint = false) {
    this._noise(0.055, sprint ? 0.035 : 0.018, "lowpass", sprint ? 1500 : 900, 0.9);
  }

  zoneAlert() {
    this._tone(220, 0.5, 0.055, "sawtooth", 0, 180);
    this._tone(330, 0.6, 0.035, "sine", 0.1, 260);
  }

  land() {
    this._noise(0.3, 0.14, "lowpass", 380, 0.8);
    this._tone(58, 0.25, 0.1, "sine", 0, 34);
  }

  ui() {
    this._tone(600, 0.035, 0.025, "triangle");
  }
}

export const audio = new AudioEngine();
