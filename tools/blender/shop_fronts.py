"""Twelve shop interiors with awnings, one node each, all fitting the standard opening in building_parts.py.
Each node's origin is the middle of the opening at shop floor level; the street is +Z.
blender --background --factory-startup --python shop_fronts.py -- <out> [--render]"""
import math
import os
import random
import sys
import bpy
from mathutils import Matrix
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from building_parts import *  # noqa: E402,F403
from kit import save_asset, studio  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:]
OUT = os.path.abspath(args[0])
bpy.ops.wm.read_factory_settings(use_empty=True)
K = Kit(STREET)
rnd = random.Random(4)
BACK = -OPEN_D + .03


def card(mat, x0, x1, y0, y1, z0, z1):
    """Box with only its front and top, for goods nobody sees from behind."""
    K.emit(mat, [(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1), (x1, y1, z0), (x0, y1, z0)], [(0, 1, 2, 3), (3, 2, 4, 5)])


def shelf(cols, x0=-1.40, x1=1.40, ys=(.75, 1.2, 1.65, 2.1), wide=.17, tall=(.2, .36), wood='wood', deep=.30):
    """Wall shelves packed with goods."""
    for y in ys:
        card(wood, x0, x1, y - .035, y, BACK, BACK + deep)
        x = x0 + .04
        while x < x1 - wide:
            w, h = wide * rnd.uniform(.75, 1.2), rnd.uniform(*tall)
            card(rnd.choice(cols), x, x + w * .88, y, y + h, BACK, BACK + deep - .05)
            x += w
    for x in (x0, x1):
        card(wood, x - .02, x + .02, .0, ys[-1] + .42, BACK, BACK + deep + .01)


def counter(mat='teal', top='wood', x0=-1.35, x1=.70, z=-.62, h=.88, glass=False):
    B(K, mat, x0, x1, 0, h, z, z + .42)
    B(K, top, x0 - .03, x1 + .03, h, h + .045, z - .03, z + .46)
    if glass:
        B(K, 'glass', x0 + .06, x1 - .06, .30, h - .06, z + .42, z + .428)
    return h + .045, z + .21


def jar(x, y, z, fill, r=.085, h=.24, lid='red'):
    K.turn(fill, [(r, 0), (r, h * .8), (r * .8, h)], (x, y, z), 6)
    K.turn(lid, [(r * .88, h), (r * .88, h + .05)], (x, y, z), 6)


def strips(x, cols, z=.02, y=2.30, n=5):
    """Hanging strip of small packets."""
    for i in range(n):
        yy = y - i * .17
        K.emit(cols[i % len(cols)], [(x - .06, yy - .15, z + .012 * (i % 2)), (x + .06, yy - .15, z), (x + .06, yy, z), (x - .06, yy, z + .012 * (i % 2))], [(0, 1, 2, 3)])


def shop(name, c1, c2):
    K.node('shop_' + name)
    awning(K, 0, OPEN_W + .30, OPEN_H + .10, 1.05, c1, c2)


# 1 chai
shop('chai_stall', 'orange', 'cream')
shelf(['biscuit', 'cream', 'red', 'yellow'], ys=(1.1, 1.55, 2.0), wide=.24)
y, z = counter()
B(K, 'black', -1.20, -.55, y, y + .14, z - .16, z + .18)
K.turn('steel', [(.12, 0), (.17, .10), (.15, .22), (.05, .27)], (-.88, y + .14, z), 10)
K.tube('steel', [(-.74, y + .22, z), (-.62, y + .30, z), (-.57, y + .40, z)], [.03, .02, .015], 5, 1)
for i in range(5):
    K.turn('chai', [(.028, 0), (.036, .085)], (-.38 + i * .10, y, z + .12), 6)
for i, f in enumerate(('biscuit', 'cream', 'biscuit')):
    jar(.17 + i * .20, y, z - .06, f)
for x in (-1.30, -1.12, 1.12, 1.30):
    strips(x, ['orange', 'yellow', 'green'])

# 2 mithai
shop('sweets', 'pink', 'cream')
shelf(['pink', 'white', 'gold', 'cream'], ys=(1.2, 1.65, 2.1), wide=.26, tall=(.10, .22))
y, z = counter('marble', 'steel', x0=-1.35, x1=.85, h=.95, glass=True)
for i, m in enumerate(('orange', 'white', 'yellow', 'biscuit', 'green')):
    x = -1.12 + i * .43
    card('steel', x - .19, x + .19, y, y + .03, z - .19, z + .19)
    if i % 2:
        for a in range(3):
            for b in range(2 - a // 2):
                card(m, x - .16 + a * .11, x - .07 + a * .11, y + .03, y + .10 + .03 * b, z - .15, z + .15)
    else:
        for r, n, yy in ((.095, 3, .075), (.0, 1, .15)):
            for q in range(n):
                a = q * 2 * math.pi / n
                K.blob(m, (x + r * math.cos(a), y + yy, z + r * math.sin(a)), (.075, .065, .075), n=5, m=3)
for i in range(4):
    card(('pink', 'gold')[i % 2], 1.0, 1.36, .04 + i * .13, .15 + i * .13, -.5, -.18)

# 3 kapda
shop('kapda', 'purple', 'yellow')
cloth = ['red', 'pink', 'blue', 'teal', 'yellow', 'purple', 'green', 'orange', 'white']
shelf(cloth, ys=(.55, .95, 1.35, 1.75, 2.15), wide=.20, tall=(.24, .32))
y, z = counter('wood', 'cream', x0=-.75, x1=.75, h=.60)
for i in range(6):
    B(K, cloth[i], -.55 + (i % 3) * .38, -.22 + (i % 3) * .38, y + (i // 3) * .08, y + .075 + (i // 3) * .08, z - .13, z + .16)
for x, m, t in ((-1.25, 'red', 'gold'), (-.98, 'teal', 'yellow'), (.98, 'pink', 'gold'), (1.25, 'blue', 'white')):
    for j in range(3):
        a, b = 2.45 - j * .5, 1.95 - j * .5
        K.emit(m, [(x - .12, b, .02 + .03 * (j % 2)), (x + .12, b, -.02), (x + .12, a, .02), (x - .12, a, .0)], [(0, 1, 2, 3)])
    card(t, x - .125, x + .125, .88, .98, -.02, .045)

# 4 electronics
shop('electronics', 'blue', 'white')
shelf(['paper', 'black', 'blue', 'grey_paint'], ys=(.10, 1.95), wide=.36, tall=(.3, .42))
for i, (x, yy, w) in enumerate(((-.88, 1.0, .95), (.18, 1.0, .95), (-.88, .56, .0), (1.05, 1.0, .55))):
    if w:
        B(K, 'black', x - w / 2, x + w / 2, yy, yy + .58 * max(w, .8), BACK + .10, BACK + .16)
        B(K, 'screen', x - w / 2 + .04, x + w / 2 - .04, yy + .05, yy + .58 * max(w, .8) - .04, BACK + .16, BACK + .165)
y, z = counter('grey_paint', 'white', x0=-1.35, x1=.35, h=.85, glass=True)
for i in range(6):
    B(K, 'black' if i % 2 else 'sky', -1.2 + i * .25, -1.08 + i * .25, y, y + .015, z - .02, z + .17)
B(K, 'white', .72, 1.32, 0, 1.55, -.95, -.45)
B(K, 'grey_paint', .72, 1.32, 1.02, 1.04, -.45, -.445)
B(K, 'steel', .78, .81, 1.1, 1.4, -.45, -.42)
K.rod('iron', (1.12, 0, .02), (1.12, 1.35, .02), .02, 5)  # table fan
K.turn('iron', [(.16, 0), (.05, .04)], (1.12, 0, .02), 8)
K.M = Matrix.Translation((1.12, 1.45, .05)) @ Matrix.Rotation(math.pi / 2, 4, 'Y')
K.lathe('white', [(.22, -.05), (.22, .05), (.205, .05), (.205, -.05)], 0, 0, 12)
for i in range(4):
    a = i * math.pi / 2 + .4
    K.box('sky', (0, .10 * math.sin(a), .10 * math.cos(a)), (.02, .11, .15), (a, 0, 0), 0)
K.M = None

# 5 paan
shop('paan', 'green', 'cream')
shelf(['red', 'gold', 'green', 'white', 'yellow'], ys=(1.25, 1.6, 1.95), wide=.15, tall=(.14, .26))
y, z = counter('red', 'gold', x0=-1.2, x1=1.2, h=1.0)
card('marble', -1.1, 1.1, .15, .85, z + .20, z + .216)
for i in range(5):
    K.turn('gold', [(.05, 0), (.075, .09)], (-.95 + i * .19, y, z + .06), 7)
for i in range(7):
    a = i * .9
    K.emit('green' if i % 2 else 'leaf', [(.30 + .10 * math.cos(a) + q * .11, y + .02 + i * .012, z + .08 * math.sin(a) + p * .14) for q, p in ((0, -1), (1, -.1), (.55, .8), (0, 1.1), (-.55, .8), (-1, -.1))], [range(6)])
for i in range(3):
    jar(.62 + i * .20, y, z, ('brick_red', 'biscuit', 'green')[i], .08, .22, 'gold')
for i in range(8):
    x = -1.33 + i * .13 + (1.75 if i > 3 else 0)
    strips(x, [('red', 'yellow', 'green', 'blue')[i % 4], 'white'], n=6)

# 6 hardware
shop('hardware', 'grey_paint', 'yellow')
shelf(['blue', 'red', 'yellow', 'grey_paint', 'wood_light'], ys=(1.15, 1.55, 1.95), wide=.22, tall=(.18, .28))
y, z = counter('wood', 'wood_light', x0=-1.35, x1=.25)
for i, m in enumerate(('red', 'white', 'blue', 'yellow', 'green')):
    K.turn(m, [(.10, 0), (.10, .20)], (-1.18 + (i % 3) * .24, y + (i // 3) * .21, z), 7)
    K.turn('steel', [(.09, .20), (.09, .212)], (-1.18 + (i % 3) * .24, y + (i // 3) * .21, z), 7)
for i in range(7):
    K.rod('steel' if i % 2 else 'white', (.60 + i * .055, 0, -.55 + .04 * (i % 3)), (.52 + i * .06, 2.25, -1.25), .02, 5)
for i in range(3):
    K.turn(('blue', 'red', 'green')[i], [(.13, .0), (.17, .28)], (1.18, i * .06, -.12), 9)
for i in range(3):  # coils of hose
    K.tube(('green', 'orange', 'black')[i], [(-1.27, 2.05 - i * .42 + .15 * math.sin(a), .02 + .02 * i + .12 * math.cos(a)) for a in [q * math.pi / 3 for q in range(7)]], .028, 4, 1)

# 7 bakery
shop('bakery', 'red', 'cream')
shelf(['biscuit', 'wood_light', 'biscuit', 'cream'], ys=(.80, 1.2, 1.6, 2.0), wide=.27, tall=(.12, .20))
y, z = counter('wood_light', 'cream', x0=-1.35, x1=.70, h=.95, glass=True)
for i, (a, b) in enumerate((('white', 'red'), ('pink', 'white'), ('wood_dark', 'cream'))):
    x = -1.08 + i * .42
    K.turn('steel', [(.06, 0), (.03, .06), (.17, .08)], (x, y, z), 9)
    K.turn(a, [(.14, .08), (.14, .20)], (x, y, z), 10)
    K.turn(b, [(.11, .20), (.09, .25)], (x, y, z), 8)
for i in range(4):
    K.blob('biscuit', (.20 + (i % 2) * .22, y + .07 + (i // 2) * .11, z), (.09, .065, .17), n=6, m=3)
for i in range(3):
    card('paper', .92, 1.34, .02 + i * .22, .22 + i * .22, -.55, -.15)

# 8 dairy
shop('dairy', 'sky', 'white')
shelf(['white', 'blue', 'white', 'yellow'], ys=(1.2, 1.6, 2.0), wide=.22)
y, z = counter('marble', 'white', x0=-1.35, x1=.45)
for i in range(3):
    K.turn('brick_red', [(.09, 0), (.13, .07), (.12, .13)], (-1.15 + i * .28, y, z), 6)
    K.turn('white', [(.112, .13), (.105, .135)], (-1.15 + i * .28, y, z), 6)
for i in range(2):
    card('yellow', -.30 + i * .32, -.05 + i * .32, y, y + .14, z - .12, z + .12)
for i, (x, z) in enumerate(((.80, -.62), (1.18, -.55), (.98, -.18))):
    K.turn('steel', [(.16, 0), (.17, .38), (.10, .50), (.10, .58), (.13, .60), (.13, .65)], (x, 0, z), 8)
for i in range(4):
    B(K, 'blue', -1.30, -.85, i * .20, i * .20 + .17, -.10, .22) if i < 3 else None
for i in range(3):
    K.turn('white', [(.03, 0), (.03, .10)], (-1.2 + (i % 3) * .13, .57, -.02 + (i // 3) * .14), 5)

# 9 kirana
shop('kirana', 'orange', 'white')
shelf(['red', 'yellow', 'green', 'blue', 'orange', 'white'], ys=(1.12, 1.49, 1.86), wide=.19, tall=(.18, .29))
y, z = counter(x0=-1.35, x1=.30, z=-.80)
for i in range(4):
    jar(-1.18 + i * .22, y, z, ('biscuit', 'tomato', 'cream', 'green')[i])
B(K, 'red', -.22, .16, y, y + .08, z - .12, z + .16)
K.turn('steel', [(.10, .10), (.15, .13)], (-.03, y, z), 8)
for i, m in enumerate(('biscuit', 'white', 'yellow', 'geru')):
    x, zz = -1.10 + i * .74 if i < 3 else 1.12, -.10 if i < 3 else -.62
    K.turn('jute', [(.19, 0), (.23, .18), (.20, .42), (.23, .46)], (x, 0, zz), 7)
    K.turn(m, [(.20, .44), (.06, .53)], (x, 0, zz), 7)
for x in (-1.36, 1.36):
    strips(x, ['red', 'yellow', 'blue'])

# 10 pharmacy
shop('pharmacy', 'green', 'white')
shelf(['white', 'white', 'sky', 'green', 'red', 'paper'], ys=(.70, 1.05, 1.40, 1.75, 2.10), wide=.145, tall=(.12, .26), wood='white')
y, z = counter('white', 'glass', x0=-1.35, x1=.80, h=.95, glass=True)
for i in range(5):
    card(('white', 'green', 'sky')[i % 3], -1.2 + i * .2, -1.05 + i * .2, y, y + .10 + .04 * (i % 2), z - .1, z + .08)
B(K, 'white', 1.14, 1.42, 1.62, 1.90, .10, .16)
for a, b in ((.10, .035), (.035, .10)):
    B(K, 'signal_green', 1.28 - a, 1.28 + a, 1.76 - b, 1.76 + b, .16, .17 + a * .02)

# 11 stationery
shop('stationery', 'blue', 'yellow')
shelf(['red', 'blue', 'green', 'yellow', 'paper', 'purple', 'orange'], ys=(.75, 1.15, 1.55, 1.95), wide=.125, tall=(.22, .32))
y, z = counter('wood', 'wood_light', x0=-1.35, x1=.55)
for i in range(9):
    card(('sky', 'pink', 'yellow')[i % 3], -1.22 + (i // 3) * .32, -.96 + (i // 3) * .32, y + (i % 3) * .05, y + .045 + (i % 3) * .05, z - .15, z + .17)
for i in range(6):
    K.rod(('red', 'blue', 'green')[i % 3], (.05 + i * .025, y + .05, z), (.0 + i * .045, y + .24, z), .009, 4)
K.turn('black', [(.07, 0), (.07, .12)], (.11, y, z), 8)
for x, m in ((-1.2, 'red'), (1.0, 'blue'), (1.3, 'pink')):  # school bags
    B(K, m, x - .14, x + .14, 1.35, 1.75, -.10, .06)
    card('black', x - .10, x + .10, 1.40, 1.54, .06, .075)
    K.rod('black', (x, 1.75, -.03), (x, 2.5, -.03), .01, 3)
B(K, 'sky', .85, 1.30, .0, .60, -.62, -.40)
B(K, 'paper', .89, 1.26, .06, .54, -.40, -.395)

# 12 cycle repair
shop('cycle_repair', 'teal', 'orange')
shelf(['red', 'black', 'yellow', 'grey_paint'], x0=-1.40, x1=.2, ys=(1.25, 1.7), wide=.2, tall=(.12, .26))
B(K, 'wood', -1.35, -.2, .62, .70, -.75, -.25)
for x in (-1.28, -.27):
    B(K, 'wood_dark', x - .04, x + .04, 0, .62, -.7, -.3)
B(K, 'red', -1.15, -.72, .70, .88, -.60, -.36)


def tyre(x, y, z, r, flat=False, spokes=0):
    K.M = Matrix.Translation((x, y, z)) @ (Matrix.Rotation(math.pi / 2, 4, 'Z') if flat else Matrix.Rotation(math.pi / 2, 4, 'Y'))
    K.lathe('rubber', [(r, -.02), (r, .02), (r - .05, .02), (r - .05, -.02)], 0, 0, 10)
    for i in range(spokes):
        a = 2 * math.pi * i / spokes
        K.rod('steel', (0, 0, 0), (0, (r - .04) * math.sin(a), (r - .04) * math.cos(a)), .006, 3)
    K.M = None


K.turn('rubber', [(.27, 0), (.27, .05), (.24, .06), (.27, .07), (.27, .12), (.24, .13), (.27, .14), (.27, .19)], (-1.05, 0, .08), 11)
K.turn('shade', [(.19, .19), (.18, .195)], (-1.05, 0, .08), 9)
tyre(.62, 1.72, -1.2, .28)
tyre(.35, .32, -.55, .32, spokes=5)
tyre(1.25, .32, -.55, .32, spokes=5)
for a, b in (((.35, .32), (.62, .78)), ((.62, .78), (1.08, .80)), ((.76, .34), (.60, .86)), ((.76, .34), (1.08, .80)), ((.35, .32), (.76, .34)), ((1.25, .32), (1.05, .95))):
    K.rod('blue', (*a, -.55), (*b, -.55), .018, 4)
B(K, 'black', .48, .72, .86, .91, -.61, -.49)
K.rod('steel', (.90, .97, -.55), (1.18, .97, -.55), .014, 5)
K.turn('orange', [(.03, 0), (.03, .45)], (-.45, 0, .02), 6)
K.rod('steel', (-.55, .55, .02), (-.35, .55, .02), .014, 4)

objs = K.build(sharp=60)
for n, o in objs.items():
    t = sum(len(p.vertices) - 2 for p in o.data.polygons)
    print('SHOP', n, t, 'OVER' if t > 850 else 'ok')
save_asset(list(objs.values()), 'kit_shop_fronts', OUT, 9500)
if '--render' in args:
    from mathutils import Vector
    for i, o in enumerate(objs.values()):  # 4 x 3 wall of plain bays, Blender space
        o.location = (-5.4 + (i % 4) * 3.6, 0, 6.8 - (i // 4) * 3.4)
        x, z = o.location.x, o.location.z
        me = bpy.data.meshes.new('bay')
        w, h, d = OPEN_W / 2, OPEN_H, OPEN_D
        me.from_pydata([(-w, 0, 0), (w, 0, 0), (w, d, 0), (-w, d, 0), (-w, 0, h), (w, 0, h), (w, d, h), (-w, d, h)], [], [(0, 1, 2, 3), (4, 5, 6, 7), (2, 3, 7, 6), (0, 3, 7, 4), (1, 2, 6, 5)])
        m = bpy.data.materials.get('bay') or bpy.data.materials.new('bay')
        m.use_nodes = True
        m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.10, .15, .145, 1)
        me.materials.append(m)
        b = bpy.data.objects.new('bay', me)
        b.location = o.location
        bpy.context.scene.collection.objects.link(b)
    studio(None, OUT, [('shops_all', (0, -21, 5.2), (0, 0, 5.0), 47)], res=(1280, 920), samples=10, sun=3)
