"""OSM GeoJSON -> compact world data (metres, same origin as track.json).
Usage: python3 tools/geo/export_world.py tools/geo/baku-osm.geojson assets/tracks/baku/track.json assets/tracks/baku/world.json
"""
import json, sys

import geo

osm = json.load(open(sys.argv[1]))["features"]
trk = json.load(open(sys.argv[2]))
LAT0, LON0 = trk["lat0"], trk["lon0"]
if (LAT0, LON0) != (geo.LAT0, geo.LON0): sys.exit("track.json has another origin than tools/geo/geo.py")
# same projection as the track (geo.xy), so buildings and roads line up with the centre line
xy = lambda c: [round(v, 1) for v in geo.xy(c)]

def num(v):
    try: return float(str(v).split()[0].replace(",", "."))
    except (ValueError, TypeError): return None

def height(p):
    h = num(p.get("height"))
    if h: return h
    lv = num(p.get("building:levels"))
    return lv * 3.2 if lv else None

out = {"origin": {"lat": LAT0, "lon": LON0}, "buildings": [], "trees": [], "treeRows": [], "parks": [], "water": [], "roads": [], "coastline": [], "sea": []}
for f in osm:
    p, g = f["properties"], f["geometry"]
    t = g["type"]
    if "building" in p and t == "Polygon":
        out["buildings"].append({"id": p.get("@id"), "name": p.get("name"), "kind": p["building"], "h": height(p),
                                 "poly": [xy(c) for c in g["coordinates"][0]]})
    elif p.get("natural") == "tree" and t == "Point":
        out["trees"].append({"p": xy(g["coordinates"]), "species": p.get("species") or p.get("genus") or p.get("leaf_type")})
    elif p.get("natural") == "tree_row" and t == "LineString":
        out["treeRows"].append([xy(c) for c in g["coordinates"]])
    elif (p.get("leisure") in ("park", "garden") or p.get("natural") == "wood") and t == "Polygon":
        out["parks"].append([xy(c) for c in g["coordinates"][0]])
    elif p.get("natural") == "water" and t == "Polygon":
        out["water"].append([xy(c) for c in g["coordinates"][0]])
    elif p.get("natural") == "coastline" and t == "LineString":
        out["coastline"].append([xy(c) for c in g["coordinates"]])
    elif "highway" in p and t == "LineString" and p["highway"] not in ("footway", "steps", "path", "cycleway"):
        out["roads"].append({"kind": p["highway"], "name": p.get("name"), "pts": [xy(c) for c in g["coordinates"]]})

def sea_polygon(lines, x_max=4000.0, y_far=6000.0):
    """Join the coastline ways into one chain and close it over open water.
    OSM coastlines keep land on the left, so on our y-down plane the sea is south-east of the chain.
    The chain is cut at x_max (the bay runs on for 10 km) and closed along y_far."""
    todo = [list(l) for l in lines]
    if not todo: return []
    chain = todo.pop(0)
    while todo:
        for k, l in enumerate(todo):
            if l[0] == chain[-1]: chain += l[1:]; break
            if l[-1] == chain[0]: chain = l[:-1] + chain; break
        else: break
        todo.pop(k)
    cut = next((i for i, c in enumerate(chain) if c[0] > x_max), len(chain))
    chain = chain[:cut]
    return [chain + [[chain[-1][0], y_far], [chain[0][0], y_far]]]

out["sea"] = sea_polygon(out["coastline"])
json.dump(out, open(sys.argv[3], "w"), separators=(",", ":"), ensure_ascii=False)
print({k: len(v) for k, v in out.items() if isinstance(v, list)})
