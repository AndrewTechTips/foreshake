"""Train the transformer: python -m foreshake.train [--epochs 80] [--seed 0] [--fraction 1] [--name base] [--physics] [--held-out region]

We train on the older quakes of the training regions; validation and test quakes are newer, as they would be live.
Romania and Alaska never appear here. The best model on validation is saved to models/<name>_<seed>.pt
"""

import argparse
import time

import numpy as np
import torch

from foreshake.model import Foreshake
from foreshake.prepare import CONFIRM, N_INPUT, PHYSICS_TIMES, RATE, p_time, travel_times
from foreshake.regions import ROOT, SET_DIR, TRAIN_REGIONS

device = "mps" if torch.backends.mps.is_available() else "cuda" if torch.cuda.is_available() else "cpu"
SCALE = 100.0  # km
PS_RATIO = 1.75  # how much slower the S wave is, the one that shakes the most


def hide(d, part=0.4):
    """Pick the stations hidden in the "no station here" test; always the same ones. The first station stays."""
    first = d["mask"] & (np.abs(d["pos"]).sum(-1) == 0)
    return d["mask"] & ~first & (np.random.default_rng(1).random(d["mask"].shape) < part)


def s_arrival(pos, c_loc, c_arrival):
    # when the S wave should arrive, from the classical location
    far = np.linalg.norm(pos[:, None] - c_loc[:, :, None, :2], axis=-1)
    return (c_arrival + (PS_RATIO - 1) * p_time(travel_times(), c_loc[:, :, None, 2], far)).astype(np.float32)


def load_region(region, split="all", physics=False, held_out=None, hidden=False):
    """held_out: region left out of training (and out of the classical fits), for the unseen-country test.
    split: train = first 70% in time order, val = next 10%, test = last 20%.
    hidden: 40% of the stations are missing from the input, for the classical method too, and errors count only there."""
    d = np.load(SET_DIR / f"prepared_{region}.npz")
    d = {k: d[k] for k in d.files}
    d["x"] = np.load(SET_DIR / f"prepared_{region}_x.npy", mmap_mode="r")
    if physics:
        c = np.load(
            SET_DIR
            / (
                f"classical_{region}"
                + (f"_without_{held_out}" if held_out else "")
                + ("_hidden" if hidden else "")
                + ".npz"
            )
        )
        assert len(c["c_mag"]) == len(d["mag"]), "run foreshake.physics again"
        d.update({k: c[k] for k in c.files})
        d["c_arrival_s"] = s_arrival(d["pos"], d["c_loc"], d["c_arrival"])
    if hidden:
        a = hide(d)
        d["mask"], d["pga_mask"] = d["mask"] & ~a, d["pga_mask"] & a
    n = len(d["mag"])
    a, b = {"all": (0, n), "train": (0, int(0.7 * n)), "val": (int(0.7 * n), int(0.8 * n)), "test": (int(0.8 * n), n)}[
        split
    ]
    return {k: v[a:b] for k, v in d.items()}


CLASSICAL_KEYS = ("c_mag", "c_loc", "c_pga", "c_arrival", "c_arrival_s")


def concat(parts):
    return {
        k: np.concatenate([p[k] for p in parts])
        for k in ("x", "pos", "mask", "pga_mask", "arrival", "pga", "t_peak", "mag", "loc", "peaks", *CLASSICAL_KEYS)
        if k in parts[0]
    }


def to_device(d):
    return {
        k: torch.tensor(
            v, dtype=torch.bool if k.startswith("mask") else torch.float16 if k == "x" else torch.float32, device=device
        )
        for k, v in d.items()
    }


def prepare_batch(d, idx, t, augment=False):
    """Hide everything after time t and normalise each station using only what has been seen."""
    x, pos, loc = d["x"][idx].float(), d["pos"][idx], d["loc"][idx]
    mask = d["mask"][idx]
    B, S = mask.shape
    if "c_mag" in d:
        k = (torch.tensor(PHYSICS_TIMES, device=t.device)[None] - t[:, None]).abs().argmin(1)
        c_mag, c_loc, c_pga, c_arrival, c_arrival_s = (d[n][idx, k] for n in CLASSICAL_KEYS)

    if augment:
        # rotate the map (and the horizontal components with it): the network shouldn't learn the shape of a country
        u = torch.rand(B, device=x.device) * 2 * np.pi
        c, s = u.cos(), u.sin()
        rotation = torch.stack([torch.stack([c, -s], -1), torch.stack([s, c], -1)], -2)
        mirror = torch.where(torch.rand(B, device=x.device) < 0.5, -1.0, 1.0)
        pos = pos * torch.stack([mirror, torch.ones_like(mirror)], -1)[:, None]
        pos = pos @ rotation.transpose(1, 2)
        en = loc[:, :2] * torch.stack([mirror, torch.ones_like(mirror)], -1)
        loc = torch.cat([(rotation @ en[..., None])[..., 0], loc[:, 2:]], -1)
        if "c_mag" in d:
            en = c_loc[:, :2] * torch.stack([mirror, torch.ones_like(mirror)], -1)
            c_loc = torch.cat([(rotation @ en[..., None])[..., 0], c_loc[:, 2:]], -1)
        N, E = x[:, :, 1], x[:, :, 2] * mirror[:, None, None]
        c, s = c[:, None, None], s[:, None, None]
        x = torch.stack([x[:, :, 0], s * E + c * N, c * E - s * N], 2)

        # sometimes stations are missing; the first one always stays
        keep = torch.rand(B, S, device=x.device) > torch.rand(B, 1, device=x.device) * 0.5
        first = (pos.abs().sum(-1) == 0) & mask
        seen = mask & (keep | first)
    else:
        seen = mask

    times = torch.arange(N_INPUT, device=x.device) / RATE - 1
    x = x * (times[None] <= t[:, None])[:, None, None]
    x = x - x[:, :, :, :25].mean(-1, keepdim=True)  # remove the level from before the quake
    x = x * (times[None] <= t[:, None])[:, None, None] * seen[:, :, None, None]
    top = x.abs().amax(-1).clamp_min(1e-4)
    # P arrival, only where the wave has already arrived
    arrival = d["arrival"][idx]
    arrived = (arrival + CONFIRM <= t[:, None]) & seen  # NaN (not detected) gives False
    delay = torch.where(arrived, arrival, torch.zeros_like(arrival)) / 10
    measurements = torch.stack([top[:, :, 0].log10(), top[:, :, 1:].amax(-1).log10(), arrived.float(), delay], -1)
    x = x / top.amax(-1)[:, :, None, None]
    if "c_mag" not in d:
        return x, measurements, pos, seen, loc, None

    R = ((pos - c_loc[:, None, :2]).square().sum(-1) + c_loc[:, None, 2].square() + 25).sqrt()
    physics = {
        "point": torch.stack(
            [c_pga, R.log10() - 2, (c_arrival - t[:, None]) / 10, (c_arrival_s - t[:, None]) / 10], -1
        ),
        "station": torch.stack(
            [
                torch.where(arrived, arrival - c_arrival, torch.zeros_like(arrival)).clamp(-5, 5),
                top.amax(-1).log10() - c_pga,
                *(d["peaks"][idx, :, k] + 3).unbind(-1),
            ],
            -1,
        )
        * seen[..., None],
        "event": torch.stack([c_mag - 5, c_loc[:, 2] / SCALE], -1),
        "mag": c_mag[:, None] - 5,
        "loc": c_loc / SCALE,
        "pga": c_pga[..., None],
        "expected": c_arrival,
        "expected_points": c_arrival,
        "arrived": arrived.float(),
        "arrival": delay * 10,
        "residual": torch.where(arrived, (arrival - c_arrival).abs(), torch.zeros_like(arrival)).clamp(max=5),
    }
    return x, measurements, pos, seen, loc, physics


def nll(out, target):
    # -log of the normal density: the network pays both for being wrong and for being too sure
    mu, log_sigma = out.chunk(2, -1)
    log_sigma = log_sigma.clamp(-4, 3)
    return 0.5 * ((target - mu) / log_sigma.exp()) ** 2 + log_sigma


def loss_fn(model, d, idx, t, augment):
    x, measurements, pos, seen, loc, physics = prepare_batch(d, idx, t, augment)
    mag, loc_out, pga = model(x, measurements, pos, seen, t, pos, physics)
    m = d["pga_mask"][idx]  # only where the measured shaking can be trusted
    loss_mag = nll(mag, d["mag"][idx][:, None] - 5).mean()
    loss_loc = nll(loc_out, loc / SCALE).mean()
    loss_pga = (nll(pga, d["pga"][idx][..., None])[..., 0] * m).sum() / m.sum()
    return loss_mag + loss_loc + loss_pga, (loss_mag, loss_loc, loss_pga)


@torch.no_grad()
def validate(model, val, times=(1.0, 3.0, 5.0, 10.0, 20.0)):
    p = np.zeros(4)
    for t in times:
        for idx in torch.arange(len(val["mag"]), device=device).split(64):
            L, parts = loss_fn(model, val, idx, torch.full((len(idx),), t, device=device), False)
            p += np.array([L.item(), *[q.item() for q in parts]]) * len(idx)
    return p / (len(times) * len(val["mag"]))


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--epochs", type=int, default=80)
    p.add_argument("--seed", type=int, default=0)
    p.add_argument(
        "--fraction", type=float, default=1, help="share of the training data to use, for the learning curve"
    )
    p.add_argument("--deep", type=float, default=1, help="share of the quakes deeper than 60 km to keep")
    p.add_argument("--name", default="base")
    p.add_argument("--physics", action="store_true", help="start from the classical method")
    p.add_argument(
        "--attention",
        choices=["plain", "mean", "learned", "physics"],
        default="plain",
        help="what attention knows about a pair of stations: nothing, their relative position or the wave's path",
    )
    p.add_argument("--peaks", action="store_true", help="also feed the peak velocity and displacement of each station")
    p.add_argument("--s-wave", action="store_true", help="also feed when the S wave should arrive")
    p.add_argument("--classical-loc", action="store_true", help="don't correct the classical location")
    p.add_argument("--drop", choices=["physics", "signal"], help="train without one piece, to see what it brings")
    p.add_argument("--bonus-lr", type=float, default=30, help="how much faster the attention bonus learns")
    p.add_argument("--held-out", choices=TRAIN_REGIONS, help="region left out of training")
    arg = p.parse_args()
    used_regions = [z for z in TRAIN_REGIONS if z != arg.held_out]
    n_epochs, seed = arg.epochs, arg.seed
    torch.manual_seed(seed)
    train_set = concat([load_region(z, "train", arg.physics, arg.held_out) for z in used_regions])
    step = round(1 / arg.fraction)
    steps_per_epoch = len(train_set["mag"]) // 32  # same number of steps no matter how much data we use
    train_set = {k: v[::step] for k, v in train_set.items()}
    if arg.deep < 1:
        kept = (train_set["loc"][:, 2] < 60) | (np.random.default_rng(seed).random(len(train_set["mag"])) < arg.deep)
        train_set = {k: v[kept] for k, v in train_set.items()}
    val = to_device(concat([load_region(z, "val", arg.physics, arg.held_out) for z in used_regions]))

    # large quakes are rare, so we show them more often
    sample_weight = torch.tensor(np.clip(4.0 ** (train_set["mag"] - 4), 1, 16))
    train_set = to_device(train_set)
    n, batch = len(sample_weight), 32
    settings = {
        "physics": arg.physics,
        "attention": arg.attention,
        "peaks": arg.peaks,
        "classical_loc": arg.classical_loc,
        "s_wave": arg.s_wave,
        "drop": arg.drop,
    }
    model = Foreshake(**settings).to(device)
    print(
        f"{device}: {n} training quakes ({int((train_set['loc'][:, 2] >= 60).sum())} deep), {len(val['mag'])} for validation, "
        f"{sum(p.numel() for p in model.parameters()) / 1e6:.2f} million parameters",
        flush=True,
    )
    # the attention bonus starts at zero and has few weights; at the usual rate it stays almost unused
    bonus = [p for n, p in model.named_parameters() if ".bonus" in n]
    rest = [p for n, p in model.named_parameters() if ".bonus" not in n]
    opt = torch.optim.AdamW(
        [
            {"params": rest, "base_lr": 3e-4},
            *([{"params": bonus, "base_lr": 3e-4 * arg.bonus_lr, "weight_decay": 0}] if bonus else []),
        ],
        weight_decay=0.05,
    )
    best, t0 = np.inf, time.time()
    (ROOT / "models").mkdir(exist_ok=True)

    for epoch in range(n_epochs):
        progress = epoch / n_epochs
        for g in opt.param_groups:
            g["lr"] = g["base_lr"] * min(1, (epoch + 1) / 5) * (0.02 + 0.98 * 0.5 * (1 + np.cos(np.pi * progress)))
        model.train()
        total = 0.0
        order = torch.multinomial(sample_weight.double(), steps_per_epoch * batch, replacement=True).to(device)
        for i in range(0, len(order), batch):
            idx = order[i : i + batch]
            t = 1 + 29 * torch.rand(len(idx), device=device) ** 1.5  # early moments more often
            if arg.physics:
                t = torch.tensor(PHYSICS_TIMES, device=device)[(10 * torch.rand(len(idx), device=device) ** 1.5).long()]
            L, _ = loss_fn(model, train_set, idx, t, True)
            opt.zero_grad()
            L.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            opt.step()
            total += L.detach()

        if epoch % 2 == 0 and epoch < n_epochs - 1:
            continue
        model.eval()
        p = validate(model, val)
        score = p[1] + p[3] if arg.classical_loc else p[0]  # pick the model by what it learns, not by the location
        if score < best:
            best = score
            torch.save({"settings": settings, "weights": model.state_dict()}, ROOT / "models" / f"{arg.name}_{seed}.pt")
        if epoch % 10 == 9:
            print(
                f"epoch {epoch:3d} ({(time.time() - t0) / 60:4.1f} min): train {total.item() / steps_per_epoch:6.3f}, "
                f"val {p[0]:6.3f} (M {p[1]:.2f}, loc {p[2]:.2f}, shaking {p[3]:.2f})",
                flush=True,
            )
    print(f"done: {arg.name}_{seed}, best validation {best:.3f}")


if __name__ == "__main__":
    main()
