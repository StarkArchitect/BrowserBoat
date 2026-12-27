import './styles/main.css';
import { Game } from './game/Game.js';

function registerServiceWorker() {
  if ('serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {});
  }
}

async function boot() {
  const canvasHost = document.getElementById('canvas-host');
  const uiRoot = document.getElementById('ui-root');
  const bootScreen = document.getElementById('boot-screen');
  const bootStage = document.getElementById('boot-stage');
  const bootPct = document.getElementById('boot-pct');
  const bootFill = document.getElementById('boot-bar-fill');

  if (!canvasHost || !uiRoot) return;

  const updateBoot = (progress, label) => {
    const pct = Math.max(0, Math.min(100, Math.round(progress * 100)));
    if (bootStage) bootStage.textContent = label;
    if (bootPct) bootPct.textContent = `${pct}%`;
    if (bootFill) bootFill.style.width = `${pct}%`;
  };

  try {
    const game = new Game(canvasHost, uiRoot);
    await game.init(updateBoot);
    registerServiceWorker();

    if (bootScreen) {
      bootScreen.style.opacity = '0';
      setTimeout(() => bootScreen.remove(), 360);
    }
  } catch (err) {
    console.error('THE COLLAPSE: SAN FRANCISCO failed to initialize:', err);
    if (bootScreen) {
      bootScreen.innerHTML = `
        <div class="boot-inner">
          <div class="boot-brand">
            <span class="boot-kicker" style="color: var(--red);">WEBGL2 INITIALIZATION ERROR</span>
            <h2 style="margin: 6px 0 8px;">Unable to start 3D renderer</h2>
            <p style="margin: 0; font-size: 13px; color: var(--grey); max-width: 420px;">
              This browser requires WebGL2 hardware acceleration to render THE COLLAPSE: SAN FRANCISCO.
              ${err instanceof Error ? err.message : String(err)}
            </p>
          </div>
        </div>
      `;
    }
  }
}

boot();
