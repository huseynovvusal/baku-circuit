# Perf 1: is the drive smooth?

Measured 2026-12-14, production build (`vite build` + `vite preview`), demo autopilot. Absolute fps is a floor.

## Method

- `tools/perf/perf.mjs` opens `/?demo=1&cars=N&at=D` in headless Chromium (Playwright). Before any game code runs, it wraps
  `requestAnimationFrame` so that every callback records its timestamp (frame interval) and its own duration
  (script time: game logic plus the canvas calls it issues). Long tasks (over 50 ms) come from
  `PerformanceObserver`. Each case: wait for the first frame, 3 s warm-up, then 20 s recorded.
- Matrix: 10 cars on all 4 viewports x 3 start points. 1 and 20 cars only at 1280x720 DPR 2.
- `--profile=<case>` adds a CDP CPU profile (200 us sampling). The build carries a source map, so the
  functions resolve to `src/` files and lines. The profile also isolates the longest busy stretch (the worst
  stall) and shows what ran inside it.
- `tools/perf/steps.mjs` replays the recorded frame times through the game's fixed-step rule (120 Hz, no
  render interpolation). It shows how many sim steps each drawn frame gets.

## Test machine caveats

- Headless Chromium here has **no GPU**: 2D canvas is rasterised in software on the CPU. In the profiles,
  `drawImage` self time (36-50 %) and `(program)` (27-34 %) are mostly raster work. On a desktop with a
  GPU-accelerated canvas, both get much cheaper. The
  _relative_ costs and the stalls still apply. Script time depends less on the GPU: compare that first.
- 4 CPUs shared with other agents (load average about 2). Headless vsync is 60 Hz, so every frame interval is a multiple of 16.7 ms. A frame that misses vsync
  lasts 33 ms, which makes "over 20 ms" equal to "over 33 ms" in every row.

## Results (production build, 20 s per case)

Interval = time between frames, ms. Script = time inside the rAF callback, ms. Stall = longest frame.

| case (cars, viewport, at) | fps  | p50  | p95  | p99  | stall    | >33 ms | script p50 / p95 | heap MB |
| ------------------------- | ---- | ---- | ---- | ---- | -------- | ------ | ---------------- | ------- |
| 1, 1280x720@2, 0          | 58.4 | 16.7 | 16.8 | 33.3 | 34       | 32     | 4.0 / 14.4       | 36      |
| 1, 1280x720@2, 2600       | 55.9 | 16.7 | 33.3 | 33.4 | 50       | 80     | 4.7 / 13.3       | 40      |
| 1, 1280x720@2, 3600       | 54.2 | 16.7 | 16.8 | 33.4 | **1017** | 52     | 4.1 / 9.0        | 25      |
| 10, 1280x720@1, 0         | 42.7 | 16.7 | 33.4 | 50.0 | 67       | 335    | 13.0 / 24.7      | 26      |
| 10, 1280x720@1, 2600      | 42.9 | 16.7 | 33.4 | 33.5 | 67       | 332    | 12.2 / 18.4      | 32      |
| 10, 1280x720@1, 3600      | 45.1 | 16.7 | 33.4 | 33.4 | **1100** | 225    | 11.0 / 17.0      | 45      |
| 10, 1280x720@2, 0         | 36.9 | 33.3 | 33.4 | 50.0 | 67       | 440    | 15.1 / 27.6      | 36      |
| 10, 1280x720@2, 2600      | 39.1 | 16.8 | 33.4 | 50.0 | 50       | 382    | 12.8 / 21.4      | 36      |
| 10, 1280x720@2, 3600      | 44.3 | 16.7 | 33.4 | 33.4 | **1050** | 242    | 10.9 / 18.3      | 25      |
| 10, 1920x1080@1, 0        | 53.1 | 16.7 | 33.3 | 33.4 | 50       | 132    | 11.5 / 18.1      | 30      |
| 10, 1920x1080@1, 2600     | 53.5 | 16.7 | 33.3 | 33.4 | 50       | 128    | 9.7 / 16.6       | 22      |
| 10, 1920x1080@1, 3600     | 53.7 | 16.7 | 16.8 | 33.4 | **1067** | 45     | 9.5 / 14.4       | 30      |
| 10, phone 390x844@3, 0    | 57.1 | 16.7 | 16.8 | 33.4 | 67       | 54     | 10.0 / 18.0      | 32      |
| 10, phone 390x844@3, 2600 | 58.2 | 16.7 | 16.8 | 33.4 | 33       | 36     | 9.2 / 15.4       | 34      |
| 10, phone 390x844@3, 3600 | 55.4 | 16.7 | 16.8 | 16.8 | **1133** | 11     | 9.2 / 13.8       | 51      |
| 20, 1280x720@2, 0         | 31.1 | 33.3 | 50.0 | 66.6 | 83       | 501    | 18.6 / 33.9      | 32      |
| 20, 1280x720@2, 2600      | 35.2 | 33.3 | 50.0 | 50.1 | 67       | 425    | 16.0 / 27.2      | 38      |
| 20, 1280x720@2, 3600      | 39.7 | 16.7 | 33.4 | 50.0 | **967**  | 332    | 14.3 / 21.4      | 28      |

- First frame: 0.8 to 1.6 s after navigation (local server). It is shortest at `at=3600`, where fewer props are in view.
- Worst case (20 cars, 1280x720@2, at=0), 4 runs: 31.1, 35.3, 43.7 and 42.9 fps; script p50 16.4 to 18.6 ms;
  p95 25 to 34 ms. The spread comes from the shared CPUs, so differences under about 25 % are noise.
- Game canvas size decides the raster cost: 1280x720 draws 1282x722 game pixels (0.93 Mpx) at DPR 1 and 2. 1920x1080 draws 962x542 (0.52 Mpx) and the phone draws 392x846 (0.33 Mpx). That is why the
  bigger screen runs faster here.
- GC: `(garbage collector)` is 0.6-0.9 % of the profile, and no long task comes from GC. The heap stays at 22-54 MB.

## Where the time goes (CPU profile, 20 cars, 1280x720@2, at=0)

Top 15 self time: `drawImage` 50 %, `(program)` 27 %, `fillRect` 6.7, `setTransform` 2, `(idle)` 1.3,
`getImageData` 0.9, GC 0.8, `vnoise` src/core/rng.ts:35 0.8, `build` src/render/GroundRenderer.ts:93 0.7, `d`
src/world/widthProfile.ts:40 0.7, `mod` src/core/math.ts:18 0.7, `surround` GroundRenderer.ts:116 0.4,
`rasterise` GroundRenderer.ts:150 0.4, GroundRenderer.ts:155 0.3, `control` src/ai/RaceDriver.ts:80 0.3.
Nearly all time is native canvas work.

Inclusive time (who issues the canvas calls), share of the whole run:

| what                                                                   | %         | where                                           |
| ---------------------------------------------------------------------- | --------- | ----------------------------------------------- |
| cars, LiveStack.draw (slices + outline)                                | 24.1      | src/render/LiveStack.ts:39                      |
| of which ghost copies of **every** car                                 | 10.6      | CarLayer.drawGhosts, src/render/CarLayer.ts:181 |
| of which outline mask (fillMask)                                       | 10.1      | src/render/LiveStack.ts:113                     |
| props, BakedSprite.blit                                                | 15.0      | src/render/BakedSprite.ts:93, PropLayer.ts:28   |
| buildings, Building.draw / PrismPainter.wall                           | 7.3 / 6.8 | src/render/buildings/                           |
| ground, GroundRenderer.draw (incl. tile build 4.5)                     | 5.1       | src/render/GroundRenderer.ts:39                 |
| simulation + AI, Game.advance                                          | 4.3       | src/game/Game.ts:222, RaceDriver.control 2.9    |
| Script p50 grows with car count: 4.0 ms (1 car), 15.1 (10), 18.6 (20). |

## Stalls

1. **One freeze of 1.0 to 1.5 s on every `at=3600` run.** It always happens about 17 s into the recording,
   whatever the car count or viewport. The profile of that stretch shows 91 % in `PropCatalog.get`
   (src/models/PropCatalog.ts:21), called lazily from `PropLayer.look` (src/render/PropLayer.ts:23) for the
   landmarks layer (src/game/Scenery.ts:72). The work is `BakedSprite.bakeBody` 45 %, `bakeShadow` 24 %,
   `buildMaidenTower` 11 %, `fromVox` 10 % and `shadeVox` 8 %. A landmark is built and baked for all its
   angles on the frame it first comes into view.
2. Smaller long tasks of 50 to 190 ms at about 0.5 s and 6 s into runs. They have the same cause for
   dressing props (Scenery.ts:71). Building textures also bake unbudgeted on first view
   (BuildingRenderer.ts:138), but in these runs that stayed under 50 ms per frame.

## Judder from the fixed step (independent of speed)

`Game.start` runs whole 120 Hz sim steps per frame and draws the newest state without interpolation.
From `node tools/perf/steps.mjs --hz=...` (display rates with 0.3 ms timestamp jitter):

| display | sim steps per drawn frame | frames that move a different amount from the last |
| ------- | ------------------------- | ------------------------------------------------- |
| 60 Hz   | 2 on 100 %                | 0 %                                               |
| 75 Hz   | 1 or 2                    | 80 %                                              |
| 120 Hz  | 0 (6 %), 1, 2 (6 %)       | 18 %                                              |
| 144 Hz  | 0 on 17 %, 1 on 83 %      | 33 % (every 6th frame repeats)                    |
| 165 Hz  | 0 on 27 %                 | 55 %                                              |

When the frame rate drops, the measured frames of the 10-car 1280x720@2 run alternate between 2 and 4 steps, and 58 % of the
frames move a different amount from the frame before. At 200 km/h one step is 0.46 m, about 7 game pixels. So a 60 Hz
display is smooth when the frame budget holds, and high-refresh monitors judder even on a fast machine.

## What the clips show

Clips (10 cars, 1280x720, outside the repo, made by `tools/perf/record.mjs`): drive at=0 14 s, castle at=2550 10 s.

- Motion is steady at the frame level. 331 of 349 recorded frames (25 fps) are unique, so there are no long
  freezes in these two stretches. Recording adds CPU load, so the clip is a little worse than the table.
- Car rotation does not step: cars are stacked live at the exact angle.
- Baked scenery does step. In 6 consecutive 1/60 s frames at the castle (deterministic `?t=` shots), a
  sign board jumps to a different baked angle as the camera turns. Its text reads "100", then a sheared
  version. Other baked props use the same angle steps (not checked frame by frame).
- No ground pop-in and no building pop-in were seen in the sampled frames (one per second of each clip).

## Proposed fixes, ranked by gain

1. **Remove the landmark/prop bake freeze** (1 s stall). Pre-bake all landmark and prop sprites during
   loading behind the first frame. Or bake ahead of the camera along the lap and slice the work over
   several frames, with a budget in ms per frame. Evidence: Stalls 1 and 2.
2. **Render interpolation for cars and camera** (judder on any non-60 Hz display and under load). Keep the
   previous state of each car and draw `lerp(prev, cur, pending / step)`. This lives outside `src/sim`, so
   determinism is untouched. `FixedLoop` needs to expose the leftover fraction. Evidence: steps table.
3. **Cull car ghosts** (10.6 % of the frame at 20 cars). `drawGhosts` draws every car on the track every
   frame, including cars far off screen. Use the same screen bounds as `collect`, and ideally draw a ghost
   only when a building covers the car.
4. **Cheaper car stacks** (24 %). The outline is a full-size mask fill plus 4 blits per car (10 %). Bake cars
   at 64 to 128 angles with the outline included, and use LiveStack only while rolling or pitching.
5. **Fewer game pixels at 1280x720** (owner decision, changes the look). At 1280x720 the game draws
   1.8 times the pixels it draws at 1920x1080 (k=1 vs k=2 in `GameView.resize`). A lower `MAX_PIXELS`
   or a different rounding would make 1280x720 behave like 1080p. Evidence: 42.7 vs 53.1 fps, 10 cars.
6. More baked angles for signs (visible snap). Not needed now: GC (<1 %), sim + AI (4 %), ground (4.5 %).

## How to rerun

```
node tools/perf/perf.mjs --out=/tmp/perf/matrix.json              # full matrix, build + preview on port 4183
node tools/perf/perf.mjs --only=c20-1280x720@2-at0 --repeat=2     # one case, twice
node tools/perf/perf.mjs --profile=c10-1280x720@2-at3600          # CPU profile + worst stall
node tools/perf/steps.mjs --hz=60,120,144 /tmp/perf/matrix.<case>.0.frames.json
node tools/perf/record.mjs --out=/tmp/perf/drive --url='?demo=1&cars=10&at=0' --seconds=14
```

Options: `--dev`, `--port=`, `--seconds=`, `--warmup=`. Builds to `node_modules/.perf-dist` (not `dist/`). Matrix: ~8 min.
