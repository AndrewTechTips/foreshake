"""The regions we take earthquakes from, and the public FDSN servers behind the waveforms."""

import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
SET_DIR = DATA_DIR / os.environ.get("SET", "full")  # SET=small: a cut-down dataset for quick trials

# lat/lon: bounding box; keep_all_from: above this magnitude we keep every quake; max_quakes: upper limit
# threads: parallel requests, for servers that are slow but can take them
# channels: which instruments to ask for; BN = accelerometers at 40-50 samples per second
# no_accel_before: until this date the server only has the seismometers (HH)
REGIONS = {
    "new_zealand": {
        "server": "https://service.geonet.org.nz",
        "network": "NZ",
        "lat": (-47.5, -34.5),
        "lon": (166, 179),
        "catalog": "https://service.geonet.org.nz",
        "start": "2012",
        "min_mag": 3.5,
        "keep_all_from": 4.5,
        "max_quakes": 4500,
        "no_accel_before": "2017-01-01",
        "threads": 8,
    },
    "california": {
        "server": "https://service.scedc.caltech.edu",
        "network": "CI",
        "lat": (32, 37.5),
        "lon": (-121, -114.5),
        "catalog": "https://service.scedc.caltech.edu",
        "start": "2012",
        "min_mag": 3,
        "keep_all_from": 4,
        "max_quakes": 4000,
    },
    "italy": {
        "server": "https://webservices.ingv.it",
        "network": "IV",
        "lat": (36, 47),
        "lon": (6.5, 18.5),
        "catalog": "https://webservices.ingv.it",
        "start": "2012",
        "min_mag": 3,
        "keep_all_from": 4,
        "max_quakes": 4500,
        "threads": 8,
    },
    "chile": {
        "server": "https://service.earthscope.org",
        "network": "C1,C",
        "lat": (-40, -18),
        "lon": (-75, -66),
        "catalog": "usgs",
        "start": "2014",
        "min_mag": 4,
        "keep_all_from": 5,
        "max_quakes": 4000,
    },
    "romania": {
        "server": "https://eida-sc3.infp.ro",
        "network": "RO",
        "lat": (43.6, 48.2),
        "lon": (20.3, 29.7),
        "catalog": "https://eida-sc3.infp.ro",
        "start": "2012",
        "min_mag": 3,
        "keep_all_from": 4,
        "max_quakes": 2000,
    },
    "alaska": {
        "server": "https://service.earthscope.org",
        "network": "AK,AV,AT,II,IU",
        "lat": (57, 65),
        "lon": (-157, -145),
        "catalog": "usgs",
        "start": "2012",
        "min_mag": 3.5,
        "keep_all_from": 4,
        "max_quakes": 2000,
        "channels": "HN?,HH?,BN?",
        "threads": 5,
    },
}

TRAIN_REGIONS = ["new_zealand", "california", "italy"]
if SET_DIR.name == "full":
    TRAIN_REGIONS.append("chile")  # the small set has no Chile
UNSEEN_REGION = "romania"  # the model never sees a quake from here in training
TEST_REGIONS = [UNSEEN_REGION, "alaska"]  # Alaska: the second test, also run once

RATE = 50  # Hz, after resampling
SECONDS_BEFORE = 5  # the window opens 5 s before the quake starts
SECONDS_TOTAL = 120
N_SAMPLES = RATE * SECONDS_TOTAL
N_NEAREST = 16  # the ones closest to the first station reached
N_FAR = 8  # picked at random up to MAX_DISTANCE, so we also predict shaking further away
MAX_DISTANCE = 250  # km
MAX_FIRST_STATION = 100  # km; quakes further than this from any station (offshore) can't be warned about in time
