import { CAMERA_MODES, CINEMATIC_DURATION, CINEMATIC_TOTAL_FRAMES, STATIONS } from '../game/constants.js';

export class HUD {
  constructor(rootEl, handlers) {
    this.root = rootEl;
    this.handlers = handlers;
    this.hudMode = 'game'; // 'cinematic' | 'game' | 'clean'
    this.lastRenderKey = '';
    this._render();
    this._bind();
  }

  _render() {
    this.root.innerHTML = `
      <div class="hud-corner-glow" id="hud-glow"></div>

      <div class="hud-top" id="hud-top">
        <div class="hud-top-left">
          <div class="hud-location" id="hud-location">SAN FRANCISCO · EMBARCADERO</div>
          <div class="hud-route-row">
            <span class="hud-diamond" aria-hidden="true"></span>
            <span id="hud-dest-label">BAY TUNNEL</span>
            <span id="hud-rem-dist" class="tabular" style="color: var(--grey);">1430 m</span>
          </div>
          <div class="hud-route-bar" aria-hidden="true">
            <div class="hud-route-fill" id="hud-route-fill"></div>
          </div>
        </div>

        <div class="hud-top-right">
          <span class="telemetry-pill fps" id="hud-fps" hidden>60 FPS</span>
          <span class="telemetry-pill" id="hud-quality-pill">HIGH</span>
          <button type="button" class="icon-chip" id="hud-cam-btn" aria-label="Cycle Camera View" title="Camera (C)">
            CAM · <span id="hud-cam-name">DIRECTOR</span>
          </button>
          <button type="button" class="icon-chip" id="hud-mode-btn" aria-label="Cycle HUD Mode" title="HUD Mode (H)">HUD</button>
          <button type="button" class="icon-chip" id="hud-touch-toggle-btn" aria-label="Toggle Touch Controls">PAD</button>
          <button type="button" class="icon-chip" id="hud-restart-btn" aria-label="Restart" title="Restart (R)">↺</button>
          <button type="button" class="icon-chip" id="hud-pause-btn" aria-label="Pause" title="Pause (Esc)">❚❚</button>
        </div>
      </div>

      <!-- Game HUD bottom corners -->
      <div class="hud-bottom-left" id="hud-game-left">
        <div class="airborne-badge" id="hud-air-badge" hidden>
          <span>AIRBORNE</span>
          <span id="hud-air-dist" class="tabular">0.0 m</span>
        </div>
        <div class="cam-label-tag" id="hud-shot-tag">ESCAPE ACTIVE · WASD / TOUCH</div>
      </div>

      <div class="hud-bottom-right" id="hud-game-right">
        <div class="tacho-cluster" aria-label="Tachometer and Speedometer">
          <svg class="tacho-svg" viewBox="0 0 148 148" aria-hidden="true">
            <circle cx="74" cy="74" r="62" fill="rgba(16,19,24,0.48)" stroke="rgba(244,242,236,0.14)" stroke-width="5" stroke-dasharray="285 400" stroke-dashoffset="-48" transform="rotate(138 74 74)" />
            <circle id="tacho-arc" cx="74" cy="74" r="62" fill="none" stroke="#f7c61d" stroke-width="5" stroke-linecap="round" stroke-dasharray="0 400" transform="rotate(138 74 74)" />
            <circle id="tacho-red" cx="74" cy="74" r="62" fill="none" stroke="#e8453c" stroke-width="5" stroke-dasharray="44 400" stroke-dashoffset="-240" transform="rotate(138 74 74)" opacity="0.7" />
          </svg>
          <div class="tacho-readout">
            <div class="tacho-gear" id="hud-gear">1</div>
            <div class="tacho-speed" id="hud-speed">0</div>
            <div class="tacho-unit">KM/H · <span id="hud-rpm">1100</span></div>
          </div>
        </div>
      </div>

      <!-- Cinematic Timeline Dock -->
      <div class="cine-dock" id="cine-dock" hidden>
        <div class="cine-head">
          <div class="cine-shot-info">
            <span class="cine-shot-badge" id="cine-shot-badge">SHOT 1 · ACCELERATION</span>
            <span class="cine-clock" id="cine-clock">00.00 / 26.00 s · F0 / 1560</span>
          </div>
          <div class="cine-clock tabular" id="cine-speed-readout">135 KM/H · G3</div>
        </div>
        <input type="range" class="cine-scrubber" id="cine-scrubber" min="0" max="${CINEMATIC_TOTAL_FRAMES}" step="1" value="0" aria-label="Cinematic Timeline Scrubber" />
        <div class="cine-actions">
          <div class="cine-btn-group">
            <button type="button" class="icon-chip" id="cine-play-btn">❚❚ PAUSE</button>
            <button type="button" class="icon-chip" id="cine-restart-btn">↺ REPLAY</button>
            <select class="icon-chip" id="cine-cam-select" aria-label="Select Camera View">
              ${CAMERA_MODES.map((m) => `<option value="${m.id}">${m.label}</option>`).join('')}
            </select>
          </div>
          <div class="cine-btn-group">
            <button type="button" class="icon-chip" id="cine-export-btn">EXPORT 4K</button>
            <button type="button" class="icon-chip" id="cine-drive-btn">DRIVE MODE</button>
            <button type="button" class="icon-chip" id="cine-menu-btn">MENU</button>
          </div>
        </div>
      </div>

      <!-- Clean HUD unhide button -->
      <button type="button" class="icon-chip clean-restore-btn" id="hud-clean-restore" hidden aria-label="Restore HUD">SHOW HUD (H)</button>
    `;

    this.elTop = this.root.querySelector('#hud-top');
    this.elGlow = this.root.querySelector('#hud-glow');
    this.elGameLeft = this.root.querySelector('#hud-game-left');
    this.elGameRight = this.root.querySelector('#hud-game-right');
    this.elCineDock = this.root.querySelector('#cine-dock');
    this.elCleanRestore = this.root.querySelector('#hud-clean-restore');

    this.elFps = this.root.querySelector('#hud-fps');
    this.elQuality = this.root.querySelector('#hud-quality-pill');
    this.elCamName = this.root.querySelector('#hud-cam-name');
    this.elRemDist = this.root.querySelector('#hud-rem-dist');
    this.elRouteFill = this.root.querySelector('#hud-route-fill');
    this.elAirBadge = this.root.querySelector('#hud-air-badge');
    this.elAirDist = this.root.querySelector('#hud-air-dist');
    this.elShotTag = this.root.querySelector('#hud-shot-tag');

    this.elGear = this.root.querySelector('#hud-gear');
    this.elSpeed = this.root.querySelector('#hud-speed');
    this.elRpm = this.root.querySelector('#hud-rpm');
    this.elTachoArc = this.root.querySelector('#tacho-arc');

    this.elCineShot = this.root.querySelector('#cine-shot-badge');
    this.elCineClock = this.root.querySelector('#cine-clock');
    this.elCineSpeed = this.root.querySelector('#cine-speed-readout');
    this.elCineScrubber = this.root.querySelector('#cine-scrubber');
    this.elCinePlayBtn = this.root.querySelector('#cine-play-btn');
    this.elCineCamSelect = this.root.querySelector('#cine-cam-select');
  }

  _bind() {
    this.root.querySelector('#hud-cam-btn').addEventListener('click', () => this.handlers.onCycleCamera());
    this.root.querySelector('#hud-mode-btn').addEventListener('click', () => this.handlers.onCycleHud());
    this.root.querySelector('#hud-touch-toggle-btn').addEventListener('click', () => this.handlers.onToggleTouch());
    this.root.querySelector('#hud-restart-btn').addEventListener('click', () => this.handlers.onRestart());
    this.root.querySelector('#hud-pause-btn').addEventListener('click', () => this.handlers.onPause());
    this.root.querySelector('#hud-clean-restore').addEventListener('click', () => this.handlers.onCycleHud());

    this.root.querySelector('#cine-play-btn').addEventListener('click', () => this.handlers.onToggleCinePlay());
    this.root.querySelector('#cine-restart-btn').addEventListener('click', () => this.handlers.onRestart());
    this.root.querySelector('#cine-export-btn').addEventListener('click', () => this.handlers.onOpenExport());
    this.root.querySelector('#cine-drive-btn').addEventListener('click', () => this.handlers.onSwitchToDrive());
    this.root.querySelector('#cine-menu-btn').addEventListener('click', () => this.handlers.onOpenMenu());
    this.elCineCamSelect.addEventListener('change', (e) => this.handlers.onSetCamera(e.target.value));

    this.elCineScrubber.addEventListener('input', (e) => {
      const frame = Number(e.target.value);
      this.handlers.onScrubFrame(frame);
    });
  }

  setHudMode(mode) {
    this.hudMode = mode;
    this.updateLayoutVisibility(this.isCinematicActive);
  }

  updateLayoutVisibility(isCinematic) {
    this.isCinematicActive = isCinematic;
    const isClean = this.hudMode === 'clean';

    this.elTop.hidden = isClean;
    this.elGlow.hidden = isClean;
    this.elCleanRestore.hidden = !isClean;

    if (isClean) {
      this.elGameLeft.hidden = true;
      this.elGameRight.hidden = true;
      this.elCineDock.hidden = true;
      return;
    }

    const showCineDock = isCinematic || this.hudMode === 'cinematic';
    this.elCineDock.hidden = !isCinematic;
    // Show tachometer in Game HUD (or when driving, or when explicitly switched to Game HUD during Cinematic!)
    const showGauge = !isCinematic || this.hudMode === 'game';
    this.elGameLeft.hidden = !showGauge || showCineDock;
    this.elGameRight.hidden = !showGauge || (isCinematic && this.hudMode === 'cinematic');
  }

  update({
    active,
    isCinematic,
    cinePlaying,
    carState,
    filmTime,
    frame,
    shotName,
    shotId,
    cameraMode,
    fps,
    quality,
    showFps,
    touchAllowed
  }) {
    this.root.hidden = !active;
    if (!active) return;

    this.updateLayoutVisibility(isCinematic);

    this.elFps.hidden = !showFps;
    if (showFps) this.elFps.textContent = `${fps} FPS`;
    this.elQuality.textContent = quality;

    const camObj = CAMERA_MODES.find((c) => c.id === cameraMode) || CAMERA_MODES[0];
    this.elCamName.textContent = camObj.label;
    if (this.elCineCamSelect.value !== cameraMode) this.elCineCamSelect.value = cameraMode;

    const touchBtn = this.root.querySelector('#hud-touch-toggle-btn');
    touchBtn.hidden = isCinematic;
    touchBtn.setAttribute('aria-pressed', String(touchAllowed));

    const rem = Math.max(0, Math.round(STATIONS.SAFE_LINE - (carState.station || 0)));
    this.elRemDist.textContent = rem > 0 ? `${rem} m` : 'SAFE ZONE';
    const pct = Math.max(0, Math.min(100, ((carState.station || 0) / STATIONS.SAFE_LINE) * 100));
    this.elRouteFill.style.width = `${pct.toFixed(1)}%`;

    const kmh = Math.round(carState.speedKmh || 0);
    this.elSpeed.textContent = String(kmh);
    this.elGear.textContent = String(carState.gear ?? 1);
    this.elRpm.textContent = String(carState.rpm ?? 1100);

    const rpmNorm = Math.max(0, Math.min(1, ((carState.rpm || 1100) - 900) / 8000));
    this.elTachoArc.setAttribute('stroke-dasharray', `${(rpmNorm * 276).toFixed(1)} 400`);

    if (carState.airborne || (carState.airDistance && carState.airDistance > 1)) {
      this.elAirBadge.hidden = false;
      this.elAirDist.textContent = `${(carState.airDistance || 0).toFixed(1)} m`;
    } else {
      this.elAirBadge.hidden = true;
    }

    if (isCinematic) {
      this.elCineShot.textContent = `SHOT ${shotId} · ${shotName}`;
      this.elCineClock.textContent = `${filmTime.toFixed(2).padStart(5, '0')} / ${CINEMATIC_DURATION.toFixed(2)} s · F${frame} / ${CINEMATIC_TOTAL_FRAMES}`;
      this.elCineSpeed.textContent = `${kmh} KM/H · G${carState.gear}${carState.simRate < 0.8 ? ' · SLOW-MO' : ''}`;
      if (document.activeElement !== this.elCineScrubber) {
        this.elCineScrubber.value = String(frame);
      }
      this.elCinePlayBtn.textContent = cinePlaying ? '❚❚ PAUSE' : (filmTime >= CINEMATIC_DURATION - 0.02 ? '↺ REPLAY' : '▶ RESUME');
      this.elShotTag.textContent = `SHOT ${shotId} · ${shotName}`;
    } else {
      this.elShotTag.textContent = carState.station > 640 && carState.station < 897
        ? 'KEEP LEFT ON ESCAPE LINE → RAMP'
        : carState.station >= 963
          ? 'FOLLOW EMBARCADERO → BAY TUNNEL'
          : 'WASD / TOUCH TO DRIVE · C CAMERA';
    }
  }
}
