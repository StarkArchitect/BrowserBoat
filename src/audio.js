export class RiverAudio {
  constructor() {
    this.ctx = null; this.master = null; this.engineGain = null; this.engineFilter = null;
    this.engineOscA = null; this.engineOscB = null; this.waterGain = null; this.windGain = null;
    this.enabled = true; this.started = false; this.lastSplash = 0; this.lastBird = 0;
  }
  async start() {
    if (this.started) { if (this.ctx?.state === 'suspended') await this.ctx.resume(); return; }
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    this.ctx = new AudioContextClass(); this.master = this.ctx.createGain();
    this.master.gain.value = this.enabled ? 0.72 : 0; this.master.connect(this.ctx.destination);
    this.engineFilter = this.ctx.createBiquadFilter(); this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 360; this.engineFilter.Q.value = 0.8;
    this.engineGain = this.ctx.createGain(); this.engineGain.gain.value = 0.0001;
    this.engineOscA = this.ctx.createOscillator(); this.engineOscB = this.ctx.createOscillator();
    this.engineOscA.type = 'sawtooth'; this.engineOscB.type = 'triangle';
    this.engineOscA.frequency.value = 42; this.engineOscB.frequency.value = 84;
    const engineMix = this.ctx.createGain(); engineMix.gain.value = 0.22;
    this.engineOscA.connect(engineMix); this.engineOscB.connect(engineMix); engineMix.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain); this.engineGain.connect(this.master);
    this.engineOscA.start(); this.engineOscB.start();
    this.waterGain = this.makeNoiseLayer(800, 0.0001, 'lowpass');
    this.windGain = this.makeNoiseLayer(1250, 0.0001, 'lowpass'); this.started = true;
    if (this.ctx.state === 'suspended') await this.ctx.resume();
  }
  makeNoiseLayer(cutoff, volume, type) {
    const buffer = this.ctx.createBuffer(1, this.ctx.sampleRate * 2, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * 0.34;
    const source = this.ctx.createBufferSource(); source.buffer = buffer; source.loop = true;
    const filter = this.ctx.createBiquadFilter(); filter.type = type; filter.frequency.value = cutoff;
    const gain = this.ctx.createGain(); gain.gain.value = volume;
    source.connect(filter); filter.connect(gain); gain.connect(this.master); source.start(); return gain;
  }
  update(speed, throttle, dt, time) {
    if (!this.started || !this.ctx) return;
    const now = this.ctx.currentTime, amount = Math.min(1, Math.abs(speed) / 25);
    const rpm = 34 + Math.abs(speed) * 3.2 + Math.max(0, throttle) * 34;
    this.engineOscA.frequency.setTargetAtTime(rpm, now, 0.08);
    this.engineOscB.frequency.setTargetAtTime(rpm * 2.03, now, 0.08);
    this.engineFilter.frequency.setTargetAtTime(260 + amount * 720 + Math.max(0, throttle) * 340, now, 0.12);
    this.engineGain.gain.setTargetAtTime(0.035 + amount * 0.18 + Math.max(0, throttle) * 0.06, now, 0.18);
    this.waterGain.gain.setTargetAtTime(0.018 + amount * 0.10, now, 0.25);
    this.windGain.gain.setTargetAtTime(0.012 + amount * 0.075, now, 0.3);
    if (amount > 0.16 && time - this.lastSplash > 0.16 + Math.random() * 0.2) { this.lastSplash = time; this.splash(amount); }
    if (time - this.lastBird > 8 + Math.random() * 12) { this.lastBird = time; this.bird(); }
  }
  splash(amount) {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const buffer = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * 0.24), this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 2);
    const src = this.ctx.createBufferSource(); src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter(); filter.type = 'bandpass'; filter.frequency.value = 1000 + Math.random() * 900;
    const gain = this.ctx.createGain(); gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.045 * amount + 0.008, now + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.23);
    src.connect(filter); filter.connect(gain); gain.connect(this.master); src.start(now); src.stop(now + 0.25);
  }
  bird() {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime, osc = this.ctx.createOscillator(), gain = this.ctx.createGain(), pan = this.ctx.createStereoPanner();
    const start = 1800 + Math.random() * 500; osc.type = 'sine'; osc.frequency.setValueAtTime(start, now);
    osc.frequency.exponentialRampToValueAtTime(start * 1.45, now + 0.09);
    osc.frequency.exponentialRampToValueAtTime(start * 0.92, now + 0.23);
    gain.gain.setValueAtTime(0.0001, now); gain.gain.linearRampToValueAtTime(0.014, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28); pan.pan.value = Math.random() * 1.6 - 0.8;
    osc.connect(gain); gain.connect(pan); pan.connect(this.master); osc.start(now); osc.stop(now + 0.3);
  }
  setEnabled(value) {
    this.enabled = value;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(value ? 0.72 : 0, this.ctx.currentTime, 0.08);
  }
}