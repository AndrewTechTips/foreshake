"""TEAM (Münchmeyer et al., 2021), rewritten from the paper so we can compare with a published model: python -m foreshake.team --held-out chile --seed 0

As in the paper: a CNN reads each station, positions enter as sines and cosines, 6 attention layers, and every answer is a mixture
of 5 normal distributions. It gets nothing from the classical method. Pretraining guesses the magnitude from a single station.
Changed to run on our data: 50 Hz instead of 100, positions relative to the first station instead of latitude and longitude
(the model is judged on a country it hasn't seen) and the same map rotations as our model.
"""

import argparse
import math
import time

import numpy as np
import torch
from torch import nn

from foreshake.regions import ROOT, TRAIN_REGIONS
from foreshake.train import SCALE, concat, device, load_region, prepare_batch, to_device


def mlp(make_input, *sizes):
    layers = []
    for m in sizes:
        layers += [nn.Linear(make_input, m), nn.ReLU()]
        make_input = m
    return nn.Sequential(*layers)


class Mixture(nn.Module):
    """k normal distributions in d dimensions, with weights that add up to 1."""

    def __init__(self, make_input, d=1, k=5, mu=0.0, sigma=0.5):
        super().__init__()
        self.d, self.k = d, k
        self.alpha, self.mu, self.sigma = (
            nn.Linear(make_input, k),
            nn.Linear(make_input, k * d),
            nn.Linear(make_input, k * d),
        )
        self.start = mu, sigma

    def forward(self, h):
        shape = (*h.shape[:-1], self.k, self.d)
        return self.alpha(h).log_softmax(-1), self.mu(h).view(shape), torch.relu(self.sigma(h).view(shape)) + 1e-2


def mixture_nll(p, target):
    log_alpha, mu, sigma = p
    e = -0.5 * ((target[..., None, :] - mu) / sigma) ** 2 - sigma.log()
    return -torch.logsumexp(log_alpha + e.sum(-1), -1)


def mean_and_sigma(p):
    # the mixture reduced to one mean and one spread, in our model's format: [means, log(sigma)]
    log_alpha, mu, sigma = p
    a = log_alpha.exp()[..., None]
    mean_ = (a * mu).sum(-2)
    return torch.cat([mean_, 0.5 * ((a * (sigma**2 + mu**2)).sum(-2) - mean_**2).clamp_min(1e-4).log()], -1)


class StationReader(nn.Module):
    def __init__(self, d=500):
        super().__init__()
        self.first_part = nn.Sequential(
            nn.Conv2d(1, 8, (5, 1), (2, 1)), nn.ReLU(), nn.Conv2d(8, 32, (16, 3)), nn.ReLU()
        )
        self.then = nn.Sequential(
            nn.Conv1d(32, 64, 16),
            nn.ReLU(),
            nn.MaxPool1d(2),
            nn.Conv1d(64, 128, 16),
            nn.ReLU(),
            nn.MaxPool1d(2),
            nn.Conv1d(128, 32, 8),
            nn.ReLU(),
            nn.MaxPool1d(2),
            nn.Conv1d(32, 32, 8),
            nn.ReLU(),
            nn.Conv1d(32, 16, 4),
            nn.ReLU(),
        )
        with torch.no_grad():
            n = self.then(self.first_part(torch.zeros(1, 1, 1550, 3))[..., 0]).numel()
        self.mlp = mlp(n + 1, d, d, d)

    def forward(self, x, quantity):
        h = self.then(self.first_part(x.transpose(1, 2)[:, None])[..., 0])
        return self.mlp(torch.cat([h.flatten(1), quantity], 1))


class Layer(nn.Module):
    def __init__(self, d=500, n_heads=10):
        super().__init__()
        self.n_heads = n_heads
        self.qkv, self.o = nn.Linear(d, 3 * d, bias=False), nn.Linear(d, d, bias=False)
        self.ffn = nn.Sequential(nn.Linear(d, 1000), nn.GELU(), nn.Linear(1000, d))
        self.n1, self.n2 = nn.LayerNorm(d), nn.LayerNorm(d)

    def forward(self, h, visible):
        # visible: which elements can be attended to; nobody looks at the requested points
        B, n, d = h.shape
        q, k, v = (p.view(B, n, self.n_heads, -1).transpose(1, 2) for p in self.qkv(h).chunk(3, -1))
        a = nn.functional.scaled_dot_product_attention(q, k, v, attn_mask=visible[:, None, None].expand(-1, -1, n, -1))
        h = self.n1(h + self.o(a.transpose(1, 2).reshape(B, n, d)))
        return self.n2(h + self.ffn(h))


class Team(nn.Module):
    def __init__(self, d=500, n_layers=6):
        super().__init__()
        self.station, self.norm = StationReader(d), nn.LayerNorm(d)
        # wavelengths from 1 to 1600 km, the paper's 0.01-15 degrees
        self.register_buffer("frequencies", 2 * math.pi / torch.logspace(0, math.log10(1600), d // 4))
        self.event = nn.Parameter(torch.randn(1, 1, d) * 0.02)
        self.layers = nn.ModuleList(Layer(d) for _ in range(n_layers))
        self.magnitude = nn.Sequential(mlp(d, 150, 100, 50, 30, 10), Mixture(10))
        self.loc = nn.Sequential(mlp(d, 150, 100, 50, 50, 50), Mixture(50, 3, 15, sigma=2.0))
        self.shaking = nn.Sequential(mlp(d, 150, 100, 50, 30, 10), Mixture(10))
        self.single = nn.Sequential(mlp(d, 150, 100, 50, 30, 10), Mixture(10))  # only for pretraining
        self.apply(self.init_weights)

    @staticmethod
    def init_weights(m):
        # the authors' initial weights (Glorot); with PyTorch's defaults the long stack of layers barely learns
        if isinstance(m, (nn.Linear, nn.Conv1d, nn.Conv2d)):
            nn.init.xavier_uniform_(m.weight)
            if m.bias is not None:
                nn.init.zeros_(m.bias)
        elif isinstance(m, Layer):
            nn.init.uniform_(m.qkv.weight, -0.02, 0.02)
            nn.init.uniform_(m.o.weight, -0.02, 0.02)
        elif isinstance(m, Mixture):  # apply visits the inner layers first
            nn.init.constant_(m.mu.bias, m.start[0])
            nn.init.constant_(m.sigma.bias, m.start[1])

    def position(self, p):
        u = p[..., None] * self.frequencies
        return torch.cat([u.sin(), u.cos()], -1).flatten(-2)

    def read_quake(self, x, measurements, seen):
        # only read stations the wave has reached; the others are masked anyway
        return self.station(x[seen], measurements[seen][:, :2].amax(-1, keepdim=True))

    def mixtures(self, x, measurements, pos, mask, points):
        seen = mask & (measurements[..., 2] > 0)  # only stations the wave has already reached
        B, S = seen.shape
        with torch.autocast(device, torch.bfloat16, enabled=device == "cuda"):  # faster on the GPU
            encoded = self.norm(self.read_quake(x, measurements, seen))
        h = torch.zeros(B, S, encoded.shape[-1], device=x.device).index_put(
            torch.where(seen), encoded.float() + self.position(pos)[seen]
        )
        h = torch.cat([self.event.expand(B, -1, -1), h, self.position(points)], 1)
        visible = torch.cat(
            [
                torch.ones(B, 1, dtype=torch.bool, device=x.device),
                seen,
                torch.zeros(B, points.shape[1], dtype=torch.bool, device=x.device),
            ],
            1,
        )
        with torch.autocast(device, torch.bfloat16, enabled=device == "cuda"):
            for layer in self.layers:
                h = layer(h, visible)
        h = h.float()
        return self.magnitude(h[:, 0]), self.loc(h[:, 0]), self.shaking(h[:, 1 + S :])

    def forward(self, x, measurements, pos, mask, t, points, physics=None):
        return tuple(mean_and_sigma(p) for p in self.mixtures(x, measurements, pos, mask, points))


def loss_fn(model, d, idx, t, augment, single=False):
    x, measurements, pos, seen, loc, _ = prepare_batch(d, idx, t, augment)
    mag = d["mag"][idx][:, None] - 5
    if single:
        m = seen & (measurements[..., 2] > 0)
        return mixture_nll(
            model.single(model.read_quake(x, measurements, m)), mag[:, None].expand(-1, m.shape[1], -1)[m]
        ).mean()
    p_mag, p_loc, p_pga = model.mixtures(x, measurements, pos, seen, pos)
    m = d["pga_mask"][idx]
    return (
        mixture_nll(p_mag, mag).mean()
        + 0.3 * mixture_nll(p_loc, loc / SCALE).mean()
        + (mixture_nll(p_pga, d["pga"][idx][..., None]) * m).sum() / m.sum()
    )


@torch.no_grad()
def validate(model, val, single):
    s, n = 0.0, len(val["mag"])
    for t in (1.0, 3.0, 5.0, 10.0, 20.0):
        for idx in torch.arange(n, device=device).split(64):
            s += (
                loss_fn(model, val, idx, torch.full((len(idx),), t, device=device), False, single).item()
                * len(idx)
                / (5 * n)
            )
    return s


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--held-out", choices=TRAIN_REGIONS)
    p.add_argument("--seed", type=int, default=0)
    p.add_argument("--epochs", type=int, default=100)
    p.add_argument("--pretrain", type=int, default=25)
    p.add_argument("--fraction", type=float, default=1, help="share of the data, for a quick trial")
    p.add_argument("--name", default="team")
    arg = p.parse_args()
    torch.manual_seed(arg.seed)
    regions = [z for z in TRAIN_REGIONS if z != arg.held_out]
    train_set, val = (concat([load_region(z, part) for z in regions]) for part in ("train", "val"))
    train_set, val = ({k: v[:: round(1 / arg.fraction)] for k, v in d.items()} for d in (train_set, val))
    sample_weight, train_set, val = (
        torch.tensor(np.clip(4.0 ** (train_set["mag"] - 4), 1, 16)),
        to_device(train_set),
        to_device(val),
    )
    model, batch, n = Team().to(device), 64, len(sample_weight)
    print(
        f"{device}: {n} training quakes, {len(val['mag'])} for validation, {sum(q.numel() for q in model.parameters()) / 1e6:.1f} million parameters",
        flush=True,
    )
    path, t0 = (
        ROOT / "models" / f"{arg.name}{'_without_' + arg.held_out if arg.held_out else ''}_{arg.seed}.pt",
        time.time(),
    )

    for single, epochs in ((True, arg.pretrain), (False, arg.epochs)):
        opt = torch.optim.Adam(model.parameters(), 1e-4)
        plan = torch.optim.lr_scheduler.ReduceLROnPlateau(opt, factor=0.3, patience=4 if single else 6)
        best, weights = np.inf, None
        for epoch in range(epochs):
            model.train()
            order = torch.multinomial(sample_weight.double(), n // batch * batch, replacement=True).to(device)
            for idx in order.split(batch):
                t = 1 + 29 * torch.rand(len(idx), device=device) ** 1.5
                L = loss_fn(model, train_set, idx, t, True, single)
                opt.zero_grad()
                L.backward()
                torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
                opt.step()
            model.eval()
            v = validate(model, val, single)
            plan.step(v)
            if v < best:
                best, weights = v, {k: q.detach().clone() for k, q in model.state_dict().items()}
                if not single:
                    torch.save({"kind": "team", "weights": weights}, path)
            if epoch % 10 == 9 or epoch == epochs - 1:
                print(
                    f"{'single station' if single else 'all'}, epoch {epoch:3d} ({(time.time() - t0) / 60:4.1f} min): val {v:.3f}, best {best:.3f}, "
                    f"lr {opt.param_groups[0]['lr']:.0e}",
                    flush=True,
                )
        if weights:
            model.load_state_dict(weights)
    print(f"done: {path.stem}, best validation {best:.3f}")


if __name__ == "__main__":
    main()
