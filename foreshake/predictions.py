"""The vote of the models on every unseen region, saved once for all comparisons: python -m foreshake.predictions [--name final] [--seed 0 1 2 3 4]

Output: results/votes_<name>_<region>.npz, with mean and spread for magnitude, location and shaking at each moment,
with every station ("with") and with 40% of them hidden ("without").
"""

import argparse

import numpy as np

from foreshake.evaluate import load_models, predict
from foreshake.regions import ROOT, TRAIN_REGIONS
from foreshake.train import load_region

times = [1, 3, 5, 10, 20]


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--name", default="final")
    p.add_argument("--seed", type=int, nargs="+", default=[0, 1, 2, 3, 4])
    arg = p.parse_args()
    (ROOT / "results").mkdir(exist_ok=True)
    for z in TRAIN_REGIONS:
        models, r = load_models([f"{arg.name}_without_{z}_{s}" for s in arg.seed]), {}
        for hidden in (False, True):
            d = load_region(z, physics=True, held_out=z, hidden=hidden)
            for t in times:
                for quantity, (mu, sigma) in predict(models, d, t).items():
                    label = f"{quantity}_{'without' if hidden else 'with'}_{t}"
                    r[label], r[label + "_s"] = mu.astype(np.float32), sigma.astype(np.float32)
        np.savez(ROOT / "results" / f"votes_{arg.name}_{z}.npz", **r)
        print(z, flush=True)


if __name__ == "__main__":
    main()
