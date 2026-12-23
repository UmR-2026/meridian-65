// Procedural Physically-Inspired Mechanical Switch Acoustic Synthesizer (Web Audio API)
// Zero external audio assets needed — synthesizes authentic thocky linear, crisp tactile,
// and clicky click-bar acoustics, plus tactile rotary encoder detents & live spectrum data.

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.analyser = null;
    this.noiseBuffer = null;
    this.muted = false;
    this.volume = 0.72;
    this.switchType = 'amber';
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;

      // Subtle compressor for punchy, clean studio microphone feel
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 12;
      comp.ratio.value = 3;
      comp.attack.value = 0.002;
      comp.release.value = 0.08;

      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.78;

      this.masterGain.connect(comp);
      comp.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);

      // Create reusable 0.25s white noise buffer
      const length = Math.floor(this.ctx.sampleRate * 0.25);
      this.noiseBuffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return true;
  }

  setSwitchType(type) {
    this.switchType = type;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.volume, this.ctx.currentTime, 0.015);
    }
  }

  setVolume(vol) {
    this.volume = Math.max(0.05, Math.min(1, vol));
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.015);
    }
  }

  // Returns time-domain or frequency data for the live acoustic visualizer
  getSpectrum(targetArray) {
    if (!this.analyser) {
      targetArray.fill(0);
      return false;
    }
    this.analyser.getByteFrequencyData(targetArray);
    return true;
  }

  playKeyDown(keyInfo = {}) {
    if (this.muted) return;
    if (!this.ensureContext()) return;

    const now = this.ctx.currentTime;
    const isSpace = keyInfo.code === 'Space';
    const isLarge = keyInfo.w >= 1.75;
    // Slight organic pitch variance per keystroke so rapid typing sounds real
    const jitter = 0.94 + Math.random() * 0.12;
    const sizeFactor = isSpace ? 0.68 : isLarge ? 0.84 : 1.0;

    if (this.switchType === 'amber') {
      // AMBER LINEAR: Deep creamy POM bottom-out ("thock") + warm chassis resonance
      this._triggerThockBody(now, 185 * sizeFactor * jitter, 0.42, 0.055);
      this._triggerFilteredNoise(now, 950 * sizeFactor * jitter, 1.4, 0.24, 0.028);
      this._triggerFilteredNoise(now + 0.004, 2400 * jitter, 2.2, 0.09, 0.016);
    } else if (this.switchType === 'sage') {
      // SAGE TACTILE: Subtle early tactile bump + crisp mid-high bottom-out
      this._triggerFilteredNoise(now, 3100 * jitter, 3.0, 0.14, 0.012);
      this._triggerThockBody(now + 0.012, 245 * sizeFactor * jitter, 0.38, 0.044);
      this._triggerFilteredNoise(now + 0.012, 1650 * sizeFactor * jitter, 1.8, 0.26, 0.024);
    } else {
      // SAPPHIRE CLICK: Sharp metallic click-bar snap + resonant bottom-out
      this._triggerClickSnap(now, 4600 * jitter, 0.34);
      this._triggerThockBody(now + 0.014, 290 * sizeFactor * jitter, 0.3, 0.038);
      this._triggerFilteredNoise(now + 0.014, 2300 * sizeFactor * jitter, 2.0, 0.2, 0.022);
    }
  }

  playKeyUp(keyInfo = {}) {
    if (this.muted) return;
    if (!this.ensureContext()) return;

    const now = this.ctx.currentTime;
    const isSpace = keyInfo.code === 'Space';
    const jitter = 0.95 + Math.random() * 0.1;
    const baseFreq = isSpace ? 1350 : 2100;

    // Subtle top-housing return tick
    this._triggerFilteredNoise(now, baseFreq * jitter, 2.6, 0.09, 0.016);
    if (this.switchType === 'sapphire') {
      this._triggerClickSnap(now + 0.002, 5400 * jitter, 0.12);
    }
  }

  playKnobDetent(direction = 1) {
    if (this.muted) return;
    if (!this.ensureContext()) return;
    const now = this.ctx.currentTime;
    const freq = direction > 0 ? 1950 : 1720;

    // Crisp mechanical brass detent click
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.016);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.018);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.02);

    this._triggerFilteredNoise(now, 3600, 4.0, 0.08, 0.01);
  }

  _triggerThockBody(time, startFreq, amp, decay) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startFreq, time);
    osc.frequency.exponentialRampToValueAtTime(Math.max(55, startFreq * 0.34), time + decay);

    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(amp, time + 0.0025);
    gain.gain.exponentialRampToValueAtTime(0.0008, time + decay);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(time);
    osc.stop(time + decay + 0.005);
  }

  _triggerFilteredNoise(time, freq, q, amp, decay) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq, time);
    filter.Q.setValueAtTime(q, time);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(amp, time + 0.0018);
    gain.gain.exponentialRampToValueAtTime(0.0008, time + decay);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(time, Math.random() * 0.1, decay + 0.01);
  }

  _triggerClickSnap(time, freq, amp) {
    const osc = this.ctx.createOscillator();
    const hp = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'square';
    osc.frequency.setValueAtTime(freq, time);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.45, time + 0.011);

    hp.type = 'highpass';
    hp.frequency.setValueAtTime(2200, time);

    gain.gain.setValueAtTime(amp, time);
    gain.gain.exponentialRampToValueAtTime(0.0008, time + 0.013);

    osc.connect(hp);
    hp.connect(gain);
    gain.connect(this.masterGain);
    osc.start(time);
    osc.stop(time + 0.015);
  }
}
