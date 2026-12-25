"""What the classical method says at each moment, computed once: python -m foreshake.physics [test region]

The model starts from these values and only learns the corrections. The location doesn't depend on the fitted formulas, so it
is computed once; magnitude and shaking are redone for every held-out region, from training quakes only.
Output: classical_<region>.npz and classical_<region>_without_<held-out region>.npz. For the "no station here" test everything is
redone with 40% of the stations hidden: classical_<region>_without_<region>_hidden.npz. With a test region given, other files stay.
"""

import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np

from foreshake.classical import ClassicalMethod, peak_displacement
from foreshake.prepare import CONFIRM, p_time
from foreshake.regions import REGIONS, SET_DIR, TEST_REGIONS, TRAIN_REGIONS
from foreshake.train import PHYSICS_TIMES, concat, hide, load_region


def one_quake(job, times=PHYSICS_TIMES):
    classical, x, pos, arrival, mask = job
    P = classical.grid_times(pos, mask)
    loc, pd, expected = [], [], []
    for t in times:
        l = classical.locate(pos, arrival, mask, t, P)
        # when the P wave should reach each station if the location found is right
        travel = p_time(classical.T, l[2], np.hypot(*(pos - l[:2]).T))
        arrived = mask & np.isfinite(arrival) & (arrival + CONFIRM <= t)
        loc.append(l)
        pd.append(np.where(mask, peak_displacement(x, arrival, t), np.nan))
        expected.append(travel + np.median(arrival[arrived] - travel[arrived]))
    return np.array(loc), np.array(pd), np.array(expected)


def main():
    test = [z for z in sys.argv[1:] if z in TEST_REGIONS]
    region_names = test or [z for z in REGIONS if (SET_DIR / f"prepared_{z}.npz").exists()]
    data, shared = {z: load_region(z) for z in region_names}, {}
    empty = ClassicalMethod()
    with ProcessPoolExecutor(6) as p:
        for z, d in data.items():
            for mask, suffix in ((d["mask"], ""), (d["mask"] & ~hide(d), "_hidden")):
                r = []
                for a in range(0, len(mask), 400):  # in chunks, so the signals don't all sit in memory
                    jobs = [
                        (empty, np.array(d["x"][i]), d["pos"][i], d["arrival"][i], mask[i])
                        for i in range(a, min(a + 400, len(mask)))
                    ]
                    r += p.map(one_quake, jobs, chunksize=20)
                shared[z + suffix] = [np.stack(v) for v in zip(*r)]
            print(z, len(d["mag"]), flush=True)

    for held_out in (None, *(() if test else TRAIN_REGIONS)):
        classical = ClassicalMethod().fit(concat([load_region(z, "train") for z in TRAIN_REGIONS if z != held_out]))
        for z, suffix in [(z, "") for z in (TRAIN_REGIONS if held_out else region_names)] + (
            [(held_out, "_hidden")] if held_out else [(z, "_hidden") for z in TEST_REGIONS if z in region_names]
        ):
            loc, pd, expected = shared[z + suffix]
            pos = data[z]["pos"]
            mag = np.array(
                [
                    [classical.magnitude(pd[i, k], loc[i, k], pos[i]) for k in range(len(PHYSICS_TIMES))]
                    for i in range(len(pos))
                ]
            )
            pga = np.array(
                [
                    [
                        classical.pga_features(mag[i, k], loc[i, k], pos[i]) @ classical.pga_weights
                        for k in range(len(PHYSICS_TIMES))
                    ]
                    for i in range(len(pos))
                ]
            )
            name = SET_DIR / (f"classical_{z}" + (f"_without_{held_out}" if held_out else "") + suffix + ".npz")
            np.savez(
                name,
                c_mag=mag.astype(np.float32),
                c_loc=loc.astype(np.float32),
                c_pga=pga.astype(np.float32),
                c_arrival=expected.astype(np.float32),
            )
        print("formulas", f"without {held_out}" if held_out else "all regions", flush=True)


if __name__ == "__main__":
    main()
