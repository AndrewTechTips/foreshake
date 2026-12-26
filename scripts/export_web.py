"""Everything the website draws, taken from the finished model: python scripts/export_web.py (after the final tests)

For each replayed quake, web/public/data/ gets
  <name>.json  stations, cities and the answer at every half second, plus how much each station was listened to
  <name>.bin   the vertical signals, ten values per second, as int16; the scale of each station is in the json
  <name>_travel.json  when the P wave reaches each depth and distance, for drawing the wave underground
  <name>_off.json     the same answer with one station switched off, for each station in turn
"""

import json
import sys

import numpy as np

from foreshake.evaluate import load_models
from foreshake.prepare import to_km
from foreshake.regions import ROOT
from foreshake.replay import PS_RATIO, QUAKES, final_classical, replay

OUT = ROOT / "web" / "public" / "data"
DISTANCES = np.arange(0, 451, 15.0)  # km
STEP = 10.0  # km, in depth
PAIR_TIMES = [1, 2, 3, 5, 10, 20]  # who listens to whom is only drawn at these seconds


def listened_to(models, k):
    """Attention averaged over heads, layers and models, at every half second: by the whole quake and by each station."""
    stations = np.mean(
        [layer.attention.weights[:, :, : k + 1, : k + 1].mean(1).cpu().numpy() for m in models for layer in m.layers], 0
    )
    share = lambda A: A[..., 1:] / np.maximum(A[..., 1:].sum(-1, keepdims=True), 1e-9)  # without the quake token
    return share(stations[:, 0]), share(stations[:, 1:])


def travel(depth, deepest=None):
    """P arrival at every depth and distance (iasp91). The S wave is taken PS_RATIO times slower, like everywhere else here."""
    from obspy.taup import TauPyModel

    model, deepest = TauPyModel("iasp91"), deepest or STEP * np.ceil((depth + 30) / STEP)
    depths = np.arange(0, deepest + 1, STEP)
    speed = lambda z: model.model.s_mod.v_mod.evaluate_above(np.maximum(z, 0.01), "p")

    def arrival(z, d):
        found = model.get_travel_times(depth, max(d, 0.1) / 111.19, ["p", "P", "Pn"], receiver_depth_in_km=z)
        if found:
            return min(u.time for u in found)
        # TauP has no direct ray towards some points around the source's own depth: a straight line is close enough there
        return np.hypot(z - depth, d) * np.mean([1 / speed(h).item() for h in np.linspace(depth, z, 9)])

    P = [[arrival(z, d) for d in DISTANCES] for z in depths]
    return {
        "depths": depths.tolist(),
        "distances": DISTANCES.tolist(),
        "ps_ratio": PS_RATIO,
        "P": np.round(P, 2).tolist(),
    }


def switched_off(name, q, classical, models):
    """The model run again without one station. Times are counted from the quake, because the first detection can move."""
    with np.load(QUAKES[name][1]) as d:
        names, places = d["names"], d["stations"]
    answers = {}
    for station in q["stations"]:
        # the same instrument can be served under a second name, which would quietly take its place
        same = np.hypot(*to_km(places[:, 0], places[:, 1], station["lat"], station["lon"]).T) < 0.05
        found = replay(name, classical, models, without=names[same].tolist())
        if found is None:
            answers[station["name"]] = None
            continue
        r = found[0]
        k = len(r["stations"])
        answers[station["name"]] = {
            "t0": r["t0"],
            "confirmed": r["confirmed"],
            "mag_pred": np.round(r["mag_pred"], 2).tolist(),
            "mag_sigma": np.round(r["mag_sigma"], 2).tolist(),
            "loc_pred": np.round(r["loc_pred"], 2).tolist(),
            "cities": np.round(np.array(r["shaking"])[:, k:], 2).tolist(),
        }
    return answers


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    classical, models = final_classical(), load_models([f"final_{s}" for s in range(5)])
    for name in sys.argv[1:] or QUAKES:
        q, c, _ = replay(name, classical, models)
        k = len(q["stations"])
        event, pairs = listened_to(models, k)
        signal = np.array(q.pop("signal"))
        scale = np.abs(signal).max(1)
        np.round(signal / scale[:, None] * 32767).astype("<i2").tofile(OUT / f"{name}.bin")
        q |= {"signal_scale": np.round(scale, 3).tolist(), "signal_rate": 10}
        at = [q["times"].index(t) for t in PAIR_TIMES]
        q |= {
            "attention": np.round(event, 3).tolist(),
            "pair_times": PAIR_TIMES,
            "attention_pairs": np.round(pairs[at], 3).tolist(),
        }
        (OUT / f"{name}.json").write_text(json.dumps(q, ensure_ascii=False, separators=(",", ":")))
        off = switched_off(name, q, classical, models)
        (OUT / f"{name}_off.json").write_text(json.dumps(off, separators=(",", ":")))
        (OUT / f"{name}_travel.json").write_text(json.dumps(travel(q["depth"]), separators=(",", ":")))
        print(
            name,
            k,
            "stations,",
            " ".join(f"{p.name} {p.stat().st_size / 1000:.0f} KB" for p in sorted(OUT.glob(f"{name}*"))),
        )


if __name__ == "__main__":
    main()
