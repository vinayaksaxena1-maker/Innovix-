"""Hero delivery bike for KANPUR RUSH. Usage:
  python livery.py out/bike_livery.png
  blender --background --factory-startup --python hero_bike.py -- <out dir> [--render]
Measurements are read off docs/design/kanpur-rush-delivery-bike-sheet.png (378 px = 1 m).
"""
import math
import os
import sys
import bpy
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from kit import Kit, studio  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:]
OUT = os.path.abspath(args[0])
bpy.ops.wm.read_factory_settings(use_empty=True)


def q(px, py):
    """Sheet side-view pixel -> (z, y) metres."""
    return (0.69 - (px - 143) / 378, (522 - py) / 378)


def Q(*pts):
    return [q(*p) for p in pts]


def livery_uv(x, y, z):
    px, py = 143 + (0.69 - z) * 378, 522 - y * 378
    return ((px - 270) / 380, 1 - (py - 135) / 190)


ORANGE = (0.02, 0.97)  # plain orange corner of the livery
K = Kit({
    'plastic': ('#222428', 0.55, 0.0, 0), 'frame': ('#26282D', 0.42, 0.35, 0), 'engine': ('#4A4D52', 0.48, 0.75, 0),
    'cover': ('#3A3D42', 0.38, 0.6, 0), 'steel': ('#B9BDC2', 0.24, 1.0, 0), 'alu': ('#8B9096', 0.38, 0.9, 0),
    'rubber': ('#1B1B1C', 0.92, 0.0, 0), 'seat': ('#252427', 0.72, 0.0, 0), 'stitch': ('#B4551C', 0.8, 0.0, 0),
    'teal': ('#0F9D8A', 0.4, 0.1, 0), 'lamp': ('#FFF3DC', 0.12, 0.0, 0.9), 'lens': ('#D8D6CC', 0.08, 0.25, 0.25), 'glass': ('#CFD8DE', 0.05, 1.0, 0),
    'tail': ('#D3140E', 0.2, 0.0, 0.45), 'amber': ('#F28A12', 0.22, 0.0, 0.15), 'fabric': ('#EE6C1B', 0.88, 0.0, 0),
    'strap': ('#17171A', 0.85, 0.0, 0), 'dial': ('#16413E', 0.3, 0.0, 0.35), 'reflect': ('#C9CDD0', 0.35, 0.2, 0.08),
}, livery_uv)
LR = (1, -1)
AX_F, AX_R = (0.32, 0.69), (0.32, -0.73)
HEAD = (0, 0.9338, 0.3517)

# ---------------------------------------------------------------- body
K.node('motorcycle_body')
K.loft('livery', [(.318, .885, .79, .060, 2.6), (.285, .940, .745, .104, 2.8), (.19, .984, .722, .140, 3.0), (.05, .985, .718, .144, 3.0),
                  (-.06, .955, .722, .126, 2.6), (-.14, .905, .74, .098, 2.4), (-.182, .868, .765, .072, 2.2)], n=28, per=3)
K.tube('alu', [(0, .972, .10), (0, .996, .10)], .046, 20, 1)
K.tube('plastic', [(0, .99, .10), (0, 1.001, .10)], .033, 20, 1)
K.loft('seat', [(-.135, .888, .83, .078, 2.6), (-.20, .866, .79, .108, 3), (-.32, .848, .775, .128, 3.2), (-.44, .862, .785, .132, 3.2),
                (-.54, .902, .80, .122, 3.2), (-.64, .92, .815, .112, 3), (-.74, .922, .84, .094, 2.8), (-.775, .905, .86, .07, 2.4)], n=22, per=2)
for s in LR:
    K.tube('stitch', [(s * .083, .866, -.20), (s * .102, .846, -.32), (s * .106, .860, -.44), (s * .097, .899, -.54), (s * .089, .917, -.64), (s * .072, .918, -.74)], .0015, 4, 2)
# centre mass so nothing is see-through, then side panels
K.plate('plastic', Q((392, 246), (478, 238), (640, 222), (640, 262), (560, 318), (478, 335), (418, 312)), -.088, .088)
for s in LR:
    K.plate('plastic', Q((440, 250), (470, 238), (640, 212), (668, 214), (640, 236), (447, 264)), s * .085, s * .128, .008)
    K.plate('livery', Q((447, 264), (540, 249), (629, 238), (596, 281), (546, 306), (505, 311), (470, 302)), s * .09, s * .141, .009, 2, inset=.05)
    K.rod('steel', (s * .13, *q(462, 281)[::-1]), (s * .146, *q(462, 281)[::-1]), .009, 8)

# frame
K.tube('frame', [(0, .88, .365), (0, .66, .325), (0, .45, .285), (0, .27, .20), (0, .235, .08), (0, .235, -.14)], .017, 8, 3)
K.rod('frame', (0, .80, .392), (0, .985, .345), .028, 12)
for s in LR:
    K.tube('frame', [(s * .03, .74, .335), (s * .09, .715, .12), (s * .105, .74, -.12)], .013, 6, 3)
    K.tube('frame', [(s * .10, .74, -.10), (s * .112, .755, -.40), (s * .112, .80, -.66), (s * .085, .85, -.93)], .013, 8, 3)
    K.tube('frame', [(s * .10, .72, -.20), (s * .10, .50, -.21), (s * .10, .34, -.175), (s * .06, .235, -.12)], .015, 6, 3)
    K.tube('frame', [(s * .108, .76, -.52), (s * .105, .56, -.36), (s * .10, .42, -.19)], .010, 6, 2)
    # crash guard
    K.tube('frame', [(s * .02, .60, .315), (s * .15, .60, .335), (s * .235, .52, .335), (s * .245, .38, .31), (s * .20, .27, .265), (s * .03, .245, .185)], .0125, 8, 4)
    # foot pegs
    K.rod('alu', (s * .09, .325, -.135), (s * .165, .325, -.135), .010, 8)
    K.box('rubber', (s * .205, .328, -.135), (.095, .024, .036), bevel=.006)
    K.tube('frame', [(s * .10, .43, -.40), (s * .135, .40, -.44)], .010, 6, 1)
    K.box('rubber', (s * .165, .405, -.44), (.075, .02, .028), bevel=.005)

# engine
K.plate('engine', Q((322, 345), (345, 330), (450, 330), (474, 352), (476, 392), (455, 418), (345, 424), (318, 392)), -.092, .092, .014, 2)
cz, cy = q(385, 372)
for s in LR:
    K.tube('cover', [(s * .085, cy, cz), (s * .118, cy, cz), (s * .134, cy, cz)], [.108, .106, .084], 28, 1)
    K.tube('engine', [(s * .130, cy, cz), (s * .139, cy, cz)], .05, 20, 1)
    for k in range(6):
        a = math.radians(60 * k + 20)
        K.rod('steel', (s * .112, cy + .093 * math.sin(a), cz + .093 * math.cos(a)), (s * .126, cy + .093 * math.sin(a), cz + .093 * math.cos(a)), .006, 6)
gz, gy = q(446, 372)
for s in LR:
    K.tube('cover', [(s * .085, gy, gz), (s * .112, gy, gz)], [.062, .054], 18, 1)
TILT = math.radians(12)
for i in range(9):  # finned barrel and head, leaning slightly forward
    h = .015 + i * .0215
    w = .17 if i < 6 else .185
    K.box('engine' if i % 9 else 'cover', (0, .50 + h * math.cos(TILT), .085 + h * math.sin(TILT)), (w, .009, .176), (TILT, 0, 0), .0)
K.box('cover', (0, .585, .103), (.135, .20, .135), (TILT, 0, 0), .012)
K.box('cover', (0, .698, .128), (.13, .04, .14), (TILT, 0, 0), .014, 2)
K.tube('alu', [(.10, .655, .118), (.112, .655, .118)], .022, 12, 1)
K.tube('steel', [(.112, .655, .118), (.150, .675, .15)], .006, 6, 1)
K.box('plastic', (0, .60, -.055), (.09, .09, .11), bevel=.014)
K.tube('rubber', [(0, .61, -.01), (0, .615, .05)], .026, 10, 1)
K.tube('plastic', [(.05, .62, -.05), (.07, .70, .06), (.06, .82, .28)], .0045, 5, 3)

# exhaust (right side)
K.tube('cover', [(-.045, .655, .185), (-.06, .625, .255), (-.085, .50, .298), (-.105, .34, .262), (-.118, .245, .14), (-.128, .228, -.08), (-.142, .25, -.28), (-.152, .285, -.40)], .0195, 12, 4)
K.tube('cover', [(-.152, .282, -.385), (-.157, .300, -.47), (-.163, .335, -.62), (-.168, .372, -.80), (-.172, .408, -.965)], [.024, .049, .058, .058, .050], 18, 3)
K.tube('alu', [(-.172, .407, -.962), (-.1725, .412, -.985)], [.047, .040], 18, 1)
K.tube('plastic', [(-.1725, .4115, -.983), (-.1727, .413, -.989)], .024, 12, 1)
K.box('alu', (-.222, .368, -.70), (.012, .062, .27), (math.radians(12), 0, 0), .005)
for k in (-.07, 0, .07):
    K.box('plastic', (-.2285, .368 - k * .21, -.70 + k), (.004, .034, .022), (math.radians(30), 0, 0), .0)

# swingarm, shocks, chain (left side)
for s in LR:
    K.tube('frame', [(s * .085, .375, -.17), (s * .098, .352, -.45), (s * .100, .322, -.76)], [.021, .020, .017], 8, 2)
    K.rod('steel', (s * .10, *AX_R), (s * .127, *AX_R), .014, 10)
    top, bot = (s * .138, .712, -.535), (s * .130, .372, -.675)
    K.rod('steel', top, bot, .0095, 8)
    L = lambda t: tuple(a + (b - a) * t for a, b in zip(top, bot))
    K.rod('cover', L(.62), L(.98), .019, 12)
    K.rod('cover', L(.0), L(.10), .022, 12)
    coils = [L(.09 + .56 * i / 18) for i in range(19)]
    K.tube('frame', coils, [.031 if i % 2 else .019 for i in range(19)], 10, 1)
    K.rod('steel', (s * .11, top[1] - .005, top[2]), (s * .158, top[1] - .005, top[2]), .009, 8)
K.lathe('steel', [(.040, .086), (.100, .086), (.100, .091), (.040, .091)], *AX_R, seg=36)
K.tube('engine', [(.0885, .421, -.735), (.0885, .435, -.45), (.0885, .428, -.165)], .0075, 4, 2)
K.tube('engine', [(.0885, .221, -.725), (.0885, .275, -.45), (.0885, .325, -.165)], .0075, 4, 2)
K.plate('plastic', [(-.20, .455), (-.45, .468), (-.74, .452), (-.80, .425), (-.74, .432), (-.45, .448), (-.20, .436)], .078, .104, .003)
# gear lever, side stand
K.tube('steel', [(.12, .285, -.075), (.150, .275, .02), (.155, .285, .08)], .006, 6, 2)
K.rod('rubber', (.145, .285, .08), (.19, .285, .08), .008, 8)
K.tube('frame', [(.085, .235, -.05), (.125, .205, -.16), (.135, .185, -.31)], .010, 6, 2)

# tail: mudguard, lights, rack
K.plate('plastic', Q((628, 226), (700, 206), (770, 200), (800, 214), (802, 246), (784, 252), (815, 342), (796, 338), (752, 262), (690, 250), (640, 262)), -.066, .066, .012, 2)
K.fender('plastic', *AX_R, .362, 62, 150, .066, 12)
K.box('tail', (0, .795, -1.012), (.15, .072, .05), (math.radians(-14), 0, 0), .012, 2)
K.box('plastic', (0, .840, -.985), (.17, .02, .09), (math.radians(6), 0, 0), .006)
for s in LR:
    K.rod('plastic', (s * .05, .735, -.985), (s * .125, .735, -.985), .008, 8)
    K.blob('amber', (s * .148, .735, -.987), (.032, .021, .024), 2.6, 12, 6)
    rail = [(s * .115, .80, -.60), (s * .175, .875, -.645), (s * .232, .955, -.675), (s * .243, .985, -.72), (s * .243, .985, -1.07), (s * .225, .985, -1.13), (0, .985, -1.14)]
    K.tube('frame', rail, .0125, 8, 3)
    K.tube('frame', [(s * .115, .79, -.72), (s * .19, .885, -.72), (s * .232, .892, -.80), (s * .232, .892, -1.07), (s * .21, .892, -1.125), (0, .892, -1.135)], .0125, 8, 3)
    for z in (-.80, -1.05):
        K.rod('frame', (s * .232, .892, z), (s * .243, .985, z), .0095, 6)
for z in (-.74, -.86, -.98, -1.09):
    K.box('frame', (0, .889, z), (.46, .012, .03), bevel=.003)

# ---------------------------------------------------------------- steering
K.node('motorcycle_steering', HEAD)
fk = lambda t: (.275 + (1.015 - .275) * t, .705 + (.378 - .705) * t)  # fork line: (y, z)
for s in LR:
    P = lambda t, x=.082: (s * x, *fk(t))
    K.rod('steel', P(.40), P(1), .0165, 14)
    K.tube('cover', [P(0), P(.06), P(.40), P(.45)], [.020, .026, .026, .023], 14, 1)
    K.box('amber', (s * .110, fk(.24)[0], fk(.24)[1]), (.008, .05, .022), (math.radians(-24), 0, 0), .003)
    K.rod('steel', (s * .055, *AX_F), (s * .105, *AX_F), .013, 10)
for t, w in ((.72, .20), (.97, .21)):
    K.box('frame', (0, fk(t)[0], fk(t)[1] - .01), (w, .030, .07), (math.radians(24), 0, 0), .010, 2)
K.fender('livery', *AX_F, .360, 56, 120, .066, 12, uv=ORANGE)
K.fender('plastic', *AX_F, .357, 118, 188, .058, 9)
for s in LR:
    K.tube('cover', [(s * .060, .66, .60), (s * .072, .56, .60)], .006, 6, 1)
K.box('cover', (.088, .405, .605), (.035, .085, .05), (math.radians(-28), 0, 0), .008)  # caliper
K.tube('plastic', [(.09, .45, .60), (.10, .70, .53), (.09, .93, .42), (.16, 1.09, .33)], .0045, 5, 3)
# headlamp and cowl: faceted, wide at the brow and narrow at the chin
FACE = [(0, 1.0), (.62, .98), (1, .55), (.94, .05), (.55, -.85), (0, -1.0)]


def face(z, cy, hw, hh, rake=0.0):
    pts = [(x * hw, cy + y * hh, z - rake * y) for x, y in FACE]
    return pts + [(-x, y, z2) for x, y, z2 in reversed(pts[1:-1])]


K.rings('plastic', [face(.640, .885, .094, .082, .012), face(.605, .892, .112, .100, .012), face(.52, .905, .116, .108), face(.43, .92, .088, .085), face(.38, .93, .05, .05)])
K.rings('alu', [face(.640, .884, .080, .068, .012), face(.652, .884, .078, .066, .012)])
K.rings('lens', [face(.652, .884, .070, .058, .012), face(.658, .884, .062, .050, .012)])
K.tube('alu', [(0, .888, .650), (0, .888, .6615)], .036, 20, 1)
K.tube('lamp', [(0, .888, .655), (0, .888, .6635)], [.031, .027], 20, 1)
# visor
VIS = [(0, 1.0), (.55, .9), (1, 0), (0, 0)]
vis = lambda z, y0, y1, hw: [(x * hw, y0 + (y1 - y0) * y, z) for x, y in VIS[:3]] + [(-x * hw, y0 + (y1 - y0) * y, z) for x, y in reversed(VIS[1:3])]
K.rings('plastic', [vis(.612, .975, .985, .060), vis(.560, .985, 1.055, .092), vis(.500, .990, 1.128, .088), vis(.482, .995, 1.130, .080), vis(.430, 1.0, 1.05, .055)])
K.tube('steel', [(0, 1.083, .388), (0, 1.100, .377)], [.043, .041], 20, 1)
K.tube('dial', [(0, 1.0995, .3773), (0, 1.1015, .376)], .036, 20, 1)
K.box('plastic', (0, 1.065, .405), (.15, .055, .09), (math.radians(34), 0, 0), .014, 2)
for s in LR:
    K.rod('plastic', (s * .09, .905, .54), (s * .165, .905, .545), .008, 8)
    K.blob('amber', (s * .190, .905, .548), (.034, .024, .028), 2.6, 12, 6)
    # handlebar
    K.tube('frame', [(0, 1.030, .355), (s * .07, 1.035, .355), (s * .135, 1.085, .335), (s * .22, 1.108, .295), (s * .36, 1.100, .205)], .0115, 8, 4)
    a, b = (s * .235, 1.1073, .285), (s * .365, 1.0997, .202)
    K.rod('rubber', a, b, .0175, 12)
    K.rod('plastic', b, (s * .374, 1.099, .196), .020, 12)
    K.box('plastic', (s * .205, 1.110, .303), (.055, .045, .042), (0, s * math.radians(32), 0), .009, 2)
    K.tube('steel', [(s * .20, 1.106, .330), (s * .27, 1.100, .322), (s * .355, 1.092, .262)], [.007, .0065, .005], 6, 3)
    K.blob('steel', (s * .357, 1.092, .260), (.008, .008, .008), 2, 8, 5)
    # mirror
    K.tube('plastic', [(s * .195, 1.125, .315), (s * .205, 1.20, .335), (s * .250, 1.300, .292)], .006, 6, 3)
    K.blob('plastic', (s * .262, 1.312, .290), (.062, .042, .018), 2.7, 16, 7, rot=(0, s * -.12, 0))
    K.blob('glass', (s * .264, 1.312, .277), (.054, .035, .007), 2.7, 16, 5, rot=(0, s * -.12, 0))
K.box('cover', (-.165, 1.128, .322), (.05, .032, .04), bevel=.007)  # brake reservoir


# ---------------------------------------------------------------- wheels
def wheel(name, axle, hw, r, parent, disc):
    y, z = axle
    K.node(name, (0, y, z), parent)
    K.lathe('rubber', [(r - .078, -hw * .70), (r - .050, -hw * .98), (r - .022, -hw), (r - .006, -hw * .62), (r, 0), (r - .006, hw * .62), (r - .022, hw), (r - .050, hw * .98), (r - .078, hw * .70)], y, z, 44)
    for i in range(20):  # tread blocks
        for s in LR:
            a = 2 * math.pi * (i + (.5 if s < 0 else 0)) / 20
            rr = r - .0068
            K.box('rubber', (s * hw * .32, y + rr * math.sin(a), z + rr * math.cos(a)), (hw * .46, .009, .034), (-a + math.pi / 2, 0, 0), .0)
    rim = r - .078
    K.lathe('cover', [(rim + .012, -hw * .74), (rim + .012, hw * .74), (rim - .006, hw * .74), (rim - .020, hw * .45), (rim - .020, -hw * .45), (rim - .006, -hw * .74)], y, z, 48)
    for s in LR:
        K.lathe('teal', [(rim + .009, s * hw * .74), (rim + .004, s * (hw * .742 + .002)), (rim - .001, s * hw * .74)], y, z, 48)
    K.tube('cover', [(-.052, y, z), (-.040, y, z), (.040, y, z), (.052, y, z)], [.036, .044, .044, .036], 20, 1)
    for i in range(6):  # split alloy spokes
        a = 2 * math.pi * i / 6 + .2
        for da in (-.13, .13):
            p0 = (0, y + .036 * math.sin(a + da * 2), z + .036 * math.cos(a + da * 2))
            p1 = (0, y + (rim - .012) * math.sin(a + da), z + (rim - .012) * math.cos(a + da))
            m = [(u + v) / 2 for u, v in zip(p0, p1)]
            ln = math.dist(p0, p1)
            K.box('cover', m, (.026, .015, ln), (-math.atan2(p1[1] - p0[1], p1[2] - p0[2]), 0, 0), .004)
    if disc:
        K.lathe('steel', [(.082, .056), (.122, .056), (.122, .060), (.082, .060)], y, z, 40)
        K.lathe('cover', [(.030, .050), (.086, .055), (.086, .059), (.030, .058)], y, z, 24)
        for i in range(20):
            a = 2 * math.pi * i / 20
            rr = .094 if i % 2 else .110
            K.rod('plastic', (.0597, y + rr * math.sin(a), z + rr * math.cos(a)), (.0606, y + rr * math.sin(a), z + rr * math.cos(a)), .0045, 6)
    else:
        K.tube('alu', [(-.060, y, z), (-.030, y, z)], [.070, .078], 24, 1)


wheel('motorcycle_wheel_front', AX_F, .046, .32, 'motorcycle_steering', True)
wheel('motorcycle_wheel_rear', AX_R, .056, .32, None, False)

# ---------------------------------------------------------------- delivery box
BX, BY, BZ = .215, (.900, 1.255), (-1.105, -.675)
yc, zc, h, dp = sum(BY) / 2, sum(BZ) / 2, BY[1] - BY[0], BZ[1] - BZ[0]
K.node('delivery_box', (0, yc, zc))
K.box('fabric', (0, yc, zc), (BX * 2, h, dp), bevel=.016, seg=2)
lid = BY[1] - .085
K.box('strap', (0, lid, zc), (BX * 2 + .007, .013, dp + .007), bevel=.003)
K.box('reflect', (0, lid + .036, zc), (BX * 2 + .004, .030, dp + .004), bevel=.002)
for s in LR:
    for z in BZ:
        K.rod('strap', (s * (BX - .004), BY[0] + .012, z + (.004 if z == BZ[0] else -.004)), (s * (BX - .004), BY[1] - .012, z + (.004 if z == BZ[0] else -.004)), .0075, 6)
        K.rod('strap', (-BX + .012, BY[1] - .005, z + (.004 if z == BZ[0] else -.004)), (BX - .012, BY[1] - .005, z + (.004 if z == BZ[0] else -.004)), .0065, 6)
    K.rod('strap', (s * (BX - .004), BY[1] - .005, BZ[0] + .012), (s * (BX - .004), BY[1] - .005, BZ[1] - .012), .0065, 6)
    for z in (zc - .115, zc + .115):
        K.box('strap', (s * (BX + .002), (BY[0] + lid) / 2, z), (.007, lid - BY[0], .028), bevel=.001)
        K.box('plastic', (s * (BX + .007), yc - .005, z), (.014, .048, .040), bevel=.004)
for x in (-.115, .115):
    K.box('strap', (x, (BY[0] + lid) / 2, BZ[0] - .002), (.028, lid - BY[0], .007), bevel=.001)
    K.box('plastic', (x, yc - .005, BZ[0] - .007), (.040, .048, .014), bevel=.004)

# ---------------------------------------------------------------- output
objs = K.build(os.path.join(OUT, 'bike_livery.png'))
root = bpy.data.objects.new('kr_hero_bike', None)
bpy.context.scene.collection.objects.link(root)
for o in objs.values():
    if not o.parent:
        o.parent = root
tris = {n: sum(len(p.vertices) - 2 for p in o.data.polygons) for n, o in objs.items()}
print('TRIS', sum(tris.values()), tris)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'kr_hero_bike.glb'), export_format='GLB', export_yup=True, export_cameras=False, export_lights=False)
if '--render' in args:
    # Blender space: x left, -y forward, z up
    studio(objs, OUT, [
        ('bike_side', (6.2, .16, .72), (0, .16, .66), 78),
        ('bike_front34', (2.6, -3.7, 1.35), (0, .15, .62), 58),
        ('bike_rear34', (-2.5, 3.9, 1.45), (0, .15, .62), 58),
        ('bike_close', (1.7, -.9, 1.45), (0, .15, .80), 52),
    ])
