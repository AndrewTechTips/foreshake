"""Checks that need no downloaded data: a made-up quake, recorded by made-up stations."""

import numpy as np
import pytest

from foreshake.classical import ClassicalMethod
from foreshake.evaluate import load_models, predict
from foreshake.prepare import (
    CONFIRM,
    N_INPUT,
    N_STATIONS,
    PHYSICS_TIMES,
    RATE,
    associate,
    detect,
    p_time,
    repeated_records,
    travel_times,
)
from foreshake.station_memory import StationMemory
from foreshake.train import s_arrival

QUAKE = np.array([30.0, -20.0, 40.0])  # east, north, depth in km
T = 5  # seconds after the first detection


@pytest.fixture(scope="module")
def table():
    return travel_times()


@pytest.fixture(scope="module")
def quake(table):
    """Twelve stations, the first one at the origin, with the arrivals the Earth model gives."""
    rng = np.random.default_rng(3)
    n = 12
    pos, mask = np.zeros((N_STATIONS, 2), np.float32), np.arange(N_STATIONS) < n
    angle, far = rng.uniform(0, 2 * np.pi, n - 1), rng.uniform(25, 110, n - 1)
    pos[1:n] = QUAKE[:2] + np.stack([far * np.cos(angle), far * np.sin(angle)], -1)
    travel = p_time(table, QUAKE[2], np.hypot(*(pos - QUAKE[:2]).T))
    order = np.argsort(np.where(mask, travel, np.inf))
    pos, travel = pos[order], travel[order]
    pos, arrival = np.where(mask[:, None], pos - pos[0], 0), np.where(mask, travel - travel[0], np.nan)
    x = rng.normal(0, 1e-3, (N_STATIONS, 3, N_INPUT)) * mask[:, None, None]
    for i in range(n):
        a = int((arrival[i] + 1) * RATE)
        x[i, :, a:] += rng.normal(0, 2, x[i, :, a:].shape)
    return {"x": x, "pos": pos.astype(np.float32), "mask": mask, "arrival": arrival.astype(np.float32)}


def batch(q, table):
    k = len(PHYSICS_TIMES)
    d = {name: v[None].copy() for name, v in q.items()}
    d |= {"c_mag": np.full((1, k), 5.0), "c_loc": np.tile(QUAKE, (1, k, 1)), "c_pga": np.zeros((1, k, N_STATIONS))}
    d["c_arrival"] = np.nan_to_num(np.repeat(d["arrival"][:, None], k, 1))
    d["c_arrival_s"] = s_arrival(d["pos"], d["c_loc"], d["c_arrival"])
    d |= {"peaks": np.zeros((1, N_STATIONS, k, 2)), "pga_mask": d["mask"], "pga": np.zeros((1, N_STATIONS))}
    return d | {"mag": np.zeros(1), "loc": np.zeros((1, 3))}


@pytest.fixture(scope="module")
def models():
    return load_models(["final_0"])


def test_p_wave_speed_is_realistic(table):
    d = np.arange(50, 300, 50)
    t = p_time(table, 10, d)
    assert (np.diff(t) > 0).all()
    assert ((d / t > 5) & (d / t < 8.5)).all()


def test_detector_finds_the_onset_and_ignores_noise():
    rng = np.random.default_rng(0)
    z = rng.normal(0, 1e-3, 60 * RATE)
    assert len(detect(z)) == 0
    z[30 * RATE :] += rng.normal(0, 0.1, 30 * RATE)
    assert detect(z)[0] == pytest.approx(30 - 5, abs=0.3)  # seconds from the origin time, 5 s into the window


def test_one_station_is_not_an_earthquake():
    D = np.abs(np.subtract.outer(np.arange(5), np.arange(5))) * 20.0
    nothing = np.array([])
    assert associate([np.array([1.0]), *[nothing] * 4], D) is None
    first, arrival = associate([np.array([1.0]), np.array([3.0]), np.array([5.0]), nothing, nothing], D)
    assert first == 0 and np.isnan(arrival[3:]).all()


def test_a_recording_served_twice_is_counted_once():
    rng = np.random.default_rng(0)
    a, b, c = rng.normal(size=(3, 1000))
    places = np.array([[45.85, 26.65], [45.85, 26.65], [45.85, 26.65], [46.5, 27.0]])
    # the same signal at the same place, another instrument at that place, the same signal somewhere else
    assert repeated_records(np.stack([a, a + 3, b, a]), places).tolist() == [False, True, False, False]
    assert not repeated_records(np.stack([a, b, c, a]), places).any()


def test_grid_search_finds_the_epicentre(quake):
    loc = ClassicalMethod().locate(quake["pos"], quake["arrival"], quake["mask"], 30)
    first = int(np.argmin(np.where(quake["mask"], np.hypot(*quake["pos"].T), np.inf)))
    away = np.hypot(*(quake["pos"] - loc[:2]).T)[quake["mask"]]
    computed = p_time(travel_times(), loc[2], away)
    assert np.abs(computed - computed[first] - quake["arrival"][quake["mask"]]).mean() < 0.5


def test_the_model_never_looks_ahead(quake, table, models):
    d = batch(quake, table)
    before = predict(models, d, T)
    d["x"][..., int((T + 1) * RATE) + 1 :] = 50  # everything recorded after time T
    late = d["arrival"] + CONFIRM > T
    d["arrival"][late] += 3
    after = predict(models, d, T)
    for name in ("mag", "loc", "pga"):
        np.testing.assert_allclose(before[name][0], after[name][0], atol=1e-5)


def test_missing_stations_change_nothing(quake, table, models):
    d = batch(quake, table)
    before = predict(models, d, T)["mag"][0]
    d["x"][:, ~quake["mask"]] = 9
    np.testing.assert_allclose(before, predict(models, d, T)["mag"][0], atol=1e-5)


def test_station_order_does_not_matter(quake, table, models):
    d = batch(quake, table)
    order = np.random.default_rng(1).permutation(N_STATIONS)
    mixed = {
        k: v[:, order] if k in ("x", "pos", "mask", "arrival", "peaks", "pga_mask", "pga") else v for k, v in d.items()
    }
    mixed |= {k: d[k][:, :, order] for k in ("c_pga", "c_arrival", "c_arrival_s")}
    a, b = predict(models, d, T), predict(models, mixed, T)
    np.testing.assert_allclose(a["mag"][0], b["mag"][0], atol=1e-4)
    np.testing.assert_allclose(a["pga"][0][:, order], b["pga"][0], atol=1e-4)


def test_station_memory_learns_a_constant_mistake():
    places, memory = np.array([[45.0, 26.0], [45.5, 26.5]]), StationMemory()
    assert memory.correction(places) == pytest.approx([0, 0])
    for _ in range(50):
        memory.add(places, np.array([0.3, -0.2]))
    assert memory.correction(places) == pytest.approx([0.3, -0.2], abs=0.05)
