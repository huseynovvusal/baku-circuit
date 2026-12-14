# Pixel Grand Prix

Pixel-art formula racing game. First track: Baku City Circuit, built from OpenStreetMap data.

```bash
npm install
npm run dev        # title screen, then the main menu (?scene=map for the flat debug map)
npm test
npm run shots      # headless screenshots into docs/screenshots (first time: npx playwright install chromium)
```

Current state: the full Baku lap with practice, qualifying and race sessions, AI opponents, pit stops,
tyres and race control (flags, safety car, red flag). See `docs/reports/release.md`; how to work on it: `CLAUDE.md`.

Map data © OpenStreetMap contributors (ODbL). Base racing line from
[bacinger/f1-circuits](https://github.com/bacinger/f1-circuits) (MIT).
