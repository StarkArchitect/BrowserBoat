import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export class AssetSystem {
  constructor() {
    this.manifest = {
      models: { hypercar: null, cableCar: null, skywalk: null },
      trajectory: null,
      trajectoryMode: 'procedural-authored'
    };
    this.csvText = null;
    this.models = {
      hypercar: null,
      cableCar: null,
      skywalk: null
    };
    this.loader = new GLTFLoader();
  }

  async discoverAndLoad(onProgress) {
    onProgress?.(0.1, 'Checking asset manifest');
    try {
      const res = await fetch('./data/assets-manifest.json', { cache: 'no-cache' });
      if (res.ok) {
        this.manifest = await res.json();
      }
    } catch {
      // Offline/unit-test environments without HTTP fetch cleanly use procedural defaults.
    }

    const loadTasks = [];

    if (this.manifest.trajectory) {
      loadTasks.push(
        fetch(this.manifest.trajectory)
          .then((r) => (r.ok ? r.text() : null))
          .then((txt) => {
            if (txt && txt.trim().length > 0) {
              this.csvText = txt;
            }
          })
          .catch(() => {})
      );
    }

    const loadGlb = (key, url) => {
      if (!url) return;
      loadTasks.push(
        new Promise((resolve) => {
          this.loader.load(
            url,
            (gltf) => {
              this.models[key] = gltf;
              resolve();
            },
            undefined,
            () => resolve()
          );
        })
      );
    };

    loadGlb('hypercar', this.manifest.models?.hypercar);
    loadGlb('cableCar', this.manifest.models?.cableCar);
    loadGlb('skywalk', this.manifest.models?.skywalk);

    if (loadTasks.length > 0) {
      onProgress?.(0.22, 'Loading supplied models & trajectory');
      await Promise.all(loadTasks);
    } else {
      onProgress?.(0.22, 'Using procedural geometry & authored trajectory');
    }

    return {
      manifest: this.manifest,
      hasSuppliedHypercar: Boolean(this.models.hypercar),
      hasSuppliedCableCar: Boolean(this.models.cableCar),
      hasSuppliedSkywalk: Boolean(this.models.skywalk),
      hasSuppliedTrajectory: Boolean(this.csvText)
    };
  }
}
