# Pixel Grand Prix

Pixel-art (voxel sprite-stack) formula racing game. First track: Baku City Circuit, built from real
geographic data. Personal project of Vusal Huseynov. Not for app stores.

## How to work here
- Talk to the user in Azerbaijani, short and direct. Tables and bullets over long prose.
- No em dashes as separators, no marketing tone.
- For any non-trivial change: first an analysis/report phase (what exists, options, plan), then implement.
- Run `npm run typecheck && npm run lint && npm test && npm run build` before saying something is done.
- After a visible change run `npm run shots` (Playwright, `tools/shots/shots.mjs` lists the shots), look at the PNGs in
  `docs/screenshots/`, then show them. Camera for a shot comes from the URL: `?x=&y=&zoom=` (metres, CSS px per metre).

## Decisions already made
- Stack: Vite + TypeScript (strict, `noUncheckedIndexedAccess`), Vitest, ESLint (typescript-eslint strict) + Prettier. Canvas 2D.
- Art: everything is generated from voxel models in code (the "Dustline Rally" engine approach). No photos or
  copyrighted textures in the game. Photos are only visual references. CC0 textures (Poly Haven, ambientCG) are allowed if ever needed.
- Branding: no real F1, team, sponsor or driver names, logos or liveries. Invent Azerbaijani-style teams and drivers.
  Real places and track layouts are fine.
- Engine: port the Dustline Rally single-file HTML engine into TS modules. Keep its mechanics (sprite stacks,
  surfaces, physics feel). The source HTML is a local reference only: it lives in `legacy/dustline-rally.html`,
  is gitignored and must never be committed or pushed. If it is missing, ask the user to upload it again.
- Track direction: anticlockwise. Start/finish next to the pit lane (OSM way 1513267145).

## Layout
```
src/core      loop, input, math, small utilities (wrapAt, vec)
src/render    camera, map view (debug), later voxel/sprite-stack renderer
src/world     track model, world data types, track loaders (baku.ts)
src/vehicles  car physics and voxel car models (to port)
src/race      laps, timing, pit stops, qualifying (to build)
src/ai        opponent cars (to build)
src/ui        screens, HUD, CSS
assets/tracks/<id>/  track.json (racing line), world.json (buildings, trees, parks, water, sea, roads)
tools/geo     Python pipeline: OSM/GeoJSON -> assets
docs/research Baku research report and raw notes
docs/reports  one analysis report per phase
tools/shots   headless screenshot tool
tests         Vitest
```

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
1. Port Dustline Rally engine to TS, rally still playable (proof the port works).
2. Baku track in the voxel renderer: racing line, walls, buildings from world.json, landmarks
   (Maiden Tower, Old City walls, Government House, Flame Towers backdrop).
3. Open-wheel formula car, closed-lap racing, timing.
4. AI opponents, then pit stops, tyre wear, qualifying, more tracks.
