"""How much the 90% intervals must be widened in an unseen country: python -m foreshake.calibrate [--name final] [--seed 0 1 2 3 4]

Abroad the model is too sure of itself. For every held-out region we compute how much wider the interval should have been to
hold 90% of the values. A new country gets the factor of the hardest region; here each region is checked with the factor of
the other three. Output, for the final test: models/calibration.json
"""

import argparse
import json

import numpy as np

from foreshake.evaluate import load_models, predict, times
from foreshake.regions import ROOT, TRAIN_REGIONS
from foreshake.train import load_region


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--name", default="final")
    p.add_argument("--seed", type=int, nargs="+", default=[0, 1, 2, 3, 4])
    arg = p.parse_args()
    residuals = {}  # (quantity, hidden stations, time) -> region -> |error| / sigma
    for z in TRAIN_REGIONS:
        models = load_models([f"{arg.name}_without_{z}_{s}" for s in arg.seed])
        for hidden in (False, True):
            d = load_region(z, physics=True, held_out=z, hidden=hidden)
            for t in times:
                r = predict(models, d, t)
                ahead = d["pga_mask"] & (d["t_peak"] > t)
                (mag, s_mag), (pga, s_pga) = r["mag"], r["pga"]
                residuals.setdefault(("magnitude", hidden, t), {})[z] = np.abs(mag[:, 0] - d["mag"]) / s_mag[:, 0]
                residuals.setdefault(("shaking", hidden, t), {})[z] = (np.abs(pga[..., 0] - d["pga"]) / s_pga[..., 0])[
                    ahead
                ]

    factors = {}
    print("coverage of the 90% interval, before -> after\n" + " " * 29 + "".join(f"{z:>17s}" for z in TRAIN_REGIONS))
    for (quantity, hidden, t), pe in residuals.items():
        f = {z: max(1.0, float(np.quantile(a, 0.9) / 1.645)) for z, a in pe.items()}
        row = "".join(
            f"{100 * np.mean(a < 1.645):8.0f} -> {100 * np.mean(a < 1.645 * max(f[y] for y in f if y != z)):3.0f}% "
            for z, a in pe.items()
        )
        print(f"{quantity:12s}{'without' if hidden else 'with':>5s} station {t:2d}s {row}")
        factors[f"{quantity}_{'without' if hidden else 'with'}_{t}"] = round(max(f.values()), 3)
    (ROOT / "models" / "calibration.json").write_text(json.dumps(factors, indent=1))


if __name__ == "__main__":
    main()
