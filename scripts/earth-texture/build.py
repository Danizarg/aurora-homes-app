"""
Builds assets/earth/earth-cartoon-4096.png: the cartoon Earth for the intro globe, drawn from
NASA's public-domain Blue Marble (blue-marble-4096.jpg, kept here as the source; it is not bundled).

Every pixel is sorted into sea, land or ice, and land into desert, meadow, forest and tundra.
The masks are smoothed so coastlines are soft curves, then painted in flat colours: stepped
shallow water with a white foam line, a dark outline round every coast, little trees on the
forests, dunes on the deserts and wave dashes on the open sea. Random marks are seeded, so the
same script always draws the same planet.

    python scripts/earth-texture/build.py

Needs Pillow, numpy and scipy.
"""
import math
import os

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "blue-marble-4096.jpg")
DST = os.path.abspath(os.path.join(HERE, "..", "..", "assets", "earth", "earth-cartoon-4096.png"))

rng = np.random.default_rng(7)
img = np.asarray(Image.open(SRC).convert("RGB")).astype(np.float32)
H, W = img.shape[:2]
r, g, b = img[..., 0], img[..., 1], img[..., 2]
bright = (r + g + b) / 3
lat = (90 - (np.arange(H) + 0.5) / H * 180)[:, None] * np.ones((1, W), np.float32)
lng = ((np.arange(W) + 0.5) / W * 360 - 180)[None, :] * np.ones((H, 1), np.float32)


# Slow random drift, in degrees, so biome borders that follow a latitude wander like real ones.
wobble = ndimage.gaussian_filter(rng.standard_normal((H, W)).astype(np.float32), 45)
wobble *= 6.0 / wobble.std()


def smooth(mask, sigma):
    return ndimage.gaussian_filter(mask.astype(np.float32), sigma) > 0.5


# --- sea, land, ice -------------------------------------------------------------------------
sea = (b > r + 12) & (r < 95)
snowy = (bright > 165) & (np.abs(r - b) < 40) & (np.abs(r - g) < 40)
# The photo has winter snow on Canada and Siberia; only Greenland, the Arctic islands and
# Antarctica are ice all year. Snow elsewhere is painted as pale tundra instead.
greenland = (lat + wobble > 59) & (lng > -74) & (lng < -11)
arctic_islands = (lat + wobble > 73) & ~((lng > 60) & (lng < 180))
ice = snowy & (greenland | arctic_islands) & ~sea
ice |= (lat < -63) & ~sea  # Antarctica is ice through and through
land = ~(sea | ice)
land = smooth(ndimage.binary_closing(ndimage.binary_opening(land, iterations=1), iterations=1), 1.4)
ice = smooth(ice, 1.4) & ~land
sea = ~(land | ice)

# --- biomes on land ---------------------------------------------------------------------------
sandy = (r > g * 0.93) & (r > b + 38) & (bright > 105)
dark = (bright < 92) & (g >= r - 4)
desert = smooth(sandy & land, 5) & land
forest = smooth(dark & land & ~desert, 5) & land & ~desert
tundra = (np.abs(lat) + wobble > 60) & land & ~forest & ~desert
meadow = land & ~desert & ~forest & ~tundra

# --- palette ----------------------------------------------------------------------------------
C = lambda *rgb: np.array(rgb, np.float32)
SEA_DEEP, SEA_MID, SEA_SHALLOW, FOAM = C(20, 142, 220), C(30, 166, 240), C(92, 212, 252), C(226, 248, 255)
MEADOW, FOREST, TUNDRA = C(112, 216, 38), C(72, 178, 30), C(170, 218, 120)
SAND, DUNE = C(255, 214, 104), C(236, 176, 64)
OUTLINE = C(46, 124, 20)
ICE_FILL, ICE_EDGE = C(255, 255, 255), C(205, 232, 250)
TREE, WAVE = C(46, 148, 22), C(120, 214, 255)

out = np.zeros((H, W, 3), np.float32)

# Water in steps, not a glow: deep, mid, shallow, then a thin line of foam at the shore.
shore = ndimage.distance_transform_edt(sea)  # pixels from the nearest land or ice
out[:] = SEA_DEEP
out[shore < 52] = SEA_MID
out[shore < 22] = SEA_SHALLOW
out[shore < 4.5] = FOAM
out[shore < 2.5] = SEA_SHALLOW

for mask, colour in ((meadow, MEADOW), (forest, FOREST), (tundra, TUNDRA), (desert, SAND), (ice, ICE_FILL)):
    out[mask] = colour

# Dark outline just inside every coast, and a pale one inside the ice.
inside = ndimage.distance_transform_edt(land)
out[land & (inside < 4.5)] = OUTLINE
edge_ice = ndimage.distance_transform_edt(ice)
out[ice & (edge_ice < 7)] = ICE_EDGE

# --- little marks ---------------------------------------------------------------------------------
canvas = Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))
draw = ImageDraw.Draw(canvas)


def points(mask, count, edge=18):
    """Random pixels inside a mask, thinned towards the poles so marks look evenly spread on the globe."""
    ys, xs = np.nonzero(mask & (ndimage.distance_transform_edt(mask) > edge))
    if len(xs) == 0:
        return []
    keep = rng.random(len(xs)) < np.cos(np.radians(lat[ys, xs])) ** 2
    ys, xs = ys[keep], xs[keep]
    pick = rng.choice(len(xs), size=min(count, len(xs)), replace=False)
    return list(zip(xs[pick], ys[pick]))


def squash(y):
    """Equirectangular maps stretch sideways towards the poles; draw marks that much wider to look round."""
    return min(3.5, 1 / max(0.28, math.cos(math.radians(lat[int(y), 0]))))


for x, y in points(forest, 5200, 14):  # trees: a round crown with a lighter highlight
    s = squash(y)
    rad = rng.uniform(5, 8)
    draw.ellipse([x - rad * s, y - rad, x + rad * s, y + rad], fill=tuple(TREE.astype(int)))
    draw.ellipse([x - rad * s * 0.5, y - rad * 0.7, x + rad * s * 0.1, y - rad * 0.1], fill=tuple(FOREST.astype(int)))
for x, y in points(meadow | tundra, 2200, 14):  # tufts of darker grass
    s = squash(y)
    draw.ellipse([x - 4 * s, y - 3, x + 4 * s, y + 3], fill=tuple((MEADOW * 0.86).astype(int)))
for x, y in points(desert, 2600, 12):  # dunes: short curved strokes
    s = squash(y)
    draw.arc([x - 14 * s, y - 7, x + 14 * s, y + 7], 200, 340, fill=tuple(DUNE.astype(int)), width=4)
open_sea = sea & (shore > 70)
for x, y in points(open_sea, 1300, 40):  # waves: little white-blue dashes
    s = squash(y)
    draw.arc([x - 20 * s, y - 8, x + 20 * s, y + 8], 20, 160, fill=tuple(WAVE.astype(int)), width=5)

res = canvas.convert("P", palette=Image.ADAPTIVE, colors=64, dither=Image.Dither.NONE)
res.save(DST, optimize=True)
print("sea %.0f%%  land %.0f%%  ice %.0f%%  forest %.0f%%  desert %.0f%%  -> %s (%d KB)" % (
    sea.mean() * 100, land.mean() * 100, ice.mean() * 100, forest.mean() * 100, desert.mean() * 100, DST, os.path.getsize(DST) // 1024))
