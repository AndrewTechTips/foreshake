"""The land on the website, for Romania and Alaska: python scripts/land.py

Downloads about 14 MB the first time and keeps it in data/map. Every source may be reused with credit:
  heights and sea depth   ETOPO 2022, 15 arc-seconds, NOAA, public domain
  colours                 Sentinel-2 cloudless 2016 by EOX, CC BY 4.0 (the later years are for non-commercial use only)
  lights at night         Black Marble 2016, NASA
  rivers and lakes        ESA WorldCover 2021, CC BY 4.0, only for Romania

For each region, web/public/data/ gets
  relief_<region>.bin, .json    heights in metres, int16, north row first, for the mesh
  <region>_shape_<size>.webp    how the ground is tilted, for the light
  <region>_colour_<size>.webp   the ground from above
  <region>_lights_<size>.webp   lamps in the upper half, water in the lower: 0 is land, 90 a river, 255 the deep sea
"""

import json
import struct
import urllib.request
import zlib
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from PIL import Image
from scipy.io import netcdf_file
from scipy.ndimage import gaussian_filter, gaussian_filter1d, map_coordinates

from foreshake.regions import ROOT

OUT = ROOT / "web" / "public" / "data"
RAW = ROOT / "data" / "map"
TALLER = 8  # the same as in web/app/scene/build.ts
MESH = 6  # pixels of the pictures for one height of the mesh
# north, south, west, east; size of the pictures; depth drawn as the darkest sea; step in the grid of heights
REGIONS = {
    "romania": ((48.05, 43.55, 22.2, 30.1), (1080, 1896), 120, 1),
    "alaska": ((64.0, 58.6, -156.0, -144.8), (1080, 1920), 250, 2),
}
WATER_TILES = ["N42E021", "N42E024", "N42E027", "N45E021", "N45E024", "N45E027", "N45E030"]

HEIGHTS = "https://oceanwatch.pifsc.noaa.gov/erddap/griddap/ETOPO_2022_v1_15s.nc?z%5B({s}):{step}:({n})%5D%5B({w}):{step}:({e})%5D"
PICTURE = "service=WMS&request=GetMap&version=1.1.1&srs=EPSG:4326&styles=&width={c}&height={r}&bbox={w},{s},{e},{n}"
COLOURS = "https://tiles.maps.eox.at/wms?layers=s2cloudless&format=image/jpeg&" + PICTURE
LIGHTS = (
    "https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?LAYERS=VIIRS_Black_Marble&TIME=2016-01-01&FORMAT=image/png&"
    + PICTURE
)
WATER = "https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_{}_Map.tif"


def kept(name, url):
    path = RAW / name
    if not path.exists():
        RAW.mkdir(parents=True, exist_ok=True)
        with urllib.request.urlopen(url, timeout=120) as answer:
            path.write_bytes(answer.read())
    return path


def part(url, start, length):
    request = urllib.request.Request(url, headers={"Range": f"bytes={start}-{start + length - 1}"})
    with urllib.request.urlopen(request, timeout=120) as answer:
        return answer.read(length)


def water_tile(name):
    """Where a 3 by 3 degree tile has water. The full file is 80 MB, so only its 160 m version is read, about 0.6 MB."""
    path = RAW / f"water_{name}.npz"
    if path.exists():
        return np.load(path)["water"]
    url = WATER.format(name)
    head = part(url, 0, 65536)
    at, tags = struct.unpack("<I", head[4:8])[0], {}
    while tags.get(256, (0,))[0] != 2250:  # one directory for each size, the largest first
        count, tags = struct.unpack("<H", head[at : at + 2])[0], {}
        for i in range(count):
            entry = at + 2 + 12 * i
            tag, kind, many = struct.unpack("<HHI", head[entry : entry + 8])
            form = {1: "B", 3: "H", 4: "I"}.get(kind)
            if form is None:
                continue
            long = struct.calcsize(f"<{many}{form}")
            where = entry + 8 if long <= 4 else struct.unpack("<I", head[entry + 8 : entry + 12])[0]
            if where + long <= len(head):
                tags[tag] = struct.unpack(f"<{many}{form}", head[where : where + long])
        at = struct.unpack("<I", head[at + 2 + 12 * count : at + 6 + 12 * count])[0]
    (columns,), (rows,), (wide,), (tall,), starts, lengths = (tags[t] for t in (256, 257, 322, 323, 324, 325))
    first = min(s for s in starts if s)
    body = part(url, first, max(s + n for s, n in zip(starts, lengths)) - first)
    classes = np.zeros((-(-rows // tall) * tall, -(-columns // wide) * wide), np.uint8)
    for k, (start, length) in enumerate(zip(starts, lengths)):
        if length:
            i, j = divmod(k, -(-columns // wide))
            block = np.frombuffer(zlib.decompress(body[start - first : start - first + length]), np.uint8)
            classes[i * tall : (i + 1) * tall, j * wide : (j + 1) * wide] = block.reshape(tall, wide)
    water = classes[:rows, :columns] == 80
    np.savez_compressed(path, water=water)
    return water


def rivers(lat, lon):
    out = np.zeros((len(lat), len(lon)))
    with ThreadPoolExecutor(4) as pool:
        tiles = list(pool.map(water_tile, WATER_TILES))
    for name, water in zip(WATER_TILES, tiles):
        south, west = int(name[1:3]), int(name[4:7])
        i = np.where((lat > south) & (lat < south + 3))[0]
        j = np.where((lon > west) & (lon < west + 3))[0]
        if len(i) and len(j):
            at = np.meshgrid((south + 3 - lat[i]) * 750 - 0.5, (lon[j] - west) * 750 - 0.5, indexing="ij")
            share = map_coordinates(gaussian_filter(water.astype(float), 1.2), at, order=1, mode="nearest")
            out[np.ix_(i, j)] = np.maximum(out[np.ix_(i, j)], np.clip(share * 1.9, 0, 1))
    return out


def heights(region, lat, lon):
    (n, s, w, e), _, _, step = REGIONS[region]
    turn = 360 if w < 0 else 0  # the server counts longitudes from 0 to 360
    url = HEIGHTS.format(n=n, s=s, w=w + turn, e=e + turn, step=step)
    with netcdf_file(kept(f"heights_{region}.nc", url), mmap=False) as f:
        y, x, z = (np.array(f.variables[k].data, float) for k in ("latitude", "longitude", "z"))
    cell = lambda axis, v: (v - axis[0]) / (axis[-1] - axis[0]) * (len(axis) - 1)
    at = np.meshgrid(cell(y, lat), cell(x - turn, lon), indexing="ij")
    return map_coordinates(z, at, order=1, mode="nearest")


def without_seam(colour):
    """Two passes of the satellite meet on the plain east of Bucharest, the western one darker. This hides the step."""
    out = colour.copy()
    rows = np.arange(600, 950)
    seam = np.round(1212 - 0.33 * (rows - 720)).astype(int)
    side = lambda shift: np.array([colour[y, x + shift : x + shift + 14].mean(0) for y, x in zip(rows, seam)])
    step = gaussian_filter1d(side(4) / side(-18), 25, axis=0) - 1
    step *= np.clip(np.minimum(rows - rows[0], rows[-1] - rows) / 40, 0, 1)[:, None]
    off = np.arange(-260, 5)  # the step itself is a few pixels wide
    fade = (0.5 + 0.5 * np.cos(off / off[0] * np.pi)) * np.clip((3.5 - off) / 7, 0, 1)
    for y, x, gain in zip(rows, seam, step):
        out[y, x + off] *= 1 + gain * fade[:, None]
    return out


def shrink(a, n):
    rows, columns = a.shape[0] // n, a.shape[1] // n
    return a[: rows * n, : columns * n].reshape(rows, n, columns, n, *a.shape[2:]).mean((1, 3))


def save(name, values, quality):
    path = OUT / f"{name}.webp"
    Image.fromarray(np.clip(values, 0, 255).astype(np.uint8)).save(path, quality=quality, method=6)
    return path.stat().st_size


def main():
    for region, ((n, s, w, e), (rows, columns), deepest, _) in REGIONS.items():
        lat = n - (np.arange(rows) + 0.5) * (n - s) / rows
        lon = w + (np.arange(columns) + 0.5) * (e - w) / columns
        height = heights(region, lat, lon)
        cut = dict(n=n, s=s, w=w, e=e, r=rows, c=columns)
        read = lambda name, url: np.array(Image.open(kept(name, url.format(**cut))).convert("RGB"), float)
        colour = read(f"colours_{region}.jpg", COLOURS)
        night = read(f"lights_{region}.png", LIGHTS)[..., 0]

        if region == "romania":
            wet = np.maximum(height < -8, rivers(lat, lon))  # parts of the Danube Delta are below the sea, but dry
            colour = without_seam(colour)
        else:
            wet = (height < -0.5).astype(float)
        water = wet * (90 + 165 * np.sqrt(np.clip(-height / deepest, 0, 1)))
        lamps = gaussian_filter(np.clip((night - 46) / 209, 0, 1), 0.7) * 255  # below 46 is the faint blue ground

        # closer to the colours of the site: a little warmer and brighter, and one flat tone under the water
        colour /= 255
        grey = colour.mean(2, keepdims=True)
        colour = np.clip((grey + (colour - grey) * 0.92) * [1.12, 1.02, 0.80], 0, 1) ** 0.78
        colour[gaussian_filter(wet, 1) > 0.55] = colour[wet < 0.5].mean(0)

        for size, half, whole in (("big", 2, 1), ("small", 3, 2)):
            ground = np.maximum(shrink(height, half), 0)
            north, east = np.gradient(ground)
            metres = 111_195 * half
            north /= (n - s) / rows * metres
            east /= (e - w) / columns * metres * np.cos(np.radians(lat[: len(ground) * half : half]))[:, None]
            tilt = np.dstack((-east * TALLER, -north * TALLER, np.zeros_like(ground)))
            tilt /= np.sqrt(1 + (tilt**2).sum(2, keepdims=True))
            total = save(f"{region}_shape_{size}", tilt * 127.5 + 127.5, 66)
            total += save(f"{region}_colour_{size}", shrink(colour, half) * 255, 62)
            total += save(f"{region}_lights_{size}", np.vstack((shrink(lamps, whole), shrink(water, whole))), 70)
            print(f"{region}, {size}: {total / 1024:.0f} KB")

        mesh = shrink(height, MESH)
        np.round(mesh).astype("<i2").tofile(OUT / f"relief_{region}.bin")
        a, b = (n - s) / mesh.shape[0] / 2, (e - w) / mesh.shape[1] / 2  # to the middle of a cell
        edges = {"columns": mesh.shape[1], "rows": mesh.shape[0]}
        edges |= {k: round(v, 4) for k, v in dict(north=n - a, south=s + a, west=w + b, east=e - b).items()}
        (OUT / f"relief_{region}.json").write_text(json.dumps(edges | {"picture": [n, s, w, e]}))


if __name__ == "__main__":
    main()
