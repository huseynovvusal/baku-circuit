# Race format: a real Grand Prix weekend, mapped into the game

Analysis only, no code changed. Date: 2026-12-14. Rule set: FIA 2026 Formula 1 Sporting Regulations
(Section B, Issue 07 of 2026-06-25 is the latest found) plus the Baku event facts already in
`docs/research/baku-city-circuit.md`.

**Source caveat.** The session network blocks `fia.com` and `formula1.com`, so the regulation PDFs could not be
read directly. Facts below come from web search summaries of those pages and of team and press explainers. Items
marked **[verify]** were not confirmed against the regulation text; check them in the PDF before relying on
them. Sources are listed at the end with numbers [n].

## 0. What the game has today (code read on 2026-12-14)

| Area | File | State |
|---|---|---|
| Simulation | `src/sim/Simulation.ts` | Fixed 120 Hz, `step(inputs) -> SimEvent[]`. Events: `wallHit`, `carHit`. No race rules inside. |
| Car state | `src/sim/Car.ts`, `CarSpec.ts` | Plain numbers. One spec (`FORMULA_SPEC`, ~340 km/h). No tyres, fuel, energy or damage. |
| Grip hook | `src/sim/CarPhysics.ts` | `step(car, input, surfaceGrip, dt)`; `Simulation` always passes `surfaceGrip = 1`. Ready-made hook for tyre grip. |
| Input | `src/sim/types.ts` | `CarInput { steer, throttle, brake }`. Nothing for limiter, overtake or pit request. |
| Lap timing | `src/race/LapTimer.ts` | Player only, three equal sectors, interpolated crossings, deterministic. Updated from `Game`, not from the sim. |
| Order | `src/race/RaceOrder.ts` | Position by cumulative distance; no gaps, no laps-down, no finish. |
| Grid | `src/race/StartGrid.ts` | Staggered 8 m boxes, pole left, front line at lap metre -6. Player fixed at place 5 (`PLAYER_GRID_PLACE = 4`). |
| Start lights | `src/race/StartLights.ts` | Being built by another agent now; not in the tree yet. Gantry prop exists (`dressing/pit.ts`, `startGantry0`). |
| AI | `src/ai/RaceDriver.ts` | Speed plan, passing on wide straights, keeps grid column 700 m. Fixed `DriverStyle` per car, no strategy. |
| Field | `scenes/gameScene.ts`, `models/car/liveries.ts` | `?cars=` up to 20 (default 10). 10 invented teams x 2 liveries (Alov, Qobustan, Naftalan, Şirvan, Xəzər, Abşeron, Qəbələ, Lənkəran, Gəncə, Şuşa). |
| Pit lane | `assets/tracks/baku/track.json` `pitLane`, `pit` | Centre line only: entry 5553.3 m, exit 341.7 m, length 727 m, 13 m left of the track. Pit wall and gantry dressed. **Not drivable**: `TrackWalls` and `Track.locate` know only the lap. |
| Marshals | `src/world/dressing/officials.ts` | Marshal posts every <= 230 m with marshals (props only). Natural flag points. |
| HUD | `src/ui/Hud.ts`, `Minimap.ts` | Speed, gear, lap number, current/last/best, position `n/field`. Azerbaijani text. No tower, no flags. |
| Audio | `src/audio/*` | Engines, tyres, impacts, crowd and a synthesized circuit announcer. No radio. |
| Session flow | `src/game/Game.ts` | None: the race starts rolling at load, never ends, no results. |

The lap is 5962.4 m against the official 6003 m. Real-world lap metres below are given as game lap metres
(start line = 0, corners from `cornerInfo`: T1 232, T2 568, T3 1432, T16 4003, T17 4207, T19 4603, T20 4951).

## Determinism rule for everything below

CLAUDE.md: `src/sim` is deterministic, input-driven, no DOM/clock/randomness; multiplayer feeds inputs into the
same Simulation. Consequence for race rules:

- **Anything that changes where a car goes or who wins is lockstep state.** Penalties, flags that limit speed,
  pit limiter, tyre wear, energy, overtake eligibility, finish order. It must be stepped by the sim tick, from
  sim state and inputs only. Proposal: a `RaceControl` object in `src/race` (pure, no DOM), stepped inside the
  same tick loop as `Simulation.step`, emitting `RaceEvent`s next to `SimEvent`s. Per-car outputs that touch
  physics (grip factor, power cap, speed cap, drag factor) are written into `Car` fields that `CarPhysics` reads.
  `LapTimer` and `RaceOrder` move from `Game` into it.
- **Random-looking things come from the race config.** The lights-out delay, AI strategy variation and safety
  car decisions use a seed carried in `RaceConfig`, agreed by all peers before the start, through `core/rng`
  outside `src/sim`, or are decided at config time.
- **New player choices are inputs.** `CarInput` gains `limiter`, `overtake`, `pit` booleans (all crossing the
  network). Release from a pit box is automatic, not an input.
- **Render/UI only:** timing tower, flag panels, radio text, sounds, replays camera, menus, championship save
  (`localStorage`). These read state and events, never write.

---

## 1. Weekend

**Real rule.**
- Standard weekend: FP1, FP2, FP3 (60 min each), Qualifying, Grand Prix [5][6].
- Qualifying knockout [5][6]: Q1 18 min, Q2 15 min, Q3 12 min (one report says Q3 grew to 13 min **[verify]**).
  2026 has 22 cars: 6 out after Q1 (P17-22), 6 after Q2 (P11-16), 10 in Q3. For 20 cars (2025 and the game's
  field): 5 and 5 (P16-20, P11-15).
- 107 % rule: a car slower than 107 % of the fastest Q1 time may start only with stewards' permission [7]
  **[verify]**: one source says recent texts no longer name it.
- Sprint weekend (6 rounds in 2026, not Baku) [8][9]: FP1, Sprint Qualifying (SQ1 12, SQ2 10, SQ3 8 min,
  mediums in SQ1/SQ2, softs in SQ3), Sprint ~100 km, points 8-7-6-5-4-3-2-1, then Qualifying and GP.
- Parc fermé: set-up frozen from the start of qualifying (sprint weekends: from sprint qualifying) **[verify]**.
- Grid order = qualifying result, then grid penalties.

**Today.** No sessions. Grid order fixed by livery index, player 5th.

**Game version.**
- Session menu: `Practice` (free laps, `LapTimer` as now), `Qualifying`, `Race`, `Weekend` (Q then race).
- Qualifying presets: `Short` = one 10 min session, best lap sets grid; `Full` = Q1/Q2/Q3 scaled to the lap
  (game clock, e.g. 12/9/7 min of sim time) with 5/5 cuts for 20 cars, 4/4 for 16, proportional below.
  AI cars do out-lap, 2 push laps, in-lap; their lap time is driven, not invented (deterministic sim).
- Time skip: "end session" simulates remaining AI laps headless at high speed (sim runs without render).
- 107 %: warning only; everyone starts by default.
- Sprint: later, as a ruleset preset (Baku is not a sprint round). Parc fermé (light): tyre set chosen for Q3 is the race start set only if a rule toggle is on (it was the rule
  until 2022); otherwise nothing to lock, the game has no set-up.

**Effort.** M (session state machine + quali tower + AI out/push/in laps). **Depends on** 2 (race flow),
8 (tower). **Deterministic:** session clock in ticks, chequered flag at session end, lap validity, grid order.
**UI only:** menus, time-skip progress.

## 2. Race start and distance

**Real rule.**
- Formation lap: green lights, cars do one lap in grid order, no overtaking (except a car that stalled),
  back into their boxes. Then five red lights come on one per second; all go out after an unannounced pause
  [verify duration].
- Jump start: car moves in its box before lights out (grid transponders). Penalty usually 5 or 10 s, or
  drive-through for a clear one [7].
- Race distance: fewest laps over 305 km; 2 h race-time cap **[verify]**. Baku: 51 laps, 306.049 km on a
  6.003 km lap [3]. Our 5.962 km lap x 51 = 304.1 km.

**Today.** Cars start in grid boxes and drive off at once (AI throttle from tick 0). `StartLights.ts` in
progress elsewhere. No lap count, no finish.

**Game version.**
- `RaceConfig { laps, ruleset, seed, field, playerSlot }`. Distance presets: 10 % (5 laps), 25 % (13),
  50 % (26), 100 % (51), plus a "sprint" 17 laps (~100 km). Laps = `ceil(51 x share)`, min 3.
- Start sequence in `RaceControl`: `Grid` (cars held: throttle forced 0 by sim, revs allowed in audio) ->
  `Lights` (5 lights at 1 s ticks, then pause from config seed, 0.2 to 3 s) -> `Racing`.
  `StartLights.ts` should expose its state from tick counts so `RaceControl` can own it.
- Formation lap: off by default (one extra lap of nothing at Baku = ~2 min). Optional: AI and player drive at
  capped speed in order, rejoin boxes via `slotCentre`; needs a "park in box" AI target. Effort M on its own.
- Jump start: car moved > 0.5 m forward from its box before lights out -> 5 s time penalty (> 3 m: drive-through
  once the pit lane works, else 10 s).
- Finish: chequered when leader completes `laps`; others finish on their next line crossing; results freeze.

**Effort.** S-M (state machine, laps, finish; formation lap extra M). **Depends on** StartLights (in progress).
**Deterministic:** phase, light tick, lights-out tick, hold-throttle rule, jump detection, laps and finish.
**UI only:** gantry lamp drawing, countdown sounds, "lights out" text.

## 3. Tyres

**Real rule.**
- Pirelli picks three dry compounds per event from C1-C5 (C6 dropped for 2026), named Hard/Medium/Soft
  (white/yellow/red); plus Intermediate (green) and Wet (blue) [10].
- Allocation per driver [11]: 13 dry sets (2 H, 3 M, 8 S), 5 Inter, 2 Wet; sprint weekend 12 dry (2 H, 4 M,
  6 S); one extra soft for Q3.
- Dry race: at least two different dry compounds must be used (so at least one stop) [12] **[verify]**; no
  rule if inters/wets used.
- Wear and temperature: grip falls with wear, tyres work in a temperature window; Baku is low-grip, low-wear
  asphalt, cold tyres at restarts are a known issue [3].

**Today.** No tyre model. `surfaceGrip` hook passes 1. `fx/TyreSignals` reads slide for smoke and sound.

**Game version.**
- `Car` fields: `compound`, `wear` (0..1), `tyreTemp` (one number per car, not per corner).
- Compound table (invented numbers, tune by feel): grip factor S 1.03, M 1.00, H 0.97; wear rate S 1.6x,
  M 1.0x, H 0.65x, scaled so a medium lasts ~25 laps at Baku pace. Wear per tick from tyre work
  (`slide` x speed + lateral/longitudinal g). Temperature rises with work, falls on straights and under SC;
  grip x 0.9 below window.
- `Simulation` passes `tyreGrip(car)` as `surfaceGrip`. One line of change in the sim, model in a pure module
  (`src/sim/Tyres.ts`).
- Rules: two-compound rule enforced at the finish (+30 s if broken, game choice). Allocation tracked as set
  list per car; used sets keep their wear. Inters/wets: no weather yet, so hidden until rain exists (L, art
  and physics).
- Wear follows the real distance in any race length (no `51 / laps` scaling since 2026-12-15); toggle "tyre wear x1/x2/x3/off".

**Effort.** M (model + tuning + HUD icon). **Depends on** nothing for wear; pit stops (4) to change sets.
**Deterministic:** wear, temperature, grip factor, allocation, compound rule. **UI only:** tyre icon and age in
tower, wheel colour band on the voxel car (render reads `compound`), marbles/graining visuals.

## 4. Pit stops

**Real rule.**
- Pit lane speed limit 80 km/h in 2026 for all sessions [13]; Baku's F1 limit was 80 km/h in 2024 [14]
  (60 km/h appears only in F2/2023 notes).
- Limit applies between the pit entry and exit speed lines. At Baku the dashed white line at pit entry is the
  track edge; cars staying on track may not cross it; at the exit a bollard must be passed on its right [15].
- Stop: tyre change ~2 to 2.5 s for a good crew. Baku pit loss 2026: 19.27 s [3].
- Unsafe release: car released into the path of another; team fine and/or driver time penalty **[verify]** [7].
- Penalties: 5 s or 10 s time penalty (served at the next stop, crew may not touch the car during it, or added
  to race time), drive-through, 10 s stop-go; also grid drops and reprimands [7] **[verify]**.

**Today.** Pit lane exists only as a dressed centre line; it is outside the drivable geometry.

**Game version.**
- Make the lane drivable: `Track` gets a second path (`PitPath`, from `pit` polyline) with its own `locate`;
  `TrackWalls` gains the pit wall and outer lane wall and opens the entry (5553 m) and exit (342 m) gaps.
  The car's `onPitLane` flag is sim state. This is the big job (walls, ground paint already partly in
  `world/ground/pitPaint.ts`, AI lane following).
- Speed limit: limiter input; crossing the speed line above 80 km/h (22.2 m/s) + 1 km/h -> 5 s penalty
  (real fine per km/h is irrelevant). Limit zone length is a tuning knob: with ~500 m of 80 km/h against
  ~85 m/s on the straight, plus a 2.5 s stop, the loss lands near the real 19.3 s; the full 727 m lane gives
  ~26 s.
- Box: one per team (10 boxes, 2 cars share), positions along the pit wall. Car stops in box -> scripted
  crew time 2.4 s (+0.2 s per set of the same team already in box; double stack). Fixed numbers, no dice.
- Pit request: `pit` input toggles "box this lap"; player picks compound in a small menu that also sets it.
- Unsafe release: crew releases only when no car within 15 m in the fast lane behind; no player decision, so
  no penalty needed in single player. Kept as rule for multiplayer AI-crew parity.
- Penalties: queue of `Penalty { kind: 'time5' | 'time10' | 'driveThrough' | 'stopGo10', reason }` per car.
  Time penalties served at the next stop (car held extra seconds before service) or added at the finish;
  drive-through/stop-go must be served within 3 laps or the car is disqualified (game: black flag = retired).
- AI strategy: one-stop window from tyre wear (stop when predicted lap loss > pit loss / remaining laps),
  compound choice from a fixed table; variation per driver from the race seed.

**Effort.** L (drivable lane + AI lane driving + boxes + strategy). **Depends on** 3 (what is changed),
2 (laps). **Deterministic:** lane geometry, limiter, speed check, stop timer, release, penalties, AI strategy.
**UI only:** crew voxel animation, tyre stack props, "BOX BOX" radio, pit board, lollipop/lights.

## 5. Overtaking aids

**Real rule, 2025 (last DRS year).** Flap opens in zones when within 1 s at the detection point. Baku 2024-25
had two zones [3][16][17]:

| Zone | Detection | Activation | Game lap metres (approx.) |
|---|---|---|---|
| 1 | SC2 line, after pit exit, before T2 | 54 m after T2 | detect ~400, open ~622 to T3 braking ~1330 |
| 2 | T20 apex | 447 m after T20 (2023 change; 2025 map text says 347 m **[verify]**) | detect 4951, open ~5398 (or 5298) to T1 braking ~120 |

**Real rule, 2026.** DRS is gone [1][2][4].
- Power unit: ICE about 400 kW, MGU-K up from 120 kW to 350 kW (roughly 50/50), MGU-H removed, 100 %
  sustainable fuel [18][19]. Deployment tapers at high speed (from ~290 km/h in one explainer) [18].
- Active aero: every car opens front and rear wing flaps in designated straight zones ("Straight Mode"), no
  gap condition; "Corner Mode" elsewhere [1][2][4]. Sources disagree whether the front wing also moves;
  irrelevant for the game.
- Overtake Mode (was "Manual Override"): a car within 1 s of the car ahead at the single detection point
  gets extra electrical energy (+0.5 MJ reported) and keeps full deployment to higher speed (~337 km/h
  reported) on the following stretch; usable at once or spread over the lap [1][4][18] **[verify numbers]**.
- Baku 2026 [3][16]: Straight Mode zones T2 to T3, and T19 exit to T1. Overtake detection shortly after T16,
  activation at T17 entry.

| 2026 Baku element | Game lap metres (approx.) |
|---|---|
| Straight Mode zone A | ~620 to ~1330 (T2 exit to T3 braking) |
| Straight Mode zone B | ~4660 through the line to ~120 (T19 exit to T1 braking) |
| Overtake detection | ~4060 (after T16) |
| Overtake activation | ~4180 (T17 entry), valid to the end of the lap's zone B |

- Slipstream: real tow is a drag reduction in the wake of the car ahead; strongest within ~1 to 2 car lengths
  straight behind, fading by ~30 to 50 m.

**Today.** One drag coefficient; no wake, no zones, no energy. AI passes from a pace difference (`pace`,
`TOP_SPREAD`).

**Game version (2026 rules default, DRS as a "classic" ruleset later if wanted).**
- Slipstream first (S): in `CarPhysics`, drag x (1 - 0.25 x wake) where wake falls off with gap (0 at 40 m)
  and lateral offset (0 beyond 2 m). Pure function of other cars' positions; deterministic. Makes the
  2.2 km seafront straight a racing place even without other aids.
- Straight Mode (S): zones as lap-metre ranges in `assets/tracks/baku` (new `aero` block in track.json or a
  small TS table). In a zone, drag x 0.8 and aero grip x 0.6; closes automatically when brake > 0 or steer
  beyond a threshold. Same for every car.
- Energy (M): `Car.battery` (MJ), harvest under braking, deploy under throttle; power above 290 km/h tapers.
  Overtake Mode: eligible if gap to car ahead <= 1.0 s at detection (gap measured from `RaceOrder` progress
  and speed, in ticks); grants +0.5 MJ and lifts the taper to 337 km/h while the `overtake` input is held.
  HUD: battery bar and an "OT" lamp. AI uses it when eligible and the car ahead is within 0.6 s.
- Tuning risk: `FORMULA_SPEC` top speed and AI `TOP_SPEED` (94 m/s) must be re-checked after the energy model.

**Effort.** Slipstream S, Straight Mode S, energy + Overtake Mode M. **Depends on** 2 (gaps need race order),
8 (HUD). **Deterministic:** all of it (zone membership, gaps at detection, battery, drag factors).
**UI only:** wing flap animation on the voxel car, zone boards, HUD lamp, sound of deployment.

## 6. Flags and neutralisation

**Real rule.** **[verify all]**
- Yellow (single): danger, slow down, no overtaking in that marshal sector. Double yellow: slow
  significantly, be ready to stop; a minimum time (delta) also applies in double-yellow zones since 2023 [20].
- Blue: a lapped car must let the faster car through; ignoring three blue flags is penalised.
- Virtual Safety Car: no physical car; every driver stays above a reference lap delta (about 30 to 40 % slower),
  no overtaking; 10 to 15 s warning before green [20].
- Safety Car: field queues behind the SC, no overtaking; lapped cars may be told to unlap; SC in at the end of
  the lap after "SC in this lap"; restart at the leader's pace, overtaking from the control line.
- Red flag: session stopped, cars to the pit lane, free tyre change; restart usually standing from the grid.
- Track limits: track edge is the white line; a lap is deleted (quali) or counted (race) when all four wheels
  are beyond it; race: warning after the 3rd, 5 s penalty on the 4th, further ones after.

**Today.** Marshal posts with marshals every <= 230 m (props). `wallHit` events with impact speed. No flags.
At Baku most of the lap is walls, so track limits matter only at T1, T2, T3, T15, T16 run-offs.

**Game version.**
- Marshal sectors: the posts' lap metres (`postDistances`) define sectors (~30 on the lap). Flag state per
  sector in `RaceControl`.
- Incident detector (deterministic): car speed < 3 m/s for 1 s off the racing line, or `wallHit` impact >
  20 m/s -> single yellow in that sector and the one before; car blocking > 50 % of width -> double yellow.
  Cleared when the car moves on or is "recovered" (car removed after 20 s).
- Rules: no position gained in a yellow sector (else give it back in 2 s or 5 s penalty); double yellow speed
  cap = 60 % of the speed profile there.
- VSC (M): when a car is stranded in a dangerous place for > 10 s (outside a run-off). Per-car speed cap =
  70 % of the profile speed at that lap metre; no overtakes; 10 s warning. Simple and uses `SpeedProfile`.
- Safety Car (L): a new car entity (invented livery, no real brand), own driver following the line at
  ~70 % pace; queue logic for AI (follow at 10 car lengths, no passing); unlapping; restart release at a fixed
  point. Needs AI "follow mode" that RaceDriver partly has (`followSpeed`).
- Red flag (L, low priority): only for multi-car blockages; requires drivable pit lane.
- Blue flags (S): lapped AI yields on the next straight; player gets a HUD blue panel; 3 ignored -> 5 s.
- Track limits (S): count when the car centre is more than half a car width beyond the edge
  (`trackOffset` vs local width); quali lap deleted; race 3 warnings then 5 s.
- Marshal posts show the sector's flag colour (render reads sector state).

**Effort.** Yellows + blue + track limits S-M; VSC M; SC L; red L. **Depends on** 2, 4 (red flag, SC pit
stops), 8. **Deterministic:** incident detection, sector flags, caps, overtake checks, SC car itself.
**UI only:** flag panels, marshal flag animation, light panels, "VSC" HUD, sounds.

## 7. Scoring and classification

**Real rule.**
- Grand Prix points 25-18-15-12-10-8-6-4-2-1 for P1 to P10. Fastest-lap bonus point removed from 2025 on [21].
- Sprint: 8-7-6-5-4-3-2-1 [8].
- Classification: a car must complete 90 % of the winner's laps (rounded down) to be classified
  **[verify]**. Others are DNF / not classified.
- Shortened race (red flag, not restarted): reduced scales by distance completed; no points under 2 green
  laps (rule from 2022) **[verify for 2026]**.
- Championship: drivers' and constructors' tables; ties broken by number of wins, then seconds, etc.

**Today.** Nothing. Cars cannot retire (no damage), so DNF only by a future rule (black flag, damage).

**Game version.**
- Results table at the chequered flag: position, laps, total time or `+gap` / `+n laps`, best lap, stops,
  penalties applied. Time penalties folded in.
- Points: full table regardless of chosen race share (the player chose the distance); reduced scale only if a
  race is red-flagged and not restarted.
- Classification 90 % rule; DNF when a car is retired (black flag, or later damage model).
- Championship: season = list of races (Baku only for now, repeatable), drivers' and teams' tables for the
  invented 10 teams. Stored in `localStorage` (UI layer). Results are deterministic outputs of the race, so a
  multiplayer peer can verify them.

**Effort.** S (points, results), M with season screens. **Depends on** 2. **Deterministic:** finish order,
laps, total times, penalties. **UI only:** tables, storage, ceremony.

## 8. Broadcast feel

**Real practice.** Timing tower on the left: position, three-letter code, interval or gap to leader, tyre
compound and age, pit/out flags, fastest lap purple; sector colours (purple overall best, green personal);
team radio clips; replays of incidents.

**Today.** HUD shows lap, current/last/best, position `n/field`, minimap. Announcer is a synthesized murmur.

**Game version.**
- Timing tower (S-M): left column, 20 rows, three-letter codes of invented drivers, team colour bar from
  `TEAMS`, interval in seconds, tyre dot, "PIT" and penalty marks. Gaps from `RaceOrder` progress at the line, in ticks. Updates 2 x/s.
- Sector colours from `LapTimer` (needs per-car timers; cheap).
- Radio (S): short invented lines (UI language, like the HUD), triggered by events: "box this lap", "car
  behind is 1 s back", "yellow flag, sector 7", "tyres are going", "P3, good job". Text box + radio crackle
  sound (new `calls.ts` entry). Rule-based, not random, so replays match.
- Graphics: lights-out banner, fastest lap card, penalty card, chequered card, "VSC/SC" banners.
- Replays (M): deterministic sim means a replay = `RaceConfig` + per-tick inputs (3 numbers x 20 cars x 120 Hz,
  ~70 KB/min unpacked, compresses well). Replay re-simulates; camera free or chase. Also the base for
  multiplayer and bug reports.

**Effort.** Tower S-M, radio S, replays M. **Depends on** 2 (race state), 3/4 for tyre and pit columns.
**Deterministic:** only the inputs log. **UI only:** everything else.

---

## Phased plan

Effort in agent-hours (one Opus agent, including tests, lint and screenshots). Smallest playable first.

| Phase | Content | Playable result | Agent-hours |
|---|---|---|---|
| **1. A real race** | `RaceConfig` (laps 10/25/50/100 %, field, seed); `RaceControl` in `src/race` owning `StartLights`, per-car `LapTimer`s and `RaceOrder`, stepped with the sim; grid hold, lights, jump start (5 s); finish and chequered; results table with points; timing tower v1 (pos, name, interval); slipstream; blue flags for AI | Pick a distance, start from lights, race to a flag, see points | 12-16 |
| **2. Weekend** | Practice / Qualifying (short and Q1/Q2/Q3) / Race menu; grid from quali; track limits (lap deletion, warnings, 5 s); AI out-lap/push/in-lap; time skip; sector colours; radio text v1 | Qualify for the grid, then race | 10-14 |
| **3. Tyres and pits** | Tyre model (compound, wear, temp) through `surfaceGrip`; drivable pit lane (path, walls, entry/exit lines); limiter at 80 km/h; boxes per team; 2.4 s stops; penalties served in the pits; two-compound rule; AI one-stop strategy; tower tyre column | Strategy races with undercuts | 24-32 |
| **4. 2026 aids and neutralisation** | Straight Mode zones; battery and Overtake Mode with detection at ~4060 m; yellow/double yellow sectors from marshal posts, VSC; then Safety Car car + queue + restart; marshal flags rendered | Races that change after incidents | 22-30 |
| **5. Season and broadcast** | Championship over repeated rounds (and future tracks), teams table; sprint preset (17 laps, 8-1 points, SQ); replays from input log; red flag; broadcast cards | A season with standings and replays | 16-22 |

Total about 85 to 115 agent-hours. Phase 3 is the first to touch `TrackWalls` and track data: write a short
pit lane geometry report before it.

**Order notes.**
- Phase 1 must land before multiplayer work: it fixes where race rules live (`RaceControl` stepped in lockstep).
- `CarInput` grows once, in phase 3/4 (`limiter`, `pit`, `overtake`); do it in one change to keep the network
  format stable.
- Out of this plan: weather (inters/wets) and damage/DNFs (both L, need art). Formation lap: optional, phase 2.

## Sources

Fetched through web search summaries (fia.com and formula1.com are blocked in this session's network).

1. Formula 1, "The beginner's guide to the 2026 regulations",
   https://www.formula1.com/en/latest/article/the-beginners-guide-to-the-2026-regulations.6j0tS0hrHG2T01tpmK6XYz
2. Formula 1, "From smaller cars to a bigger budget cap: 12 rule changes you need to know in 2026",
   https://www.formula1.com/en/latest/article/from-smaller-cars-to-a-bigger-budget-cap-12-rule-changes-you-need-to-know-in.56uUTFhB0z5j3iZfhC0rGP
3. Formula 1, "Circuit guide: everything you need to know about the Baku City Circuit" (51 laps, 306.049 km,
   Straight Mode zones, overtake detection), and "Need to know ... 2026 Azerbaijan Grand Prix" (pit loss
   19.27 s), as cited in `docs/research/baku-city-circuit.md`,
   https://www.formula1.com/en/latest/article/circuit-guide-everything-you-need-to-know-about-the-baku-city-circuit.320UGBNQu2ALdgAtax1gRn
4. ESPN, "Formula 1's new terminology explained: Overtake Mode, Boost",
   https://www.espn.com/f1/story/_/id/47333501/
5. The Race, "How will F1 qualifying work in 2026?", https://www.the-race.com/formula-1/how-does-f1-qualifying-work-2026/
6. Motorsport.com, "2026 F1 qualifying format explained as Cadillac expands the grid to 22 cars",
   https://www.motorsport.com/f1/news/2026-f1-qualifying-format-explained-as-cadillac-expands-the-grid-to-22-cars/10788081/
7. Formula 1, "The beginner's guide to F1 penalties",
   https://www.formula1.com/en/latest/article/the-beginners-guide-to-f1-penalties.5lne3FfE8IXpGOagsmfq90 ;
   Wikipedia, "107% rule", https://en.wikipedia.org/wiki/107%25_rule
8. Formula 1, "The beginner's guide to the F1 Sprint",
   https://www.formula1.com/en/latest/article/the-beginners-guide-to-the-f1-sprint.55yJBEiF7vYkZEwSV9lZJ9
9. Motorsport Magazine, "How 2026 F1 sprint races work",
   https://www.motorsportmagazine.com/articles/single-seaters/f1/how-2026-f1-sprint-races-work-qualifying-points-and-schedule/
10. Formula 1, "Pirelli confirm 2026 tyre compounds",
    https://www.formula1.com/en/latest/article/pirelli-confirm-2026-tyre-compounds-as-f1-gets-set-for-a-new-era-of.6la0zKVsCYwWk9AAISz4Yw
11. Formula 1, "The beginner's guide to F1 tyres",
    https://www.formula1.com/en/latest/article/the-beginners-guide-to-formula-1-tyres.61SvF0Kfg29UR2SPhakDqd
12. FIA, 2026 F1 Regulations Section B Sporting, Issue 07 (2026-06-25),
    https://api.fia.com/system/files/documents/fia_2026_f1_regulations_-_section_b_sporting_-_iss_07_-_2026-06-25.pdf
    (could not be opened; two-compound rule confirmed only by secondary FAQ)
13. Formula 1, "Explained: why are there pit lane speed limits in F1",
    https://www.formula1.com/en/latest/article/explained-why-are-there-pit-lane-speed-limits-in-f1-and-how-are-they-measured.jc4jiWVsfbRhb62QomSf0
14. FIA, "2024 Azerbaijan Grand Prix - Infringement - Car 22 - Pit Lane Speeding" (limit 80 km/h),
    https://www.fia.com/sites/default/files/decision-document/2024%20Azerbaijan%20Grand%20Prix%20-%20Infringement%20-%20Car%2022%20-%20Pit%20Lane%20Speeding.pdf
15. Motorsport.com, "FIA clarifies pit entry line limits for F1 Azerbaijan GP",
    https://www.motorsport.com/f1/news/fia-clarifies-pit-entry-line-limits-for-f1-azerbaijan-gp/10319874/
16. FIA, "2025 Baku Event - Circuit Map",
    https://www.fia.com/system/files/decision-document/2025_baku_event_-_circuit_map_-_baku_2025.pdf
17. Motorsport.com, "FIA shortens Baku DRS zone for F1 Azerbaijan GP" (activation moved to 447 m after T20),
    https://www.motorsport.com/f1/news/fia-shortens-baku-drs-zone-for-f1-azerbaijan-gp/10461003/
18. The Race, "F1 2026's new engine rules explained",
    https://www.the-race.com/formula-1/f1-2026-new-power-unit-engine-rules-explained/
19. Formula 1, "2026 regulations explained: all you need to know about F1's new power units",
    https://www.formula1.com/en/latest/article/2026-regulations-explained-all-you-need-to-know-about-f1-their-new-power-units.14jfv7a36905uDJDdNyfQd
20. FIA, "FIA Insights: developing a new delta for double yellow flag zones",
    https://www.fia.com/news/fia-insights-developing-new-delta-double-yellow-flag-zones ;
    Formula 1, "FIA clarifies new virtual safety car procedures",
    https://www.formula1.com/en/latest/article/fia-clarifies-new-virtual-safety-car-procedures.3kAXqSlWzpv5DRXo8eW8Nf
21. Formula 1, "Fastest lap point to be scrapped in 2025",
    https://www.formula1.com/en/latest/article/fastest-lap-point-to-be-scrapped-in-2025-after-latest-fia-world-motor-sport.4pUjDzWnGRN7KVWENLc1BY

## Phase 2B: formation lap, track limits, sector colours, radio (2026-12-14)

| Item | Where | What it does |
|---|---|---|
| Formation lap | `RaceControl` (`formation: true`), `ai/FormationDriver.ts` | Phase `formation` before `grid`/`lights`. Cars held 1 s, green lights 5 s, one lap in grid order at `FORMATION_SPEED` 65 m/s (`RaceControl.limit`: no throttle above the cap, none within 9 m of the car ahead in grid order), single file on the centre line, back into the own box (target = box centre from `slotCentre`, `formationRemaining`). Parked = within 1 m and < 0.3 m/s. When all are parked (or 90 s after the first) `gridReady`; the red lights are `StartLights.startingAt(tick)` (same seed, same hold). Distances go back one lap, boxes re-baselined for the jump-start check. Player: keyboard plus the same cap; auto-park takes over 60 m before the box. |
| Gantry | `Scenery` `GantryLayer`, `startGantryGreen` | The gantry prop now shows the race's lamps (green, then 0 to 5 red). Broadcast lights turn green; "FORMASİYA DÖVRƏSİ" banner and flag. |
| Track limits | `race/TrackLimits.ts`, `RaceControl` | Marked corners = the painted run-off corners (T1, T3, T15, T16; elsewhere a barrier stands 0.6 m off the asphalt). Off = car centre more than 1.0 m beyond the outer edge of the white line. One offence per corner per lap; the lap time is deleted (`deleted` in `CarRecord`, `LapTimer.deleteLap`, `RaceBoard.deleteLap`); offences 1 to 3 warnings, the 4th 5 s, then 5 s every second offence (6th, 8th). |
| Fastest lap | `RaceControl` `fastestLap` event | Deleted laps never count. |
| Sector colours | `RaceBoard.sectorColours`, `TimingTower`, `SessionInfo` | Three mini-sector bars per tower row and the player's S1-S3 in the session box: purple session best, green personal best, yellow otherwise. Hidden on the formation lap. |
| Radio v1 | `ui/radio.ts`, `Popups` | Rule-based lines from race events: race-control strip (formation, grid ready, lap deleted) and the engineer's radio for the player (formation, warnings, penalty, fastest lap, flag). `MessageQueue` timed in sim seconds. |
| Rolling start | `Game` | Without a start sequence (`at` not 0, or `lights=0`) cars start at 0.9 x the lowest profile speed over the next 150 m (`rollingSpeed`); laps and sectors are timed from the moved line, so the lap box runs at once. |

URLs: `?formation=1` (grid at 0, lights on), `&ff=1` (8x) or `&ff=<n>` speeds up the formation lap in the live
game; `?demo=1&wide=1` test driver that runs wide at the marked corners. Probe:
`CARS=20 npx vitest run --config tools/ai/vitest.config.ts tools/ai/formation.test.ts` (20 cars: no contact,
boxes within 0.3 m, red lights at ~200 s; 10 cars ~185 s). `raceRun` has a `rolling` option.

Open: the formation lap takes ~3 min at Baku (pole car ~160 s, the grid fills ~2.5 s per car); no weaving
or practice starts; a player who overtakes on the formation lap is only throttled, not penalised; the frozen
screenshot mode still shows empty sector chips in the lap box (Popups sees only the last frame).

## Phase 2A: Weekend sessions (built 2026-12-14)

**Built.**
- `src/race/Session.ts`: session kinds, segment specs, `knockoutCut` (a quarter of the field: 20 -> 5 + 5,
  22 -> 6, 16 -> 4, 10 -> 3; under 4 cars a single session), grid helpers. Lengths in sim minutes: practice
  15, short quali 10, Q1/Q2/Q3 10/10/8, 12 s break. A game lap is ~2:05, so each segment fits two AI runs.
- `src/race/SessionControl.ts`: practice and qualifying as lockstep state. Clock in ticks, chequered flag at
  the end (a lap begun before the flag counts), line crossings interpolated inside the tick, lap deletion
  (`deleteLap`, fed by race control's `trackLimits` events), order by best lap (earlier equal time first),
  drop zone, knockouts, final grid. It decides AI releases (one car per tick, pit exit clear 250 m behind)
  and parking (in-lap ends at the pit entry).
- `src/race/SessionPlan.ts`: lap estimates from the speed profile; AI run plan out-lap / push / in-lap
  (two runs per segment, last run timed to start its flying lap before the flag; practice repeats runs).
- `src/game/SessionRules.ts` + `GameRules.ts`: moves cars between garage (pit lane, 15.5 m left of the
  track, team-mates side by side) and pit exit, caps AI speed on out/in-laps (85 % of the profile, 250 km/h),
  time skip (extra steps per frame, sized to ~90 ms of sim work; identical result to real time).
- Game hooks (`Game.ts`): `rules` (input filter, after-step, extra steps, camera snap) and `grid` (race grid
  by seat). No change to `RaceControl.ts`: the grid is physical, race control reads it from the car places.
- UI: `SessionMenu` (`?session=menu`, Esc anywhere), `SessionHud` + `SessionTower` (segment clock, best
  laps, gaps, PİT/ÇIX/GİR, red drop zone, knocked-out rows), cut and results panels, "YARIŞA BAŞLA" to the
  race with the qualifying grid. URLs: `session=practice|quali|race|menu`, `quali=short|ko`, `grid=quali|<seats>`,
  `skip=end|all|<seconds>`, `scale=` (segment length factor). Plain `/` and `?demo=1` are unchanged.
- Tests: `tests/session.test.ts`, `sessionUrl.test.ts`, `sessionSim.test.ts` (real Baku sim; same session
  whether stepped 1 or 997 ticks per frame).

**Remains.**
- Full Q1-Q3 skip takes ~20 s per segment on this shared machine; a frozen `skip=all` shot times out the
  standard shot tool (page load > 30 s).
- The race-side lap box, banners and radio are hidden in timed sessions (their timer is confused by the
  garage moves); the player has no own lap/sector box there, only lap notices.
- The player is called in when the time skip starts (in a knockout an early skip means no time); no "box
  now" key, no pit-lane driving (cars jump between pit entry/exit and garage).
- AI pace in quali is the race `DriverStyle`; no tyre choice, no track evolution, no 107 % warning.
- Sector colours and radio v1 (other agent), weekend championship save, sprint format: not done.

## Phase 3A: pit lane geometry (written before the build, 2026-12-14)

Source: `assets/tracks/baku/track.json` (`pit`, 183 points, 727 m, from OSM way 1513267145 via
`tools/geo/pitlane.py`) measured against the lap. `s` = metres along the pit lane from where it leaves the lap.

| s (m) | Lap metre | Lane centre (m left of track centre) | What is there |
|---|---|---|---|
| 0 | 5555 | 0 | Lane starts on the track centre line (OSM way start) |
| 0-140 | 5555-5700 | 0 -> 6 | Lane drifts to the left side of the 14 m straight |
| 140-225 | 5700-5780 | 6 | **Entry strip**: lane on the left edge of the asphalt, beside the left barrier |
| 225-260 | 5780-5815 | 6 -> 13 | Swing behind the pit wall |
| 260 | 5814 | 13 | Pit wall nose, **speed line (limit starts)** |
| 352-568 | 5907-160 | 13 | 10 team boxes, 24 m apart (box centres), garages behind (first plan 296-512: the bays at 316-340 stand on an OSM building) |
| 407 | 0 | 13 | Start/finish line crosses the pit lane (laps count there too) |
| 631 | 244 | 13.7 | **Speed line (limit ends)**, end of the pit wall, just past T1 on its inside |
| 631-660 | 244-270 | 13 -> 6.7 | Swing back towards the track after T1 |
| 660-715 | 270-330 | 6.7 -> 5.6 | **Exit strip** along the left edge after T1 |
| 727 | 339 | 0.5 | Lane ends on the track |

**Real Baku facts used.** 80 km/h limit (report section 4, [13][14]); entry: a painted line is the track edge,
cars on track must not cross it; exit: keep left of the line until it ends [15]. The OSM way runs 6 m from the
street centre before and after the wall, so on this 14 m wide straight the entry and exit strips lie on the
track's left edge, separated only by paint: that matches the real entry (dashed line, no wall).

**Lane width.** No published number found. From the data: pit wall at 7.6 m (track barrier), garage fronts at
19 m (OSM pit building), so 10 m between them; game lane = 10 m (centre +-5 m) in the walled part, asphalt 9 m.
Fast lane on the track side (lane centre -1 m to +4.5 m, cars run at +1.8 m), working lane on the garage side
(-4.5 m to -1 m, boxes at -2.75 m). Entry and exit strips: 2.4 m (lane centre +-1.2 m; at 3 m the strip edge
cut a third gap into the barrier), the track barrier is their outer wall. All three widths are estimates.

**Walls (collision).** The track's left barrier stays everywhere except where the lane crosses it (the two
swings, about lap 5790-5812 and 255-320): those points are dropped, leaving two mouths. The lane gets its own
walls at +-half width, dropped wherever they would stand on the track (inside the track barrier line). Along the
wall stretch the pit wall is two back-to-back lines 0.4 m apart (track side 7.6 m, lane side 8.0 m), inside
`WALL_BACK_REACH` (1.2 m) rules. The garage-side wall is the garage front line. The barrier dressing opens
where the collision wall opens (no longer at the lap metres of the lane ends).

**Garages and boxes.** 10 teams x 2 cars, one box per team (F1 style; team-mates double-stack: the second car
waits 8 m behind the box). Team garage = 2 pit-building bays (16 m) centred on the box, painted in team colours;
plain sponsor bays elsewhere. Box marking: white outline 6.4 x 2.8 m in the working lane, team number.

**Lines painted.** White pit entry line along the lane's track-side edge on the entry strip and the swing (track
cars must not cross it, cars entering must cross the lane start before it), pit exit line the same on the exit
side, full-width speed lines at s 260 and s 631 with "80" after the first, fast/working lane divider between them.

**Timing.** Limit zone 371 m: 16.7 s at 22.2 m/s against ~4.5 s at race speed; with braking, the 2.4 s stop and
the box manoeuvre the loss should land near the real 19.3 s. Limit zone and lane length are not scaled.

### Built (phase 3A, 2026-12-14)

| Part | Where | What |
|---|---|---|
| Lane geometry | `src/world/PitLane.ts` | lane s, lateral, boxes, speed lines, half width (strip/full), `edgeLateralAt` for the exit line |
| Walls | `src/world/TrackWalls.ts` | left barrier split where the lane crosses it (gaps lap 5790-5810 and 252-316), lane walls (`laneWallPieces`) |
| Paint, garages | `src/world/ground/pitPaint.ts`, `src/world/dressing/pit.ts`, `src/models/paddock.ts` | entry/exit lines, speed lines, "80", boxes with numbers; team garages (roof front in team colour) |
| Input | `src/sim/types.ts` | `CarInput` grew once: `limiter?`, `pit?`, `overtake?` (booleans, absent = false) |
| Limiter | `src/sim/PitLimiter.ts`, `Simulation` | throttle cut towards 80 km/h when `limiter` is on; `CarPhysics` unchanged |
| Rules | `src/race/PitControl.ts`, `src/race/PitTypes.ts` | lane phases, speeding (+5 s via RaceControl), 2.4 s stop, time penalties served first, drive-through, stop-go (10 s, no work), black flag after 3 laps, double-stack, safe release |
| Drivers | `src/ai/PitDriver.ts`, `src/ai/PittingDriver.ts` | lane driving to the exact box spot, follow gap, exit along the left edge (lane end and 50 m after) |
| Game | `src/game/PitStops.ts`, `src/drivers/PitButtons.ts`, `Game.ts` | P box request, L limiter, auto-limiter, braking assist and auto-park for the player; tyres fitted at the stop |
| Sessions | `src/game/SessionRules.ts`, `SessionControl.placeOnLap` | no more jump: cars drive in to the box and are wheeled into the garage (bay behind the box), and are pushed onto the box and driven out when released; a car leaving before the line does not start a lap there |
| Crew | `src/render/PitCrewLayer.ts` | six people per team in team colours, walk to the box as the car arrives, stand at wheels and jacks, step back at the end |

Probe (`tools/ai/pits.test.ts`, 10 cars, 3 laps, every car stops once): 10 stops of 2.4 s, lane time
28.3-33.0 s, top speed between the lines 79.2 km/h, 0 wall hits in or out of the lane, 0 track contacts, 4
contacts of 3.7-6.0 m/s between cars in the lane (two cars of the rolling start entering 0.1 s apart, one at the
exit merge).

Open: the lane time (28-33 s from line to line of the lane) is longer than the real loss of 19.3 s (the lane is
727 m of OSM centre line, not scaled); crossing the exit line is not penalised; cars entering nose to tail can
touch; no HUD text for the limiter, the box call or the stop countdown yet.

## Phase 3B: tyres (built 2026-12-14)

**Built.**

| Item | Where | What it does |
|---|---|---|
| Tyre model | `src/sim/Tyres.ts`, `Car.tyres` | Compound, wear (0..1) and temperature per corner (FL, FR, RL, RR). Load per corner from the car's motion (lateral = speed x yaw rate to the outside pair, braking 70 % front, traction 85 % rear, divided by the downforce load so fast bends cost less rubber); work = load^2 x speed + slide term. Wear = work x compound rate x race wear scale, faster above the window. Temperature: heat from work, cooling towards 38 C track temperature with air speed (time constant ~35 s, a "carcass" number). Grip = peak x wear factor (-4.5 % at the cliff, then down to -25 % at full wear) x temperature factor (-0.35 %/C cold, -0.4 %/C hot). Car grip = mean of the four. |
| Grip hook | `Simulation` | `surfaceGrip` = `car.tyres.grip` when `sim.tyres.enabled` (grip of the previous tick), then `stepCarTyres` after the walls. Off by default: tests and tools that do not ask for tyres are unchanged. **`CarPhysics.ts` not changed.** |
| AI feels the grip | `RaceDriver` | Brake model from `BRAKE_SHARE x grip`; corner speeds x sqrt(grip), fading out above 70-90 m/s (worn tyres do not lower top speed). With grip 1 the numbers are bit-identical to before. |
| Sets | `fitTyres` | New set from the blankets (70 C), `used` bit per compound, `sets` count, age = laps on the set (`distance` / lap length). Pit stops call `fitTyres(car.tyres, strategy.nextCompound(id))`. |
| Settings | `race/TyreSetup.ts` | Wear scale = the wear option (`?wear=`, default 1) in every session and race length: wear follows the real distance (changed 2026-12-15, it was 51 / laps in races, so a 1-lap race ended on 0-40 % tyres). A short race stops for the two-compound rule, not for wear. |
| Start sets | `Strategy.startingCompound`, `Game` | Most of the grid on mediums, every fifth car from P3 on softs, the back quarter on hards; player `?tyre=s|m|h`. Practice/quali: a new set of softs every run (`SessionRules.toTrack`). |
| Strategy | `src/ai/Strategy.ts` (`PitStrategy`) | Plans stints by brute force over stop laps with a lap-cost model (base pace + fade x age per compound) and 21 s pit loss; a stint must end before 70 % wear. One stop unless none fits or two are 8 s quicker. Fixed per-driver offset of -2..+2 laps on the first stop. Boxes early when the next lap would pass 78 % wear; replans after every stop; forces the second compound before the last lap. |
| Two-compound rule | `race/TyreRule.ts` | `CompoundRule` judged at the chequered flag: one compound only = +30 s (`addPenalty`, reason `stewards`). `?tyrerule=1`; off by default until pit stops are in. |
| HUD | `TimingTower`, `TyrePanel`, `tyres.css` | Tower: live compound circle and laps on the set. Telemetry: tyre strip over the box with compound, name, age and four corners (life %, temperature, colour by band: blue cold, cyan cool, green in window, orange warm, red hot). |

**Compounds (game numbers).** Baku 2026: C3/C4/C5 as hard/medium/soft; Pirelli expected a one-stop, medium to
hard, window laps 16-22; softs and mediums were durable in practice [22][23].

| | Peak grip | Wear rate | Heat rate | Window C |
|---|---|---|---|---|
| Soft (C5) | 1.014 | 1.4 | 1.10 | 80-112 |
| Medium (C4) | 1.000 | 1.0 | 1.00 | 85-110 |
| Hard (C3) | 0.986 | 0.62 | 0.88 | 90-120 |

Assumptions: the deltas (soft ~0.5-0.8 s quicker than medium over the first laps, hard ~0.5 s slower) and wear
lives are tuned to give the real Baku strategy picture, not taken from Pirelli data (none is public per lap).
Temperatures are a single carcass-like number per corner, not surface temperature. No graining, blistering,
fuel burn or track evolution.

**Stint probe** (`LAPS=51 EVERY=5 npx vitest run --config tools/ai/vitest.config.ts tools/ai/tyres.test.ts`:
race AI at full pace alone, rolling start, wear x1; lap time s, worst-corner wear):

| Lap | Soft | Medium | Hard |
|---|---|---|---|
| 1 (out lap, from 70 C) | 120.77 / 5 % | 121.55 / 3 % | 122.64 / 2 % |
| 5 | 121.40 / 25 % | 121.53 / 16 % | 121.99 / 8 % |
| 10 | 122.11 / 51 % | 122.01 / 32 % | 122.23 / 16 % |
| 15 | 122.56 / 76 % | 122.32 / 48 % | 122.42 / 24 % |
| 20 | 126.73 / 100 % | 122.63 / 64 % | 122.61 / 32 % |
| 25 | 132.11 | 123.01 / 80 % | 122.79 / 40 % |
| 30 | 135.63 | 125.54 / 95 % | 122.97 / 48 % |
| 40 | 143.60 | 134.11 / 100 % | 123.43 / 63 % |
| 51 | 143.62 | 142.10 | 123.99 / 80 % |

Plans for the full race: medium start stops lap 21 for hards, soft start lap 13 for hards, hard start lap 30
for mediums; wear x2 gives two stops. `RACE=1` in the same probe races 10 cars with tyres on and off (5 laps: no
hits either way; the field is ~1 s/lap slower on tyres, mostly cold first laps and mediums just under the window).

**Open.**
- The voxel car's wheel band still shows a compound by livery number (baked sprite); it should follow
  `car.tyres.compound`.
- Fixed 2026-12-15: races no longer scale wear by 51/laps. Probe (`tools/ai/fullRace.ts`, 10 cars, wear x1),
  tyre life left at the flag: 1 lap 97-99 %, 3 laps 92-98 %, 6 laps 80-98 % (one stop each for the
  two-compound rule). The 51-lap stint table above is unchanged (it always ran at x1).
- Last-lap stops do not count for the compound rule (judged at the flag). No DSQ option; no tyre allocation
  (sets per weekend) or parc fermé; no blanket rule changes for 2026 checked.
- One grip number per car: no front/rear balance change from wear (no understeer from worn fronts).

Sources added: 22. Formula 1, "What tyres will the teams and drivers have for the 2026 Azerbaijan Grand Prix?",
https://www.formula1.com/en/latest/article/what-tyres-will-the-teams-and-drivers-have-for-the-2026-azerbaijan-grand-prix.1UFiasleBnLs9s0hyRCpS0 ;
23. GPblog, "One stop, three routes: how Azerbaijan GP strategy could unfold",
https://www.gpblog.com/en/analysis/one-stop-three-routes-how-azerbaijan-gp-strategy-could-unfold

## Phase 5: championship, sprint, replays, broadcast cards (built 2026-12-14)

Red flag moved to phase 4. Everything below is outside `src/sim`; the race logic added is pure and tick based.

**Files.**
- `src/race/Championship.ts` (pure): calendar, season, results, driver and team standings, `parseSeason`.
- `src/race/replay/bytes.ts`, `inputCodec.ts`, `Replay.ts`, `ReplayTap.ts`: codec, file format, recorder, player.
- `src/scenes/raceExtras.ts`, `src/scenes/replayScene.ts`: recorder and cards on race pages, replay page.
- `src/ui/seasonStore.ts`, `ChampionshipPanel.ts`, `season.css`: season in localStorage, "ÇEMPİONAT" panel.
- `src/ui/replayStore.ts`, `ReplayViewer.ts`, `replay.css`: storage, export/import, viewer bar.
- `src/ui/BroadcastCards.ts`, `broadcast.css`: grid, driver intro, laps to go / final lap, podium.
- Changed: `classification.ts` (`SPRINT_POINTS`, points table argument), `raceDistance.ts` (`SPRINT_LAPS`),
  `Session.ts` (`'sprint'` qualifying format), `weekend.ts`, `flow.ts`, `shell.ts`, `weekendScene.ts`,
  `gameScene.ts`, `main.ts`, `menuScreens.ts`, `SessionMenu.ts`.
- Hooks in shared files: `RaceConfig.points` in `RaceControl.ts`; `GameOptions.inputs` (an `InputTap`),
  `GameOptions.points`, `Game.timeScale`, `Game.follow`, `Game.freeCam` and the `followed` getter in `Game.ts`.
- Tests: `tests/championship.test.ts`, `tests/replay.test.ts`.

**Points.** Grand Prix 25-18-15-12-10-8-6-4-2-1, sprint 8-7-6-5-4-3-2-1. There is no fastest-lap point: it was
dropped from 2025 and the 2026 sporting rules do not bring it back. Points are always recomputed from positions
(also when a stored season is parsed), so a forged localStorage value cannot add points.

**Tie-break.** Points, then countback over Grand Prix finishes (wins, then seconds, and so on), then seat order.
Teams use the same countback over all their cars. Sprint results are left out of the countback [verify against
the 2026 sporting regulations, art. on championship ties].

**Season.** Key `pgp.season`. Default calendar: 6 rounds at Baku, sprint weekends at rounds 2 and 5. A result is
stored once per race (idempotent) when the race page has `round=`. Menu entry "ÇEMPİONAT" shows the calendar,
drivers' and teams' tables (← → switches tab), "YENİ MÖVSÜM" (two clicks) and the next session.

**Sprint.** 17 laps, sprint points, Sprint Qualifying SQ1/SQ2/SQ3 of 7/6/5 minutes with the same knockout cuts as
qualifying (phase 2A session code). Sprint weekend order: practice, SQ, sprint, GP qualifying, GP.

**Replay.** The recorder takes every car's raw `CarInput` before the start hold and pit filters. Numbers are
quantized to 1/1024 and the quantized values are what the live sim gets, so playback is bit exact. Keys come from
`Object.entries`, so new `CarInput` fields (`limiter`, `pit`, `overtake`) are recorded without codec changes.
- Frame per tick: count of new key names, then per car a varint mask of changed keys plus zigzag deltas.
- File: `PGPR`, version byte, header JSON (track, game options, cars, start tick, ticks, leader lap ticks, end
  state hash), frames. Hash: FNV-1a over all car fields.
- Size: about 1.5 KB/s gzipped for 10 cars (one lap, 10 cars: 0.24 MB). A 51-lap race with 20 cars is about
  20 MB. Stored gzipped in IndexedDB (`pgp`/`replays`/`last`), limit 40 MB; recording stops at 48 MB raw and the
  header says `truncated`.
- Playback re-runs the sim and compares the hash at the end: "YOXLAMA ✓ EYNİ" or "✗ FƏRQLİ". Checked in the
  browser (10 cars, 1 lap: same hash) and in `tests/replay.test.ts` (6 cars, 25 s, tampered input changes it).
- Viewer: play/pause (Space), 0.5x/1x/2x/4x (1-4), jump to lap, followed car (↑↓), free camera (C, WASD/QE),
  file export/import.

**URLs.** `?scene=replay` (`seek=<tick>`, `follow=<car>`, `speed=`, `free=1`), `savereplay=1` (save at once),
`season=demo` (demo standings), `panel=season|sessions`, `fmt=sprint` (menu), `sprint=1`, `round=<n>`.

**Open.**
- HUD telemetry and the timing tower highlight still follow car 0 in replays, not the followed car.
- A backward lap jump reloads the page with `seek=` (the sim only runs forward).
- The timing tower title says "QRAN PRİ" and the result screen says "YARIŞIN NƏTİCƏSİ" in a sprint (Hud and
  RaceResult text).
- Cross-browser float determinism is not guaranteed; a replay is checked against the same engine build.
- Live races now drive cars with quantized inputs (steps of 1/1024).

## Phase 3: tyres and pit stops together (built 2026-12-14)

**On by default.** Races, practice and qualifying run the tyre model; races have pit stops with the strategy and
the two-compound rule (+30 s at the flag). `?tyres=0` switches the tyre model off (grip 1, no tyre stops: the old
pictures), `?tyrerule=0` the rule. Tyres are fitted once, by `Game` on the `pitStop` event; the strategy only
names the compound.

**Time lost to a stop.** Measured by `tools/ai/racePits.test.ts`: the time from lap metre 5350 to 750 on the lap
with the stop against the same car's laps without one. Before: 21.0 s mean (19.5 to 24.0). The lane and the limit
zone keep their OSM lengths (727 m, 371 m); what changed is how the car drives them:

| Change | Where | Effect |
|---|---|---|
| Box approach braking 4 -> 7 m/s^2 | `PitDriver` `STOP_DECEL` | the car no longer crawls the last 60 m to its marks (about -1.5 s) |
| Cruise 0.8 -> 0.5 m/s under the limit (78.2 km/h) | `PitDriver` `PIT_CRUISE` | about -0.3 s |
| Lane bends braked for 40 m ahead | `PitDriver.speedAt` | no wall touch at the swing behind the pit wall now that the box braking starts later |

After: **19.4 s mean (18.4 to 20.6)**, real Baku 19.3 s. Lane time line to line 27.3 to 28 s.

**Entry.** A car booked in moves over to the left of the road from 220 m before the lane at 3 m/s (no swerve) and
keeps 2 m in from the edge until the lane itself is there (`PittingDriver`, `PitDriver.lineAt`). Cars bound for the
lane queue in lane order (`PitDriver.queueLimit`): two cars arriving side by side no longer squeeze into the strip
together. Too close behind a car, the follower now drops back instead of holding its speed.

**Exit line.** Painted from the last speed line to where the lane centre is 3.5 m from the track centre
(`PitLane.exitLineTo`). A car whose centre crosses it (more than half the car on the track side) gets +5 s
(`PitControl`, reason `pitExitLine`). The pit driver keeps its centre 1 m inside the line.

**Strategy fixes.** A plan made after a stop counted the out-lap's wear but not the share of the lap already
driven, so a short race could call a second stop a lap after the first (seen: soft to soft with 2 laps left). The
plan now gives that share back (`stintLife(..., into)`). The fixed per-driver stop spread (-2..+2 laps) shrinks with
the race distance and never stops so early the last set cannot reach the flag.

**HUD.** "BOX BOX" card under the race-control notice (red: the pit wall calls, P books it; white: booked), the
engineer's box call on the radio, the stop panel (countdown, new compound, penalty served) and the limiter strip
(speed / 80) beside the lap box. Wheel sidewall bands follow `car.tyres.compound`.

**Probe** (10 cars, 25 % race = 13 laps, standing start, wear x3.92, rule on): every car stopped once (laps 3 to
8; medium/soft to hard, hard to medium), 0 wall and 0 car hits (>= 3 m/s) on track and in the lane, no speeding or
exit-line penalties, rule kept by all. `tools/ai/pits.test.ts` (10 cars, 3 laps, all stop): 0 hits, was 4 car
contacts.

**Open.** Stops come at 31 to 55 % wear (the plan's wear model is a little pessimistic in traffic). The player gets
the pit wall's call but chooses the compound nowhere (the strategy's). No pit entry line penalty for cars on the
track. Exit line end is an estimate (OSM centre line).

## Phase 4A: 2026 driver aids (built 2026-12-14)

**Built.** All lockstep state in `src/sim`, stepped inside `Simulation.step` (`sim.aids`, off by default like
`sim.tyres`; `Game` switches it on, Overtake Mode only in the race, not in practice/qualifying).

| Item | Where | What it does |
|---|---|---|
| Straight Mode | `src/sim/StraightMode.ts` | Zones from track curvature: runs of at least 500 m with no sample bending more than 0.007 1/m (radius ~140 m, so flat-out kinks such as T20 still count), opening 20 m after the bend, closing 100 m before the next. Baku gives exactly the two real zones: **612-1316 m** (T2 to T3) and **4635 m through the line to 112 m** (T19 exit to T1). Flaps open in a zone under throttle, close on any brake, steering over 0.35 (smoothed) or zone end, move in 0.3 s; open flaps cut drag to 0.5 x. Same for every car, no gap rule. |
| Battery | `src/sim/Energy.ts`, `Car.aids.energy` | ICE 400 kW + MGU-K 350 kW = `powerToWeight` x mass (833 kg). MGU-K taper 290 -> 355 km/h, 4 MJ store, recovery cap 8.0 MJ/lap (8.5 on an Overtake lap). Draw = what the wheels take beyond the ICE (none when traction-limited). Recovery 350 kW under braking (full from 25 % pedal), 120 kW coasting. |
| Overtake Mode | `src/sim/OvertakeMode.ts` | Detection 4060 m (T16 + 57 m), activation 4180 m (T17 - 27 m), from `src/world/overtakeLines.ts`. Gap to the last car (any car, lapped too) that crossed the line, interpolated inside the tick, <= 1.0 s. Grant: +0.5 MJ spent first while `overtake` is held, and the MGU-K holds 350 kW to 337 km/h (0 at 355). Valid from activation until the car's next detection crossing. |
| Hook | `CarPhysics.ts` | Exactly two lines: `engine = (s.powerToWeight * car.powerFactor) / ...` and `drag = ... * car.dragFactor`. Both factors are 1 with the aids off (bit-identical to before). |
| Input | `KeyboardDriver` (O held), `GamepadDriver` (B held) | `CarInput.overtake`. |
| AI | `RaceDriver` | Straight Mode is automatic. Overtake pressed flat out with flaps open and a car within 0.6 s ahead, held to 1.2 s to finish the move. Also fixed: a pass on the car the driver had yielded to now clears the yield (it used to follow that car for good). |
| HUD | `src/ui/EnergyPanel.ts`, `energy.css`, `Telemetry` | DRS lamp retired. Box foot: BATAREYA bar with percent (green deploying, blue recovering, amber under 20 %), DÜZ REJİM lamp (flaps open), ÖTMƏ lamp (amber outline earned, green outline ready, filled in use). |

**Assumptions (not from the rules text, which could not be opened).** Drag factor 0.5 in Straight Mode (tuned to
the lap delta and Baku speed traps, no published number). Harvest spread over the lap (the cap may run at most
1.5 MJ ahead of an even spread) and a fade of deployment below 1.5 MJ above 180-234 km/h: the car's own energy
management. No Overtake Mode on the opening lap (first detection crossing). Battery full at the start. No
"Boost" button, no super-clipping harvest at full throttle, no qualifying energy limits.

**Effect** (`npx vitest run --config tools/ai/vitest.config.ts tools/ai/aids.test.ts`, `RACE=1` for the race):

| | Aids off (old car) | Aids on |
|---|---|---|
| Lone full-pace lap, flying | 120.82 s | 122.65 s (+1.83 s, +1.5 %) |
| Seafront top speed | 336.7 km/h | 330.6 km/h (335.7 on lap 1 with a full battery) |
| 10 cars, 3 laps: passes | 13 | 13 (10 on straights) |
| 10 cars, 5 laps: passes | 13 | 14; 13 with Overtake Mode off |
| Wall / car hits over 3 m/s | 0 / 0 | 0 / 0 |

Real reference: Baku 2026 pole 1:42.526 against 1:41.117 in 2025 (+1.4 %); qualifying speed trap 306 to 324 km/h
[24]. Battery in the race: ~7.7 MJ recovered and deployed a lap, empty on the seafront (the real cars' clipping).

**Open.** Car drawing still opens its rear flap by the old flat-out rule (`render/car/CarAnim.ts`); it could read
`car.aids.flaps.flap`. Race control should switch `sim.aids.overtake` (and `straight`) off under SC/VSC/red. The
`.drs` rules in `style.css` are unused. No zone boards on the track.

Sources added: 24. Formula 1, "Russell charges to pole position ... Azerbaijan GP" (2026 qualifying) and
Motorsport.com qualifying report, https://www.motorsport.com/f1/news/f1-azerbaijan-gp-qualifying-report/10858880/ ;
25. Autosport, "F1 2026 engine regs to include 355km/h KERS-style override boost system",
https://www.autosport.com/f1/news/f1-2026-engine-regs-to-include-355km-h-kers-style-override-boost-system/10593072/ ;
ESPN, "2026 F1 rules: what's new", https://africa.espn.com/racing/f1/story/_/id/48090668/ (4 MJ store, 8.0/8.5 MJ
race recovery, +0.5 MJ Overtake).

## Phase 4B: neutralisation (yellow, VSC, safety car, red flag)

**Built.**
- `race/Neutralisation.ts` (owned by `RaceControl.flags`, deterministic, stepped after every sim step with the
  step's `SimEvent`s). Track states `green`, `vsc`, `vscEnding`, `sc`, `scIn`, `red`, `suspended`. Marshal sectors
  start at the marshal posts of the dressing (`Scenery.posts`; a post every 200 m without them).
- Incidents: a car stopped on the track (under 3 m/s for 1 s), a heavy wall hit (impact 20+), a car off the
  track, or `?incident=<lap m>@<s>&type=yellow|vsc|sc|red`. Response: yellow in the sector and the one before
  (double yellow when the car is on the track), escalated to VSC when the car stays stopped (5 s), to SC for a
  stopped car where the road is narrow (under 10 m) or an impact of 35+, red at 55+. Yellows cap the speed to
  0.85 (double 0.6) of the racing line 120 m before the sector.
- No passing under yellow, VSC, SC or red: a pass not given back within 3 s costs 5 s (yellow) or 10 s
  (VSC/SC). Taking back a place just lost is no offence. Overtake Mode is stripped from the input, and
  `sim.aids.overtake` and `sim.aids.straight` are off until green (`RaceNeutral.holdAids`).
- VSC: a delta reference per car (0.62 of the speed profile); the HUD shows the delta. At least 12 s, then
  `VSC BİTİR` for 10 s, then green.
- Safety car (`race/SafetyCar.ts`, model `models/safetyCar.ts`, invented marque "Qaya", white with a teal and
  amber stripe, amber/green light bar): leaves the pit lane in front of the leader, the field queues (22 m gap,
  delta 0.62 until in the queue), lapped cars unlap, pit stops allowed. `SC PİTƏ GİRİR` when the queue is formed
  (or after 150 s); green at the next line crossing once the SC is in the pit lane.
- Red flag: every car is taken into the pit lane (`ai/NeutralDriver.ts`) and queues in race order in the fast
  lane; then `DAYANDIRILIB` for 15 s with a free tyre change; resumption behind the SC (rolling restart).
- Render: `render/MarshalLayer.ts` (post light panels yellow/green/red, flag marshals waving yellow, green when
  cleared). HUD: flag box in `SessionInfo` (`İKİQAT SARI`, `VSC`, `VSC BİTİR`, `SC TREKDƏ`, `SC PİTƏ GİRİR`,
  `QIRMIZI BAYRAQ`, `DAYANDIRILIB`) with the delta. Race-control and engineer lines in `ui/radio.ts`.
- AI: speed cap from the rules, extra 9 m in the SC queue, no new pass under no-pass rules, a car alongside
  ahead is followed, a place taken is given back (`DriverRules` in `ai/RaceDriver.ts`).

**Probe** (`TYPE=sc|vsc|red AT=2600 TIME=150 CARS=10 LAPS=5 npx vitest run --config tools/ai/vitest.config.ts
tools/ai/neutral.test.ts`, aids on):

| | Neutral from | Green | Hits over 2 m/s | Order kept | Penalties |
|---|---|---|---|---|---|
| VSC | 157 s | 187 s | 0 | yes | 0 |
| SC | 157 s | 504 s | 0 | yes | 0 |
| Red | 157 s (suspended 356 s) | 563 s | 0 | yes | 0 |

Before the give-back fix, two cars running side by side in the SC queue swapped places for laps and drew 11
penalties in one run; now none.

**Open.** Restart after a red flag is rolling behind the SC, not a standing start from the grid. The SC can wait
up to a lap in the garage until the leader nears the pit exit. No red flag in the marshals' hands (light panels
only). The player can drive through the safety car (it is not a sim car; passing it is penalised). The result
screen shows the new penalty reasons as the generic stewards' line. `TimingTower` has no SC/VSC marker.
