"""How many seconds each city has before the S wave, for deep Vrancea quakes: python -m foreshake.warning_times

We count from when three neighbouring stations have felt the P wave. This is the longest possible time: the delay until data
reach the computer and the alarm reaches people is not subtracted. The large historical quakes use today's stations.
Output: results/replays/warning_times.json
"""

import json

import numpy as np

from foreshake.prepare import CONFIRM, p_time, to_km, travel_times
from foreshake.regions import SET_DIR
from foreshake.replay import PS_RATIO, REPLAY_DIR, cities, confirmed_at
from foreshake.station_memory import coordinates

# lat, lon, depth, magnitude: USGS catalogue
LARGE = {
    "10 November 1940": (45.72, 26.426, 150, 7.7),
    "4 March 1977": (45.772, 26.761, 94, 7.5),
    "30 August 1986": (45.547, 26.316, 132.3, 7.2),
    "30 May 1990": (45.841, 26.668, 89.3, 7.0),
}


def main():
    T, d = travel_times(), np.load(SET_DIR / "prepared_romania.npz")
    d = {k: d[k] for k in d.files}
    origin = d["origin"].astype(float)
    lat = origin[:, 0] + d["loc"][:, 1] / 111.19
    lon = origin[:, 1] + d["loc"][:, 0] / (111.19 * np.cos(np.radians(origin[:, 0])))
    vrancea = np.flatnonzero((d["loc"][:, 2] >= 60) & (lat > 45) & (lat < 46.3) & (lon > 25.8) & (lon < 27.5))
    confirmed = np.array([confirmed_at(d["pos"][i], d["arrival"][i], d["mask"][i]) for i in vrancea])
    ok = np.isfinite(confirmed)
    print(
        f"{len(vrancea)} deep Vrancea quakes, {ok.sum()} confirmed by three stations, {np.median(confirmed[ok]):.1f} s after the first detection (median)"
    )

    # check: does the largest measured peak come with the S wave or right after it?
    diff = []
    for i in vrancea:
        s = d["pga_mask"][i]
        diff.append(
            d["t_peak"][i][s]
            + d["t0"][i]
            - PS_RATIO * p_time(T, d["loc"][i, 2], np.hypot(*(d["pos"][i][s] - d["loc"][i, :2]).T))
        )
    diff = np.concatenate(diff)
    print(
        f"measured peak against the computed S wave, on {len(diff)} records: median {np.median(diff):+.1f} s, 80% between {np.quantile(diff, 0.1):+.1f} and {np.quantile(diff, 0.9):+.1f} s"
    )

    # today's stations: the ones with a signal in at least a quarter of last year's quakes
    recent = np.flatnonzero(d["time"] >= "2025-10-01")
    places = np.concatenate([coordinates(d)[i][d["mask"][i]] for i in recent]).round(3)
    stations, count = np.unique(places, axis=0, return_counts=True)
    stations = stations[count >= len(recent) / 4]
    print(f"today's stations: {len(stations)}, from {len(recent)} quakes since 1 October 2025")

    result = {"cities": {}, "large": {}}
    print("\ncity          warning seconds, quakes from 2012-2026: median (80% range)            | " + "  ".join(LARGE))
    start = {}
    for name, (a, b, h, m) in LARGE.items():
        P = np.sort(p_time(T, h, np.hypot(*to_km(stations[:, 0], stations[:, 1], a, b).T)))
        start[name] = P[2] + CONFIRM  # the third station
        result["large"][name] = {
            "lat": a,
            "lon": b,
            "depth": h,
            "magnitude": m,
            "first_detection": round(float(P[0]), 1),
            "confirmed": round(float(start[name]), 1),
        }
    for o, (a, b) in cities["romania"].items():
        S = PS_RATIO * p_time(T, d["loc"][vrancea, 2], np.hypot(*to_km(lat[vrancea], lon[vrancea], a, b).T))
        s = (S - d["t0"][vrancea] - confirmed)[ok]
        r = {
            n: float(PS_RATIO * p_time(T, h, np.hypot(*to_km(np.float64(q), np.float64(w), a, b))) - start[n])
            for n, (q, w, h, _) in LARGE.items()
        }
        result["cities"][o] = {
            "median": round(float(np.median(s)), 1),
            "between": [round(float(np.quantile(s, q)), 1) for q in (0.1, 0.9)],
            **{n: round(v, 1) for n, v in r.items()},
        }
        print(
            f"{o:12s}  {np.median(s):5.0f} s ({np.quantile(s, 0.1):.0f} - {np.quantile(s, 0.9):.0f})".ljust(82)
            + "| "
            + "  ".join(f"{v:{len(n)}.0f}" for n, v in r.items())
        )
    REPLAY_DIR.mkdir(parents=True, exist_ok=True)
    (REPLAY_DIR / "warning_times.json").write_text(json.dumps(result, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
