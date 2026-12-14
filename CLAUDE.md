# Pixel Grand Prix

Pixel-art (voxel sprite-stack) formula racing game. First track: Baku City Circuit, built from real
geographic data. Personal project of Vusal Huseynov. Not for app stores.

## How to work here

- Talk to the user in Azerbaijani, short and direct. Tables and bullets over long prose.
- No em dashes as separators, no marketing tone.
- For any non-trivial change: first an analysis/report phase (what exists, options, plan), then implement.
- Run `npm run typecheck && npm run lint && npm test && npm run build` before saying something is done.
- After a visible change run `npm run shots` (Playwright, `tools/shots/shots.mjs` lists the shots), look at the PNGs in
  `docs/screenshots/`, then show them. Scene and camera for a shot come from the URL (see URLs below).

## Decisions already made

- Stack: Vite + TypeScript (strict, `noUncheckedIndexedAccess`), Vitest, ESLint (typescript-eslint strict) + Prettier. Canvas 2D.
- Art: everything is generated from voxel models in code (the "Dustline Rally" engine approach). No photos or
  copyrighted textures in the game. Photos are only visual references. CC0 textures (Poly Haven, ambientCG) are allowed if ever needed.
- Branding: no real F1, team, sponsor or driver names, logos or liveries. Invent Azerbaijani-style teams and drivers.
  Real places and track layouts are fine.
- Engine: written fresh in TS, modelled on the Dustline Rally single-file HTML engine (same look and feel: sprite
  stacks, oblique 0.72 projection, chase camera constants, ground tiles, particles) but not a 1:1 port: real sizes,
  open-wheel cars, real city. The source HTML is a reference only and stays outside the repo. If it is needed and
  missing, ask the user to upload it again.
- Scale: world units are metres. 16 game pixels per metre (`src/core/units.ts`). Cars are full-detail models (16 voxels per metre); scenery models and ground tiles use a coarse grid of 8 per metre drawn 2 px per unit. Real sizes
  everywhere: car 5.6 x 2.0 m, track width from data.
- Simulation (`src/sim`) is deterministic, fixed 120 Hz, input-driven (`CarInput` in, `SimEvent` out), with no DOM,
  clock or randomness inside. Rendering, camera and effects live outside it. Keep it that way: multiplayer is planned.
- Build order: a small playable slice first (around the Maiden Tower), full map after the user approves the look.
- Track direction: anticlockwise. Start/finish next to the pit lane (OSM way 1513267145).

## Layout

```
src/core      math, rng, colour, units, vec, FixedLoop, pan/zoom input
src/voxel     Vox (voxel grid), shadeVox, VoxelModel
src/models    car (body, rig, liveries, decals), props, landmarks (fortress wall, city gate), safety car, people,
              grandstand, paddock, trees, street furniture, pixel font
src/brands    invented sponsors: brands, emblems, glyphs, logos, placement
src/render    GameView, FollowCamera, camera/ (Director, GForce), GroundRenderer (+ tile worker), Scene,
              BakedSprite, LiveStack, CarLayer, car/ (CarAnim, CarLights, CarRig), PropLayer, MarshalLayer,
              PitCrewLayer, buildings/ (OSM prisms, Government House), mapView
src/world     Track, TrackWalls, PitLane, GroundPlan, TrackDressing (dressing/: barriers, stands, pit, officials,
              greenery), ground/ paint, overtakeLines, widthProfile, loaders (baku.ts), data types
src/sim       Car, CarPhysics, CarCollider, WallCollider, Simulation, Tyres, Energy, StraightMode, OvertakeMode,
              DriverAids, Slipstream, PitLimiter
src/drivers   Driver interface, KeyboardDriver, GamepadDriver, PitButtons
src/ai        SpeedProfile, speedPlan, linePlan, AutoDriver, RaceDriver (traffic, steering, barriers),
              FormationDriver, PitDriver, PittingDriver, NeutralDriver, WideDriver, Strategy
src/race      RaceControl, StartLights, StartGrid, LapTimer, RaceOrder, classification, raceDistance,
              Neutralisation, SafetyCar, TrackLimits, PitControl, PitTypes, TyreRule, TyreSetup, Session,
              SessionControl, SessionPlan, Championship, drivers, solidBody, replay/ (codec, recorder, rewind)
src/fx        particles, skid marks, tyre smoke, exhaust, sparks, crash effects
src/audio     engines, tyres, impacts, crowd, announcer calls, start sounds, mixer, A/V capture
src/game      Game (the composition root), GameRules, SessionRules, PitStops, RaceNeutral, Scenery, Preload
src/scenes    one entry per ?scene=: game (default: title, menus, sessions, race), replay, map, gallery, city,
              fx, brands; shell (menus, pause, race end), flow, weekend, weekendScene, raceExtras
src/ui        Hud, TimingTower, SessionHud/SessionTower/SessionInfo, Telemetry, TyrePanel, EnergyPanel, PitHud,
              Popups, radio, BroadcastCards, RaceResult, StartGraphic, Minimap, menus (TitleScreen,
              SessionMenu, SettingsPanel, ControlsHelp, ChampionshipPanel), ReplayViewer, stores, CSS
assets/tracks/<id>/  track.json (racing line, pit lane), world.json (buildings, trees, parks, water, sea, roads)
tools/geo     Python pipeline: OSM/GeoJSON -> assets
tools/ai      headless race probes (own vitest config, not part of `npm test`)
tools/perf    frame-time and A/V recording tools
tools/shots   headless screenshot tool
docs/research Baku research report, raw notes, visual references
docs/reports  one analysis report per phase; release.md is the release summary
tests         Vitest
```

## URLs

A bare `/` opens the title screen, then the main menu (the autopilot races behind it).

| Param                                | Meaning                                                                                                                                                                                   |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scene=`                             | `game` (default), `replay`, `map` (`x`, `y`, `zoom`), `gallery` (`model=<id>[,<id>]`, `angles=`, `zoom=`), `city` (`x`, `y`, `angle`, `reveal=x,y;x,y`, `perf=<frames>`), `fx` (`fx=crash | scrape                                  | spin                                                                     | ...`, `d`, `offset`, `angle`, `v`, `livery`, `fps`, `debug=1`), `brands` |
| `session=`                           | `menu`, `practice` (`fp`), `quali` (`q`), `race`. With it: `quali=short                                                                                                                   | ko`, `dist=10                           | 25                                                                       | 50                                                                       | 100`, `cars=1..20`, `demo=1`, `grid=quali | <seats>`, `wk=1`(part of a weekend),`fmt=sprint`(sprint weekend),`sprint=1`(the sprint race),`round=<n>`(championship round),`panel=season | sessions`(menu page),`skip=end | all | <seconds>`(time skip in a timed session),`scale=` (session length factor) |
| `demo=1`                             | the autopilot drives the player's car                                                                                                                                                     |
| `at=<lap m>`                         | start point; `at=0` is the real grid with start lights, anything else a rolling start                                                                                                     |
| `t=<s>`                              | simulate that long and freeze (repeatable screenshots; no sound, no first-run help)                                                                                                       |
| `h=<px>`                             | view height in game pixels                                                                                                                                                                |
| `px`, `py`, `pa`                     | fixed camera: metres, and the world direction (degrees) up the screen                                                                                                                     |
| `cars=<n>`                           | cars on track, 1..20 (plain game 10, sessions 20 by default)                                                                                                                              |
| `laps=<n>`, `dist=<%>`               | race distance (`laps` wins; 51 laps when neither is given)                                                                                                                                |
| `seed=<n>`, `lights=0`               | start-lights hold seed; no start sequence                                                                                                                                                 |
| `formation=1`, `ff=1` or `ff=<n>`    | formation lap before the lights (grid at 0), 8x or n x faster; F skips it in the game                                                                                                     |
| `tyre=s                              | m                                                                                                                                                                                         | h`, `wear=<x>`, `tyres=0`, `tyrerule=0` | player's start set, wear multiplier, no tyre model, no two-compound rule |
| `box=<lap>[,<lap>]`                  | every car boxes at the end of those laps                                                                                                                                                  |
| `incident=<lap m>@<s>`, `type=yellow | vsc                                                                                                                                                                                       | sc                                      | red`                                                                     | forced incident (default sc)                                             |
| `wide=1`                             | with `demo=1`: the autopilot runs wide at the marked corners (track-limits test)                                                                                                          |
| `season=demo`                        | demo championship standings                                                                                                                                                               |
| `savereplay=1`                       | keep the replay at the first picture (screenshots)                                                                                                                                        |
| replay page                          | `seek=<tick>`, `follow=<car id>`, `speed=0.5                                                                                                                                              | 1                                       | 2                                                                        | 4`, `free=1`                                                             |
| `rec=<s>`, `warm=<m>`                | A/V recording mode (`tools/perf/recordAv.mjs`), ground prefetch distance                                                                                                                  |

- One-off screenshot: `node tools/shots/shoot.mjs --dev --url='?demo=1&t=5' --out=/path/x.png` (`--port=` if 4179 is busy).

## Geo pipeline (run from repo root, needs numpy and pillow)

1. `python3 tools/geo/build_track.py` writes `assets/tracks/baku/track.json`: routes the lap along OSM street
   centre lines through the 8 `highway=raceway` connectors (`centreline.py`), makes room for the track beside
   buildings and the other carriageway (`clearance.py`), names T1 to T20 (`corners.py`), adds `elev`
   (`elevation.py`, SRTM calibrated to -24 m and +2.8 m), `width` (`width.py`) and the pit lane (`pitlane.py`).
   Pass a path to write elsewhere.
2. `python3 tools/geo/export_world.py tools/geo/baku-osm.geojson assets/tracks/baku/track.json assets/tracks/baku/world.json`
   (same projection as the track; rerun only if the OSM extract or `geo.py` changes).
3. `python3 tools/geo/preview.py /some/dir/out.png [track.json] [x0 y0 x1 y1 [px per m]]` or `--profile` for a
   visual check. Keep the pictures outside the repo.

- `python3 tools/geo/dem_crop.py N40E049.hgt.gz` is only needed if the area changes (writes `tools/geo/baku-srtm1.json`).

Coordinates: metres, x east, y south (screen-down), origin lat0/lon0 in track.json, WGS84 metres per degree at
lat0 (`tools/geo/geo.py`). Hard-coded world positions must use the same projection.
Credits: "© OpenStreetMap contributors" (ODbL, must be shown in the game), NASA SRTM (public domain).
The bacinger line (MIT) is only a cross-check now.

## Known gaps (see docs/research/baku-city-circuit.md and docs/reports/release.md)

- Lap is 5962 m against the official 6003 m (-0.68 %): OSM street centre lines, not the surveyed line. Not scaled.
- Start line position is an estimate (230 m before the T1 apex); OSM has none.
- Corners T1 to T20 come from geometry (`LLLRLRRLRLRLLLLLRLRR`); not yet compared by eye with the official map.
- Width: only 7.6 m (castle, T8 to T12) is published. 14 m where OSM has 4 or more lanes and 12 m elsewhere
  are estimates.
- Elevation is the SRTM shape calibrated to the two official numbers (-24 m low on the start straight, high at
  T13, 26.8 m total); absolute error about 2 to 3 m.
- Pit lane: OSM centre line (727 m, limit zone 371 m), not surveyed; lane width and the exit line end are
  estimates. A stop costs about 19.4 s (real 19.3 s).
- Sector lines are not sourced: lap timing uses three equal sectors.
- Surface: asphalt everywhere (no cobbles on track).
- Rules: the FIA 2026 sporting regulations could not be opened (blocked); the `[verify]` items in
  `docs/reports/race-format.md` come from secondary sources. Straight Mode drag, tyre and energy numbers are
  tuned, not published.
- No weather (no inters or wets), no damage model (a car retires only by the black flag), no tyre allocation
  or parc fermé.
- The formation lap takes about 3 min at Baku (F skips it). After a red flag the field needs about 3 min to
  reach the pit lane queue.
- Replays and lockstep are checked on one engine build; cross-browser float determinism is not guaranteed.

## Roadmap

1. Done: playable slice around the Maiden Tower (car, camera, ground, barriers, buildings, trees, effects, lap
   timing).
2. Done: whole lap dressed (Old City walls and gates, Government House, Flame Towers backdrop, pit lane, grid,
   start lights, marshals, invented sponsors).
3. Done: AI opponents, weekend (practice, qualifying, sprint), pit stops, tyre wear, 2026 aids, flags, VSC,
   safety car, red flag with standing restart, championship, replays. Open: more tracks.
4. Multiplayer (later): inputs over the network into the same Simulation.
