# RIVERLINE — BrowserBoat

A procedural 3D river-boat exploration game built with Three.js. The scene is designed around a wooded freshwater river, small white runabout, shimmering green water, shoreline rocks, forest canopy, boat wake, spray, and a synthesized soundscape.

## Run locally

Because the game uses JavaScript modules, serve this folder over HTTP rather than opening `index.html` as a `file://` URL:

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

Audio starts after the first user gesture, as required by mobile browsers. All environment geometry and sound effects are procedural; no paid models, textures or audio files are required. Three.js is loaded from jsDelivr.

## Rendering and performance

The project is tuned for mobile browser GPUs: device pixel ratio is capped, the scene uses instanced woodland/rock/grass geometry, spray uses a bounded particle pool, and shadows can be disabled with the quality button. It supports portrait and landscape layouts.

## Inspiration and acknowledgements

The scene recreates the *type* of river-boat experience shown in the supplied reference clip. Its underlying engineering approach is informed by public Three.js boat-simulation work, including the MIT-licensed [Open Water](https://github.com/bob6664569/open-water) project (particularly its touch-first control flow, camera modes, adaptive rendering, wake/boat audio concepts, and procedural simulation approach). This repository's game implementation is an independent procedural build.

## License

This project is released under the MIT License. See `LICENSE`.
