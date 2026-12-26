"""The final test, run once: python -m foreshake.final_test            (rehearsal, on a region with a known answer: --rehearsal chile)

Models, formulas and intervals are fixed beforehand on the other regions; here we only measure. Two answers:
without memory (a brand new country) and with station memory (a new country with some recorded quakes).
Every prediction is saved to results/<region>_final.npy
"""

import argparse
import json

import numpy as np

from foreshake.baselines import answers, measured
from foreshake.evaluate import classical_prediction, load_models, predict
from foreshake.regions import ROOT, TEST_REGIONS, TRAIN_REGIONS, UNSEEN_REGION
from foreshake.significance import errors_per_quake, measure
from foreshake.station_memory import apply_memory
from foreshake.train import hide, load_region

times = [1, 3, 5, 10, 20]
methods = ["classical", "neighbours", "classical+", "small_net", "transformer"]
N_MODELS = 5


def compare(a, b, i):
    # relative difference between two methods and its 95% interval, resampling quakes
    n = np.random.default_rng(42).choice(i, (2000, len(i)))
    diff = a[0][n].sum(1) / b[0][n].sum(1) - 1
    return f"{100 * (a[0][i].sum() / b[0][i].sum() - 1):+5.1f}% [{100 * np.quantile(diff, 0.025):+.0f}, {100 * np.quantile(diff, 0.975):+.0f}]"


def nearest_visible(d):
    # how far the closest station that isn't hidden is, for every place
    D = np.linalg.norm(d["pos"][:, :, None] - d["pos"][:, None], axis=-1)
    return np.where((d["mask"] & ~hide(d))[:, None], D, np.inf).min(-1)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--rehearsal", choices=TRAIN_REGIONS)
    p.add_argument("--region", choices=TEST_REGIONS, default=UNSEEN_REGION)
    arg = p.parse_args()
    region, held_out = arg.rehearsal or arg.region, arg.rehearsal
    others = [z for z in TRAIN_REGIONS if z != region]
    models = load_models([f"final_without_{held_out}_{s}" if held_out else f"final_{s}" for s in range(N_MODELS)])
    widen, widen_memory = (
        json.loads((ROOT / "models" / f).read_text()) for f in ("calibration.json", "memory_calibration.json")
    )
    obs, results = {z: measured(load_region(z)) for z in (*others, region)}, {}

    for hidden in (False, True):
        d = load_region(region, physics=True, held_out=held_out, hidden=hidden)
        full = {
            **d,
            "mask": load_region(region)["mask"],
            "pga_mask": load_region(region)["pga_mask"],
        }  # the memory hides the stations by itself
        M, deep = d["mag"], d["loc"][:, 2] >= 60
        groups = {"all": M > 0, "deep (over 60 km)": deep, "shallow": ~deep, "above 4.5": M >= 4.5, "above 5": M >= 5}
        for t in times:
            r = answers(region, others, held_out, hidden, t, obs)
            v = predict(models, d, t)
            one_by_one = [predict([m], d, t)["pga"][0][..., 0] for m in models] if t == 5 else []
            r["transformer"], sigma = v["pga"][0][..., 0], v["pga"][1][..., 0]
            c_mag, c_loc, _ = classical_prediction(d, t)
            w, truth = r["counted"], d["pga"]
            score = lambda q: errors_per_quake(d, c_mag, c_loc, q, t)["shaking"]
            e = {m: score(r[m]) for m in methods}
            with_memory = {m: apply_memory(full, r[m], hidden) for m in ("classical", "small_net", "transformer")}
            e_memory = {m: score(q) for m, q in with_memory.items()}
            label = f"{'without' if hidden else 'with'}_{t}"
            print(f"\n=== {region}, {'WITHOUT' if hidden else 'with'} station, {t} s: shaking error ===")
            for memory, er in ((False, e), (True, e_memory)):
                print("with station memory:" if memory else "without memory:")
                for g, chosen in groups.items():
                    i = np.flatnonzero(chosen)
                    n = e["classical"][1][i].sum()
                    print(
                        f"  {g:21s}"
                        + "  ".join(f"{m} {er[m][0][i].sum() / n:.3f}" for m in er)
                        + f"  | against classical {compare(er['transformer'], er['classical'], i)}"
                        f", against the small network {compare(er['transformer'], er['small_net'], i)}  ({len(i)} quakes, {n} places)"
                    )
            if hidden:
                # only the places with no visible station within 1 km: Plostina, in Romania, has seven instruments side by side
                alone = {**d, "pga_mask": d["pga_mask"] & (nearest_visible(full) > 1)}
                e_alone = {
                    m: errors_per_quake(alone, c_mag, c_loc, r[m], t)["shaking"]
                    for m in ("classical", "small_net", "transformer")
                }
                i = np.flatnonzero(e_alone["classical"][1])
                print(
                    "no station within 1 km: "
                    + "  ".join(f"{m} {v[0].sum() / v[1].sum():.3f}" for m, v in e_alone.items())
                    + f"  | against classical {compare(e_alone['transformer'], e_alone['classical'], i)}, against the small network "
                    f"{compare(e_alone['transformer'], e_alone['small_net'], i)}  ({e_alone['classical'][1].sum()} places)"
                )
            if one_by_one:
                print(
                    "each model alone against classical: "
                    + "  ".join(f"{100 * (score(q)[0].sum() / e['classical'][0].sum() - 1):+.1f}%" for q in one_by_one)
                )
            e_classical, e_transformer = (
                errors_per_quake(d, c_mag, c_loc, r["classical"], t),
                errors_per_quake(d, v["mag"][0][:, 0], v["loc"][0], r["transformer"], t),
            )
            for g, chosen in groups.items():
                i = np.flatnonzero(chosen)
                print(
                    f"  {g:21s}magnitude: classical {measure('magnitude', e_classical['magnitude'], i):.3f}, transformer {measure('magnitude', e_transformer['magnitude'], i):.3f}"
                    f" (on average {np.mean((v['mag'][0][:, 0] - M)[i]):+.2f})   location, km: classical {measure('loc_km', e_classical['loc_km'], i):.1f}, transformer {measure('loc_km', e_transformer['loc_km'], i):.1f}"
                )
            inside_90 = lambda x, s, f: 100 * np.mean(np.abs(x) < 1.645 * f * s)
            x, x_memory, sw = (r["transformer"] - truth)[w], (with_memory["transformer"] - truth)[w], sigma[w]
            x_mag, s_mag = v["mag"][0][:, 0] - M, v["mag"][1][:, 0]
            print(
                f"  90% interval: shaking raw {inside_90(x, sw, 1):.0f}%, widened {inside_90(x, sw, widen['shaking_' + label]):.0f}%, with memory {inside_90(x_memory, sw, widen_memory['shaking_' + label]):.0f}%"
                f"; magnitude raw {inside_90(x_mag, s_mag, 1):.0f}%, widened {inside_90(x_mag, s_mag, widen['magnitude_' + label]):.0f}%"
                f"  | predicted minus true shaking, on average: {x.mean():+.3f}, with memory {x_memory.mean():+.3f}"
            )
            strong = truth[w] >= 1
            alarms = {
                **{m: r[m] for m in ("plum", "classical", "small_net", "transformer")},
                "transformer with memory": with_memory["transformer"],
            }
            print(
                f"  above 10 cm/s2 ({strong.sum()} places), caught / false alarms: "
                + "   ".join(
                    f"{m} {(q[w][strong] >= 1).sum()} / {((q[w] >= 1) & ~strong).sum()}" for m, q in alarms.items()
                ),
                flush=True,
            )
            results[label] = {
                **r,
                "memory": with_memory["transformer"],
                "sigma": sigma,
                "mag_pred": v["mag"][0][:, 0],
                "mag_sigma": s_mag,
                "loc_pred": v["loc"][0],
                "loc_classical": c_loc,
                "mag_classical": c_mag,
            }
    np.save(ROOT / "results" / f"{region}_final.npy", results, allow_pickle=True)


if __name__ == "__main__":
    main()
