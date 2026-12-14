# Feel analysis: why the reference turns and scrolls smoother

Date 2026-12-14. Reference: the Dustline Rally single-file engine (kept outside the repo). Ours: `src/render`,
`src/core/FixedLoop.ts`, `src/game/Game.ts`, `src/fx`. Evidence pictures are outside the repo (paths at the end).

## 1. Reference engine, in short

**Car drawing.** A live sprite stack every frame (no baked angles for cars). Every slice gets the same
rotation and the 0.72 squash, and each level is lifted one pixel. It renders into a 96x96 scratch canvas, then
pastes at a whole pixel. Outline: the stack becomes a dark silhouette, and four copies go at +-1 px. Image
smoothing is off everywhere. Shadow: every second slice in black, shifted 0.55/0.3 px per level, drawn on a
shadow layer that is blended at 30 %. Roll and pitch shift the upper slices (pixels per level). A landing
squash shrinks the slice spacing. On rough ground the car jumps 1 px every other frame, and bumps also shake
the camera. No wheel steering is drawn. Cars are 26 to 30 voxels long, so a turn moves the rim only a few
pixels.

**Scenery.** Baked atlases per model with a fixed angle count N: 1 for round things, 12 to 24 for trees, 32
to 48 for walls and fences, 96 for buildings. Props are 10 to 30 px across, so one angle step moves the rim
about 2 to 4 px. Alpha is hardened, and the outline is drawn once into the atlas.

**Camera.** It turns toward the mean heading of the road over the next 62 samples and ignores errors under
0.24 rad. The rate is 1.15 to 1.75 per second, turning is capped at 1.25 rad/s, and it never looks more than
1.4 rad away from the travel direction. Look-ahead is velocity x 0.24 s, smoothed at 2.2/s. Shake is
`shake^2 * 7 + bump`, a new random offset every frame. Sub-pixel: the world is drawn on whole pixels and the
canvas slides by the leftover fraction with a CSS translate. No zoom: game pixels are always an integer
number of screen pixels.

**Loop.** The physics runs at a fixed 120 Hz with an accumulator. **The player car is drawn blended between
its last two physics steps** (position and angle, factor = leftover / step). Camera, effects and drawing all
read the blended pose. The true state is put back before the next step.

**Effects.** One particle pool (420): soft puffs that grow and fade, with alpha in five steps, and solid
chips that fall and bounce. Dust and smoke depend on the surface, slide and wheelspin. Marks are painted into
the ground chunks. Knocked props fly off as debris and bounce. Weather, night light and tail-light glow are
on a light layer.

## 2. Ours before this phase

| part | what it did |
| --- | --- |
| LiveStack | same method as the reference; the scratch square is 108x132 px for a 90 px car and every pixel was copied 6 times per car per frame (clear, mask copy, fill, 4 outlines, body). Exact angle, whole-pixel paste. |
| CarLayer | drew the newest sim state; a see-through ghost of **every** car every frame, also off screen |
| BakedSprite / PropLayer | the spec angle count (8 to 64); a whole cell drawn even when most of it is empty |
| FollowCamera | the reference constants, in metres; follows the raw sim state |
| GameView | integer k, CSS slide by a fraction of a *device* pixel; a **continuous speed zoom** from 1.0 to 1.5 via CSS `scale` on a pixelated canvas |
| FixedLoop / Game | 120 Hz accumulator, **no blending**: each frame shows the newest step |
| fx | rich already: tyre smoke, skid marks, floor sparks, wall sparks and debris, impact shake |

## 3. Suspects, checked

| suspect | evidence | verdict |
| --- | --- | --- |
| angle quantisation in LiveStack | the stack is built at the exact float angle; the probe shows the car's screen angle moving 0.6 to 0.8 deg per frame with no steps | not a cause |
| no interpolation between 120 Hz steps and frames | Game drew the newest step. perf-1 `steps.mjs`: at 75/120/144/165 Hz, 18 to 80 % of frames move a different distance from the previous one; at low fps frames alternate 2 and 4 steps (one step at 200 km/h is 7 px). The camera follows the same raw state, so the **whole world** jerks with it. | **main cause** of "less smooth" |
| camera snapping to whole pixels | e/f are rounded, the canvas slides by the fraction. Same as the reference. But the slide was not rounded to device pixels, so the browser resampled the pixelated canvas at sub-pixel offsets and some game pixels came out a screen pixel wider. | minor cause |
| CSS zoom on a low-resolution canvas | zoom ran smoothly from 1.0 to 1.5 with speed (28 to 70 m/s), which is most of the lap. At zoom 1.25 and k=2 a game pixel is 2.5 screen pixels: columns alternate between 2 and 3 px and **shimmer** as the picture moves. With DPR 1, k=1 and zoom 1.5, the pixels were uneven all the time. The reference never zooms. | **cause** of the blur and crawl |
| props baked at too few angles | measured per prop (R = sprite radius in game px). Jump per angle step: plane tree 16 angles = 46 px, palm 35 px, lamp 32 angles = 8 px, grandstand 32 angles = 36 px, gantry 64 angles = 16 px, maiden tower 16 angles = 103 px. Reference: 2 to 4 px. In the 34.85 s strip the lamp arm holds still for 6 frames, then jumps. | **cause**: scenery jumps while the camera turns, and this reads as "turning in fixed degrees" |
| 16 vox/m car drawn with too few slices | one slice per voxel level, 1 px apart, the same as the reference | not a cause |

## 4. Gap table

| aspect | reference | ours (before) | visible effect | fix (done) |
| --- | --- | --- | --- | --- |
| render interpolation | player blended between the last 2 steps | newest step | car and world move in uneven jumps, worst at 75 to 165 Hz and at low fps | `FixedLoop.alpha`; `CarLayer.capture()` before each step and `blend(alpha)` per frame for **every** car; the camera follows the blended player (`CameraSubject`) |
| zoom | none, always integer | continuous CSS scale 1 to 1.5 | uneven pixels shimmer at most speeds | zoom rests only at 1 or (k+1)/k, picked by speed with hysteresis (near below 30 m/s, wide above 46), eased over 0.7 s; with k=1 there is no zoom |
| sub-pixel slide | CSS translate by the fraction | same, not on device pixels | uneven pixel widths while scrolling | translate rounded to whole device pixels |
| prop angle steps | 2 to 4 px per step | 8 to 103 px | lamps, signs, stands and walls jump while the camera turns | props asking for 32+ angles get at least 64, more while the rim step is over 4 px, up to 128 and a 1.2 Mpx atlas (wall 117, lamp 66, sign boards 64) |
| round props | fixed N, small, so it hardly shows | trees 16 angles, 35 to 46 px jumps | trees "spin" in jumps | `BakeOptions.followsView: false` makes a sprite keep its side whatever the camera does; **needs a one-line change in PropCatalog** (not my file) |
| ghost copies | player only | every car, even off screen | 10.6 % of frame time | only on-screen cars that a later scene item may cover (`Scene.markCovered`, item `box`) |
| car stack cost | 96x96 scratch | 108x132 square, 6 copies | 24 % of frame time | work only inside the turned car's box; each car keeps its framed stack and shadow and reuses them while the angle changes by less than 0.004 rad (a fifth of a pixel at the rim) |
| prop blit | whole cell | whole cell | raster cost | per-angle trim box of the drawn pixels |
| hit feel | 1 px jig on rough ground, bump shake, landing squash | impact shake only | the car feels lighter | not done: needs kerb/bump data (GroundPlan, sim), see open points |

## 5. Results

Frame-time measurement with `tools/perf/perf.mjs`, 15 s, production build on a frozen copy of the tree. The
only difference between the two copies is these files. This is headless software canvas on a shared 4-CPU
machine.

| case | script p50 / p95 before | after | fps before / after |
| --- | --- | --- | --- |
| 20 cars, 1280x720@2, at=0 | 19.8 / 30.1 ms | 7.1 to 7.6 / 19 ms | 32 / 54 |
| 10 cars, 1280x720@2, at=2600 | 14.9 / 23.7 ms | 9.3 / 15.6 ms | 35 / 45 |

`?t=` frames stay deterministic. A frozen frame shows the newest step (alpha 1), and the zoom eases by
simulated time.

## 6. Open points

- **PropCatalog.get** (props owner): pass `{ followsView: spec.aligned }` as the fourth argument of
  `new BakedSprite(...)`, so that trees, bushes and parasols stop jumping. The maiden tower (16 angles,
  aligned) keeps a 103 px step: it needs more angles (a big atlas, about 450 KB per angle) or a live stack.
- **Buildings** (buildings owner): give `CellItem`/`CrownItem` a screen `box`. Without one, a building drawn
  after a car always counts as cover, so the car gets its ghost.
- Big gantries (64 angles, 16 px) and grandstands are limited by the atlas memory budget.
- Weight cues not yet copied: a 1 px kerb jig, kerb shake on the camera, brake dive as a bigger pitch. These
  need kerb contact data.
