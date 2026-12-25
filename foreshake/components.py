"""What each piece of the model brings, and how we compare with TEAM: python -m foreshake.components [--seed 0 1]

Compares the models trained by scripts/train_components.sh, each on the region it hasn't seen. Every variant votes with the same
seeds. Plus = without that piece the model is wrong by more. Predictions stay in results/components/.
"""

import argparse

import numpy as np

from foreshake.evaluate import load_models, predict
from foreshake.regions import ROOT, TRAIN_REGIONS
from foreshake.train import load_region

VARIANTS = ["physics", "attention", "geometry", "signal", "peaks", "team"]
times = [5, 10]
OUT_DIR = ROOT / "results" / "components"


def predictii(variant, region, seed, data):
    name = f"components_{variant}_without_{region}_{seed}"
    path = OUT_DIR / f"{name}.npz"
    if not path.exists():
        m, r = load_models([name]), {}
        for hidden, d in data.items():
            for t in times:
                p = predict(m, d, t)
                r[f"pga_{hidden}_{t}"], r[f"mag_{hidden}_{t}"] = (
                    p["pga"][0][..., 0].astype(np.float32),
                    p["mag"][0][:, 0].astype(np.float32),
                )
        np.savez(path, **r)
    with np.load(path) as f:
        return {k: f[k] for k in f.files}


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--seed", type=int, nargs="+", default=[0, 1])
    arg = p.parse_args()
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    E, deep = (
        {},
        {},
    )  # E[variant, region, hidden] = each quake's error at each moment, number of places, magnitude error
    for z in TRAIN_REGIONS:
        data = {a: load_region(z, physics=True, held_out=z, hidden=a) for a in (False, True)}
        deep[z] = data[False]["loc"][:, 2] >= 60
        for v in ["full", *VARIANTS]:
            if not all((ROOT / "models" / f"components_{v}_without_{z}_{s}.pt").exists() for s in arg.seed):
                continue
            q = [predictii(v, z, s, data) for s in arg.seed]
            for a, d in data.items():
                w = [d["pga_mask"] & (d["t_peak"] > t) for t in times]
                votes = lambda k, t: np.mean([r[f"{k}_{a}_{t}"] for r in q], 0)
                E[v, z, a] = (
                    np.stack([(np.abs(votes("pga", t) - d["pga"]) * m).sum(1) for t, m in zip(times, w)]),
                    np.stack([m.sum(1) for m in w]),
                    np.stack([np.abs(votes("mag", t) - d["mag"]) for t in times]),
                )
        print(z, flush=True)

    rng = np.random.default_rng(42)
    for group in ("all", "deep (over 60 km)"):
        for a in (False, True):
            print(
                f"\n=== {group}, {'WITHOUT' if a else 'with'} station: shaking error against the full model, mean of 5 s and 10 s; vote of seeds {arg.seed} ==="
            )
            for v in VARIANTS:
                regions = [z for z in TRAIN_REGIONS if (v, z, a) in E and (group == "all" or deep[z].sum() > 100)]
                if not regions:
                    continue
                diffs, samples, mag = [], [], []
                for z in regions:
                    i = np.flatnonzero(deep[z]) if group != "all" else np.arange(len(deep[z]))
                    n = np.c_[i, rng.choice(i, (len(i), 1000))]  # first column: the quakes as they are
                    er = lambda q: (E[q, z, a][0][:, n].sum(1) / E[q, z, a][1][:, n].sum(1)).mean(0)
                    r = 100 * (er(v) / er("full") - 1)
                    diffs.append(r[0]), samples.append(r[1:])
                    mag.append(100 * (E[v, z, a][2][:, i].mean() / E["full", z, a][2][:, i].mean() - 1))
                m = np.mean(samples, 0)
                name = "TEAM" if v == "team" else f"without {v}"
                print(
                    f"  {name:15s} {np.mean(diffs):+6.1f}% [{np.quantile(m, 0.025):+.1f}, {np.quantile(m, 0.975):+.1f}]   by region: "
                    + "  ".join(f"{z} {x:+.1f}%" for z, x in zip(regions, diffs))
                    + f"   | magnitude {np.mean(mag):+.1f}%"
                )


if __name__ == "__main__":
    main()
