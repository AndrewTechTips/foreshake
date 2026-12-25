"""Download the quakes and store them processed: python -m foreshake.download region [max_quakes]

For each quake: its entry in the national catalogue, then the signals of the stations around it.
Raw signals are not kept; we save acceleration in cm/s^2 at 50 Hz, in data/full/<region>/<id>.npz.
It can be stopped at any time and picks up where it left off.
"""

import io
import json
import shutil
import sys
import threading
import time
import urllib.request
import warnings
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from obspy import Stream, UTCDateTime, read

from foreshake.catalog import catalog
from foreshake.regions import (
    DATA_DIR,
    MAX_DISTANCE,
    MAX_FIRST_STATION,
    N_FAR,
    N_NEAREST,
    N_SAMPLES,
    RATE,
    REGIONS,
    SECONDS_BEFORE,
    SECONDS_TOTAL,
)

warnings.filterwarnings("ignore")
MAX_VELOCITY = 0.008  # m/s; above this seismometers clip
THREADS = 4  # parallel requests to one server
MIN_FREE_GB = 20  # stop when the disk has less than this
CHANNELS_PER_REQUEST = 54  # the New Zealand server takes at most 60


def fetch(url, data=None, tries=3):
    for i in range(tries):
        try:
            request = urllib.request.Request(url, data=data, headers={"User-Agent": "python-fdsn"})
            with urllib.request.urlopen(request, timeout=90) as r:
                return b"" if r.status == 204 else r.read()
        except urllib.error.HTTPError as e:
            if e.code in (204, 404):
                return b""
            if i == tries - 1:
                raise
        except OSError:
            if i == tries - 1:
                raise
        time.sleep(2 * (i + 1))


def distance_km(lat1, lon1, lat2, lon2):
    # great-circle distance (haversine)
    lat1, lon1, lat2, lon2 = map(np.radians, (lat1, lon1, lat2, lon2))
    h = np.sin((lat2 - lat1) / 2) ** 2 + np.cos(lat1) * np.cos(lat2) * np.sin((lon2 - lon1) / 2) ** 2
    return 2 * 6371 * np.arcsin(np.sqrt(h))


def channels(z):
    # every channel of the network: coordinates, sensitivity, unit, operating period
    text = fetch(
        f"{z['server']}/fdsnws/station/1/query?network={z['network']}&channel={z.get('channels', 'HN?,HH?')}&level=channel&format=text"
    ).decode()
    channel_list = []
    for row in text.splitlines():
        p = row.split("|")
        if row.startswith("#") or len(p) < 17 or not p[11]:
            continue
        channel_list.append(
            {
                "network": p[0],
                "station": p[1],
                "loc": p[2].strip(),
                "channel": p[3],
                "lat": float(p[4]),
                "lon": float(p[5]),
                "scale": float(p[11]),
                "unit": p[13].upper(),
                "start": p[15][:19],
                "end": p[16][:19] or "2100-01-01T00:00:00",
            }
        )
    return channel_list


def choose_stations(channel_list, c, no_accel_before="0"):
    # one three-component instrument per station; accelerometers (HN) before seismometers (HH)
    t = c["time"][:19]
    groups = {}
    for k in channel_list:
        if k["start"] <= t <= k["end"] and k["scale"] != 0:
            groups.setdefault((k["station"], k["channel"][:2], k["loc"]), {})[k["channel"][2]] = k

    stations = {}
    preferred = "HH" if t < no_accel_before else "HN"
    for (station, kind, loc), comps in sorted(groups.items(), key=lambda g: (g[0][1] != preferred, g[0][1] == "HH")):
        if t < no_accel_before and kind != "HH":
            continue
        horizontal = [o for o in ("N", "E", "1", "2", "X", "Y") if o in comps]
        if "Z" in comps and len(horizontal) >= 2 and station not in stations:
            stations[station] = [comps["Z"], comps[horizontal[0]], comps[horizontal[1]]]
    if not stations:
        return []

    names = list(stations)
    widen = np.array([stations[s][0]["lat"] for s in names])
    lon = np.array([stations[s][0]["lon"] for s in names])
    d = distance_km(c["lat"], c["lon"], widen, lon)
    first = int(np.argmin(d))
    if d[first] > MAX_FIRST_STATION:
        return []

    # neighbours are chosen around the first station reached, not the epicentre: otherwise the station list would give the location away
    order = np.argsort(distance_km(widen[first], lon[first], widen, lon))
    nearest = list(order[:N_NEAREST])
    rest = [i for i in order[N_NEAREST:] if d[i] <= MAX_DISTANCE]
    rng = np.random.default_rng(int(UTCDateTime(c["time"]).timestamp))
    far = list(rng.permutation(rest)[:N_FAR]) if rest else []
    return [stations[names[int(i)]] for i in nearest + far]


def process(traces, k, start):
    """One channel: counts -> acceleration in cm/s^2, at 50 Hz, exactly on our window. None if it is missing."""
    traces = traces.select(station=k["station"], channel=k["channel"], location=k["loc"] if k["loc"] != "--" else "")
    if not traces:
        return None
    traces = traces.copy()
    for u in traces:
        u.data = u.data.astype(np.float64)
    traces.merge(fill_value="interpolate")
    u = traces[0]
    if u.stats.starttime > start + 1 or u.stats.endtime < start + SECONDS_TOTAL - 1:
        return None

    u.data = (u.data - np.median(u.data[: int(4 * u.stats.sampling_rate)])) / k["scale"]
    if k["unit"].startswith("M/S") and "**2" not in k["unit"] and "/S/S" not in k["unit"] and "^2" not in k["unit"]:
        if np.abs(u.data).max() > MAX_VELOCITY:
            return None  # the seismometer clipped, the real peak is lost
        u.differentiate()  # seismometers measure velocity
    u.filter("highpass", freq=0.075, corners=2)  # causal filter: it uses nothing from the future
    if u.stats.sampling_rate > 2.5 * RATE * 0.99:
        u.filter("lowpass", freq=20, corners=4)
    u.interpolate(
        RATE,
        method="linear",
        starttime=max(start, u.stats.starttime),
        npts=min(N_SAMPLES, int((u.stats.endtime - max(start, u.stats.starttime)) * RATE)),
    )
    x = np.zeros(N_SAMPLES)
    x[: len(u.data)] = u.data[:N_SAMPLES] * 100
    return x


def download_quake(c, z, channel_list, folder):
    path = folder / f"{c['id']}.npz"
    if path.exists():
        return "exists"
    stations = choose_stations(channel_list, c, z.get("no_accel_before", "0"))
    if len(stations) < 4:
        return "too far from stations"

    start = UTCDateTime(c["time"]) - SECONDS_BEFORE
    a, b = (start - 2).strftime("%Y-%m-%dT%H:%M:%S"), (start + SECONDS_TOTAL + 2).strftime("%Y-%m-%dT%H:%M:%S")
    requests = [
        f"{k['network']} {k['station']} {k['loc'] or '--'} {k['channel']} {a} {b}\n" for s in stations for k in s
    ]
    traces = Stream()
    for i in range(0, len(requests), CHANNELS_PER_REQUEST):
        raw = fetch(
            z["server"] + "/fdsnws/dataselect/1/query", "".join(requests[i : i + CHANNELS_PER_REQUEST]).encode()
        )
        if raw:
            traces += read(io.BytesIO(raw))
    if not traces:
        return "no signal"

    X, positions, names = [], [], []
    for s in stations:
        try:
            x = [process(traces, k, start) for k in s]
        except Exception:
            continue
        if any(v is None or not np.all(np.isfinite(v)) for v in x) or min(np.std(v) for v in x) == 0:
            continue
        X.append(np.stack(x))
        positions.append((s[0]["lat"], s[0]["lon"]))
        names.append(s[0]["station"])
    if len(X) < 4:
        return "too few stations with signal"

    temporary = path.with_suffix(".tmp")  # an interrupted run must not leave a broken file behind
    with open(temporary, "wb") as f:
        np.savez(
            f,
            x=np.clip(np.stack(X), -6e4, 6e4).astype(np.float16),
            stations=np.array(positions, np.float32),
            names=np.array(names),
            info=json.dumps(c),
        )
    temporary.rename(path)
    return "ok"


def main():
    region = sys.argv[1]
    z = REGIONS[region]
    max_quakes = int(sys.argv[2]) if len(sys.argv) > 2 else z["max_quakes"]
    folder = DATA_DIR / "full" / region
    folder.mkdir(parents=True, exist_ok=True)
    print(region, flush=True)
    z = {**z, "max_quakes": max_quakes}
    (quakes, total), channel_list = catalog(z, fetch), channels(z)
    print(
        f"  catalogue: {total} quakes, taking {len(quakes)}, of which "
        f"{sum(c['magnitude'] >= 5 for c in quakes)} above 5",
        flush=True,
    )
    # quakes that had too few stations last time are not requested again
    rejected_path = folder / "rejected.json"
    rejected = json.loads(rejected_path.read_text()) if rejected_path.exists() else {}
    print(f"  {len({k['station'] for k in channel_list})} stations in the network", flush=True)

    summary, lock, t0 = {}, threading.Lock(), time.time()

    def handle(c):
        if c["id"] in rejected:
            r = "rejected last time"
        elif shutil.disk_usage(folder).free < MIN_FREE_GB * 1e9:
            r = "disk almost full"
        else:
            try:
                r = download_quake(c, z, channel_list, folder)
            except Exception as e:
                r = f"error {type(e).__name__}"
        with lock:
            if r.startswith(("prea", "without")):
                rejected[c["id"]] = r
            summary[r] = summary.get(r, 0) + 1
            n = sum(summary.values())
            if n % 25 == 0 or n == len(quakes):
                print(f"  {region} {n}/{len(quakes)} in {time.time() - t0:.0f} s: {summary}", flush=True)
                rejected_path.write_text(json.dumps(rejected))

    with ThreadPoolExecutor(z.get("threads", THREADS)) as pool:
        list(pool.map(handle, quakes))


if __name__ == "__main__":
    main()
