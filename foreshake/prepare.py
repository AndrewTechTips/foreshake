"""Turn the downloaded signals into what the model sees: python -m foreshake.prepare

Time 0 = the first station that detects the P wave. The model only gets what was recorded up to each moment after it.
Run after clean. For each region: prepared_<region>.npz and, separately, the signals in prepared_<region>_x.npy
"""

import json
import sys
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
from zipfile import BadZipFile

import numpy as np
from scipy.signal import butter, sosfilt

from foreshake.regions import DATA_DIR, MAX_FIRST_STATION, RATE, REGIONS, SECONDS_BEFORE, SET_DIR

SECONDS_SEEN = 30  # the longest we wait after the first detection
N_INPUT = RATE * (SECONDS_SEEN + 1)  # one second before the detection + 30 after
N_STATIONS = 24
MAX_SPREAD = 300  # km; stations further than this from the first one no longer help
CONFIRM = 0.5  # seconds; a detection can be used only after this long
PHYSICS_TIMES = [
    1.0,
    2.0,
    3.0,
    4.0,
    5.0,
    7.0,
    10.0,
    14.0,
    20.0,
    30.0,
]  # when the classical method and the peaks are computed
slow_filter = butter(2, 0.075, "highpass", fs=RATE, output="sos")
p_filter = butter(3, (2, 15), "bandpass", fs=RATE, output="sos")
depths = np.array([0, 5, 10, 20, 30, 40, 60, 80, 100, 125, 150, 175, 200, 225, 250.0])
distances = np.arange(0, 451, 10.0)  # km


def travel_times():
    """p_time[i, j] = how long the P wave takes from depth i to distance j (iasp91 Earth model)."""
    path = DATA_DIR / "p_times.npy"
    if not path.exists():
        from obspy.taup import TauPyModel

        model = TauPyModel("iasp91")
        T = np.array(
            [
                [
                    min(u.time for u in model.get_travel_times(h, max(d, 0.1) / 111.19, ["p", "P", "Pn"]))
                    for d in distances
                ]
                for h in depths
            ]
        )
        path.parent.mkdir(exist_ok=True)
        np.save(path, T)
    return np.load(path)


def p_time(T, h, d):
    # bilinear interpolation in the table; h and d can be arrays
    i = np.clip(np.searchsorted(depths, h, side="right") - 1, 0, len(depths) - 2)
    a = np.clip((h - depths[i]) / (depths[i + 1] - depths[i]), 0, 1)
    f = np.clip(np.asarray(d) / 10, 0, len(distances) - 1.001)
    j = f.astype(int)
    b = f - j
    return (1 - a) * ((1 - b) * T[i, j] + b * T[i, j + 1]) + a * ((1 - b) * T[i + 1, j] + b * T[i + 1, j + 1])


def to_km(widen, lon, lat0, lon0):
    # local coordinates (east, north) in km around a point
    return np.stack([(lon - lon0) * 111.19 * np.cos(np.radians(lat0)), (widen - lat0) * 111.19], -1)


def detect(z):
    """STA/LTA on the signal filtered at 2-15 Hz: the mean over 0.4 s against the mean of the 4 s before.

    A detection stays only if the next half second is also well above the noise. Returns seconds from the origin time.
    """
    e = np.abs(sosfilt(p_filter, z - np.median(z[:200]))) + 1e-9
    e[:25] = np.median(e[25:220])  # filter start-up
    s = np.concatenate([[0], np.cumsum(e, dtype=np.float64)])
    short, padded, after = 20, 200, int(CONFIRM * RATE)
    n = np.arange(short + padded, len(z) - after)
    noise = (s[n - short] - s[n - short - padded]) / padded
    above = (s[n] - s[n - short]) / short > 5 * noise
    start = above & ~np.concatenate([[False], above[:-1]])
    t = n[start & ((s[n + after] - s[n]) / after > 4 * noise)] / RATE - SECONDS_BEFORE
    return t[np.diff(t, prepend=-99) > 1]


def associate(P, D):
    """Tie the stations' detections into one quake without knowing where it was.

    P: detections of each station, D: distances between stations. Between two stations the P wave can't be later than
    distance / 6 km/s (plus a second). The first good detection is one confirmed by at least 2 of its 4 nearest neighbours.
    """
    for t, i in sorted((t, i) for i, p in enumerate(P) for t in p):
        possible = [p[(p >= t) & (p <= t + D[i, j] / 6 + 1)] for j, p in enumerate(P)]
        neighbours = [j for j in np.argsort(D[i]) if j != i][:4]
        if sum(len(possible[j]) > 0 for j in neighbours) >= 2:
            arrival = np.array([p[0] if len(p) else np.nan for p in possible])
            arrival[i] = t
            return i, arrival
    return None


def quake_peak(x, p_arrival, mag):
    """Peak shaking at each station, searched only while our quake's waves pass: from P until after S.

    Returns the peak, when it came (seconds from the origin time) and whether it can be trusted. The true location is used
    here because this is the answer we compare against, not something the model sees.
    """
    channel, t = np.abs(x), np.arange(x.shape[2]) / RATE - SECONDS_BEFORE
    peak = channel.max(1)
    end = 1.75 * p_arrival + (90 if mag >= 6 else 30)
    before = np.where(t[None] < p_arrival[:, None] - 1, peak, 0).max(1)
    v = np.where((t[None] >= p_arrival[:, None] - 1) & (t[None] <= end[:, None]), peak, 0)
    pga, peak_index = v.max(1), v.argmax(1)
    per_channel = channel.max(2)
    good = (pga > 2 * before) & (pga > 0.005)  # otherwise we are measuring noise
    good &= pga < 5 * np.sort(v, 1)[:, -15]  # a single sample sticking out is an electrical glitch
    good &= per_channel.max(1) < 30 * per_channel.min(1)  # a dead or broken channel
    good &= pga < 2500  # none of these quakes was recorded above 2.5 g
    return pga, t[peak_index], good


def peaks_until(x, start, times=PHYSICS_TIMES):
    """Peak ground velocity and displacement from the first detection up to each moment: log10, [station, time, 2].

    Displacement says the most about how large the quake is; the network can hardly get it from acceleration alone.
    """
    v = sosfilt(slow_filter, np.cumsum(sosfilt(slow_filter, x.astype(np.float64)), -1) / RATE)
    u = sosfilt(slow_filter, np.cumsum(v, -1) / RATE)
    ends = [start + int((t + 1) * RATE) for t in times]
    tops = [np.maximum.accumulate(np.linalg.norm(s, axis=1)[:, start:], -1) for s in (v, u)]
    return np.stack([np.log10(m[:, [c - start for c in ends]] + 1e-6) for m in tops], -1)


def repeated_records(z, stations):
    """The same recording served under two names, like PLOR and PLOR4 in Romania. The first one stays, the rest go."""
    z = z - z.mean(1, keepdims=True)
    norms, repeated = np.sqrt((z**2).sum(1)) + 1e-9, np.zeros(len(z), bool)
    for i in range(len(z)):
        for j in range(i):
            same_place = np.hypot(*to_km(*stations[i], *stations[j])) < 0.01
            if same_place and not repeated[j] and z[i] @ z[j] > 0.999 * norms[i] * norms[j]:
                repeated[i] = True
    return repeated


def one_quake(job, times=PHYSICS_TIMES):
    path, T, cleaning = job
    try:
        with np.load(path) as d:
            x, stations, info = d["x"].astype(np.float32), d["stations"], json.loads(str(d["info"]))
            kept = ~np.isin(d["names"], list(cleaning["stations"]))
    except (BadZipFile, EOFError):  # still downloading
        return "incomplete file"
    if info["id"] in cleaning["duplicates"]:
        return "catalogue duplicate"
    if info["id"] in cleaning["overlapping"]:
        return "overlaps another"
    kept &= np.hypot(*to_km(stations[:, 0], stations[:, 1], *stations[0]).T) < MAX_SPREAD
    x, stations = x[kept], stations[kept]
    kept = ~repeated_records(x[:, 0], stations)
    x, stations = x[kept], stations[kept]
    if len(x) < 4:
        return "too few stations"
    h = max(info["depth"], 0)
    dist = np.hypot(*to_km(stations[:, 0], stations[:, 1], info["lat"], info["lon"]).T)
    if dist.min() > MAX_FIRST_STATION:
        return "too far from stations"
    theoretical = p_time(T, h, dist)

    km = to_km(stations[:, 0], stations[:, 1], *stations[0])
    found = associate([detect(z) for z in x[:, 0]], np.linalg.norm(km[:, None] - km[None], axis=-1))
    if found is None:
        return "undetected"
    first, arrival = found
    t0 = arrival[first]
    # the true location is used only here, to check that we detected the catalogue quake and not something else
    if abs(t0 - np.min(theoretical)) > 5:
        return "another detection"

    start = int(round((t0 + SECONDS_BEFORE - 1) * RATE))
    if start < 0 or start + N_INPUT > x.shape[2]:
        return "outside the window"
    pga, peak_time, good = quake_peak(x, theoretical, info["magnitude"])
    if good.sum() < 4:
        return "shaking below noise"

    X = np.zeros((N_STATIONS, 3, N_INPUT), np.float16)
    pos, peaks = np.zeros((N_STATIONS, 2), np.float32), np.zeros((N_STATIONS, len(times), 2), np.float32)
    mask, pga_mask = np.zeros(N_STATIONS, bool), np.zeros(N_STATIONS, bool)
    log_pga, t_peak, sos = (
        np.zeros(N_STATIONS, np.float32),
        np.zeros(N_STATIONS, np.float32),
        np.full(N_STATIONS, np.nan, np.float32),
    )
    k = len(x)
    X[:k] = x[:, :, start : start + N_INPUT]
    peaks[:k] = peaks_until(x, start, times)
    pos[:k] = to_km(stations[:, 0], stations[:, 1], *stations[first])
    # the model sees every station, as it would live, but is only corrected where the measured shaking can be trusted
    mask[:k], pga_mask[:k] = True, good
    log_pga[:k], t_peak[:k], sos[:k] = np.log10(pga + 1e-6), peak_time - t0, arrival - t0
    epicentre = to_km(np.float64(info["lat"]), np.float64(info["lon"]), *stations[first].astype(float))
    return {
        "x": X,
        "pos": pos,
        "mask": mask,
        "pga_mask": pga_mask,
        "pga": log_pga,
        "t_peak": t_peak,
        "arrival": sos,
        "peaks": peaks,
        "mag": info["magnitude"],
        "loc": np.array([*epicentre, h], np.float32),
        "t0": t0,
        "time": info["time"][:19],
        "id": info["id"],
        "origin": stations[first],
    }


def main():
    T, cleaning = travel_times(), json.loads((SET_DIR / "cleaning.json").read_text())
    for region in sys.argv[1:] or [z for z in REGIONS if (SET_DIR / z).exists()]:
        paths = sorted((SET_DIR / region).glob("*.npz"))
        with ProcessPoolExecutor(6) as p:
            r = list(p.map(one_quake, [(f, T, cleaning[region]) for f in paths], chunksize=8))
        lost = Counter(c for c in r if isinstance(c, str))
        r = sorted((c for c in r if not isinstance(c, str)), key=lambda c: c["time"])
        # signals in their own file, so we can read just the part we need
        X = np.lib.format.open_memmap(
            SET_DIR / f"prepared_{region}_x.npy", "w+", np.float16, (len(r), N_STATIONS, 3, N_INPUT)
        )
        for i, c in enumerate(r):
            X[i] = c.pop("x")
        X.flush()
        np.savez(SET_DIR / f"prepared_{region}.npz", **{k: np.stack([c[k] for c in r]) for k in r[0]})
        m = np.array([c["mag"] for c in r])
        print(
            f"{region}: {len(r)} out of {len(paths)} quakes, {np.sum(m >= 5)} above 5, {np.sum(m >= 6)} above 6, "
            f"{np.mean([c['mask'].sum() for c in r]):.1f} stations on average, {np.mean([c['pga_mask'].sum() for c in r]):.1f} with trusted shaking; lost: {dict(lost)}",
            flush=True,
        )


if __name__ == "__main__":
    main()
