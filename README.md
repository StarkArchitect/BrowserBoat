# THE COLLAPSE: SAN FRANCISCO

A playable, real-time WebGL2 3D San Francisco earthquake escape game and deterministic 26-second cinematic built with Three.js, Vite, Web Audio, and WebCodecs.

## Features

- **Real-Time WebGL2 3D World**: Wet multi-layer San Francisco boulevard with puddles, seismic ripples, drain grates, embedded cable-car rails, overhead wires, 6 distinct architectural families, curved civic plaza & landmark sculpture, articulated station-547 skywalk collapse, station-666 leaking water main flood, collapsing S-bend road slabs, asymmetric twin waterfront tower collapses (`[21.3, 16.5, -885]` & `[-48, 16.5, -886]`), dynamic San Francisco Bay water & breach cascades, layered volumetric fire, Ferry Building clock tower, palm promenade, suspension bridge, and glowing Bay Tunnel.
- **Playable Modes**:
  - **26.00 s Deterministic Cinematic** (`1,560` frames at `60 fps`): Full 7-shot sequence with slow-motion jump physics (`0.84 s` airborne / `3.68 s` film time), timeline scrubbing, camera switching, and 3 HUD modes.
  - **Drive Escape**: Manual hypercar physics with Ackermann front steering, 4-corner suspension travel, acceleration squat, brake dive, body roll, handbrake drift, ramp jump across the 66.33 m breach, breach recovery, and Bay Tunnel safe-zone finish.
- **iPhone & Mobile Multi-Touch Support**: Pointer Events multi-touch pads (`LEFT`, `RIGHT`, `GAS`, `BRK/REV`, `HB`), safe-area insets, portrait/landscape support, plus `LOW`, `MEDIUM`, `HIGH`, and `ULTRA` graphics presets with adaptive resolution scaling.
- **4K60 Video & Cover Export**: Capability-detected WebCodecs H.264 MP4 export (`3840×2160 @ 60 fps` when supported by browser/hardware, with `30 fps`, `1080p`, `720p`, silent, and Cover PNG/JPG options) using `mp4-muxer` and offline stereo audio synthesis.
- **Offline Static Build & PWA**: Relative asset paths compatible with GitHub Pages (`/BrowserBoat/`) and downloadable offline static ZIP (`./downloads/the-collapse-sf-offline.zip`).

## Controls

| Input | Action |
| :--- | :--- |
| `W` / `↑` / Touch `GAS` | Accelerate |
| `S` / `↓` / Touch `BRK/REV` | Brake / Reverse |
| `A` / `D` / `←` / `→` / Touch `LEFT` `RIGHT` | Steer |
| `Space` / Touch `HB` | Handbrake |
| `C` | Cycle camera (`Director`, `Rear Chase`, `Front Track`, `Side Track`, `Hood`, `Low Cine`, `Manual Orbit`) |
| `H` | Cycle HUD (`Cinematic`, `Game`, `Clean`) |
| `R` | Restart run / cinematic |
| `Esc` | Pause / Resume |
| Gamepad | Left stick steer, RT gas, LT brake, A/X handbrake |

## Asset Discovery Note

No external `Models/Hypercar.glb`, `Models/CableCar.glb`, `Models/Skywalk.glb`, or `ShotPath.csv` files were present in the cleared repository. Accordingly:
- The hypercar, cable car, and articulated skywalk are built procedurally to exact specifications (`4.76 m` length, `2.634 m` wheelbase, exact wheel coordinates), with node-mapping ready in `src/game/AssetSystem.js` and `src/game/Vehicle.js` if original `.glb` models are added later to `Models/` or `public/models/`.
- The 26-second path is **procedurally authored** (`trajectoryMode: "procedural-authored"`) in `src/game/CinematicTimeline.js` matching the station milestones (`547`, `666`, `896.99`, `963.32`, `1430`) and timings (`14.55 s`, `17.707 s`, `18.23 s`, `24.81 s`). Dropping `ShotPath.csv` into `public/data/` and rebuilding automatically activates CSV playback.

## Development & Build

```bash
npm install
npm test
npm run dev
npm run build
```

Running `npm run build` outputs the static site to `dist/` and packages the self-contained offline build ZIP to `dist/downloads/the-collapse-sf-offline.zip` and `release/the-collapse-sf-offline.zip`. Because modern browsers restrict ES module imports over `file://`, extract the offline ZIP and serve it locally via any static HTTP server (`python3 -m http.server 8080` or `npx serve .`).
