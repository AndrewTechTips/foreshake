<div align="center">

<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/logo-dark.svg" />
    <img alt="Foreshake" src=".github/logo-light.svg" width="380" />
  </picture>
</h1>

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
live, had nine quakes above magnitude 5 in the 824 I could use since 2012, which is far too few to
train on. So the model learns from about 7,000 quakes in New Zealand, California, Italy and Chile, and
Romania and Alaska were kept out until the final tests.

The model is finished and both tests have been run.

**[Open the site](https://andrewtechtips.github.io/foreshake/)** to follow one earthquake from the fault to
Bucharest, replay five real ones second by second, switch stations off and see what the model would have
said without them. You can also pick a place in Romania and see how many seconds of warning it would get, or
guess the magnitude of ten quakes from their first five seconds and compare yourself with the model. The [research notes](https://andrewtechtips.github.io/foreshake/research/) are there too,
including the ideas that didn't work.

[![A wave from an earthquake under Vrancea reaching the stations](web/public/card.jpg)](https://andrewtechtips.github.io/foreshake/)

## Results

Mean error five seconds after the first station detects the quake. Shaking is in log10 units, so an
error of 0.3 means being off by a factor of two.

| | Classical method | Small network, no attention | **Foreshake** |
|---|---|---|---|
| **Romania**, 824 quakes | | | |
| Shaking, at a station | 0.508 | 0.327 | **0.287** |
| Shaking, where there is no station | 0.599 | 0.525 | **0.413** |
| Magnitude | 0.402 | n/a | **0.298** |
| **Alaska**, 1,334 quakes | | | |
| Shaking, at a station | 0.530 | 0.341 | 0.336 |
| Shaking, where there is no station | 0.669 | 0.423 | **0.395** |
| Magnitude | 0.486 | n/a | **0.256** |

For deep quakes under Vrancea, Bucharest would have about 25 seconds before the S wave, counting from
the moment three stations agree that it is a quake. Moving the data and delivering the alert would take
some of that.

### Where it falls short

I wrote three pass conditions before each test. The model met two of three both times. In Romania its
90% intervals were too wide and held the true value 97% of the time. In Alaska it only tied with the
small network on deep quakes.

I meant to run each test once, but had to repeat Romania. Two of its stations, PLOR and PLOR4, turned
out to be the same recording under two names, so the model sometimes had the answer for a place next to
it. The table has the numbers without the copy. The first run gave 0.291 at a station and 0.411 where
there is none, and it passed and failed the same conditions.

- Romania's result without a station still looks better than it should. Up to seven instruments stand
  within a kilometre of each other at Ploștina, in Vrancea. Leaving out every place with another
  instrument that close, the gain over the classical method drops from 31% to 24%. The other regions
  barely change.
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

### The site

It is in [`web/`](web/): React, TypeScript and three.js, built into plain HTML files, so it needs no server. The
answers it shows were computed once by the scripts in [`scripts/`](scripts/).

```bash
cd web && npm ci
npm run dev                             # http://localhost:5181
npm test                                # the clock, the map, the sun, the wave times
# every page in Chrome, on a computer and on a phone screen
SITE_BASE=/foreshake/ npm run build && npm run test:pages
SITE_BASE=/foreshake/ npm run cards     # the pictures shown when a link is shared
```

## Data

Signals come straight from the public servers of the networks below. The full recordings are not republished
here. The site has short pieces of sixteen quakes, which belong to these networks and are not covered by the MIT
licence.

| Region | Network |
|---|---|
| New Zealand | [GeoNet](https://doi.org/10.21420/G19Y-9D40), GNS Science |
| California | [Southern California Seismic Network](https://doi.org/10.7914/SN/CI), through [SCEDC](https://doi.org/10.7909/C3WD3xH1) |
| Italy | [Rete Sismica Nazionale](https://doi.org/10.13127/SD/X0FXnH7QfY), INGV |
| Chile | [Red Sismológica Nacional](https://doi.org/10.7914/SN/C1), Universidad de Chile, through EarthScope |
| Romania | [Romanian Seismic Network](https://doi.org/10.7914/SN/RO), National Institute for Earth Physics |
| Alaska | [Alaska Geophysical Network](https://doi.org/10.7914/SN/AK) and [AV](https://doi.org/10.7914/SN/AV), [AT](https://doi.org/10.7914/SN/AT), [II](https://doi.org/10.7914/SN/II), [IU](https://doi.org/10.7914/SN/IU), through EarthScope |

Earthquake lists come from the same institutions, and from the [USGS](https://earthquake.usgs.gov/) for Chile and Alaska
and for the Vrancea quakes of 1977, 1986 and 1990 on the site.

The map on the site is put together by [`scripts/land.py`](scripts/land.py) from four sources, which keep
their own licences:

- mountains and sea depth: [ETOPO 2022](https://doi.org/10.25921/fd45-gt74), NOAA
- colours: [Sentinel-2 cloudless 2016](https://s2maps.eu) by EOX IT Services GmbH (contains modified Copernicus
  Sentinel data 2016 & 2017), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), with the tone changed
- city lights: [Black Marble 2016](https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps), NASA,
  through its Global Imagery Browse Services
- rivers and lakes in Romania: [ESA WorldCover 2021](https://esa-worldcover.org/en) (© ESA WorldCover project,
  contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium), CC BY 4.0

## Contact

Andrei Condrea, [condrea.andrey777@gmail.com](mailto:condrea.andrey777@gmail.com). I'm also on
[LinkedIn](https://www.linkedin.com/in/andrei-condrea-b32148346), and my other projects are in my
[portfolio](https://andrewtechtips.github.io/Portfolio-Website/).

[MIT licence](LICENSE)
