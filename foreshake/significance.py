"""How certain the difference from the classical method is: python -m foreshake.significance name_seed[+name_seed...] ... [--t 5] [--held-out region | --romania]

Quakes are resampled 2000 times (bootstrap). If the 95% interval doesn't contain 0, the difference isn't luck.
Negative values mean the model is wrong by less than the classical method.
"""

import argparse

import numpy as np

from foreshake.evaluate import classical_prediction, load_models, predict
from foreshake.regions import TRAIN_REGIONS, UNSEEN_REGION
from foreshake.train import concat, load_region


def errors_per_quake(d, mag, loc, pga, t):
    ahead = d["pga_mask"] & (d["t_peak"] > t)
    e = np.abs(pga - d["pga"]) * ahead
    return {
        "magnitude": np.abs(mag - d["mag"]),
        "loc_km": np.hypot(*(loc[:, :2] - d["loc"][:, :2]).T),
        "shaking": (e.sum(1), ahead.sum(1)),
    }


def measure(name, e, i):
    if name == "shaking":
        return e[0][i].sum(-1) / e[1][i].sum(-1)
    return np.median(e[i], -1) if name == "loc_km" else e[i].mean(-1)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("names", nargs="+")
    p.add_argument("--t", type=int, default=5)
    p.add_argument("--romania", action="store_true")
    p.add_argument("--held-out", choices=TRAIN_REGIONS, help="test on the region left out of training")
    arg = p.parse_args()
    if arg.held_out or arg.romania:
        d = load_region(arg.held_out or UNSEEN_REGION, physics=True, held_out=arg.held_out)
    else:
        d = concat([load_region(z, "test", True) for z in TRAIN_REGIONS])
    n = len(d["mag"])
    resamples = np.random.default_rng(42).integers(0, n, (2000, n))
    classical = errors_per_quake(d, *classical_prediction(d, arg.t), arg.t)
    print(
        f"{n} quakes, at {arg.t} s | classical: "
        + ", ".join(f"{m} {measure(m, e, np.arange(n)):.3f}" for m, e in classical.items())
    )
    for name in arg.names:
        r = predict(load_models(name.split("+")), d, arg.t)
        e = errors_per_quake(d, r["mag"][0][:, 0], r["loc"][0], r["pga"][0][..., 0], arg.t)
        print(f"  {name}")
        for m in classical:
            a, c = measure(m, e[m], np.arange(n)), measure(m, classical[m], np.arange(n))
            diff = measure(m, e[m], resamples) / measure(m, classical[m], resamples) - 1
            print(
                f"    {m:12s} {a:6.3f}  {100 * (a / c - 1):+5.0f}%  [{100 * np.quantile(diff, 0.025):+.0f}%, {100 * np.quantile(diff, 0.975):+.0f}%]"
            )


if __name__ == "__main__":
    main()
