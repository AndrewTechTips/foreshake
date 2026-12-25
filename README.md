<div align="center">

# Foreshake

**Earthquake early warning with a transformer,<br />
tested on two countries it was never trained on.**

[![Tests](https://github.com/AndrewTechTips/foreshake/actions/workflows/tests.yml/badge.svg)](https://github.com/AndrewTechTips/foreshake/actions/workflows/tests.yml)
![Python 3.11+](https://img.shields.io/badge/python-3.11%2B-3776AB?logo=python&logoColor=white)
![PyTorch](https://img.shields.io/badge/PyTorch-EE4C2C?logo=pytorch&logoColor=white)
[![MIT licence](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

</div>

An earthquake sends out a weak wave first (P). The one that does the damage (S) comes seconds later.
Foreshake listens to the stations nearest the source and uses the first seconds of signal to estimate
where the quake is, how big it is and how hard the ground will shake further away. It updates the
answer as the waves reach more stations.

I wanted to know if a model trained in some countries can warn one it has never seen. Romania, where I
live, had nine quakes above magnitude 5 in the 840 I could use since 2012, which is far too few to
train on. So the model learns from about 7,000 quakes in New Zealand, California, Italy and Chile, and
Romania and Alaska were kept out until the final tests.

The model is finished and both tests have been run. An interactive 3D demo comes next.

## Results

Mean error five seconds after the first station detects the quake. Shaking is in log10 units, so an
error of 0.3 means being off by a factor of two.

| | Classical method | Small network, no attention | **Foreshake** |
|---|---|---|---|
| **Romania**, 840 quakes | | | |
| Shaking, at a station | 0.521 | 0.328 | **0.291** |
| Shaking, where there is no station | 0.613 | 0.538 | **0.411** |
| Magnitude | 0.413 | n/a | **0.305** |
| **Alaska**, 1,334 quakes | | | |
| Shaking, at a station | 0.530 | 0.341 | 0.336 |
| Shaking, where there is no station | 0.669 | 0.423 | **0.395** |
| Magnitude | 0.486 | n/a | **0.256** |

For deep quakes under Vrancea, Bucharest would have about 25 seconds before the S wave, counting from
the moment three stations agree that it is a quake. Moving the data and delivering the alert would take
some of that.

### Where it falls short

I wrote three pass conditions before each test and ran each test once. The model met two of three both
times. In Romania its 90% intervals were too wide and held the true value 97% of the time. In Alaska it
only tied with the small network on deep quakes.

- At ten seconds the small network does better on deep Romanian quakes, with an error of 0.22
  against 0.27.
- It locates quakes no better than the classical method. The median error at five seconds is 16 km in
  Romania and 19 km in Alaska.
- The two magnitude 7.1 quakes in Alaska read 5.7 and 6.0 at five seconds.
- At five seconds, 13% of the Romanian quakes and 37% of the Alaskan ones had not been confirmed by
  three stations yet. Counting only the confirmed ones, the gain over the classical method in Alaska
  drops from 37% to 23%.

This is a research project. It isn't connected to a live network and shouldn't be used for real
warnings.

## How it works

Each station's three-component signal goes through a small 1D CNN and comes out as a vector. A
transformer then combines the stations, however many there are. For every pair it also gets their
relative position and the moment the wave reached the second one, and learns from that how much
attention to pay.

The network doesn't start from zero. The classical method gives a first answer: location from arrival
times, magnitude from how far the ground moved in the first three seconds, shaking from a formula that
fades with distance. The network learns how to correct it. It can predict the shaking at any point on
the map, and every answer comes with its uncertainty. The final answer combines five models trained
from different random seeds.

I also tried more deep quakes in training, the expected S-wave arrival as an input, soil type, and
blending in the small network. None of them passed the threshold I had set beforehand, so none of them
is in the final model.

## Run it

```bash
git clone https://github.com/AndrewTechTips/foreshake.git && cd foreshake
uv sync --extra dev
uv run pytest          # no data needed
```

The five final models are in [`models/`](models/). To rebuild everything, start from the public servers.
The download is about 10 GB and took me around 14 hours:

```bash
PY="uv run python" sh scripts/download_all.sh
uv run python -m foreshake.clean        # wrong scales, overlapping quakes
uv run python -m foreshake.prepare
uv run python -m foreshake.physics      # the classical answers the model starts from
uv run python -m foreshake.train --name final --physics --peaks --attention learned --epochs 40 --seed 0
uv run python -m foreshake.evaluate final_0
```

## Data

Signals come straight from the public servers of the networks below and are not republished here.

| Region | Network |
|---|---|
| New Zealand | [GeoNet](https://doi.org/10.21420/G19Y-9D40), GNS Science |
| California | [Southern California Seismic Network](https://doi.org/10.7914/SN/CI), through [SCEDC](https://doi.org/10.7909/C3WD3xH1) |
| Italy | [Rete Sismica Nazionale](https://doi.org/10.13127/SD/X0FXnH7QfY), INGV |
| Chile | [Red Sismológica Nacional](https://doi.org/10.7914/SN/C1), Universidad de Chile, through EarthScope |
| Romania | [Romanian Seismic Network](https://doi.org/10.7914/SN/RO), National Institute for Earth Physics |
| Alaska | [Alaska Geophysical Network](https://doi.org/10.7914/SN/AK) and [AV](https://doi.org/10.7914/SN/AV), [AT](https://doi.org/10.7914/SN/AT), [II](https://doi.org/10.7914/SN/II), [IU](https://doi.org/10.7914/SN/IU), through EarthScope |

Earthquake lists come from the same institutions, and from the [USGS](https://earthquake.usgs.gov/) for Chile and Alaska.

## Contact

**Andrei Condrea** · [condrea.andrey777@gmail.com](mailto:condrea.andrey777@gmail.com) ·
[LinkedIn](https://www.linkedin.com/in/andrei-condrea-b32148346) ·
[Portfolio](https://andrewtechtips.github.io/Portfolio-Website/)

[MIT licence](LICENSE)
