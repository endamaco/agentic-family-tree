#!/usr/bin/env python3
"""Draw the outlines for the Places view from Natural Earth (public domain).

    python3 -I tools/make_map.py <folder with the geojson files> site/geo/map.js
    python3 -I tools/make_map.py <folder> data/map.js 7.8,43.6,17,47.6     # your own region in detail

The files come from https://github.com/nvkelso/natural-earth-vector (folder geojson).
The first command makes the map of the world that ships with the site. The second makes one
for your archive: when data/map.js exists the site uses it instead.
"""
import json
import sys
from pathlib import Path

WORLD = (-180.0, -60.0, 180.0, 84.0)


def features(path):
    return json.loads(path.read_text(encoding="utf-8"))["features"]


def lines(geometry):
    kind, c = geometry["type"], geometry["coordinates"]
    if kind == "LineString":
        return [c]
    if kind in ("MultiLineString", "Polygon"):
        return c
    return [ring for poly in c for ring in poly]


def simplify(points, tolerance):
    """Douglas-Peucker, iterative."""
    if len(points) < 3:
        return points
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        a, b = stack.pop()
        ax, ay, bx, by = *points[a][:2], *points[b][:2]
        dx, dy = bx - ax, by - ay
        length = (dx * dx + dy * dy) ** 0.5
        worst, index = 0.0, None
        for i in range(a + 1, b):
            px, py = points[i][:2]
            d = abs(dy * (px - ax) - dx * (py - ay)) / length if length else ((px - ax) ** 2 + (py - ay) ** 2) ** 0.5
            if d > worst:
                worst, index = d, i
        if index is not None and worst > tolerance:
            keep[index] = True
            stack += [(a, index), (index, b)]
    return [p for p, k in zip(points, keep) if k]


def clip_ring(ring, box):
    """Sutherland-Hodgman against the box, so land stays a closed shape."""
    west, south, east, north = box
    edges = [(0, west, 1), (0, east, -1), (1, south, 1), (1, north, -1)]
    out = ring
    for axis, limit, sign in edges:
        src, out = out, []
        for i, p in enumerate(src):
            q = src[i - 1]
            pin, qin = sign * (p[axis] - limit) >= 0, sign * (q[axis] - limit) >= 0
            if pin != qin:
                t = (limit - q[axis]) / (p[axis] - q[axis])
                out.append([q[0] + t * (p[0] - q[0]), q[1] + t * (p[1] - q[1])])
            if pin:
                out.append(p)
        if not out:
            return []
    return out


def clip_line(line, box):
    west, south, east, north = box
    parts, part = [], []
    for p in line:
        if west <= p[0] <= east and south <= p[1] <= north:
            part.append(p)
        elif part:
            parts.append(part)
            part = []
    if part:
        parts.append(part)
    return [x for x in parts if len(x) > 1]


def rounded(shape, box=None):
    digits = 2 if box == WORLD else 3
    return [[round(p[0], digits), round(p[1], digits)] for p in shape]


def rings(path, box, tolerance):
    out = []
    for f in features(path):
        for ring in lines(f["geometry"]):
            clipped = clip_ring(ring, box)
            if len(clipped) > 3:
                s = simplify(clipped, tolerance)
                if len(s) > 3:
                    out.append(rounded(s, box))
    return out


def polylines(path, box, tolerance, keep=lambda props: True):
    out = []
    for f in features(path):
        if f["geometry"] and keep(f["properties"]):
            for line in lines(f["geometry"]):
                out += [rounded(simplify(part, tolerance), box) for part in clip_line(line, box)]
    return out


def names(path):
    """Country names with the map scales at which each one is readable, in every language of the site."""
    out = []
    for f in features(path):
        p = {k.lower(): v for k, v in f["properties"].items()}
        out.append({"en": p["name_en"], "it": p["name_it"], "lon": round(p["label_x"], 2), "lat": round(p["label_y"], 2),
                    "from": p["min_label"], "to": p["max_label"]})
    return out


def main(src, dest, near=None):
    """`near` is "west,south,east,north": that box is drawn in detail on top of the world."""
    src = Path(src)
    geo = {
        "wide": rings(src / "ne_50m_land.geojson", WORLD, 0.1),
        "wideCoast": polylines(src / "ne_50m_land.geojson", WORLD, 0.1),
        "lakes": rings(src / "ne_50m_lakes.geojson", WORLD, 0.1),
        "borders": polylines(src / "ne_50m_admin_0_boundary_lines_land.geojson", WORLD, 0.08),
        "names": names(src / "ne_110m_admin_0_countries.geojson"),
    }
    if near:
        box = tuple(float(x) for x in near.split(","))
        geo.update({
            "nearBox": box,
            "near": rings(src / "ne_10m_land.geojson", box, 0.004),
            "nearCoast": polylines(src / "ne_10m_land.geojson", box, 0.004),
            "lakes": rings(src / "ne_10m_lakes.geojson", box, 0.005),
            "rivers": polylines(src / "ne_10m_rivers_lake_centerlines.geojson", box, 0.005),
            "regions": polylines(src / "ne_10m_admin_1_states_provinces_lines.geojson", box, 0.006),
        })
    out = Path(dest)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text("window.GEO = " + json.dumps(geo, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")
    print({k: len(v) for k, v in geo.items() if k != "nearBox"}, out.stat().st_size, "bytes")


if __name__ == "__main__":
    main(*sys.argv[1:4])
