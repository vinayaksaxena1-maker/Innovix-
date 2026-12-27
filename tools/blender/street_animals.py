"""Zebu cow and street dog. blender --background --factory-startup --python street_animals.py -- <out> [--render]
Soft shapes are built from tubes and blobs, fused with a voxel remesh and reduced; horns, hooves and eyes stay sharp.
Nodes: body, head, tail, leg_fl, leg_fr, leg_bl, leg_br, and for the cow legs_sit (hidden while it stands). Origins on the joints."""
import math
import os
import sys
import bmesh
import bpy
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Kit, save_asset, studio  # noqa: E402
from street_palette import STREET  # noqa: E402
from variants import palette  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:]
OUT = os.path.abspath(args[0])
bpy.ops.wm.read_factory_settings(use_empty=True)
LR = ((1, 'l'), (-1, 'r'))


def fuse(K, draw, voxel, tris, colour, smooth=6, seam=None):
    """draw(kit) adds overlapping shapes; they come back as one smooth skin in K's current node."""
    T = Kit(STREET)
    T.node('x')
    draw(T)
    V, F, _ = T.parts[('x', 'palette')]
    me = bpy.data.meshes.new('f')
    me.from_pydata([tuple(v) for v in V], [], F)
    o = bpy.data.objects.new('f', me)
    bpy.context.scene.collection.objects.link(o)
    m = o.modifiers.new('r', 'REMESH')
    m.mode, m.voxel_size = 'VOXEL', voxel
    m = o.modifiers.new('s', 'SMOOTH')
    m.factor, m.iterations = .5, smooth
    n = len(o.evaluated_get(bpy.context.evaluated_depsgraph_get()).data.polygons) * 2
    m = o.modifiers.new('d', 'DECIMATE')
    m.ratio = min(1, tris / n)
    ev = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    bm = bmesh.new()
    bm.from_mesh(ev)
    if seam:  # clean edge between two colours
        bmesh.ops.bisect_plane(bm, geom=list(bm.verts) + list(bm.edges) + list(bm.faces), plane_co=(0, seam, 0), plane_no=(0, 1, 0), dist=.001)
    P = [v.co.copy() for v in bm.verts]
    bm.verts.index_update()
    groups = {}
    for f in bm.faces:
        groups.setdefault(colour(f.calc_center_median()), []).append([v.index for v in f.verts])
    bm.free()
    # written straight into the kit so the whole skin shares vertices and shades smoothly across colours
    PV, PF, PU = K.parts.setdefault((K.cur, 'palette'), ([], [], []))
    base = len(PV)
    PV.extend(tuple(p) for p in P)
    for mat, fs in groups.items():
        u = (K.cells[mat] + .5) / len(K.cells)
        for f in fs:
            PF.append([base + i for i in f])
            PU.extend([(u, .5)] * len(f))
    bpy.data.objects.remove(o)


def limb(T, pts, r, seg=10):
    T.tube('white', pts, r, seg, 3)


# ================================================================ cow: 1.45 m at the hump, 2.1 m long
def cow(v=0, export=True):
    K = Kit(palette('animal_gaay', v))
    spot = lambda c: math.sin(c.x * 5.1 + 1.3) + math.sin(c.z * 4.3 + c.x * 2 + .6) + math.sin(c.y * 6.1 - c.z * 2.2) > .95
    coat = lambda c: 'tint_2' if c.y < .60 and abs(c.x) < .17 else 'tint_3' if spot(c) else 'tint_1'
    K.node('body')

    def torso(T):
        T.loft('white', [(-.80, 1.06, .84, .10, 2.2), (-.72, 1.20, .66, .20, 2.3), (-.50, 1.25, .60, .265, 2.4), (-.10, 1.20, .52, .285, 2.3), (.28, 1.22, .54, .245, 2.3), (.52, 1.22, .62, .19, 2.2), (.64, 1.14, .74, .12, 2)], 20, 3)
        T.blob('white', (0, 1.22, .30), (.120, .22, .25), n=14, m=10, rot=(-.30, 0, 0))  # hump
        T.tube('white', [(0, .98, .42), (0, 1.09, .66), (0, 1.24, .84), (0, 1.30, .92)], [.235, .165, .125, .105], 14, 3)  # neck
        for s, _ in LR:
            T.blob('white', (s * .165, .98, -.56), (.120, .27, .20), n=12, m=9)  # haunch
            T.blob('white', (s * .150, .86, .38), (.090, .24, .15), n=12, m=9)
            T.blob('white', (s * .150, 1.20, -.62), (.055, .05, .08), n=8, m=6)  # hip bone
        T.rings('white', [[(x, y, z) for x in (-.022, .022) for y, z in (q if x < 0 else q[::-1])] for q in
                          ([(1.14, .90), (1.24, .80)], [(.92, .87), (1.15, .66)], [(.72, .72), (1.0, .50)], [(.60, .50), (.80, .34)], [(.56, .28), (.72, .18)])])  # dewlap
    fuse(K, torso, .026, 830, coat)
    K.node('head', (0, 1.27, .88), 'body')

    def skull(T):
        T.tube('white', [(0, 1.31, .86), (0, 1.29, .98), (0, 1.17, 1.12), (0, 1.07, 1.225), (0, 1.045, 1.26)], [.100, .118, .090, .074, .058], 14, 3)
        T.blob('white', (0, 1.375, .93), (.085, .055, .055), n=10, m=7)
        T.blob('white', (0, 1.055, 1.235), (.080, .058, .062), n=12, m=8)
        for s, _ in LR:
            T.blob('white', (s * .082, 1.265, 1.005), (.030, .035, .045), n=8, m=6)
    fuse(K, skull, .016, 370, lambda c: 'tint_2' if c.y < 1.105 and c.z > 1.13 else 'tint_3' if c.z < .98 and spot(c) else 'tint_1', 4)
    K.blob('hoof', (0, 1.075, 1.290), (.052, .032, .020), n=9, m=5)
    for s, _ in LR:
        K.blob('hair', (s * .104, 1.268, 1.022), (.014, .020, .023), n=7, m=5)
        K.blob('hair', (s * .034, 1.085, 1.296), (.010, .013, .012), n=5, m=4)
        K.tube('horn', [(s * .062, 1.390, .925), (s * .115, 1.445, .930), (s * .150, 1.535, .945), (s * .125, 1.625, .975)], [.028, .025, .018, .005], 7, 2)
        K.tube('hoof', [(s * .1245, 1.614, .972), (s * .115, 1.645, .982)], [.007, .002], 5, 1)
        # drooping ear
        a = [(s * .092, 1.335, .905), (s * .160, 1.345, .890), (s * .235, 1.270, .885), (s * .262, 1.195, .890), (s * .205, 1.205, .895), (s * .125, 1.270, .905)]
        K.emit('tint_1', a + [(x, y, z - .022) for x, y, z in a], [range(6), range(6, 12)] + [(i, (i + 1) % 6, (i + 1) % 6 + 6, i + 6) for i in range(6)])
        K.emit('pink' if v == 0 else 'tint_2', [(x * .97 + s * .005, y - .002, z + .004) for x, y, z in a[1:5]], [range(4)])
    K.tube('orange', [(.17 * math.cos(t), 1.185 - .10 * math.sin(t), .76 + .085 * math.sin(t)) for t in [k * math.pi / 7 for k in range(15)]], .014, 5, 1)  # garland
    K.turn('gold_dark', [(.040, -.05), (.034, .0), (.015, .035)], (0, 1.055, .880), 9)

    def leg(T, x, z, back, w=0):
        if back:
            limb(T, [(x * .95, .95, z + .04), (x, .72, z + .03), (x * 1.02, .50, z - .055), (x, .30, z - .045), (x, .08, z - .010)], [.120, .092, .056, .042, .048])
        else:
            limb(T, [(x * .95, .90, z), (x, .66, z + .01), (x, .43, z + .005), (x, .25, z - .005), (x, .08, z + .012)], [.095, .072, .054, .040, .047])
    for s, side in LR:
        for back, z, n in ((0, .40, 'f'), (1, -.60, 'b')):
            x = s * .155
            K.node(f'leg_{n}{side}', (x, .84, z), 'body')
            fuse(K, lambda T: leg(T, x, z, back), .018, 190, lambda c: 'tint_2' if c.y < .30 else 'tint_1', 3, .30)
            zz = z + (.012 if not back else -.010)
            K.turn('hoof', [(.062, 0), (.058, .03), (.049, .085)], (x, 0, zz + .010), 8)
    K.node('tail', (0, 1.12, -.79), 'body')
    K.tube('tint_1', [(0, 1.13, -.76), (0, 1.06, -.86), (0, .80, -.89), (0, .56, -.87)], [.034, .024, .016, .013], 7, 2)
    K.tube('hair', [(0, .58, -.87), (0, .46, -.868), (0, .33, -.86)], [.016, .034, .005], 7, 2)
    # lying down: body drops by 0.50 m, these replace the four legs (drawn in the lowered body's space)
    K.node('legs_sit', (0, 0, 0), 'body')

    def folded(T):
        d = .50
        for s, _ in LR:
            limb(T, [(s * .17, .80, .40), (s * .20, d + .12, .58), (s * .20, d + .065, .74), (s * .19, d + .055, .62), (s * .15, d + .05, .42)], [.085, .070, .052, .042, .040])
            limb(T, [(s * .20, .86, -.50), (s * .29, d + .20, -.28), (s * .31, d + .10, -.10), (s * .30, d + .060, -.26), (s * .27, d + .050, -.52)], [.120, .110, .070, .045, .040])
    fuse(K, folded, .022, 380, lambda c: 'tint_2' if c.y < .60 else 'tint_1', 3)
    for s, _ in LR:
        K.blob('hoof', (s * .15, .55, .37), (.040, .040, .055), n=7, m=5)
        K.blob('hoof', (s * .27, .55, -.57), (.040, .040, .055), n=7, m=5)
    return finish(K, 'animal_gaay', 4000, export)


# ================================================================ dog: 0.72 m at the ears, 1.0 m long
def dog(v=0, export=True):
    K = Kit(palette('animal_kutta', v))
    patch = lambda c: math.sin(c.z * 11 + 1.0) + math.sin(c.x * 9 + c.y * 7) > .75
    coat = lambda c: 'tint_2' if c.y < .345 or (c.z > .24 and c.y < .47) else 'tint_3' if patch(c) else 'tint_1'
    K.node('body')

    def torso(T):
        T.loft('white', [(-.33, .50, .42, .040, 2), (-.27, .545, .355, .080, 2.2), (-.10, .540, .345, .082, 2.2), (.08, .555, .290, .098, 2.2), (.22, .565, .295, .090, 2.2), (.31, .520, .375, .050, 2)], 16, 3)
        T.tube('white', [(0, .46, .20), (0, .56, .30), (0, .645, .36)], [.095, .066, .056], 12, 3)
        for s, _ in LR:
            T.blob('white', (s * .062, .43, -.23), (.045, .115, .085), n=10, m=8)
            T.blob('white', (s * .066, .42, .20), (.036, .105, .060), n=10, m=8)
    fuse(K, torso, .0125, 640, coat, 4)
    K.tube('red', [(.062 * math.cos(t), .585 + .018 * math.sin(t), .315 - .055 * math.sin(t) * .8 + .012) for t in [k * math.pi / 5 for k in range(11)]], .011, 5, 1)  # collar
    K.node('head', (0, .635, .355), 'body')

    def skull(T):
        T.blob('white', (0, .680, .395), (.068, .064, .078), n=12, m=9)
        T.tube('white', [(0, .670, .43), (0, .655, .50), (0, .648, .555)], [.050, .036, .028], 10, 2)
        T.tube('white', [(0, .640, .43), (0, .628, .50), (0, .628, .535)], [.036, .024, .018], 8, 2)
    fuse(K, skull, .0085, 300, lambda c: 'tint_2' if c.z > .485 or c.y < .640 else 'tint_1', 3)
    K.blob('hair', (0, .662, .574), (.017, .013, .012), n=8, m=5)
    K.blob('pink', (0, .622, .540), (.012, .005, .022), n=6, m=3)
    for s, _ in LR:
        K.blob('hair', (s * .038, .698, .457), (.0105, .0125, .010), n=7, m=5)
        # pricked ears, tips folding forward
        K.emit('tint_3', [(s * .020, .725, .385), (s * .064, .705, .375), (s * .045, .715, .415), (s * .060, .806, .388), (s * .063, .803, .394)], [(0, 1, 3), (0, 3, 2), (1, 2, 4), (1, 4, 3), (2, 3, 4), (0, 2, 1)])

    def leg(T, x, z, back):
        if back:
            limb(T, [(x, .44, z + .02), (x * 1.08, .32, z + .035), (x * 1.08, .185, z - .050), (x * 1.05, .10, z - .035), (x * 1.05, .025, z - .022)], [.062, .046, .023, .019, .021], 8)
        else:
            limb(T, [(x, .42, z), (x, .30, z - .012), (x, .17, z), (x, .025, z + .004)], [.046, .033, .023, .020], 8)
        T.blob('white', (x * (1.05 if back else 1), .020, z + (.004 if back else .024)), (.026, .021, .040), n=8, m=6)
    for s, side in LR:
        for back, z, n in ((0, .205, 'f'), (1, -.235, 'b')):
            x = s * .066
            K.node(f'leg_{n}{side}', (x, .40, z), 'body')
            fuse(K, lambda T: leg(T, x, z, back), .0095, 190, lambda c: 'tint_2' if c.y < .14 else 'tint_1', 2, .14)
    K.node('tail', (0, .495, -.31), 'body')
    K.tube('tint_1', [(0, .485, -.29), (0, .56, -.37), (0, .66, -.375), (0, .715, -.31), (0, .690, -.26)], [.024, .025, .025, .020, .006], 7, 2)
    return finish(K, 'animal_kutta', 2500, export)


def finish(K, name, limit, export):
    objs = K.build(sharp=70)
    if export:
        return save_asset(list(objs.values()), name, OUT, limit), objs
    root = bpy.data.objects.new('v', None)
    bpy.context.scene.collection.objects.link(root)
    objs['body'].parent = root
    return root, objs


def pose(objs, a, legs=('fl', 'fr', 'bl', 'br'), signs=(1, -1, -1, 1)):
    for n, k in zip(legs, signs):
        objs['leg_' + n].rotation_euler.x = math.radians(a * k)


A, B = cow(), dog()
if '--render' in args:
    for i, make in enumerate((cow, dog)):
        first = (A, B)[i]
        for v in range(4):
            root, objs = first if v == 0 else make(v, False)
            root.location = ((v - 1.5) * (1.75 if i == 0 else .75) + i * 20, 0, 0)
            root.rotation_euler.z = math.radians((60, 70, -60, 70)[v])
            if i == 0:
                sit = v == 3
                objs['legs_sit'].hide_render = not sit
                for n in ('fl', 'fr', 'bl', 'br'):
                    objs['leg_' + n].hide_render = sit
                if sit:
                    objs['body'].location.z = -.50
                elif v:
                    pose(objs, 16)
            elif v in (1, 2):  # run
                pose(objs, 34, signs=(1, .75, -1, -.75))
                objs['body'].rotation_euler.x = math.radians(3)
    V = [('ani_cow', (0, -7.2, 1.9), (0, 0, .70), 40), ('ani_dog', (20, -3.2, .95), (20, 0, .34), 42), ('ani_cowback', (-2.2, 6.0, 1.9), (0, 0, .7), 42), ('ani_face', (.35, -2.6, 1.45), (-1.2, -.35, 1.15), 48)]
    pick = [a[8:] for a in args if a.startswith('--views=')]
    studio(None, OUT, [q for q in V if not pick or q[0][4:] in pick[0]], res=(1100, 560), samples=10, sun=2.5)
