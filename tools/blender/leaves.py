"""Neem leaf texture: 4 sprigs (2x2) with an alpha cut-out, light to dark. python leaves.py <out.png>"""
import math
import random
import sys
from PIL import Image, ImageDraw, ImageFilter
random.seed(11)
S, C = 3, 256  # supersampling, cell size
TINT = [(134, 170, 62), (104, 148, 52), (78, 122, 44), (56, 94, 38)]
sheet = Image.new('RGBA', (C * 2, C * 2))
for q, tint in enumerate(TINT):
    im = Image.new('RGBA', (C * S, C * S), (*tint, 0))
    d = ImageDraw.Draw(im)

    def leaflet(x, y, a, ln, col):
        side = ln * .20
        pts = [(0, 0), (.25, .75), (.55, 1), (.8, .55), (1, 0), (.8, -.55), (.55, -1), (.25, -.75)]
        d.polygon([(x + math.cos(a) * u * ln - math.sin(a) * v * side, y + math.sin(a) * u * ln + math.cos(a) * v * side) for u, v in pts], fill=(*col, 255))

    for k in range(15):  # stems fan out from the centre
        a = 2 * math.pi * k / 15 + random.uniform(-.15, .15)
        reach = C * S * random.uniform(.36, .47)
        x = y = C * S / 2
        g = random.uniform(.80, 1.18)
        col = tuple(min(255, int(c * g)) for c in tint)
        n = 9
        for i in range(n):
            a += random.uniform(.0, .07)
            nx, ny = x + math.cos(a) * reach / n, y + math.sin(a) * reach / n
            d.line([(x, y), (nx, ny)], fill=(96, 98, 44, 255), width=5)
            x, y = nx, ny
            ln = C * S * .115 * (1.15 - .5 * i / n)
            for s in (1, -1):
                leaflet(x, y, a + s * random.uniform(.75, 1.05), ln, col)
        leaflet(x, y, a, C * S * .08, col)
    im = im.resize((C, C), Image.LANCZOS)
    # colour bleeds under transparent pixels, so no dark halo at the edges
    base = Image.new('RGBA', (C, C), (*tint, 0))
    rgb = Image.composite(im.convert('RGB'), base.convert('RGB'), im.split()[3].point(lambda v: 255 if v > 60 else 0))
    im = Image.merge('RGBA', (*rgb.split(), im.split()[3]))
    sheet.paste(im, ((q % 2) * C, (q // 2) * C))
sheet.save(sys.argv[1])
