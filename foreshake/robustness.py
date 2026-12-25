"""What happens when stations fail or get noisy: python -m foreshake.robustness --region chile, then --table

We damage the raw signal and redo the whole path: detection, classical method, model. The true shaking is the one from before
the damage. Each region is judged by the models that haven't seen it.
"""

import argparse
import json
import zlib
from concurrent.futures import ProcessPoolExecutor
from functools import partial

import numpy as np
from scipy.signal import butter, sosfilt

from foreshake.baselines import features, fit_small_net, measured
from foreshake.classical import ClassicalMethod
from foreshake.evaluate import load_models, predict
from foreshake.physics import one_quake
from foreshake.prepare import (
    MAX_SPREAD,
    N_INPUT,
    N_STATIONS,
    PHYSICS_TIMES,
    associate,
    detect,
    p_time,
    peaks_until,
    quake_peak,
    to_km,
    travel_times,
)
from foreshake.regions import RATE, ROOT, SECONDS_BEFORE, SET_DIR, TRAIN_REGIONS
from foreshake.train import concat, hide, load_region, s_arrival

SCENARIOS = [
    "full",
    "missing 25%",
    "missing 50%",
    "missing 75%",
    "first 3 fail",
    "noise 0.01",
    "noise 0.05",
    "noise 0.2",
    "wrong scale",
    "wrong clock",
]
times = [5.0, 10.0]
OUT_DIR = ROOT / "results" / "robustness"
noise_filter = butter(2, (1, 15), "bandpass", fs=RATE, output="sos")


def damage(x, P, scenario, rng):
    # returns the damaged signal and the stations still working
    k, working = len(x), np.ones(len(x), bool)
    if scenario.startswith("missing"):
        working[rng.permutation(k)[: round(k * int(scenario.split()[1][:-1]) / 100)]] = False
    elif scenario == "first 3 fail":
        working[np.argsort(P)[:3]] = False
    elif scenario.startswith("noise"):
        z = sosfilt(noise_filter, rng.standard_normal(x.shape), -1)
        x = x + z / z.std(-1, keepdims=True) * float(scenario.split()[1])
    elif scenario != "full":
        x = x.copy()
        for i in rng.permutation(k)[: max(1, round(k / 10))]:
            x[i] = x[i] * 20 if scenario == "wrong scale" else np.roll(x[i], int(rng.uniform(-5, 5) * RATE), -1)
    return x.astype(np.float32), working


def prepare_quake(job):
    """One quake in every scenario: the same path as in prepare, but with a damaged signal."""
    path, T, faulty = job
    with np.load(path) as d:
        x, stations, info = d["x"].astype(np.float32), d["stations"], json.loads(str(d["info"]))
        good = ~np.isin(d["names"], faulty)
    good &= np.hypot(*to_km(stations[:, 0], stations[:, 1], *stations[0]).T) < MAX_SPREAD
    x, stations, k, h = x[good], stations[good], good.sum(), max(info["depth"], 0)
    P = p_time(T, h, np.hypot(*to_km(stations[:, 0], stations[:, 1], info["lat"], info["lon"]).T))
    pga, peak_at, trusted = quake_peak(x, P, info["magnitude"])
    km, r = to_km(stations[:, 0], stations[:, 1], *stations[0]), []
    for scenario in SCENARIOS:
        rng = np.random.default_rng(zlib.crc32((info["id"] + scenario).encode()))
        xs, working = damage(x, P, scenario, rng)
        v = np.flatnonzero(working)
        found = (
            associate([detect(z) for z in xs[v, 0]], np.linalg.norm(km[v][:, None] - km[v][None], axis=-1))
            if len(v) >= 3
            else None
        )
        if found is None:
            r.append("undetected")
            continue
        first, t0, arrival = v[found[0]], found[1][found[0]], np.full(k, np.nan)
        arrival[v] = found[1]
        start = int(round((t0 + SECONDS_BEFORE - 1) * RATE))
        if abs(t0 - P[v].min()) > 5 or start < 0 or start + N_INPUT > x.shape[2]:
            r.append("wrong detection")
            continue
        c = {
            "x": np.zeros((N_STATIONS, 3, N_INPUT), np.float16),
            "peaks": np.zeros((N_STATIONS, len(PHYSICS_TIMES), 2), np.float32),
            "pos": np.zeros((N_STATIONS, 2), np.float32),
            "arrival": np.full(N_STATIONS, np.nan, np.float32),
            "pga": np.zeros(N_STATIONS, np.float32),
            "t_peak": np.zeros(N_STATIONS, np.float32),
            "mask": np.zeros(N_STATIONS, bool),
            "pga_mask": np.zeros(N_STATIONS, bool),
        }
        c["x"][v], c["peaks"][v] = np.clip(xs[v][:, :, start : start + N_INPUT], -6e4, 6e4), peaks_until(xs[v], start)
        c["pos"][:k], c["arrival"][:k], c["mask"][:k] = (
            to_km(stations[:, 0], stations[:, 1], *stations[first]),
            arrival - t0,
            working,
        )
        c["pga"][:k], c["t_peak"][:k], c["pga_mask"][:k] = np.log10(pga + 1e-6), peak_at - t0, trusted
        epicentre = to_km(np.float64(info["lat"]), np.float64(info["lon"]), *stations[first].astype(float))
        r.append(c | {"mag": info["magnitude"], "loc": np.array([*epicentre, h], np.float32), "t0": t0})
    return r


def add_classical(d, classical, ex):
    # the classical answer only at the moments we need
    r = ex.map(
        partial(one_quake, times=times),
        [(classical, d["x"][i], d["pos"][i], d["arrival"][i], d["mask"][i]) for i in range(len(d["x"]))],
        chunksize=8,
    )
    n, k = len(d["x"]), [PHYSICS_TIMES.index(t) for t in times]
    d |= {
        "c_mag": np.zeros((n, 10), np.float32),
        "c_loc": np.zeros((n, 10, 3), np.float32),
        "c_pga": np.zeros((n, 10, N_STATIONS), np.float32),
        "c_arrival": np.zeros((n, 10, N_STATIONS), np.float32),
    }
    for i, (loc, pd, expected) in enumerate(r):
        d["c_loc"][i, k], d["c_arrival"][i, k] = loc, expected
        d["c_mag"][i, k] = [classical.magnitude(p, l, d["pos"][i]) for p, l in zip(pd, loc)]
        d["c_pga"][i, k] = [
            classical.pga_features(d["c_mag"][i, j], l, d["pos"][i]) @ classical.pga_weights for j, l in zip(k, loc)
        ]
    d["c_arrival_s"] = s_arrival(d["pos"], d["c_loc"], d["c_arrival"])
    return d


def small_net(region, t, hidden, obs):
    # the small network from baselines, fitted on the other regions with clean signal
    X, y, w = [], [], []
    for z in obs:
        d = load_region(z, "train", physics=True, held_out=region)
        _, *f = features(d, obs[z][: len(d["mag"])], int(t), hidden)
        m = d["pga_mask"] & (d["t_peak"] > t)
        if hidden:
            m &= hide(d)
        X.append(np.concatenate(f, -1)[m]), y.append(d["pga"][m])
        w.append(np.clip(4.0 ** (d["mag"] - 4), 1, 16)[:, None].repeat(m.shape[1], 1)[m])
    X, y, w = np.concatenate(X), np.concatenate(y), np.concatenate(w)
    nets = [fit_small_net(X, y, w, s) for s in range(5)]
    return lambda f: np.mean([r(f) for r in nets], 0)


def one_region(region, count):
    T, cleaning, d = (
        travel_times(),
        json.loads((SET_DIR / "cleaning.json").read_text())[region],
        np.load(SET_DIR / f"prepared_{region}.npz"),
    )
    chosen = np.sort(np.random.default_rng(0).permutation(len(d["mag"]))[:count])
    others = [z for z in TRAIN_REGIONS if z != region]
    models, result = load_models([f"final_without_{region}_{s}" for s in range(5)]), {"chosen": chosen}
    classical = ClassicalMethod().fit(concat([load_region(z, "train") for z in others]))
    obs = {z: measured(load_region(z, "train")) for z in others}
    nets = {(t, a): small_net(region, t, a, obs) for t in times for a in (False, True)}
    with ProcessPoolExecutor(3) as ex:
        prepared = list(
            ex.map(
                prepare_quake,
                [(SET_DIR / region / f"{d['id'][i]}.npz", T, list(cleaning["stations"])) for i in chosen],
                chunksize=4,
            )
        )
        for j, scenario in enumerate(SCENARIOS):
            good = [i for i, r in enumerate(prepared) if isinstance(r[j], dict)]
            q = add_classical(
                {k: np.stack([prepared[i][j][k] for i in good]) for k in prepared[good[0]][j]}, classical, ex
            )
            o = measured(q)
            r = {
                "which": np.array(good),
                "reason": np.array([v[j] if isinstance(v[j], str) else "" for v in prepared]),
                **{k: q[k] for k in ("mag", "pga", "pga_mask", "t_peak", "mask", "t0", "loc")},
            }
            for t in times:
                p, k = predict(models, q, t), PHYSICS_TIMES.index(t)
                f = np.concatenate(features(q, o, int(t), False)[1:], -1)
                shape = f.shape[:2]
                small = [nets[t, a](f.reshape(-1, f.shape[-1])).reshape(shape) for a in (False, True)]
                r[t] = {
                    "transformer": p["pga"][0][..., 0],
                    "classical": q["c_pga"][:, k],
                    "small_net": np.where(q["mask"], *small),
                    "mag_transformer": p["mag"][0][:, 0],
                    "mag_classical": q["c_mag"][:, k],
                }
            result[scenario] = r
            print(f"{region}, {scenario}: {len(good)} out of {count}", flush=True)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    np.save(OUT_DIR / f"{region}.npy", result, allow_pickle=True)


def table():
    R = {z: np.load(OUT_DIR / f"{z}.npy", allow_pickle=True).item() for z in TRAIN_REGIONS}
    M = {z: np.load(SET_DIR / f"prepared_{z}.npz")["mag"][R[z]["chosen"]] for z in TRAIN_REGIONS}
    methods, rng = ("classical", "small_net", "transformer"), np.random.default_rng(42)
    for t in times:
        print(
            f"\n=== {t:.0f} s after the first detection. Shaking error where the station works; growth is against the full network, at the same places ==="
        )
        for s in SCENARIOS:
            e, base, dead_errors, mag, found_all, delay = [], [], [], [], [], []
            for z in TRAIN_REGIONS:
                r, c = R[z][s], R[z]["full"]
                _, a, b = np.intersect1d(r["which"], c["which"], return_indices=True)
                w = c["pga_mask"][b] & (c["t_peak"][b] > t) & (r["t_peak"][a] > t)
                alive, dead = w & r["mask"][a], w & ~r["mask"][a]
                er = lambda q, i, m, loc: (np.abs(q[t][m][i] - q["pga"][i]) * loc).sum(1)
                e.append(np.stack([er(r, a, m, alive) for m in methods] + [alive.sum(1)]))
                base.append(np.stack([er(c, b, m, alive) for m in methods]))
                dead_errors.append(np.stack([er(r, a, m, dead) for m in methods] + [dead.sum(1)]))
                mag.append(
                    np.stack(
                        [
                            np.abs(q[t][f"mag{m}"][i] - q["mag"][i])
                            for q, i in ((r, a), (c, b))
                            for m in ("Transformer", "Classical")
                        ]
                    )
                )
                found_all.append(np.isin(np.arange(len(M[z])), r["which"])), delay.append(r["t0"][a] - c["t0"][b])
            e, base, dead_errors, mag, found_all, delay = (
                np.concatenate(e, 1),
                np.concatenate(base, 1),
                np.concatenate(dead_errors, 1),
                np.concatenate(mag, 1),
                np.concatenate(found_all),
                np.concatenate(delay),
            )
            i = rng.integers(0, e.shape[1], (2000, e.shape[1]))
            ratio = lambda x, y: (
                f"{100 * (x.sum() / y.sum() - 1):+5.1f}% [{100 * np.quantile(x[i].sum(1) / y[i].sum(1) - 1, 0.025):+.0f}, {100 * np.quantile(x[i].sum(1) / y[i].sum(1) - 1, 0.975):+.0f}]"
            )
            is_large = np.concatenate([M[z] for z in TRAIN_REGIONS]) >= 4.5
            print(
                f"{s:14s} detected {100 * found_all.mean():3.0f}% (above 4.5: {100 * found_all[is_large].mean():3.0f}%), later by {np.mean(delay):+.1f} s | "
                + " ".join(f"{m} {e[k].sum() / e[3].sum():.3f}" for k, m in enumerate(methods))
                + f" | transformer grows {ratio(e[2], base[2])}, small network {ratio(e[1], base[1])}, classical {ratio(e[0], base[0])}"
                f" | against classical {ratio(e[2], e[0])}, against small network {ratio(e[2], e[1])}"
                + (
                    " | where the station failed: "
                    + " ".join(f"{m} {dead_errors[k].sum() / dead_errors[3].sum():.3f}" for k, m in enumerate(methods))
                    if dead_errors[3].sum()
                    else ""
                )
                + f" | magnitude {mag[0].mean():.3f} (full {mag[2].mean():.3f}), classical {mag[1].mean():.3f} (full {mag[3].mean():.3f})"
            )


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--region", choices=TRAIN_REGIONS)
    p.add_argument("--count", type=int, default=400)
    p.add_argument("--table", action="store_true")
    arg = p.parse_args()
    table() if arg.table else one_region(arg.region, arg.count)
