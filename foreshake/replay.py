"""Earthquakes replayed second by second, using only what was known at the time: python -m foreshake.replay

Every half second: magnitude, location, the shaking expected in each city and the time left until the S wave.
To the model a city is a station without a signal, exactly the "no station here" test. Answers include the station memory,
learned only from earlier quakes. No alarm goes out until three neighbouring stations have felt the quake.
Output: results/replays/<name>.json, which the app draws from.
"""

import json
from functools import cache

import numpy as np

from foreshake.classical import ClassicalMethod, peak_displacement
from foreshake.evaluate import load_models, predict
from foreshake.prepare import CONFIRM, PHYSICS_TIMES, one_quake, p_time, to_km, travel_times
from foreshake.regions import DATA_DIR, RATE, ROOT, SECONDS_BEFORE, SET_DIR, TRAIN_REGIONS
from foreshake.station_memory import StationMemory, coordinates
from foreshake.train import concat, load_region, s_arrival

PS_RATIO = 1.75
ALARM_LEVEL = 1.0  # log10: 10 cm/s^2, shaking everyone clearly feels
times = np.arange(1, 30.5, 0.5)
MEMORY_TIMES = np.array([1, 3, 5, 10, 20])  # the moments with saved answers from the final tests
REPLAY_DIR = ROOT / "results" / "replays"

cities = {
    "romania": {
        "București": (44.43, 26.10),
        "Ploiești": (44.94, 26.02),
        "Buzău": (45.15, 26.82),
        "Focșani": (45.70, 27.18),
        "Brașov": (45.65, 25.61),
        "Galați": (45.44, 28.05),
        "Brăila": (45.27, 27.97),
        "Bacău": (46.57, 26.91),
        "Iași": (47.16, 27.59),
        "Pitești": (44.86, 24.87),
        "Sibiu": (45.80, 24.15),
        "Craiova": (44.32, 23.80),
        "Constanța": (44.17, 28.64),
        "Chișinău": (47.01, 28.86),
    },
    "alaska": {
        "Anchorage": (61.22, -149.90),
        "Wasilla": (61.58, -149.44),
        "Kenai": (60.55, -151.26),
        "Homer": (59.64, -151.55),
        "Seward": (60.10, -149.44),
        "Valdez": (61.13, -146.35),
    },
}
QUAKES = {  # name: (region, signal file)
    "vrancea_2018": ("romania", SET_DIR / "romania" / "28003810.npz"),
    "vrancea_2024": ("romania", SET_DIR / "romania" / "16144022.npz"),
    "vrancea_2026": ("romania", DATA_DIR / "replays" / "us_20261118.npz"),  # after all of our data
    "iniskin_2016": ("alaska", SET_DIR / "alaska" / "ak01613v15nv.npz"),
    "anchorage_2018": ("alaska", SET_DIR / "alaska" / "ak018fcnsk91.npz"),
}


def confirmed_at(pos, arrival, mask):
    """The second when two of the first station's 4 neighbours have also felt the P wave: from then on we believe it's a quake."""
    first = np.flatnonzero(mask & (np.abs(pos).sum(-1) == 0))[0]
    D = np.where(mask, np.linalg.norm(pos - pos[first], axis=-1), np.inf)
    neighbours = [j for j in np.argsort(D) if j != first and mask[j]][:4]
    return np.sort([arrival[j] if arrival[j] <= D[j] / 6 + 1 else np.inf for j in neighbours])[1] + CONFIRM


def final_classical():
    # classical formulas fitted on every training region; cached because fitting takes a while
    classical, path = ClassicalMethod(), ROOT / "models" / "classical.npz"
    if not path.exists():
        classical.fit(concat([load_region(z, "train") for z in TRAIN_REGIONS]))
        np.savez(path, mag_weights=classical.mag_weights, pga_weights=classical.pga_weights)
    with np.load(path) as f:
        classical.mag_weights, classical.pga_weights = f["mag_weights"], f["pga_weights"]
    return classical


def answers(c, points, classical, models):
    """The classical method and the transformer at each moment, at the stations and at the requested points (km from the first station)."""
    k, n = len(c["pos"]), len(times)
    pos, mask = np.concatenate([c["pos"], points]).astype(np.float32), np.r_[c["mask"], np.zeros(len(points), bool)]
    arrival = np.r_[c["arrival"], np.full(len(points), np.nan)].astype(np.float32)
    P, mag, loc, pga, expected = classical.grid_times(c["pos"], c["mask"]), [], [], [], []
    for t in times:
        l = classical.locate(c["pos"], c["arrival"], c["mask"], t, P)
        m = classical.magnitude(np.where(c["mask"], peak_displacement(c["x"], c["arrival"], t), np.nan), l, c["pos"])
        travel = p_time(classical.T, l[2], np.hypot(*(pos - l[:2]).T))
        arrived = mask & np.isfinite(arrival) & (arrival + CONFIRM <= t)
        mag.append(m), loc.append(l), pga.append(classical.pga_features(m, l, pos) @ classical.pga_weights)
        expected.append(travel + np.median((arrival - travel)[arrived]))

    # the model picks its own time column; here every column holds the answer for the row's moment
    every_row = lambda v: np.repeat(np.array(v, np.float32)[:, None], len(PHYSICS_TIMES), 1)
    empty = np.zeros((k + len(points), *c["x"].shape[1:]), np.float16)
    empty[:k] = c["x"]
    peaks = np.zeros((n, len(pos), 2), np.float32)
    peaks[:, :k] = c["peaks"].transpose(1, 0, 2)
    d = {
        "x": np.repeat(empty[None], n, 0),
        "pos": np.repeat(pos[None], n, 0),
        "mask": np.repeat(mask[None], n, 0),
        "arrival": np.repeat(arrival[None], n, 0),
        "mag": np.zeros(n),
        "loc": np.zeros((n, 3)),
        "pga": np.zeros((n, len(pos))),
        "peaks": np.repeat(peaks[:, :, None], len(PHYSICS_TIMES), 2),
        "c_mag": every_row(mag),
        "c_loc": every_row(loc),
        "c_pga": every_row(pga),
        "c_arrival": every_row(expected),
    }
    d["pga_mask"], d["c_arrival_s"] = d["mask"], s_arrival(d["pos"], d["c_loc"], d["c_arrival"])
    return (np.array(mag), np.array(loc), np.array(pga)), predict(models, d, times)


@cache
def memories(region, time):
    """What the station memory has learned from everything that happened in the region before this quake."""
    d, r = (
        np.load(SET_DIR / f"prepared_{region}.npz"),
        np.load(ROOT / "results" / f"{region}_final.npy", allow_pickle=True).item(),
    )
    earlier = np.flatnonzero(d["time"].astype("datetime64[s]") < np.datetime64(time) - np.timedelta64(10, "m"))
    coords, learned = coordinates(d), []
    for t in MEMORY_TIMES:
        m = StationMemory()
        for i in earlier:
            s = d["pga_mask"][i]
            m.add(coords[i, s], d["pga"][i, s] - r[f"with_{t}"]["transformer"][i, s])
        learned.append(m)
    return learned


def corrections(region, time, places, is_station):
    """What that memory adds to the predicted shaking: [time, place], in log10."""
    c = [
        np.where(is_station, m.correction(places), m.correction(places, at_station=False))
        for m in memories(region, time)
    ]
    return np.array(c)[np.abs(times[:, None] - MEMORY_TIMES).argmin(1)]


def replay(name, classical, models, without=()):
    """The whole quake, second by second. without: stations that were switched off; then nothing is written to disk."""
    region, path = QUAKES[name]
    T, cleaning = travel_times(), json.loads((SET_DIR / "cleaning.json").read_text())[region]
    off = [*cleaning["stations"], *without]
    c = one_quake((path, T, {"stations": off, "duplicates": [], "overlapping": []}), times)
    if without and not isinstance(c, dict):
        return None  # too few stations left to say anything
    assert isinstance(c, dict), c
    with np.load(path) as f:
        raw, every_row, station_names, info = (
            f["x"].astype(np.float32),
            f["stations"],
            f["names"],
            json.loads(str(f["info"])),
        )
    k, city = int(c["mask"].sum()), cities[region]
    city_pos = np.array([to_km(np.float64(a), np.float64(b), *c["origin"].astype(float)) for a, b in city.values()])
    (c_mag, c_loc, c_pga), r = answers(c, city_pos, classical, models)
    kept = np.r_[np.arange(k), len(c["pos"]) + np.arange(len(city))]  # without the empty slots
    pos = np.concatenate([c["pos"], city_pos])[kept]
    to_degrees = lambda p: np.stack(
        [
            c["origin"][0] + p[..., 1] / 111.19,
            c["origin"][1] + p[..., 0] / (111.19 * np.cos(np.radians(c["origin"][0]))),
        ],
        -1,
    )
    places, is_station = to_degrees(pos.astype(float)), np.arange(len(pos)) < k

    factors = json.loads((ROOT / "models" / "memory_calibration.json").read_text())
    which = MEMORY_TIMES[np.abs(times[:, None] - MEMORY_TIMES).argmin(1)]
    f = np.array([[factors[f"shaking_{'with' if s else 'without'}_{t}"] for s in is_station] for t in which])
    pga = r["pga"][0][:, kept, 0] + corrections(region, c["time"], places, is_station)
    sigma = r["pga"][1][:, kept, 0] * f

    # the truth: wave paths from the catalogue location, and what was measured
    dist = np.hypot(*(pos - c["loc"][:2]).T)
    P = p_time(T, c["loc"][2], dist)
    S, P = PS_RATIO * P - c["t0"], P - c["t0"]
    confirmed = confirmed_at(c["pos"], c["arrival"], c["mask"])
    indices = [int(np.linalg.norm(every_row - l, axis=1).argmin()) for l in places[:k]]
    stations = [
        {
            "name": str(station_names[j]),
            "lat": round(float(l[0]), 4),
            "lon": round(float(l[1]), 4),
            "P": round(float(P[i]), 2),
            "S": round(float(S[i]), 2),
            "detected": None if np.isnan(c["arrival"][i]) else round(float(c["arrival"][i]), 2),
            "measured": round(float(10 ** c["pga"][i]), 3) if c["pga_mask"][i] else None,
            "peak_at": round(float(c["t_peak"][i]), 1),
        }
        for i, (l, j) in enumerate(zip(places[:k], indices))
    ]
    city_list = []
    for i, (o, l) in enumerate(zip(city, places[k:])):
        q = k + i
        station_dist = np.where(c["pga_mask"][:k], np.hypot(*(pos[:k] - pos[q]).T), np.inf)
        a = int(station_dist.argmin())
        strong = np.flatnonzero((pga[:, q] >= ALARM_LEVEL) & (times >= confirmed))
        city_list.append(
            {
                "name": o,
                "lat": l[0],
                "lon": l[1],
                "distance": round(float(dist[q])),
                "P": round(float(P[q]), 2),
                "S": round(float(S[q]), 2),
                "alarm": float(times[strong[0]]) if len(strong) else None,
                "near_station": stations[a]["name"] if station_dist[a] < 15 else None,
                "measured_near": stations[a]["measured"] if station_dist[a] < 15 else None,
            }
        )

    # vertical signal, ten values per second: the peak of each tenth, with its sign
    step = RATE // 10
    z = raw[indices, 0]
    z = (z - np.median(z[:, :200], 1, keepdims=True)).reshape(k, -1, step)
    z = np.take_along_axis(z, np.abs(z).argmax(2)[..., None], 2)[..., 0]
    rounded = lambda v, n=3: np.round(np.asarray(v, float), n).tolist()
    out = {
        "name": name,
        "time": c["time"],
        "lat": info["lat"],
        "lon": info["lon"],
        "depth": info["depth"],
        "magnitude": info["magnitude"],
        "t0": round(float(c["t0"]), 2),
        "confirmed": round(float(confirmed), 2),
        "second_zero": SECONDS_BEFORE + round(float(c["t0"]), 2),
        "stations": stations,
        "cities": city_list,
        "times": times.tolist(),
        "mag_pred": rounded(r["mag"][0][:, 0]),
        "mag_sigma": rounded(r["mag"][1][:, 0]),
        "mag_classical": rounded(c_mag),
        "loc_pred": rounded(np.c_[to_degrees(r["loc"][0][:, :2]), r["loc"][0][:, 2]]),
        "loc_sigma": rounded(r["loc"][1], 1),
        "loc_classical": rounded(np.c_[to_degrees(c_loc[:, :2]), c_loc[:, 2]]),
        "shaking": rounded(pga),
        "shaking_sigma": rounded(sigma),
        "shaking_classical": rounded(c_pga[:, kept]),
        "signal": rounded(z),
    }
    if not without:
        REPLAY_DIR.mkdir(parents=True, exist_ok=True)
        (REPLAY_DIR / f"{name}.json").write_text(json.dumps(out, ensure_ascii=False))
    return out, c, r


def show(j):
    print(
        f"\n=== {j['name']}: magnitude {j['magnitude']}, {j['depth']:.0f} km, {len(j['stations'])} stations; first detection {j['t0']} s after "
        f"the quake, confirmed {j['confirmed']} s ==="
    )
    for t in (1, 2, 3, 5, 10, 20):
        i = j["times"].index(t)
        off = np.hypot(*to_km(j["loc_pred"][i][0], j["loc_pred"][i][1], j["lat"], j["lon"]))
        print(
            f"  {t:2d} s: magnitude {j['mag_pred'][i]:.1f} ± {j['mag_sigma'][i]:.1f} (classical {j['mag_classical'][i]:.1f}), location off by {off:.0f} km, depth {j['loc_pred'][i][2]:.0f} km"
        )
    at5, k = j["times"].index(5), len(j["stations"])
    print(
        "  city          km   S wave after      | predicted at 5 s, cm/s2 (90% range) | measured near | alarm -> seconds left"
    )
    for q, o in enumerate(j["cities"]):
        m, s = j["shaking"][at5][k + q], 1.645 * j["shaking_sigma"][at5][k + q]
        done = (
            "no"
            if not o["alarm"]
            else f"{o['alarm']:.1f} s -> {o['S'] - o['alarm']:.0f} s"
            if o["alarm"] < o["S"]
            else "too late"
        )
        print(
            f"  {o['name']:11s} {o['distance']:4d}   {o['S']:6.1f} s          | {10**m:6.1f} ({10 ** (m - s):.1f} - {10 ** (m + s):.1f})".ljust(
                76
            )
            + f"| {o['measured_near'] or '-':>6} {o['near_station'] or '':5s} | {done}"
        )


def main():
    classical, models = final_classical(), load_models([f"final_{s}" for s in range(5)])
    for name in QUAKES:
        show(replay(name, classical, models)[0])


if __name__ == "__main__":
    main()
