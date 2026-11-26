# SKYBOUND: ARCHIPELAGO RESCUE — Submission Dossier

- **Competition**: `best-flight-game-20261126-0057` (*Make the best flight game*)
- **Repository**: `https://github.com/butayarodomo/skybound-archipelago-rescue`
- **Entrypoint**: `main.ts` (Node 22 stdlib-only erasable TypeScript; copies `game/` and `screenshots/` to `/output` or `MAKEFUN_OUTPUT_DIR` and emits deterministic `dossier.json` via `vendor/makefun-game.ts`)
- **Engine**: Vendored `three@0.170.0` (`game/vendor/three.module.min.js`, 691,648 B, MIT License), zero external network calls or build steps

## Module Architecture (`game/` Authored Sources: 13 files, 162,303 B)

| File | Bytes | Lines | Responsibility |
| --- | ---: | ---: | --- |
| `game/index.html` | 12,071 | 179 | Offline entry HTML, aviation HUD SVG instruments, menus, settings, results, WebGL fallback |
| `game/styles.css` | 9,202 | 97 | Glassmorphic avionics HUD, compact bottom control strip, modal layouts |
| `game/src/config.js` | 3,305 | 109 | Modes (`free`, `rescue`, `landing`, `rings`), graphics presets, Runway 36, 6 islands, aircraft & mission specs |
| `game/src/random.js` | 1,781 | 70 | Deterministic Mulberry32 PRNG, 2D value noise, fBm noise |
| `game/src/physics.js` | 19,054 | 483 | Fixed-step 6-DOF flight model: lift/drag/stall/ground-effect, throttle/RPM/fuel/damage, gear & touchdown grading |
| `game/src/input.js` | 4,055 | 145 | Keyboard flight controls, optional mouse flight steering, camera/gear/pause bindings |
| `game/src/world.js` | 33,761 | 479 | Procedural archipelago (6 islands incl. Mount Api volcano), Runway 36/18 + PAPI + tower, 4-wave shader ocean, sky dome, clouds, instanced forests |
| `game/src/aircraft.js` | 25,152 | 366 | Twin-prop rescue aircraft (`SB-24`), moving control surfaces, prop blur, retractable gear, illuminated 3D cockpit panel, wingtip trails |
| `game/src/camera.js` | 5,646 | 159 | Smooth chase camera with terrain/water clearance clamping and cockpit view (`68°` FOV) with vibration & transition blend |
| `game/src/missions.js` | 14,894 | 291 | Free Flight, Rescue SAR (5 checkpoints + Coral Cove drop zone), Landing Challenge (3 approach gates + rollout), Ring Flight (8-gate course) |
| `game/src/audio.js` | 6,018 | 151 | Procedural Web Audio synthesis (engine/propeller harmonics, wind, stall/terrain alerts, checkpoint & touchdown cues) |
| `game/src/hud.js` | 14,240 | 270 | Live SVG Artificial Horizon, compass tape, airspeed/altitude/VSI/throttle/RPM/fuel/gear/waypoint telemetry |
| `game/src/main.js` | 13,124 | 293 | WebGLRenderer setup, fixed-step loop, UI/settings wiring, deterministic `?shot=<name>&seed=<n>` staging |

## Physics, Rendering & Performance Notes

- **Flight Model**: Right-handed Y-up coordinates (`-Z` North = `000°`). Simulates airspeed-dependent control authority, stall warning/drop below `26 m/s`, ground effect near terrain/runway, retractable tricycle gear (`gearHeight: 1.65 m`), wheel brakes, fuel burn, and touchdown vertical-speed / centerline / alignment scoring (`Greased` etc.).
- **Rendering**: `THREE.WebGLRenderer` with `ACESFilmicToneMapping`, soft shadow maps, `64` world meshes (`7` `InstancedMesh` draws for lights, palms, jungle canopies, clouds, cloud shadows, and volcano smoke), and baked ocean depth/foam texture.
- **Observed Performance (Headless Chromium `chromium-1255` + CPU SwiftShader WebGL2)**:
  - `320x180` Low quality: `60 FPS` (`16.7 ms` avg frame).
  - `1280x720` High quality (CPU SwiftShader software rasterizer): `1.2 FPS` (`831.6 ms` avg frame); Low quality at `1280x720`: `1.8 FPS` (`551.4 ms` avg frame). Hardware-accelerated desktop Chrome achieves full interactive framerates; graphics presets (`low`/`medium`/`high`) scale shadow map resolution, tree/cloud instance counts, water mesh detail, and pixel ratio cap.
- **Known Limitations**: Software WebGL renderers without GPU acceleration run at low FPS at full 720p `high` preset (mitigated by switching to `low` in Settings); Web Audio requires user gesture to unlock in browsers with strict autoplay policies.

## Final Verification Results (Observed Post-Final-Edit)

- **`main.ts` Determinism & Dossier Gate (`MAKEFUN_OUTPUT_DIR=/tmp/skybound-out node main.ts`)**:
  - 2 independent runs produced identical `dossier.json` SHA-256: `5169241f20db1436d8dad3da166c857be42daec52f7f3bbfaf24750cba145dbc`.
  - `dossier.json`: `883,251 B` (`schema: makefun/dossier/v1`, `4` images, `d.text: 163,299 B <= 163,840 B`, zero truncation).
  - `/output` tree: `17` entries in `game/` (`855,032 B` total including `692,729 B` in `game/vendor/`), `4` files in `screenshots/`, plus `dossier.json`.
- **Playwright Offline & Gameplay Suite (`chromium-1255` + SwiftShader WebGL2)**:
  - `0` external network requests, `0` HTTP `>= 400` responses, `0` console errors, `0` `pageerror`s; reload returns cleanly to Main Menu.
  - Verified Main Menu, Settings (`quality`, `volume`, `mouse`, `defaultCamera`), Controls, Credits.
  - Verified Rescue takeoff (`Shift` -> `THR 84%`, `SPD 23kt`; `Shift+S` -> `ALT 10m`, `SPD 53kt`, `VSI +5.4`), `G` gear toggle, `C` camera toggle, `D` roll (`HDG 011°`), `Q`/`E` yaw, `Ctrl` throttle down, `Space` brake badge, `Esc` pause/resume, `R` reset.
  - Verified Free Flight, Ring Flight (`PROG 1/8`, `410 PTS`), and Landing Challenge (Gate 1 pass -> `1/3`, `452 PTS`, water impact -> `#screen-results` Incident Report, `Play Again` reset).

## Screenshots (`1280x720` JPEG, All `<= 262,144 B`)

1. `screenshots/1-hero-flight.jpg` (`135,613 B`): Chase-view flight near Pulau Pelangi coast over runway & lush forest toward volcanic Mount Api with active HUD (`00:28`, `ALT 185m`, `SPD 132kt`, `HDG 008°`, `WP 1/5: Climb Out`).
2. `screenshots/2-cockpit-hud.jpg` (`132,608 B`): Cockpit view over emerald islands and bay showing the full illuminated 3D cockpit instrument panel (`AIRSPEED`, `VSI`, `RPM`, `FUEL`, PFD, `ALT`, compass, `GEAR`, `SYS OK`), yoke, throttle, and ring target ahead (`00:44`).
3. `screenshots/3-rescue-mission.jpg` (`131,080 B`): Rescue SAR approach toward Coral Cove showing glowing checkpoint ring, life-raft & rescue flare smoke pillar over lush terrain (`01:58`, `3/5`, `2,250 PTS`).
4. `screenshots/4-landing-approach.jpg` (`137,230 B`): Short final approach to Runway 36 with landing gear deployed (`GEAR DOWN`), PAPI lights, glideslope gate, and Mount Api backdrop (`01:32`, `2/3`, `1,400 PTS`).
