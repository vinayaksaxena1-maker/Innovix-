"""Chai cart and vegetable cart. blender --background --factory-startup --python street_carts.py -- <out> [--render]"""
import math
import os
import random
import sys
import bpy
from mathutils import Matrix
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Kit, save_asset, studio  # noqa: E402
from street_palette import STREET  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:]
OUT = os.path.abspath(args[0])
LR = (1, -1)
bpy.ops.wm.read_factory_settings(use_empty=True)


def wheel(K, c, R, rim, spoke, spokes, seg=16, wide=.022, deep=.05):
    """Cart wheel rolling along X."""
    K.M = Matrix.Translation(c) @ Matrix.Rotation(math.pi / 2, 4, 'Y')
    K.lathe(rim, [(R, -wide), (R, wide), (R - deep, wide * .8), (R - deep, -wide * .8)], 0, 0, seg)
    for i in range(spokes):
        a = 2 * math.pi * i / spokes
        K.rod(spoke, (0, .03 * math.sin(a), .03 * math.cos(a)), (0, (R - deep * .8) * math.sin(a), (R - deep * .8) * math.cos(a)), .013 if spoke == 'wood' else .007, 4 if spoke == 'wood' else 3)
    K.rod('iron', (-.05, 0, 0), (.05, 0, 0), .042, 6)
    K.M = None


def awning(K, w, d, y, n, rise=.22, drop=.13):
    """Striped canvas roof with a scalloped edge."""
    prof = [(-.5, 0), (-.27, .75), (0, 1), (.27, .75), (.5, 0)]
    sw = w / n
    for i in range(n):
        m, x = ('orange', 'cream')[i % 2], -w / 2 + i * sw
        for k in range(4):
            (a, b), (c, e) = prof[k], prof[k + 1]
            K.emit(m, [(x, y + b * rise, a * d), (x + sw, y + b * rise, a * d), (x + sw, y + e * rise, c * d), (x, y + e * rise, c * d)], [(0, 1, 2, 3)])
        for s in LR:
            K.emit(m, [(x + sw * t, y - drop * h, s * d / 2) for t, h in ((0, 0), (0, .55), (.28, 1), (.72, 1), (1, .55), (1, 0))], [range(6)])
    nd = max(3, round(d / sw))
    for s in LR:
        K.emit('cream', [(s * w / 2, y + b * rise, a * d) for a, b in prof], [range(5)])
        for i in range(nd):
            K.emit(('orange', 'cream')[i % 2], [(s * w / 2, y - drop * h, -d / 2 + d / nd * (i + t)) for t, h in ((0, 0), (0, .55), (.28, 1), (.72, 1), (1, .55), (1, 0))], [range(6)])


# ---------------------------------------------------------------- chai cart
K = Kit(STREET)
K.node('chai_cart')
for x in (-.72, .72):
    for s in LR:
        wheel(K, (x, .37, s * .50), .37, 'wood_dark', 'wood', 8)
    K.rod('iron', (x, .37, -.5), (x, .37, .5), .022, 6)
K.box('wood_dark', (0, .46, 0), (2.10, .08, .74), bevel=0)
K.box('teal', (0, .70, 0), (2.14, .42, .86), bevel=0)
for s in LR:
    for x in (-.71, -.355, 0, .355, .71):
        K.box('teal_dark', (x, .70, s * .432), (.016, .40, .006), bevel=0)
    K.box('wood', (0, .515, s * .435), (2.18, .05, .03), bevel=0)
    K.rod('wood', (1.05, .86, s * .30), (1.43, .90, s * .30), .024, 6)
K.rod('wood', (1.40, .895, -.32), (1.40, .895, .32), .024, 6)
D = .965
K.box('wood', (0, D - .028, 0), (2.36, .055, 1.06), bevel=.010)
for x in (-1.08, 1.08):
    for s in LR:
        K.rod('wood_dark', (x, D, s * .46), (x, 2.24, s * .46), .026, 6)
for s in LR:
    K.rod('wood_dark', (-1.08, 2.20, s * .46), (1.08, 2.20, s * .46), .018, 5)
awning(K, 2.56, 1.42, 2.24, 11)
# stove, kettle
kx = -.20
K.box('black', (kx, D + .085, -.02), (.62, .17, .46), bevel=0)
K.box('amber', (kx, D + .085, .212), (.40, .055, .006), bevel=0)
for x in (-.12, 0, .12):
    K.box('black', (kx + x, D + .085, .215), (.022, .06, .008), bevel=0)
ky = D + .175
K.turn('steel', [(.13, 0), (.205, .03), (.225, .13), (.205, .24), (.13, .31), (.115, .315)], (kx, ky, -.02), 14)
K.turn('steel', [(.125, 0), (.10, .035), (.02, .05)], (kx, ky + .315, -.02), 10)
K.blob('black', (kx, ky + .385, -.02), (.024, .024, .024), n=5, m=3)
K.tube('steel', [(kx - .18, ky + .11, -.02), (kx - .28, ky + .16, -.02), (kx - .33, ky + .27, -.02), (kx - .37, ky + .29, -.02)], [.042, .032, .022, .024], 6, 2)
K.tube('black', [(kx - .17, ky + .27, -.02), (kx - .15, ky + .47, -.02), (kx, ky + .54, -.02), (kx + .15, ky + .47, -.02), (kx + .17, ky + .27, -.02)], .017, 5, 2)
# steel tumblers, glasses of chai, jars, tray
for x, z, h in ((-.98, .20, 2), (-.88, .02, 3), (-.98, -.18, 2)):
    for i in range(h):
        K.turn('steel', [(.036, 0), (.048, .10)], (x, D + i * .055, z), 7)
K.box('steel', (.36, D + .012, .30), (.50, .022, .24), bevel=0)
for i in range(6):
    x, z = .20 + (i % 3) * .16, .25 + (i // 3) * .10
    K.turn('chai', [(.027, 0), (.034, .075)], (x, D + .024, z), 6)
    K.turn('white', [(.035, 0), (.037, .022)], (x, D + .098, z), 6)
for x, m in ((.42, 'biscuit'), (.65, 'cream'), (.88, 'biscuit')):
    K.turn(m, [(.092, 0), (.100, .02), (.100, .20), (.082, .235)], (x, D, -.18), 10)
    K.turn('red', [(.088, 0), (.088, .05), (.075, .058)], (x, D + .235, -.18), 10)
# gamcha over the edge
for i in range(5):
    for j in range(6):
        x, y = .76 + i * .055, D + .012 - j * .07
        z0, z1 = .537 + .008 * math.sin(i * 1.3), .537 + .008 * math.sin(i * 1.3 + 1.3)
        K.emit('red' if (i + j) % 2 else 'white', [(x, y, z0), (x + .055, y, z1), (x + .055, y - .07, z1), (x, y - .07, z0)], [(0, 1, 2, 3)])
chai = save_asset(list(K.build(sharp=62).values()), 'prop_chai_cart', OUT, 3000)

# ---------------------------------------------------------------- sabzi thela
random.seed(7)
K = Kit(STREET)
K.node('sabzi_thela')
for x in (-.80, .80):
    for s in LR:
        wheel(K, (x, .36, s * .50), .36, 'rubber', 'steel', 6, 14, .016, .034)
    K.rod('iron', (x, .36, -.5), (x, .36, .5), .02, 6)
    for s in LR:
        K.rod('iron', (x, .36, s * .44), (x, .82, s * .44), .02, 5)
D = .87
K.box('wood', (0, D - .03, 0), (2.36, .06, 1.24), bevel=0)
for s in LR:
    K.box('teal', (0, D + .045, s * .61), (2.40, .15, .035), bevel=0)
    K.box('teal', (s * 1.185, D + .045, 0), (.035, .15, 1.20), bevel=0)
    K.rod('wood_dark', (1.15, D - .03, s * .40), (1.42, D + .06, s * .40), .024, 6)
K.rod('wood_dark', (1.39, D + .05, -.44), (1.39, D + .05, .44), .024, 6)


def heap(mat, cx, cz, r, size, count, squash=1.0):
    K.turn('jute', [(r * .92, 0), (r * 1.10, .085)], (cx, D, cz), 8)
    K.turn(mat, [(r * .98, 0), (r * .55, .08), (r * .1, .12)], (cx, D + .075, cz), 7)
    for i in range(count):
        t = i / count
        a, q = i * 2.4, r * .86 * math.sqrt(1 - t)
        K.blob(mat, (cx + q * math.cos(a), D + .10 + .125 * (1 - (q / r) ** 2), cz + q * math.sin(a)), (size, size * squash, size), n=5, m=3, rot=(random.random(), random.random() * 3))


heap('tomato', -.86, .30, .235, .060, 7, .85)
heap('onion', -.33, .30, .235, .062, 7, .95)
heap('potato', .20, .30, .235, .064, 7, .8)
for i in range(4):  # brinjal
    K.blob('brinjal', (.62 + i * .11, D + .055, .33 + .02 * (i % 2)), (.046, .048, .125), n=6, m=3)
    K.box('leaf', (.62 + i * .11, D + .065, .45 + .02 * (i % 2)), (.04, .04, .04), (0, 0, .6), 0)
for i, (x, y) in enumerate([(-.98, 0), (-.86, 0), (-.74, 0), (-.86, .10)]):  # lauki
    K.blob('green', (x, D + .062 + y, -.30), (.058, .058, .24), n=6, m=3)
for x, z in ((-.42, -.20), (-.42, -.44), (-.16, -.32), (.10, -.20)):  # gobhi
    K.turn('leaf', [(.06, 0), (.135, .10)], (x, D, z), 6)
    K.blob('cream', (x, D + .105, z), (.10, .072, .10), n=7, m=3)
for i in range(6):  # greens
    x, z = .48 + (i % 3) * .23, -.20 - (i // 3) * .22
    K.tube('leaf' if i % 2 else 'green', [(x, D, z + .10), (x + .01, D + .07, z), (x + .02, D + .06, z - .13)], [.022, .070, .010], 4, 1)
# umbrella
ux, uz, uy = .30, -.06, 2.28
K.rod('wood_light', (ux, D, uz), (ux, uy + .30, uz), .022, 6)
R = 1.18
rim = [(ux + R * math.cos(math.pi * k / 4), uy, uz + R * math.sin(math.pi * k / 4)) for k in range(9)]
mid = [(ux + R * .55 * math.cos(math.pi * k / 4), uy + .22, uz + R * .55 * math.sin(math.pi * k / 4)) for k in range(9)]
for k in range(8):
    m = ('teal', 'yellow')[k % 2]
    K.emit(m, [rim[k], rim[k + 1], mid[k + 1], mid[k]], [(0, 1, 2, 3)])
    K.emit(m, [mid[k], mid[k + 1], (ux, uy + .32, uz)], [(0, 1, 2)])
    a, b = rim[k], rim[k + 1]
    K.emit(m, [a, b, (b[0], uy - .11, b[2]), ((a[0] + b[0]) / 2, uy - .15, (a[2] + b[2]) / 2), (a[0], uy - .11, a[2])], [range(5)])
    if k % 2:
        K.rod('iron', (ux, uy - .12, uz), (mid[k][0], mid[k][1] - .01, mid[k][2]), .006, 3)
# tarazu
ty = 1.62
K.rod('iron', (ux - .30, ty, uz + .10), (ux + .30, ty, uz + .10), .011, 5)
K.rod('iron', (ux, ty, uz + .10), (ux, ty + .02, uz), .011, 4)
for s in LR:
    px = ux + s * .29
    K.turn('steel', [(.05, 0), (.115, .035)], (px, ty - .36, uz + .10), 10)
    for a in (0, 2.09, 4.19):
        K.rod('iron', (px, ty, uz + .10), (px + .11 * math.cos(a), ty - .325, uz + .10 + .11 * math.sin(a)), .004, 3)
sabzi = save_asset(list(K.build(sharp=62).values()), 'prop_sabzi_thela', OUT, 3000)

if '--render' in args:
    chai.location.x, sabzi.location.x = -1.65, 1.65  # Blender space, camera on -Y looks at the customer side
    studio(None, OUT, [('carts_front', (1.2, -7.4, 2.5), (0, 0, 1.12), 38), ('carts_close', (-3.1, -3.0, 2.0), (-1.75, 0, 1.12), 44), ('carts_close2', (3.3, -3.0, 2.3), (1.65, 0, 1.05), 44)], res=(900, 560), samples=12, sun=2)
