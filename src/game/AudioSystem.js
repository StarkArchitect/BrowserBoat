export class AudioSystem {
  constructor() {
    this.ctx = null;
    this.unlocked = false;
    this.muted = false;
    this.masterVol = 0.85;
    this.sfxVol = 0.85;
    this.musicVol = 0.55;

    this.masterGain = null;
    this.sfxGain = null;
    this.musicGain = null;
    this.reverbDelay = null;
    this.reverbFeedback = null;
    this.reverbWet = null;

    this.engineOsc1 = null;
    this.engineOsc2 = null;
    this.engineOsc3 = null;
    this.engineFilter = null;
    this.engineGain = null;

    this.sprayFilter = null;
    this.sprayGain = null;

    this.quakeFilter = null;
    this.quakeGain = null;

    this.fireFilter = null;
    this.fireGain = null;

    this.musicGainNode = null;
    this.musicOsc1 = null;
    this.musicOsc2 = null;

    this.lastGear = 1;
    this.triggeredEvents = new Set();
  }

  unlock() {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.unlocked = true;

    const compressor = this.ctx.createDynamicsCompressor();
    compressor.threshold.value = -12;
    compressor.knee.value = 18;
    compressor.ratio.value = 6;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.14;
    compressor.connect(this.ctx.destination);

    this.masterGain = this.ctx.createGain();
    this.masterGain.connect(compressor);

    this.sfxGain = this.ctx.createGain();
    this.sfxGain.connect(this.masterGain);

    this.musicGain = this.ctx.createGain();
    this.musicGain.connect(this.masterGain);

    // Tunnel stereo slapback / reverb send
    this.reverbDelay = this.ctx.createDelay(0.5);
    this.reverbDelay.delayTime.value = 0.115;
    this.reverbFeedback = this.ctx.createGain();
    this.reverbFeedback.gain.value = 0.48;
    this.reverbWet = this.ctx.createGain();
    this.reverbWet.gain.value = 0.0;
    this.reverbDelay.connect(this.reverbFeedback);
    this.reverbFeedback.connect(this.reverbDelay);
    this.reverbDelay.connect(this.reverbWet);
    this.reverbWet.connect(this.sfxGain);

    this._buildContinuousSynths();
    this.applySettings();
  }

  _createNoiseBuffer(seconds = 2) {
    const sr = this.ctx.sampleRate;
    const len = Math.floor(sr * seconds);
    const buf = this.ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let b0 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.96 * b0 + w * 0.04;
        data[i] = (w * 0.55 + b0 * 2.2) * 0.5;
      }
    }
    return buf;
  }

  _buildContinuousSynths() {
    const noiseBuf = this._createNoiseBuffer(2);

    // 1. Mid-engine V10 multi-harmonic engine synth
    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 450;
    this.engineFilter.Q.value = 2.4;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.0;
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.sfxGain);
    this.engineGain.connect(this.reverbDelay);

    this.engineOsc1 = this.ctx.createOscillator();
    this.engineOsc1.type = 'sawtooth';
    this.engineOsc1.frequency.value = 65;

    this.engineOsc2 = this.ctx.createOscillator();
    this.engineOsc2.type = 'triangle';
    this.engineOsc2.frequency.value = 130;

    this.engineOsc3 = this.ctx.createOscillator();
    this.engineOsc3.type = 'sawtooth';
    this.engineOsc3.frequency.value = 195;

    const g1 = this.ctx.createGain(); g1.gain.value = 0.48;
    const g2 = this.ctx.createGain(); g2.gain.value = 0.34;
    const g3 = this.ctx.createGain(); g3.gain.value = 0.22;
    this.engineOsc1.connect(g1).connect(this.engineFilter);
    this.engineOsc2.connect(g2).connect(this.engineFilter);
    this.engineOsc3.connect(g3).connect(this.engineFilter);
    this.engineOsc1.start();
    this.engineOsc2.start();
    this.engineOsc3.start();

    // 2. Wet tyre hiss & water spray
    const spraySrc = this.ctx.createBufferSource();
    spraySrc.buffer = noiseBuf;
    spraySrc.loop = true;
    this.sprayFilter = this.ctx.createBiquadFilter();
    this.sprayFilter.type = 'bandpass';
    this.sprayFilter.frequency.value = 1400;
    this.sprayFilter.Q.value = 0.7;
    this.sprayGain = this.ctx.createGain();
    this.sprayGain.gain.value = 0;
    spraySrc.connect(this.sprayFilter).connect(this.sprayGain).connect(this.sfxGain);
    spraySrc.start();

    // 3. Earthquake deep rumble
    const quakeSrc = this.ctx.createBufferSource();
    quakeSrc.buffer = noiseBuf;
    quakeSrc.loop = true;
    this.quakeFilter = this.ctx.createBiquadFilter();
    this.quakeFilter.type = 'lowpass';
    this.quakeFilter.frequency.value = 78;
    this.quakeGain = this.ctx.createGain();
    this.quakeGain.gain.value = 0;
    quakeSrc.connect(this.quakeFilter).connect(this.quakeGain).connect(this.sfxGain);
    quakeSrc.start();

    // 4. Fire roar
    const fireSrc = this.ctx.createBufferSource();
    fireSrc.buffer = noiseBuf;
    fireSrc.loop = true;
    this.fireFilter = this.ctx.createBiquadFilter();
    this.fireFilter.type = 'bandpass';
    this.fireFilter.frequency.value = 340;
    this.fireFilter.Q.value = 0.6;
    this.fireGain = this.ctx.createGain();
    this.fireGain.gain.value = 0;
    fireSrc.connect(this.fireFilter).connect(this.fireGain).connect(this.sfxGain);
    fireSrc.start();

    // 5. Atmospheric tension score drone
    this.musicOsc1 = this.ctx.createOscillator();
    this.musicOsc1.type = 'sine';
    this.musicOsc1.frequency.value = 55;
    this.musicOsc2 = this.ctx.createOscillator();
    this.musicOsc2.type = 'triangle';
    this.musicOsc2.frequency.value = 82.41;
    const mFilter = this.ctx.createBiquadFilter();
    mFilter.type = 'lowpass';
    mFilter.frequency.value = 260;
    this.musicGainNode = this.ctx.createGain();
    this.musicGainNode.gain.value = 0.0;
    this.musicOsc1.connect(mFilter);
    this.musicOsc2.connect(mFilter);
    mFilter.connect(this.musicGainNode).connect(this.musicGain);
    this.musicOsc1.start();
    this.musicOsc2.start();
  }

  applySettings(settings = null) {
    if (settings) {
      if (typeof settings.masterVolume === 'number') this.masterVol = settings.masterVolume;
      if (typeof settings.sfxVolume === 'number') this.sfxVol = settings.sfxVolume;
      if (typeof settings.musicVolume === 'number') this.musicVol = settings.musicVolume;
      if (typeof settings.muted === 'boolean') this.muted = settings.muted;
    }
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.masterVol, now, 0.04);
    this.sfxGain.gain.setTargetAtTime(this.sfxVol, now, 0.04);
    this.musicGain.gain.setTargetAtTime(this.musicVol, now, 0.04);
  }

  pause() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.engineGain?.gain.setTargetAtTime(0, now, 0.05);
    this.sprayGain?.gain.setTargetAtTime(0, now, 0.05);
    this.quakeGain?.gain.setTargetAtTime(0, now, 0.05);
    this.fireGain?.gain.setTargetAtTime(0, now, 0.05);
    this.musicGainNode?.gain.setTargetAtTime(0, now, 0.08);
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  resetTimelineTriggers() {
    this.triggeredEvents.clear();
  }

  _playTone({ freq = 440, endFreq = freq, type = 'sine', duration = 0.25, gain = 0.2, pan = 0 }) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(gain, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0005, now + duration);

    const panner = this.ctx.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, pan));
    osc.connect(g).connect(panner).connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  _playNoiseBurst({ filterFreq = 900, filterType = 'bandpass', q = 1.0, duration = 0.4, gain = 0.25, pan = 0 }) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this._createNoiseBuffer(Math.max(0.5, duration));
    const filt = this.ctx.createBiquadFilter();
    filt.type = filterType;
    filt.frequency.setValueAtTime(filterFreq, now);
    filt.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(gain, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0005, now + duration);
    const panner = this.ctx.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, pan));
    src.connect(filt).connect(g).connect(panner).connect(this.sfxGain);
    src.start(now);
    src.stop(now + duration + 0.03);
  }

  playUiClick() {
    this._playTone({ freq: 780, endFreq: 520, type: 'triangle', duration: 0.06, gain: 0.12 });
  }

  playCableCarBell() {
    if (!this.ctx || this.muted) return;
    // Iconic SF double brass bell clang on left channel (-0.45)
    this._playTone({ freq: 1180, endFreq: 1165, type: 'sine', duration: 0.35, gain: 0.22, pan: -0.45 });
    setTimeout(() => {
      this._playTone({ freq: 1190, endFreq: 1170, type: 'sine', duration: 0.42, gain: 0.2, pan: -0.35 });
    }, 190);
  }

  playImpact(strength = 0.6) {
    const s = Math.min(1, Math.max(0.1, strength));
    this._playTone({ freq: 115, endFreq: 34, type: 'sine', duration: 0.38, gain: 0.34 * s });
    this._playNoiseBurst({ filterFreq: 420, filterType: 'lowpass', duration: 0.36, gain: 0.26 * s });
  }

  playGearShift() {
    this._playNoiseBurst({ filterFreq: 1400, duration: 0.09, gain: 0.14 });
    this._playTone({ freq: 185, endFreq: 95, type: 'sawtooth', duration: 0.08, gain: 0.1 });
  }

  syncCinematicEvents(filmTime, isPlaying) {
    if (!isPlaying || !this.ctx || this.muted) return;
    const trigger = (id, tTarget, fn) => {
      if (!this.triggeredEvents.has(id) && filmTime >= tTarget && filmTime < tTarget + 0.35) {
        this.triggeredEvents.add(id);
        fn();
      }
    };

    trigger('bell', 1.18, () => this.playCableCarBell());
    trigger('crack1', 2.45, () => this._playNoiseBurst({ filterFreq: 320, filterType: 'lowpass', duration: 0.65, gain: 0.28 }));
    trigger('glass1', 6.4, () => this._playNoiseBurst({ filterFreq: 3800, filterType: 'highpass', duration: 0.9, gain: 0.22, pan: -0.3 }));
    trigger('skywalk_tear', 8.0, () => this._playTone({ freq: 240, endFreq: 68, type: 'sawtooth', duration: 0.75, gain: 0.25, pan: 0.2 }));
    trigger('skywalk_slam', 9.25, () => {
      this.playImpact(0.95);
      this._playNoiseBurst({ filterFreq: 900, duration: 0.85, gain: 0.32 });
    });
    trigger('water_main', 10.65, () => this._playNoiseBurst({ filterFreq: 1650, duration: 1.1, gain: 0.24, pan: 0.35 }));
    trigger('jump_whoosh', 14.56, () => this._playTone({ freq: 150, endFreq: 42, type: 'sine', duration: 0.85, gain: 0.35 }));
    trigger('hero_cut_boom', 15.17, () => this._playTone({ freq: 95, endFreq: 32, type: 'sine', duration: 0.95, gain: 0.32 }));
    trigger('landing', 18.23, () => {
      this.playImpact(1.0);
      this._playNoiseBurst({ filterFreq: 1350, duration: 0.55, gain: 0.28 });
    });
  }

  update(carState, { active = false, quakeIntensity = 0, fireIntensity = 0 }) {
    if (!this.ctx || !this.unlocked) return;
    const now = this.ctx.currentTime;

    if (!active) {
      this.pause();
      return;
    }

    const rpm = Math.max(950, carState.rpm || 1200);
    const baseFreq = 28 + (rpm / 8800) * 155;
    const slowScale = carState.simRate && carState.simRate < 0.8 ? 0.62 + carState.simRate * 0.38 : 1.0;

    this.engineOsc1.frequency.setTargetAtTime(baseFreq * slowScale, now, 0.04);
    this.engineOsc2.frequency.setTargetAtTime(baseFreq * 2.0 * slowScale, now, 0.04);
    this.engineOsc3.frequency.setTargetAtTime(baseFreq * 3.01 * slowScale, now, 0.04);
    this.engineFilter.frequency.setTargetAtTime(320 + (rpm / 8800) * 1900 + (carState.throttle || 0) * 650, now, 0.05);
    this.engineGain.gain.setTargetAtTime(0.11 + (carState.throttle || 0) * 0.14, now, 0.05);

    if (carState.gear !== this.lastGear && typeof carState.gear === 'number') {
      if (carState.gear > this.lastGear) this.playGearShift();
      this.lastGear = carState.gear;
    }

    // Wet tyre road hiss & water spray (stops when airborne!)
    const speedFactor = Math.min(1, (carState.speedMps || 0) / 75);
    const sprayLvl = carState.airborne ? 0 : speedFactor * 0.18;
    this.sprayGain.gain.setTargetAtTime(sprayLvl, now, 0.05);
    this.sprayFilter.frequency.setTargetAtTime(900 + speedFactor * 2200, now, 0.05);

    // Seismic rumble & fire roar
    this.quakeGain.gain.setTargetAtTime(quakeIntensity * 0.28, now, 0.08);
    this.fireGain.gain.setTargetAtTime(fireIntensity * 0.18, now, 0.08);

    // Tunnel acoustic reverb ramp as car passes station 1415+
    const tunnelWet = carState.station > 1415 ? Math.min(0.45, (carState.station - 1415) / 40 * 0.45) : 0;
    this.reverbWet.gain.setTargetAtTime(tunnelWet, now, 0.08);

    // Atmospheric tension drone
    this.musicGainNode.gain.setTargetAtTime(0.11 + quakeIntensity * 0.08, now, 0.15);
  }
}
