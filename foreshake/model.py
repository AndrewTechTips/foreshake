"""The transformer: every station becomes a vector and attention combines them, however many there are.

Input: the signals seen up to time t and the station positions relative to the first station that detected the P wave.
Output, each with its own uncertainty: magnitude, location (east, north, depth) and shaking at any requested point.
With physics=True it starts from the classical method's answer and only learns how to correct it.
"""

import math

import torch
from torch import nn

N_PAIR = 5  # how many numbers describe a pair of stations


def physics_pairs(pos_a, arrival_a, pos_b, arrival_b, loc, residual_b, arrived_b):
    """What links point A to station B, along the wave's path from the estimated location.

    It doesn't depend on how the map is rotated, so not on the country either. arrival_a/arrival_b are computed times, not measured ones.
    """
    dist = (pos_a[:, :, None] - pos_b[:, None]).norm(dim=-1) / 100
    time = (arrival_a[:, :, None] - arrival_b[:, None]).abs() / 10
    a = nn.functional.normalize(pos_a - loc[:, None], dim=-1, eps=1.0)
    b = nn.functional.normalize(pos_b - loc[:, None], dim=-1, eps=1.0)
    direction = a @ b.transpose(1, 2) - 1  # 0 if the wave leaves in the same direction towards both
    n = pos_a.shape[1]
    return torch.stack(
        [-dist, -time, direction, -residual_b[:, None].expand(-1, n, -1) / 3, arrived_b[:, None].expand(-1, n, -1)], -1
    )


def learned_pairs(pos_a, pos_b, arrival_b, arrived_b):
    # the variant we kept: only relative position and arrival time, no formula
    d = (pos_a[:, :, None] - pos_b[:, None]) / 100
    n = pos_a.shape[1]
    return torch.cat(
        [
            d,
            d.norm(dim=-1, keepdim=True),
            arrival_b[:, None, :, None].expand(-1, n, -1, -1) / 10,
            arrived_b[:, None, :, None].expand(-1, n, -1, -1),
        ],
        -1,
    )


def without_physics(f):
    # only measurements are left: when the wave reached each station and how far the ground moved
    r = {k: torch.zeros_like(v) for k, v in f.items()}
    r["station"][..., 2:] = f["station"][..., 2:]
    return r | {"arrival": f["arrival"], "arrived": f["arrived"]}


class Attention(nn.Module):
    """Multi-head attention: softmax(Q K^T / sqrt(d) + bonus) V. The bonus comes from the geometry of the pair."""

    def __init__(self, d, n_heads, kind="plain"):
        super().__init__()
        self.kind = kind
        if kind == "physics":
            self.bonus = nn.Linear(N_PAIR, n_heads, bias=False)
        elif kind == "learned":
            self.bonus = nn.Sequential(nn.Linear(N_PAIR, 32), nn.GELU(), nn.Linear(32, n_heads, bias=False))
        if kind in ("physics", "learned"):
            nn.init.zeros_(
                (self.bonus if kind == "physics" else self.bonus[-1]).weight
            )  # start from ordinary attention
        self.n_heads = n_heads
        self.Wq, self.Wk, self.Wv, self.Wo = (nn.Linear(d, d) for _ in range(4))
        self.weights = None  # kept at evaluation time, to see which stations it looks at

    def forward(self, q, kv, mask, pairs=None):
        B, n, d = q.shape
        h = self.n_heads
        Q = self.Wq(q).view(B, n, h, d // h).transpose(1, 2)
        K = self.Wk(kv).view(B, -1, h, d // h).transpose(1, 2)
        V = self.Wv(kv).view(B, -1, h, d // h).transpose(1, 2)

        score = Q @ K.transpose(-2, -1) / math.sqrt(d // h)
        if self.kind == "mean":  # for comparison only: every station counts the same
            score = score * 0
        if pairs is not None:
            bonus = self.bonus(pairs).permute(0, 3, 1, 2)
            # the first key (and the first query, in the station layers) is the quake token, not a station
            score = score + nn.functional.pad(bonus, (1, 0, n - bonus.shape[2], 0))
        score = score.masked_fill(~mask[:, None, None, :], -1e9)  # missing stations get no attention
        A = score.softmax(dim=-1)
        if not self.training:
            self.weights = A.detach()
        return self.Wo((A @ V).transpose(1, 2).reshape(B, n, d))


class Block(nn.Module):
    def __init__(self, d, n_heads, dropout, kind="plain"):
        super().__init__()
        self.n1, self.n2 = nn.LayerNorm(d), nn.LayerNorm(d)
        self.attention = Attention(d, n_heads, kind)
        self.mlp = nn.Sequential(nn.Linear(d, 4 * d), nn.GELU(), nn.Dropout(dropout), nn.Linear(4 * d, d))
        self.dropout = nn.Dropout(dropout)

    def forward(self, q, kv, mask, pairs=None):
        nq = self.n1(q)
        q = q + self.dropout(self.attention(nq, nq if kv is None else kv, mask, pairs))
        return q + self.dropout(self.mlp(self.n2(q)))


class FourierPosition(nn.Module):
    # sin/cos at several wavelengths (5 to 1000 km), so the network can tell short distances from long ones
    def __init__(self, d, n_frequencies=16):
        super().__init__()
        self.register_buffer("frequencies", 2 * math.pi / torch.logspace(math.log10(5), 3, n_frequencies))
        self.projection = nn.Linear(4 * n_frequencies, d)

    def forward(self, pos):
        u = pos[..., None] * self.frequencies
        return self.projection(torch.cat([u.sin(), u.cos()], -1).flatten(-2))


class StationEncoder(nn.Module):
    """1D CNN: one station's signal (3 components) -> a vector of size d."""

    def __init__(self, d, dropout):
        super().__init__()
        layers, make_input = [], 3
        for out, step in ((32, 2), (48, 2), (64, 3), (96, 3), (128, 3)):
            layers += [nn.Conv1d(make_input, out, 7, step, 3), nn.GroupNorm(8, out), nn.GELU()]
            make_input = out
        self.cnn = nn.Sequential(*layers)
        self.out = nn.Sequential(nn.Linear(128 * 15 + 4, d), nn.GELU(), nn.Dropout(dropout), nn.Linear(d, d))

    def forward(self, x, measurements):
        # measurements: how strong the signal is, whether the P wave has arrived and when
        h = self.cnn(x)
        return self.out(torch.cat([h.flatten(1), measurements], 1))


class Foreshake(nn.Module):
    def __init__(
        self,
        d=128,
        n_layers=4,
        n_heads=8,
        dropout=0.15,
        physics=False,
        attention="plain",
        peaks=False,
        classical_loc=False,
        s_wave=False,
        drop=None,
    ):
        super().__init__()
        self.drop = drop  # the piece taken out to see what it brings: "physics" or "signal"
        self.classical_loc = (
            classical_loc  # the location stays the classical one, the network only learns its uncertainty
        )
        self.attention_kind = attention
        self.n_measures = 4 if peaks else 2
        self.n_point = 4 if s_wave else 3
        self.station = StationEncoder(d, dropout)
        self.position = FourierPosition(d)
        self.time = nn.Linear(1, d)
        self.event = nn.Parameter(torch.randn(1, 1, d) * 0.02)  # sums up the whole quake
        self.layers = nn.ModuleList(Block(d, n_heads, dropout, attention) for _ in range(n_layers))
        self.norm = nn.LayerNorm(d)
        self.query = nn.ModuleList(Block(d, n_heads, dropout, attention) for _ in range(2))
        self.magnitude = nn.Linear(d, 2)
        self.loc = nn.Linear(d, 6)
        self.shaking = nn.Sequential(nn.LayerNorm(d), nn.Linear(d, d), nn.GELU(), nn.Linear(d, 2))
        if physics:
            # shaking from the formula, distance, time left until the P wave; optionally until the S wave too
            self.f_point = nn.Linear(self.n_point, d)
            # how far the measured arrival and peak are from the computed ones; optionally peak velocity and displacement
            self.f_station = nn.Linear(self.n_measures, d)
            self.f_event = nn.Linear(2, d)  # classical magnitude and depth
            for layer in (self.magnitude, self.loc, self.shaking[-1]):
                nn.init.zeros_(layer.weight)  # the correction starts at 0
                nn.init.zeros_(layer.bias)

    def pairs(self, pos, points, physics):
        if self.attention_kind in ("plain", "mean"):
            return None, None
        f = physics
        if self.attention_kind == "learned":
            return (
                learned_pairs(pos, pos, f["arrival"], f["arrived"]),
                learned_pairs(points, pos, f["arrival"], f["arrived"]),
            )
        loc = f["loc"][:, :2] * 100  # km
        return (
            physics_pairs(pos, f["expected"], pos, f["expected"], loc, f["residual"], f["arrived"]),
            physics_pairs(points, f["expected_points"], pos, f["expected"], loc, f["residual"], f["arrived"]),
        )

    def forward(self, x, measurements, pos, mask, t, points, physics=None):
        B, S = x.shape[:2]
        if self.drop == "signal":
            x = x * 0
        elif self.drop == "physics":
            physics = without_physics(physics)
        h = self.station(x.flatten(0, 1), measurements.flatten(0, 1)).view(B, S, -1) + self.position(pos)
        time = self.time(t[:, None, None] / 30)
        event = self.event + time
        if physics:
            h = (
                h
                + self.f_point(physics["point"][..., : self.n_point])
                + self.f_station(physics["station"][..., : self.n_measures])
            )
            event = event + self.f_event(physics["event"])[:, None]
        h = torch.cat([event, h + time], 1)
        m = torch.cat([torch.ones(B, 1, dtype=torch.bool, device=x.device), mask], 1)
        station_pairs, point_pairs = self.pairs(pos, points, physics)
        for layer in self.layers:
            h = layer(h, None, m, station_pairs)
        h = self.norm(h)

        # every point where we want the shaking "asks" the stations
        q = self.position(points) + h[:, :1]
        if physics:
            q = q + self.f_point(physics["point"][..., : self.n_point])
        for layer in self.query:
            q = layer(q, h, m, point_pairs)
        mag, loc, shaking = self.magnitude(h[:, 0]), self.loc(h[:, 0]), self.shaking(q)
        if self.classical_loc:
            loc = torch.cat([torch.zeros_like(loc[:, :3]), loc[:, 3:]], -1)
        if physics:
            # the classical answer is added to the mean; the spread stays the network's own
            mag, loc, shaking = (
                v + torch.cat([c, torch.zeros_like(c)], -1)
                for v, c in ((mag, physics["mag"]), (loc, physics["loc"]), (shaking, physics["pga"]))
            )
        return mag, loc, shaking
