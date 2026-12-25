"""Earthquake lists, from each country's own catalogue (USGS for Chile and Alaska).

Every server writes the same table a little differently, so they are brought to one form here.
"""

import csv
import io
import urllib.parse

import numpy as np

END = "2026-12-20T00:00:00"
USGS = "https://earthquake.usgs.gov/fdsnws/event/1/query"


def from_text(text, order):
    """order: columns holding id, time, lat, lon, depth, magnitude type, magnitude, place, event type."""
    quakes = []
    for row in text.splitlines():
        p = [v.strip() for v in row.split("|")]
        if row.startswith("#") or len(p) < 11:
            continue
        i_id, i_time, i_lat, i_lon, i_depth, i_mag_type, i_mag, i_place, i_type = order
        if i_type < len(p) and p[i_type] not in ("eq", "earthquake", ""):
            continue  # explosions, landslides
        try:
            quakes.append(
                {
                    "id": p[i_id].split("/")[-1],
                    "time": p[i_time].replace("/", "-").replace(" ", "T"),
                    "lat": float(p[i_lat]),
                    "lon": float(p[i_lon]),
                    "depth": float(p[i_depth]),
                    "magnitude": float(p[i_mag]),
                    "magnitude_type": p[i_mag_type],
                    "place": p[i_place] if i_place < len(p) else "",
                }
            )
        except ValueError:  # depth or magnitude missing
            continue
    return quakes


def catalog(z, fetch):
    """All quakes of a region without duplicates: the large ones first, the rest in random order."""
    quakes = []
    for year in range(int(z["start"][:4]), int(END[:4]) + 1):
        a, b = f"{year}-01-01T00:00:00", min(f"{year + 1}-01-01T00:00:00", END)
        box = {
            "minlatitude": z["lat"][0],
            "maxlatitude": z["lat"][1],
            "minlongitude": z["lon"][0],
            "maxlongitude": z["lon"][1],
        }
        params = {"starttime": a, "endtime": b, "minmagnitude": z["min_mag"], **box}
        if z["catalog"] == "usgs":
            text = fetch(
                USGS + "?" + urllib.parse.urlencode({**params, "format": "csv", "eventtype": "earthquake"})
            ).decode()
            quakes += [
                {
                    "id": r["id"],
                    "time": r["time"].rstrip("Z"),
                    "lat": float(r["latitude"]),
                    "lon": float(r["longitude"]),
                    "depth": float(r["depth"]),
                    "magnitude": float(r["mag"]),
                    "magnitude_type": r["magType"],
                    "place": r["place"],
                }
                for r in csv.DictReader(io.StringIO(text))
            ]
        else:
            text = fetch(
                z["catalog"] + "/fdsnws/event/1/query?" + urllib.parse.urlencode({**params, "format": "text"})
            ).decode()
            is_scedc = "scedc" in z["catalog"]
            quakes += from_text(text, (0, 1, 2, 3, 4, 9, 10, 12, 7) if is_scedc else (0, 1, 2, 3, 4, 9, 10, 12, 13))

    unique = {c["id"]: c for c in quakes if -5 <= c["depth"] <= 250}
    quakes = sorted(unique.values(), key=lambda c: c["time"])
    large = [c for c in quakes if c["magnitude"] >= z["keep_all_from"]]
    small = [c for c in quakes if c["magnitude"] < z["keep_all_from"]]
    rng = np.random.default_rng(42)
    rng.shuffle(large)
    rng.shuffle(small)
    return (large + small)[: z["max_quakes"]], len(quakes)
