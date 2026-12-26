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

This page is the short version of the research behind it: what others had already done, how I built and
tested the model, what the results are and which ideas I dropped. The
**[site](https://andrewtechtips.github.io/foreshake/)** shows the same work on real recordings.

<a href="https://andrewtechtips.github.io/foreshake/">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset=".github/pictures/story.jpg" />
    <img alt="The front page of the site: an earthquake 127 km under Vrancea, the fast wave reaching the stations, the first answer of the model and the strong wave reaching Bucharest" src=".github/pictures/story.webp" width="100%" />
  </picture>
</a>

<sub>The magnitude 5.3 quake of 18 November 2026, from the slip of the fault to Bucharest. It happened after all my data had been collected.</sub>

## The site

| [Replays](https://andrewtechtips.github.io/foreshake/replay/) | [Your seconds](https://andrewtechtips.github.io/foreshake/seconds/) |
|---|---|
| [![A replay with both waves on the map, the magnitude over time and the seconds left for each city](.github/pictures/replay.jpg)](https://andrewtechtips.github.io/foreshake/replay/) | [![The warning Bucharest would get for the 1977 quake](.github/pictures/seconds.jpg)](https://andrewtechtips.github.io/foreshake/seconds/) |
| Five real quakes, second by second. Any station can be switched off, to see what the model would have said without it. | Pick a place in Romania and one of the large Vrancea quakes, and see how much warning there would be. |
| **[Guess](https://andrewtechtips.github.io/foreshake/guess/)** | **[Research notes](https://andrewtechtips.github.io/foreshake/research/)** |
| [![A round of the guessing game, with the answer of the model next to yours](.github/pictures/guess.jpg)](https://andrewtechtips.github.io/foreshake/guess/) | [![The list of research notes beside a drill core](.github/pictures/research.jpg)](https://andrewtechtips.github.io/foreshake/research/) |
| Ten recordings, five seconds of each. You guess the magnitude and compare yourself with the model. | Eight notes with figures you can play with. Half of them are about things that didn't work. |

It works on a phone too:

<p align="center"><img alt="The story, a replay and a research note on a phone" src=".github/pictures/phones.png" width="760" /></p>

## The question

Can a model trained in some countries warn one it has never seen?

I live in Romania, where most of the strong quakes come from one place, more than 60 km under Vrancea. In the
824 quakes I could use since 2012, only nine were above magnitude 5. That is far too few to train on, and
many places with dangerous faults are in the same situation. So the model learns from New Zealand,
California, Italy and Chile. Romania and Alaska were kept out until the model was finished.

## What others have done

I started from the papers below. For the ones marked with * I have read only the abstract.

| Work | What it does | What it meant for this project |
|---|---|---|
| [TEAM](https://doi.org/10.1093/gji/ggaa609), 2020 | A transformer that takes any number of stations and predicts shaking anywhere on the map, in Japan and Italy | The general shape of the model, and the habit of counting missed and false alarms |
| [TEAM-LM](https://doi.org/10.1093/gji/ggab139), 2021 | The same idea for magnitude and location. Location gets much worse outside the area it was trained on, and the authors expect that physics will be needed to fix it | Showing large quakes more often in training, and starting from an answer based on physics |
| [Generalized networks](https://doi.org/10.1038/s43247-024-01718-8)*, 2024 | Trains on recombined quakes and works in both Japan and California | Moving to another region is possible |
| [GRAPES](https://doi.org/10.1029/2023gl107389)*, 2024 | A graph network trained in Japan, then used unchanged on the 2019 Ridgecrest quake in California | The same, for shaking |
| [QuakeFormer](https://arxiv.org/abs/2412.00815), 2024 | Hides stations and learns to guess what they measured | A small model can be enough |
| [TT-SAM](https://doi.org/10.1029/2025JH001005), 2026 | A Taiwanese model that also gets measured quantities next to the signal. On two Japanese quakes it predicted too little | Peak velocity and displacement as inputs |
| [TREAD](https://doi.org/10.1785/0220260045)*, 2026 | Has to predict the distance to each station as a side task | Another way of teaching geometry to a transformer |
| [EQNet2](https://arxiv.org/abs/2610.17404), 2026 | For earthquake catalogues, not warnings. Its attention learns by itself how distance and arrival time are linked | I found the same thing in [my own experiment](https://andrewtechtips.github.io/foreshake/research/physics-in-attention/) |
| [PLUM](https://doi.org/10.1785/0120170085)*, 2018 | Used in Japan. Skips the source and passes on the strongest shaking measured nearby | One of the methods I compare with |
| [Minson et al.](https://doi.org/10.1038/s41598-019-39384-y)*, 2019 | Even a system that knows the magnitude and the place will miss some strong shaking | How to read [my own missed alarms](https://andrewtechtips.github.io/foreshake/research/missed-shaking/) |

So a transformer over many stations is not new, and neither is trying a model in another country. What I
didn't find is one that starts from the classical answer and is tested on hundreds of quakes from countries
left out of training. I may have missed one.

## Method

<img alt="Recordings go through one small network, then through four layers of attention, and any point on the map can ask how hard it will shake there" src=".github/pictures/model.png" width="100%" />

I downloaded about 13,300 quakes from the public servers of the four training regions and kept
10,087 after cleaning. The clock starts when the first station detects the P wave and at least two of its
nearest neighbours confirm it. The model never sees the true time or place, or anything recorded after the moment of the question.

The classical method answers first: location from arrival times, magnitude from how far the
ground moved in the first three seconds, shaking from a formula that fades with distance. The network learns
only the correction, and before training that correction is zero.

A small 1D CNN turns each station's three-component signal into 128 numbers. A transformer combines
the stations, up to 24 of them. For every pair it also gets their relative position and the arrival time, and
learns from that how much attention to pay. Any point on the map can then ask for its shaking, with or without a
station there. Every answer comes with its uncertainty. The model has 1.65 million parameters, and the final answer
combines five of them trained from different random seeds.

While building it, I always measured on a region left out of training, one at a time, classical formulas included.
Then I froze the model, wrote down three pass conditions for each final test, and ran it on Romania and Alaska.

The [longer explanation](https://andrewtechtips.github.io/foreshake/research/how-it-works/) is on the site.

## Results

Beating the classical method is easy, because it ignores the shaking already measured around the source. So I also
built three simple methods that don't: a formula that uses only the neighbours, the classical method with the
neighbours added, and a small network with the same inputs as Foreshake but no attention.

<img alt="Shaking error over time in Romania and Alaska. Foreshake is well below the classical method, below the best simple method in Romania until ten seconds, and level with it in Alaska at stations" src=".github/pictures/final-tests.svg" width="100%" />

Mean error five seconds after the first detection. Shaking is in log10 units, so 0.3 means being off by a
factor of two.

| | Classical | Classical with neighbours | Small network | **Foreshake** |
|---|---|---|---|---|
| **Four regions, each left out in turn**, 10,087 quakes | | | | |
| Shaking, at a station | 0.480 | 0.429 | 0.379 | **0.316** |
| Shaking, where there is no station | 0.533 | 0.491 | 0.463 | **0.410** |
| **Romania**, 824 quakes | | | | |
| Shaking, at a station | 0.508 | 0.352 | 0.327 | **0.287** |
| Shaking, where there is no station | 0.599 | 0.494 | 0.525 | **0.413** |
| Magnitude | 0.402 | | | **0.298** |
| **Alaska**, 1,334 quakes | | | | |
| Shaking, at a station | 0.530 | 0.402 | 0.341 | 0.336 |
| Shaking, where there is no station | 0.669 | 0.465 | 0.423 | **0.395** |
| Magnitude | 0.486 | | | **0.256** |

The model passed two of its three conditions both times. In Romania its 90% intervals were too wide and held the
true value 97% of the time. In Alaska it only tied with the small network on deep quakes. The complete output of
both tests is in [`docs/final-tests`](docs/final-tests).

For deep quakes under Vrancea, Bucharest would have about 25 seconds before the S wave, counting from the moment
three stations agree that it is a quake. Moving the data and delivering the alert would take some of that.

## What I tried

The model went through more than twenty experiments. For the later ones I wrote down beforehand what would count as
an improvement. Most ideas didn't get there.

| Idea | What happened | Kept? |
|---|---|---|
| [Physics inside the attention](https://andrewtechtips.github.io/foreshake/research/physics-in-attention/) | Better than plain attention, but a version that learned the geometry by itself was 4.4% better still | The learned one |
| [Ten times more data](https://andrewtechtips.github.io/foreshake/research/more-data/) | 6% less error on countries it hadn't seen. I had expected much more | Yes |
| Peak velocity and displacement as inputs | 13% less error above magnitude 6, no change over all quakes | Yes |
| [Remembering past mistakes at each station](https://andrewtechtips.github.io/foreshake/research/station-memory/) | 15% less error at stations with no retraining, but false alarms went from 21% to 30% | As an option |
| More deep quakes in training | 2.7% less error. I had asked for 3% | No |
| Expected arrival of the S wave as an input | 2 to 3% more error | No |
| [Soil type from the global map](https://andrewtechtips.github.io/foreshake/research/soil-map/) | 0.04% more error | No |
| [Averaging with the small network](https://andrewtechtips.github.io/foreshake/research/average-of-two/) | Helped in New Zealand, hurt in Italy | No |
| [More quakes above magnitude 6](https://andrewtechtips.github.io/foreshake/research/big-quakes-start-small/) | Only 42 new ones were usable, too few to prove a gain | No |

The one I learned the most from is the average. On deep quakes in New Zealand it cut the error by 14.5%. If that had been the only
country I checked, it would be in the model today.

<p align="center"><img alt="Change in error when averaging with the small network: 14.5% less in New Zealand, 6.1% more in Italy, 0.1% less in Chile" src=".github/pictures/average.png" width="640" /></p>

Station memory is the largest gain I got after the model itself. Below is one station in the hills north of Santiago,
which almost always shakes harder than predicted. Each dot is a quake, and the line is the correction the memory had
learned by then.

<p align="center"><img alt="A station in Chile over its first 119 quakes, with the correction growing to 4.8 times" src=".github/pictures/memory.png" width="640" /></p>

## Limits

- The two magnitude 7.1 quakes in Alaska read 5.7 and 6.0 at five seconds. After three
  seconds, the one near Anchorage could still pass for a 5.4:

  <img alt="Recordings of a magnitude 5.4 and a 7.1 from about the same distance; after twenty seconds the model says 5.7 and 6.4" src=".github/pictures/twins.png" width="560" />

- It misses about half of the strong shaking. Where the ground reached 10 cm/s², it warned for 48% of the places
  after five seconds, and 21% of its alarms were false. A standard formula given the true magnitude and location
  caught 36%, with 42% false.
- Attention doesn't always pay off. At ten seconds the small network does better on deep Romanian quakes, 0.22 against 0.27.
  One second into the Alaskan quakes, where there is no station, the formula that uses only the neighbours is slightly
  better, 0.421 against 0.436.
- It locates quakes no better than the classical method. The median error at five seconds is 16 km in Romania and
  19 km in Alaska.
- At five seconds, three stations had not yet agreed for 13% of the Romanian quakes and
  37% of the Alaskan ones. Counting only the confirmed ones, the gain over the classical method in Alaska drops from 37% to 23%.
- It copes with missing stations better than with broken ones. With half of the stations missing the error grows by only 3% on the quakes it still detects,
  but 13% of them are no longer detected. If one station in ten reads twenty times too much, the error grows by 20%.
- I had to run Romania twice. PLOR and PLOR4 turned out to be the same recording under two names, so the
  model sometimes had the answer for a place right next to it. The table has the numbers without the copy. The first run gave 0.291
  at a station and 0.411 where there is none, and it passed and failed the same conditions.
- Romania without a station still looks better than it should. Up to seven instruments stand within a kilometre of
  each other at Ploștina, in Vrancea. Without the places that have another instrument that close, the gain over the
  classical method drops from 31% to 24%. The other regions barely change.

This is a research project. It isn't connected to a live network and shouldn't be used for real warnings.

## Next

Three things are still open. None of them changes the model above, which stays frozen.

- Taking the parts out one at a time and training again, to see what each one is worth. The rules are written and the code is in
  [`foreshake/components.py`](foreshake/components.py).
- Training my own version of TEAM, written from the paper, on exactly the same quakes ([`foreshake/team.py`](foreshake/team.py)).
- Counting false alarms over a full week of continuous signal around Vrancea. So far I have only 28.9 hours of quiet
  signal, all of it from just before quakes.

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

The site is in [`web/`](web/): React, TypeScript and three.js, built into plain HTML files, so it needs no server.
The answers it shows were computed once by the scripts in [`scripts/`](scripts/). How to build it is in
[`web/README.md`](web/README.md).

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

## References

1. Münchmeyer, Bindi, Leser, Tilmann. *The transformer earthquake alerting model: a new versatile approach to earthquake early warning.* Geophysical Journal International, 2020. [doi](https://doi.org/10.1093/gji/ggaa609)
2. Münchmeyer, Bindi, Leser, Tilmann. *Earthquake magnitude and location estimation from real time seismic waveforms with a transformer network.* Geophysical Journal International, 2021. [doi](https://doi.org/10.1093/gji/ggab139)
3. Zhang, Zhang. *Generalized neural networks for real-time earthquake early warning.* Communications Earth & Environment, 2024. [doi](https://doi.org/10.1038/s43247-024-01718-8)
4. Clements, Cochran, Baltay, Minson, Yoon. *GRAPES: Earthquake early warning by passing seismic vectors through the grapevine.* Geophysical Research Letters, 2024. [doi](https://doi.org/10.1029/2023gl107389)
5. Feng, Zhu, Lu. *QuakeFormer: A uniform approach to earthquake ground motion prediction using masked transformers.* 2024. [arXiv](https://arxiv.org/abs/2412.00815)
6. Chen, Chan, Chang, Ma. *A deep learning framework for peak ground velocity prediction using multi-station velocity waveforms: The Taiwan Transformer Shaking Alert Model (TT-SAM).* JGR: Machine Learning and Computation, 2026. [doi](https://doi.org/10.1029/2025JH001005)
7. Xu, Chen. *TREAD: A distance-aware transformer for regional earthquake early warning.* Seismological Research Letters, 2026. [doi](https://doi.org/10.1785/0220260045)
8. Wang, Zhu. *Event-centric earthquake monitoring with a multi-station transformer.* 2026. [arXiv](https://arxiv.org/abs/2610.17404)
9. Kodera et al. *The Propagation of Local Undamped Motion (PLUM) method.* Bulletin of the Seismological Society of America, 2018. [doi](https://doi.org/10.1785/0120170085)
10. Minson et al. *The limits of earthquake early warning accuracy and best alerting strategy.* Scientific Reports, 2019. [doi](https://doi.org/10.1038/s41598-019-39384-y)

## Contact

Andrei Condrea, [condrea.andrey777@gmail.com](mailto:condrea.andrey777@gmail.com). I'm also on
[LinkedIn](https://www.linkedin.com/in/andrei-condrea-b32148346), and my other projects are in my
[portfolio](https://andrewtechtips.github.io/Portfolio-Website/).

[MIT licence](LICENSE)
