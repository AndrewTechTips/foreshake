"""Find stations with a wrong scale, overlapping quakes and catalogue duplicates: python -m foreshake.clean [region]

The rules are fixed and the same for every region; no model is involved. Output: data/full/cleaning.json
With a region given, the rest of the file is left as it was.
"""

import json
import sys
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
from datetime import datetime

import numpy as np

from foreshake.prepare import p_time, quake_peak, to_km, travel_times
from foreshake.regions import REGIONS, SET_DIR

MAX_RESIDUAL = 1.3  # log10: a station that always reads 20 times too much or too little has a wrong scale
MIN_RECORDS = 5
OVERLAP_SECONDS = 60


def read_quake(job):
    path, T = job
    with np.load(path) as d:
        x, stations, names, info = d["x"].astype(np.float32), d["stations"], d["names"], json.loads(str(d["info"]))
    h = max(info["depth"], 0)
    dist = np.hypot(*to_km(stations[:, 0], stations[:, 1], info["lat"], info["lon"]).T)
    pga, _, good = quake_peak(x, p_time(T, h, dist), info["magnitude"])
    R = np.sqrt(dist**2 + h**2 + 25)
    A = np.stack([np.ones(len(R)), np.full(len(R), info["magnitude"]), np.log10(R), R, np.full(len(R), h)], 1)
    return info, names[good], A[good], np.log10(pga[good])


def find_duplicates(quakes):
    """The same quake listed twice: under 3 seconds and 20 km apart. We keep the one with the larger magnitude."""
    removed = set()
    c = sorted(quakes, key=lambda i: i["time"])
    for a, b in zip(c, c[1:]):
        if abs(seconds(b) - seconds(a)) < 3 and np.hypot(*to_km(a["lat"], a["lon"], b["lat"], b["lon"])) < 20:
            removed.add(min(a, b, key=lambda i: i["magnitude"])["id"])
    return removed


def seconds(info):
    return datetime.fromisoformat(info["time"].rstrip("Z")).timestamp()


def find_overlapping(quakes):
    """Quakes with another one in the same minute, as large or nearly so: the measured shaking isn't theirs alone."""
    c = sorted((seconds(i), i["magnitude"], i["id"]) for i in quakes)
    return [
        id_a
        for a, (t_a, m_a, id_a) in enumerate(c)
        if any(
            abs(t_b - t_a) < OVERLAP_SECONDS and m_b >= m_a - 0.5
            for t_b, m_b, _ in c[max(a - 20, 0) : a] + c[a + 1 : a + 21]
        )
    ]


def main():
    T, out = travel_times(), SET_DIR / "cleaning.json"
    result = json.loads(out.read_text()) if sys.argv[1:] else {}
    for region in sys.argv[1:] or [z for z in REGIONS if (SET_DIR / z).exists()]:
        paths = sorted((SET_DIR / region).glob("*.npz"))
        with ProcessPoolExecutor(6) as p:
            r = list(p.map(read_quake, [(f, T) for f in paths], chunksize=16))
        names, A, y = (np.concatenate([c[k] for c in r]) for k in (1, 2, 3))
        good = np.ones(len(y), bool)
        for _ in range(4):
            w = np.linalg.lstsq(A[good], y[good], rcond=None)[0]
            good = np.abs(y - A @ w) < 1.2
        residuals = defaultdict(list)
        for n, e in zip(names, y - A @ w):
            residuals[str(n)].append(e)
        faulty = {
            n: round(float(np.median(e)), 2)
            for n, e in sorted(residuals.items())
            if len(e) >= MIN_RECORDS and abs(np.median(e)) > MAX_RESIDUAL
        }
        duplicates = find_duplicates([c[0] for c in r])
        result[region] = {
            "stations": faulty,
            "duplicates": sorted(duplicates),
            "overlapping": find_overlapping([c[0] for c in r if c[0]["id"] not in duplicates]),
        }
        print(
            f"{region}: stations with a wrong scale {faulty}; out of {len(r)} quakes, {len(duplicates)} duplicates and "
            f"{len(result[region]['overlapping'])} overlapping",
            flush=True,
        )
    out.write_text(json.dumps(result, indent=1))


if __name__ == "__main__":
    main()
