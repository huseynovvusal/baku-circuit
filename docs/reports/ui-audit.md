# UI and graphics audit (2026-12-15)

Goal: find what keeps the HUD, menus, icons and voxel art from looking like a real F1 TV broadcast, and map
each problem to code. Read-only pass, no source changes. Screens taken at 1280x720 @2x on the dev server
(working tree with the uncommitted perf changes). The 10 most telling shots are in `docs/screenshots/audit/`.

Verdict: the menus and the timing graphics already follow the world-feed look (black glass, Saira, team stripe,
purple/green/yellow). What breaks the "pro" feel is (1) cars whose sponsor decals turn into pixel noise,
(2) race-control states with no broadcast graphic, (3) a crowded, slightly misaligned bottom-right cluster
and tower, (4) dev text and unicode glyphs where icons belong, (5) prop fading that looks like a glitch,
(6) a paddock that reads as white boxes from the race camera.

## How the HUD is built

| Topic         | Today                                                                                                                                                                                                                                     |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tech          | Plain DOM + CSS overlay (`#race-hud`, `.pg-*` shell) above one `canvas#game`. Canvas only for the minimap (`Minimap.ts`). SVG for the telemetry dial (`Telemetry.ts:182`) and the title map (`TitleScreen.ts:114`). No framework.         |
| Fonts         | Saira variable 100-900, self-hosted woff2, latin + latin-ext (`style.css:3-19`, OFL), `font-display: block`. Fallback Arial Narrow. `body` is still `14px system-ui`, so `#credit` and anything outside `#race-hud`/`.pg-*` uses it.      |
| Tokens        | CSS variables only in 3 of 11 CSS files: `#race-hud` 16 vars (`style.css:66-81`), `shell.css` 6, `session.css` 5. 54 distinct hex colours across `src/ui/*.css`, panel rgba values repeated by hand. No shared radius/spacing/type scale. |
| Scale         | Everything in em of one root: `#race-hud` `font-size: clamp(11px, 1.6vh, 18px)` (`style.css:84`), shell `clamp(12px, 1.8vh, 20px)` (`shell.css:17`). Caps at 18px, so on 1440p+ the HUD stops growing (at 2160p it is 0.83vh).            |
| Breakpoints   | `@media (max-width: 700px), (max-height: 500px)` and `(max-width: 420px)` hide columns (`style.css:890-965`, `raceRules.css:162`).                                                                                                        |
| Icons         | No icon set. CSS-drawn shapes (tyre letter rings `style.css:244`, fastest-lap watch and chequer as gradients `style.css:235-242`, arrows as borders). Unicode for controls: ▸ ◀ ▶ ▲ ▼ ❚❚ ⇩ ⇧ ✓ ✗ ↑↓←→. Gamepad buttons as text keycaps.   |
| Inline styles | Layout partly in TS: `Telemetry.ts` (GMeter, 10 style writes), `TimingTower.ts` (11), `SessionTower.ts` (6), `BroadcastCards.ts` (5).                                                                                                     |
| Minimap       | Canvas buffer fixed at 168 CSS px x dpr (`Minimap.ts:3`), shown at `width: 100%` of a 13.4em column (about 240px at 1440p), so it is upscaled and soft. White line, no sector colours, tiny S/F tick.                                     |

## Screen ratings (1 to 5)

R = readability, C = visual consistency, B = broadcast feel.

| Screen                   | R   | C   | B   | Main defects                                                                                                                            |
| ------------------------ | --- | --- | --- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Title                    | 4   | 4   | 3   | Strong type. Dim overlay covers only the left, bright saturated park on the right fights the logo.                                      |
| Main menu                | 4   | 4   | 3   | Clean list. Panel floats left with a large empty right side, no key art. Hint text tiny and wide-tracked.                               |
| Settings                 | 4   | 4   | 3   | Footer GERİ button (black) differs from the segmented buttons. Only the focused row label is white, others dim grey.                    |
| Controls help            | 3   | 3   | 2   | Gamepad as text keycaps (RT, LT, A, START). Tiny unicode arrows in keycaps. TƏKRARDA block split over two columns, one unheaded.        |
| Weekend / session menu   | 4   | 4   | 3   | Disabled options very low contrast. Selected-but-disabled (Q1·Q2·Q3) is grey and reads as disabled.                                     |
| Championship standings   | 4   | 4   | 3   | 20 white points boxes make a heavy column. All rounds labelled BAKI.                                                                    |
| Race HUD mid-race        | 3   | 3   | 3   | See tower and bottom-right notes below. Dev hint line at the bottom left. Lap count shown twice (tower and session box).                |
| Start lights + grid card | 4   | 4   | 4   | Good. Grid card covers the grandstand; pit roofs behind are flat white slabs.                                                           |
| Qualifying HUD           | 4   | 4   | 3   | Tower status words (GİR) dim and tiny. "SONA ÇƏK ▸▸" button uses unicode arrows.                                                        |
| Pit stop                 | 3   | 2   | 3   | PİT-STOP box (15em) and PİT LİMİTERİ box (min 15em, grows) have different widths. Fastest-lap card truncates the name.                  |
| Safety car               | 3   | 3   | 2   | Only a yellow strip "SC TREKDƏ +0.3" in the session box; unexplained delta. No SC on screen, no banner.                                 |
| Red flag                 | 3   | 3   | 1   | Only a red strip in the session box. No full-width red banner, no "race suspended" card. Easy to miss.                                  |
| Results / podium         | 4   | 4   | 3   | Text only: no car or helmet art, no team colour fields. Winner card mostly empty white.                                                 |
| Replay viewer            | 3   | 3   | 2   | Unicode transport icons, "FAYL ⇩/⇧", a lone "25.3" with no label, thin scrub line with no lap marks. Race dev hint still shown.         |
| Pause                    | 4   | 4   | 3   | Fine. Duplicate "DAVAM ET" (first row and red button).                                                                                  |
| Minimap                  | 3   | 3   | 2   | Upscaled canvas, plain white outline, dots overlap, no sector colouring or corner numbers.                                              |
| Tyre panel               | 2   | 3   | 3   | 8 numbers in 0.6em text (wear % and temp) for four corners; temp colour (blue/green) hard to read.                                      |
| Energy / telemetry       | 3   | 3   | 3   | G-meter is a detached box left of the panel, different height. Empty white position box when no race order (`cars=1`).                  |
| Player car close-up      | 2   | 3   | 2   | Sponsor decals render as black/white glyph noise over the livery. Wheels are dark blocks, halo not readable.                            |
| Opponent cars            | 3   | 3   | 2   | Team colours readable from the side; from above (race view) the same decal noise. Cars hard to tell apart at race zoom.                 |
| Grandstands              | 3   | 3   | 3   | Crowd reads as confetti noise. Stands fade per piece, so a stand is cut diagonally into solid and faded halves (T15).                   |
| Barriers / fences        | 4   | 4   | 4   | Good: TecPro blocks, debris fence, invented sponsor boards (VAXTEX, İZLİ). Board text is large blocky pixels at close zoom.             |
| Kerbs / run-off          | 4   | 4   | 4   | Good red/white kerbs and blue run-off. Missing: brake marker boards in corners other than 100/50, painted run-off logos.                |
| Castle section           | 4   | 3   | 3   | Faded building over the track is large and muddy. Walls and kerbs good.                                                                 |
| Seafront                 | 4   | 4   | 3   | Reads as a park boulevard; the sea is not visible from the race camera at at=4900.                                                      |
| Flame Towers             | 3   | 3   | 2   | Not visible from any race camera (585 m from the closest lap point). In the city view they are stacked blue glass tiers, no flame curl. |

## Defects mapped to code

### HUD (src/ui)

| Defect                                                                   | File / function                                                                               |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| Unlabelled last tower column (tyre age in laps, shows 0/1/2)             | `TimingTower.ts:130` (`age` cell), `style.css:163` grid                                       |
| Wide intervals (`+18.244`) push the tyre ring right, rows lose alignment | `style.css:163` (`grid-template-columns: ... 1fr auto 0.9em 1.3em`, gap is `auto`)            |
| Per-row sector underlines add noise under every row                      | `TimingTower.ts:132` (`secs`), CSS in `style.css`                                             |
| Tower 20 rows = 73% of the 720p height, no compact mode                  | `style.css:96` (`.tower`), `--row`                                                            |
| Dev hint on every race frame "demo · G: interval / liderə · Esc: fasilə" | `Hud.ts:155-158` (`.note`), `style.css:698`                                                   |
| OSM credit in system-ui, larger and styled differently in race vs menus  | `style.css:48` (`#credit`), `shell.css:51`, `replay.css:110`                                  |
| Race-control states only as a strip in the session box (no banner/card)  | `SessionInfo.ts:29`, `flags.css`, `BroadcastCards.ts` (has restart card only)                 |
| Unlabelled delta after SC/VSC flag ("+0.3")                              | `SessionInfo.ts:46,80`                                                                        |
| G-meter detached and positioned with inline styles                       | `Telemetry.ts:25-40` (`GMeter`, `right: calc(100% + 0.3em)`)                                  |
| Empty white position box on the telemetry plate when there is no order   | `Telemetry.ts:165` (`place`)                                                                  |
| Tyre panel text too small to read at 720p                                | `TyrePanel.ts:53-60`, `tyres.css`                                                             |
| Pit-stop and limiter boxes different widths and offsets                  | `pit.css:59` (`width: 15em`) vs `pit.css:114-118` (`left: ... + 16em; min-width`)             |
| Fastest-lap card truncates the name with an ellipsis                     | `Popups.ts:86`, `style.css:690`                                                               |
| Minimap soft and plain                                                   | `Minimap.ts:3` (`SIZE = 168`), `style.css:343`                                                |
| Unicode transport/file icons and unlabelled time in the replay bar       | `ReplayViewer.ts:71-124,181-197`, `replay.css`                                                |
| Gamepad shown as text, unicode arrows in keycaps                         | `ControlsHelp.ts:10-39`                                                                       |
| "▸" / "▸▸" glued to button labels everywhere                             | `TitleScreen.ts:55`, `SessionMenu.ts:134`, `SessionHud.ts:176-274`, `ChampionshipPanel.ts:68` |
| Podium card is text only                                                 | `BroadcastCards.ts` (podium), `broadcast.css`                                                 |
| Disabled segmented options nearly invisible                              | `session.css` (segmented buttons)                                                             |
| Colour/token sprawl (54 hex values, vars in 3 files)                     | all `src/ui/*.css`; root tokens only in `style.css:66-81`                                     |
| HUD stops scaling at 18px root                                           | `style.css:84`, `shell.css:17`                                                                |

### Models and world

| Defect                                                                                     | File / function                                                                                        |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| Sponsor decals on body, sidepods and engine cover read as noise; livery colour blocks lost | `models/car/decals.ts` (`paintSponsors`, `onTopAlong`, `onPlate`), `models/car/liveries.ts` (`livery`) |
| Wheels: dark blocks, compound stripe only visible from the side                            | `models/car/running.ts`                                                                                |
| Halo one carbon hoop, lost against the dark headrest                                       | `models/car/body.ts:83-105`                                                                            |
| Grandstand pieces fade one by one, a stand gets a diagonal faded half                      | `render/PropLayer.ts:12-62` (per-prop `fade`, `FADED_ALPHA`)                                           |
| Large faded building over the track at the castle                                          | `render/buildings/BuildingRenderer.ts` (`setReveal`), `Building.ts`                                    |
| Pit garages show only white/red roof slabs from the race camera; team sign on the far face | `models/paddock.ts:103-190` (`buildPitBuilding`, garage roof colour), `world/dressing/pit.ts`          |
| Hospitality tents and parasols plain white                                                 | `models/paddock.ts:195-230` (`buildTent`, `buildParasol`)                                              |
| Big screen shows random pixels, no picture                                                 | `models/paddock.ts:53` (`buildBigScreen`)                                                              |
| Pit crew: a few orange figures, no jacks or wheel guns                                     | `models/people.ts`, `render/PitCrewLayer.ts`                                                           |
| Crowd reads as confetti                                                                    | `models/grandstand.ts`, `models/people.ts` (`buildSpectators`)                                         |
| Flame Towers: stacked tiers, no flame silhouette or LED facade, off-camera                 | `render/buildings/massing.ts:147-190` (`flame`), `skins.ts:396`                                        |
| Run-off has paint but no logos; few brake boards                                           | `world/ground/trackPaint.ts:156` (`addRunoff`), `world/dressing/officials.ts`                          |

## Top 8 by impact

1. **Car liveries become noise** at race zoom (`decals.ts`, `liveries.ts`). Cars are the focus of every frame.
   Fewer, larger sponsor marks and big colour fields would do more than any HUD change.
2. **No broadcast graphic for SC, VSC, red flag** (`SessionInfo.ts`, `flags.css`, `BroadcastCards.ts`).
   A red flag is a 1-line strip in the corner.
3. **Timing tower**: unlabelled tyre-age column, `auto` gap column that shifts the tyre ring, sector underlines
   on every row, no compact mode (`TimingTower.ts`, `style.css:96-260`).
4. **Bottom-right cluster**: detached G-meter (inline styles), unreadable tyre panel, three stacked panels of
   different widths, plus pit boxes of unequal width (`Telemetry.ts`, `TyrePanel.ts`, `tyres.css`, `pit.css`).
5. **Dev text on the broadcast**: key-hint line and a system-ui credit on every race frame (`Hud.ts:157`,
   `style.css:48,698`).
6. **Unicode and text instead of icons**: transport, file, arrows, gamepad buttons (`ReplayViewer.ts`,
   `ControlsHelp.ts`, `SessionHud.ts`). No SVG icon set exists.
7. **Prop and building fading looks like a glitch** (`PropLayer.ts`, `BuildingRenderer.ts`): half-faded stands,
   large ghosted buildings over the track.
8. **Paddock reads as placeholder** from the race camera: white roof slabs, plain tents, empty big screens
   (`paddock.ts`, `dressing/pit.ts`).

Also worth doing, lower impact: design tokens in one file, root size cap raised or tied to vmin, sharper and
richer minimap, podium card with car art, fix disabled-state contrast.

## Not a defect (checked)

- Capital Ə looks like a large ə in Saira. Measured: same cap height as E (28 px at 40 px). That is the normal
  Azerbaijani form, not a fallback glyph.
- Minimap dots "missing" in race shots: the cars are bunched on lap 1 and overlap the player marker.

## Screenshots (docs/screenshots/audit)

| File                            | Shows                                                   |
| ------------------------------- | ------------------------------------------------------- |
| `race-hud-mid-race.png`         | full race HUD, dev hint, duplicate lap count            |
| `tower-gap-overflow.png`        | `+18.244` pushes the tyre ring, sector underline noise  |
| `red-flag-only-small-strip.png` | red flag shown only in the session box                  |
| `pit-stop-hud-and-garages.png`  | unequal pit boxes, roof-slab garages, white tents       |
| `podium-card.png`               | text-only podium                                        |
| `replay-bar-unicode-icons.png`  | replay bar icons and unlabelled time                    |
| `controls-text-keycaps.png`     | gamepad as text, split replay section                   |
| `car-closeup-livery-noise.png`  | decal noise on cars, close zoom                         |
| `car-model-turnaround.png`      | player car from 8 angles (gallery)                      |
| `t15-grandstand-half-faded.png` | stand cut into solid and faded halves, ghosted building |
