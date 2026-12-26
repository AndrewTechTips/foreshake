"""Numbers behind the interactive figures in the research notes: python scripts/export_notes.py (after baselines)

web/public/data/note_alarms.json   places caught and false alarms for every alarm threshold
web/public/data/note_memory.json   how the station memory learns, quake after quake
web/public/data/note_twins.json    two recordings that start alike, one from a much larger quake
web/public/data/test_<region>.bin  every station of every quake in the two final tests: measured, classical, model
web/public/data/quakes.json, .bin  where the quakes were that the model learned from and was tested on
"""

import json

import numpy as np
from scipy.stats import norm

from foreshake.regions import RATE, ROOT, SET_DIR, TRAIN_REGIONS
from foreshake.station_memory import WAIT, StationMemory, coordinates
from foreshake.train import load_region

OUT = ROOT / "web" / "public" / "data"
AT = "with_5"  # five seconds after the first detection, at a station
LEVEL = 1.0  # log10: 10 cm/s^2
TWINS = ("ak018fcnsk91", "ak0233l8vwxa")
STATION = (-32.76, -70.55)  # shakes about four times harder than the model thinks
MAG = "mag_pred"
LOWEST, HIGHEST = -3.3, 3.0  # log10 cm/s^2


def load(region):
    d = dict(np.load(SET_DIR / f"prepared_{region}.npz"))
    votes = np.load(ROOT / "results" / f"votes_final_{region}.npz")
    R = np.load(ROOT / "results" / "baselines.npy", allow_pickle=True).item()
    return d, votes[f"pga_{AT}"][..., 0], votes[f"pga_{AT}_s"][..., 0], R[region, False, 5]["counted"]


def alarms(data):
    truth, mu, sigma = (
        np.concatenate([v[i][v[3]] if i else v[0]["pga"][v[3]] for v in data.values()]) for i in (0, 1, 2)
    )
    strong, chance = truth >= LEVEL, 1 - norm.cdf((LEVEL - mu) / sigma)
    rows = []
    for p in np.arange(5, 96) / 100:
        alarm = chance >= p
        rows.append([int(100 * p + 0.5), int((alarm & strong).sum()), int((alarm & ~strong).sum())])
    print("alarms:", strong.sum(), "strong places of", len(truth))
    for p, caught, false in rows:
        if p in (10, 20, 30, 50):
            print(
                f"  from {p}%: catches {100 * caught / strong.sum():.0f}%, {100 * false / (caught + false):.0f}% false"
            )
    return {"strong": int(strong.sum()), "places": len(truth), "rows": rows}


def memory(d, mu, counted):
    """One region in time order: the mistake at every station before and after the correction known at that moment."""
    places, time, m, upcoming = coordinates(d), d["time"].astype("datetime64[s]"), StationMemory(), 0
    raw, corrected, history = [], [], {}
    for i in range(len(mu)):
        while time[upcoming] < time[i] - WAIT:
            s = d["pga_mask"][upcoming]
            m.add(places[upcoming, s], d["pga"][upcoming, s] - mu[upcoming, s])
            upcoming += 1
        s = counted[i]
        if not s.any():
            continue
        c = m.correction(places[i, s])
        miss = d["pga"][i, s] - mu[i, s]
        raw.append(np.abs(miss).mean()), corrected.append(np.abs(miss - c).mean())
        for place, before, added in zip(places[i, s], miss, c):
            history.setdefault(tuple(place.round(2)), []).append((float(before), float(added)))
    return np.array(raw), np.array(corrected), history


def twins():
    """Anchorage 2018, magnitude 7.1, and a 5.4 recorded from about as far away: the vertical signal at the first station."""
    d = np.load(SET_DIR / "prepared_alaska.npz")
    x = np.load(SET_DIR / "prepared_alaska_x.npy", mmap_mode="r")
    votes = np.load(ROOT / "results" / "alaska_final.npy", allow_pickle=True).item()
    out = {"rate": RATE, "before": 1, "quakes": []}
    for name in TWINS:
        i = int(np.flatnonzero(d["id"] == name)[0])
        first = int(np.argmax(d["mask"][i] & (np.abs(d["pos"][i]).sum(-1) == 0)))
        z = np.asarray(x[i, first, 0], float)
        out["quakes"].append(
            {
                "time": str(d["time"][i]),
                "magnitude": round(float(d["mag"][i]), 1),
                "depth": round(float(d["loc"][i, 2])),
                "distance": round(float(np.hypot(*d["loc"][i, :2]))),
                "predicted": {t: round(float(votes[f"with_{t}"][MAG][i]), 1) for t in (1, 3, 5, 10, 20)},
                "signal": np.round(z, 2).tolist(),
            }
        )
        q = out["quakes"][-1]
        print(
            {k: v for k, v in q.items() if k != "signal"},
            "peak in the first 1, 2, 3, 5, 10, 30 s:",
            [round(float(np.abs(z[: RATE * (1 + t)]).max()), 1) for t in (1, 2, 3, 5, 10, 30)],
        )
    return out


def final_test(region):
    """Shaking five seconds in, as one byte per value: 0 is 10^LOWEST cm/s^2 and 255 is 10^HIGHEST."""
    r = np.load(ROOT / "results" / f"{region}_final.npy", allow_pickle=True).item()[AT]
    places = np.stack([r[k][r["counted"]] for k in ("truth", "classical", "transformer")], 1)
    share = (places - LOWEST) / (HIGHEST - LOWEST)
    np.random.default_rng(0).shuffle(share)  # a phone only draws the first few thousand
    np.round(share.clip(0, 1) * 255).astype(np.uint8).tofile(OUT / f"test_{region}.bin")
    off = np.abs(places[:, 1:] - places[:, :1]).mean(0)
    print(
        f"{region}: {len(places)} places, off by {10 ** off[0]:.1f} times (classical) and {10 ** off[1]:.1f} times (model)"
    )


def where():
    """Every quake as four bytes: across the map from the west, down it from the north, km deep, ten times the magnitude."""
    out, info = [], {}
    for z in (*TRAIN_REGIONS, "romania", "alaska"):
        d = load_region(z, "train" if z in TRAIN_REGIONS else "all")
        lat0, lon0 = d["origin"].T.astype(float)
        lat = lat0 + d["loc"][:, 1] / 111.2
        lon = lon0 + d["loc"][:, 0] / (111.2 * np.cos(np.radians(lat0)))
        if z == "new_zealand":
            lon %= 360  # some are past the date line
        (south, north), (west, east) = np.percentile(lat, [0.3, 99.7]), np.percentile(lon, [0.3, 99.7])
        inside = (lat >= south) & (lat <= north) & (lon >= west) & (lon <= east)
        x, y = (lon - west) / (east - west), (north - lat) / (north - south)
        depth = d["loc"][:, 2]
        rows = np.stack([x * 255, y * 255, depth, d["mag"] * 10], 1)[inside]
        out.append(np.round(rows).clip(0, 255).astype(np.uint8))
        info[z] = {
            "quakes": len(lat),
            "drawn": int(inside.sum()),
            "deep": int((depth > 60).sum()),
            "shape": round((east - west) * np.cos(np.radians((south + north) / 2)) / (north - south), 3),
            "bounds": [round(float(v), 3) for v in (south, north, west, east)],
        }
        print(z, info[z])
    np.concatenate(out).tofile(OUT / "quakes.bin")
    (OUT / "quakes.json").write_text(json.dumps(info, separators=(",", ":")))


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    save = lambda name, v: (OUT / f"note_{name}.json").write_text(json.dumps(v, separators=(",", ":")))
    data = {z: load(z) for z in TRAIN_REGIONS}
    save("alarms", alarms(data))

    d, mu, _, counted = data["chile"]  # the region where the model was most wrong
    raw, corrected, history = memory(d, mu, counted)
    group = 25
    k = len(raw) // group
    means = lambda v: np.round(v[: k * group].astype(float).reshape(k, group).mean(1), 3).tolist()
    station = history[STATION]
    print(
        "memory, Chile:",
        len(raw),
        "quakes; station",
        STATION,
        "with",
        len(station),
        "quakes, mean mistake",
        round(float(np.mean([b for b, _ in station])), 2),
    )
    save(
        "memory",
        {
            "group": group,
            "raw": means(raw),
            "corrected": means(corrected),
            "station": {"lat": STATION[0], "lon": STATION[1], "quakes": np.round(station[:120], 2).tolist()},
        },
    )
    save("twins", twins())
    for region in ("romania", "alaska"):
        final_test(region)
    where()


if __name__ == "__main__":
    main()
