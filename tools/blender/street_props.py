"""Small street props. blender --background --factory-startup --python street_props.py -- <out> [--render]"""
import math
import os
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
MADE = {}


def start(node):
    K = Kit(STREET)
    K.node(node)
    return K


def finish(K, name, limit, sharp=50, extra=()):
    MADE[name] = save_asset(list(K.build(sharp=sharp).values()) + list(extra), name, OUT, limit)


def clip(poly, axis, lim, keep_less):
    """Clip a 2D polygon against one axis-aligned line."""
    out = []
    inside = lambda p: p[axis] <= lim if keep_less else p[axis] >= lim
    for a, b in zip(poly, poly[1:] + poly[:1]):
        if inside(a):
            out.append(a)
        if inside(a) != inside(b):
            t = (lim - a[axis]) / (b[axis] - a[axis])
            out.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
    return out


# ---------------------------------------------------------------- police barricade
K = start('barricade')
X0, Y0, Y1 = .90, .45, .97
K.box('black', (0, (Y0 + Y1) / 2, 0), (X0 * 2, Y1 - Y0, .026), bevel=0)
w = .27
for i in range(-3, 5):
    x = i * w * 1.5
    p = [(x, Y0), (x + w * .75, Y0), (x + w * .75 - (Y1 - Y0), Y1), (x - (Y1 - Y0), Y1)]
    p = clip(clip([(a + .25, b) for a, b in p], 0, -X0, False), 0, X0, True)
    if len(p) > 2:
        for s in LR:
            K.emit('yellow', [(a, b, s * .0145) for a, b in p], [range(len(p))])
for y in (Y0, Y1):
    K.box('yellow', (0, y, 0), (X0 * 2, .045, .045), bevel=0)
arch = [(-1.0, .60, 0), (-1.0, 1.13, 0), (-.93, 1.20, 0), (.93, 1.20, 0), (1.0, 1.13, 0), (1.0, .60, 0)]
K.tube('orange', arch, .034, 7, 1)
for x in (-.55, 0, .55):
    K.rod('white', (x - .10, 1.20, 0), (x + .10, 1.20, 0), .0365, 7)
for s in LR:
    for f in LR:
        K.rod('yellow', (s * 1.0, .86, 0), (s * 1.0, .10, f * .29), .026, 6)
        K.box('concrete', (s * 1.0, .055, f * .29), (.17, .11, .14), bevel=.014)
    K.box('yellow', (s * 1.0, .30, 0), (.035, .035, .42), bevel=0)
    K.box('yellow', (s * .95, .72, 0), (.12, .035, .035), bevel=0)
    K.turn('amber', [(.045, 0), (.052, .06), (.03, .10)], (s * .80, 1.232, 0), 8)
finish(K, 'prop_barricade', 800)

# ---------------------------------------------------------------- traffic cone, 0.75 m
K = start('cone')
K.box('black', (0, .022, 0), (.40, .044, .40), bevel=.012)
rad = lambda y: .148 - .118 * (y - .044) / .70
ys = [(.044, .20, 'orange'), (.20, .33, 'white'), (.33, .46, 'orange'), (.46, .57, 'white'), (.57, .75, 'orange')]
n = 14
for a, b, m in ys:
    K.emit(m, [(rad(y) * math.cos(2 * math.pi * k / n), y, rad(y) * math.sin(2 * math.pi * k / n)) for y in (a, b) for k in range(n)], [(k, (k + 1) % n, (k + 1) % n + n, k + n) for k in range(n)])
K.turn('orange', [(rad(.75), .745), (.018, .755)], n=8)
finish(K, 'prop_cone', 300)

# ---------------------------------------------------------------- street lamp, arm over the road (+Z)
K = start('lamp')
K.box('concrete', (0, .17, 0), (.44, .34, .44), bevel=.03)
K.turn('grey_paint', [(.13, .34), (.13, .39), (.085, .44), (.078, 3.0), (.058, 5.35), (.03, 5.42)], n=8)
for i, m in enumerate(('orange', 'cream', 'orange', 'cream', 'orange')):
    K.turn(m, [(.0865, 1.0 + i * .22), (.0855, 1.22 + i * .22)], n=8)
for y in (2.45, 4.1, 5.0):
    K.turn('iron', [(.088, y), (.088, y + .06)], n=8)
arm = [(0, 4.85, 0), (0, 5.30, .22), (0, 5.62, .75), (0, 5.74, 1.35), (0, 5.72, 1.86)]
K.tube('grey_paint', arm, .034, 6, 2)
K.rod('grey_paint', (0, 5.05, .03), (0, 5.60, .72), .014, 5)
K.turn('grey_paint', [(.31, 5.50), (.29, 5.56), (.17, 5.66), (.07, 5.72), (.06, 5.80)], (0, 0, 1.92), 12)
K.turn('glow', [(.10, 5.43), (.19, 5.47), (.24, 5.505)], (0, 0, 1.92), 10)
K.box('grey_paint', (.135, 2.85, 0), (.17, .44, .26), bevel=.012)
K.box('iron', (.225, 2.85, .03), (.012, .10, .03), bevel=0)
K.tube('black', [(.10, 3.07, .05), (.13, 3.6, .07), (.075, 4.1, .06), (.10, 4.6, .05), (.05, 4.95, .05)], .011, 3, 2)
finish(K, 'prop_lamp', 800)

# ---------------------------------------------------------------- bollard, with a chain that spans 1.2 m to the next one
K = start('bollard')
K.turn('black', [(.17, 0), (.17, .06), (.105, .10), (.085, .13), (.075, .64), (.10, .67), (.10, .70), (.055, .73)], n=8)
K.turn('yellow', [(.0815, .40), (.079, .52)], n=8)
K.blob('black', (0, .80, 0), (.088, .088, .088), n=6, m=3)
K.node('chain')
N, L = 8, 1.2
pt = lambda t: (.085 + (L - .17) * t, .62 - .20 * (1 - (2 * t - 1) ** 2), 0)
for i in range(N):
    a, b = pt(i / N), pt((i + 1) / N)
    K.box('iron', ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0), (.145, .046 if i % 2 else .014, .014 if i % 2 else .046), (0, 0, math.atan2(b[1] - a[1], b[0] - a[0])), 0)
finish(K, 'prop_bollard', 300)

# ---------------------------------------------------------------- wooden crate, 0.82 m
K = start('crate')
H = .82
for i, (x, z) in enumerate([(a, b) for a in LR for b in LR]):
    K.box('wood', (x * (H / 2 - .035), H / 2, z * (H / 2 - .035)), (.07, H, .07), bevel=0)
for k in range(4):
    K.M = Matrix.Rotation(k * math.pi / 2, 4, 'Y')
    for j in range(3):
        K.box(('wood_light', 'wood')[(j + k) % 2], (0, .15 + j * .26, H / 2 - .003), (H - .02 if k % 2 else H - .05, .215, .024), bevel=0)
    K.box('wood_dark', (0, H / 2, H / 2 + .013), (.95, .075, .012), (0, 0, .72), 0)
K.M = None
for j in range(4):
    K.box(('wood', 'wood_light')[j % 2], (-.305 + j * .2033, H - .004, 0), (.185, .024, H - .02), bevel=0)
K.box('wood_dark', (0, .02, 0), (H - .08, .03, H - .08), bevel=0)
finish(K, 'prop_crate', 300, 30)

# ---------------------------------------------------------------- rupee coin, faces +Z, centre at 0.5 m
K = start('coin')
K.M = Matrix.Translation((0, .5, 0)) @ Matrix.Rotation(math.pi / 2, 4, 'X')
K.turn('gold', [(.262, -.022), (.285, -.042), (.33, -.034), (.33, .034), (.285, .042), (.262, .022)], n=20)
K.M = None
for s in LR:
    def flat(pts):
        K.emit('gold_dark', [(s * x, .5 + y, s * .0235) for x, y in pts], [range(len(pts))])
    flat([(-.125, .165), (.125, .165), (.125, .125), (-.125, .125)])
    flat([(-.125, .085), (.125, .085), (.125, .045), (-.125, .045)])
    arc = [(-.02 + r * math.cos(a), .065 + r * math.sin(a)) for r in (.10, .062) for a in [math.radians(90 - q * 36) for q in range(6)]]
    K.emit('gold_dark', [(s * x, .5 + y, s * .0236) for x, y in arc], [(q, q + 1, q + 7, q + 6) for q in range(5)])
    flat([(-.125, .003), (-.02, .003), (-.02, -.035), (-.125, -.035)])
    flat([(-.085, -.035), (-.030, -.035), (.085, -.19), (.028, -.19)])
finish(K, 'prop_coin', 300, 40)

# ---------------------------------------------------------------- power pole, 8.9 m, arms along X; wires attach at the empties
K = start('power_pole')
K.rings('concrete', [[(x * w, y, z * d) for x, z in ((1, 1), (-1, 1), (-1, -1), (1, -1))] for y, w, d in ((0, .15, .12), (8.9, .085, .075))])
K.box('geru', (0, .8, 0), (.296, .30, .237), bevel=0)
empties = []
for y, hw, xs in ((8.25, .68, (-.6, 0, .6)), (7.45, .53, (-.45, .45))):
    K.box('iron', (0, y, .11), (hw * 2, .085, .075), bevel=0)
    for s in LR:
        K.rod('iron', (s * hw * .75, y, .12), (0, y - .42, .10), .014, 4)
    for x in xs:
        K.turn('white', [(.030, .04), (.052, .07), (.036, .11), (.050, .14), (.022, .19)], (x, y, .11), 6)
        e = bpy.data.objects.new(f'wire_{len(empties)}', None)
        e.location = (x, -.11, y + .17)
        bpy.context.scene.collection.objects.link(e)
        empties.append(e)
K.box('grey_paint', (0, 2.5, .15), (.24, .36, .12), bevel=.01)
K.box('grey_paint', (.02, 3.1, .14), (.17, .24, .10), bevel=0)
for i, r in enumerate((.20, .16)):  # spare cable loops
    loop = [(.16 + .03 * i, 6.3 + r * math.sin(a), r * .9 * math.cos(a)) for a in [math.pi / 4 * k for k in range(9)]]
    K.tube('black', loop, .013, 4, 1)
K.tube('black', [(-.09, 2.68, .14), (-.13, 4.5, .13), (-.10, 6.2, .12), (-.12, 7.4, .12)], .014, 4, 2)
K.node('transformer', (0, 5.1, .42))
K.box('iron', (0, 4.70, .34), (.80, .07, .62), bevel=0)
K.box('grey_paint', (0, 5.12, .42), (.62, .74, .40), bevel=.02)
for s in LR:
    for j in range(4):
        K.box('grey_paint', (s * .355, 5.10, .28 + j * .093), (.09, .56, .018), bevel=0)
for x in (-.18, 0, .18):
    K.turn('geru', [(.045, 0), (.05, .06), (.03, .10), (.04, .14), (.015, .20)], (x, 5.49, .42), 6)
K.box('yellow', (0, 5.18, .623), (.20, .16, .006), bevel=0)
finish(K, 'prop_power_pole', 1000, extra=empties)

if '--render' in args:
    put = lambda n, x, y=0: setattr(MADE['prop_' + n], 'location', (x, y, 0))
    put('barricade', -1.5); put('cone', -.05, -.3); put('crate', .75, .1); put('coin', 1.65, -.3); put('bollard', 2.3)  # noqa: E702
    put('lamp', 30); put('power_pole', 32.6)  # noqa: E702
    V = [('props_small', (.5, -6.4, 1.9), (.45, 0, .62), 36), ('props_tall', (26.2, -13.5, 2.6), (31.2, 0, 4.4), 38)]
    studio(None, OUT, V, res=(1000, 620), samples=12, sun=2.6)
