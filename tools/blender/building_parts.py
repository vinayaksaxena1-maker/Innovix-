"""Shared pieces for Kanpur buildings. Front face at z = 0, street on +Z, ground at y = 0.
Material 'livery' is the wall texture, which the game tints per building."""
import math
import os
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Kit  # noqa: E402
from street_palette import STREET  # noqa: E402

LR = (1, -1)
GROUND, FLOOR = 4.05, 3.15              # storey heights already used by the game
OPEN_W, OPEN_Y, OPEN_H, OPEN_D = 3.0, .32, 2.6, 1.7  # every shop opening, so any shop front fits any building
wall_uv = lambda x, y, z: ((x + z) / 4, y / 4)
PLASTER, BRICK = ('kr_plaster', .92, 0), ('kr_brick', .95, 0)


def kit(node):
    K = Kit(STREET, wall_uv)
    K.node(node)
    return K


def B(K, mat, x0, x1, y0, y1, z0, z1, bevel=0):
    K.box(mat, ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), (x1 - x0, y1 - y0, z1 - z0), bevel=bevel)


def quad(K, mat, a, b, c, d):
    K.emit(mat, [a, b, c, d], [(0, 1, 2, 3)])


def shell(K, w, h, depth, opening=OPEN_W, x=0):
    """Walls with one shop opening centred at x, lined in a dark interior colour."""
    top, o = OPEN_Y + OPEN_H, opening / 2
    B(K, 'livery', -w / 2, w / 2, top, h, -depth, 0)
    B(K, 'livery', -w / 2, w / 2, 0, top, -depth, -OPEN_D - .02)
    B(K, 'livery', -w / 2, x - o, 0, top, -OPEN_D - .02, 0)
    B(K, 'livery', x + o, w / 2, 0, top, -OPEN_D - .02, 0)
    B(K, 'stone', x - o, x + o, 0, OPEN_Y, -OPEN_D, .02)
    B(K, 'stone_dark', x - o - .2, x + o + .2, 0, .16, .02, .36)
    e, zb = .008, -OPEN_D
    quad(K, 'inside', (x - o, OPEN_Y, zb), (x + o, OPEN_Y, zb), (x + o, top, zb), (x - o, top, zb))
    for s in LR:
        quad(K, 'inside', (x + s * (o - e), OPEN_Y, zb), (x + s * (o - e), OPEN_Y, -.06), (x + s * (o - e), top, -.06), (x + s * (o - e), top, zb))
        B(K, 'teal_dark', x + s * o - .05, x + s * o + .05, OPEN_Y, top, -.10, .03)
    quad(K, 'inside', (x - o, top - e, zb), (x + o, top - e, zb), (x + o, top - e, -.06), (x - o, top - e, -.06))
    K.turn('bulb', [(.02, .10), (.06, .05), (.03, 0)], (x, top - .30, -.7), 6)


def dado(K, w, y=1.0, gap=None):
    """Painted geru band at the foot of the wall; gap = (x0, x1) left open."""
    spans = [(-w / 2, gap[0]), (gap[1], w / 2)] if gap else [(-w / 2, w / 2)]
    for a, b in spans:
        B(K, 'geru', a, b, 0, y, 0, .025)
        B(K, 'trim', a, b, y, y + .05, 0, .035)


def band(K, w, y, mat='geru', h=.16, out=.14):
    B(K, mat, -w / 2, w / 2, y, y + h, -.05, out)


def sign(K, x, w=3.3, y=3.18, h=.66):
    """Blank shop board; the game draws the Hindi name on it."""
    B(K, 'wood_dark', x - w / 2 - .05, x + w / 2 + .05, y - .05, y + h + .05, 0, .10)
    B(K, 'paper', x - w / 2, x + w / 2, y, y + h, .10, .125)


def window(K, x, y, w=.95, h=1.25, paint='teal', shutters=True, chajja=True):
    B(K, 'trim', x - w / 2 - .09, x + w / 2 + .09, y - .09, y + h + .09, 0, .05)
    B(K, 'glass', x - w / 2, x + w / 2, y, y + h, .05, .058)
    B(K, paint, x - .025, x + .025, y, y + h, .058, .085)
    B(K, paint, x - w / 2, x + w / 2, y + h * .68, y + h * .68 + .05, .058, .085)
    for i in range(3):
        yy = y + h * (.16 + .17 * i)
        K.rod('iron', (x - w / 2, yy, .078), (x + w / 2, yy, .078), .009, 3)
    B(K, 'stone', x - w / 2 - .14, x + w / 2 + .14, y - .17, y - .09, 0, .16)
    if shutters:
        for s in LR:
            a = x + s * (w / 2 + .03)
            K.box(paint, (a + s * w * .20, y + h / 2, .16), (w * .47, h, .035), (0, s * .5, 0), 0)
    if chajja:
        K.box('trim', (x, y + h + .22, .24), (w + .5, .06, .50), (.16, 0, 0), 0)


def railing(K, x0, x1, y, z, h=.95, gap=.17, back=0):
    """Iron balcony railing along the front and both returns to z = back."""
    path = [(x0, back), (x0, z), (x1, z), (x1, back)]
    for (xa, za), (xb, zb) in zip(path, path[1:]):
        for yy, r in ((y + h, .024), (y + .10, .014)):
            K.rod('iron', (xa, yy, za), (xb, yy, zb), r, 4)
        n = max(2, round(math.hypot(xb - xa, zb - za) / gap))
        for i in range(n):
            t = (i + .5) / n
            K.rod('iron', (xa + (xb - xa) * t, y + .10, za + (zb - za) * t), (xa + (xb - xa) * t, y + h, za + (zb - za) * t), .009, 3)


def balcony(K, x0, x1, y, out=.95):
    B(K, 'trim', x0, x1, y - .15, y, 0, out)
    for x in (x0 + .3, x1 - .3):
        K.plate('stone', [(0, y - .15), (out * .75, y - .15), (0, y - .55)], x - .06, x + .06, bevel=0)
    railing(K, x0 + .05, x1 - .05, y, out - .05)


def door(K, x, y, w=.95, h=2.1, paint='teal'):
    B(K, 'trim', x - w / 2 - .09, x + w / 2 + .09, y, y + h + .09, 0, .05)
    for s in LR:
        a, b = sorted((x + s * .008, x + s * w / 2))
        B(K, paint, a, b, y, y + h, .05, .075)
        for y0, y1 in ((.12, .48), (.55, .92)):
            B(K, 'teal_dark' if paint == 'teal' else 'wood_dark', a + .07, b - .07, y + h * y0, y + h * y1, .075, .083)


def parapet(K, w, y, depth, h=.85, arches=9):
    """Low roof wall with corner posts and little arches, as on the design sheet."""
    B(K, 'livery', -w / 2, w / 2, y, y + h * .82, -.22, -.02)
    B(K, 'geru', -w / 2, w / 2, y + h * .82, y + h * .94, -.27, .04)
    for s in LR:
        a, b = sorted((s * w / 2, s * (w / 2 - .20)))
        B(K, 'livery', a, b, y, y + h * .6, -depth, -.22)
        c = s * (w / 2 - .32)
        B(K, 'livery', c - .32, c + .32, y, y + h * 1.18, -.36, .06)
        B(K, 'geru', c - .20, c + .20, y + h * .30, y + h * .85, .06, .075)
        B(K, 'geru', c - .37, c + .37, y + h * 1.18, y + h * 1.30, -.41, .11)
    span = w - 1.6
    for i in range(arches):
        x = -span / 2 + span * (i + .5) / arches
        a, y0, y1 = span / arches * .24, y + h * .24, y + h * .56
        K.emit('shade', [(x - a, y0, -.012), (x + a, y0, -.012), (x + a, y1, -.012), (x + a * .5, y1 + a, -.012), (x, y1 + a * 1.35, -.012), (x - a * .5, y1 + a, -.012), (x - a, y1, -.012)], [range(7)])


def tank(K, x, y, z, r=.55):
    """Black rooftop water tank on a brick stand."""
    B(K, 'brick_red', x - r, x + r, y, y + .5, z - r, z + r)
    K.turn('black', [(r, .5), (r, .78), (r * .95, .82), (r, .86), (r, 1.2), (r * .95, 1.24), (r, 1.28), (r, 1.5), (r * .45, 1.72), (r * .4, 1.80)], (x, y, z), 12)


def pipe(K, x, y0, y1, mat='stone', z=.07):
    K.rod(mat, (x, y0, z), (x, y1, z), .05, 6)
    for i in range(int((y1 - y0) / 1.6) + 1):
        K.rod('iron', (x, y0 + .3 + i * 1.6, z), (x, y0 + .36 + i * 1.6, z), .062, 6)


def meter(K, x, y):
    B(K, 'grey_paint', x - .16, x + .16, y, y + .44, 0, .13)
    B(K, 'glass', x - .08, x + .08, y + .22, y + .34, .13, .137)
    K.tube('black', [(x - .05, y + .44, .06), (x - .10, y + 1.0, .05), (x + .06, y + 1.5, .06), (x, y + 2.1, .05)], .016, 4, 2)


def ac(K, x, y):
    B(K, 'white', x - .42, x + .42, y, y + .58, .10, .42)
    K.M = None
    K.emit('shade', [(x - .10 + .22 * math.cos(a), y + .29 + .22 * math.sin(a), .425) for a in [i * math.pi / 5 for i in range(10)]], [range(10)])
    for s in LR:
        B(K, 'iron', x + s * .3 - .02, x + s * .3 + .02, y - .05, y, 0, .44)


def clothes(K, x0, x1, y, z, seed=0):
    """Washing on a sagging line."""
    pt = lambda t: (x0 + (x1 - x0) * t, y - .14 * math.sin(math.pi * t), z)
    K.tube('white', [pt(0), pt(.33), pt(.66), pt(1)], .007, 3, 1)
    cols = ['pink', 'white', 'sky', 'yellow', 'red', 'green', 'purple', 'cream']
    n = max(3, int((x1 - x0) / .55))
    for i in range(n):
        a, b = pt((i + .14) / n), pt((i + .86) / n)
        d = (.55, .85, .45, .95)[(i + seed) % 4]
        m = cols[(i * 3 + seed) % 8]
        mid = [(p[0] + .02, p[1] - d * .55, z + .05) for p in (a, b)]
        low = [(p[0], p[1] - d, z - .02) for p in (a, b)]
        K.emit(m, [a, b, mid[1], mid[0], low[1], low[0]], [(0, 1, 2, 3), (3, 2, 4, 5)])


def awning(K, x, w, y, out, c1, c2, n=8, drop=.42, scallop=.16):
    """Striped cloth awning fixed at y on the wall."""
    s = w / n
    for i in range(n):
        m, a = (c1, c2)[i % 2], x - w / 2 + i * s
        quad(K, m, (a, y, .04), (a + s, y, .04), (a + s, y - drop, out), (a, y - drop, out))
        K.emit(m, [(a + s * t, y - drop - scallop * q, out) for t, q in ((0, 0), (0, .55), (.28, 1), (.72, 1), (1, .55), (1, 0))], [range(6)])
    for q in LR:
        e = x + q * w / 2
        K.emit(c1, [(e, y, .04), (e, y - drop, out), (e, y - drop - scallop * .6, out), (e, y - drop * .9, .04)], [range(4)])


def pointed_arch(K, mat, x0, x1, y_spring, y_top, z0, z1, rise=.62, n=5, back=True):
    """Wall panel above a pointed Mughal arch between x0 and x1."""
    c, r = (x0 + x1) / 2, (x1 - x0) / 2
    pts = []
    for i in range(-n, n + 1):
        t = i / n
        pts.append((c + r * t, y_spring + r * 2 * rise * (.72 * math.sqrt(max(0, 1 - t * t)) + .28 * (1 - abs(t)))))
    m = len(pts)
    V = [(x, y, z1) for x, y in pts] + [(x, y_top, z1) for x, _ in pts] + [(x, y, z0) for x, y in pts] + [(x, y_top, z0) for x, _ in pts]
    F = [(i, i + 1, i + 1 + m, i + m) for i in range(m - 1)]
    F += [(i, i + 2 * m, i + 1 + 2 * m, i + 1) for i in range(m - 1)]
    if back:
        F += [(i + 2 * m, i + 3 * m, i + 1 + 3 * m, i + 1 + 2 * m) for i in range(m - 1)]
    K.emit(mat, V, F)
