"""Compare the transformer with the classical method: python -m foreshake.evaluate name_seed [name_seed ...] [--romania]

Two tests: newer quakes from the training regions and, only with --romania, the region the model has never seen.
Shaking is judged only at stations whose peak hasn't come yet at time t (otherwise it wouldn't be a prediction).
Several models are averaged. Results go to results/.
"""

import json
import sys

import numpy as np
import torch

from foreshake.model import Foreshake
from foreshake.regions import ROOT, TRAIN_REGIONS, UNSEEN_REGION
from foreshake.team import Team
from foreshake.train import CLASSICAL_KEYS, PHYSICS_TIMES, SCALE, device, load_region, prepare_batch, to_device

times = [1, 3, 5, 10, 20]


def load_models(name):
    models = []
    for n in name:
        f = torch.load(ROOT / "models" / f"{n}.pt", map_location=device)
        if "settings" not in f and "kind" not in f:  # checkpoints from the first experiments
            f = {"settings": {"physics": "f_point.weight" in f}, "weights": f}
        m = (Team() if f.get("kind") == "team" else Foreshake(**f["settings"])).to(device)
        m.load_state_dict(f["weights"])
        models.append(m.eval())
    return models


@torch.no_grad()
def predict(models, d, t):
    """Mean and spread of the model mixture: {mag, loc, pga}, each (mu, sigma). t: one for all quakes or one each."""
    g = to_device(
        {
            k: d[k]
            for k in ("x", "pos", "mask", "pga_mask", "arrival", "pga", "mag", "loc", "peaks", *CLASSICAL_KEYS)
            if k in d
        }
    )
    n = len(d["mag"])
    everything, times = [], torch.tensor(np.broadcast_to(np.float32(t), n).copy(), device=device)
    for m in models:
        chunks = []
        for idx in torch.arange(n, device=device).split(64):
            tt = times[idx]
            x, a, pos, seen, _, physics = prepare_batch(g, idx, tt)
            physics = physics if hasattr(m, "f_point") else None
            chunks.append([v.float().cpu().numpy() for v in m(x, a, pos, seen, tt, pos, physics)])
        everything.append([np.concatenate([b[i] for b in chunks]) for i in range(3)])

    result = {}
    for i, (name, scale, shift) in enumerate((("mag", 1, 5), ("loc", SCALE, 0), ("pga", 1, 0))):
        mu, ls = zip(*(np.split(r[i], 2, -1) for r in everything))
        mu, var = np.stack(mu), np.exp(np.clip(np.stack(ls), -4, 3)) ** 2
        mean_ = mu.mean(0)
        result[name] = (mean_ * scale + shift, np.sqrt((var + mu**2).mean(0) - mean_**2) * scale)
    return result


def classical_prediction(d, t):
    k = PHYSICS_TIMES.index(t)  # computed once, by foreshake.physics
    return d["c_mag"][:, k], d["c_loc"][:, k], d["c_pga"][:, k]


def errors(d, mag, loc, pga, t):
    ahead = d["pga_mask"] & (d["t_peak"] > t)
    e = (pga - d["pga"])[ahead]
    return {
        "magnitude": np.mean(np.abs(mag - d["mag"])),
        "loc_km": np.median(np.hypot(*(loc[:, :2] - d["loc"][:, :2]).T)),
        "depth_km": np.median(np.abs(loc[:, 2] - d["loc"][:, 2])),
        "shaking": np.mean(np.abs(e)),
        "shaking_bias": np.mean(e),
        "n_stations": int(ahead.sum()),
    }


def main():
    name = [a for a in sys.argv[1:] if a != "--romania"] or ["final_0"]
    models = load_models(name)
    usual_mag = np.median(np.concatenate([load_region(z, "train")["mag"] for z in TRAIN_REGIONS]))
    tests = {z: load_region(z, "test", physics=True) for z in TRAIN_REGIONS}
    tests["known regions"] = {k: np.concatenate([tests[z][k] for z in TRAIN_REGIONS]) for k in tests[TRAIN_REGIONS[0]]}
    if "--romania" in sys.argv:
        tests[UNSEEN_REGION + " (unseen)"] = load_region(UNSEEN_REGION, physics=True)

    results = {}
    for test, d in tests.items():
        print(
            f"\n=== {test}: {len(d['mag'])} quakes (always guessing magnitude {usual_mag:.1f}: error "
            f"{np.mean(np.abs(d['mag'] - usual_mag)):.2f}) ==="
        )
        print(
            "   t | magnitude: classical transf | loc km: classical transf | future shaking: classical transf | 90% coverage"
        )
        results[test] = {}
        for t in times:
            c = errors(d, *classical_prediction(d, t), t)
            p = predict(models, d, t)
            r = errors(d, p["mag"][0][:, 0], p["loc"][0], p["pga"][0][..., 0], t)
            ahead = d["pga_mask"] & (d["t_peak"] > t)
            r["coverage90_mag"] = np.mean(np.abs(p["mag"][0][:, 0] - d["mag"]) < 1.645 * p["mag"][1][:, 0])
            r["coverage90_shaking"] = np.mean(
                (np.abs(p["pga"][0][..., 0] - d["pga"]) < 1.645 * p["pga"][1][..., 0])[ahead]
            )
            results[test][t] = {"classical": c, "transformer": r}
            print(
                f"{t:3d}s |        {c['magnitude']:.2f}   {r['magnitude']:.2f}      |   {c['loc_km']:5.0f}  {r['loc_km']:5.0f}      |"
                f"          {c['shaking']:.2f}   {r['shaking']:.2f}               | M {r['coverage90_mag'] * 100:.0f}%, "
                f"shaking {r['coverage90_shaking'] * 100:.0f}%"
            )

    (ROOT / "results").mkdir(exist_ok=True)
    (ROOT / "results" / ("_".join(name) + ".json")).write_text(json.dumps(results, indent=1, default=float))


if __name__ == "__main__":
    main()
