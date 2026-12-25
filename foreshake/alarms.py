"""False alarms: python -m foreshake.alarms [--name final] [--seed 0 1 2 3 4]

1. Real quakes: how many strongly shaken places each method catches and how many alarms are false (after baselines).
2. Quiet: the real signal before the P wave, at stations it reaches after at least 11 s. We count how often the detector
   fires for nothing and look at what the model says then.
3. Quiet with a false detection planted at three neighbouring stations: does the model cry wolf when the detector is wrong?
Each country is judged by the models that haven't seen it.
"""

import argparse
import json
from concurrent.futures import ProcessPoolExecutor

import numpy as np

from foreshake.classical import ClassicalMethod
from foreshake.evaluate import load_models, predict
from foreshake.physics import one_quake
from foreshake.prepare import (
    N_INPUT,
    N_STATIONS,
    PHYSICS_TIMES,
    RATE,
    associate,
    detect,
    p_time,
    peaks_until,
    to_km,
    travel_times,
)
from foreshake.regions import ROOT, SECONDS_BEFORE, SET_DIR, TRAIN_REGIONS
from foreshake.train import concat, load_region, s_arrival

QUIET = 16  # seconds from the start of the file; the quake happens at second 5
ALARM_LEVEL = 1.0  # log10: 10 cm/s^2, shaking everyone clearly feels


def quiet_window(job):
    """The signal of a quiet network, the detector's false detection (if any) and one planted by us."""
    path, T, cleaning = job
    with np.load(path) as d:
        info, stations, names = json.loads(str(d["info"])), d["stations"], d["names"]
        if info["id"] in cleaning["overlapping"] or info["id"] in cleaning["duplicates"]:
            return None
        P = p_time(
            T, max(info["depth"], 0), np.hypot(*to_km(stations[:, 0], stations[:, 1], info["lat"], info["lon"]).T)
        )
        ok = (P + SECONDS_BEFORE - 1.5 >= QUIET) & ~np.isin(names, list(cleaning["stations"]))
        if ok.sum() < 6:
            return None
        x = d["x"][ok].astype(np.float32)[:, :, : QUIET * RATE]
    km = to_km(stations[ok, 0], stations[ok, 1], *stations[ok][0])
    D = np.linalg.norm(km[:, None] - km[None], axis=-1)
    g = associate([detect(z) for z in x[:, 0]], D)
    real = make_input(x, km, g[0], g[1]) if g else None
    # three neighbouring stations that "detect" something, with delays a P wave could have
    rng = np.random.default_rng(int(P[0] * 1e6))
    i = rng.integers(len(x))
    three = np.argsort(D[i])[:3]
    arrival = np.full(len(x), np.nan)
    arrival[three] = rng.uniform(0, 5.5) + D[i, three] / 6 * rng.random(3)
    arrival[i] = np.nanmin(arrival)
    return {"real": real, "planted": make_input(x, km, i, arrival), "count": int(ok.sum()), "time": info["time"][:10]}


def make_input(x, km, first, arrival):
    t0, k = arrival[first], len(x)
    start = int(round((t0 + SECONDS_BEFORE - 1) * RATE))
    padded = np.zeros((k, 3, start + N_INPUT + RATE), np.float32)
    padded[:, :, : x.shape[2]] = x - x[:, :, :50].mean(-1, keepdims=True)
    X, peaks = np.zeros((N_STATIONS, 3, N_INPUT), np.float16), np.zeros((N_STATIONS, len(PHYSICS_TIMES), 2), np.float32)
    X[:k], peaks[:k] = padded[:, :, start : start + N_INPUT], peaks_until(padded, start)
    pos, sos, mask = (
        np.zeros((N_STATIONS, 2), np.float32),
        np.full(N_STATIONS, np.nan, np.float32),
        np.arange(N_STATIONS) < k,
    )
    pos[:k], sos[:k] = km - km[first], arrival - t0
    return {"x": X, "peaks": peaks, "pos": pos, "arrival": sos, "mask": mask, "left": QUIET - SECONDS_BEFORE - t0}


def answer(windows, classical, models, t):
    """The largest shaking predicted at any station and the magnitude, for the classical method and the transformer."""
    windows = [f for f in windows if f["left"] >= t]
    if not windows:
        return None
    d = {k: np.stack([f[k] for f in windows]) for k in ("x", "peaks", "pos", "arrival", "mask")}
    with ProcessPoolExecutor(6) as p:
        loc, pd, expected = (
            np.stack(v)
            for v in zip(
                *p.map(
                    one_quake,
                    [(classical, d["x"][i], d["pos"][i], d["arrival"][i], d["mask"][i]) for i in range(len(windows))],
                    chunksize=20,
                )
            )
        )
    mag = np.array(
        [[classical.magnitude(pd[i, k], loc[i, k], d["pos"][i]) for k in range(loc.shape[1])] for i in range(len(loc))]
    )
    pga = np.array(
        [
            [
                classical.pga_features(mag[i, k], loc[i, k], d["pos"][i]) @ classical.pga_weights
                for k in range(loc.shape[1])
            ]
            for i in range(len(loc))
        ]
    )
    n = len(loc)
    d |= {
        "c_mag": mag,
        "c_loc": loc,
        "c_pga": pga,
        "c_arrival": expected,
        "c_arrival_s": s_arrival(d["pos"], loc, expected),
        "pga_mask": d["mask"],
        "pga": np.zeros((n, N_STATIONS)),
        "mag": np.zeros(n),
        "loc": np.zeros((n, 3)),
    }
    r, k = predict(models, d, t), PHYSICS_TIMES.index(t)
    top = lambda v: np.where(d["mask"], v, -9).max(1)
    return {"classical": (top(pga[:, k]), mag[:, k]), "transformer": (top(r["pga"][0][..., 0]), r["mag"][0][:, 0])}


def real_quakes():
    R = np.load(ROOT / "results" / "baselines.npy", allow_pickle=True).item()
    print(
        "1. Places where shaking passes the level after time t. caught = how many of them; false = how many alarms don't come true"
    )
    for hidden in (False, True):
        for t in (3, 5, 10):
            parts = [R[z, hidden, t] for z in TRAIN_REGIONS]
            truth = np.concatenate([p["truth"][p["counted"]] for p in parts])
            for level in (1.0, np.log10(50)):
                y = truth >= level
                row = []
                for m in ("plum", "classical", "small_net", "transformer"):
                    a = np.concatenate([p[m][p["counted"]] for p in parts]) >= level
                    row.append(
                        f"{m} {100 * (a & y).sum() / y.sum():3.0f}% / {100 * (a & ~y).sum() / max(a.sum(), 1):3.0f}%"
                    )
                print(
                    f"  {'without' if hidden else 'with   '} station {t:2d} s, above {10**level:.0f} cm/s2 ({y.sum():4d} places): caught / false   "
                    + "   ".join(row)
                )
    # per quake: no place shook hard, yet the method raises an alarm somewhere
    for t in (3, 5, 10):
        row = []
        for m in ("classical", "small_net", "transformer"):
            a = b = 0
            for z in TRAIN_REGIONS:
                p, prepared = R[z, False, t], np.load(SET_DIR / f"prepared_{z}.npz")
                weak = ~((prepared["pga"] >= ALARM_LEVEL) & prepared["pga_mask"]).any(1)
                a, b = a + (((p[m] >= ALARM_LEVEL) & p["counted"]).any(1) & weak).sum(), b + weak.sum()
            row.append(f"{m} {100 * a / b:.2f}%")
        print(
            f"  {t:2d} s: of {b} quakes with no shaking above 10 cm/s2, these raise an alarm somewhere: "
            + "   ".join(row)
        )


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--name", default="final")
    p.add_argument("--seed", type=int, nargs="+", default=[0, 1, 2, 3, 4])
    arg = p.parse_args()
    real_quakes()
    T, cleaning = travel_times(), json.loads((SET_DIR / "cleaning.json").read_text())
    print("\n2-3. Quiet (shaking = the largest predicted at any station, cm/s2: median and maximum)")
    for z in TRAIN_REGIONS:
        with ProcessPoolExecutor(6) as ex:
            f = [
                r
                for r in ex.map(
                    quiet_window, [(q, T, cleaning[z]) for q in sorted((SET_DIR / z).glob("*.npz"))], chunksize=16
                )
                if r
            ]
        hours = len(f) * (QUIET - 5) / 3600  # the detector needs 5 s to warm up
        false_starts = [r for r in f if r["real"]]
        print(
            f"{z}: {hours:.1f} hours of quiet, {np.mean([r['count'] for r in f]):.0f} stations; the detector fires {len(false_starts)} times "
            f"({len(false_starts) / hours:.1f} per hour), on {len({r['time'] for r in false_starts})} different days"
        )
        classical = ClassicalMethod().fit(concat([load_region(y, "train") for y in TRAIN_REGIONS if y != z]))
        models = load_models([f"{arg.name}_without_{z}_{s}" for s in arg.seed])
        rng = np.random.default_rng(0)
        for label, batch in (
            ("fired for nothing", [r["real"] for r in false_starts]),
            ("planted detection", [f[i]["planted"] for i in rng.permutation(len(f))[:600]]),
        ):
            for t in (3, 5):
                r = answer(batch, classical, models, t)
                if r:
                    print(
                        f"   {label:20s} {t} s, {len(r['classical'][0]):3d} cases: "
                        + "   ".join(
                            f"{m}: M {np.median(M):.1f} (max {M.max():.1f}), shaking {10 ** np.median(g):.2f} (max {10 ** g.max():.1f}), alarms {(g >= ALARM_LEVEL).sum()}"
                            for m, (g, M) in r.items()
                        ),
                        flush=True,
                    )


if __name__ == "__main__":
    main()
