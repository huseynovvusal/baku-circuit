# Track-side props: catalogue for placement

All ids live in `src/models/propSpecs.ts` (`PROP_IDS`, `PROP_SPECS`). `PropCatalog.info(id)` gives size and
placement rules without building anything. Sizes in metres: length along model x, width along y, height.
Front of an aligned prop is +y. `faces`: track = front looks at the track, oncoming = front looks at the
cars coming towards it, none = any. Tiling props are exactly `length` long: lay one every `length` metres.
Detail: F = full (16 voxels per metre, 1 px per voxel, like the cars), C = coarse (8 per metre, 2 px).
Round props (trees, parasol, tower body) are drawn from the same side whatever way the camera turns.

## Barriers and track edge (all tile, faces track)

| id | size | detail | use |
|---|---|---|---|
| concreteBarrier / Short | 4 (2) x 0.625 x 1.0 | F | bare concrete block wall |
| fenceBarrier / Short | 4 (2) x 0.625 x 3.5 | F | block + debris fence (post every 2 m, top leans 0.5 m over track) |
| adBarrierYellow/Green/Navy/Maroon/Red/White | 4 x 0.625 x 3.5 | F | fence wall with banner on track face and top; one name per 4 m |
| plasticBarrier / Short | 4 (2) x 0.625 x 1.0 | F | red/white water blocks, run-offs, pit entry |
| tecproBarrier | 3 x 0.75 x 1.19 | F | red/blue foam blocks, ends of escape roads, outside of T1, T3, T15 |
| adBoard0-2 | 6 x 0.375 x 1.125 | F | low board behind run-off or in front of grandstands |
| hedge | 2 x 0.875 x 1.0 | C | clipped hedge, verges and parks |

Brand names (invented): ZƏFƏR yellow, CEYRAN green, QARTAL navy, GILAVAR maroon, ALOVNET red, TURAC white.

## Signs, officials, gantries

| id | size | detail | faces | use |
|---|---|---|---|---|
| brakeBoard200/150/100/50 | 1.5 x 0.25 x 2.5 | F | oncoming | before each heavy braking zone, outside of the corner |
| marshalPost (+Green/Yellow/Red) | 1.75 x 2 x 4 | F | oncoming | behind the fence every ~300 m, light panel lit when needed |
| marshal0 | 0.56 x 0.38 x 1.75 | F | track | standing marshal (orange) |
| marshal1 / marshal2 | 1.94 x 0.38 x 2.56 | F | track | marshal waving yellow / green flag |
| photographer | 0.56 x 0.88 x 1.75 | F | track | at holes in the fence, apexes of T1, T3, T8, T15 |
| crowd0 / crowd1 / crowd2 | 1.75 / 1.63 / 2.13 x 1 x 2.56 | F | track | 3, 5, 6 standing people, one with the national flag |
| streetLamp | 3 x 0.56 x 9.5 | F | none | boulevard and avenue lamp, two lanterns along model x |
| startGantry0..5 | 19.25 x 1 x 6.5 | C | oncoming | over the start line; N = lit pods |
| bannerGantryYellow/Navy/Maroon | 19.25 x 1 x 6.5 | C | oncoming | sponsor banner over straights |
| bigScreen | 9.25 x 2 x 9 | C | track | video wall on truss opposite grandstands |

## Paddock and spectator areas

| id | size | detail | use |
|---|---|---|---|
| grandstand / grandstandRoof | 20 x 10 x 6.6 (10) | C | main grandstand module, tiles along x, low edge to track |
| grandstandCrowd | 8 x 12 x 7.4 | C | full stand module, tiles |
| pitBuilding | 8 x 12 x 8.75 | C | one garage bay, tiles along the pit lane, door faces lane |
| tent | 5 x 5 x 5 | C | hospitality tent, open side +y |
| parasol | 3 x 3 x 2.75 | F | café parasol with table, fan zone, boulevard |

## Landmarks

| id | size | use |
|---|---|---|
| maidenTower | 26.6 x 16.5 x 29.5 | old one-piece tower (jumps ~100 px between baked angles) |
| maidenTowerBody | 17 x 17 x 29.5 | round body, place at `MAIDEN_TOWER_PARTS.body` |
| maidenTowerButtress | 12.9 x 5.9 x 29.5 | buttress, place at `MAIDEN_TOWER_PARTS.buttress` (x, y, angle) |
| cityWall / cityWallShort / cityWallTower | 8 / 4 / 7.6 long | Old City wall pieces |

## Trees (round, coarse; only species of central Baku)

| id | height x across | species, where |
|---|---|---|
| pine0, pine1 | 10.8 x 6.6, 12.6 x 7.3 | Eldar pine: parks, avenue verges, Old City surroundings |
| pine2 | 10.3 x 7 | stone (umbrella) pine, older parks |
| plane0-2 | 10.9-11.8 x 8.4-9.3 | oriental plane: street rows, Neftchilar avenue |
| cypress0-2 | 8.8-10.9 x 2 | Mediterranean cypress: Old City, Government House gardens |
| olive0-1 | 5.4 x 4.4 | olive: boulevard and small squares |
| mulberry0-1 | 7.4 / 6.9 x 7 | mulberry: courtyards, side streets |
| oleander0-2 | 2-2.4 x 2.3-3 | oleander shrubs (pink, white, red): boulevard, verges |
| palm0-2 | 9.3-9.5 x 6.5-7 | date palm: seaside boulevard only |
| fanPalm0-1 | 12.1-12.4 x 5.4-5.5 | fan palm (Washingtonia): seaside boulevard only |
| bush0-2 | 0.75-1.1 x 1.25-1.5 | clipped shrubs |

## Baking cost (body + shadow atlas, RGBA)

Measured with the current `angleCount` in BakedSprite (props asked for 32+ angles get more within a
budget). Rim jump = how far the rim moves between two baked angles; round props never jump.

| prop | angles | jump px | MB |
|---|---|---|---|
| fenceBarrier / adBarrier* | 64 | 3.6 | 4.2 each |
| concrete / plastic barrier | 64 | 3.4 | 2.5 |
| tecproBarrier | 64 | 2.7 | 1.7 |
| streetLamp | 64 | 2.7 | 6.0 |
| brakeBoard* | 64 | 1.5 | 1.0 each |
| marshalPost* | 64 | 2.4 | 2.6 each |
| people (marshal, crowd, photographer) | 64 | 0.8-2.2 | 0.4-1.8 |
| adBoard* | 81 | 4.0 | 6.3 each |
| trees, palms, shrubs | 8-16 | 0 | 0.1-2.5 each |
| maidenTowerBody | 1 | 0 | 0.6 |
| maidenTowerButtress | 128 | 5.8 | 40.3 |
| maidenTower (old) | 16 | 103 | 13.9 |
| startGantry* / bannerGantry* | 64 | 15.7 | 13.7 each |
| grandstand(Roof) | 32-34 | 34-36 | 9.3-9.9 |
| grandstandCrowd / pitBuilding | 60-64 | 12-13 | 9.2 |
| bigScreen / tent / cityWall | 98-117 | 4-5 | 4.3-9.3 |

Every id baked at once: 372 MB. A realistic lap (tower in two pieces, fence and banner walls, lamps,
boards, marshal posts, one start gantry, crowds, trees): about 120 MB. Sprites are baked only for ids in
use; `PropCatalog.preload(ids)` bakes them in idle time, `warm(ids, budgetMs)` in slices the caller times.

## Open points
- Long props (gantries 19 m, grandstands 20 m) jump 15-36 px: the atlas cell is a square of the full
  diameter. Per-angle tight cells, or drawing these as a live stack, would fix it at the same memory.
- One bake stage of a big model (tower: build ~170 ms, shade ~160 ms) still overruns a 4 ms slice;
  moving build and shade into a worker (both are pure) would remove that.
- Text is two voxels deep on every sign: one layer drops out of the squashed view.
