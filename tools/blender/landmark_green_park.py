"""Green Park stadium entrance and floodlight. blender --background --factory-startup --python landmark_green_park.py -- <out> [--render]
Modelled from photos of the real Directorate Pavilion: bowed blue glass front, aluminium roof, white slatted wings, red steps.
Nodes: green_park (front line z = 0, building towards -Z) and floodlight (22 m, placed freely behind). Name boards are blank."""
import math
import os
import sys
import bpy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from building_parts import B  # noqa: E402
from forms import vloft  # noqa: E402
from kit import Kit, save_asset, studio  # noqa: E402
from street_palette import STREET  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:]
OUT = os.path.abspath(args[0])
bpy.ops.wm.read_factory_settings(use_empty=True)
LR = (1, -1)
K = Kit(STREET)
K.node('green_park')
ZC, N = -2.9, 12  # the bow: half ellipse 3.4 wide, 1.9 deep


def bow(w, d, y, n=N, span=90):
    return [(w * math.sin(math.radians(-span + 2 * span * i / n)), y, ZC + d * math.cos(math.radians(-span + 2 * span * i / n))) for i in range(n + 1)]


def band(mat, w, d, y0, y1, n=N):
    a, b = bow(w, d, y0, n), bow(w, d, y1, n)
    m = n + 1
    K.emit(mat, a + b, [(i, i + 1, m + i + 1, m + i) for i in range(n)] + [tuple(range(m)), tuple(range(m, 2 * m)), (0, n, m + n, m)])


# steps and floor
for i in range(4):
    band('brick_red', 4.3 - i * .28, 2.95 - i * .28, i * .15, (i + 1) * .15, 14)
B(K, 'stone_dark', -8.6, 8.6, 0, .60, -7.2, -2.75)
# entrance: doors in shade, columns, white band
band('shade', 2.55, 1.05, .60, 3.55, 8)
for i, (x, y, z) in enumerate(bow(2.62, 1.12, 0, 8)):
    if 0 < i < 8:
        K.rod('steel', (x, .60, z), (x, 3.5, z), .035, 4)
    if 1 < i < 7:
        q = bow(2.60, 1.10, 0, 8)
        a, b = q[i - 1], q[i]
        K.emit('glass', [(a[0], .7, a[2]), (b[0], .7, b[2]), (b[0], 2.9, b[2]), (a[0], 2.9, a[2])], [(0, 1, 2, 3)])
for a in (-62, -24, 24, 62):
    x, z = 3.05 * math.sin(math.radians(a)), ZC + 1.60 * math.cos(math.radians(a))
    K.rod('white', (x, .60, z), (x, 3.6, z), .17, 10)
band('white', 3.62, 2.12, 3.52, 4.55, 16)
band('steel', 3.68, 2.18, 4.50, 4.62, 16)
B(K, 'blue', -1.75, 1.75, 3.72, 4.34, ZC + 2.0, ZC + 2.17)  # flat blank boards for the name
B(K, 'white', -1.68, 1.68, 3.78, 4.28, ZC + 2.1, ZC + 2.185)
B(K, 'white', -1.20, 1.20, 3.22, 3.50, ZC + 1.82, ZC + 1.90)
# glass wall: panes with slightly different blues, then the mullions
Y0, Y1, ROWS = 4.60, 9.45, 5
for r in range(ROWS):
    ya, yb = Y0 + (Y1 - Y0) * r / ROWS, Y0 + (Y1 - Y0) * (r + 1) / ROWS
    a, b = bow(3.40, 1.90, ya), bow(3.40, 1.90, yb)
    for i in range(N):
        K.emit(('glass_blue', 'blue', 'glass_blue', 'sky', 'glass_blue')[(i * 3 + r * 2) % 5], [a[i], a[i + 1], b[i + 1], b[i]], [(0, 1, 2, 3)])
    if r:
        K.tube('white', bow(3.42, 1.92, ya), .035, 4, 1)
for i, (p, q) in enumerate(zip(bow(3.42, 1.92, Y0), bow(3.42, 1.92, Y1))):
    K.rod('white' if i % 4 == 0 else 'steel', p, q, .06 if i % 4 == 0 else .032, 4)
# aluminium roof over the bow
vloft(K, 'steel', [(9.40, 3.60, 2.12, ZC, 2), (9.62, 3.95, 2.45, ZC, 2), (10.15, 4.12, 2.62, ZC, 2), (10.70, 3.85, 2.35, ZC, 2), (11.05, 2.9, 1.6, ZC, 2), (11.15, 1.2, .7, ZC, 2)], 28, 1)
band('shade', 3.50, 2.02, 9.36, 9.46, 16)
B(K, 'white', -3.5, 3.5, .60, 10.2, -7.2, ZC)
# wings: white fins with dark glass between them, barrel cornice with round openings
for s in LR:
    b = lambda m, x0, x1, *r: B(K, m, *sorted((s * x0, s * x1)), *r)
    b('white', 3.4, 8.6, .60, 8.0, -7.2, -3.3)
    b('white', 3.4, 8.6, 6.95, 8.0, -3.4, -2.75)
    b('white', 3.4, 8.6, .60, 1.45, -3.4, -2.80)
    b('glass', 3.4, 8.6, 1.4, 7.0, -3.4, -3.22)
    for i in range(6):
        x = 3.75 + i * .93
        w = .30 if i < 5 else .20
        K.plate('white', [(-3.4, 1.4), (-2.62, 1.4), (-2.86, 7.0), (-3.4, 7.0)], s * x - w, s * x + w, 0)
        if i < 5:
            for y in (2.9, 4.5, 6.0):
                b('steel', x + .30, x + .63, y, y + .07, -3.24, -3.17)
    K.tube('steel', [(s * 3.6, 8.35, -3.15), (s * 8.75, 8.35, -3.15)], .62, 14, 1)
    for i in range(5):
        x, z = s * (4.35 + i * .98), -2.48
        K.tube('white', [(x, 8.35, -2.8), (x, 8.35, z + .02)], .36, 12, 1)
        K.emit('shade', [(x + .28 * math.cos(q * math.pi / 5), 8.35 + .28 * math.sin(q * math.pi / 5), z + .024) for q in range(10)], [range(10)])
    b('white', 3.4, 8.6, 8.0, 8.8, -7.2, -3.2)
    # red railing and hedge in front of the wing
    for x in (4.55, 5.9, 7.25, 8.55):
        K.rod('red', (s * x, .0, -.75), (s * x, 1.0, -.75), .035, 5)
    for y in (.35, .66, .98):
        K.rod('red', (s * 4.55, y, -.75), (s * 8.55, y, -.75), .028, 4)
    b('concrete', 4.6, 8.5, 0, .42, -2.3, -1.35)
    for i in range(5):
        K.blob(('leaf', 'green')[i % 2], (s * (5.0 + i * .78), .62, -1.82), (.46, .36, .42), n=8, m=4)
    # handrail on the steps
    K.tube('steel', [(s * 2.2, .55, -.62), (s * 2.0, 1.45, -1.25), (s * 2.0, 1.45, -1.7), (s * 2.0, .60, -1.7)], .03, 5, 1)

# ---------------------------------------------------------------- floodlight
K.node('floodlight')
H, w0, w1 = 18.0, 1.10, .42
cor = lambda t: [(x * (w0 + (w1 - w0) * t), .3 + H * t, z * (w0 + (w1 - w0) * t)) for x, z in ((1, 1), (-1, 1), (-1, -1), (1, -1))]
for x, _, z in cor(0):
    B(K, 'concrete', x - .3, x + .3, 0, .35, z - .3, z + .3)
for a, b in zip(cor(0), cor(1)):
    K.rod('grey_paint', a, b, .075, 5, .055)
L = [0, .20, .38, .54, .68, .80, .91, 1]
for t0, t1 in zip(L, L[1:]):
    p, q = cor(t0), cor(t1)
    for i in range(4):
        j = (i + 1) % 4
        K.rod('grey_paint', p[i], q[j], .032, 3)
        K.rod('grey_paint', p[j], q[i], .032, 3)
        K.rod('grey_paint', q[i], q[j], .032, 3)
B(K, 'grey_paint', -.8, .8, 18.2, 18.3, -.7, .7)
for x in (-2.0, 0, 2.0):
    K.rod('grey_paint', (x, 18.0, .15), (x, 22.2, .15), .06, 5)
for r in range(6):
    y = 18.5 + r * .70
    K.rod('grey_paint', (-2.5, y, .15), (2.5, y, .15), .045, 4)
    for c in range(8):
        x = -2.28 + c * .65
        K.box('iron', (x, y + .22, .30), (.50, .44, .22), (.32, 0, 0), 0)
        c, u = (y + .22 - .036, .30 + .1075), (.17 * math.cos(.32), .17 * math.sin(.32))
        K.emit('bulb', [(x + i * .20, c[0] + j * u[0], c[1] + j * u[1]) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))], [range(4)])
OBJ = K.build(sharp=40)
for n, o in OBJ.items():
    print('NODE', n, sum(len(p.vertices) - 2 for p in o.data.polygons))
save_asset(list(OBJ.values()), 'lm_green_park', OUT, 6000)
if '--render' in args:
    OBJ['floodlight'].location = (-5.5, 11, 0)
    studio(None, OUT, [('gp_front', (6.5, -17, 2.2), (-.4, 0, 6.6), 27), ('gp_near', (-3.6, -8.5, 1.8), (0, 2, 3.7), 26)], res=(760, 760), samples=10, sun=3)
