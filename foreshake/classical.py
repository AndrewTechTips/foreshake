"""The classical method we compare against, without neural networks.

1. location: grid search over the times the P wave reached the stations
2. magnitude: from Pd, the peak ground displacement in the first 3 seconds (Wu and Kanamori's formula)
3. shaking: attenuation formula log(PGA) = a + b M + c log(R) + d R + e h
The coefficients are fitted by least squares on the same quakes the transformer trains on.
"""

import numpy as np
from scipy.signal import butter, sosfilt

from foreshake.prepare import CONFIRM, RATE, p_time, travel_times

pd_filter = butter(2, 0.5, "highpass", fs=RATE, output="sos")  # integration piles up slow noise; this removes it


def peak_displacement(x, arrival, t):
    """log10(Pd) on the vertical, for stations with at least one second of signal after the P wave by time t."""
    r = np.full(len(x), np.nan)
    for i, s in enumerate(arrival):
        if not np.isfinite(s) or t - s < 1:
            continue
        a = int((s + 1) * RATE)  # the signal starts one second before the first detection
        z = x[i, 0, : int((min(s + 3, t) + 1) * RATE)].astype(np.float64)
        z -= z[: max(a - 25, 20)].mean()
        for _ in range(2):  # acceleration -> velocity -> displacement
            z = np.cumsum(sosfilt(pd_filter, z)) / RATE
        z = np.abs(sosfilt(pd_filter, z))
        pd, noise = z[max(a - 5, 0) :].max(), z[: max(a - 10, 5)].max()
        if pd > 2 * noise:
            r[i] = np.log10(pd + 1e-9)
    return r


class ClassicalMethod:
    def __init__(self):
        self.T = travel_times()
        g = np.arange(-150, 151, 5.0)
        self.depths = np.array([5, 10, 20, 40, 80, 120, 150.0])
        E, N, H = np.meshgrid(g, g, self.depths, indexing="ij")
        self.grid = np.stack([E.ravel(), N.ravel(), H.ravel()], 1)

    def fit(self, d):
        # Pd and the true distance -> magnitude
        # large quakes are rare; they get the same weight as in the network's training
        rows, y, sample_weight = [], [], []
        for i in range(len(d["mag"])):
            R = np.sqrt(np.sum((d["pos"][i] - d["loc"][i, :2]) ** 2, 1) + d["loc"][i, 2] ** 2 + 25)
            pd = peak_displacement(d["x"][i], d["arrival"][i], 30)
            ok = np.flatnonzero(np.isfinite(pd) & d["pga_mask"][i])
            for j in ok:
                rows.append([1, pd[j], np.log10(R[j])])
                y.append(d["mag"][i])
                sample_weight.append(np.sqrt(np.clip(4.0 ** (d["mag"][i] - 4), 1, 16) / len(ok)))
        rows, y, sample_weight = np.array(rows), np.array(y), np.array(sample_weight)
        good = np.ones(len(y), bool)
        for _ in range(3):
            self.mag_weights = np.linalg.lstsq(
                rows[good] * sample_weight[good, None], y[good] * sample_weight[good], rcond=None
            )[0]
            e = np.abs(y - rows @ self.mag_weights)
            good = e < 4.5 * np.median(e)

        M, Y = [], []
        for i in range(len(d["mag"])):
            m = d["pga_mask"][i]
            M.append(self.pga_features(d["mag"][i], d["loc"][i], d["pos"][i][m]))
            Y.append(d["pga"][i][m])
        M, Y = np.concatenate(M), np.concatenate(Y)
        for _ in range(3):  # drop the clearly faulty stations and fit again
            self.pga_weights = np.linalg.lstsq(M, Y, rcond=None)[0]
            good = np.abs(Y - M @ self.pga_weights) < 1.5
            M, Y = M[good], Y[good]
        return self

    @staticmethod
    def pga_features(mag, loc, points):
        R = np.sqrt(np.sum((points - loc[:2]) ** 2, 1) + loc[2] ** 2 + 25)
        return np.stack([np.ones(len(R)), np.full(len(R), mag), np.log10(R), R, np.full(len(R), loc[2])], 1)

    def grid_times(self, pos, mask):
        # how long the P wave takes from each grid point to each station
        dist = np.sqrt(((self.grid[:, None, :2] - pos[None, mask]) ** 2).sum(-1))
        return p_time(self.T, self.grid[:, 2:3], dist)

    def locate(self, pos, arrival, mask, t, P=None):
        """The grid point with the smallest error between measured and computed arrivals."""
        P = self.grid_times(pos, mask) if P is None else P
        s = arrival[mask]
        arrived = np.isfinite(s) & (s + CONFIRM <= t)
        start = np.median(s[arrived][None] - P[:, arrived], 1, keepdims=True)
        error = np.minimum(np.abs(start + P[:, arrived] - s[arrived]), 3).sum(1)
        # stations the wave hasn't reached yet tell us something too
        error += np.clip(t - (start + P[:, ~arrived]), 0, 3).sum(1) * 0.3
        error += np.abs(self.grid[:, 2] - 10) * 0.002 + np.hypot(*self.grid[:, :2].T) * 0.002
        return self.grid[np.argmin(error)]

    def magnitude(self, pd, loc, pos):
        ok = np.isfinite(pd)
        if not ok.any():
            return 4.0
        R = np.sqrt(np.sum((pos - loc[:2]) ** 2, 1) + loc[2] ** 2 + 25)
        return np.clip(
            np.median(self.mag_weights[0] + self.mag_weights[1] * pd[ok] + self.mag_weights[2] * np.log10(R[ok])),
            2.5,
            8.5,
        )
