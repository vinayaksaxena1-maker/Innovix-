"""Auto and e-rickshaw. blender --background --factory-startup --python street_vehicles.py -- <out> [--render]"""
import math
import os
import sys
import bpy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from forms import sitter, vloft, wheel  # noqa: E402
from kit import Kit, save_asset, studio  # noqa: E402
from street_palette import STREET  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:]
OUT = os.path.abspath(args[0])
bpy.ops.wm.read_factory_settings(use_empty=True)
LR = (1, -1)
ROOT = {}


def lamp(K, mat, x, y, z, r, depth=.03, rim='steel', n=12):
    """Round lamp facing +Z (or -Z when depth is negative)."""
    K.tube(rim, [(x, y, z), (x, y, z + depth)], r * 1.18, n, 1)
    K.emit(mat, [(x + r * math.cos(2 * math.pi * i / n), y + r * math.sin(2 * math.pi * i / n), z + depth * 1.06) for i in range(n)] + [(x, y, z + depth * 1.5)], [(i, (i + 1) % n, n) for i in range(n)])


def side(K, mat, poly, x, t=.035, bevel=.012):
    for s in LR:
        a, b = sorted((s * x, s * (x - t)))
        K.plate(mat, poly, a, b, bevel)


def arch(cz, cy, r, a0, a1, n=8):
    return [(cz + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)), cy + r * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]


# ================================================================ auto: 3.0 m long, 1.88 m high, green and yellow
K = Kit(STREET)
K.node('body')
RW, ZF, ZR, XR = .24, 1.04, -.86, .575
K.box('black', (0, .345, -.16), (1.16, .07, 1.90), bevel=.01)
K.box('iron', (0, .27, -.30), (.34, .10, 1.5), bevel=.01)
# cowl
vloft(K, 'auto_green', [(.36, .40, .24, .90, 2.8), (.50, .50, .30, .87, 3), (.74, .575, .31, .83, 3.2), (.95, .600, .27, .80, 3.4)], 20, 2)
vloft(K, 'yellow', [(.935, .612, .280, .80, 3.4), (.985, .612, .280, .80, 3.4)], 20, 1)
vloft(K, 'black', [(.98, .585, .25, .80, 3.4), (1.0, .575, .24, .80, 3.4)], 20, 1)
vloft(K, 'yellow', [(.585, .545, .318, .855, 3.1), (.612, .555, .320, .852, 3.1)], 20, 1)
lamp(K, 'glow', 0, .775, 1.10, .095, .07)
for s in LR:
    lamp(K, 'amber', s * .36, .80, 1.05, .035, .05, 'black', 8)
K.box('white', (0, .52, 1.172), (.34, .10, .012), (-.12, 0, 0), .003)  # blank number plate
K.box('black', (0, .52, 1.166), (.36, .12, .010), (-.12, 0, 0), .003)
K.fender('black', RW, ZF, .285, 5, 168, .085, 10)
# windscreen frame and wiper
for s in LR:
    K.tube('black', [(s * .565, .97, .97), (s * .575, 1.30, .91), (s * .560, 1.66, .80)], .024, 6, 2)
K.tube('black', [(-.56, 1.60, .82), (0, 1.615, .845), (.56, 1.60, .82)], .022, 6, 2)
K.tube('black', [(-.565, .995, .975), (0, 1.0, 1.02), (.565, .995, .975)], .020, 6, 2)
K.rod('iron', (.10, 1.0, 1.03), (-.22, 1.34, .955), .008, 4)
K.box('red', (0, 1.545, .845), (.60, .045, .01), bevel=0)  # sun strip across the screen
for i in range(5):  # marigold string
    a = -.44 + i * .22
    K.tube('orange' if i % 2 else 'yellow', [(a - .11, 1.50, .87), (a, 1.45, .895), (a + .11, 1.50, .87)], .020, 5, 2)
# yellow hood
K.loft('yellow', [(.90, 1.665, 1.60, .56, 4), (.80, 1.76, 1.60, .615, 4), (.35, 1.855, 1.60, .645, 4), (-.40, 1.875, 1.60, .655, 4), (-1.02, 1.84, 1.58, .645, 4), (-1.20, 1.74, 1.55, .60, 3.6)], 20, 2)
for s in LR:
    K.tube('gold_dark', [(s * .60, 1.602, .80), (s * .645, 1.602, .35), (s * .655, 1.602, -.40), (s * .645, 1.602, -1.02)], .016, 5, 1)
side(K, 'yellow', [(-1.14, .93), (-.52, .93), (-.38, 1.18), (-.34, 1.62), (-1.17, 1.62)], .645, .02, .004)
K.box('black', (0, .955, -.84), (1.31, .03, .70), bevel=.004)
# back: hood canvas with a window, green tail
K.box('yellow', (0, 1.02, -1.175), (1.24, .18, .03), bevel=.008)
K.box('yellow', (0, 1.55, -1.185), (1.22, .16, .03), bevel=.008)
for s in LR:
    K.box('yellow', (s * .50, 1.29, -1.18), (.26, .40, .03), bevel=.008)
K.tube('black', [(-.37, 1.11, -1.20), (.37, 1.11, -1.20), (.37, 1.47, -1.20), (-.37, 1.47, -1.20), (-.37, 1.11, -1.20)], .014, 5, 1)
side(K, 'auto_green', [(-1.27, .38), (*arch(ZR, RW, .315, 153, 27)[0],), *arch(ZR, RW, .315, 153, 27)[1:], (-.20, .38), (-.24, .60), (-.42, .93), (-1.20, .95), (-1.29, .80)], .655, .04)
K.loft('auto_green', [(-1.30, .82, .42, .60, 5), (-1.26, .93, .38, .645, 6), (-1.12, .95, .38, .645, 6)], 20, 1)
side(K, 'yellow', [(-1.275, .665), (-.245, .665), (-.26, .70), (-1.275, .70)], .660, .02, 0)
K.box('yellow', (0, .885, -1.300), (1.10, .045, .012), bevel=0)
for i in range(6):  # engine louvres
    K.box('black', (0, .55 + i * .036, -1.306), (.46, .016, .012), bevel=0)
for s in LR:
    lamp(K, 'signal_red', s * .47, .70, -1.295, .045, -.03, 'black', 8)
    lamp(K, 'amber', s * .47, .58, -1.295, .035, -.03, 'black', 8)
    K.box('rubber', (s * XR, .20, -1.16), (.16, .20, .012), bevel=0)
    K.fender('black', RW, ZR, .285, 20, 160, .075, 8) if s > 0 else None
K.box('white', (0, .815, -1.312), (.36, .085, .012), bevel=.003)
K.tube('black', [(-.60, .40, -1.30), (-.56, .40, -1.38), (.56, .40, -1.38), (.60, .40, -1.30)], .026, 6, 1)
# cabin
K.box('black', (0, .47, -.44), (1.14, .22, .06), bevel=.01)
K.box('maroon', (0, .62, -.66), (1.14, .13, .50), bevel=.04, seg=2)
K.box('maroon', (0, .92, -1.02), (1.14, .50, .11), (-.12, 0, 0), .04, 2)
K.box('maroon', (0, .63, .18), (.62, .10, .32), bevel=.03)
K.box('black', (0, .47, .18), (.50, .22, .24), bevel=.01)
for s in LR:
    K.rod('iron', (s * .60, .38, -.02), (s * .60, 1.62, -.02), .018, 6)
    K.rod('iron', (s * .62, .95, -.36), (s * .60, .95, -.02), .014, 5)
    K.tube('iron', [(s * .57, 1.18, .93), (s * .78, 1.22, .95), (s * .84, 1.30, .94)], .010, 3, 1)
    K.box('black', (s * .85, 1.33, .935), (.13, .17, .035), (0, s * -.1, 0), .010)
    K.box('glass_blue', (s * .85, 1.33, .914), (.10, .14, .006), (0, s * -.1, 0), 0)
for y in (.86, .98):
    K.rod('iron', (-.60, y, -.02), (.60, y, -.02), .014, 5)
K.box('green', (.30, 1.06, .72), (.05, .10, .05), bevel=.01)  # meter
sitter(K, (0, .70, .14), 0, 'khaki', 'khaki', [(.25, .33, .47), (-.25, .33, .47)])
sitter(K, (-.02, .70, -.72), 0, 'white', 'cream')
K.node('steering', (0, .62, .93))
K.rod('iron', (0, .98, .70), (0, .62, .93), .022, 6)
for s in LR:
    K.tube('iron', [(0, 1.02, .68), (s * .14, 1.03, .66), (s * .27, 1.035, .60)], .015, 6, 2)
    K.rod('rubber', (s * .22, 1.035, .625), (s * .33, 1.04, .57), .022, 7)
    K.rod('iron', (s * .095, .60, .94), (s * .095, RW, ZF), .020, 6)
K.rod('iron', (-.11, .60, .94), (.11, .60, .94), .024, 6)
wheel(K, 'wheel_f', (0, RW, ZF), RW, .11, 'steering')
wheel(K, 'wheel_rl', (XR, RW, ZR), RW, .12)
wheel(K, 'wheel_rr', (-XR, RW, ZR), RW, .12)
ROOT['veh_auto'] = save_asset(list(K.build(sharp=45).values()), 'veh_auto', OUT, 8000)

# ================================================================ e-rickshaw: 3.2 m long, 2.0 m high; tint_1 body, tint_2 trim, tint_3 seats
K = Kit(STREET)
K.node('body')
RW, ZF, ZR, XR = .26, 1.12, -.80, .50
K.box('iron', (0, .40, -.28), (1.04, .06, 2.06), bevel=.008)
for s in LR:
    K.rod('iron', (s * .30, .34, -1.25), (s * .30, .34, .70), .025, 6)
# front shield
vloft(K, 'tint_1', [(.42, .40, .10, .88, 4), (.62, .47, .13, .89, 4), (.98, .50, .11, .84, 4), (1.10, .48, .08, .81, 4)], 20, 2)
vloft(K, 'tint_2', [(1.095, .495, .095, .81, 4), (1.125, .495, .095, .81, 4)], 20, 1)
K.box('tint_2', (0, .62, 1.018), (.72, .035, .02), bevel=.005)
lamp(K, 'glow', 0, .86, .955, .085, .06)
for s in LR:
    lamp(K, 'white', s * .30, .84, .94, .055, .05, 'steel', 10)
    lamp(K, 'amber', s * .41, .98, .91, .030, .04, 'black', 8)
K.box('white', (0, .52, 1.015), (.34, .09, .012), bevel=.003)
K.fender('tint_1', RW, ZF, .295, 10, 170, .075, 10)
K.tube('steel', [(-.36, .44, .98), (-.30, .46, 1.10), (.30, .46, 1.10), (.36, .44, .98)], .018, 6, 2)
# pipe frame
RY = 1.88
for s in LR:
    K.tube('steel', [(s * .47, 1.10, .82), (s * .49, 1.5, .74), (s * .50, RY, .66)], .019, 5, 1)
    for z in (-.02, -1.22):
        K.rod('steel', (s * .52, .42, z), (s * .52, RY, z), .019, 5)
    K.rod('steel', (s * .52, .86, -1.22), (s * .52, .86, -.02), .015, 4)
    K.rod('steel', (s * .52, 1.02, -1.22), (s * .52, 1.02, -.62), .015, 4)
    K.box('tint_1', (s * .525, .60, -.76), (.03, .34, .94), bevel=.008)  # side panel
    K.box('tint_2', (s * .543, .60, -.76), (.006, .05, .86), bevel=0)
    K.box('steel', (s * .56, .40, -.12), (.10, .02, .30), bevel=.004)  # step
    K.rod('steel', (s * .50, .42, .30), (s * .50, RY, .30), .015, 4)
    K.tube('iron', [(s * .48, 1.30, .79), (s * .68, 1.33, .82), (s * .73, 1.40, .81)], .010, 3, 1)
    K.box('black', (s * .74, 1.42, .805), (.12, .15, .03), (0, s * -.1, 0), .012)
    K.box('glass_blue', (s * .74, 1.42, .787), (.095, .125, .006), (0, s * -.1, 0), 0)
K.rod('steel', (-.48, 1.36, .775), (.48, 1.36, .775), .010, 5)
# roof
K.loft('tint_2', [(.98, 1.915, 1.875, .50, 5), (.90, 1.955, 1.865, .575, 5), (.2, 1.990, 1.865, .595, 5), (-.7, 1.990, 1.865, .595, 5), (-1.30, 1.955, 1.865, .580, 5), (-1.38, 1.915, 1.875, .52, 5)], 14, 2)
K.loft('tint_1', [(.955, 1.890, 1.835, .560, 6), (-1.355, 1.890, 1.835, .560, 6)], 16, 1)
for z, d in ((.985, 1), (-1.385, -1)):  # blank boards
    K.box('tint_1', (0, 1.885, z), (.86, .15, .025), bevel=.006)
    K.box('white', (0, 1.885, z + d * .015), (.78, .10, .006), bevel=0)
for s in LR:  # tassels along the roof edge
    for i in range(14):
        z = .84 - i * .160
        K.emit(('orange', 'yellow', 'pink')[i % 3], [(s * .575, 1.845, z), (s * .575, 1.845, z - .15), (s * .575, 1.755, z - .075)], [(0, 1, 2)])
        K.emit(('orange', 'yellow', 'pink')[i % 3], [(s * .573, 1.845, z), (s * .573, 1.845, z - .15), (s * .573, 1.755, z - .075)], [(2, 1, 0)])
# seats: driver, then two benches face to face
K.box('tint_1', (0, .56, .30), (.92, .28, .30), bevel=.01)
K.box('tint_3', (0, .73, .30), (.90, .09, .34), bevel=.025)
K.box('tint_3', (0, .95, .115), (.90, .30, .06), bevel=.025)
K.box('tint_3', (0, .72, -.055), (.90, .09, .26), bevel=.025)
K.box('tint_1', (0, .56, -.05), (.90, .24, .20), bevel=.01)
K.box('tint_1', (0, .56, -.98), (.98, .28, .42), bevel=.01)
K.box('tint_3', (0, .73, -.98), (.96, .10, .44), bevel=.025)
K.box('tint_3', (0, 1.00, -1.18), (.96, .42, .07), (-.08, 0, 0), .03, 2)
# back
K.box('tint_1', (0, .66, -1.245), (1.05, .46, .035), bevel=.010)
K.box('tint_2', (0, .78, -1.266), (.90, .04, .008), bevel=0)
K.box('white', (0, .60, -1.268), (.34, .09, .010), bevel=.002)
for s in LR:
    lamp(K, 'signal_red', s * .42, .66, -1.262, .042, -.03, 'black', 8)
    lamp(K, 'amber', s * .42, .55, -1.262, .032, -.03, 'black', 8)
K.tube('steel', [(-.50, .42, -1.25), (-.46, .42, -1.35), (.46, .42, -1.35), (.50, .42, -1.25)], .020, 6, 1)
K.box('black', (0, .33, -.55), (.62, .16, .40), bevel=.01)  # batteries
sitter(K, (0, .78, .27), 0, 'sky', 'shade', [(.27, .30, .36), (-.27, .30, .36)])
sitter(K, (.22, .78, -1.00), 0, 'tint_1', 'cream', woman=True)
K.node('steering', (0, .70, .98))
K.rod('steel', (0, 1.10, .68), (0, .58, 1.02), .020, 6)
for s in LR:
    K.tube('steel', [(0, 1.11, .67), (s * .15, 1.14, .66), (s * .29, 1.08, .60)], .013, 6, 2)
    K.rod('rubber', (s * .24, 1.10, .625), (s * .34, 1.06, .575), .020, 7)
    K.rod('steel', (s * .085, .58, 1.01), (s * .085, RW, ZF), .017, 6)
K.rod('steel', (-.10, .58, 1.01), (.10, .58, 1.01), .022, 6)
wheel(K, 'wheel_f', (0, RW, ZF), RW, .075, 'steering', spokes=6)
wheel(K, 'wheel_rl', (XR, RW, ZR), RW, .08, spokes=6)
wheel(K, 'wheel_rr', (-XR, RW, ZR), RW, .08, spokes=6)
K.node('body')
for s in LR:
    K.M = __import__('mathutils').Matrix.Translation((s * XR, 0, 0))
    K.fender('tint_2', RW, ZR, .30, 15, 165, .06, 8)
    K.M = None
ROOT['veh_erickshaw'] = save_asset(list(K.build(sharp=45).values()), 'veh_erickshaw', OUT, 6000)

if '--render' in args:
    ROOT['veh_erickshaw'].location.x = 20
    V = [('veh_a1', (2.6, -3.9, 1.7), (0, 0, .95), 42), ('veh_a2', (-2.3, 4.0, 1.9), (0, 0, .95), 42),
         ('veh_e1', (22.6, -3.9, 1.7), (20, 0, 1.0), 40), ('veh_e2', (17.7, 4.0, 1.9), (20, 0, 1.0), 40)]
    studio(None, OUT, V, res=(720, 600), samples=10, sun=2.5)
