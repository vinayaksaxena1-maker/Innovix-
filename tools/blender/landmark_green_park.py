"""Green Park stadium entrance and floodlight. blender --background --factory-startup --python landmark_green_park.py -- <out> [--render]
Modelled from photos of the real Directorate Pavilion: bowed blue glass front, aluminium roof, white slatted wings, red steps.
Nodes: green_park (front line z = 0, building towards -Z), sign (name and flags) and floodlight (22 m, placed freely behind). Shading is baked into one texture."""
import math
import os
import sys
import bpy
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bakekit import Figure, rgb  # noqa: E402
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
ZC, N = -2.9, 24  # the bow: half ellipse 3.4 wide, 1.9 deep


def bow(w, d, y, n=N, span=90):
    return [(w * math.sin(math.radians(-span + 2 * span * i / n)), y, ZC + d * math.cos(math.radians(-span + 2 * span * i / n))) for i in range(n + 1)]


def band(mat, w, d, y0, y1, n=N):
    a, b = bow(w, d, y0, n), bow(w, d, y1, n)
    m = n + 1
    K.emit(mat, a + b, [(i, i + 1, m + i + 1, m + i) for i in range(n)] + [tuple(range(m)), tuple(range(m, 2 * m)), (0, n, m + n, m)])


# steps and floor
for i in range(4):
    band('brick_red', 4.3 - i * .28, 2.95 - i * .28, i * .15, (i + 1) * .15, 32)
B(K, 'stone_dark', -8.6, 8.6, 0, .60, -7.2, -2.75)
# entrance: doors in shade, columns, white band
band('shade', 2.55, 1.05, .60, 3.55, 16)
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
band('white', 3.62, 2.12, 3.52, 4.62, 36)
band('steel', 3.68, 2.18, 4.57, 4.70, 36)


def letters(text, size, y, w, d, mat, deep=.07):
    """Raised letters wrapped around the bow (half axes w, d), centred on height y."""
    cu = bpy.data.curves.new('t', 'FONT')
    cu.body, cu.size, cu.align_x, cu.align_y, cu.extrude, cu.resolution_u, cu.space_character = text, size, 'CENTER', 'CENTER', deep / 2, 3, 1.08
    cu.font = bpy.data.fonts.load('C:/Windows/Fonts/arialbd.ttf')
    o = bpy.data.objects.new('t', cu)
    bpy.context.scene.collection.objects.link(o)
    me = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    arc = [(0, 0)]  # length along the ellipse -> angle
    for i in range(1, 401):
        a = i / 400 * math.pi / 2
        arc.append((arc[-1][0] + math.hypot(w * math.cos(a), d * math.sin(a)) * math.pi / 800, a))
    L_, A_ = zip(*arc)
    V = []
    for v in me.vertices:
        a = float(np.interp(abs(v.co.x), L_, A_)) * (1 if v.co.x > 0 else -1)
        n = v.co.z + deep / 2 - .01
        V.append(((w + n) * math.sin(a), y + v.co.y, ZC + (d + n) * math.cos(a)))
    K.emit(mat, V, [tuple(f.vertices) for f in me.polygons])
    bpy.data.objects.remove(o)


FLAGS = []
band('white', 3.05, 1.58, 3.12, 3.53, 24)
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
vloft(K, 'steel', [(9.42, 3.60, 2.12, ZC, 2), (9.50, 3.85, 2.36, ZC, 2), (9.72, 4.08, 2.58, ZC, 2), (10.05, 4.20, 2.70, ZC, 2), (10.40, 4.12, 2.62, ZC, 2), (10.72, 3.80, 2.32, ZC, 2), (10.95, 3.2, 1.85, ZC, 2), (11.08, 2.2, 1.2, ZC, 2), (11.13, .9, .5, ZC, 2)], 48, 1)
band('shade', 3.50, 2.02, 9.36, 9.46, 32)
B(K, 'white', -3.5, 3.5, .60, 10.2, -7.2, ZC)
# wings: white fins with dark glass between them, barrel cornice with round openings
for s in LR:
    b = lambda m, x0, x1, *r: B(K, m, *sorted((s * x0, s * x1)), *r)
    b('white', 3.4, 8.6, .60, 8.0, -7.2, -3.3)
    b('white', 3.4, 8.6, 6.95, 8.0, -3.4, -2.75)
    b('white', 3.4, 8.6, .60, 1.45, -3.4, -2.80)
    b('glass', 3.4, 8.6, 1.4, 7.0, -3.4, -3.22)
    for i in range(8):
        x = 3.72 + i * .68
        w = .17 if i < 7 else .14
        edge = [(-2.34 - .52 * math.sin(t / 10 * math.pi / 2) ** 1.5, 1.4 + 5.6 * t / 10) for t in range(11)]
        K.plate('white', [(-3.4, 1.4)] + edge + [(-3.4, 7.0)], s * x - w, s * x + w, 0)
        if i < 7:
            for y in (2.5, 3.6, 4.7, 5.8):
                b('steel', x + .17, x + .51, y, y + .06, -3.24, -3.17)
    K.tube('steel', [(s * 3.6, 8.35, -3.15), (s * 8.75, 8.35, -3.15)], .62, 28, 1)
    for i in range(6):
        x, z = s * (4.15 + i * .84), -2.48
        K.tube('white', [(x, 8.35, -2.8), (x, 8.35, z + .02)], .34, 22, 1)
        K.emit('shade', [(x + .26 * math.cos(q * math.pi / 10), 8.35 + .26 * math.sin(q * math.pi / 10), z + .024) for q in range(20)], [range(20)])
    # tent roofs of the stands behind
    for cx in (5.0, 8.0):
        cz, R, y0 = -9.3, 2.15, 10.3
        prof = [(0.12, 14.6), (.30, 13.6), (.62, 12.7), (1.10, 11.9), (1.62, 11.25), (R, y0 + .55)]
        rings = []
        for r, y in prof:
            k = r / R
            rings.append([(s * cx + r * math.cos(q * math.pi / 16) * (1 + .12 * k * abs(math.cos(q * math.pi / 4)) ** 2), y + .14 * k * k * math.cos(q * math.pi / 4) , cz + r * math.sin(q * math.pi / 16)) for q in range(32)])
        n = 32
        K.emit('white', [v for r_ in rings for v in r_], [(i * n + q, i * n + (q + 1) % n, (i + 1) * n + (q + 1) % n, (i + 1) * n + q) for i in range(len(rings) - 1) for q in range(n)] + [tuple(range((len(rings) - 1) * n, len(rings) * n))])
        K.rod('steel', (s * cx, 8.0, cz), (s * cx, 15.5, cz), .07, 8)
        f = [(s * cx + dx, 15.4 - dy + .07 * math.sin(dx * 5), cz + .10 * math.sin(dx * 6)) for dy in (0, .5) for dx in (.05, .3, .55, .8, 1.05)]
        FLAGS.append(('orange' if cx < 6 else 'green', f + [(x_, y_, z_ - .015) for x_, y_, z_ in f], [(i, i + 1, i + 6, i + 5) for i in range(4)] + [(i + 11, i + 10, i + 15, i + 16) for i in range(4)]))
    b('concrete', 3.6, 9.0 - .3, 8.0, 10.6, -11.4, -7.3)
    b('white', 3.4, 8.6, 8.0, 8.8, -7.2, -3.2)
    # red railing and hedge in front of the wing
    for x in (4.55, 5.9, 7.25, 8.55):
        K.rod('red', (s * x, .0, -.75), (s * x, 1.0, -.75), .035, 5)
    for y in (.35, .66, .98):
        K.rod('red', (s * 4.55, y, -.75), (s * 8.55, y, -.75), .028, 4)
    b('concrete', 4.6, 8.5, 0, .42, -2.3, -1.35)
    for i in range(5):
        K.blob(('leaf', 'green')[i % 2], (s * (5.0 + i * .78), .62, -1.82), (.46, .36, .42), n=16, m=8)
    # cricket ball and stumps on a plinth
    bx, bz = s * 3.75, -.62
    K.tube('stone_dark', [(bx, 0, bz), (bx, .34, bz)], .62, 24, 1)
    K.tube('white', [(bx, .34, bz), (bx, .46, bz)], .54, 24, 1)
    if s > 0:
        K.blob('brick_red', (bx, .98, bz), (.54, .54, .54), n=28, m=16)
        for o_ in (-.055, .055):
            K.tube('white', [(bx + .545 * math.cos(q * math.pi / 14) * .995, .98 + .545 * math.sin(q * math.pi / 14) * .995, bz + o_) for q in range(29)], .014, 5, 1)
    else:
        for o_ in (-.22, 0, .22):
            K.tube('wood' if 'wood' in STREET else 'yellow', [(bx + o_, .46, bz), (bx + o_, 1.75, bz)], .055, 12, 1)
        for o_ in (-.11, .11):
            K.tube('red', [(bx + o_ - .11, 1.79, bz), (bx + o_ + .11, 1.79, bz)], .035, 10, 1)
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
# ---------------------------------------------------------------- name and flags, kept in plain palette colours so they stay crisp
K.node('sign')
letters('GREEN PARK', .74, 4.09, 3.62, 2.12, 'blue')
letters('STADIUM  KANPUR', .26, 3.33, 3.05, 1.58, 'red', .04)
for flag in FLAGS:
    K.emit(*flag)
OBJ = K.build(sharp=40)
for n, o in OBJ.items():
    print('NODE', n, sum(len(p.vertices) - 2 for p in o.data.polygons))
gp = OBJ['green_park']
gp.data.materials[0] = gp.data.materials[0].copy()  # the bake rewires it; the other nodes keep the original
F = Figure('lm_green_park', OUT, 2048)
os.makedirs(f'{OUT}/tex', exist_ok=True)
F.add('gp', gp, 99999, None, tex=True, flat=True)
F.pieces[0]['low'].data.set_sharp_from_angle(angle=math.radians(38))
gp.data.set_sharp_from_angle(angle=math.radians(38))


def paint(p, a, c, v):
    """Glass that mirrors a sky, panel joints, and dust near the ground."""
    c = c.copy()
    x, y, z = p[:, 0], -p[:, 1], p[:, 2]
    front = (z > 4.7) & (z < 9.4) & (np.abs(x) < 3.41) & (c[:, 2] > c[:, 0] * 1.25)
    t = np.clip((z - 4.7) / 4.7, 0, 1)[:, None]
    sky = rgb('#1B4F86') * (1 - t) + rgb('#8CC6EA') * t
    w = np.sin(x * 1.3 + z * 1.9) + np.sin(x * 2.9 - z * 1.1 + 1) * .6 + np.sin(z * 4.3 + x * .7) * .35
    k = (np.clip((w - .55) * .9, 0, 1) * .55)[:, None]
    sky = sky * (1 - k) + rgb('#F2F8FC') * k
    c[front] = (sky * .72 + c * .28)[front]
    dark = (c.max(1) < .30) & (z > .6) & (z < 7)
    c[dark] = (c * .75 + rgb('#4F7892') * (.10 + .30 * np.clip(z / 7, 0, 1))[:, None])[dark]
    white = c.min(1) > .62
    joint = white & (np.mod(z, 1.4) < .018) & (np.abs(x) > 3.4) & (z < 9)
    c[joint] *= .80
    grime = np.clip(1 - z / 2.2, 0, 1) ** 2 * (.55 + .45 * np.sin(x * 5 + np.sin(z * 7)))
    c = c * (1 - .13 * np.clip(grime, 0, 1))[:, None] * (rgb('#FFF6EA') ** np.clip(1 - z / 6, 0, 1)[:, None])
    return np.clip(c, 0, 1)


F.pieces[0]['colour'] = paint
F.bake(ao=.80, reach=.01, distance=1.6)
low = F.low
for o in list(bpy.data.objects):
    if o not in (low, OBJ['floodlight'], OBJ['sign']):
        bpy.data.objects.remove(o)
for a in ('piece', 'par', 'pidv'):
    low.data.attributes.remove(low.data.attributes[a])
low.name = 'green_park'
low.hide_render = OBJ['floodlight'].hide_render = OBJ['sign'].hide_render = False
low.data.materials.clear()
low.data.materials.append(F.material(0, rough=.6))
OBJ['green_park'] = low
save_asset(list(OBJ.values()), 'lm_green_park', OUT, 24000)
if '--render' in args:
    OBJ['floodlight'].location = (-7.5, 13, 0)
    studio(None, OUT, [('gp_front', (7.5, -19, 2.4), (-.2, 0, 7.0), 27), ('gp_near', (-4.2, -8.8, 1.9), (.2, 2, 3.9), 26)], res=(900, 760), samples=12, sun=3)
