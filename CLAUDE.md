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
src/core      math, rng, colour, units, FixedLoop
src/voxel     Vox (voxel grid), shadeVox, VoxelModel
src/models    car and prop models, built in code
src/models/car       formula car pieces (body, decals, running gear, liveries, rig)
src/models/landmarks Old City wall, city gate
src/brands    invented sponsor brands, emblems, logo glyphs and where they go
src/render    GameView, FollowCamera, GroundRenderer, Scene, BakedSprite, LiveStack, CarLayer, PropLayer, buildings
src/render/car       car rig (wheels in the set's compound colour), animation, lights
src/render/camera    camera director (zoom levels), G-force
src/world     Track, TrackWalls, PitLane, GroundPlan, TrackDressing, loaders (baku.ts), data types
src/world/dressing   barriers, stands, greenery, officials, pit garages along the lap
src/world/ground     track, street and pit lane paint
src/sim       Car, CarPhysics, WallCollider, Simulation, Tyres, PitLimiter
src/drivers   Driver interface, KeyboardDriver, GamepadDriver, PitButtons
src/ai        SpeedProfile, RaceDriver, PitDriver, PittingDriver, Strategy
src/race      RaceControl, LapTimer, PitControl, TyreRule, sessions, championship
src/race/replay      replay files: input codec, recorder and player
src/audio     engine and race sound
src/fx        particles, skid marks, crash effects
src/game      Game: the composition root; PitStops, SessionRules
src/scenes    one entry per ?scene=: game (default), map, gallery, city, fx
src/ui        HUD, CSS
assets/tracks/<id>/  track.json (racing line), world.json (buildings, trees, parks, water, sea, roads)
assets/fonts  Saira (OFL), the broadcast typeface
tools/geo     Python pipeline: OSM/GeoJSON -> assets
tools/ai      headless race probes (vitest config of its own): races, pit stops, tyres
tools/perf    frame time measurements and recordings
docs/research Baku research report, raw notes, visual references
docs/reports  one analysis report per phase
tools/shots   headless screenshot tool
tests         Vitest
```

## URLs
- `/` game. `?demo=1` autopilot, `?at=<lap metres>` start point, `?t=<seconds>` simulate that long and freeze
  (repeatable screenshots), `?h=<game pixels>` view height.
- `?scene=map` flat debug map (`x`, `y`, `zoom`). `?scene=gallery` model sheet. `?scene=city&x=&y=&angle=` free camera.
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

## Known gaps (see docs/research/baku-city-circuit.md)
- Lap is 5962 m against the official 6003 m (-0.68 %): OSM street centre lines, not the surveyed line. Not scaled.
- Start line position is an estimate (230 m before the T1 apex); OSM has none.
- Corners T1 to T20 come from geometry (`LLLRLRRLRLRLLLLLRLRR`); not yet compared by eye with the official map.
- Width: only 7.6 m (castle, T8 to T12) is published. 14 m where OSM has 4 or more lanes and 12 m elsewhere
  are estimates.
- Elevation is the SRTM shape calibrated to the two official numbers (-24 m low on the start straight, high at
  T13, 26.8 m total); absolute error about 2 to 3 m.
- Pit lane: drivable (limiter, 2.4 s stops, 80 km/h, speeding and exit-line penalties, tyre strategy). Lane
  and limit zone are OSM length, not scaled; time lost to a stop is about 19.5 s (real Baku 19.3 s). Lane width
  and the exit line's end are estimates.
- Autopilot touches the wall in the T9/T10 slalom (impact 7 to 8): the speed profile smooths curvature over 20 m.
- Sector lines are not sourced: lap timing uses three equal sectors.
- Surface: asphalt everywhere (no cobbles on track).

## Roadmap
1. Playable slice around the Maiden Tower: car, camera, ground, barriers, buildings, trees, effects, lap timing.
2. Whole lap dressed: landmarks (Old City walls, Government House, Flame Towers backdrop), pit lane, grid, start lights.
3. AI opponents, then pit stops, tyre wear, qualifying, more tracks.
4. Multiplayer (later): inputs over the network into the same Simulation.
