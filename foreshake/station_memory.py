"""Station memory: python -m foreshake.station_memory (after baselines)

After each quake we know how wrong the model was at every station, and correct the next ones. Nothing is retrained.
Where there is no station, the correction comes from its neighbours and from the regional average.
On unseen countries we go in time order and use only quakes that are already over. Interval factors for the final
test: models/memory_calibration.json
"""

import json

import numpy as np

from foreshake.regions import ROOT, SET_DIR, TRAIN_REGIONS
from foreshake.train import hide

STATION_PRIOR = 5  # quakes a station needs before we half believe it
REGION_PRIOR = 20
NEIGHBOUR_RADIUS = 20  # km
WAIT = np.timedelta64(10, "m")  # how long until the true shaking is known


class StationMemory:
    def __init__(self):
        self.places = np.zeros((0, 2))  # lat, lon
        self.total, self.count = np.zeros(0), np.zeros(0)
        self.region_total = self.region_count = 0.0

    def distances(self, places):
        d = (places[:, None] - self.places[None]) * 111.19
        return np.hypot(d[..., 0], d[..., 1] * np.cos(np.radians(places[:, None, 0])))

    def correction(self, places, at_station=True):
        """What to add to the log10 of the predicted shaking. at_station=False: ignore the station at that very spot."""
        D = self.distances(places)
        region = self.region_total / (self.region_count + REGION_PRIOR)
        w = np.exp(-0.5 * (D / NEIGHBOUR_RADIUS) ** 2) * np.minimum(self.count, STATION_PRIOR) / STATION_PRIOR * (D > 1)
        around = (w @ (self.total / np.maximum(self.count, 1)) + region) / (w.sum(1) + 1)
        if not at_station:
            return around
        here = D < 1
        return (here @ self.total + STATION_PRIOR * around) / (here @ self.count + STATION_PRIOR)

    def add(self, places, mistakes):
        """mistakes: log10 measured - log10 predicted, at stations with trusted shaking."""
        if not len(mistakes):
            return
        D = self.distances(places)
        known_here = (D < 1).any(1)
        new = places[~known_here]
        self.places = np.concatenate([self.places, new])
        self.total, self.count = (np.concatenate([v, np.zeros(len(new))]) for v in (self.total, self.count))
        which = self.distances(places).argmin(1)
        np.add.at(self.total, which, mistakes)
        np.add.at(self.count, which, 1)
        self.region_total = 0.995 * self.region_total + mistakes.mean()  # old quakes count less and less
        self.region_count = 0.995 * self.region_count + 1


def coordinates(d):
    lat0, lon0 = d["origin"][:, None, 0].astype(float), d["origin"][:, None, 1].astype(float)
    return np.stack(
        [lat0 + d["pos"][..., 1] / 111.19, lon0 + d["pos"][..., 0] / (111.19 * np.cos(np.radians(lat0)))], -1
    )


def apply_memory(d, pga, hidden=False):
    """Go through the quakes in time order; return the predicted shaking corrected only with what was already known."""
    places, time = coordinates(d), d["time"].astype("datetime64[s]")
    known = d["pga_mask"] & ~hide(d) if hidden else d["pga_mask"]
    m, upcoming, r = StationMemory(), 0, pga.astype(float).copy()
    for i in range(len(pga)):
        while time[upcoming] < time[i] - WAIT:
            s = known[upcoming]
            m.add(places[upcoming, s], d["pga"][upcoming, s] - pga[upcoming, s])
            upcoming += 1
        v = d["mask"][i]
        r[i, v] += m.correction(places[i, v], at_station=not hidden)
    return r


def main():
    R = np.load(ROOT / "results" / "baselines.npy", allow_pickle=True).item()
    votes = {z: np.load(ROOT / "results" / f"votes_final_{z}.npz") for z in TRAIN_REGIONS}
    data = {z: dict(np.load(SET_DIR / f"prepared_{z}.npz")) for z in TRAIN_REGIONS}
    factors = {}
    for hidden, t in sorted({(a, t) for _, a, t in R}):
        counted = {z: R[z, hidden, t]["counted"] for z in TRAIN_REGIONS}
        label = f"{'without' if hidden else 'with'}_{t}"
        print(f"\n=== {'WITHOUT' if hidden else 'with'} station, {t} s: shaking error, without -> with memory ===")
        E = {}
        for method in ("classical", "small_net", "transformer"):
            corrected = {z: apply_memory(data[z], R[z, hidden, t][method], hidden) for z in TRAIN_REGIONS}
            e = {z: np.abs(np.stack([R[z, hidden, t][method], corrected[z]]) - data[z]["pga"]) for z in TRAIN_REGIONS}
            row = []
            for group in ("all", "above 6", *TRAIN_REGIONS):
                chosen = [
                    (z, counted[z] & ((data[z]["mag"] >= 6)[:, None] if group == "above 6" else True))
                    for z in TRAIN_REGIONS
                    if group in ("all", "above 6", z)
                ]
                v = np.concatenate([e[z][:, w] for z, w in chosen], 1).mean(1)
                row.append(f"{group} {v[0]:.3f} -> {v[1]:.3f}")
            print(f"{method:12s}" + "   ".join(row), flush=True)
            E[method] = e
            if method == "transformer":
                strong, alarm = (
                    np.concatenate([v[z][counted[z]] >= 1 for z in TRAIN_REGIONS])
                    for v in ({z: data[z]["pga"] for z in TRAIN_REGIONS}, corrected)
                )
                print(
                    f"with memory, above 10 cm/s2: catches {100 * (strong & alarm).sum() / strong.sum():.0f}% of the places, {100 * (alarm & ~strong).sum() / alarm.sum():.0f}% of the alarms are false"
                )
        check(data, counted, E, t)
        # intervals: same rule as in calibrate
        a = {
            z: E["transformer"][z][1][counted[z]] / votes[z][f"pga_{label}_s"][..., 0][counted[z]]
            for z in TRAIN_REGIONS
        }
        f = {z: max(1.0, float(np.quantile(v, 0.9) / 1.645)) for z, v in a.items()}
        print(
            "coverage of the 90% interval: "
            + "   ".join(
                f"{z} {100 * np.mean(v < 1.645):.0f} -> {100 * np.mean(v < 1.645 * max(f[y] for y in f if y != z)):.0f}%"
                for z, v in a.items()
            )
        )
        factors[f"shaking_{label}"] = round(max(f.values()), 3)
    (ROOT / "models" / "memory_calibration.json").write_text(json.dumps(factors, indent=1))


def check(data, counted, E, t):
    # does it help early on, when the memory is nearly empty? and how certain is the gain
    parts = []
    for a, b in ((0, 30), (30, 100), (100, 300), (300, 99999)):
        parts.append(
            f"{a}-{b if b < 99999 else '...'}: "
            + " ".join(
                f"{100 * (np.divide(*(E['transformer'][z][k][a:b][counted[z][a:b]].mean() for k in (1, 0))) - 1):+.0f}%"
                for z in TRAIN_REGIONS
            )
        )
    print(
        "transformer, gain by number of earlier quakes in the region ("
        + ", ".join(TRAIN_REGIONS)
        + "): "
        + "   ".join(parts)
    )
    s = {
        m: np.concatenate([(E[m][z] * counted[z]).sum(2) for z in TRAIN_REGIONS], 1)
        for m in ("small_net", "transformer")
    }
    i = np.random.default_rng(42).integers(0, s["small_net"].shape[1], (1000, s["small_net"].shape[1]))
    for name, x, y in (
        ("with memory against without", s["transformer"][1], s["transformer"][0]),
        ("against the small network, both with memory", s["transformer"][1], s["small_net"][1]),
    ):
        r = x[i].sum(1) / y[i].sum(1) - 1
        print(
            f"transformer {name}: {100 * (x.sum() / y.sum() - 1):+.1f}% [{100 * np.quantile(r, 0.025):+.1f}, {100 * np.quantile(r, 0.975):+.1f}]"
        )


if __name__ == "__main__":
    main()
