"""Draws the hero bike livery (own artwork, coordinates follow the bike design sheet side view)."""
import sys
from PIL import Image, ImageDraw
X0, Y0, W, H, S = 270, 135, 380, 190, 1024 / 380 * 2
p = lambda pts: [((x - X0) * S, (y - Y0) * S) for x, y in pts]
im = Image.new('RGB', (2048, 1024), '#F26A12')
d = ImageDraw.Draw(im)


def spline(pts, n=14):
    out = []
    for i in range(len(pts) - 1):
        a, b, c, e = pts[max(i - 1, 0)], pts[i], pts[i + 1], pts[min(i + 2, len(pts) - 1)]
        for k in range(n):
            t = k / n
            out.append(tuple(0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - e[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + e[j]) * t ** 3) for j in (0, 1)))
    return out + [pts[-1]]


CREAM, TEAL = '#FFF1D6', '#0F9D8A'
# tank: teal arc above a cream swoosh
d.polygon(p(spline([(292, 238), (306, 214), (328, 196), (358, 184), (400, 179), (452, 184)]) + spline([(452, 190), (400, 187), (362, 192), (334, 204), (312, 220), (298, 240)])), TEAL)
d.polygon(p(spline([(322, 246), (346, 224), (380, 211), (420, 206), (478, 210)]) + [(478, 256), (322, 256)]), CREAM)
# side panel: cream sweep with a teal lower edge
d.polygon(p(spline([(500, 312), (528, 284), (570, 262), (640, 240)]) + [(645, 330), (500, 330)]), CREAM)
d.polygon(p(spline([(520, 318), (556, 298), (592, 272), (645, 240)]) + [(645, 330), (520, 330)]), TEAL)
im.resize((1024, 512), Image.LANCZOS).save(sys.argv[1])
