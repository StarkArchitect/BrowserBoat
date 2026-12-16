# RIVERLINE — BrowserBoat

A procedural 3D freshwater river-boat exploration game built with Three.js. It recreates the type of boating experience in the supplied Reel: a small white runabout on a green wooded river, with moving water, wake, spray, changing camera angles, underwater viewing and a generated soundscape.

## Run locally

Serve this folder over HTTP (do not open `index.html` as a `file://` URL):

```bash
python3 -m http.server 8080
```

Then open `http://localhost:8080`.

## Controls

- **W / Up:** throttle forward
- **S / Down:** reverse
- **A / D or Left / Right:** steer
- **Space:** neutral throttle
- **C:** cycle chase, side, helm, overhead and underwater cameras
- **R:** reset boat
- **M:** toggle sound
- **Mouse drag / touch drag:** orbit camera
- **Mouse wheel:** zoom
- **Touch:** drag the on-screen analogue pad up/down for throttle/reverse and left/right to steer; use CAMERA to cycle views

Sound begins after the first tap/click because mobile browsers restrict audio autoplay. Engine, wind, water, splashes and bird calls are synthesized in-browser. No paid assets or downloaded audio are required. Three.js is loaded from jsDelivr.

## GitHub Pages deployment

1. Open this repository's **Settings → Pages**.
2. Under **Build and deployment → Source**, select **GitHub Actions** and save.
3. Open **Actions → Deploy BrowserBoat to GitHub Pages** and run the workflow on `main` (or push a new commit).

The first deployment cannot create the Pages site through the connected GitHub App permissions, so this one-time setting must be enabled manually.

## Rendering

The scene uses procedural water, shoreline, forest, rocks, grass, wake, spray and hills. Instancing and a capped pixel ratio are used to keep the workload suitable for mobile browsers. It supports portrait and landscape layouts. The driving model is lightweight arcade-style boat handling rather than a marine engineering simulation.

## Acknowledgements

The implementation is an independent procedural build, informed by public Three.js boat-simulation patterns including the MIT-licensed [Open Water](https://github.com/bob6664569/open-water) project.

## License

MIT. See `LICENSE`.
