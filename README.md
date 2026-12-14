# Pixel Grand Prix

Pixel-art formula racing game. First track: Baku City Circuit, built from OpenStreetMap data.

```bash
npm install
npm run dev        # map view of Baku: drag to pan, wheel to zoom
npm test
npm run shots      # headless screenshots into docs/screenshots (first time: npx playwright install chromium)
```

Current state: data pipeline and a top-down debug map. Racing comes next, see `CLAUDE.md`.

Map data © OpenStreetMap contributors (ODbL). Base racing line from
[bacinger/f1-circuits](https://github.com/bacinger/f1-circuits) (MIT).
