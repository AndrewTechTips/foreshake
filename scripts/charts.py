"""The chart in the README, drawn from the output of the two final tests: python scripts/charts.py"""

import re
from pathlib import Path

ROOT = Path(__file__).parent.parent
OPPONENTS = ("neighbours", "classical+", "small_net")
INK, SOFT, GRID, PAPER = "#26351f", "#4a5540", "#d3dad3", "#f1f4f1"
W, H, LEFT, TOP, GAP_X, GAP_Y = 400, 200, 46, 112, 62, 84
WIDTH = LEFT + 2 * W + GAP_X + 130
HEIGHT = TOP + 2 * H + GAP_Y + 62
MOST = 1.2
FONT = "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif"


def read(region):
    """{(without a station, second): {method: shaking error}} for all the quakes, without station memory"""
    found, key = {}, None
    for line in (ROOT / "docs" / "final-tests" / f"{region}.txt").read_text().splitlines():
        if title := re.match(r"=== \w+, (with|WITHOUT) station, (\d+) s", line):
            key = (title[1] == "WITHOUT", int(title[2]))
        elif line.startswith("  all ") and "neighbours" in line and key not in found:
            pairs = re.findall(r"(\S+) (\d\.\d+)", line.split("|")[0])
            found[key] = {name: float(value) for name, value in pairs}
    return found


def text(x, y, words, size=14, colour=INK, anchor="start", weight=400):
    return f'<text x="{x:.1f}" y="{y:.1f}" font-size="{size}" fill="{colour}" text-anchor="{anchor}" font-weight="{weight}">{words}</text>'


def main():
    styles = [
        ("Classical method", "#7d8a78", lambda e: e["classical"]),
        ("Best simple method at that moment", "#b8691a", lambda e: min(e[m] for m in OPPONENTS)),
        ("Foreshake", "#0c6f9e", lambda e: e["transformer"]),
    ]
    short = ["Classical", "Best simple", "Foreshake"]
    out = [f'<rect width="{WIDTH}" height="{HEIGHT}" rx="14" fill="{PAPER}"/>']
    out.append(text(LEFT - 22, 36, "Mean error of the predicted shaking, in log10 units", 17, weight=600))
    x = LEFT - 16
    for name, colour, _ in styles:
        out.append(f'<circle cx="{x}" cy="61" r="5" fill="{colour}"/>' + text(x + 12, 66, name))
        x += 40 + 7.4 * len(name)
    for column, (region, title) in enumerate((("romania", "Romania, 824 quakes"), ("alaska", "Alaska, 1,334 quakes"))):
        errors = read(region)
        for row, place in enumerate(("at a station", "where there is no station")):
            x0, y0 = LEFT + column * (W + GAP_X), TOP + row * (H + GAP_Y)
            y = lambda v: y0 + H * (1 - v / MOST)
            seconds = sorted(t for hidden, t in errors if hidden == bool(row))
            xs = [x0 + 22 + (W - 44) * i / (len(seconds) - 1) for i in range(len(seconds))]
            out.append(text(x0, y0 - 12, f'<tspan font-weight="600">{title}</tspan>, {place}'))
            for v in (0, 0.4, 0.8, 1.2):
                out.append(f'<path d="M{x0} {y(v):.1f}h{W}" stroke="{INK if v == 0 else GRID}"/>')
                if column == 0:
                    out.append(text(x0 - 8, y(v) + 4, f"{v:g}", 12, SOFT, "end"))
            for px, t in zip(xs, seconds):
                out.append(text(px, y0 + H + 19, f"{t} s", 12, SOFT, "middle"))
            ends = []
            for _, colour, pick in styles:
                values = [pick(errors[bool(row), t]) for t in seconds]
                points = [(px, y(v)) for px, v in zip(xs, values)]
                line = "L".join(f"{a:.1f} {b:.1f}" for a, b in points)
                out.append(
                    f'<path d="M{line}" fill="none" stroke="{colour}" stroke-width="2.5" stroke-linejoin="round"/>'
                )
                out += [
                    f'<circle cx="{a:.1f}" cy="{b:.1f}" r="4.5" fill="{colour}" stroke="{PAPER}" stroke-width="2"/>'
                    for a, b in points
                ]
                ends.append(points[-1][1])
            if column == 1:  # the names stand next to the ends of the lines, moved apart where these almost touch
                spots = sorted(range(3), key=lambda k: ends[k])
                for before, after in zip(spots, spots[1:]):
                    ends[after] = max(ends[after], ends[before] + 16)
                out += [text(x0 + W + 4, ends[k] + 5, short[k], 13) for k in range(3)]
    out.append(text(LEFT - 22, HEIGHT - 16, "Seconds since the first station detected the quake", 13, SOFT))
    label = "Error of the predicted shaking over time in the two final tests, for the classical method, the best simple method and Foreshake"
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {WIDTH} {HEIGHT}" font-family="{FONT}" role="img" aria-label="{label}">'
    (ROOT / ".github" / "pictures" / "final-tests.svg").write_text(svg + "\n" + "\n".join(out) + "\n</svg>\n")
    for region in ("romania", "alaska"):
        for (hidden, t), e in read(region).items():
            print(region, "without" if hidden else "with", t, e, "best simple:", min(OPPONENTS, key=e.get))


if __name__ == "__main__":
    main()
