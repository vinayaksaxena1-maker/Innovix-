"""Tileable wall textures (4 m): plaster.jpg is near white so the game can tint it; brick.jpg. python walls.py <out dir>"""
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
rng = np.random.default_rng(5)
N = 512


def noise(cells_x, cells_y=None):
    """Smooth tileable noise, 0..1."""
    cy = cells_y or cells_x
    g = rng.random((cy, cells_x)).astype(np.float32)
    im = Image.fromarray((np.tile(g, (3, 3)) * 255).astype(np.uint8)).resize((N * 3, N * 3), Image.BICUBIC)
    return np.asarray(im, np.float32)[N:2 * N, N:2 * N] / 255


v = .95 - .10 * noise(5) - .06 * noise(17) - .05 * noise(70)
streak = np.clip(noise(46, 2) - .62, 0, 1) * noise(9, 3)
v -= streak * .55
patch = np.clip((noise(7) * .7 + noise(26) * .3 - .69) * 14, 0, 1)  # plaster gone, brick shows
col = np.stack([v, v * .985, v * .955], -1)
under = np.stack([.74 - .1 * noise(60), .60 - .1 * noise(60), .50 - .1 * noise(60)], -1)
edge = np.clip(patch * 4, 0, 1) - patch
col = col * (1 - patch[..., None]) + under * patch[..., None] - edge[..., None] * .06
Image.fromarray((np.clip(col, 0, 1) * 255).astype(np.uint8)).save(sys.argv[1] + '/plaster.jpg', quality=84)

im = Image.new('RGB', (N, N), (176, 160, 140))
d = ImageDraw.Draw(im)
rows, cols = 32, 12  # 12.5 cm courses
for r in range(rows):
    for c in range(-1, cols + 1):
        k = np.random.default_rng((r * 97 + (c % cols)) + 1).random(3)
        base = np.array([158, 78, 54]) * (.80 + .34 * k[0]) + np.array([12, 6, 0]) * k[1]
        x = (c + (r % 2) * .5) * N / cols
        d.rectangle([x + 1.5, r * N / rows + 1.2, x + N / cols - 1.5, (r + 1) * N / rows - 1.2], fill=tuple(int(q) for q in np.clip(base, 0, 255)))
a = np.asarray(im.filter(ImageFilter.GaussianBlur(.5)), np.float32) / 255
a *= (1.04 - .22 * noise(6) - .12 * noise(50))[..., None]
Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).save(sys.argv[1] + '/brick.jpg', quality=84)
