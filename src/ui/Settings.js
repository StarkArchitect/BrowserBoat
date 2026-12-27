import { CAMERA_MODES, QUALITY_PRESETS } from '../game/constants.js';

export class SettingsDialog {
  constructor(dialogEl, initialSettings, onChange) {
    this.dialog = dialogEl;
    this.settings = { ...initialSettings };
    this.onChange = onChange;
    this._render();
    this._bind();
  }

  _render() {
    const qualities = Object.keys(QUALITY_PRESETS);
    this.dialog.innerHTML = `
      <div class="dialog-head">
        <div>
          <div class="dialog-eyebrow">SYSTEM CONFIG</div>
          <h2>Graphics &amp; Audio</h2>
        </div>
        <button type="button" class="dialog-close" id="btn-close-settings" aria-label="Close Settings">✕</button>
      </div>
      <div class="setting-row">
        <span>Graphics Preset</span>
        <div class="seg-group" id="seg-quality">
          ${qualities.map((q) => `<button type="button" data-q="${q}">${q}</button>`).join('')}
        </div>
      </div>
      <div class="setting-row">
        <label for="chk-auto-res">Adaptive Resolution</label>
        <input type="checkbox" id="chk-auto-res" />
      </div>
      <div class="setting-row">
        <label for="chk-fps">Show Live FPS</label>
        <input type="checkbox" id="chk-fps" />
      </div>
      <div class="setting-row">
        <label for="chk-touch-vis">Show Touch Controls</label>
        <input type="checkbox" id="chk-touch-vis" />
      </div>
      <div class="setting-row">
        <label for="rng-master">Master Volume</label>
        <input type="range" id="rng-master" min="0" max="1" step="0.05" />
      </div>
      <div class="setting-row">
        <label for="rng-sfx">Effects Volume</label>
        <input type="range" id="rng-sfx" min="0" max="1" step="0.05" />
      </div>
      <div class="setting-row">
        <label for="rng-music">Music Volume</label>
        <input type="range" id="rng-music" min="0" max="1" step="0.05" />
      </div>
      <div class="setting-row">
        <label for="chk-mute">Mute Audio</label>
        <input type="checkbox" id="chk-mute" />
      </div>
      <div class="dialog-stack" style="margin-top: 16px;">
        <button type="button" class="btn btn-primary" id="btn-done-settings" style="justify-content:center;">DONE</button>
      </div>
    `;
  }

  _bind() {
    this.dialog.querySelector('#btn-close-settings').addEventListener('click', () => this.dialog.close());
    this.dialog.querySelector('#btn-done-settings').addEventListener('click', () => this.dialog.close());

    this.dialog.querySelector('#seg-quality').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-q]');
      if (!btn) return;
      this.onChange({ quality: btn.dataset.q });
    });

    this.dialog.querySelector('#chk-auto-res').addEventListener('change', (e) => {
      this.onChange({ autoResolution: e.target.checked });
    });
    this.dialog.querySelector('#chk-fps').addEventListener('change', (e) => {
      this.onChange({ showFps: e.target.checked });
    });
    this.dialog.querySelector('#chk-touch-vis').addEventListener('change', (e) => {
      this.onChange({ showTouchControls: e.target.checked });
    });
    this.dialog.querySelector('#rng-master').addEventListener('input', (e) => {
      this.onChange({ masterVolume: Number(e.target.value) });
    });
    this.dialog.querySelector('#rng-sfx').addEventListener('input', (e) => {
      this.onChange({ sfxVolume: Number(e.target.value) });
    });
    this.dialog.querySelector('#rng-music').addEventListener('input', (e) => {
      this.onChange({ musicVolume: Number(e.target.value) });
    });
    this.dialog.querySelector('#chk-mute').addEventListener('change', (e) => {
      this.onChange({ muted: e.target.checked });
    });
  }

  sync(settings) {
    this.settings = { ...settings };
    this.dialog.querySelectorAll('#seg-quality button').forEach((b) => {
      b.classList.toggle('active', b.dataset.q === settings.quality);
    });
    this.dialog.querySelector('#chk-auto-res').checked = Boolean(settings.autoResolution);
    this.dialog.querySelector('#chk-fps').checked = Boolean(settings.showFps);
    this.dialog.querySelector('#chk-touch-vis').checked = Boolean(settings.showTouchControls);
    this.dialog.querySelector('#rng-master').value = String(settings.masterVolume);
    this.dialog.querySelector('#rng-sfx').value = String(settings.sfxVolume);
    this.dialog.querySelector('#rng-music').value = String(settings.musicVolume);
    this.dialog.querySelector('#chk-mute').checked = Boolean(settings.muted);
  }

  open(settings) {
    this.sync(settings);
    if (!this.dialog.open) this.dialog.showModal();
  }
}

export function buildCameraSelectorOptions(selectEl) {
  selectEl.innerHTML = CAMERA_MODES.map((m) => `<option value="${m.id}">${m.label}</option>`).join('');
}
