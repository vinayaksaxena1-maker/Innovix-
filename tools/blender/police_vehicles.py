"""Police jeep and police bike. blender --background --factory-startup --python police_vehicles.py -- <out> <jeep|bike> [--render]
Needs <out>/police_livery.png (python police_livery.py <out>/police_livery.png). Game space: +X left, +Y up, +Z forward."""
import math
import os
import sys
import bpy
import bmesh
from mathutils import Matrix, Vector
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import kit  # noqa: E402
from kit import Kit, save_asset, studio  # noqa: E402
from police_livery import uv as decal_uv  # noqa: E402
from street_palette import STREET  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:]
OUT, WHAT = os.path.abspath(args[0]), args[1]
LIVERY = f'{OUT}/police_livery.png'
LR = (1, -1)
LOOK = ('kr_police', .38, .3)


def arch(cz, cy, r, a0, a1, n=12):
    return [(cz + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)), cy + r * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]


def rounded(poly, r, n=3):
    out = []
    for i, p in enumerate(poly):
        p, a, b = Vector(p), Vector(poly[i - 1]), Vector(poly[(i + 1) % len(poly)])
        q = min(r, (a - p).length * .45, (b - p).length * .45)
        s, e = p + (a - p).normalized() * q, p + (b - p).normalized() * q
        out += [tuple(s.lerp(p, t).lerp(p.lerp(e, t), t)) for t in (k / n for k in range(n + 1))]
    return out


def slab(K, mat, pts, off, bevel=0, seg=2, cuts=(), uv=None):
    """Polygon of 3D points extruded by `off`; cuts: (axis, value) loops that let the surface bend."""
    bm = bmesh.new()
    a = [bm.verts.new(p) for p in pts]
    b = [bm.verts.new(Vector(p) + Vector(off)) for p in pts]
    n = len(a)
    bm.faces.new(a)
    bm.faces.new(b)
    for i in range(n):
        bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if bevel:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=seg, affect='EDGES', profile=.5, clamp_overlap=True)
    for ax, val in cuts:
        no = [0, 0, 0]
        no[ax] = 1
        co = [v * val for v in no]
        bmesh.ops.bisect_plane(bm, geom=list(bm.verts) + list(bm.edges) + list(bm.faces), plane_co=co, plane_no=no, dist=.0005)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    if uv:
        old, K.livery_uv = K.livery_uv, uv
    K._take(mat, bm)
    if uv:
        K.livery_uv = old


def lamp(K, mat, c, r, depth=.03, rim='steel', n=14):
    """Round lamp facing +Z, or -Z when depth is negative."""
    x, y, z = c
    K.tube(rim, [(x, y, z), (x, y, z + depth)], r * 1.16, n, 1)
    K.tube(mat, [(x, y, z), (x, y, z + depth * 1.12), (x, y, z + depth * 1.4)], [r, r, r * .55], n, 1)


# ================================================================ jeep: 4.2 m long, 1.8 m wide, 2.0 m high with the light bar
def jeep():
    K = Kit(STREET)
    HW, HG = .87, .84
    RW, ZF, ZR, XW = .375, 1.33, -1.30, .755
    sm = lambda a, b, t: (lambda q: q * q * (3 - 2 * q))(min(max((t - a) / (b - a), 0), 1))

    class Warp:  # crown, tumblehome and a rounded nose for everything fixed to the body
        def __matmul__(self, p):
            x, y, z = p
            w = 1 - .17 * max(y - 1.16, 0) / .66 - .035 * (max(.84 - y, 0) / .4) ** 2 - .03 * (max(y - .90, 0) / .28) ** 2 * (y < 1.17) - .03 * (y >= 1.17)
            w *= 1 - .085 * sm(1.15, 2.1, z) - .05 * sm(-1.45, -2.1, z)
            u = min(abs(x) / HW, 1.05) ** 2
            glass = sm(1.12, 1.24, y)
            z -= u * (.13 * sm(1.25, 2.0, z) + .09 * glass * sm(-.2, .5, z)) - u * .05 * sm(-1.5, -2.0, z)
            y -= u * (.035 * sm(.95, 1.08, y) * sm(.85, 1.2, z) + .035 * sm(1.66, 1.80, y))
            return Vector((x * w, y, z))
    side = lambda poly, x0, s=1: [(s * x0, y, z) for z, y in poly]
    XC = [(0, v) for v in (-.60, -.30, 0, .30, .60)]
    ZC = [(2, v) for v in (-1.7, -.85, 0, .85, 1.2, 1.5, 1.78)]
    YC = [(1, v) for v in (.66, .84, 1.02)]

    def panel(mat, poly, lift, x=HW, depth=.012, bevel=0, cuts=(), uv=None, sides=LR):
        for s in sides:
            slab(K, mat, side(poly, x - depth, s), (s * (depth + lift), 0, 0), bevel, 1, cuts, uv)

    K.node('body')
    K.M = Warp()
    # lower body in one piece, wheel arches cut into it
    RA, YA, YS = .475, .40, .44
    a = math.degrees(math.asin((YS - YA) / RA))
    low = [(-1.98, YS), *arch(ZR, YA, RA, 180 - a, a, 10), *arch(ZF, YA, RA, 180 - a, a, 10), (1.94, YS), (2.0, .60), (2.0, .97), (1.93, 1.055), (1.62, 1.105), (.98, 1.165), (.80, 1.18), (-1.96, 1.18), (-2.03, 1.08), (-2.04, .60)]
    slab(K, 'white', side(low, -HW), (2 * HW, 0, 0), .024, 1, XC + ZC + YC)
    # cabin
    cab = [(.96, 1.15), (.44, 1.70), (.32, 1.78), (.10, 1.815), (-1.60, 1.825), (-1.80, 1.78), (-1.89, 1.68), (-1.97, 1.15)]
    slab(K, 'white', side(cab, -HG), (2 * HG, 0, 0), .035, 2, XC + [(2, v) for v in (-1.2, -.5, .1)] + [(1, 1.24), (1, 1.45)])
    for x in (-.52, -.26, 0, .26, .52):  # pressed ribs along the roof
        slab(K, 'white', [(x - .035, 1.80, -1.62), (x + .035, 1.80, -1.62), (x + .035, 1.80, -.34), (x - .035, 1.80, -.34)], (0, .036, 0), .010, 1, [(2, -1)])
    # side glass, seams, handles
    for poly in ([(.70, 1.255), (.36, 1.655), (.045, 1.675), (.045, 1.255)], [(-.045, 1.255), (-.045, 1.675), (-.80, 1.675), (-.80, 1.255)], [(-.90, 1.255), (-.90, 1.675), (-1.66, 1.665), (-1.77, 1.26)]):
        c = [sum(p[i] for p in poly) / 4 for i in (0, 1)]
        grow = [tuple(p[i] + math.copysign(.020, p[i] - c[i]) for i in (0, 1)) for p in poly]
        panel('black', rounded(grow, .06), .008, HG, .024, cuts=[(1, 1.45)])
        panel('glass', rounded(poly, .05), .013, HG, .024, cuts=[(1, 1.45)])
    for z in (.86, 0, -.845):
        panel('shade', [(z - .005, .53), (z + .005, .53), (z + .004, 1.175), (z - .004, 1.165)], .0065, cuts=YC)
    L0, L1, Y0, Y1 = .835, -.815, .555, 1.022
    for s in LR:
        slab(K, 'livery', side([(L1, Y0), (L0, Y0), (L0, Y1), (L1, Y1)], HW - .01, s), (s * .0125, 0, 0), 0, 1, YC + [(2, v) for v in (-.4, 0, .4)],
             uv=lambda x, y, z, s=s: decal_uv('side', (L0 - z if s > 0 else z - L1) / (L0 - L1), (y - Y0) / (Y1 - Y0)))
        for z in (.12, -.73):
            slab(K, 'black', side(rounded([(z, 1.085), (z + .15, 1.085), (z + .15, 1.125), (z, 1.125)], .015, 1), HW - .01, s), (s * .034, 0, 0))
        # black flares, sill and step
        for z in (ZF, ZR):
            slab(K, 'iron', side(arch(z, YA, RA + .055, 175, 5, 10) + arch(z, YA, RA - .012, 5, 175, 10), HW - .10, s), (s * .135, 0, 0))
        slab(K, 'iron', side([(ZR + .50, .40), (ZF - .50, .40), (ZF - .50, .52), (ZR + .50, .52)], HW - .10, s), (s * .115, 0, 0), .012, 1)
        # mirrors
        K.tube('black', [(s * .82, 1.20, .74), (s * .93, 1.25, .76), (s * 1.0, 1.27, .755)], .018, 6, 1)
        slab(K, 'black', [(s * (1.03 + .10 * u), 1.32 + .085 * v, .72) for u, v in rounded([(-1, -1), (1, -1), (.9, 1), (-1, 1)], .5, 2)], (0, 0, .075), .018, 1)
        slab(K, 'glass_blue', [(s * (1.03 + .082 * u), 1.32 + .068 * v, .714) for u, v in rounded([(-1, -1), (1, -1), (.9, 1), (-1, 1)], .5, 2)], (0, 0, .01))
        K.blob('amber', (s * (HW + .006), .97, 1.02), (.010, .020, .040), 3, 8, 5)
    # screens
    ws = lambda x, y, d=0: (x, y, .96 - (y - 1.15) * .945 + d)
    WS = [(-.75, 1.235), (.75, 1.235), (.735, 1.665), (-.735, 1.665)]
    nrm = Vector((0, .69, .73))
    SX = XC + [(1, 1.45)]
    slab(K, 'black', [ws(x, y) for x, y in rounded([(x * 1.03, y + (.018 if y > 1.4 else -.022)) for x, y in WS], .08)], nrm * .008, cuts=SX)
    slab(K, 'glass', [ws(x, y) for x, y in rounded(WS, .07)], nrm * .014, cuts=SX)
    for x in (-.42, .16):
        p = [Vector(ws(x + dx, y)) + nrm * .024 for dx, y in ((.0, 1.18), (.12, 1.24), (.44, 1.30))]
        K.tube('black', p, .008, 5, 1)
    rz = lambda y: -1.97 + (y - 1.15) * .15
    RS = [(-.62, 1.26), (.62, 1.26), (.60, 1.64), (-.60, 1.64)]
    slab(K, 'black', [(x * 1.03, y + math.copysign(.02, y - 1.4), rz(y)) for x, y in rounded(RS, .07)], (0, 0, -.010), cuts=XC)
    slab(K, 'glass', [(x, y, rz(y)) for x, y in rounded(RS, .06)], (0, 0, -.016), cuts=XC)
    # bonnet: raised middle, seam and lettering
    hy = lambda z: 1.105 + (1.62 - z) * .0937
    HD = lambda x0, x1, z0, z1, up: [(x, hy(z) + up, z) for x, z in rounded([(-x0, z0), (x0, z0), (x1, z1), (-x1, z1)], .07)]
    slab(K, 'white', HD(.60, .50, 1.04, 1.66, -.03), (0, .052, 0), .014, 1, XC + [(2, 1.3)])
    HU = lambda x, y, z: decal_uv('hood', (x + .42) / .84, (1.62 - z) / .36)
    slab(K, 'livery', [(x, hy(z) + .012, z) for x, z in ((-.42, 1.26), (.42, 1.26), (.42, 1.62), (-.42, 1.62))], (0, .012, 0), 0, 1, XC, HU)
    # own face: broad three-bar grille between square lamps
    GR = rounded([(-.40, .735), (.40, .735), (.43, .965), (-.43, .965)], .04)
    slab(K, 'steel', [(x * 1.045, .85 + (y - .85) * 1.14, 1.985) for x, y in GR], (0, 0, .028), .008, 1, XC)
    slab(K, 'black', [(x, y, 1.99) for x, y in GR], (0, 0, .030), 0, 1, XC)
    for y in (.785, .85, .915):
        slab(K, 'shutter', [(-.40, y - .014, 2.0), (.40, y - .014, 2.0), (.405, y + .014, 2.0), (-.405, y + .014, 2.0)], (0, 0, .034), 0, 1, XC)
    for s in LR:
        LP = rounded([(s * .47, .745), (s * .80, .765), (s * .81, .935), (s * .47, .965)], .045)
        slab(K, 'black', [(x, y, 1.97) for x, y in LP], (0, 0, .045), .008, 1, XC)
        slab(K, 'steel', [(s * .64 + (x - s * .64) * .90, .853 + (y - .853) * .86, 1.98) for x, y in LP], (0, 0, .046), 0, 1, XC)
        lamp(K, 'glow', (s * .565, .853, 2.012), .070, .030, 'black', 14)
        lamp(K, 'paper', (s * .712, .853, 2.012), .056, .030, 'black', 12)
    # bumpers
    for poly in ([(1.72, .36), (2.06, .37), (2.13, .45), (2.13, .62), (2.06, .69), (1.88, .70), (1.84, .60)], [(-1.77, .40), (-2.06, .40), (-2.12, .46), (-2.12, .60), (-2.05, .66), (-1.92, .66), (-1.80, .56)]):
        slab(K, 'iron', side(poly, -HW - .012), (2 * HW + .024, 0, 0), .022, 1, XC)
    slab(K, 'black', [(x, y, 2.10) for x, y in rounded([(-.34, .41), (.34, .41), (.38, .50), (-.38, .50)], .03)], (0, 0, .035), 0, 1, XC)
    slab(K, 'livery', [(x, y, 2.12) for x, y in ((-.20, .545), (.20, .545), (.20, .645), (-.20, .645))], (0, 0, .020), 0, 1, (), lambda x, y, z: decal_uv('plate', (x + .20) / .40, (y - .545) / .10))
    for s in LR:
        lamp(K, 'paper', (s * .60, .53, 2.115), .045, .025, 'black', 12)
        TL = rounded([(s * .70, .78), (s * .845, .78), (s * .845, 1.13), (s * .72, 1.13)], .03)
        slab(K, 'red', [(x, y, -2.0) for x, y in TL], (0, 0, -.055), .010, 1)
        slab(K, 'amber', [(s * (.782 + .05 * u), .84 + .035 * v, -2.05) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))], (0, 0, -.012))
        slab(K, 'rubber', [(s * x, y, ZR - .50) for x, y in ((.62, .20), (.86, .20), (.86, .44), (.62, .44))], (0, 0, -.012))
        K.rod('black', (s * .62, 1.40, -1.93), (s * .62, 1.40, -1.95), .02, 6)
    slab(K, 'livery', [(x, y, -2.11) for x, y in ((.80, .485), (.44, .485), (.44, .575), (.80, .575))], (0, 0, -.018), 0, 1, (), lambda x, y, z: decal_uv('plate', (.80 - x) / .36, (y - .485) / .09))
    # tail door: seam, handle, lettering on the left, spare wheel
    K.box('shade', (-.655, .90, -2.045), (.008, .50, .006), bevel=0)
    K.box('shade', (.655, .90, -2.045), (.008, .50, .006), bevel=0)
    K.box('black', (.52, .99, -2.055), (.13, .035, .03), bevel=.008)
    K.M = None
    SY = .92
    K.rod('iron', (0, SY, -2.02), (0, SY, -2.10), .11, 10)
    K.M = Matrix.Translation((0, SY, -2.17)) @ Matrix.Rotation(math.radians(90), 4, 'Y')
    tyre(K, .325, .19, 18)
    K.M = None
    # underneath
    K.box('black', (0, .42, 0), (1.30, .16, 3.70), bevel=0)
    for z in (ZF, ZR):
        K.box('black', (0, .62, z), (1.22, .50, 1.02), bevel=0)
        K.rod('iron', (-.62, RW, z), (.62, RW, z), .05, 8)
    # light bar on the roof
    K.box('black', (0, 1.850, -.12), (1.06, .035, .20), bevel=.010)
    for s in LR:
        K.box('iron', (s * .44, 1.822, -.12), (.05, .05, .12), bevel=0)
    K.box('steel', (0, 1.905, -.12), (.26, .095, .20), bevel=.022, seg=2)
    K.tube('black', [(.50, 1.81, -1.45), (.50, 2.0, -1.50), (.50, 2.42, -1.70)], [.014, .007, .003], 5, 3)
    for s, n, m in ((-1, 'siren_red', 'signal_red'), (1, 'siren_blue', 'signal_blue')):
        K.node(n, (s * .33, 1.91, -.12))
        K.loft(m, [(-.225, 1.955, 1.865, .195, 5), (-.21, 1.965, 1.862, .200, 5), (-.03, 1.965, 1.862, .200, 5), (-.015, 1.955, 1.865, .195, 5)], 16, 1)
        for i in range(len(K.parts[(n, 'palette')][0])):
            x, y, z = K.parts[(n, 'palette')][0][i]
            K.parts[(n, 'palette')][0][i] = (x + s * .333, y, z)
    for n, x, z in (('wheel_fl', XW, ZF), ('wheel_fr', -XW, ZF), ('wheel_rl', XW, ZR), ('wheel_rr', -XW, ZR)):
        K.node(n, (x, RW, z))
        K.M = Matrix.Translation((x, RW, z)) @ (Matrix() if x > 0 else Matrix.Rotation(math.pi, 4, 'Y'))
        tyre(K, RW, .235, 20)
        K.M = None
    return save_asset(list(K.build(LIVERY, sharp=42, look=LOOK).values()), 'veh_police_jeep', OUT, 14000)


def tyre(K, r, w, seg):
    """Tyre and pressed steel rim at the origin, outer face towards +X."""
    h = w / 2
    K.lathe('rubber', [(r * .60, -h * .80), (r * .80, -h), (r * .95, -h * .92), (r, -h * .66), (r, h * .66), (r * .95, h * .92), (r * .80, h), (r * .60, h * .80)], 0, 0, seg)
    K.lathe('steel', [(r * .62, h * .84), (r * .53, h * .30), (r * .44, h * .42), (r * .26, h * .52), (r * .20, h * .72), (.004, h * .74), (.004, -h * .5), (r * .62, -h * .8)], 0, 0, seg)
    for i in range(8):
        a = 2 * math.pi * i / 8
        y, z = r * .405 * math.sin(a), r * .405 * math.cos(a)
        K.rod('black', (h * .42, y, z), (h * .475, y, z), r * .062, 5)
    for i in range(5):
        a = 2 * math.pi * i / 5
        y, z = r * .13 * math.sin(a), r * .13 * math.cos(a)
        K.rod('iron', (h * .72, y, z), (h * .80, y, z), r * .032, 4)


# ================================================================ bike: the hero bike's own script with a lighter kit and police colours
ALIAS = {'plastic': 'black', 'frame': 'iron', 'engine': 'iron', 'cover': 'iron', 'alu': 'steel', 'seat': 'black', 'stitch': 'blue', 'teal': 'blue',
         'lamp': 'glow', 'lens': 'paper', 'glass': 'glass_blue', 'tail': 'red', 'dial': 'glass', 'reflect': 'white'}


class LiteKit(Kit):
    """Same shapes with fewer sides; parts too small to see from the game camera are left out."""

    def __init__(self, palette, livery_uv=None):
        super().__init__(STREET, lambda x, y, z: decal_uv('tank', *livery_uv(x, y, z)))

    def _take(self, mat, bm, uv=None):
        mat = 'white' if mat == 'livery' and uv else ALIAS.get(mat, mat)
        super()._take(mat, bm, None)

    def tube(self, mat, points, r, seg=8, per=4, uv=None):
        big = r if isinstance(r, (int, float)) else max(r)
        if big > .0046:
            super().tube(mat, points, r, max(4 if big < .012 else 5, round(seg * (.62 if big < .05 else .75))), max(1, round(per * .6)), uv)

    def lathe(self, mat, profile, y, z, seg=40, x=0.0):
        super().lathe(mat, profile, y, z, round(seg * .62), x)

    def box(self, mat, c, size, rot=(0, 0, 0), bevel=0.004, seg=1, uv=None):
        if not (mat == 'rubber' and size[1] == .009):  # tread blocks
            super().box(mat, c, size, rot, bevel if min(size) > .03 else 0, 1, uv)

    def loft(self, mat, sections, n=20, per=3, uv=None):
        super().loft(mat, sections, max(10, round(n * .72)), max(1, per - 1), uv)

    def blob(self, mat, c, size, e=2.0, n=14, m=8, rot=(0, 0, 0)):
        super().blob(mat, c, size, e, 10, 6, rot)

    def fender(self, mat, y, z, R, a0, a1, hw, seg=12, uv=None, drop=0.028, t=0.004):
        super().fender(mat, y, z, R, a0, a1, hw, max(5, round(seg * .7)), uv, drop, t)


def bike():
    kit.Kit = LiteKit
    space = {'__file__': os.path.join(HERE, 'hero_bike.py'), '__name__': 'hero'}
    exec(open(space['__file__'], encoding='utf-8').read().split('# ---------------------------------------------------------------- delivery box')[0], space)
    kit.Kit = Kit
    K = space['K']
    big = lambda *a, **k: Kit.box(K, *a, **k)

    def blue(*a, **k):  # the blue of the lettering lives in the decal texture; the shared palette has no free cell
        old, K.livery_uv = K.livery_uv, lambda x, y, z: decal_uv('side', .5, .06)
        big('livery', *a, **k)
        K.livery_uv = old
    K.node('police_kit', (0, .80, -.80))
    for s in LR:  # hard cases on both sides
        big('white', (s * .285, .685, -.76), (.175, .36, .46), bevel=.035, seg=2)
        blue((s * .285, .872, -.76), (.182, .035, .466), bevel=.012)
        big('iron', (s * .19, .80, -.76), (.05, .03, .30), bevel=0)
        Z0, Z1, Y0, Y1 = -.955, -.565, .545, .825
        slab(K, 'livery', [(s * .365, y, z) for z, y in ((Z0, Y0), (Z1, Y0), (Z1, Y1), (Z0, Y1))], (s * .0092, 0, 0), 0, 1, (),
             lambda x, y, z, s=s: decal_uv('pannier', (Z1 - z if s > 0 else z - Z0) / (Z1 - Z0), (y - Y0) / (Y1 - Y0)))
        for z in (-.90, -.62):
            big('black', (s * .377, .862, z), (.012, .05, .03), bevel=0)
    big('white', (0, .985, -.93), (.30, .17, .27), bevel=.03, seg=2)  # radio box
    blue((0, 1.045, -.93), (.306, .022, .276), bevel=.004)
    K.rod('steel', (.10, 1.06, -1.02), (.10, 1.42, -1.03), .009, 6)
    K.rod('black', (.10, 1.41, -1.03), (.10, 1.435, -1.03), .034, 10)
    K.tube('black', [(-.11, 1.06, -1.02), (-.11, 1.30, -1.06), (-.11, 1.62, -1.16)], [.008, .005, .003], 6, 1)
    PL = lambda x, y, z: decal_uv('plate', (.14 - x) / .28, (y - .60) / .07)
    slab(K, 'livery', [(x, y, -1.035 - (.67 - y) * .1) for x, y in ((.14, .60), (-.14, .60), (-.14, .67), (.14, .67))], (0, 0, -.008), 0, 1, (), PL)
    big('black', (0, .69, -1.02), (.05, .10, .03), bevel=0)
    # tall screen on the steering head
    K.node('police_screen', (0, 1.05, .52), 'motorcycle_steering')
    n = Vector((0, .42, .9))
    rows = [[Vector((x * w, y, z - abs(x) ** 2 * .12)) for x in (-1, -.6, -.2, .2, .6, 1)] for w, y, z in ((.13, .985, .605), (.165, 1.05, .59), (.165, 1.13, .56), (.145, 1.20, .525), (.10, 1.235, .505))]
    pts = [p for r in rows for p in r]
    m = len(rows[0])
    f = [(i * m + j, i * m + j + 1, (i + 1) * m + j + 1, (i + 1) * m + j) for i in range(len(rows) - 1) for j in range(m - 1)]
    bmv = pts + [p - n * .006 for p in pts]
    k = len(pts)
    edge = [j for j in range(m)] + [i * m + m - 1 for i in range(1, len(rows))] + [(len(rows) - 1) * m + j for j in range(m - 2, -1, -1)] + [i * m for i in range(len(rows) - 2, 0, -1)]
    K.emit('dial', bmv, f + [tuple(k + q for q in x) for x in f] + [(edge[i], edge[(i + 1) % len(edge)], k + edge[(i + 1) % len(edge)], k + edge[i]) for i in range(len(edge))])
    blue((0, .995, .612), (.24, .035, .016), bevel=.004)
    # flashing lamps: a pair beside the headlamp and one on the pole
    for s, name, mat in ((-1, 'siren_red', 'signal_red'), (1, 'siren_blue', 'signal_blue')):
        K.node(name, (s * .175, .80, .56), 'motorcycle_steering')
        Kit.tube(K, 'black', [(s * .175, .80, .52), (s * .175, .80, .565)], .046, 12, 1)
        Kit.tube(K, mat, [(s * .175, .80, .56), (s * .175, .80, .585), (s * .175, .80, .60)], [.039, .037, .022], 12, 1)
        Kit.rod(K, 'black', (s * .08, .80, .53), (s * .175, .80, .53), .010, 5)
    K.node('siren_top', (.10, 1.46, -1.03), 'police_kit')
    Kit.tube(K, 'signal_blue', [(.10, 1.43, -1.03), (.10, 1.485, -1.03), (.10, 1.505, -1.03)], [.032, .030, .016], 12, 1)
    return save_asset(list(K.build(LIVERY, look=LOOK).values()), 'veh_police_bike', OUT, 14000)


if WHAT == 'jeep':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    jeep()
    V = [('pj_front', (3.6, -5.2, 1.9), (0, -.05, .92), 44), ('pj_rear', (-3.4, 5.4, 2.0), (0, .05, .92), 44), ('pj_side', (8.2, -.4, 1.2), (0, 0, .98), 56), ('pj_near', (1.5, -4.2, 1.35), (.1, -1.6, .95), 46)]
else:
    bike()
    V = [('pb_front', (2.2, -3.2, 1.45), (0, .15, .70), 50), ('pb_rear', (-2.2, 3.4, 1.55), (0, .18, .72), 50), ('pb_side', (5.6, .16, .85), (0, .16, .74), 62), ('pb_near', (1.2, -1.9, 1.35), (0, -.35, .95), 46)]
if '--render' in args:
    studio(None, OUT, V, res=(800, 560), samples=10, sun=2.2)
