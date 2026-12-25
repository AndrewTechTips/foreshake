<div align="center">

# Foreshake

**Earthquake early warning with a multi-station transformer,<br />
tested on countries it has never seen.**

[![Tests](https://github.com/AndrewTechTips/foreshake/actions/workflows/tests.yml/badge.svg)](https://github.com/AndrewTechTips/foreshake/actions/workflows/tests.yml)
![Python 3.11+](https://img.shields.io/badge/python-3.11%2B-3776AB?logo=python&logoColor=white)
![PyTorch](https://img.shields.io/badge/PyTorch-EE4C2C?logo=pytorch&logoColor=white)
[![MIT licence](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

</div>

When an earthquake starts, a weak wave (P) runs ahead of the destructive one (S). Foreshake listens to
the stations closest to the source and, from the first seconds of signal, estimates where the quake is,
how large it is and how hard the ground will shake further away. The answer is updated as the wave
reaches more stations.

**The question behind it:** can a model trained in a few countries warn one it has never seen? It learns
from New Zealand, California, Italy and Chile, and is tested on Romania and Alaska.

> **Status:** the model and both final tests are done. An interactive 3D demo is next, and this page
> will grow with it.

## Results

Mean error five seconds after the first station detects the quake; lower is better. Shaking is measured in
log10 units. Each test was run once, with the model and the rules fixed beforehand.

| | Classical method | Small network, no attention | **Foreshake** |
|---|---|---|---|
| **Romania**, 840 quakes | | | |
| Shaking, at a station | 0.521 | 0.328 | **0.291** |
| Shaking, where there is no station | 0.613 | 0.538 | **0.411** |
| Magnitude | 0.413 | – | **0.305** |
| **Alaska**, 1,334 quakes | | | |
| Shaking, at a station | 0.530 | 0.341 | 0.336 |
| Shaking, where there is no station | 0.669 | 0.423 | **0.395** |
| Magnitude | 0.486 | – | **0.256** |

For deep quakes under Vrancea, Bucharest would get about 25 seconds before the S wave, counted from the
moment three stations agree. Data and alert delivery delays are not subtracted.

**Where it falls short**

- At Alaskan stations it only ties with the small network, and on deep Romanian quakes the small network wins after ten seconds.
- It locates quakes no better than the classical method.
- The largest quakes are underestimated early on: two magnitude 7.1 events read more than a unit low at five seconds.
- At five seconds, 13% of the Romanian quakes and 37% of the Alaskan ones were not yet confirmed by three
  stations. On confirmed quakes alone, the gain in Alaska over the classical method drops from 37% to 23%.

This is a research project, not a warning service.

## How it works

1. A 1D CNN turns each station's three-component signal into a vector.
2. A transformer combines the stations, however many there are. Its attention learns from the geometry of
   each pair: how far apart they are and when the wave reached them.
3. It starts from the classical seismological answer and learns only the correction.
4. Any point on the map can ask for its own shaking, station or not.
5. Every answer carries its uncertainty, and five models vote.

## Run it

```bash
git clone https://github.com/AndrewTechTips/foreshake.git && cd foreshake
uv sync --extra dev
uv run pytest          # no data needed
```

The five final models are in [`models/`](models/). To rebuild everything from the public servers (about 10 GB
and half a day of downloading):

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
