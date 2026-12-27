export class MenuSystem {
  constructor(rootEl, handlers) {
    this.root = rootEl;
    this.handlers = handlers;
    this._render();
    this._bind();
  }

  _render() {
    this.root.innerHTML = `
      <!-- Opening Title Screen over live 17.707s signature cover frame -->
      <section class="title-screen" id="title-screen" aria-label="Main Menu">
        <div class="title-top">
          <div class="brand-lockup">
            <div class="eyebrow"><span class="eyebrow-bar" aria-hidden="true"></span>SAN FRANCISCO · QUAKE ESCAPE</div>
            <h1 class="brand-title">THE COLLAPSE<span class="sub">SAN FRANCISCO</span></h1>
            <p class="brand-desc">Outrun a catastrophic seismic shear wave along the Embarcadero, clear the collapsing skywalk, and launch across the waterfront breach into the Bay Tunnel.</p>
          </div>
          <div class="title-top-actions">
            <a class="icon-chip" href="./downloads/the-collapse-sf-offline.zip" download="the-collapse-sf-offline.zip" id="btn-offline-zip" title="Download Offline Static Build ZIP">OFFLINE ZIP</a>
            <button type="button" class="icon-chip" id="btn-title-settings">SETTINGS</button>
          </div>
        </div>

        <div class="title-bottom">
          <div class="title-cta-stack">
            <button type="button" class="btn btn-primary" id="btn-play-cinematic">
              <span>PLAY CINEMATIC</span>
              <span class="btn-meta">26.00 S · 60 FPS</span>
            </button>
            <button type="button" class="btn btn-secondary" id="btn-play-drive">
              <span>DRIVE ESCAPE</span>
              <span class="btn-meta">MANUAL</span>
            </button>
            <div class="title-secondary-row">
              <button type="button" class="btn btn-ghost" id="btn-drive-ramp">QUICK RAMP JUMP</button>
              <button type="button" class="btn btn-ghost" id="btn-open-export">EXPORT 4K / COVER</button>
            </div>
          </div>

          <div class="title-legend" aria-hidden="true">
            <span><kbd>W</kbd> Drive</span>
            <span><kbd>A</kbd><kbd>D</kbd> Steer</span>
            <span><kbd>S</kbd> Brake/Rev</span>
            <span><kbd>Space</kbd> Handbrake</span>
            <span><kbd>C</kbd> Camera</span>
            <span><kbd>H</kbd> HUD</span>
          </div>
        </div>
      </section>

      <!-- Native Modal <dialog> overlays -->
      <dialog class="game-dialog" id="pause-dialog" aria-labelledby="pause-title">
        <div class="dialog-head">
          <div>
            <div class="dialog-eyebrow">PAUSED</div>
            <h2 id="pause-title">Sequence Halted</h2>
          </div>
          <button type="button" class="dialog-close" id="btn-pause-close" aria-label="Resume Game">✕</button>
        </div>
        <div class="dialog-stack">
          <button type="button" class="btn btn-primary" id="btn-pause-resume" style="justify-content:center;">RESUME</button>
          <button type="button" class="btn btn-secondary" id="btn-pause-restart" style="justify-content:center;">RESTART</button>
          <button type="button" class="btn btn-secondary" id="btn-pause-settings" style="justify-content:center;">SETTINGS</button>
          <button type="button" class="btn btn-secondary" id="btn-pause-export" style="justify-content:center;">EXPORT 4K / COVER</button>
          <button type="button" class="btn btn-ghost" id="btn-pause-menu">MAIN MENU</button>
        </div>
      </dialog>

      <dialog class="game-dialog" id="finish-dialog" aria-labelledby="finish-title">
        <div class="dialog-head">
          <div>
            <div class="dialog-eyebrow" id="finish-eyebrow">SAFE ZONE REACHED</div>
            <h2 id="finish-title">Bay Tunnel Cleared</h2>
          </div>
          <button type="button" class="dialog-close" id="btn-finish-close" aria-label="Close">✕</button>
        </div>
        <p id="finish-stats" style="font-size:14px; line-height:1.6; color: var(--grey); margin: 0 0 16px;" class="tabular"></p>
        <div class="dialog-stack">
          <button type="button" class="btn btn-primary" id="btn-finish-drive-again" style="justify-content:center;">DRIVE AGAIN</button>
          <button type="button" class="btn btn-secondary" id="btn-finish-watch-cine" style="justify-content:center;">WATCH 26S CINEMATIC</button>
          <button type="button" class="btn btn-ghost" id="btn-finish-menu">MAIN MENU</button>
        </div>
      </dialog>

      <dialog class="game-dialog" id="settings-dialog" aria-label="Settings"></dialog>
      <dialog class="game-dialog" id="export-dialog" aria-label="Export Cinematic"></dialog>

      <div class="recovery-banner" id="recovery-banner" role="alert" hidden>
        <div class="dialog-eyebrow" style="color: var(--red);">BREACH IMPACT</div>
        <p style="margin: 6px 0 14px; font-size: 13px; color: var(--ivory);">You dropped into the waterfront breach. Recover onto the approach or restart the run.</p>
        <div class="dialog-stack">
          <button type="button" class="btn btn-primary" id="btn-recover-checkpoint" style="justify-content:center;">RECOVER TO ROAD</button>
          <button type="button" class="btn btn-secondary" id="btn-recover-restart" style="justify-content:center;">RESTART RUN</button>
        </div>
      </div>

      <div class="toast" id="toast" role="status" hidden></div>
    `;

    this.titleEl = this.root.querySelector('#title-screen');
    this.pauseDialog = this.root.querySelector('#pause-dialog');
    this.finishDialog = this.root.querySelector('#finish-dialog');
    this.settingsDialog = this.root.querySelector('#settings-dialog');
    this.exportDialog = this.root.querySelector('#export-dialog');
    this.recoveryBanner = this.root.querySelector('#recovery-banner');
    this.toastEl = this.root.querySelector('#toast');
    this.toastTimer = null;
  }

  _bind() {
    this.root.querySelector('#btn-play-cinematic').addEventListener('click', () => this.handlers.onPlayCinematic());
    this.root.querySelector('#btn-play-drive').addEventListener('click', () => this.handlers.onPlayDrive(8, 0));
    this.root.querySelector('#btn-drive-ramp').addEventListener('click', () => this.handlers.onPlayDrive(690, 56));
    this.root.querySelector('#btn-title-settings').addEventListener('click', () => this.handlers.onOpenSettings());
    this.root.querySelector('#btn-open-export').addEventListener('click', () => this.handlers.onOpenExport());

    this.root.querySelector('#btn-pause-close').addEventListener('click', () => this.handlers.onResume());
    this.root.querySelector('#btn-pause-resume').addEventListener('click', () => this.handlers.onResume());
    this.root.querySelector('#btn-pause-restart').addEventListener('click', () => {
      this.pauseDialog.close();
      this.handlers.onRestart();
    });
    this.root.querySelector('#btn-pause-settings').addEventListener('click', () => {
      this.pauseDialog.close();
      this.handlers.onOpenSettings();
    });
    this.root.querySelector('#btn-pause-export').addEventListener('click', () => {
      this.pauseDialog.close();
      this.handlers.onOpenExport();
    });
    this.root.querySelector('#btn-pause-menu').addEventListener('click', () => {
      this.pauseDialog.close();
      this.handlers.onMainMenu();
    });

    this.pauseDialog.addEventListener('cancel', (e) => {
      e.preventDefault();
      this.handlers.onResume();
    });

    this.root.querySelector('#btn-finish-close').addEventListener('click', () => this.finishDialog.close());
    this.root.querySelector('#btn-finish-drive-again').addEventListener('click', () => {
      this.finishDialog.close();
      this.handlers.onPlayDrive(8, 0);
    });
    this.root.querySelector('#btn-finish-watch-cine').addEventListener('click', () => {
      this.finishDialog.close();
      this.handlers.onPlayCinematic();
    });
    this.root.querySelector('#btn-finish-menu').addEventListener('click', () => {
      this.finishDialog.close();
      this.handlers.onMainMenu();
    });

    this.root.querySelector('#btn-recover-checkpoint').addEventListener('click', () => this.handlers.onRecover());
    this.root.querySelector('#btn-recover-restart').addEventListener('click', () => this.handlers.onRestart());
  }

  setTitleVisible(visible) {
    this.titleEl.hidden = !visible;
  }

  openPause() {
    if (!this.pauseDialog.open) this.pauseDialog.showModal();
  }

  closePause() {
    if (this.pauseDialog.open) this.pauseDialog.close();
  }

  openFinish({ timeSec, topKmh, jumpMeters, title = 'Bay Tunnel Cleared', eyebrow = 'SAFE ZONE REACHED' }) {
    this.root.querySelector('#finish-eyebrow').textContent = eyebrow;
    this.root.querySelector('#finish-title').textContent = title;
    this.root.querySelector('#finish-stats').innerHTML =
      `Run Time: <strong style="color:var(--ivory)">${timeSec.toFixed(2)} s</strong><br>` +
      `Peak Speed: <strong style="color:var(--ivory)">${Math.round(topKmh)} km/h</strong><br>` +
      `Best Airborne Span: <strong style="color:var(--yellow)">${jumpMeters.toFixed(1)} m</strong>`;
    if (!this.finishDialog.open) this.finishDialog.showModal();
  }

  setRecoveryVisible(visible) {
    this.recoveryBanner.hidden = !visible;
  }

  showToast(msg, duration = 2400) {
    this.toastEl.textContent = msg;
    this.toastEl.hidden = false;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toastEl.hidden = true;
    }, duration);
  }
}
