# Baku City Circuit area: terrain, vegetation, street/race furniture and open geodata for a game map

## Elevation numbers along the circuit (relief from seafront up through the Old City)

### Takeaway
The circuit itself only spans about 26.8 m of elevation: its lowest point is about 24 m below sea level (seafront / Neftchilar Avenue side) and its high point is at Turn 13 (upper edge of the Old City / castle section). The upper city (Highland Park, Flame Towers) is above the track and not on it. No source gives per-turn elevations, so a DEM must be sampled to get a full profile.

### Cited Findings
- Baku City Circuit elevation change is 26.8 m. The high point is at Turn 13 and the lowest point is "some 24 metres below sea level". — [Formula1.com, Highs and lows](https://www.formula1.com/en/latest/article/highs-and-lows-which-f1-track-has-the-most-elevation-changes-.7I9JEcBw3R2AqXbnJ6hyvc)
- The bacinger GeoJSON gives the circuit a single `altitude` of -25 (metres), taken mainly from that F1 article and referenced to the start/finish point. — [bacinger/f1-circuits README](https://github.com/bacinger/f1-circuits); value checked in [az-2016.geojson raw file](https://raw.githubusercontent.com/bacinger/f1-circuits/master/circuits/az-2016.geojson)
- Baku's elevation is listed as -28 m (92 ft below sea level), "the lowest lying national capital in the world". — [Wikipedia: Baku](https://en.wikipedia.org/wiki/Baku)
- Caspian Sea level is now "less than 29 meters below sea level", its lowest recorded level, with a nearly 80 cm drop in four years and acceleration since 2020. — [Times of Central Asia](https://timesca.com/the-caspian-sea-hits-historic-low/)
- An Azerbaijani official said the level dropped 24 cm over four years (Sept 2025). This conflicts in magnitude with the ~80 cm figure above. — [Report.az](https://report.az/en/infrastructure/caspian-sea-level-drops-24-cm-over-past-four-years)
- Layout: 6.003 km, anti-clockwise, 20 turns. Starts by Azadliq Square, loops around Government House, runs west along a 1 km straight to the Palace of the Shirvanshahs and Maiden Tower, goes around the Old City, then a 2.2 km stretch along Neftchilar Avenue back to the start. There is a narrow 7.6 m uphill section near the Shirvanshahs Palace / Maiden Tower. Designed by Hermann Tilke. — [Wikipedia: Baku City Circuit](https://en.wikipedia.org/wiki/Baku_City_Circuit)
- Highland Park (Dagustu Park) "occupies an elevated hillside above central Baku", and the Flame Towers "rise immediately behind the park". — [GPSmyCity](https://www.gpsmycity.com/attractions/dagustu-park-(upland-park)-37315.html)
- The Baku Funicular is 455 m long and links a square on Neftchilar Avenue (Bahram Gur station) with Martyrs' Lane. No vertical rise is given. — [Wikipedia: Baku Funicular](https://en.wikipedia.org/wiki/Baku_Funicular)
- Flame Towers: tallest roof 182 m, Tower 1 165 m, Tower 2 161 m. LED facade with more than 10,000 luminaires shows animated flames and flag colours. — [Wikipedia: Flame Towers](https://en.wikipedia.org/wiki/Flame_Towers)

### Inferences
- From -24 m low and 26.8 m range, the Turn 13 high point would be about +3 m relative to sea level (roughly 27 m above the seafront). This is my arithmetic from the F1 figures, not a published number.
- Game relief model: flat strip along Neftchilar / Boulevard at about -24 to -28 m, a climb through the castle section (about Turns 8 to 12, the 7.6 m uphill), peak around Turn 13, then descent back toward the sea. Highland Park and Flame Towers sit on a ridge above and west of the track and can be backdrop scenery.
- Caspian water surface can be set at about -29 m, a few metres below the Boulevard promenade.
- The bacinger polyline has 86 points and measures about 5,986 m by my haversine calculation (official 6,003 m), so it is coarse and needs smoothing or re-tracing for a racing game.

### Gaps
- No per-corner elevation table was found. A DEM sample along the track could not be run: the elevation API (api.opentopodata.org) and Overpass API were blocked by this session's network settings.
- No published elevation for Highland Park, the Martyrs' Lane plateau or the funicular vertical rise was found.
- Exact current Caspian level (e.g. -29.x m BS datum) not confirmed. Sources conflict on the recent drop.

## Which tree and plant species, and where

### Takeaway
The Baku Boulevard Administration publishes an official greenery catalog of about 38 species including Eldar pine, stone pine, Mediterranean cypress, oriental plane, date palm, Chamaerops fan palm, European olive, holm oak, eucalyptus, pyramidal poplar, Himalayan cedar, magnolia, agave, cacti and baobabs. The catalog gives no counts or positions. Mulberry and oleander were not found in the catalog.

### Cited Findings
- Official Boulevard greenery catalog (bulvar.gov.az) lists, across its pages:
  - Page 1: Grandiflora magnolia, Eldarica pine (Eldar pine), common hornbeam, Nootka cypress, oriental thuja, Ligustrum vulgare (privet), baobabs, Chamaerops (fan palm), Fraxinus excelsior (ash), Taxus baccata (yew). — [Boulevard greenery p1](https://www.bulvar.gov.az/en/park/greenery)
  - Page 2: Vitex, European Cercis (Judas tree), Cupressus sempervirens (Mediterranean cypress), stone pine, oriental plane, date palm, Sophora japonica, eucalyptus, pyramidal poplar, Himalayan cedar. — [Boulevard greenery p2](https://www.bulvar.gov.az/en/park/greenery?page=2)
  - Page 3: common barberry, saguaro, Cycas palm, camellia, European olive, holm oak, Parrotia, Agave americana, Leyland cypress, Photinia. — [Boulevard greenery p3](https://www.bulvar.gov.az/en/park/greenery?page=3)
  - Page 4: Pittosporum tobira, Laurus (bay laurel), Arizona cypress, Cotoneaster, horse-chestnut, Opuntia, Echinocactus, Pyracantha angustifolia. — [Boulevard greenery p4](https://www.bulvar.gov.az/en/park/greenery?page=4)
  - Individual species pages exist, e.g. [European olive](https://www.bulvar.gov.az/en/park/greenery/maslina-evropeyskaya), [date palm](https://www.bulvar.gov.az/en/park/greenery/finik-palycatiy-ili-finik), [Agave americana](https://www.bulvar.gov.az/en/park/greenery/aqava-amerikanskaya).
- The Boulevard has more than 3,500 tree, shrub and flower species and over 56,000 exotic plants. Baobabs (one pair next to the Puppet Theatre dried out) and about 40 large cacti around the Park Bulvar mall are named locations. — [Meydan TV](https://www.meydan.tv/en/?p=181460)
- In 2010 about 3,000 bushes and 300 olive trees were brought for the National Park on Baku Boulevard. Two were claimed to be 150 years old, and an Italian specialist was to monitor adaptation. — [RFE/RL](https://www.rferl.org/a/Azerbaijans_Extravagant_Olive_Trees/1971187.html)
- Climate constraints: cold semi-arid (BSk), strong winds all year, Absheron is the most arid part of Azerbaijan (about 200 mm rain a year in text, 274 mm in the station table), and the khazri wind can reach 144 km/h and damage trees. — [Wikipedia: Baku](https://en.wikipedia.org/wiki/Baku)

### Inferences
- For a game palette: palms (date, Chamaerops, Cycas) and olives along the seafront/Boulevard straight, cypress columns and pines (Eldar, stone) as tall silhouettes, plane trees for shady avenues, cacti/agave beds near Park Bulvar, wind-trimmed lawns and flower beds between promenade paths.
- Old City (İçərişəhər) streets are narrow stone lanes, so tree cover there is likely sparse (no source, check imagery).

### Gaps
- No source gave species positions along specific turns or streets (Neftchilar, Government House, Old City walls). Mulberry, oleander and lawn/flower-bed species were not confirmed by any source checked.
- Catalog page numbering on bulvar.gov.az is inconsistent (page 4 reported itself as "first of four"), so the list may be incomplete or duplicated.

## Street furniture and race furniture

### Takeaway
Race furniture is temporary: concrete blocks with debris fences, TecPro and SAFER barriers at specific turns, grandstands along the seaside park. Only limited quantities are public.

### Cited Findings
- Geobrugg supplied about 1,000 m of mobile debris fence (mDF350-3, back-to-back) on concrete barriers with preinstalled panels on Neftchilar Avenue in 2024. — [Geobrugg project page](https://www.geobrugg.com/en/Baku-City-Circuit-207772.html)
- 2017 changes: run-off walls moved back at Turns 1, 2, 3, 5, 8, 15. TecPro improved at Turns 1, 3, 5, 7, 8, 15. SAFER barriers extended around the outside of Turns 13 and 19. — [Motorsport Week](https://www.motorsportweek.com/2017/06/21/15042)
- 2022 build: concrete safety blocks installed at night from the Bulbul Avenue / Khagani Street intersection along the track. Grandstands built along the National Seaside Park. Paddock installed from April 18. — [Baku City Circuit news](https://www.bakucitycircuit.com/news/construction-work-for-the-formula-1-azerbaijan-grand-prix-2022-commences)

### Inferences
- Modular assets needed: concrete block + debris fence panel, TecPro/tyre stacks at run-off corners, SAFER wall at T13/T19, grandstand modules facing the Boulevard straight.

### Gaps
- No source found on lamp post models, total barrier kilometres or grandstand seat counts.

## Exact URLs and licenses of usable track geodata (GeoJSON) and OSM status

### Takeaway
bacinger/f1-circuits (MIT) has a ready Baku LineString (`az-2016.geojson`). In OSM the circuit appears to be mapped as ordinary public streets, not as a raceway. No dedicated OSM circuit relation was found.

### Cited Findings
- Repo: https://github.com/bacinger/f1-circuits, License MIT, "Copyright (c) 2019-2025 Tomislav Bacinger". Data is unofficial and not endorsed by Formula One Licensing B.V. Initial geometry from a Google My Maps viewer. — [bacinger/f1-circuits](https://github.com/bacinger/f1-circuits)
- Baku file: https://github.com/bacinger/f1-circuits/blob/master/circuits/az-2016.geojson (raw: https://raw.githubusercontent.com/bacinger/f1-circuits/master/circuits/az-2016.geojson). Verified contents: FeatureCollection, one LineString with 86 coordinates, bbox [49.830927, 40.362541, 49.855189, 40.376148], properties `{id: "az-2016", Location: "Baku", Name: "Baku City Circuit", opened: 2016, firstgp: 2016, length: 6003, altitude: -25}`. Closed loop starting/ending at [49.853247, 40.372688]. — [raw file](https://raw.githubusercontent.com/bacinger/f1-circuits/master/circuits/az-2016.geojson)
- All circuits in one file: https://github.com/bacinger/f1-circuits/blob/master/f1-circuits.geojson. Points: f1-locations.geojson. — [bacinger/f1-circuits](https://github.com/bacinger/f1-circuits)
- A track-adjacent OSM way, Azərbaycan prospekti (way 1279671250), is tagged `highway=primary`, not raceway, and belongs to relations 17557006, 17557008 and 2438141 (likely bus routes, unconfirmed). — [OSM way 1279671250](https://www.openstreetmap.org/way/1279671250)
- OSM tagging: `highway=raceway` is the standard for race tracks with `sport=motor`. `type=circuit` relation is only a proposal "for mapping on-street circuits". Start/finish uses `raceway=start/finish/start-finish` nodes. — [OSM wiki: Tag:highway=raceway](https://wiki.openstreetmap.org/wiki/Tag:highway=raceway)

### Inferences
- Overpass examples to run at overpass-turbo.eu (bbox = s,w,n,e from the GeoJSON):
  - Check for a raceway/circuit: `[out:json];(way["highway"="raceway"](40.355,49.82,40.38,49.86);relation["type"="circuit"](40.355,49.82,40.38,49.86);relation["name"~"Baku City Circuit"];);out geom;`
  - Streets for the track mesh: `[out:json];way["highway"](40.355,49.82,40.38,49.86);out geom;`
  - Buildings with heights: `[out:json];(way["building"](40.355,49.82,40.38,49.86);relation["building"](40.355,49.82,40.38,49.86););out tags geom;` then read `height`, `building:levels`, `roof:shape`.
  - Trees: `node["natural"="tree"](40.355,49.82,40.38,49.86);out;` and `way["natural"="tree_row"](...)`, `way["leisure"="park"](...)`.
- OSM data is under ODbL 1.0 (known licence of OSM data, not verified in this session): attribution "© OpenStreetMap contributors" and share-alike for derived databases. A rendered game map is generally a "produced work" needing attribution only.
- Because OSM has street ways, a better track centreline can be built by snapping the bacinger polyline to OSM street geometry.

### Gaps
- Overpass API was blocked in this session, so it could not be confirmed whether any `highway=raceway` or circuit relation exists for Baku. Relation IDs for the circuit: none found.
- ODbL terms were not fetched from a primary page in this session.

## How to fetch elevation and building footprints/heights for the area

### Takeaway
Use Copernicus GLO-30 (free, AWS S3, a surface model) or SRTM for relief. Use OSM buildings (tags `height`/`building:levels`) plus Microsoft Global ML Building Footprints (CDLA Permissive 2.0, some heights) for buildings.

### Cited Findings
- Copernicus DEM: free under the Copernicus licence. GLO-30 at `s3://copernicus-dem-30m/`, GLO-90 at `s3://copernicus-dem-90m/` (eu-central-1, `--no-sign-request`). Cloud Optimized GeoTIFF from the 2021 release. It is a DSM including buildings and vegetation. Some country tiles are not publicly released (a spreadsheet lists them). Ocean tiles are missing (treat as zero). — [AWS Open Data Registry](https://registry.opendata.aws/copernicus-dem/)
- Licence PDF: https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf. Also in Google Earth Engine as COPERNICUS/DEM/GLO30. — [Copernicus licence](https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf); [Earth Engine catalog](https://developers.google.com/earth-engine/datasets/catalog/COPERNICUS_DEM_GLO30)
- Microsoft Global ML Building Footprints: licence CDLA Permissive 2.0. Per-country/quadkey download via `dataset-links.csv` (current copy at bfppub.blob.core.windows.net/$web/2026-08-13/dataset-links.csv). Line-delimited GeoJSON, gzipped, EPSG:4326. Some buildings have height in metres, others -1. — [microsoft/GlobalMLBuildingFootprints](https://github.com/microsoft/GlobalMLBuildingFootprints)

### Inferences
- Pipeline: (1) fetch GLO-30 tile N40_00_E049_00 (naming inferred, check readme) and clip to bbox, (2) since GLO-30 is a DSM, smooth or mask buildings to get ground relief, (3) drape the track and streets, (4) extrude OSM/Microsoft footprints by height or `building:levels x ~3 m`, (5) treat sea as a flat plane at about -29 m.
- DEM vertical accuracy (metres) is close to the circuit's 27 m total range, so terrain should be smoothed and anchored to known points (-24 m low, Turn 13 high).
- Satellite imagery (Google/Bing/Maxar) is usually not licensed for redistribution in a game. Sentinel-2 (Copernicus, free) is low resolution (10 m). This is general knowledge not verified in this session.

### Gaps
- Not confirmed whether Azerbaijan tiles are in the non-released GLO-30 list (spreadsheet not read). SRTM and OpenTopography terms not fetched.
- Microsoft footprint coverage and height coverage for Azerbaijan not confirmed. Google Open Buildings and Overture Maps buildings coverage for Baku not checked.
