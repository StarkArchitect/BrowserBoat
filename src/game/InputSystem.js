export class InputSystem {
  constructor() {
    this.keys = new Set();
    this.touchSteerLeft = false;
    this.touchSteerRight = false;
    this.touchAccel = false;
    this.touchBrake = false;
    this.touchHandbrake = false;
    this.onAction = null;

    this._onKeyDown = (e) => {
      const code = e.code;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
        // Avoid triggering page scroll during driving
        if (document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'BUTTON') {
          e.preventDefault();
        }
      }
      if (!this.keys.has(code)) {
        this.keys.add(code);
        if (code === 'KeyC') this.onAction?.('camera');
        if (code === 'KeyH') this.onAction?.('hud');
        if (code === 'KeyR') this.onAction?.('restart');
        if (code === 'Escape') this.onAction?.('pause');
      }
    };

    this._onKeyUp = (e) => {
      this.keys.delete(e.code);
    };

    this._onBlur = () => {
      this.clearAll();
    };
  }

  attach(onAction) {
    this.onAction = onAction;
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
  }

  detach() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
  }

  clearAll() {
    this.keys.clear();
    this.touchSteerLeft = false;
    this.touchSteerRight = false;
    this.touchAccel = false;
    this.touchBrake = false;
    this.touchHandbrake = false;
  }

  setTouchSteer(left, right) {
    this.touchSteerLeft = Boolean(left);
    this.touchSteerRight = Boolean(right);
  }

  setTouchPedals({ accel, brake, handbrake }) {
    if (accel !== undefined) this.touchAccel = Boolean(accel);
    if (brake !== undefined) this.touchBrake = Boolean(brake);
    if (handbrake !== undefined) this.touchHandbrake = Boolean(handbrake);
  }

  sample() {
    let throttle = (this.keys.has('KeyW') || this.keys.has('ArrowUp') || this.touchAccel) ? 1 : 0;
    let brake = (this.keys.has('KeyS') || this.keys.has('ArrowDown') || this.touchBrake) ? 1 : 0;
    let steer = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft') || this.touchSteerLeft) steer += 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight') || this.touchSteerRight) steer -= 1;
    let handbrake = this.keys.has('Space') || this.touchHandbrake;

    // Optional Gamepad API polling
    if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') {
      const pads = navigator.getGamepads();
      for (let i = 0; i < pads.length; i++) {
        const gp = pads[i];
        if (!gp) continue;
        const axisX = Math.abs(gp.axes[0] || 0) > 0.1 ? -gp.axes[0] : 0;
        if (Math.abs(axisX) > Math.abs(steer)) steer = axisX;
        const rt = gp.buttons[7]?.value || 0;
        const lt = gp.buttons[6]?.value || 0;
        if (rt > throttle) throttle = rt;
        if (lt > brake) brake = lt;
        if (gp.buttons[0]?.pressed || gp.buttons[2]?.pressed) handbrake = true;
      }
    }

    return { throttle, brake, steer, handbrake };
  }
}
