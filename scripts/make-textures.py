"""Regenerates the photocopier textures in public/machine (needs Pillow + numpy).

Everything is 1-bit ink on transparency so it can sit on any ground colour.
Run from the repo root: python3 scripts/make-textures.py
"""
import numpy as np
from PIL import Image, ImageOps

OUT = 'public/machine/'
rng = np.random.default_rng(7)
INK = (12, 12, 13)


def save(mask, name, color=INK):
    h, w = mask.shape
    px = np.zeros((h, w, 4), np.uint8)
    px[..., :3] = color
    px[..., 3] = mask * 255
    Image.fromarray(px).quantize(4).save(OUT + name, optimize=True)


def smooth_noise(w, h, cells_x, cells_y):
    """Tileable in x: the first column of cells is repeated at the end."""
    g = rng.random((cells_y + 1, cells_x))
    g = np.concatenate([g, g[:, :1]], axis=1)
    x, y = np.linspace(0, cells_x, w, endpoint=False), np.linspace(0, cells_y, h, endpoint=False)
    xi, yi = x.astype(int), y.astype(int)
    fx, fy = x - xi, (y - yi)[:, None]
    fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    top = g[yi][:, xi] * (1 - fx) + g[yi][:, xi + 1] * fx
    bot = g[yi + 1][:, xi] * (1 - fx) + g[yi + 1][:, xi + 1] * fx
    return top * (1 - fy) + bot * fy


# Loose toner on the paper: sparse specks, clustered by a slow noise field.
n = 400
field = smooth_noise(n, n, 5, 5)
save((rng.random((n, n)) < 0.0016 * (field * 2) ** 3).astype(np.uint8), 'specks.png')

# Section edge: paper breaks up into solid toner, dragged vertically.
w, h = 512, 90
ramp = np.linspace(-0.15, 1.15, h)[:, None]
drag = smooth_noise(w, h, 64, 2) * 0.5 + smooth_noise(w, h, 9, 1) * 0.5
save((ramp + (drag - 0.5) * 0.9 > rng.random((h, w)) * 0.75 + 0.12).astype(np.uint8), 'edge.png')

# Portrait: Atkinson dither, ink only.
im = ImageOps.exif_transpose(Image.open('public/images/kyle-headshot.jpg')).convert('L')
W, H = im.size
im = im.crop((0, int(H * 0.09), W, int(H * 0.98))).resize((380, int(380 * H * 0.89 / W)), Image.LANCZOS)
a = np.asarray(im, float) / 255
a = np.clip((a - 0.06) / 0.66, 0, 1) ** 0.85
h, w = a.shape
b = np.pad(a, ((0, 2), (2, 2)))
ink = np.zeros((h, w), np.uint8)
for y in range(h):
    for x in range(w):
        old = b[y, x + 2]
        new = old > 0.5
        ink[y, x] = not new
        e = (old - new) / 8
        for dx, dy in ((1, 0), (2, 0), (-1, 1), (0, 1), (1, 1), (0, 2)):
            if x + 2 + dx < w + 4:
                b[y + dy, x + 2 + dx] += e
save(ink, 'portrait.png')
