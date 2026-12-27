"""Lane kit, start depot, junction and road edge kit.
blender --background --factory-startup --python map_pieces.py -- <out> [--render]   (run walls.py first)"""
import math
import os
import random
import sys
import bpy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from building_parts import *  # noqa: E402,F403
from kit import save_asset, studio  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:]
OUT = os.path.abspath(args[0])
bpy.ops.wm.read_factory_settings(use_empty=True)
OBJ = {}


def finish(K, name, limit, tex='plaster.jpg', look=PLASTER, sharp=45):
    objs = K.build(f'{OUT}/{tex}', look=look, sharp=sharp)
    for n, o in objs.items():
        print('NODE', n, sum(len(p.vertices) - 2 for p in o.data.polygons))
    OBJ.update(objs)
    return save_asset(list(objs.values()), name, OUT, limit)


# ================================================================ tang gali: every node is used on its own
# gali_wall: 6 m of brick house wall; gali_arch: spans the 3.26 m lane mouth, clear to 4.78 m; gali_clothes: line across the lane
K = kit('gali_wall')
W, H = 6.0, 7.2
B(K, 'livery', -W / 2, W / 2, 0, H, -1.2, 0)
B(K, 'stone_dark', -W / 2, W / 2, 0, .45, 0, .06)
B(K, 'trim', -W / 2, W / 2, 3.95, 4.10, -.02, .10)
B(K, 'trim', -W / 2, W / 2, H, H + .14, -1.3, .12)
x, y = -1.55, .30  # carved door in a pointed arch
B(K, 'stone', x - .85, x + .85, 0, y, .02, .34)
for s in LR:
    a, b = sorted((x + s * .55, x + s * .80))
    B(K, 'trim', a, b, y, y + 3.0, 0, .12)
pointed_arch(K, 'trim', x - .55, x + .55, y + 2.0, y + 3.0, 0, .12, back=False)
B(K, 'teal_dark', x - .55, x + .55, y + 2.0, y + 2.9, 0, .03)
door(K, x, y, 1.0, 1.95)
B(K, 'geru', x - .90, x + .90, y + 3.0, y + 3.12, 0, .20)
for x0, yy, p in ((1.35, 1.35, 'blue'), (-1.55, 4.95, 'teal')):
    window(K, x0, yy, .95, 1.3, p)
x, y = 1.45, 4.55  # jharokha window box
B(K, 'wood', x - .85, x + .85, y, y + .75, 0, .62)
for i in range(5):
    B(K, 'wood_dark', x - .70 + i * .30, x - .50 + i * .30, y + .15, y + .60, .62, .635)
for i in range(4):
    K.rod('wood', (x - .80 + i * .533, y + .75, .57), (x - .80 + i * .533, y + 1.75, .57), .035, 5)
B(K, 'glass', x - .80, x + .80, y + .75, y + 1.75, 0, .04)
K.box('geru', (x, y + 1.86, .36), (1.95, .07, .85), (.22, 0, 0), 0)
for s in LR:
    K.plate('wood_dark', [(0, y), (.55, y), (0, y - .55)], x + s * .6 - .05, x + s * .6 + .05, bevel=0)
pipe(K, 2.80, .1, H)
meter(K, .35, 1.5)
for i, yy in enumerate((3.35, 3.48, 3.58)):
    K.tube('black', [(-3, yy, .05), (-1, yy - .10, .09), (1, yy - .05 * i, .07), (3, yy, .05)], .014, 4, 2)

K.node('gali_arch')
A, TOP = 1.63, 4.78
for s in LR:
    a, b = sorted((s * (A - .32), s * (A + .14)))
    B(K, 'livery', a, b, 0, TOP + 1.25, -.24, .24)
    B(K, 'stone_dark', a - .05, b + .05, 0, .50, -.30, .30)
    B(K, 'trim', a - .05, b + .05, 3.45, 3.60, -.30, .30)
    c = (a + b) / 2
    B(K, 'trim', a - .06, b + .06, TOP + 1.25, TOP + 1.37, -.31, .31)
    K.turn('geru', [(.20, 0), (.24, .10), (.17, .26), (.05, .36), (.05, .42), (.015, .52)], (c, TOP + 1.37, 0), 8)
pointed_arch(K, 'livery', -A + .32, A - .32, 3.60, TOP + 1.05, -.20, .20, rise=.45, n=7)
B(K, 'trim', -A + .32, A - .32, TOP + 1.05, TOP + 1.20, -.27, .27)
for f in LR:
    a, b = sorted((f * .20, f * .235))
    B(K, 'teal', -.80, .80, TOP + .10, TOP + .80, a, b)  # blank name plate

K.node('gali_clothes')
clothes(K, -1.6, 1.6, 0, 0, 2)
for i in range(14):  # bunting below the line's far side
    x = -1.6 + 3.2 * (i + .5) / 14
    y = -.18 * math.sin(math.pi * (i + .5) / 14) + .25
    K.emit(('orange', 'pink', 'yellow', 'green', 'sky')[i % 5], [(x - .10, y, .7), (x + .10, y, .7), (x, y - .22, .7)], [(0, 1, 2)])
finish(K, 'kit_gali', 3000, 'brick.jpg', BRICK)

# ================================================================ Bablu's father's delivery shop, 8 m
K = kit('depot')
W, D = 8.0, 6.0
H = GROUND + FLOOR
X = -1.3
shell(K, W, H, D, 4.2, X)
dado(K, W, 1.05, (X - 2.16, X + 2.16))
B(K, 'orange', -W / 2 + .25, W / 2 - .25, 3.10, 3.92, 0, .14)  # blank signboard
B(K, 'cream', -W / 2 + .33, W / 2 - .33, 3.18, 3.84, .14, .155)
for i in range(5):
    x = -3.0 + i * 1.5
    K.rod('iron', (x, 3.98, .05), (x, 4.08, .45), .014, 4)
    K.turn('iron', [(.10, 0), (.03, .09)], (x, 3.99, .47), 7)
    K.turn('bulb', [(.05, -.03), (.08, 0)], (x, 3.99, .47), 6)
B(K, 'shutter', X - 2.1, X + 2.1, 2.55, 2.92, -.08, .0)  # shutter rolled up
for i in range(3):
    B(K, 'shutter_dark', X - 2.1, X + 2.1, 2.60 + i * .11, 2.63 + i * .11, 0, .014)
awning(K, X, 4.6, 3.06, 1.15, 'orange', 'cream', 11, .40)
y0 = OPEN_Y
rnd = random.Random(2)


def parcel(x, y, z, w, h, d, m='wood_light', tape='paper'):
    B(K, m, x - w / 2, x + w / 2, y, y + h, z - d / 2, z + d / 2)
    B(K, tape, x - .03, x + .03, y + .004, y + h + .004, z - d / 2, z + d / 2 + .005)


for j in range(4):  # racks of parcels
    yy = y0 + .10 + j * .55
    B(K, 'grey_paint', X - 2.0, X + 2.0, yy - .04, yy, -1.66, -1.16)
    x = X - 1.95
    while x < X + 1.75:
        w = rnd.uniform(.26, .48)
        parcel(x + w / 2, yy, -1.38, w * .92, rnd.uniform(.22, .44), .36, rnd.choice(['wood_light', 'jute', 'biscuit', 'orange']), rnd.choice(['paper', 'red', 'paper']))
        x += w
for x in (X - 2.0, X, X + 2.0):
    B(K, 'grey_paint', x - .025, x + .025, y0, y0 + 2.2, -1.67, -1.14)
B(K, 'teal', X - 1.95, X + .15, y0, y0 + .92, -.80, -.35)  # counter with ledger, phone and scale
B(K, 'wood', X - 2.0, X + .20, y0 + .92, y0 + .97, -.84, -.28)
B(K, 'orange', X - 1.95, X + .15, y0 + .35, y0 + .55, -.35, -.34)
c = y0 + .97
B(K, 'red', X - 1.7, X - 1.25, c, c + .035, -.72, -.42)
B(K, 'paper', X - 1.68, X - 1.27, c + .035, c + .042, -.70, -.44)
B(K, 'black', X - 1.05, X - .85, c, c + .07, -.68, -.46)
B(K, 'steel', X - .60, X - .10, c + .06, c + .09, -.75, -.38)
B(K, 'red', X - .52, X - .18, c, c + .06, -.70, -.42)
parcel(X - .35, c + .09, -.56, .30, .22, .26)
B(K, 'white', X + .70, X + 1.7, y0 + 1.75, y0 + 2.3, -1.12, -1.10)  # route map
for i in range(5):
    B(K, ('red', 'blue', 'green', 'orange', 'teal')[i], X + .80 + i * .17, X + .84 + i * .17, y0 + 1.84 + .07 * (i % 3), y0 + 2.2 - .05 * (i % 2), -1.10, -1.095)
for x, z, w, h, d, yy in ((1.35, .55, .62, .46, .5, 0), (1.95, .50, .5, .40, .5, 0), (1.42, .55, .46, .34, .4, .46), (2.0, .52, .36, .28, .34, .40), (X + 1.5, -.55, .6, .5, .5, y0), (X + 1.55, -.55, .42, .36, .4, y0 + .5)):
    parcel(x, yy, z, w, h, d)
B(K, 'orange', 2.55, 3.05, 0, .50, .30, .80)  # spare delivery box
B(K, 'reflect' if 'reflect' in STREET else 'white', 2.545, 3.055, .30, .36, .295, .805)
B(K, 'black', 2.53, 3.07, .44, .47, .28, .82)
window(K, 2.35, 1.50, 1.1, 1.1)
band(K, W, GROUND + .02, 'trim', .12, .10)
balcony(K, -3.5, .7, GROUND + .22)
door(K, -.35, GROUND + .22)
door(K, -1.35, GROUND + .22)
window(K, -2.65, GROUND + 1.0)
window(K, 2.0, GROUND + 1.0, 1.4, 1.3)
clothes(K, -3.3, .5, GROUND + 2.0, .74, 3)
for x, m in ((-3.1, 'green'), (-2.2, 'leaf'), (-.9, 'green')):
    K.turn('geru', [(.09, 0), (.13, .2)], (x, GROUND + .22, .70), 7)
    K.blob(m, (x, GROUND + .55, .70), (.17, .18, .17), n=6, m=3)
band(K, W, H - .02)
parapet(K, W, H + .14, D, arches=12)
tank(K, 2.4, H, -3.2)
K.rod('iron', (-3.4, H + .9, -.2), (-3.4, H + 2.7, -.2), .025, 5)  # rooftop flag
K.emit('orange', [(-3.4, H + 2.65, -.2), (-2.55, H + 2.42, -.12), (-3.4, H + 2.15, -.2)], [(0, 1, 2)])
meter(K, 3.45, 1.5)
pipe(K, 3.90, .1, H)
finish(K, 'map_depot', 5000)

# ================================================================ junction: chhatri island (3.6 m across) and a signal
K = kit('chhatri')
N = 8
ring = lambda r, y, n=24, o=0: [(r * math.cos(2 * math.pi * (k + o) / n), y, r * math.sin(2 * math.pi * (k + o) / n)) for k in range(n)]
for k in range(24):  # painted kerb
    a = [ring(1.80, y)[q % 24] for y in (0, .24) for q in (k, k + 1)]
    b = [ring(1.62, .27)[q % 24] for q in (k, k + 1)]
    K.emit('yellow' if k % 2 else 'black', a + b, [(0, 1, 3, 2), (2, 3, 5, 4)])
K.turn('stone', [(1.62, .20), (1.62, .27)], n=24)
for r, y0, y1 in ((1.32, .27, .45), (1.16, .45, .63), (1.0, .63, .81)):
    K.turn('marble', [(r, y0), (r, y1)], n=N)
P = ring(.84, 0, N, .5)
Yb, Yt = .81, 2.35
for i, (x, _, z) in enumerate(P):
    K.turn('marble', [(.10, 0), (.10, .10), (.062, .15), (.056, 1.12), (.085, 1.20), (.085, 1.28)], (x, Yb, z), 7)
    q = P[(i + 1) % N]
    K.M = None
    mx, mz = (x + q[0]) / 2, (z + q[2]) / 2
    L, ang = math.hypot(q[0] - x, q[2] - z), math.atan2(-(q[2] - z), q[0] - x)
    from mathutils import Matrix
    K.M = Matrix.Translation((mx, 0, mz)) @ Matrix.Rotation(ang, 4, 'Y')
    pointed_arch(K, 'marble', -L / 2, L / 2, 1.98, Yt, -.05, .05, rise=.42, n=3)
    if i != 5:  # railing, open on one side
        B(K, 'marble', -L / 2 + .05, L / 2 - .05, Yb + .02, Yb + .36, -.03, .03)
        B(K, 'geru', -L / 2 + .04, L / 2 - .04, Yb + .36, Yb + .41, -.045, .045)
        for j in range(3):
            for f in LR:
                K.emit('shade', [(-.17 + j * .17 + .055 * math.cos(t), Yb + .19 + .10 * math.sin(t), f * .034) for t in (0, math.pi / 2, math.pi, -math.pi / 2)], [range(4)])
    K.M = None
K.turn('geru', [(1.02, Yt), (1.02, Yt + .08)], n=N)
K.turn('marble', [(1.30, Yt + .02), (1.28, Yt + .06), (.92, Yt + .24)], n=16)
K.turn('geru', [(.86, Yt + .22), (.86, Yt + .36), (.80, Yt + .38)], n=16)
prof = [(.80, 0), (.86, .14), (.86, .32), (.74, .55), (.52, .76), (.27, .93), (.13, 1.02)]
y0 = Yt + .38
nd = 24
R = [[(r * (1 + (.030 if k % 2 else -.012)) * math.cos(2 * math.pi * k / nd), y0 + y, r * (1 + (.030 if k % 2 else -.012)) * math.sin(2 * math.pi * k / nd)) for k in range(nd)] for r, y in prof]
K.rings('marble', R)
for k in range(0, nd, 3):  # painted ribs
    K.tube('geru', [tuple(c * 1.012 if i != 1 else c for i, c in enumerate(R[j][k])) for j in range(len(prof))], .014, 3, 1)
t = y0 + 1.0
K.turn('geru', [(.20, 0), (.22, .05), (.12, .09)], (0, t, 0), 10)
K.turn('gold', [(.05, .08), (.12, .16), (.12, .24), (.04, .30), (.08, .36), (.03, .43), (.01, .60)], (0, t, 0), 8)
K.rod('gold_dark', (0, t + .4, 0), (0, t + 1.35, 0), .012, 5)
K.emit('orange', [(0, t + 1.32, 0), (.52, t + 1.15, .06), (0, t + .98, 0)], [(0, 1, 2)])
K.rod('iron', (0, 2.05, 0), (0, Yt + .1, 0), .012, 4)  # bell
K.turn('gold_dark', [(.15, 1.72), (.13, 1.78), (.10, 1.94), (.05, 2.04)], n=10)
K.turn('gold_dark', [(.02, 1.66), (.035, 1.72)], n=5)
for i in range(6):  # low bollards and planting
    a = math.pi * 2 * (i + .5) / 6
    x, z = 1.50 * math.cos(a), 1.50 * math.sin(a)
    K.turn('black', [(.055, .27), (.045, .62), (.065, .66), (.03, .74)], (x, 0, z), 7)
    b = a + math.pi / 3
    q = (1.50 * math.cos(b), 1.50 * math.sin(b))
    K.tube('iron', [(x, .62, z), ((x + q[0]) / 2 * 1.02, .47, (z + q[1]) / 2 * 1.02), (q[0], .62, q[1])], .012, 4, 2)
    K.blob('leaf' if i % 2 else 'green', (1.42 * math.cos(a + .52) * .98, .38, 1.42 * math.sin(a + .52) * .98), (.13, .14, .13), n=6, m=3)

K.node('signal')
B(K, 'concrete', -.22, .22, 0, .25, -.22, .22)
for i in range(6):
    K.turn('yellow' if i % 2 else 'black', [(.075, .25 + i * .3), (.075, .55 + i * .3)], n=8)
K.turn('grey_paint', [(.07, 2.05), (.06, 5.1), (.03, 5.16)], n=8)
K.tube('grey_paint', [(0, 4.85, 0), (-.5, 5.12, 0), (-1.8, 5.22, 0), (-3.0, 5.24, 0)], .045, 6, 2)
lamps = []
for x, y in ((-2.85, 4.55), (0, 2.75)):
    z = .0 if x else .16
    B(K, 'black', x - .19, x + .19, y - .45, y + .50, z - .10, z + .10)
    B(K, 'yellow', x - .25, x + .25, y - .51, y + .56, z - .12, z - .10)
    for j, m in enumerate(('signal_green', 'amber', 'signal_red')):
        yy = y - .28 + j * .30
        lamps.append((m, x, yy, z))
        K.emit('black', [(x + .13 * math.cos(math.pi * q / 4), yy + .13 * math.sin(math.pi * q / 4), z + e) for e in (.10, .24) for q in range(5)], [(q, q + 1, q + 6, q + 5) for q in range(4)])
for m in ('signal_green', 'amber', 'signal_red'):  # own nodes, so the game can switch them
    K.node('lamp_' + m.replace('signal_', ''), parent='signal')
    for _, x, yy, z in [q for q in lamps if q[0] == m]:
        K.emit(m, [(x + .105 * math.cos(q * math.pi / 5), yy + .105 * math.sin(q * math.pi / 5), z + .104) for q in range(10)], [range(10)])
finish(K, 'map_chauraha', 5000)

# ================================================================ road edge kit. x = 0 is the road side, +X away from the road, runs along Z
K = kit('kerb')  # 3 m of the painted kerb, 0.28 x 0.22 m
for i in range(4):
    B(K, 'black' if i % 2 else 'yellow', 0, .28, 0, .22, -1.5 + i * .75 + .012, -1.5 + (i + 1) * .75 - .012, .022)
rnd = random.Random(5)
K.node('footpath')  # 3 m x 2.8 m of pavers, top at 0.22 m, some missing or sunk
B(K, 'soil', .28, 3.08, 0, .16, -1.5, 1.5)
nx, nz = 7, 8
for i in range(nx):
    for j in range(nz):
        if (i, j) in ((1, 2), (2, 2), (4, 6)):
            continue
        x0, z0 = .28 + i * .4, -1.5 + j * .375
        dy = -.03 if (i, j) in ((1, 3), (3, 2), (4, 5), (5, 6)) else rnd.uniform(-.004, .004)
        K.box(('stone', 'geru', 'stone', 'concrete')[(i + j * 2) % 4 if (i + j) % 2 else 0], (x0 + .2, .185 + dy, z0 + .1875), (.385, .07, .36), (rnd.uniform(-.01, .01), 0, 0), 0)
for q in range(5):
    K.blob('leaf', (.75 + rnd.uniform(-.2, .3), .18, -.60 + rnd.uniform(-.15, .15)), (.03, .10, .03), n=4, m=2)
K.node('naali')  # 3 m open drain with slabs, one pushed aside
for a, b in ((0, .10), (.50, .60)):
    B(K, 'concrete', a, b, -.10, .20, -1.5, 1.5)
B(K, 'shade', .10, .50, -.10, -.06, -1.5, 1.5)
B(K, 'water', .10, .50, -.06, .02, -1.5, 1.5)
for j in range(5):
    z = -1.2 + j * .6
    if j == 2:
        K.box('stone_dark', (.62, .27, z + .05), (.62, .07, .52), (0, .35, .16), .01)
    else:
        K.box('stone_dark', (.30, .235, z), (.62, .07, .56), (0, rnd.uniform(-.03, .03), 0), .01)
        for s in LR:
            B(K, 'shade', .30 + s * .13 - .04, .30 + s * .13 + .04, .27, .273, z - .05, z + .05)
K.node('manhole')  # flush cover, 0.7 m
K.turn('concrete', [(.46, -.05), (.46, .012), (.36, .016)], n=16)
K.turn('iron', [(.35, .0), (.35, .024), (.33, .028)], n=16)
for i in range(-2, 3):
    for j in range(-2, 3):
        if i * i + j * j < 7:
            B(K, 'shutter_dark', i * .11 - .035, i * .11 + .035, .028, .036, j * .11 - .035, j * .11 + .035)
K.node('broken_edge')  # 3 m of crumbled road shoulder, lies on the road beside the kerb
pts = [(0, -1.5), (0, 1.5)]
edge = [(-.35 - .28 * rnd.random() * math.sin(math.pi * (i + .5) / 13), -1.5 + 3 * i / 12) for i in range(13)]
K.emit('soil', [(0, .012, -1.5)] + [(x, .012, z) for x, z in edge] + [(0, .012, 1.5)], [range(15)])
for i in range(34):
    x, z, r = rnd.uniform(-.55, -.02), rnd.uniform(-1.4, 1.4), rnd.uniform(.02, .06)
    K.box(rnd.choice(['stone_dark', 'concrete', 'shade', 'rubber']), (x, .012 + r * .35, z), (r * 1.6, r, r * 1.3), (rnd.random(), rnd.random() * 3, 0), 0)
K.node('grate')  # iron drain grate, 0.7 x 0.45 m
B(K, 'shade', -.35, .35, .0, .006, -.225, .225)
for a, b, c, d in ((-.35, .35, -.225, -.19), (-.35, .35, .19, .225), (-.35, -.31, -.225, .225), (.31, .35, -.225, .225)):
    B(K, 'iron', a, b, 0, .026, c, d)
for i in range(8):
    B(K, 'iron', -.27 + i * .077 - .014, -.27 + i * .077 + .014, 0, .024, -.19, .19)
finish(K, 'kit_road', 5000)

if '--render' in args:
    P = lambda n, x, y=0, z=0: setattr(OBJ[n], 'location', (x, y, z))
    P('gali_wall', -4.4, 1.2); P('gali_arch', 1.2, 0); P('gali_clothes', 1.2, -.9, 4.3)  # noqa: E702
    P('depot', 30); P('chhatri', 60); P('signal', 63.6, .6)  # noqa: E702
    P('footpath', 90); P('kerb', 90); P('broken_edge', 90); P('naali', 94.2); P('manhole', 96.2, -.8); P('grate', 96.2, .6)  # noqa: E702
    V = [('map_gali', (.6, -12, 1.9), (-1.6, 0, 3.4), 32), ('map_depot', (33.5, -14, 2.4), (30, 0, 3.7), 38),
         ('map_junction', (59.4, -8.6, 2.6), (61.2, 0, 2.3), 38), ('map_road', (92.6, -6.2, 3.6), (93.0, 0, 0), 42)]
    pick = [a[8:] for a in args if a.startswith('--views=')]
    studio(None, OUT, [v for v in V if not pick or v[0][4:] in pick[0]], res=(900, 640), samples=12, sun=3)
