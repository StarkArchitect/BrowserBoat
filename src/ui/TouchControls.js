export class TouchControls {
  constructor(rootEl, input, audio, onAction) {
    this.root = rootEl;
    this.input = input;
    this.audio = audio;
    this.onAction = onAction;
    this.visible = true;

    this.leftIds = new Set();
    this.rightIds = new Set();
    this.accelIds = new Set();
    this.brakeIds = new Set();
    this.hbIds = new Set();

    this._render();
    this._bindMultiTouch();
  }

  _render() {
    this.root.innerHTML = `
      <div class="touch-left">
        <button type="button" class="touch-pad" id="touch-left-btn" aria-label="Steer Left">
          <span class="pad-icon" aria-hidden="true">◀</span>
          <span class="pad-label">LEFT</span>
        </button>
        <button type="button" class="touch-pad" id="touch-right-btn" aria-label="Steer Right">
          <span class="pad-icon" aria-hidden="true">▶</span>
          <span class="pad-label">RIGHT</span>
        </button>
      </div>
      <div class="touch-right">
        <button type="button" class="touch-pad hb-pad" id="touch-hb-btn" aria-label="Handbrake">
          <span class="pad-icon" aria-hidden="true">■</span>
          <span class="pad-label">HB</span>
        </button>
        <button type="button" class="touch-pad brake-pad" id="touch-brake-btn" aria-label="Brake or Reverse">
          <span class="pad-icon" aria-hidden="true">▼</span>
          <span class="pad-label">BRK/REV</span>
        </button>
        <button type="button" class="touch-pad accel-pad" id="touch-accel-btn" aria-label="Accelerate">
          <span class="pad-icon" aria-hidden="true">▲</span>
          <span class="pad-label">GAS</span>
        </button>
      </div>
    `;
  }

  _bindPad(btn, idSet, onUpdate) {
    const down = (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.audio.unlock();
      idSet.add(e.pointerId);
      btn.classList.add('pressed');
      try { btn.setPointerCapture(e.pointerId); } catch {}
      onUpdate();
    };
    const up = (e) => {
      idSet.delete(e.pointerId);
      if (idSet.size === 0) btn.classList.remove('pressed');
      onUpdate();
    };
    btn.addEventListener('pointerdown', down);
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    btn.addEventListener('lostpointercapture', up);
  }

  _bindMultiTouch() {
    this.root.addEventListener('pointerdown', (e) => e.stopPropagation());

    const syncSteer = () => {
      this.input.setTouchSteer(this.leftIds.size > 0, this.rightIds.size > 0);
    };
    const syncPedals = () => {
      this.input.setTouchPedals({
        accel: this.accelIds.size > 0,
        brake: this.brakeIds.size > 0,
        handbrake: this.hbIds.size > 0
      });
    };

    this._bindPad(this.root.querySelector('#touch-left-btn'), this.leftIds, syncSteer);
    this._bindPad(this.root.querySelector('#touch-right-btn'), this.rightIds, syncSteer);
    this._bindPad(this.root.querySelector('#touch-accel-btn'), this.accelIds, syncPedals);
    this._bindPad(this.root.querySelector('#touch-brake-btn'), this.brakeIds, syncPedals);
    this._bindPad(this.root.querySelector('#touch-hb-btn'), this.hbIds, syncPedals);
  }

  setVisible(active, forceShow = true) {
    this.visible = forceShow;
    this.root.classList.toggle('touch-enabled', Boolean(active && forceShow));
    this.root.hidden = !(active && forceShow);
  }

  resetAll() {
    this.leftIds.clear();
    this.rightIds.clear();
    this.accelIds.clear();
    this.brakeIds.clear();
    this.hbIds.clear();
    this.root.querySelectorAll('.touch-pad').forEach((el) => el.classList.remove('pressed'));
    this.input.setTouchSteer(false, false);
    this.input.setTouchPedals({ accel: false, brake: false, handbrake: false });
  }
}
