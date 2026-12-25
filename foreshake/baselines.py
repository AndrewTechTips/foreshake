"""Simpler opponents that carry forward the shaking already measured nearby: python -m foreshake.baselines [--name final]

plum        as in Japan (the PLUM method): the largest shaking measured so far within 30 km
neighbours  a linear formula from the shaking measured so far and distances, no location or magnitude
classical+  the same formula, also given the classical method's answer
small_net   a small network without attention, on the data of classical+ and ground displacement; a vote of five
All are fitted on the other three regions. Needs foreshake.predictions (the transformer's answers).
"""

import argparse

import numpy as np
import torch

from foreshake.predictions import times
from foreshake.prepare import CONFIRM, PHYSICS_TIMES, RATE
from foreshake.regions import ROOT, TRAIN_REGIONS
from foreshake.train import hide, load_region

PLUM_RADIUS = 30  # km


def measured(d):
    """log10 of the peak shaking recorded at each station up to each moment: [quake, station, time]."""
    r = np.zeros((*d["mask"].shape, len(times)), np.float32)
    for i in range(len(r)):
        x = d["x"][i].astype(np.float32)
        x = np.abs(x - x[..., :25].mean(-1, keepdims=True)).max(1)
        r[i] = np.stack([x[:, : int((t + 1) * RATE)].max(-1) for t in times], -1)
    return np.log10(r + 1e-4)


def features(d, obs, t, hidden):
    """What is known at time t about each place: shaking measured around it and, separately, the classical answer."""
    seen = d["mask"] & ~hide(d) if hidden else d["mask"]
    o = obs[..., times.index(t)]
    D = np.linalg.norm(d["pos"][:, :, None] - d["pos"][:, None], axis=-1)
    D = np.where(seen[:, None], D, np.inf)
    triggered = seen & (np.nan_to_num(d["arrival"], nan=1e9) + CONFIRM <= t)

    near = np.where(D < PLUM_RADIUS, o[:, None], -np.inf).max(-1)
    top = np.where(seen, o, -np.inf).max(1, keepdims=True).repeat(o.shape[1], 1)
    averages = []
    for radius in (15, 40, 100):
        w = np.exp(-0.5 * (D / radius) ** 2) + 1e-12 * seen[:, None]
        averages.append((w * o[:, None]).sum(-1) / w.sum(-1))
    nearest_dist = np.log10(D.min(-1) + 1)
    nearest_triggered = np.log10(np.where(triggered[:, None], D, np.inf).min(-1).clip(max=500) + 1)
    neighbours = [
        o[np.arange(len(o))[:, None], D.argmin(-1)],
        *averages,
        np.where(np.isfinite(near), near, averages[1]),
        top,
        nearest_dist,
        nearest_triggered,
        np.log10(np.linalg.norm(d["pos"], axis=-1) + 1),
        triggered.sum(1, keepdims=True).repeat(o.shape[1], 1) / 10,
    ]
    k = PHYSICS_TIMES.index(t)
    R = np.sqrt(((d["pos"] - d["c_loc"][:, k, None, :2]) ** 2).sum(-1) + d["c_loc"][:, k, None, 2] ** 2 + 25)
    displacement = d["peaks"][:, :, k, 1] + 3
    ground = [
        displacement[np.arange(len(o))[:, None], D.argmin(-1)],
        (w * displacement[:, None]).sum(-1) / w.sum(-1),
        np.where(seen, displacement, -np.inf).max(1, keepdims=True).repeat(o.shape[1], 1),
    ]
    classical = [
        d["c_pga"][:, k],
        np.log10(R),
        (d["c_arrival"][:, k] - t).clip(-30, 60) / 10,
        d["c_mag"][:, k, None].repeat(o.shape[1], 1) - 5,
    ]
    return near, *(np.stack(v, -1).astype(np.float32) for v in (neighbours, classical, ground))


def fit_linear(X, y, w):
    A = np.c_[np.ones(len(X)), X] * np.sqrt(w)[:, None]
    c = np.linalg.lstsq(A, y * np.sqrt(w), rcond=None)[0]
    return lambda X: c[0] + X @ c[1:]


def fit_small_net(X, y, w, seed, epochs=12):
    torch.manual_seed(seed)
    m, s = X.mean(0), X.std(0) + 1e-6
    X, y, w = torch.tensor((X - m) / s), torch.tensor(y), torch.tensor(w, dtype=torch.float32)
    net = torch.nn.Sequential(
        torch.nn.Linear(X.shape[1], 64),
        torch.nn.GELU(),
        torch.nn.Linear(64, 64),
        torch.nn.GELU(),
        torch.nn.Linear(64, 1),
    )
    opt = torch.optim.AdamW(net.parameters(), 2e-3, weight_decay=1e-3)
    steps = epochs * (len(X) // 512)
    plan = torch.optim.lr_scheduler.CosineAnnealingLR(opt, steps)
    for _ in range(steps):
        i = torch.randint(len(X), (512,))
        (w[i] * (net(X[i])[:, 0] - y[i]) ** 2).mean().backward()
        opt.step(), opt.zero_grad(), plan.step()
    return lambda X: net(torch.tensor((X - m) / s)).detach().numpy()[:, 0]


def answers(region, others, held_out, hidden, t, obs):
    """What every opponent predicts for a region, fitted on the others. held_out: region left out of the classical formulas."""
    X, y, w = [], [], []
    for z in others:
        d = load_region(z, "train", physics=True, held_out=held_out)
        _, v, c, s = features(d, obs[z][: len(d["mag"])], t, hidden)
        m = d["pga_mask"] & (d["t_peak"] > t) & (hide(d) if hidden else True)
        X.append(np.concatenate([v, c, s], -1)[m])
        y.append(d["pga"][m])
        w.append(np.clip(4.0 ** (d["mag"] - 4), 1, 16)[:, None].repeat(m.shape[1], 1)[m])
    X, y, w = np.concatenate(X), np.concatenate(y), np.concatenate(w)
    nv, nc = v.shape[-1], v.shape[-1] + c.shape[-1]
    d = load_region(region, physics=True, held_out=held_out, hidden=hidden)
    plum, v, c, s = features({**d, "mask": load_region(region)["mask"]}, obs[region], t, hidden)
    shape, everything = d["pga"].shape, np.concatenate([v, c, s], -1).reshape(-1, X.shape[1])
    return {
        "plum": plum,
        "classical": d["c_pga"][:, PHYSICS_TIMES.index(t)],
        "neighbours": fit_linear(X[:, :nv], y, w)(everything[:, :nv]).reshape(shape),
        "classical+": fit_linear(X[:, :nc], y, w)(everything[:, :nc]).reshape(shape),
        "small_net": np.mean([fit_small_net(X, y, w, s)(everything) for s in range(5)], 0).reshape(shape),
        "truth": d["pga"],
        "counted": d["pga_mask"] & (d["t_peak"] > t),
        "mag": d["mag"],
    }


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--name", default="final")
    arg = p.parse_args()
    obs = {z: measured(load_region(z)) for z in TRAIN_REGIONS}
    result = {}
    for hidden in (False, True):
        for t in times:
            for z in TRAIN_REGIONS:
                votes = np.load(ROOT / "results" / f"votes_{arg.name}_{z}.npz")
                result[z, hidden, t] = answers(z, [y for y in TRAIN_REGIONS if y != z], z, hidden, t, obs) | {
                    "transformer": votes[f"pga_{'without' if hidden else 'with'}_{t}"][..., 0]
                }
            table(result, hidden, t)
    np.save(ROOT / "results" / "baselines.npy", result, allow_pickle=True)


def table(result, hidden, t):
    methods = ["classical", "neighbours", "classical+", "small_net", "transformer"]
    parts = [result[z, hidden, t] for z in TRAIN_REGIONS]
    groups = {"all": [np.ones(len(q["mag"]), bool) for q in parts]}
    for level in (5, 6):
        groups[f"above {level}"] = [q["mag"] >= level for q in parts]
    for z in TRAIN_REGIONS:
        groups[z] = [np.full(len(q["mag"]), z == y) for q, y in zip(parts, TRAIN_REGIONS)]
    print(
        f"\n=== {'WITHOUT' if hidden else 'with'} station, {t} s: shaking error (log10); last column: the transformer against its best opponent ==="
    )
    print(" " * 16 + "".join(f"{m:>12s}" for m in methods) + "   | within 30 km of a station:  plum  transformer")
    for name, chosen in groups.items():
        e = {m: [np.abs(q[m] - q["truth"]) * q["counted"] for q in parts] for m in methods}
        count = np.concatenate([q["counted"].sum(1)[a] for q, a in zip(parts, chosen)])
        s = {m: np.concatenate([v.sum(1)[a] for v, a in zip(e[m], chosen)]) for m in methods}
        E = {m: s[m].sum() / count.sum() for m in methods}
        best = min(methods[:-1], key=E.get)
        i = np.random.default_rng(42).integers(0, len(count), (1000, len(count)))
        diff = s["transformer"][i].sum(1) / s[best][i].sum(1) - 1
        has = [np.isfinite(q["plum"]) & q["counted"] & a[:, None] for q, a in zip(parts, chosen)]
        p30 = [
            np.concatenate([np.abs(q[m] - q["truth"])[r] for q, r in zip(parts, has)]).mean()
            for m in ("plum", "transformer")
        ]
        print(
            f"{name:16s}"
            + "".join(f"{E[m]:12.3f}" for m in methods)
            + f"   | {p30[0]:28.3f} {p30[1]:12.3f}   | against {best}: "
            f"{100 * (E['transformer'] / E[best] - 1):+.0f}% [{100 * np.quantile(diff, 0.025):+.0f}, {100 * np.quantile(diff, 0.975):+.0f}]",
            flush=True,
        )


if __name__ == "__main__":
    main()
