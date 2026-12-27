import { Muxer, ArrayBufferTarget } from 'mp4-muxer';
import { CINEMATIC_DURATION, SIGNATURE_COVER_TIME } from '../game/constants.js';

export const EXPORT_PRESETS = [
  { id: '4k60', label: '3840 × 2160 · 60 FPS (4K Native)', width: 3840, height: 2160, fps: 60, bitrate: 38_000_000 },
  { id: '4k30', label: '3840 × 2160 · 30 FPS (4K Native)', width: 3840, height: 2160, fps: 30, bitrate: 26_000_000 },
  { id: '1080p60', label: '1920 × 1080 · 60 FPS (Full HD)', width: 1920, height: 1080, fps: 60, bitrate: 16_000_000 },
  { id: '1080p30', label: '1920 × 1080 · 30 FPS (Full HD)', width: 1920, height: 1080, fps: 30, bitrate: 11_000_000 },
  { id: '720p30', label: '1280 × 720 · 30 FPS (Mobile Friendly)', width: 1280, height: 720, fps: 30, bitrate: 7_000_000 }
];

const AVC_CANDIDATES = [
  'avc1.640034', // High L5.2 (4K60)
  'avc1.640033', // High L5.1 (4K30/60)
  'avc1.4D0033', // Main L5.1
  'avc1.64002A', // High L4.2 (1080p60)
  'avc1.42E01F'  // Baseline L3.1 (720p)
];

export async function detectExportCapabilities(renderer) {
  const hasWebCodecs = typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined';
  const hasAudioEncoder = typeof AudioEncoder !== 'undefined' && typeof AudioData !== 'undefined';
  const isIOS = typeof navigator !== 'undefined' && /iPad|iPhone|iPod/.test(navigator.userAgent);

  let maxDim = 4096;
  if (renderer) {
    try {
      const gl = renderer.getContext();
      const maxRb = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) || 4096;
      const vp = gl.getParameter(gl.MAX_VIEWPORT_DIMS) || [4096, 4096];
      maxDim = Math.min(maxRb, vp[0], vp[1]);
    } catch {
      maxDim = 4096;
    }
  }

  const presetSupport = {};
  for (const p of EXPORT_PRESETS) {
    presetSupport[p.id] = { supported: false, codec: null, reason: 'WebCodecs VideoEncoder unavailable' };
    if (!hasWebCodecs) continue;
    if (p.width > maxDim || p.height > maxDim) {
      presetSupport[p.id].reason = `GPU max dimension (${maxDim}px) < ${p.width}px`;
      continue;
    }

    for (const codec of AVC_CANDIDATES) {
      try {
        const res = await VideoEncoder.isConfigSupported({
          codec,
          width: p.width,
          height: p.height,
          bitrate: p.bitrate,
          framerate: p.fps,
          avc: { format: 'avc' }
        });
        if (res.supported) {
          presetSupport[p.id] = { supported: true, codec, reason: null };
          break;
        }
      } catch {
        // try next AVC profile
      }
    }
    if (!presetSupport[p.id].supported && !presetSupport[p.id].reason) {
      presetSupport[p.id].reason = 'H.264 profile unsupported at this resolution/fps on this browser';
    }
  }

  let audioSupported = false;
  if (hasAudioEncoder) {
    try {
      const aRes = await AudioEncoder.isConfigSupported({
        codec: 'mp4a.40.2',
        sampleRate: 48000,
        numberOfChannels: 2,
        bitrate: 192_000
      });
      audioSupported = Boolean(aRes.supported);
    } catch {
      audioSupported = false;
    }
  }

  return {
    hasWebCodecs,
    hasAudioEncoder,
    audioSupported,
    isIOS,
    maxCanvasDim: maxDim,
    native4kStillSupported: maxDim >= 3840,
    presetSupport
  };
}

// Render deterministic 26-second stereo audio buffer offline matching the cinematic curve
async function synthesizeOfflineStereoAudio(timeline) {
  const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!OfflineCtx) return null;

  const sampleRate = 48000;
  const length = Math.round(CINEMATIC_DURATION * sampleRate);
  const ctx = new OfflineCtx(2, length, sampleRate);

  const master = ctx.createGain();
  master.gain.value = 0.72;
  master.connect(ctx.destination);

  // Engine harmonic curve driven by timeline RPM
  const osc1 = ctx.createOscillator();
  const osc2 = ctx.createOscillator();
  osc1.type = 'sawtooth';
  osc2.type = 'triangle';

  const engFilter = ctx.createBiquadFilter();
  engFilter.type = 'lowpass';
  const engGain = ctx.createGain();

  for (let s = 0; s <= 260; s++) {
    const t = Math.min(CINEMATIC_DURATION, s * 0.1);
    const sample = timeline.sampleAtTime(t);
    const freq = 30 + (sample.rpm / 8800) * 150;
    const slow = sample.simRate < 0.8 ? 0.62 + sample.simRate * 0.38 : 1.0;
    osc1.frequency.setValueAtTime(freq * slow, t);
    osc2.frequency.setValueAtTime(freq * 2.0 * slow, t);
    engFilter.frequency.setValueAtTime(420 + (sample.rpm / 8800) * 1800, t);
    engGain.gain.setValueAtTime(0.14 + sample.throttle * 0.16, t);
  }
  osc1.connect(engFilter);
  osc2.connect(engFilter);
  engFilter.connect(engGain).connect(master);
  osc1.start(0);
  osc2.start(0);
  osc1.stop(CINEMATIC_DURATION);
  osc2.stop(CINEMATIC_DURATION);

  // Noise bed for tyre spray, quake rumble, and fire
  const nBuf = ctx.createBuffer(2, length, sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = nBuf.getChannelData(ch);
    let b = 0;
    for (let i = 0; i < length; i++) {
      const w = Math.random() * 2 - 1;
      b = 0.96 * b + 0.04 * w;
      data[i] = (w * 0.45 + b * 2.0) * 0.35;
    }
  }
  const nSrc = ctx.createBufferSource();
  nSrc.buffer = nBuf;
  const nFilter = ctx.createBiquadFilter();
  nFilter.type = 'lowpass';
  nFilter.frequency.value = 650;
  const nGain = ctx.createGain();
  nGain.gain.setValueAtTime(0.12, 0);
  nGain.gain.linearRampToValueAtTime(0.28, 9.5);
  nGain.gain.linearRampToValueAtTime(0.08, 15.0);
  nGain.gain.linearRampToValueAtTime(0.32, 18.23);
  nGain.gain.linearRampToValueAtTime(0.12, 24.5);
  nSrc.connect(nFilter).connect(nGain).connect(master);
  nSrc.start(0);

  // Major dramatic sub-impacts (Skywalk 9.25s, Takeoff 14.55s, Landing 18.23s)
  for (const tImpact of [1.18, 9.25, 14.55, 18.23]) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(tImpact < 2 ? 1180 : 120, tImpact);
    o.frequency.exponentialRampToValueAtTime(tImpact < 2 ? 1160 : 32, tImpact + 0.45);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, tImpact);
    g.gain.linearRampToValueAtTime(tImpact < 2 ? 0.16 : 0.38, tImpact + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0005, tImpact + 0.55);
    o.connect(g).connect(master);
    o.start(tImpact);
    o.stop(tImpact + 0.6);
  }

  return ctx.startRendering();
}

export class ExportPanel {
  constructor(dialogEl, game) {
    this.dialog = dialogEl;
    this.game = game;
    this.caps = null;
    this.cancelled = false;
    this.running = false;
    this._render();
    this._bind();
  }

  _render() {
    this.dialog.innerHTML = `
      <div class="dialog-head">
        <div>
          <div class="dialog-eyebrow">CINEMATIC RENDERER</div>
          <h2>Export 4K / Cover</h2>
        </div>
        <button type="button" class="dialog-close" id="exp-close" aria-label="Close Export">✕</button>
      </div>
      <p class="export-note" id="exp-cap-note">Inspecting WebCodecs H.264 &amp; GPU capabilities…</p>
      <div class="setting-row">
        <label for="exp-preset">Video Preset</label>
        <select id="exp-preset" class="icon-chip" style="max-width: 240px;">
          ${EXPORT_PRESETS.map((p) => `<option value="${p.id}">${p.label}</option>`).join('')}
        </select>
      </div>
      <div class="setting-row">
        <label for="exp-audio">Include Stereo Audio</label>
        <input type="checkbox" id="exp-audio" checked />
      </div>
      <div class="export-progress-box" id="exp-progress-box" hidden>
        <div style="display:flex; justify-content:space-between; font-size:12px; margin-bottom:6px;" class="tabular">
          <span id="exp-status-text">Preparing export…</span>
          <span id="exp-pct">0%</span>
        </div>
        <progress id="exp-progress" value="0" max="100"></progress>
      </div>
      <div class="dialog-stack" style="margin-top: 14px;">
        <button type="button" class="btn btn-primary" id="exp-start-mp4" style="justify-content:center;">RENDER 26S MP4</button>
        <button type="button" class="btn btn-secondary" id="exp-cancel-mp4" hidden style="justify-content:center;">CANCEL EXPORT</button>
        <div class="title-secondary-row">
          <button type="button" class="btn btn-secondary" id="exp-cover-png" style="justify-content:center;">COVER PNG</button>
          <button type="button" class="btn btn-secondary" id="exp-cover-jpg" style="justify-content:center;">COVER JPG</button>
        </div>
      </div>
    `;
  }

  _bind() {
    this.dialog.querySelector('#exp-close').addEventListener('click', () => {
      if (this.running) this.cancelled = true;
      this.dialog.close();
    });
    this.dialog.querySelector('#exp-cancel-mp4').addEventListener('click', () => {
      this.cancelled = true;
    });
    this.dialog.querySelector('#exp-start-mp4').addEventListener('click', () => this._runVideoExport());
    this.dialog.querySelector('#exp-cover-png').addEventListener('click', () => this._captureCover('image/png'));
    this.dialog.querySelector('#exp-cover-jpg').addEventListener('click', () => this._captureCover('image/jpeg'));
  }

  async open() {
    if (!this.dialog.open) this.dialog.showModal();
    this.caps = await detectExportCapabilities(this.game.renderer);
    this._syncCapabilityUI();
  }

  _syncCapabilityUI() {
    const caps = this.caps;
    const select = this.dialog.querySelector('#exp-preset');
    const note = this.dialog.querySelector('#exp-cap-note');
    const audioChk = this.dialog.querySelector('#exp-audio');
    const startBtn = this.dialog.querySelector('#exp-start-mp4');

    let firstSupported = null;
    for (const opt of select.options) {
      const st = caps.presetSupport[opt.value];
      opt.disabled = !st?.supported;
      if (st?.supported && !firstSupported) firstSupported = opt.value;
    }

    if (firstSupported) {
      select.value = firstSupported;
      startBtn.disabled = false;
    } else {
      startBtn.disabled = true;
    }

    const p4k60 = caps.presetSupport['4k60'];
    if (!caps.hasWebCodecs) {
      note.textContent = 'WebCodecs VideoEncoder is not supported on this browser. Cover PNG/JPG stills remain available.';
    } else if (p4k60.supported) {
      note.textContent = `Native 4K60 H.264 WebCodecs export supported (${caps.audioSupported ? 'with stereo AAC audio' : 'silent video — AudioEncoder unavailable'}). Fixed 1,560 deterministic frames.`;
    } else {
      note.textContent = `4K60 H.264 unavailable on this device (${p4k60.reason}). ${firstSupported ? `Highest supported video preset selected (${firstSupported.toUpperCase()}).` : 'Use Cover PNG/JPG below.'}`;
    }

    audioChk.disabled = !caps.audioSupported;
    if (!caps.audioSupported) audioChk.checked = false;

    const pngBtn = this.dialog.querySelector('#exp-cover-png');
    pngBtn.textContent = caps.native4kStillSupported ? 'COVER PNG (4K)' : `COVER PNG (${caps.maxCanvasDim}px)`;
  }

  async _captureCover(mime) {
    const w = this.caps?.native4kStillSupported ? 3840 : Math.min(3840, this.caps?.maxCanvasDim || 1920);
    const h = Math.round(w * (9 / 16));
    const dataUrl = this.game.captureCoverFrame(w, h, mime);
    const ext = mime === 'image/png' ? 'png' : 'jpg';
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `the-collapse-sf-cover-${w}x${h}.${ext}`;
    a.click();
    this.game.menu.showToast(`Captured ${w}×${h} Cover ${ext.toUpperCase()}`);
  }

  async _runVideoExport() {
    if (this.running || !this.caps) return;
    const presetId = this.dialog.querySelector('#exp-preset').value;
    const preset = EXPORT_PRESETS.find((p) => p.id === presetId);
    const support = this.caps.presetSupport[presetId];
    if (!preset || !support?.supported) {
      this.game.menu.showToast('Selected video preset is not supported on this browser.');
      return;
    }

    const withAudio = this.dialog.querySelector('#exp-audio').checked && this.caps.audioSupported;
    const totalFrames = Math.round(CINEMATIC_DURATION * preset.fps);

    this.running = true;
    this.cancelled = false;

    const progBox = this.dialog.querySelector('#exp-progress-box');
    const progBar = this.dialog.querySelector('#exp-progress');
    const statusText = this.dialog.querySelector('#exp-status-text');
    const pctText = this.dialog.querySelector('#exp-pct');
    const startBtn = this.dialog.querySelector('#exp-start-mp4');
    const cancelBtn = this.dialog.querySelector('#exp-cancel-mp4');

    progBox.hidden = false;
    startBtn.hidden = true;
    cancelBtn.hidden = false;

    const prevState = this.game.beginDeterministicExport(preset.width, preset.height);
    let encoder = null;
    let audioEncoder = null;

    try {
      const muxer = new Muxer({
        target: new ArrayBufferTarget(),
        video: {
          codec: 'avc',
          width: preset.width,
          height: preset.height
        },
        audio: withAudio ? {
          codec: 'aac',
          numberOfChannels: 2,
          sampleRate: 48000
        } : undefined,
        fastStart: 'in-memory'
      });

      let encError = null;
      encoder = new VideoEncoder({
        output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
        error: (err) => { encError = err; }
      });

      encoder.configure({
        codec: support.codec,
        width: preset.width,
        height: preset.height,
        bitrate: preset.bitrate,
        framerate: preset.fps,
        avc: { format: 'avc' }
      });

      if (withAudio) {
        statusText.textContent = 'Synthesizing deterministic stereo soundtrack…';
        const audioBuf = await synthesizeOfflineStereoAudio(this.game.timeline);
        if (audioBuf) {
          audioEncoder = new AudioEncoder({
            output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
            error: (err) => { encError = err; }
          });
          audioEncoder.configure({
            codec: 'mp4a.40.2',
            sampleRate: 48000,
            numberOfChannels: 2,
            bitrate: 192_000
          });
          const ch0 = audioBuf.getChannelData(0);
          const ch1 = audioBuf.getChannelData(1);
          const chunkFrames = 1024;
          for (let offset = 0; offset < audioBuf.length; offset += chunkFrames) {
            const count = Math.min(chunkFrames, audioBuf.length - offset);
            const planar = new Float32Array(count * 2);
            planar.set(ch0.subarray(offset, offset + count), 0);
            planar.set(ch1.subarray(offset, offset + count), count);
            const ad = new AudioData({
              format: 'f32-planar',
              sampleRate: 48000,
              numberOfFrames: count,
              numberOfChannels: 2,
              timestamp: Math.round((offset / 48000) * 1_000_000),
              data: planar
            });
            audioEncoder.encode(ad);
            ad.close();
          }
          await audioEncoder.flush();
        }
      }

      const frameDurationUs = Math.round(1_000_000 / preset.fps);
      for (let i = 0; i < totalFrames; i++) {
        if (this.cancelled) break;
        if (encError) throw encError;

        const filmTime = i / preset.fps;
        this.game.renderDeterministicFrame(filmTime);

        const vf = new VideoFrame(this.game.renderer.domElement, {
          timestamp: i * frameDurationUs,
          duration: frameDurationUs
        });
        encoder.encode(vf, { keyFrame: i % preset.fps === 0 });
        vf.close();

        while (encoder.encodeQueueSize > 8 && !this.cancelled) {
          await new Promise((r) => setTimeout(r, 4));
        }

        if (i % 6 === 0 || i === totalFrames - 1) {
          const pct = Math.round(((i + 1) / totalFrames) * 100);
          progBar.value = pct;
          pctText.textContent = `${pct}%`;
          statusText.textContent = `Rendering frame ${i + 1} / ${totalFrames} (${preset.width}×${preset.height})`;
          await new Promise((r) => setTimeout(r, 0));
        }
      }

      if (!this.cancelled) {
        statusText.textContent = 'Finalizing MP4 container…';
        await encoder.flush();
        muxer.finalize();
        const blob = new Blob([muxer.target.buffer], { type: 'video/mp4' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `the-collapse-sf-${preset.id}.mp4`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
        this.game.menu.showToast(`Export complete: ${preset.width}×${preset.height} @ ${preset.fps}fps MP4`);
      } else {
        this.game.menu.showToast('Export cancelled');
      }
    } catch (err) {
      console.error('Export failed:', err);
      this.game.menu.showToast(`Export failed: ${err?.message || 'Encoder error'}`, 3500);
    } finally {
      try { if (encoder && encoder.state !== 'closed') encoder.close(); } catch {}
      try { if (audioEncoder && audioEncoder.state !== 'closed') audioEncoder.close(); } catch {}
      this.game.endDeterministicExport(prevState);
      this.running = false;
      this.cancelled = false;
      startBtn.hidden = false;
      cancelBtn.hidden = true;
      progBox.hidden = true;
    }
  }
}
