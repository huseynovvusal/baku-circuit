# Broadcast and Baku look: references, tokens, gaps

Research pass, 2026-12-15. Goal: HUD, icons and world art closer to a real F1 world feed and the real Baku
weekend, without real F1, team, sponsor or driver names, logos, liveries or the proprietary F1 typeface.

Local reference images (not committed, git-ignored): `docs/research/refs-ui/` (25 files). Baku photos are from
Wikimedia Commons (CC BY / CC BY-SA, photos of real sponsors are reference only). `tv-*` files are press images of
the FOM graphics package, private reference only.

## (a) Reference findings

### Baku track-side (photos in refs-ui, Commons categories "2026 Azerbaijan Grand Prix", "2018 ...", "2016 European GP")

| Element | What the photos show | Colour (eyeballed) |
|---|---|---|
| Walls | Concrete blocks fully wrapped by ad boards, about 1.1 m high. One sponsor runs a long stretch (10 to 30 boards) on its own field colour, then the next sponsor. Thin event-purple bands between boards (`baku-2026-wall-sponsor-blocks-fence-banners.jpg`). Castle walls: dark navy boards with a white wordmark (`baku-2026-castle-section-wall-marshal-post.jpg`). | fields: red `#c8202f`, royal blue `#0a3d8f`, black `#111216`, navy `#1b2240`; separator purple `#382c47` (sampled) |
| Debris fence | Galvanised posts about every 2.5 to 3 m, top 3.5 to 4 m, top section cranked over the track. Vertical sponsor banners hang on posts every 15 to 20 m. Behind spectator areas a dark purple or magenta scrim covers the lower 1.5 m. | mesh `#a7acb2`, posts `#8d939a`, scrim `#3a2f52`, 2026 spectator mesh magenta `#b0357e` |
| Kerbs | Mostly flat painted red/white stripes about 1 m long, 1 to 1.5 m wide; some corners add a raised red wedge at the end (`baku-2026-flat-red-white-kerb-lane-marks.jpg`). Castle T8 kerb removed in 2021 (Speedcafe). | red `#d22a2a`, white `#f2f0ea` |
| Painted surfaces | Green paint on run-off beside kerbs and on the inside of the castle corner (`baku-2018-kerb-with-green-runoff-paint.jpg`, castle photo). Red/white hatched boxes on the big Azneft square run-off (T15/T16). | green `#2f7d55`, hatch red `#c8202f` |
| Road | City lane dashes stay on the track in most of the lap (`baku-2026-wall-sponsor...`, `...lane-marks`). Asphalt reads mid grey in sun, darker in the castle. | asphalt `#5c5e62`, shade `#3e4046`, dashes `#e6e6e0` |
| Lamps | Classic boulevard and Old City lamps: dark fluted pole with two white globe lamps (`baku-2026-trackside-screen...`, `...lane-marks`). | pole `#2a2b2e`, globe `#f4f1e6` |
| Grandstands | Open steel scaffold stands with pastel seats (pink, mint, sky blue, white). Absheron stand on the main straight is the only covered one (motorsporttickets). Stand fronts wrapped in event graphics (red/purple triangles). | seats `#f2a7c3` `#9ed9c0` `#9cc8ec` `#f4f4f4`, wrap `#c8202f` `#3b2a5a` |
| Big screens | Truss-framed LED screen with a black timing column on the left (pos, code, gap) and the TV picture on the right (`baku-2026-trackside-screen-and-stand-wall.jpg`). | truss `#c9ccd0` |
| Start / pit | Purple sponsor banner over the straight, start-light pods hang under a separate black gantry with a clock board. Pit building: long two-storey temporary block, garages below, roofed hospitality deck above, yellow logistics boards along the front, white canopy roof. Blue glass high-rise behind T1 (`baku-2026-pit-building-start-blue-glass-tower.jpg`). | gantry banner `#3b2a5a`, pit boards `#ffcc00`, glass `#2f6fd0` |
| Castle (T8 to T12) | 7.6 m wide, stone towers of the Old City wall on one side, 4 to 5 storey stone buildings with balconies on the other, marshal post = small roofed cabin on the fence with an LED panel and a distance board ("10.0"). | Old City stone `#b8a585`, joints `#8c7b60`, building stone `#cdbf9f` |
| Landmarks | Maiden Tower beside the western straight, Four Seasons hotel (cream stone, teal copper roofs) at T15/T16, Flame Towers on the hill (blue glass), Government House loop. | teal roof `#5e9c8c`, Flame glass `#3f6f9e` |

Sources: Speedcafe "Ten track changes made to Baku street circuit"; Geobrugg Baku project page (1 km mobile debris
fence on concrete barriers, 2024); bakucitycircuit.com news/97 (walls at T1, 2, 3, 5, 8, 15 moved back);
Wikipedia "Baku City Circuit" (7.6 m castle section, 2.2 km Neftchilar Avenue run); motorsporttickets.com Baku
grandstand guide (Azneft T16, Absheron covered on the main straight, Mugham T18, Icherisheher castle).
- https://speedcafe.com/ten-track-changes-made-to-baku-street-circuit/
- https://www.geobrugg.com/en/Baku-City-Circuit-207772.html
- https://www.bakucitycircuit.com/en/news/97
- https://en.wikipedia.org/wiki/Baku_City_Circuit
- https://motorsporttickets.com/blog/baku-grand-prix-grandstand-guide
- https://commons.wikimedia.org/wiki/Category:2026_Azerbaijan_Grand_Prix

### F1 world feed graphics (2022 package, simplified 2023, tweaked 2026)

- Timing tower (`tv-2022-timing-tower-battle.png`, `tv-2022-tower-states-...jpg`): one rounded dark glass column on
  the left, about 12 % of screen width, top at about 4 % of height. Header: series mark + session word ("RACE"),
  then "LAP 9/57" (lap number bold). Rows about 3.6 % of screen height, no row lines, no stripes. Per row: position
  (small, regular), team logo glyph, three-letter code (bold caps), gap right-aligned in italic, one coloured
  compound letter at the right edge. "OUT" rows dimmed. Player or focused car gets a white row.
- Tower states: the whole tower border and header change colour: SAFETY CAR yellow with black text, RED FLAG red,
  GREEN FLAG / TRACK CLEAR green, ENDING (SC in this lap) yellow. Race winner and fastest lap insert a portrait
  card inside the tower top (fastest lap purple banner with the time).
- Battle insert: "BATTLE FOR 1st" red caption, the two cars as white rows with a team-colour logo box, the gap
  between them big (about 2x row height) in italic.
- Gap format: race shows interval or gap to leader with three decimals until 2025; the 2026 world feed switched
  to one decimal (truncated, fans disliked it, GPFans). Quali keeps three decimals.
- Lap time cards (`tv-2022-quali-lap-time-cards.png`): white name bar with a faint diagonal hatch (position, team
  logo box, SURNAME bold italic caps, tyre letter in a dark square), dark body with a big italic time, a thin
  three-part sector line under it labelled S1 / S2 / SECTOR 3 and coloured purple / green / yellow.
- Halo telemetry (`tv-2022-halo-telemetry-drs.png`, `tv-2018-halo-graphic-baku-onboard.jpg`): speed big in green,
  km/h and mph, gear, RPM arc, throttle green and brake red as diagonal-hatched bars, a green shield badge
  "DRS ACTIVE", and the local running order (3 rows) on the right arc. 2026: battery state of charge graphic shown
  early in the season, then dropped (Autosport, Motorsport Week).
- Pit stop (`tv-2022-pit-stop-cards.jpg`): right-hand "PIT LANE" list, each stop time in big digits in a coloured
  box (green fastest, yellow others).
- Starting grid full screen (`tv-2022-starting-grid-fullscreen.jpg`): two-column staggered grid, P1/P2 large.
- Typeface: custom "Formula1" family by Marc Rouault (2018 rebrand), self-hosted, not public. Do not use or copy.
- Motion (observed): rows slide on position change, cards wipe in from the tower edge, state colour cross-fades,
  numbers tick.
- 2026 terms: Overtake Mode replaces DRS (within 1 s at the detection point), Boost is driver-called ERS
  deployment (ESPN, Sky).

Sources:
- https://www.autosport.com/f1/news/first-look-at-f1s-fresher-new-tv-graphics-for-2022-season/9098634/
- https://www.autosport.com/f1/news/ai-replays-and-more-augmented-reality-whats-new-for-f1s-tv-coverage-in-2023/10439342/
- https://www.autosport.com/f1/news/why-the-halo-is-at-the-centre-of-f1s-tv-push-5110795/5110795/
- https://www.racefans.net/?p=478947 (2022 comparison of series graphics, source of the `tv-2022-*.png` files)
- https://www.gpfans.com/en/f1-news/1078428/f1-2026-tv-broadcast-new-timing-tower-graphic/
- https://www.autosport.com/f1/news/no-more-battery-info-on-f1-tv-graphics-fans-dont-care-about-that-f1-boss-responds/10842992/
- https://www.espn.com/f1/story/_/id/47333501/
- https://www.creativebloq.com/news/formula-1-ditches-its-negative-space-logo (F1 typefaces by Marc Rouault)

## (b) Design token proposal

HUD sizes are in `em` of `#race-hud` (`clamp(11px, 1.6vh, 18px)`, so 1 em = 17 to 18 px on a desktop window).
World sizes are game pixels (16 px per metre).

### Colour

| Token | Value | Use |
|---|---|---|
| `--panel` | `rgba(12, 13, 19, 0.88)` + top-down gradient to `rgba(20, 22, 31, 0.9)` | tower, cards |
| `--panel-head` | `#050507` | header bars |
| `--line` | `rgba(255,255,255,0.07)` | only between sections, never between rows |
| `--text` / `--dim` / `--mute` | `#ffffff` / `#a6a8b4` / `#6c6f7c` | |
| `--row-focus` | `#ffffff` bg, `#0b0b10` text | player row, name bars |
| `--purple` / `--green` / `--yellow` | `#a347ff` / `#12d26b` / `#ffd21f` | best overall / personal best / slower (keep) |
| `--flag-green` / `--flag-yellow` / `--flag-red` / `--flag-blue` | `#12d26b` / `#ffd21f` / `#e2231a` / `#1e88ff` | tower state frame and banner |
| `--sc` | `#ffcc00` bg, `#000` text | SC, VSC, ENDING banners |
| tyres S / M / H / I / W | `#da291c` / `#ffd12e` / `#f0f0ec` / `#43b02a` / `#0067ad` | letter and ring (community values, as used by FastF1 plots; tune for contrast) |
| `--energy` | `#4fd2ff` (keep) | battery |
| `--overtake` / `--boost` | `#19e07a` / `#ff9a1f` (keep orange) | badges when active |
| `--throttle` / `--brake` | `#19e07a` / `#ff2b2b` | hatched bars |
| event accent | `#3b2a5a` (Baku night purple), `#c2187a` (magenta) | invented event brand, replaces F1-like red `#d81e28` in menus |
| flag stripes | `#00b5e2` `#ef3340` `#509e2f` (keep) | AZ mark |

### Type

- Family: keep **Saira** (SIL OFL 1.1, Omnibus-Type, already in `assets/fonts/saira/`), but ship the variable file
  with both axes (`wdth` 50 to 125, `wght` 100 to 900) plus the italic file. Ə/ə present (checked on the
  Google Fonts subset service). One family, one licence.
- Fallback / alternative: **Barlow Condensed** (SIL OFL 1.1, has real italics, Ə/ə present).
- Rejected: Titillium Web and Rajdhani (both OFL but no Ə/ə glyph), Formula1 (proprietary).
- Stack: `'Saira', 'Barlow Condensed', 'Arial Narrow', sans-serif`; always `font-variant-numeric: tabular-nums`.

| Role | Stretch | Weight | Style | Size | Tracking |
|---|---|---|---|---|---|
| Three-letter code | 87.5 % | 700 | normal | 1.0 em | 0.02 em |
| Position number | 87.5 % | 500 | normal | 0.9 em | 0 |
| Gap / interval | 75 % | 600 | italic | 0.95 em | 0 |
| Big time (lap card) | 87.5 % | 700 | italic | 1.9 em | -0.01 em |
| Header words (LAP, RACE) | 100 % | 800 | normal | 0.8 em | 0.06 em (now 0.14 to 0.16 em, too wide) |
| Labels (S1, km/h) | 100 % | 600 | normal | 0.6 em | 0.08 em, caps |
| Full names (cards) | 87.5 % | 500 first, 800 SURNAME caps | italic surname | 1.2 em | 0.01 em |

### Spacing and shape

- Edge gap 1.5 em (keep). Tower width 11 em (now 13.4 em). Row height 1.75 em (now 1.95 em).
- Panel radius 0.45 em on the whole tower or card, 2 px (0.12 em) frame in the state colour, no per-row borders.
- Badges and tyre squares 0.15 em radius; tyre ring 1.1 em diameter, ring 0.16 em.
- Name bars: white with a 45 degree hatch at 6 % black, 0.3 em stripes.
- No slants on panels (2022+ look is rounded). Keep one slant only on hatch textures and throttle/brake bars.

### Motion

| What | Duration | Easing |
|---|---|---|
| Row position swap | 0.45 s | `cubic-bezier(0.25, 0.8, 0.25, 1)` (keep curve) |
| Card in (wipe from the tower edge, clip-path) | 0.35 s | `cubic-bezier(0.3, 0.7, 0.2, 1)` |
| Card out | 0.25 s | ease-in |
| Tower state colour cross-fade | 0.3 s | linear |
| Gap / time change flash | 0.6 s background fade (keep) | |
| Number ticker (pit timer) | 10 Hz text update, no tween | |
| Battle insert open | 0.4 s height grow, rows below slide | same as swap |

### World art (game pixels, 16 px per metre)

- Kerb stripe 16 px long, kerb 16 to 24 px wide; raised end wedge 32 px long.
- Wall board 32 to 40 px long, 18 px high, 2 px purple separator; same sponsor for 10 to 30 boards.
- Fence post every 40 to 48 px, top at 56 to 64 px, cranked top 8 px over the track; vertical banner 12 x 40 px
  every 240 to 320 px; scrim the lower 24 px at stands.
- Lamp: pole 1 voxel, two globes 3 voxels across at 4.5 m.

## (c) Gaps: current game vs reference

Compared with `docs/screenshots/p3-*.png` (HUD) and `p1-*`, `p2-*` (world). Already close to broadcast: dark glass,
team colour stripe, purple/green/yellow sectors, fastest-lap card, start-light pods, podium card, sponsor walls,
debris fence, red/white kerbs, lane dashes.

### HUD / UI

| P | Gap | Reference | Files |
|---|---|---|---|
| P1 | Flag state lives in a small top-right box (SessionInfo); SC/VSC/red barely change the screen. Real: the whole tower frame and header turn yellow/red/green with a banner inside the tower. | tower states | `src/ui/TimingTower.ts`, `src/ui/SessionInfo.ts`, `src/ui/style.css`, `src/ui/flags.css` |
| P1 | Tower rows are busy: tyre ring + laps-on-tyre column + mini-sector bars under every row + tight 13.4 em width with wide letters. Real row: pos, team mark, code, italic gap, one coloured tyre letter. Move mini-sectors to the lap card, laps-on-tyre to a toggle mode (G key cycle). | tower | `src/ui/TimingTower.ts`, `src/ui/style.css`, `src/ui/tyres.css` |
| P1 | Typography: Saira at normal width, weight 900 headers with 0.14 to 0.16 em tracking read "game menu". Use Saira wdth 75 to 87.5 %, italic numbers, tight tracking (tokens above). | all `tv-*` | `src/ui/style.css`, `assets/fonts/saira/`, every `src/ui/*.css` |
| P1 | Bottom-right is four stacked boxes (tyre panel, driver bar, round dial with brake/throttle, energy, plus a separate G-meter box). Real: one flat lower-third. Merge into one driver bar: pos box, team stripe, name, italic speed + gear, hatched throttle/brake bars, RPM LED strip, battery bar, Overtake/Boost badges; G-meter only in a telemetry mode. | halo telemetry | `src/ui/Telemetry.ts`, `src/ui/EnergyPanel.ts`, `src/ui/TyrePanel.ts`, `src/ui/Hud.ts`, `src/ui/style.css`, `src/ui/energy.css` |
| P2 | Lap counter twice (tower "DÖVRƏ 1/6" and top-right "BAKI DÖVRƏ 1/6"); tower header "QRAN PRİ" carries no information. Header: AZ mark + "YARIŞ", then "DÖVRƏ 9/51"; drop the top-right box once flags are in the tower. | tower header | `src/ui/TimingTower.ts`, `src/ui/SessionInfo.ts`, `src/ui/SessionHud.ts` |
| P2 | No battle graphic. Add "DÖYÜŞ: N-Cİ YER" insert when two cars are within 1.0 s for 2+ laps (fits the 2026 Overtake Mode 1 s rule). | battle | `src/ui/TimingTower.ts`, `src/ui/RaceBoard.ts`, `src/ui/style.css` |
| P2 | Lap card: black header + small time. Real: white hatched name bar (pos, team mark, SURNAME, tyre letter), big italic time, labelled 3-part sector line. Quali: second card with the target time and the driver to beat. | lap time cards | `src/ui/Hud.ts`, `src/ui/SessionHud.ts`, `src/ui/style.css`, `src/ui/session.css` |
| P2 | Overtake / Boost shown as text pills ("DÜZ REJİM", "ÖTMƏ"). Use a shield badge like the DRS one: outline when armed, solid green when active, with a short pulse. | halo DRS badge | `src/ui/EnergyPanel.ts`, `src/ui/energy.css` |
| P3 | Panel shape: top-only 0.25 em radius, no state frame, rows separated by lines. Use 0.45 em radius, 2 px state frame, no row lines, subtle vertical gradient. | tower | `src/ui/style.css`, `src/ui/broadcast.css` |
| P3 | Pit stop card: show stationary time in a coloured box (green if best of race), add a short "PİT ZOLAĞI" list of the last 3 stops. | pit cards | `src/ui/PitHud.ts`, `src/ui/pit.css` |
| P3 | Menus use an F1-like red accent `#d81e28`. Switch to the invented event purple/magenta so the game reads as its own event. | n/a | `src/ui/shell.css`, `src/ui/season.css` |
| P3 | Optional 1-decimal race gaps (2026 world feed). Keep 3 decimals as default; fans disliked the change. | GPFans | `src/ui/format.ts` |
| P3 | Minimap: no codes. Add 3-letter tags for the player and the cars right around them; leader dot ringed white. | track map graphic | `src/ui/Minimap.ts` |

### Icons

| P | Gap | Files |
|---|---|---|
| P2 | Team identity in the tower is only a colour bar. Use the invented team emblems (`src/brands/emblems.ts`) as 1 em glyphs, like the real logo column. | `src/ui/TimingTower.ts`, `src/brands/emblems.ts` |
| P2 | Flag pictograms for the tower banner: waving yellow, double yellow, SC board, VSC, red, chequered, blue. One 1 em SVG set. | `src/ui/flags.css`, new `src/ui/icons.ts` |
| P3 | Tyre ring: single line ring. Make it a 2-tone ring (compound colour outer, dark inner, letter in compound colour) and add I/W colours for later weather. | `src/ui/tyres.css`, `src/ui/TyrePanel.ts` |
| P3 | Hatched throttle/brake bar texture and RPM LED strip as reusable CSS classes. | `src/ui/style.css` |

### World art (track-side, buildings, cars)

| P | Gap | Reference | Files |
|---|---|---|---|
| P2 | Walls look uniform dark navy with one repeated wordmark. Real: long same-sponsor runs on different field colours (red, royal blue, black, navy) with thin purple separators; castle stays navy. | `baku-2026-wall-sponsor-blocks...` | `src/world/dressing/barriers.ts`, `src/models/barriers.ts`, `src/brands/placement.ts` |
| P2 | Painted run-off is light blue in the game (p3-safety-car). Photos show green paint beside kerbs and in the castle inside corner, red/white hatch boxes on the Azneft run-off. Verify per corner, then switch the default to green. | `baku-2018-kerb-with-green-runoff-paint`, castle, Azneft | `src/world/ground/trackPaint.ts`, `src/world/ground/kinds.ts` |
| P2 | Pit building is a row of white tents with red tops. Real: one continuous two-storey block, garages below, roofed deck above, yellow boards on the front, white canopy roof; it frames every start shot. | `baku-2026-pit-building-start...`, `baku-2016-pit-straight-paddock-club` | `src/models/paddock.ts`, `src/world/dressing/pit.ts` |
| P2 | Liveries read noisy at play zoom (many small white glyph decals). Real cars: 2 to 3 big colour blocks, few large marks, more matte black carbon. 2026 rules also narrow the car to 1.9 m and the wheelbase to 3.4 m (secondary sources, `[verify]`). | refs with cars | `src/models/car/liveries.ts`, car decals, `src/models/formulaCar.ts` |
| P3 | Debris fence has no scrim and no hanging banners. Add the dark purple / magenta scrim at stands and vertical banners every 15 to 20 m. | `baku-2026-debris-fence-spectator-scrim` | `src/models/barriers.ts`, `src/world/dressing/barriers.ts` |
| P3 | Street lamps are black lanterns. Baku boulevard and Old City lamps carry two white globes. | `...lane-marks`, `...trackside-screen` | `src/models/streetFurniture.ts` |
| P3 | Grandstand seats and fronts: add pastel seat colours and event-wrap fronts; Absheron stand on the main straight gets a roof. | `baku-2019-four-seasons-grandstand` | `src/models/grandstand.ts`, `src/world/dressing/stands.ts` |
| P3 | Start gantry: add a purple event banner over the straight ahead of the light gantry and a clock board on the light gantry. | `baku-2026-race-start-gantry` | `src/world/dressing/lap.ts`, `src/models/truss.ts` |
| P3 | Marshal posts: small roofed cabin on the fence with an LED light panel and a distance board. | castle photo | `src/world/dressing/officials.ts` |
| P3 | Check skins of the hero buildings: blue glass tower behind T1, Four Seasons teal roofs and domes, Flame Towers glass. | start, Azneft, Flame photos | `src/render/buildings/skins.ts`, `src/render/buildings/massing.ts` |
| P3 | Raised red wedge at the end of some kerbs (one 2 m piece) for kerb variety. | `...lane-marks` | `src/world/ground/trackPaint.ts` |

### Suggested order

1. Tokens + font file (P1 type), then tower rework with states (P1 x2), then the driver bar (P1).
2. Battle insert, lap card, badges, emblems in the tower (P2 HUD and icons).
3. Walls, run-off paint, pit building, liveries (P2 world), then the P3 list.
