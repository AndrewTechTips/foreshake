"""Files for the things to try on the site: python scripts/export_play.py (after export_web.py and the final tests)

web/public/data/<name>_sound.bin  one station of a replayed quake, 50 values per second, to be played 30 times faster
web/public/data/guess.json, .bin  ten quakes from the final tests, for guessing the magnitude against the model
web/public/data/depths.bin        P wave times for quakes between 60 and 200 km deep, where the ones in Vrancea start
"""

import json
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from export_web import OUT, STEP

from foreshake.prepare import CONFIRM
from foreshake.regions import RATE, ROOT, SECONDS_BEFORE, SET_DIR
from foreshake.replay import QUAKES

SOUNDS = {  # clear recordings with a lot above 5 Hz, which is what can be heard once they are sped up
    "vrancea_2018": "PLOR6",
    "vrancea_2024": "PLOR",
    "vrancea_2026": "PANC",
    "iniskin_2016": "BRLK",
    "anchorage_2018": "K203",
}
BEFORE, LONG = 2, 62  # seconds before the P wave, and in all

SEED = 2026
AT = 5  # seconds after the first detection
LINES = 6  # recordings shown for each quake
FINE, COARSE = 25, 10  # values per second, while guessing and after
GROUPS = [(4, 4.5), (4.5, 5), (5, 5.5), (5.5, 6), (6, 9)]  # two quakes from each, so the small ones don't fill the list

SOURCES = np.arange(60, 201, STEP)  # km
DEPTHS = np.arange(0, 231, STEP)


def whole(z):
    """As int16, using the full range."""
    return np.round(z / np.abs(z).max() * 32767).astype("<i2")


def sounds():
    for name, station in SOUNDS.items():
        q = json.loads((OUT / f"{name}.json").read_text())
        P = q["t0"] + next(s["P"] for s in q["stations"] if s["name"] == station)
        with np.load(QUAKES[name][1]) as f:
            z = f["x"][list(f["names"]).index(station), 0].astype(float)
        start = round((SECONDS_BEFORE + P - BEFORE) * RATE)
        z = z[start : start + LONG * RATE] - np.median(z[:200])
        whole(z).tofile(OUT / f"{name}_sound.bin")
        print(name, station, len(z) / RATE, "s")


def peaks(z, step):
    """The largest value of every step, with its sign."""
    z = z[: len(z) // step * step].reshape(-1, step)
    return z[np.arange(len(z)), np.abs(z).argmax(1)]


def pick():
    """Two quakes from each group, one from each country where there is one. Drawn once with a fixed seed, not chosen by result."""
    rng, sets, chosen = np.random.default_rng(SEED), {}, []
    replayed = {json.loads((OUT / f"{n}.json").read_text())["time"][:16] for n in QUAKES}
    for region in ("romania", "alaska"):
        d = dict(np.load(SET_DIR / f"prepared_{region}.npz"))
        heard = (d["mask"] & (d["arrival"] <= AT - CONFIRM)).sum(1)
        new = np.array([str(t)[:16] not in replayed for t in d["time"]])
        sets[region] = d, np.flatnonzero((heard >= 4) & new)
    for low, high in GROUPS:
        left = {
            r: rng.permutation([i for i in ok if low <= round(float(d["mag"][i]), 1) < high]).tolist()
            for r, (d, ok) in sets.items()
        }
        print(f"  {low} to {high}:", {r: len(v) for r, v in left.items()}, "to draw from")
        order = [r for r in ("romania", "alaska") if left[r]]
        order = [order[0], order[-1]]
        chosen += [(r, int(left[r].pop())) for r in order]
    return sets, chosen


def guess():
    sets, chosen = pick()
    quakes, signals = [], []
    for region, i in chosen:
        d = sets[region][0]
        r = np.load(ROOT / "results" / f"{region}_final.npy", allow_pickle=True).item()[f"with_{AT}"]
        x = np.load(SET_DIR / f"prepared_{region}_x.npy", mmap_mode="r")[i, :, 0].astype(float)
        heard = np.flatnonzero(d["mask"][i] & (d["arrival"][i] <= AT - CONFIRM))
        heard = heard[np.argsort(d["arrival"][i, heard])][:LINES]
        first = heard[0]
        lines = []
        for s in heard:
            z = x[s] - np.median(x[s, : RATE // 2])
            early = z[: (AT + 1) * RATE]  # the prepared signals open one second before the first detection
            signals += [whole(peaks(early, RATE // FINE)), whole(peaks(z[len(early) :], RATE // COARSE))]
            lines.append(
                {
                    "km": round(float(np.hypot(*(d["pos"][i, s] - d["pos"][i, first])))),
                    "early": round(float(np.abs(early).max()), 3),
                    "late": round(float(np.abs(z[len(early) :]).max()), 3),
                }
            )
        quakes.append(
            {
                "region": region,
                "time": str(d["time"][i]),
                "depth": round(float(d["loc"][i, 2])),
                "magnitude": round(float(d["mag"][i]), 1),
                "model": round(float(r["mag_pred"][i]), 1),
                "stations": lines,
            }
        )
        print(
            " ",
            {k: v for k, v in quakes[-1].items() if k != "stations"},
            [(s["km"], s["early"], s["late"]) for s in lines],
        )
    miss = [abs(q["model"] - q["magnitude"]) for q in quakes]
    everything = []
    for region, (d, _) in sets.items():
        r = np.load(ROOT / "results" / f"{region}_final.npy", allow_pickle=True).item()[f"with_{AT}"]
        everything.append(np.abs(r["mag_pred"] - d["mag"])[d["mag"] >= 4])
    print(
        f"  the model misses these by {np.mean(miss):.2f}, all quakes from 4 up by {np.concatenate(everything).mean():.2f}"
    )
    np.concatenate(signals).tofile(OUT / "guess.bin")
    out = {"fine": FINE, "coarse": COARSE, "before": 1, "at": AT, "quakes": quakes}
    (OUT / "guess.json").write_text(json.dumps(out, separators=(",", ":")))


def times_from(depth):
    from export_web import travel

    t = travel(depth, DEPTHS[-1])
    assert t["depths"] == DEPTHS.tolist()
    return t["P"]


def depths():
    with ProcessPoolExecutor(8) as pool:
        P = np.array(list(pool.map(times_from, SOURCES.tolist())))
    np.round(P * 100).astype("<u2").tofile(OUT / "depths.bin")  # hundredths of a second
    print("depths", P.shape, "up to", P.max(), "s")


if __name__ == "__main__":
    sounds()
    guess()
    depths()
