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
- Scale: world units are metres. 8 game pixels per metre, 1 voxel = 0.125 m (`src/core/units.ts`). Real sizes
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
src/render    GameView, FollowCamera, GroundRenderer, Scene, BakedSprite, LiveStack, CarLayer, PropLayer, buildings
src/world     Track, TrackWalls, GroundPlan, TrackDressing, loaders (baku.ts), data types
src/sim       Car, CarPhysics, WallCollider, Simulation
src/drivers   Driver interface, KeyboardDriver
src/ai        SpeedProfile, AutoDriver (opponents later)
src/race      LapTimer (pit stops, qualifying later)
src/fx        particles, skid marks, crash effects
src/game      Game: the composition root
src/scenes    one entry per ?scene=: game (default), map, gallery, city, fx
src/ui        HUD, CSS
assets/tracks/<id>/  track.json (racing line), world.json (buildings, trees, parks, water, sea, roads)
tools/geo     Python pipeline: OSM/GeoJSON -> assets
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

## Geo pipeline (run from repo root, needs numpy, cairocffi, pillow)
1. `python3 tools/geo/trace.py tools/geo/baku-osm.geojson tools/geo/baku-bacinger-az-2016.geojson` snaps the
   bacinger line (MIT, coarse) onto OSM streets, resamples every 4 m.
2. `python3 tools/geo/corners.py` orients the lap with the pit lane, rolls it so index 0 is the start line, detects corners.
3. `python3 tools/geo/separate.py` pushes apart laps that snapped onto the same street (Neftchilar carriageways).
4. `python3 tools/geo/corners.py` again (corner indices after step 3).
5. `python3 tools/geo/export_world.py tools/geo/baku-osm.geojson assets/tracks/baku/track.json assets/tracks/baku/world.json`
6. `python3 tools/geo/render.py` writes `docs/research/baku-track-preview.png` for a visual check.

Coordinates: metres, x east, y south (screen-down), origin lat0/lon0 in track.json.
OSM data is ODbL: the game must credit "© OpenStreetMap contributors".

## Known gaps (see docs/research/baku-city-circuit.md)
- Lap measures ~5945 m vs official 6003 m.
- Detector finds 16 corners, official count is 20 (fast kinks on the Neftchilar straight are too gentle).
  Corner numbers are therefore not the official ones yet. T1-T4 (L, L, L, R) match.
- No per-corner elevation in the data yet. Copernicus GLO-30 has no tile for Azerbaijan; SRTM 1" is reachable at
  `elevation-tiles-prod.s3.amazonaws.com/skadi/N40/N40E049.hgt.gz` and matches the known shape. Known: 26.8 m total change, low ~-24 m on the seafront, high at T13, climb T8-T11.
- Track width only known at the castle (7.6 m at T8/T9). Use ~12 m elsewhere until checked.
- Surface: asphalt everywhere (no cobbles on track).

## Roadmap
1. Playable slice around the Maiden Tower: car, camera, ground, barriers, buildings, trees, effects, lap timing.
2. Whole lap dressed: landmarks (Old City walls, Government House, Flame Towers backdrop), pit lane, grid, start lights.
3. AI opponents, then pit stops, tyre wear, qualifying, more tracks.
4. Multiplayer (later): inputs over the network into the same Simulation.
