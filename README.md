<div align="center">

<img src="public/favicon.svg" width="72" alt="">

# Baku Circuit

**Voxel pixel-art formula racing on the real Baku City Circuit.**

### [🏁 Play in the browser: bakucircuit.vercel.app](https://bakucircuit.vercel.app)

[![Gameplay highlights](docs/media/gameplay.gif)](docs/media/gameplay.mp4)

**[▶ Full gameplay video, 2 min with sound](docs/media/gameplay.mp4)**

</div>

## What's in it

|                  |                                                                                                        |
| ---------------- | ------------------------------------------------------------------------------------------------------ |
| **Track**        | Baku City Circuit from OpenStreetMap and SRTM: 5.96 km, Old City walls, Government House, Flame Towers |
| **Field**        | 20 cars, 10 invented teams with original liveries and sponsors                                         |
| **Weekend**      | practice, qualifying (short or knockout), sprint, Grand Prix, 6-round championship                     |
| **Race**         | formation lap, start lights, track limits, penalties, timing tower, team radio                         |
| **Strategy**     | soft, medium and hard tyres with wear and temperature, pit stops, two-compound rule                    |
| **2026 rules**   | Straight Mode (active aero), battery energy, Overtake Mode                                             |
| **Race control** | yellow flags, VSC, Safety Car, red flag with standing restart                                          |
| **Replays**      | deterministic, 0.5x to 4x, follow any car, free camera                                                 |

Everything is drawn from voxel models built in code: no photos, no real teams, drivers or brands.

## Screenshots

<table>
  <tr>
    <td><img src="docs/screenshots/p3-title.png" alt="Title screen"></td>
    <td><img src="docs/screenshots/p3-race-pack.png" alt="20 cars into turn 1"></td>
    <td><img src="docs/screenshots/p3-pit-stop.png" alt="Pit stop"></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/p3-safety-car.png" alt="Safety Car"></td>
    <td><img src="docs/screenshots/p3-replay.png" alt="Replay viewer"></td>
    <td><img src="docs/screenshots/p3-standings.png" alt="Championship standings"></td>
  </tr>
</table>

## Play

```bash
npm install
npm run dev
```

Open the printed URL. Keyboard and gamepad both work.

| Action                 | Keyboard        | Gamepad    |
| ---------------------- | --------------- | ---------- |
| Throttle / brake       | ↑ W / ↓ S Space | RT / LT    |
| Steer                  | ← → A D         | left stick |
| Overtake Mode (hold)   | O               | B          |
| Box this lap / limiter | P / L           |            |
| Skip formation lap     | F               |            |
| Pause / sound          | Esc / M         | Start      |

## Develop

```bash
npm run typecheck && npm run lint && npm test && npm run build
npm run shots      # headless screenshots into docs/screenshots
```

Vite, TypeScript (strict), Canvas 2D, Vitest. The simulation is deterministic at 120 Hz and input-driven, ready
for multiplayer later. How to work on it: [`CLAUDE.md`](CLAUDE.md). Release notes and known gaps:
[`docs/reports/release.md`](docs/reports/release.md).

## Credits

Map data © OpenStreetMap contributors (ODbL). Elevation: NASA SRTM (public domain).
Racing line cross-check: [bacinger/f1-circuits](https://github.com/bacinger/f1-circuits) (MIT).
