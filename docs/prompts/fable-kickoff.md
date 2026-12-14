# Kickoff prompt for Claude Fable (Claude Code)

Paste everything below the line into a new Claude Code session on this repo.

---

You are taking over **Pixel Grand Prix** (this repo). Read `CLAUDE.md` first and follow it: it holds every decision made so far, the folder layout, the geo pipeline and the known data gaps. Then read `docs/research/baku-city-circuit.md` and the notes next to it.

## Goal
A pixel-art (voxel sprite-stack) formula racing game in Vite + TypeScript. First track is the real Baku City Circuit, built from the OSM data already in `assets/tracks/baku/`. Same look and mechanics as the Dustline Rally engine, but with open-wheel cars, closed laps and AI opponents. Fictional Azerbaijani-style teams and drivers, no real F1 brands.

## How I want you to work
1. **Think deeply and research before you build.** For each phase, start with an analysis report: what exists, what the legacy engine does, options with trade-offs, your plan, and risks. Look things up when it helps (sprite-stack rendering, top-down car physics with slip angles, racing-line AI, Baku landmarks for reference). Wait for my OK on the plan of Phase 1. After that, continue phase by phase and only stop for real decisions.
2. **Show me the game as you go.** Set up a headless screenshot script early (Playwright + `vite preview` or the dev server, save PNGs to `docs/screenshots/<phase>-<short-name>.png`). After every visible change, take screenshots and send them to me in the chat with one line on what changed. Look at each screenshot yourself before sending it, and fix what looks wrong. Include a short GIF or frame strip when motion matters (driving, AI, camera).
3. **Clean code.** Small modules, strict types, no `any`, no non-null assertions, pure logic separated from rendering so it can be unit tested. Tests for physics, lap timing, track math and AI decisions.
4. **Verify before saying done:** `npm run typecheck && npm run lint && npm test && npm run build`, plus screenshots.
5. **Commit in small steps** with clear messages and push to `main` (or a branch per phase if a change is risky).
6. Talk to me in Azerbaijani, short and direct. Tables and bullets. No em dashes, no marketing tone.

## Phases
| # | Phase | Done when |
|---|---|---|
| 0 | Read repo, research, analysis report, screenshot tooling | Report sent, first screenshot of the current map view |
| 1 | Port the Dustline Rally engine from `legacy/` into TS modules | One rally stage drives exactly like the original, screenshots side by side |
| 2 | Baku in the voxel renderer | Drive a full lap of Baku: walls, kerbs, buildings from `world.json`, trees, sea, Maiden Tower, Old City walls, Government House, Flame Towers on the skyline |
| 3 | Formula car and racing | Open-wheel voxel car, high grip and downforce feel, lap timing, sector times, start lights, pit lane |
| 4 | AI opponents | 10+ AI cars follow the racing line, brake for corners, overtake, collide fairly |
| 5 | Depth | Qualifying, tyre wear, pit stops, fictional teams and drivers, more tracks |

## Known problems to solve along the way
- `legacy/` is empty: ask me for the Dustline Rally HTML file before Phase 1.
- Lap is ~5945 m vs official 6003 m. Detector finds 16 corners, official count is 20. Fix the geometry against the OSM street lines, then name corners T1 to T20 correctly.
- No elevation per corner. Build a smooth profile from known points (seafront about -24 m, highest at T13, total change 26.8 m, climb T8 to T11) and show it visually, even if the game stays top-down.
- Track width is only known at the castle (7.6 m at T8/T9). Use ~12 m elsewhere, narrow the castle section.
- Credit "© OpenStreetMap contributors" in the game.

Start with Phase 0 now.
