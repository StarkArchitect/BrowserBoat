import * as THREE from 'three';
import {
  CAMERA_MODES,
  CINEMATIC_DURATION,
  CINEMATIC_FPS,
  QUALITY_PRESETS,
  SIGNATURE_COVER_TIME,
  STATIONS
} from './constants.js';
import { AssetSystem } from './AssetSystem.js';
import { createProceduralTextures } from './ProceduralTextures.js';
import { CinematicTimeline } from './CinematicTimeline.js';
import { HypercarVehicle } from './Vehicle.js';
import { VehiclePhysics } from './VehiclePhysics.js';
import { CameraDirector } from './CameraDirector.js';
import { AudioSystem } from './AudioSystem.js';
import { InputSystem } from './InputSystem.js';
import { World } from './World.js';
import { HUD } from '../ui/HUD.js';
import { MenuSystem } from '../ui/Menu.js';
import { SettingsDialog } from '../ui/Settings.js';
import { TouchControls } from '../ui/TouchControls.js';
import { ExportPanel } from '../ui/ExportPanel.js';

const SETTINGS_KEY = 'collapse_sf.settings.v1';

function getDefaultQuality() {
  const isTouch = typeof window !== 'undefined' &&
    (window.matchMedia('(pointer: coarse)').matches || 'ontouchstart'in window);
  return isTouch ? 'MEDIUM' : 'HIGH';
}

function loadSettings() {
  const def = {
    quality: getDefaultQuality(),
    autoResolution: true,
    showFps: true,
    showTouchControls: true,
    masterVolume: 0.85,
    sfxVolume: 0.85,
    musicVolume: 0.55,
    muted: false
  };
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return def;
    const parsed = JSON.parse(raw);
    return {
      ...def,
      ...parsed,
      quality: QUALITY_PRESETS[parsed.quality] ? parsed.quality : def.quality
    };
  } catch {
    return def;
  }
}

export class Game {
  constructor(canvasHost, uiRoot) {
    this.canvasHost = canvasHost;
    this.uiRoot = uiRoot;
    this.settings = loadSettings();

    this.mode = 'title'; // 'title' | 'cinematic' | 'drive'
    this.paused = false;
    this.cinePlaying = false;
    this.filmTime = SIGNATURE_COVER_TIME;
    this.driveSimTime = 0;
    this.driveElapsed = 0;
    this.driveTopKmh = 0;
    this.hudModes = ['cinematic', 'game', 'clean'];
    this.hudModeIndex = 0;
    this.cameraIndex = 0;

    this.fps = 60;
    this.frameSamples = new Float32Array(30);
    this.sampleCursor = 0;
    this.sampleCount = 0;
    this.lastFrameTs = performance.now();
    this.pixelScaleMultiplier = 1.0;
    this.lastAutoScaleTs = 0;

    this.isExporting = false;
    this.contextLost = false;
    this.orbitDragging = false;
    this.lastPointerX = 0;
    this.lastPointerY = 0;
  }

  async init(onBootProgress) {
    onBootProgress?.(0.05, 'Starting WebGL2 renderer');

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.setAttribute('aria-label', 'THE COLLAPSE: SAN FRANCISCO 3D Viewport');
    this.canvasHost.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.25, 2800);

    this.assets = new AssetSystem();
    const assetReport = await this.assets.discoverAndLoad(onBootProgress);
    this.assetReport = assetReport;

    onBootProgress?.(0.38, 'Synthesizing wet asphalt & facade textures');
    this.textures = createProceduralTextures();

    onBootProgress?.(0.56, 'Building San Francisco Embarcadero corridor');
    this.world = new World(this.renderer, this.textures, this.assets);

    onBootProgress?.(0.74, 'Assembling liquid-yellow hypercar & physics');
    this.vehicle = new HypercarVehicle(this.textures, this.assets.models.hypercar);
    this.world.scene.add(this.vehicle.root);

    this.timeline = new CinematicTimeline(this.world.road, this.assets.csvText);
    this.physics = new VehiclePhysics(this.world.road);
    this.cameraDirector = new CameraDirector(this.camera, this.world.road);
    this.audio = new AudioSystem();
    this.audio.applySettings(this.settings);
    this.input = new InputSystem();

    onBootProgress?.(0.9, 'Mounting motorsport HUD & multi-touch controls');
    this._mountUI();
    this._bindEvents();
    this.applyQualityPreset(this.settings.quality);
    this.handleResize();

    // Opening screen: pose exact 17.707s signature cover frame immediately!
    this.showCoverFrameOnTitle();
    onBootProgress?.(1.0, 'Ready');

    this._exposeDiagnostics();
    this.renderer.setAnimationLoop((ts) => this._tick(ts));
  }

  _mountUI() {
    const menuEl = document.createElement('div');
    const hudEl = document.createElement('div');
    hudEl.className = 'hud-layer';
    hudEl.hidden = true;
    const touchEl = document.createElement('div');
    touchEl.className = 'touch-layer';
    touchEl.hidden = true;

    this.uiRoot.append(menuEl, hudEl, touchEl);

    this.menu = new MenuSystem(menuEl, {
      onPlayCinematic: () => this.startCinematic(),
      onPlayDrive: (station, speedMps) => this.startDrive(station, speedMps),
      onOpenSettings: () => this.settingsDialog.open(this.settings),
      onOpenExport: () => {
        this.paused = true;
        this.audio.pause();
        this.exportPanel.open();
      },
      onResume: () => this.setPaused(false),
      onRestart: () => this.restartActiveMode(),
      onRecover: () => this.recoverFromBreach(),
      onMainMenu: () => this.returnToTitle()
    });

    this.hud = new HUD(hudEl, {
      onCycleCamera: () => this.cycleCamera(),
      onSetCamera: (id) => this.setCameraMode(id),
      onCycleHud: () => this.cycleHudMode(),
      onToggleTouch: () => this.toggleTouchVisibility(),
      onRestart: () => this.restartActiveMode(),
      onPause: () => this.togglePause(),
      onToggleCinePlay: () => this.toggleCinematicPlayback(),
      onScrubFrame: (frame) => this.scrubToFrame(frame),
      onOpenExport: () => {
        this.cinePlaying = false;
        this.audio.pause();
        this.exportPanel.open();
      },
      onSwitchToDrive: () => this.startDrive(8, 0),
      onOpenMenu: () => this.returnToTitle()
    });

    this.touchControls = new TouchControls(touchEl, this.input, this.audio, () => {});
    this.settingsDialog = new SettingsDialog(this.menu.settingsDialog, this.settings, (patch) => {
      this.updateSettings(patch);
    });
    this.exportPanel = new ExportPanel(this.menu.exportDialog, this);
  }

  _bindEvents() {
    this.input.attach((action) => {
      if (action === 'camera') this.cycleCamera();
      else if (action === 'hud') this.cycleHudMode();
      else if (action === 'restart' && this.mode !== 'title') this.restartActiveMode();
      else if (action === 'pause' && this.mode !== 'title' && !this.menu.settingsDialog.open && !this.menu.exportDialog.open) {
        this.togglePause();
      }
    });

    window.addEventListener('resize', () => this.handleResize());
    window.addEventListener('orientationchange', () => this.handleResize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.audio.pause();
        if (this.mode !== 'title' && !this.paused && !this.isExporting) {
          this.setPaused(true);
        }
      } else if (!this.paused && this.mode !== 'title') {
        this.audio.resume();
      }
    });

    const dom = this.renderer.domElement;
    dom.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.contextLost = true;
      this.menu.showToast('WebGL context interrupted — restoring view…', 3000);
    });
    dom.addEventListener('webglcontextrestored', () => {
      this.contextLost = false;
      this.handleResize();
    });

    dom.addEventListener('pointerdown', (e) => {
      this.audio.unlock();
      if (this.cameraDirector.mode === 'orbit' && this.mode !== 'title') {
        this.orbitDragging = true;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
      }
    });
    window.addEventListener('pointermove', (e) => {
      if (!this.orbitDragging) return;
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.cameraDirector.addOrbitDelta(dx, dy);
    });
    window.addEventListener('pointerup', () => {
      this.orbitDragging = false;
    });
    dom.addEventListener('wheel', (e) => {
      if (this.cameraDirector.mode === 'orbit') {
        this.cameraDirector.adjustOrbitZoom(e.deltaY);
      }
    }, { passive: true });
  }

  handleResize() {
    this._titleRenderedOnce = false;
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const preset = QUALITY_PRESETS[this.settings.quality] || QUALITY_PRESETS.HIGH;
    const dpr = Math.min(window.devicePixelRatio || 1, preset.maxPixelRatio) * this.pixelScaleMultiplier;
    this.renderer.setPixelRatio(Math.max(0.65, dpr));
    this.renderer.setSize(w, h, false);
  }

  applyQualityPreset(qualityKey) {
    const preset = QUALITY_PRESETS[qualityKey] || QUALITY_PRESETS.HIGH;
    this.settings.quality = qualityKey;
    this.pixelScaleMultiplier = 1.0;

    this.renderer.shadowMap.enabled = preset.shadows;
    this.world.sunLight.castShadow = preset.shadows;
    if (preset.shadows && this.world.sunLight.shadow.mapSize.x !== preset.shadowMapSize) {
      this.world.sunLight.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
      this.world.sunLight.shadow.map?.dispose();
      this.world.sunLight.shadow.map = null;
    }

    this.world.scene.environmentIntensity = preset.envIntensity;
    this.world.particles.setDensityScale(preset.particleScale);
    this.world.weather.setRainCount(preset.rainCount);
    this.vehicle.setHeadlightsEnabled(qualityKey !== 'LOW');
    this.handleResize();
  }

  updateSettings(patch) {
    Object.assign(this.settings, patch);
    if (patch.quality) this.applyQualityPreset(patch.quality);
    if (patch.autoResolution === false) {
      this.pixelScaleMultiplier = 1.0;
      this.handleResize();
    }
    this.audio.applySettings(this.settings);
    this.settingsDialog.sync(this.settings);
    this._syncTouchVisibility();
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
    } catch {}
  }

  _syncTouchVisibility() {
    const show = this.mode === 'drive' && !this.paused && this.settings.showTouchControls;
    this.touchControls.setVisible(show, this.settings.showTouchControls);
  }

  toggleTouchVisibility() {
    this.updateSettings({ showTouchControls: !this.settings.showTouchControls });
    this.menu.showToast(this.settings.showTouchControls ? 'Touch controls shown' : 'Touch controls hidden');
  }

  showCoverFrameOnTitle() {
    this.mode = 'title';
    this.paused = false;
    this.cinePlaying = false;
    this.setCameraMode('auto');
    this.menu.setTitleVisible(true);
    this.menu.setRecoveryVisible(false);
    this.hud.root.hidden = true;
    this.touchControls.setVisible(false, false);
    this.audio.pause();

    this.filmTime = SIGNATURE_COVER_TIME;
    this.renderDeterministicFrame(SIGNATURE_COVER_TIME);
  }

  startCinematic() {
    this.audio.unlock();
    this.audio.playUiClick();
    this.audio.resetTimelineTriggers();

    this.mode = 'cinematic';
    this.paused = false;
    this.cinePlaying = true;
    this.filmTime = 0;
    this.hud.setHudMode('cinematic');
    this.hudModeIndex = 0;
    this.setCameraMode('auto');

    this.menu.setTitleVisible(false);
    this.menu.setRecoveryVisible(false);
    this.menu.closePause();
    this.touchControls.setVisible(false, false);

    this.world.particles.clear();
    this.world.destruction.lastBurstTime = -1;
    const st = this.timeline.sampleAtTime(0);
    this.world.update(0, st.simTime, 0, st);
    this.vehicle.syncState(st);
    this.cameraDirector.update(st, { isCinematic: true, filmTime: 0, frame: 0, snap: true, quake: 0 });
  }

  startDrive(startStation = 8, initialSpeed = 0) {
    this.audio.unlock();
    this.audio.playUiClick();

    this.mode = 'drive';
    this.paused = false;
    this.cinePlaying = false;
    this.driveElapsed = 0;
    this.driveTopKmh = 0;
    this.driveSimTime = startStation > 500 ? 9.8 : 0;

    this.hud.setHudMode('game');
    this.hudModeIndex = 1;
    this.setCameraMode('rear');

    this.menu.setTitleVisible(false);
    this.menu.setRecoveryVisible(false);
    this.menu.closePause();

    this.world.particles.clear();
    const st = this.physics.reset(startStation, initialSpeed);
    this.vehicle.syncState(st);
    this.world.update(this.driveSimTime, this.driveSimTime, 0, st);
    this.cameraDirector.update(st, { isCinematic: false, snap: true, quake: 0 });
    this._syncTouchVisibility();
    this.menu.showToast('Escape to the Bay Tunnel safe line (1430 m)!', 2600);
  }

  recoverFromBreach() {
    this.audio.playUiClick();
    this.menu.setRecoveryVisible(false);
    const st = this.physics.recoverToLastSafe();
    this.vehicle.syncState(st);
    this.cameraDirector.update(st, { isCinematic: false, snap: true, quake: 0 });
    this._syncTouchVisibility();
  }

  restartActiveMode() {
    if (this.mode === 'cinematic') {
      this.startCinematic();
    } else if (this.mode === 'drive') {
      this.startDrive(8, 0);
    }
  }

  returnToTitle() {
    this.menu.closePause();
    this.showCoverFrameOnTitle();
  }

  togglePause() {
    if (this.mode === 'title') return;
    this.setPaused(!this.paused);
  }

  setPaused(next) {
    this.paused = Boolean(next);
    if (this.paused) {
      this.touchControls.resetAll();
      this._syncTouchVisibility();
      this.audio.pause();
      this.menu.openPause();
    } else {
      this.menu.closePause();
      this._syncTouchVisibility();
      this.audio.resume();
    }
  }

  toggleCinematicPlayback() {
    this.audio.unlock();
    if (this.filmTime >= CINEMATIC_DURATION - 0.02) {
      this.startCinematic();
      return;
    }
    this.cinePlaying = !this.cinePlaying;
    if (!this.cinePlaying) this.audio.pause();
  }

  scrubToFrame(frameIdx) {
    const t = Math.max(0, Math.min(CINEMATIC_DURATION, frameIdx / CINEMATIC_FPS));
    this.filmTime = t;
    this.audio.resetTimelineTriggers();
    this.renderDeterministicFrame(t);
  }

  setCameraMode(id) {
    const idx = CAMERA_MODES.findIndex((c) => c.id === id);
    this.cameraIndex = idx >= 0 ? idx : 0;
    this.cameraDirector.setMode(CAMERA_MODES[this.cameraIndex].id);
  }

  cycleCamera() {
    const allowed = this.mode === 'cinematic'
      ? CAMERA_MODES
      : CAMERA_MODES.filter((c) => c.id !== 'auto');
    const curId = CAMERA_MODES[this.cameraIndex].id;
    const pos = allowed.findIndex((c) => c.id === curId);
    const next = allowed[(pos + 1) % allowed.length];
    this.setCameraMode(next.id);
    this.menu.showToast(`Camera: ${next.label}`, 1200);
  }

  cycleHudMode() {
    this.hudModeIndex = (this.hudModeIndex + 1) % this.hudModes.length;
    const next = this.hudModes[this.hudModeIndex];
    this.hud.setHudMode(next);
    this.menu.showToast(`HUD: ${next.toUpperCase()}`, 1200);
  }

  renderDeterministicFrame(filmTime) {
    const clamped = Math.max(0, Math.min(CINEMATIC_DURATION, filmTime));
    const st = this.timeline.sampleAtTime(clamped);
    const frame = Math.min(1560, Math.round(clamped * CINEMATIC_FPS));
    this.world.prewarmParticlesForTime(clamped, this.timeline);
    const envMetrics = this.world.update(clamped, st.simTime, 0, st);
    this.vehicle.syncState(st);
    this.cameraDirector.update(st, {
      isCinematic: true,
      filmTime: clamped,
      frame,
      snap: true,
      quake: envMetrics.quakeIntensity
    });
    this.renderer.render(this.world.scene, this.camera);
    return { st, frame, envMetrics };
  }

  beginDeterministicExport(width, height) {
    const prev = {
      mode: this.mode,
      paused: this.paused,
      cinePlaying: this.cinePlaying,
      filmTime: this.filmTime,
      cameraMode: CAMERA_MODES[this.cameraIndex].id,
      pixelRatio: this.renderer.getPixelRatio(),
      winW: window.innerWidth,
      winH: window.innerHeight
    };
    this.isExporting = true;
    this.paused = true;
    this.audio.pause();
    this.setCameraMode('auto');
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    return prev;
  }

  endDeterministicExport(prev) {
    this.isExporting = false;
    this.setCameraMode(prev.cameraMode);
    this.filmTime = prev.filmTime;
    this.paused = prev.paused;
    this.cinePlaying = prev.cinePlaying;
    this.handleResize();
    if (prev.mode === 'title') {
      this.showCoverFrameOnTitle();
    } else if (prev.mode === 'cinematic') {
      this.renderDeterministicFrame(this.filmTime);
    }
  }

  captureCoverFrame(width = 1920, height = 1080, mime = 'image/png') {
    const prev = this.beginDeterministicExport(width, height);
    try {
      this.renderDeterministicFrame(SIGNATURE_COVER_TIME);
      return this.renderer.domElement.toDataURL(mime, 0.94);
    } finally {
      this.endDeterministicExport(prev);
    }
  }

  _updatePerfAndAutoScale(frameMs, now) {
    if (frameMs > 0 && frameMs < 250) {
      this.frameSamples[this.sampleCursor] = frameMs;
      this.sampleCursor = (this.sampleCursor + 1) % this.frameSamples.length;
      if (this.sampleCount < this.frameSamples.length) this.sampleCount++;

      let sum = 0;
      for (let i = 0; i < this.sampleCount; i++) sum += this.frameSamples[i];
      const avgMs = sum / this.sampleCount;
      this.fps = Math.round(1000 / Math.max(1, avgMs));

      if (this.settings.autoResolution && this.sampleCount >= 24 && now - this.lastAutoScaleTs > 3200) {
        if (avgMs > 34 && this.pixelScaleMultiplier > 0.72) {
          this.pixelScaleMultiplier = Number(Math.max(0.7, this.pixelScaleMultiplier - 0.14).toFixed(2));
          this.handleResize();
          this.lastAutoScaleTs = now;
        } else if (avgMs < 15.5 && this.pixelScaleMultiplier < 1.0) {
          this.pixelScaleMultiplier = Number(Math.min(1.0, this.pixelScaleMultiplier + 0.1).toFixed(2));
          this.handleResize();
          this.lastAutoScaleTs = now;
        }
      }
    }
  }

  _tick(now) {
    const rawDtMs = now - this.lastFrameTs;
    this.lastFrameTs = now;
    const dt = Math.min(0.05, Math.max(0.001, rawDtMs * 0.001));

    this._updatePerfAndAutoScale(rawDtMs, now);

    if (this.contextLost || this.isExporting) return;

    if (this.mode === 'title') {
      // Title screen holds crisp 17.707s signature cover frame without spinning GPU unnecessarily
      if (this._titleRenderedOnce) return;
      this._titleRenderedOnce = true;
      this.renderer.render(this.world.scene, this.camera);
      return;
    }
    this._titleRenderedOnce = false;

    if (this.mode === 'cinematic') {
      const prevSt = this.timeline.sampleAtTime(this.filmTime);
      if (!this.paused && this.cinePlaying) {
        this.filmTime = Math.min(CINEMATIC_DURATION, this.filmTime + dt);
        if (this.filmTime >= CINEMATIC_DURATION) {
          this.cinePlaying = false;
        }
      } else if (this.paused) {
        return;
      }

      const st = this.timeline.sampleAtTime(this.filmTime);
      const dSim = (!this.paused && this.cinePlaying) ? Math.max(0, st.simTime - prevSt.simTime) : 0;
      const frame = Math.min(1560, Math.round(this.filmTime * CINEMATIC_FPS));

      const envMetrics = this.world.update(this.filmTime, st.simTime, dSim, st);
      this.vehicle.syncState(st);
      this.cameraDirector.update(st, {
        isCinematic: true,
        filmTime: this.filmTime,
        frame,
        dt,
        quake: envMetrics.quakeIntensity
      });

      this.audio.syncCinematicEvents(this.filmTime, !this.paused && this.cinePlaying);
      this.audio.update(st, {
        active: !this.paused && this.cinePlaying,
        quakeIntensity: envMetrics.quakeIntensity,
        fireIntensity: Math.max(envMetrics.fireLeft, envMetrics.fireRight)
      });

      this.hud.update({
        active: true,
        isCinematic: true,
        cinePlaying: this.cinePlaying,
        carState: st,
        filmTime: this.filmTime,
        frame,
        shotName: st.shotName,
        shotId: st.shotId,
        cameraMode: CAMERA_MODES[this.cameraIndex].id,
        fps: this.fps,
        quality: this.settings.quality,
        showFps: this.settings.showFps,
        touchAllowed: false
      });

      this.renderer.render(this.world.scene, this.camera);
      return;
    }

    if (this.mode === 'drive') {
      if (!this.paused && !this.physics.state.fellInBreach && !this.physics.state.finished) {
        const input = this.input.sample();
        const subSteps = 2;
        const subDt = dt / subSteps;
        for (let i = 0; i < subSteps; i++) {
          this.physics.step(input, subDt);
        }
        this.driveSimTime += dt;
        this.driveElapsed += dt;
        this.driveTopKmh = Math.max(this.driveTopKmh, this.physics.state.speedKmh);

        if (this.physics.state.impactStrength > 0.2) {
          this.audio.playImpact(this.physics.state.impactStrength);
        }

        if (this.physics.state.fellInBreach) {
          this.touchControls.resetAll();
          this._syncTouchVisibility();
          this.menu.setRecoveryVisible(true);
        } else if (this.physics.state.finished) {
          this.touchControls.resetAll();
          this._syncTouchVisibility();
          this.audio.pause();
          this.menu.openFinish({
            timeSec: this.driveElapsed,
            topKmh: this.driveTopKmh,
            jumpMeters: this.physics.state.bestAirDistance
          });
        }
      }

      const st = this.physics.state;
      const dSim = !this.paused && !st.fellInBreach ? dt : 0;
      const envMetrics = this.world.update(this.driveSimTime, this.driveSimTime, dSim, st);
      this.vehicle.syncState(st);
      this.cameraDirector.update(st, {
        isCinematic: false,
        filmTime: this.driveSimTime,
        dt,
        quake: envMetrics.quakeIntensity
      });

      this.audio.update(st, {
        active: !this.paused && !st.fellInBreach && !st.finished,
        quakeIntensity: envMetrics.quakeIntensity,
        fireIntensity: Math.max(envMetrics.fireLeft, envMetrics.fireRight)
      });

      this.hud.update({
        active: true,
        isCinematic: false,
        cinePlaying: false,
        carState: st,
        filmTime: this.driveElapsed,
        frame: 0,
        shotName: 'ESCAPE DRIVE',
        shotId: 0,
        cameraMode: CAMERA_MODES[this.cameraIndex].id,
        fps: this.fps,
        quality: this.settings.quality,
        showFps: this.settings.showFps,
        touchAllowed: this.settings.showTouchControls
      });

      this.renderer.render(this.world.scene, this.camera);
    }
  }

  _exposeDiagnostics() {
    window.__COLLAPSE_SF__ = {
      getState: () => ({
        mode: this.mode,
        paused: this.paused,
        cinePlaying: this.cinePlaying,
        filmTime: Number(this.filmTime.toFixed(4)),
        frame: Math.round(this.filmTime * CINEMATIC_FPS),
        fps: this.fps,
        quality: this.settings.quality,
        cameraMode: CAMERA_MODES[this.cameraIndex].id,
        hudMode: this.hud.hudMode,
        trajectorySource: this.timeline.source,
        assets: this.assetReport,
        car: this.mode === 'drive'
          ? this.physics.state
          : this.timeline.sampleAtTime(this.filmTime)
      }),
      seekCinematicTime: (t) => {
        if (this.mode !== 'cinematic') this.startCinematic();
        this.cinePlaying = false;
        this.paused = false;
        this.filmTime = Math.max(0, Math.min(CINEMATIC_DURATION, Number(t) || 0));
        this.renderDeterministicFrame(this.filmTime);
      }
    };
  }
}
