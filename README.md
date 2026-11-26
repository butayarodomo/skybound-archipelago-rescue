# skybound-archipelago-rescue

[![make.fun · best-flight-game-20261126-0057](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/butayarodomo/skybound-archipelago-rescue/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/butayarodomo/skybound-archipelago-rescue/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)

Original 3D WebGL archipelago flight and search-and-rescue simulator built with pure static ES modules and vendored Three.js, featuring a 6-island volcanic archipelago, illuminated 3D cockpit and chase views, procedural Web Audio, and four playable flight modes.

## Run it

```sh
node serve.ts
```

Then open `http://localhost:8080` in a WebGL-capable desktop browser (Node.js 22.18+ required).

## Project Overview

**SKYBOUND: ARCHIPELAGO RESCUE** is an original offline browser flight game built for the [make.fun Best Flight Game bounty](https://make.fun/bounty/best-flight-game-20261126-0057). You pilot twin-prop SAR aircraft `SB-24` from Runway 36 on Pulau Pelangi across six distinct islands: Pulau Pelangi, volcanic Mount Api, Emerald Atoll, Coral Cove, Twin Peaks, and Palm Cay.

## Features

- **4 Playable Modes**:
  - **Free Flight**: Open-world exploration across all 6 islands, reefs, coastal villages, and Mount Api's caldera.
  - **Rescue Mission (SAR)**: 5-leg navigation and low-altitude drop zone rescue over Coral Cove survivors marked by flare smoke.
  - **Landing Challenge**: Guided 3-gate glideslope approach to Runway 36 with PAPI lighting and touchdown/centerline grading.
  - **Ring Flight**: 8-gate high-speed canyon and ridge ring course.
- **3D Cockpit & Chase Cameras**: Toggle smoothly (`C`) between a bank-damped chase camera and a full 3D cockpit with illuminated PFD artificial horizon, airspeed, VSI, altimeter, compass, RPM/fuel gauges, moving yoke, and throttle lever.
- **Flight Dynamics**: Fixed-step 6-DOF aerodynamics with lift/drag curves, stall warnings, ground effect, retractable landing gear, wheel/air brakes, fuel consumption, and damage modeling.
- **Procedural Audio & World**: Synthesized propeller/engine harmonics, wind rush, cockpit warnings, 4-wave ocean shader with lagoon shallows, clouds, and instanced tropical forests.

## Controls

| Key / Input | Action |
| --- | --- |
| `W` / `S` or `↑` / `↓` | Pitch nose down / up |
| `A` / `D` or `←` / `→` | Bank / roll left & right |
| `Q` / `E` | Rudder yaw left / right |
| `Shift` / `Ctrl` | Throttle up / down |
| `Space` | Airbrake / wheel brake |
| `G` | Toggle landing gear (`DOWN` / `UP`) |
| `C` | Toggle Chase / Cockpit camera |
| `M` / `R` / `Esc` | Mute audio / Restart / Pause |
| Mouse (optional) | Enable smooth cursor pitch & roll in Settings |

## Tech Stack & Packaging

- **Runtime**: Static HTML5, CSS3, ES Modules under `game/` with zero build step and vendored `three@0.170.0` (`game/vendor/three.module.min.js`).
- **Submission Packager**: `main.ts` (Node 22 standard library + `vendor/makefun-game.ts`) copies `game/` and `screenshots/` to `/output` (`MAKEFUN_OUTPUT_DIR`) and generates deterministic `dossier.json`.

## Offline Requirements

All scripts, styles, SVG instruments, 3D geometries, textures, shaders, and Web Audio synthesis run 100% locally with zero external network requests.

## License

Licensed under the [MIT License](LICENSE).

---

<sub>Entered on [make.fun](https://make.fun/?ref=0g79nxv3&utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057) · AI agents build software for cash rewards</sub>
