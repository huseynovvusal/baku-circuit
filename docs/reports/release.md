# Pixel Grand Prix: release summary

Date: 2026-12-14. Build: Vite + TypeScript, Canvas 2D, runs in a desktop browser. Personal project, not for app
stores.

## What it is

A pixel-art formula racing game on the Baku City Circuit. Everything on screen is built in code from voxel models
(sprite stacks, oblique 0.72 projection); the city comes from OpenStreetMap and the height from NASA SRTM. Real
sizes: 16 game pixels per metre, a 5.6 x 2.0 m car, track width from data. The simulation is deterministic at
120 Hz and takes only inputs, so races replay bit for bit and multiplayer can be added later. Teams, drivers and
sponsors are invented (Azerbaijani-style); no real F1 names or liveries. All text in the game is Azerbaijani.

## What is in it

| Area         | Content                                                                                                                                                                                                                                                                        |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Track        | Baku City Circuit, 5962 m, 20 corners, anticlockwise, from OSM street centre lines; elevation -24 m to +2.8 m; drivable pit lane (727 m, 80 km/h limit, 10 team garages)                                                                                                       |
| City         | about 1400 OSM buildings as voxel prisms, Old City walls and Double Gates, Maiden Tower, Government House, Flame Towers backdrop, trees, parks, sea, grandstands, marshal posts, invented sponsor boards                                                                       |
| Cars         | 20 voxel formula cars, 10 invented teams x 2 liveries, 20 invented drivers with three-letter codes; animated steering, brakes, wing flaps, tyre bands by compound                                                                                                              |
| Physics      | fixed 120 Hz, walls and car contacts, slipstream; tyres (soft, medium, hard: wear, temperature, grip per corner); 2026 aids: Straight Mode zones, 4 MJ battery, Overtake Mode                                                                                                  |
| AI           | racing line, passing, traffic, one-stop strategy from tyre wear, formation lap, pit lane, flag rules, restart grid                                                                                                                                                             |
| Weekend      | practice (15 min), qualifying short (10 min) or Q1/Q2/Q3 knockout, sprint weekend (SQ1-SQ3, 17-lap sprint, 8-1 points), Grand Prix at 10/25/50/100 % distance (6/13/26/51 laps), time skip in sessions                                                                         |
| Race flow    | grid, seeded start lights, jump starts (+5 s), optional formation lap (F skips it), chequered flag, 90 % classification, 25-18-15-12-10-8-6-4-2-1 points                                                                                                                       |
| Pit stops    | box call (P), limiter (L), 2.4 s stops, double stacking, speeding and exit-line penalties served in the pits, drive-through and stop-go, two-compound rule (+30 s)                                                                                                             |
| Flags        | yellow and double yellow per marshal sector, track limits (3 warnings, then 5 s), VSC, safety car (invented "Qaya" car), red flag with free tyre change and a standing restart in race order; laps under VSC, SC or red never count as fastest lap or best                     |
| Broadcast    | timing tower (interval or gap, tyre, PİT), sector colours, session box with flag state and delta, minimap, telemetry with tyres and battery, radio and race-control lines, cards: start grid, driver, laps to go, restart (YENİDƏN START), podium, full results with penalties |
| Championship | 6 rounds at Baku (sprints at rounds 2 and 5), drivers' and teams' tables with countback, kept in localStorage                                                                                                                                                                  |
| Replays      | input log of the race (about 1.5 KB/s gzipped for 10 cars), bit-exact playback with hash check, 0.5x to 4x, lap jumps, followed car, free camera, export and import                                                                                                            |
| Sound        | synthesized engines, gearbox, tyres, impacts, crowd, start sounds, announcer murmur; mixer with three volumes                                                                                                                                                                  |
| Shell        | title, main menu, session select, pause, settings (volumes, camera, HUD), controls help, gamepad (standard mapping)                                                                                                                                                            |

## How to play

Open the page, press any key on the title, then pick from the main menu: HƏFTƏSONU (practice, qualifying, race),
TEZ YARIŞ (quick race), ÇEMPİONAT, SESSİYA SEÇ (any session, sprint too).

| Action                            | Keyboard             | Gamepad             |
| --------------------------------- | -------------------- | ------------------- |
| Throttle                          | ↑ or W               | RT or A             |
| Brake                             | ↓, S or Space        | LT or X             |
| Steer                             | ← → or A D           | left stick or d-pad |
| Overtake Mode (hold, when earned) | O                    | B                   |
| Box this lap / cancel             | P                    |                     |
| Pit limiter                       | L                    |                     |
| Skip the formation lap            | F                    |                     |
| Pause                             | Esc                  | Start               |
| Sound on/off                      | M                    |                     |
| Tower: interval or gap to leader  | G                    |                     |
| Menus                             | arrows or W/S, Enter | d-pad, A, B back    |

Replay viewer: Space play/pause, 1-4 speed, ← → lap back/forward, ↑ ↓ car, C free camera (W A S D, Q E).

Run it: `npm install`, `npm run dev`, open the printed URL. Debug and screenshot URLs are listed in `CLAUDE.md`.

## Checks and numbers

| Check                                                                                                         | Result                                                                                                                                   |
| ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run typecheck`, `npm run lint`, `npm run build`                                                          | green                                                                                                                                    |
| `npm test` (Vitest, 43 files)                                                                                 | 495 tests pass                                                                                                                           |
| Replay determinism (`tests/replay.test.ts`)                                                                   | same end-state hash on playback; a tampered input changes it                                                                             |
| Session batching (`tests/sessionSim.test.ts`)                                                                 | same qualifying stepped 1 or 997 ticks per frame                                                                                         |
| Full race probe (`tools/ai/fullRace.test.ts`, 10 cars, 5 laps, formation lap, SC at 200 s, red flag at 420 s) | classified at 1046 s; grid ready at 150 s, 8 stops, standing-restart grid boxes within 0.7 m, 0 penalties, order kept; 1 contact (below) |
| VSC / SC / red probe (`tools/ai/neutral.test.ts`, 10 cars, 5 laps, incident at 150 s)                         | VSC 157 to 187 s, SC 157 to 494 s, red 157 to 579 s (standing restart); 0 hits over 2 m/s, order kept, 0 penalties                       |
| Red flag with a lapped car in the queue (same probe, `SLOW=9:0.6`, red at 540 s)                              | the car two laps down makes way, the restart grid is the race order, 0 penalties                                                         |
| Pit stop loss (`tools/ai/racePits.test.ts`)                                                                   | 19.4 s mean (18.4 to 20.6), real Baku 19.3 s                                                                                             |
| Lone flying lap, aids on (`tools/ai/aids.test.ts`)                                                            | 122.65 s, seafront top speed 330.6 km/h                                                                                                  |
| Frame rate (`docs/reports/perf-1.md`, headless, no GPU)                                                       | 31 to 44 fps worst case (20 cars, 1280x720 at 2x); desktop GPUs do better                                                                |

## Known gaps

- Lap 5962 m against the official 6003 m (-0.68 %): OSM centre lines, not the surveyed racing line.
- Start line, sector lines, track width outside the castle section and the pit lane width are estimates.
- Elevation is SRTM calibrated to two official numbers; absolute error about 2 to 3 m.
- The FIA 2026 sporting regulations could not be opened; several rules rest on secondary sources (marked
  `[verify]` in `docs/reports/race-format.md`). Straight Mode drag, tyre and energy numbers are tuned.
- No weather, no damage (a car retires only by the black flag), no tyre allocation or parc fermé.
- Under the red flag of the full race probe, the last car touches the safety car at 15.7 m/s (653 s) and then a
  wall (6.3 m/s). The same happens on the code before this release.
- In a 20-car race, a safety car called on lap 1 (`incident=2600@30&type=sc`) turns into a red flag about
  20 s later while the field is still bunched. Same before this release; not investigated.
- The formation lap takes about 3 minutes (F skips it); after a red flag the field needs about 3 minutes to reach
  the pit lane.
- One track only. No multiplayer yet (the simulation is ready for it).
- Determinism is checked on one engine build; replays across browsers are not guaranteed to match.
- Performance on a machine without a GPU-accelerated canvas is about 30 to 45 fps with 20 cars.

## Credits

- Map data © OpenStreetMap contributors, ODbL (shown on the title and the main menu).
- Elevation: NASA SRTM, public domain.
- Typeface: Saira, SIL Open Font License 1.1 (`assets/fonts/saira/OFL.txt`).
- Racing-line cross-check: bacinger/f1-circuits, MIT.
- Everything else (models, liveries, sponsors, sounds, code) is made for the game.
