"""Bablu, the hero rider, seated on the hero bike. Usage:
  blender --background --factory-startup --python npc_bablu.py -- <out dir> <base character .gltf> [--render]

Body proportions, face and rig come from Quaternius Universal Base Characters (CC0); the clothes, helmet
and shoes are built here from docs/design/kanpur-rush-rider-character-sheet.png.
Blender space: +X is his left, -Y is forward, +Z is up. Kit parts use game space (+Y up, +Z forward).
"""
import math
import os
import sys
import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from kit import Kit, studio  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:]
OUT, BASE = os.path.abspath(args[0]), args[1]
LR = ((1, 'l'), (-1, 'r'))
PALETTE = {
    'jacket': ('#F0660F', 0.74, 0.0, 0), 'cream': ('#F2E3C6', 0.8, 0.0, 0), 'knit': ('#1C1C1F', 0.9, 0.0, 0),
    'trouser': ('#303036', 0.86, 0.0, 0), 'pocket': ('#26262B', 0.86, 0.0, 0), 'reflect': ('#D5D9DC', 0.35, 0.2, 0.08),
    'glove': ('#1B1B1D', 0.7, 0.0, 0), 'helmet': ('#C2140F', 0.16, 0.0, 0), 'trim': ('#17171A', 0.45, 0.0, 0),
    'shoe': ('#34353B', 0.8, 0.0, 0), 'sole': ('#EFE2C8', 0.75, 0.0, 0), 'skin': ('#9A6240', 0.6, 0.0, 0), 'hair': ('#15100E', 0.7, 0.0, 0),
}
CELL = {n: ((i + .5) / len(PALETTE), .5) for i, n in enumerate(PALETTE)}

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=BASE)
D = bpy.data.objects
arm = next(o for o in D if o.type == 'ARMATURE')
body = D['SuperHero_Male']
scene = bpy.context.scene


def render_face(path):
    """Front view of the base head, used as the face texture."""
    cam = D.new('facecam', bpy.data.cameras.new('facecam'))
    scene.collection.objects.link(cam)
    cam.data.type, cam.data.ortho_scale = 'ORTHO', .30
    cam.location, cam.rotation_euler = (0, -2, 1.68), (math.pi / 2, 0, 0)
    w = bpy.data.worlds.new('flat')
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1)
    scene.world, scene.camera = w, cam
    if D.get('Icosphere'):
        D.remove(D['Icosphere'])
    # dark brows: keep the hair texture's alpha, drop its pale colour
    for node in D['Eyebrows'].data.materials[0].node_tree.nodes:
        if node.type == 'BSDF_PRINCIPLED':
            for link in list(node.inputs['Base Color'].links):
                node.id_data.links.remove(link)
            node.inputs['Base Color'].default_value = (.012, .008, .006, 1)
    r = scene.render
    r.engine, r.resolution_x, r.resolution_y, r.filepath = 'CYCLES', 512, 512, path
    scene.cycles.samples = 24
    scene.view_settings.view_transform = 'Standard'
    bpy.ops.render.render(write_still=True)
    D.remove(cam)


FACE_PNG = os.path.join(OUT, 'bablu_face_tex.png')
render_face(FACE_PNG)


# ---------------------------------------------------------------- slimmer, everyday body
def slim(p):
    x, y, z = p
    s, ax = math.copysign(1, x), abs(x)
    k = min(max((z - 1.0) / .22, 0), 1)
    if z < 1.56:
        ax = ax * (1 - .12 * k) if ax < .212 else ax - .0254 * k
        if ax < .2:
            y = y * (1 - .10 * k)
    if ax > .24 and z > 1.3:  # arms
        f = .86
        y, z = .069 + (y - .069) * f, 1.456 + (z - 1.456) * f
    elif z < .93 and ax > .01:  # legs
        f = .92
        ax, y = .114 + (ax - .114) * f, .05 + (y - .05) * f
    return Vector((s * ax, y, z))


for v in body.data.vertices:
    v.co = slim(v.co)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode='EDIT')
for b in arm.data.edit_bones:
    b.use_connect = False
for b in arm.data.edit_bones:
    if b.name.split('_')[0] in ('clavicle', 'upperarm'):
        b.head, b.tail = slim(b.head), slim(b.tail)
    elif b.head.z > 1.3 and abs(b.head.x) > .24:
        b.head, b.tail = slim(b.head), slim(b.tail)
bpy.ops.object.mode_set(mode='OBJECT')
GROUP = {g.index: g.name for g in body.vertex_groups}


def weights(v):
    return {GROUP[g.group]: g.weight for g in v.groups if g.weight > .001}


BODY_W = [weights(v) for v in body.data.vertices]
MAIN = [max(w, key=w.get) if w else 'pelvis' for w in BODY_W]
OUTV, OUTF, OUTU, OUTM, OUTW = [], [], [], [], []  # final mesh; material 0 palette, 1 face, 2 visor


def push(verts, faces, uvs, mat, wts):
    base = len(OUTV)
    OUTV.extend(Vector(v) for v in verts)
    OUTW.extend(wts)
    for f, u in zip(faces, uvs):
        OUTF.append([base + i for i in f])
        OUTU.extend(u)
        OUTM.append(mat)


def smooth01(a, b, t):
    t = min(max((t - a) / (b - a), 0), 1)
    return t * t * (3 - 2 * t)


def garment(keep, offset, smooth, colour, cuts=(), ratio=1.0, trims=()):
    """Cloth shell grown from the body faces where keep(vertex, main bone) holds."""
    bm = bmesh.new()
    bm.from_mesh(body.data)
    idl = bm.verts.layers.int.new('src')
    bm.verts.ensure_lookup_table()
    for v in bm.verts:
        v[idl] = v.index
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not all(keep(v.co, MAIN[v.index]) for v in f.verts)], context='FACES')
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.0004)
    loose = [v for v in bm.verts if not v.is_boundary]  # borders stay put so sleeves keep their length
    for _ in range(smooth):
        bmesh.ops.smooth_vert(bm, verts=loose, factor=.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bm.normal_update()
    moved = [(v, v.co + v.normal * offset(v.co)) for v in bm.verts]
    for v, co in moved:
        v.co = co
    if ratio < 1:
        me = bpy.data.meshes.new('t')
        bm.to_mesh(me)
        o = D.new('t', me)
        scene.collection.objects.link(o)
        m = o.modifiers.new('d', 'DECIMATE')
        m.ratio = ratio
        m.use_symmetry = True
        dg = bpy.context.evaluated_depsgraph_get()
        bm.free()
        bm = bmesh.new()
        bm.from_object(o, dg)
        D.remove(o)
    for co, no in cuts:
        bmesh.ops.bisect_plane(bm, geom=list(bm.verts) + list(bm.edges) + list(bm.faces), plane_co=co, plane_no=no, dist=.0005)
    for co, no in trims:
        bmesh.ops.bisect_plane(bm, geom=list(bm.verts) + list(bm.edges) + list(bm.faces), plane_co=co, plane_no=no, dist=.0005, clear_outer=True)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.normal_update()
    bm.verts.index_update()
    V = [v.co.copy() for v in bm.verts]
    F = [[v.index for v in f.verts] for f in bm.faces]
    C = [colour(f.calc_center_median()) for f in bm.faces]
    W = [nearest_w(v) for v in V]
    push(V, F, [[CELL[c]] * 3 for c in C], 0, W)
    tree = BVHTree.FromPolygons(V, F)
    bm.free()
    return tree


from mathutils.kdtree import KDTree  # noqa: E402
KD = KDTree(len(body.data.vertices))
for v in body.data.vertices:
    KD.insert(v.co, v.index)
KD.balance()


def nearest_w(p, n=4):
    acc = {}
    for _, i, d in KD.find_n(p, n):
        for b, w in BODY_W[i].items():
            acc[b] = acc.get(b, 0) + w / (d + .004)
    t = sum(acc.values())
    return {b: w / t for b, w in acc.items()}


ARM = ('clavicle', 'upperarm', 'lowerarm')
bone0 = lambda b: b.rsplit('_', 1)[0] if b[-2:] in ('_l', '_r') else b
is_hand = lambda b: bone0(b) == 'hand' or bone0(b).split('_')[0] in ('index', 'middle', 'ring', 'pinky', 'thumb')

# ---------------------------------------------------------------- jacket
HEM, CUFF = 1.025, .640
NECK_Y, NECK_Z, NECK_N = .02, 1.548, Vector((0, -.16, 1)).normalized()  # neckline plane, higher at the back


def jacket_off(p):
    ax = abs(p.x)
    if ax > .24:
        return .013 + .007 * smooth01(.60, .50, ax) - .008 * smooth01(CUFF - .01, CUFF + .012, ax)
    waist = smooth01(1.34, 1.16, p.z)
    neck = .015 * smooth01(1.495, 1.525, p.z) * smooth01(.12, .09, ax)  # tuck under the collar
    return .017 - neck + .024 * waist - .020 * smooth01(HEM + .012, HEM - .006, p.z)


panel = lambda s: ((s * .083, 0, 1.0), Vector((.33, 0, -s * .085)).normalized())


def jacket_col(c):
    ax = abs(c.x)
    if c.z < HEM or ax > CUFF:
        return 'knit'
    if ax < .3 and c.z < 1.335 and ax > .083 + (c.z - 1.0) * .2576:
        return 'cream'
    return 'jacket'


JACKET = garment(lambda p, b: (b.startswith('spine') or b == 'neck_01' or bone0(b) in ARM or (b == 'pelvis' and p.z > .955)) and p.z < 1.60 and abs(p.x) < .70,
                 jacket_off, 14, jacket_col,
                 [((0, 0, HEM), (0, 0, 1)), ((CUFF, 0, 0), (1, 0, 0)), ((-CUFF, 0, 0), (1, 0, 0)), panel(1), panel(-1)], ratio=.49,
                 trims=[((0, NECK_Y, NECK_Z), NECK_N), ((0, 0, .985), (0, 0, -1)), ((.672, 0, 0), (1, 0, 0)), ((-.672, 0, 0), (-1, 0, 0))])

JACKET_N = len(OUTV)


# ---------------------------------------------------------------- trousers
def trouser_off(p):
    return .012 + .012 * smooth01(.62, .30, p.z) - .010 * smooth01(.17, .11, p.z)


TROUSER = garment(lambda p, b: (b == 'pelvis' or bone0(b) in ('thigh', 'calf') or (b == 'spine_01' and p.z < 1.09)) and p.z > .085,
                  trouser_off, 8, lambda c: 'knit' if c.z < .135 else 'trouser', [((0, 0, .135), (0, 0, 1))], ratio=.48)

# ---------------------------------------------------------------- gloves with bare fingertips
TIPS = ('index_03', 'middle_03', 'ring_03', 'pinky_03', 'thumb_03')
hand_col = lambda c: 'skin' if any(k in MAIN[KD.find(c)[1]] for k in TIPS) else 'glove'
garment(lambda p, b: is_hand(b) or (bone0(b) == 'lowerarm' and abs(p.x) > .64), lambda p: .0025, 1, hand_col, ratio=.34)


# ---------------------------------------------------------------- face
def face_mesh():
    bm = bmesh.new()
    bm.from_mesh(body.data)
    for name in ('Eyes',):
        bm.from_mesh(D[name].data)
    n = len(body.data.vertices)
    bm.verts.ensure_lookup_table()
    ok = lambda v: (v.index >= n or MAIN[v.index] in ('Head', 'neck_01')) and v.co.y < .035 and 1.565 < v.co.z < 1.80
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not all(ok(v) for v in f.verts)], context='FACES')
    me = bpy.data.meshes.new('f')
    bm.to_mesh(me)
    bm.free()
    o = D.new('f', me)
    scene.collection.objects.link(o)
    m = o.modifiers.new('d', 'DECIMATE')
    m.ratio = .36
    ev = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    ev.calc_loop_triangles()
    V = [v.co.copy() for v in ev.vertices]
    F = [list(t.vertices) for t in ev.loop_triangles]
    U = [[(V[i].x / .30 + .5, (V[i].z - 1.68) / .30 + .5) for i in f] for f in F]
    push(V, F, U, 1, [{'Head': 1.0}] * len(V))
    D.remove(o)


face_mesh()

# ---------------------------------------------------------------- rigid parts (kit, game space)
K = Kit(PALETTE)
g = lambda p: Vector((p[0], p[2], -p[1]))  # blender -> game


def ribbon(tree, mat, path, across, width, ray, lift=.0022):
    """Strip that lies on the cloth: path points are cast along `ray` onto the garment."""
    ray, across = Vector(ray), Vector(across).normalized()
    path = [Vector(p) for p in path]
    pts = []
    for i in range(len(path) - 1):
        n = max(1, round((path[i + 1] - path[i]).length / .028))
        pts += [path[i].lerp(path[i + 1], k / n) for k in range(n)]
    pts.append(path[-1])
    V, F = [], []
    for p in pts:
        row = []
        for k in (-.5, 0, .5):
            hit = tree.ray_cast(p + across * width * k - ray * .6, ray)
            if hit[0] is None:
                break
            row.append(hit[0] - ray * lift + hit[1] * lift * .5)
        if len(row) == 3:
            V += row
    for i in range(len(V) // 3 - 1):
        for k in (0, 1):
            F.append([i * 3 + k, i * 3 + k + 1, i * 3 + k + 4, i * 3 + k + 3])
    if not F:
        return
    a, b, c = (V[F[0][i]] for i in (0, 1, 2))
    if (b - a).cross(c - b).dot(ray) > 0:
        F = [f[::-1] for f in F]
    push(V, F, [[CELL[mat]] * 4 for _ in F], 0, [nearest_w(v) for v in V])


FRONT, BACK = (0, 1, 0), (0, -1, 0)
ribbon(JACKET, 'knit', [(0, 0, 1.03), (0, 0, 1.50)], (1, 0, 0), .011, FRONT)
for s, _ in LR:
    ribbon(JACKET, 'reflect', [(s * x, .069, 1.45) for x in (.20, .35, .50, .632)], (0, 1, 0), .019, (0, 0, -1))
    ribbon(JACKET, 'reflect', [(s * .022, 0, 1.40), (s * .10, 0, 1.415), (s * .165, 0, 1.385)], (0, 0, 1), .013, FRONT)
    ribbon(JACKET, 'knit', [(s * .070, 0, 1.075), (s * .098, 0, 1.165)], (1, 0, -.3), .008, FRONT)
    ribbon(JACKET, 'reflect', [(s * .0, 0, 1.345), (s * .08, 0, 1.36), (s * .165, 0, 1.40)], (0, 0, 1), .020, BACK)
    # cargo pockets and reflective tick
    K.node('thigh_' + _)
    K.box('pocket', (s * .212, .665, -.040), (.026, .165, .125), (0, s * .10, s * -.06), .008, 2)
    K.box('trouser', (s * .216, .738, -.040), (.028, .046, .132), (0, s * .10, s * -.06), .007, 2)
    ribbon(TROUSER, 'reflect', [(s * .150, 0, .30), (s * .172, 0, .37)], (1, 0, -.35), .012, FRONT)
ribbon(JACKET, 'cream', [(.092, 0, 1.300), (.092, 0, 1.338)], (1, 0, 0), .038, FRONT, .003)
ribbon(JACKET, 'trim', [(.092, 0, 1.326), (.092, 0, 1.334)], (1, 0, 0), .030, FRONT, .0045)

# collar
K.node('spine_03')
loop = [v for v in OUTV[:JACKET_N] if abs((v - Vector((0, NECK_Y, NECK_Z))).dot(NECK_N)) < .002 and abs(v.x) < .13]
NX = max(abs(v.x) for v in loop)
NF, NB = -min(v.y for v in loop), -max(v.y for v in loop)  # game z of the front and back of the neckline
print('NECKLINE', len(loop), round(NX, 3), round(NF, 3), round(NB, 3))


def ring(up, grow, n=20):
    """Loop parallel to the neckline, `up` above it and `grow` wider than it."""
    out = []
    for i in range(n):
        a = 2 * math.pi * i / n
        z = (NF + NB) / 2 + ((NF - NB) / 2 + grow) * math.sin(a)
        out.append(((NX + grow) * math.cos(a), NECK_Z + (-z - NECK_Y) * .16 + up, z))
    return out


K.rings('jacket', [ring(-.020, .016), ring(-.004, .010), ring(.024, .006)])
K.rings('knit', [ring(.024, .0072), ring(.032, .006), ring(.032, -.002), ring(-.006, .001)])
K.tube('knit', [ring(u, gr + .001)[5] for u, gr in ((-.052, .021), (-.030, .017), (-.020, .016), (-.004, .010), (.024, .006))], .0045, 5, 1)

# shoes
for s, side in LR:
    x = s * .114
    K.node('foot_' + side)
    sh = lambda mat, secs, n=16: K.loft(mat, secs, n=n, per=2)
    before = {k: len(v[0]) for k, v in K.parts.items()}
    sh('sole', [(-.166, .040, .004, .032, 3), (-.12, .038, 0, .045, 3), (0, .030, 0, .046, 3), (.08, .030, 0, .053, 3), (.13, .036, .004, .043, 2.8), (.156, .042, .014, .022, 2.4)])
    sh('shoe', [(-.160, .105, .028, .026, 2.4), (-.13, .130, .026, .039, 2.4), (-.06, .138, .026, .043, 2.4), (0, .112, .026, .045, 2.4), (.06, .082, .026, .049, 2.6), (.11, .066, .026, .043, 2.6), (.146, .050, .030, .024, 2.4)])
    sh('sole', [(.092, .074, .030, .047, 2.6), (.12, .066, .030, .0425, 2.6), (.149, .053, .031, .025, 2.4)], 14)
    sh('jacket', [(-.163, .098, .040, .022, 2.4), (-.145, .108, .040, .034, 2.4), (-.118, .104, .040, .0405, 2.4)], 12)
    for i in range(4):
        K.rod('sole', (-.022, .118 - i * .0135, .008 + i * .020), (.022, .118 - i * .0135, .008 + i * .020), .0035, 5)
    for sx in (1, -1):
        K.plate('jacket', [(-.045, .040), (.045, .040), (.020, .075), (-.020, .085)], sx * .043, sx * .0485, .002)
    V = K.parts[('foot_' + side, 'palette')][0]
    for i in range(before.get(('foot_' + side, 'palette'), 0), len(V)):
        V[i] = (V[i][0] + x, V[i][1], V[i][2])

# helmet
K.node('Head')
HC = Vector((0, 1.708, -.010))
RX, RY, RZ = .131, .142, .158


def shell(az, el, off=0.0, tilt=0.0):
    a, e = math.radians(az), math.radians(el)
    ce, se = math.cos(e), math.sin(e)
    h = ce ** (.36 if e < 0 else .92)
    p = Vector(((RX + off) * h * math.sin(a), (RY + off) * se, (RZ + off) * h * math.cos(a)))
    if e < 0 and abs(az) < 90:
        p.z += .020 * math.sin(-e) * math.cos(a)
    if tilt:
        p = Matrix.Rotation(-math.radians(tilt), 3, 'X') @ p
    return p + HC


ELS = [-72, -61, -49, -38, -25, -12, 0, 11, 22, 34, 47, 61, 76]
AZ = [i * 9 for i in range(-20, 20)]
OPEN = lambda a, e: -63 <= a < 63 and -49 <= e < 34


def grid(mat, off, flip):
    V = [shell(a, e, off) for e in ELS for a in AZ] + [HC + Vector((0, RY + off, 0))]
    n = len(AZ)
    F = [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(len(ELS) - 1) for j in range(n) if not OPEN(AZ[j], ELS[i])]
    F += [((len(ELS) - 1) * n + j, (len(ELS) - 1) * n + (j + 1) % n, len(V) - 1) for j in range(n)]
    F = [f[::-1] for f in F] if flip else F
    push([Vector((v.x, -v.z, v.y)) for v in V], F, [[CELL[mat]] * len(f) for f in F], 0, [{'Head': 1.0}] * len(V))


grid('helmet', 0, False)
grid('trim', -.014, True)
edge = [(a, -49) for a in range(-63, 64, 9)] + [(63, e) for e in (-38, -25, -12, 0, 11, 22)] + [(a, 34) for a in range(63, -64, -9)] + [(-63, e) for e in (22, 11, 0, -12, -25, -38)]
K.tube('trim', [shell(a, e, -.005) for a, e in edge + edge[:1]], .0095, 6, 1)
K.tube('trim', [shell(a, -72, -.006) for a in range(-180, 181, 12)], .0090, 6, 1)
for s, _ in LR:
    c = shell(s * 90, -3)
    K.tube('trim', [c - Vector((s * .012, 0, 0)), c + Vector((s * .010, 0, 0)), c + Vector((s * .016, 0, 0))], [.036, .036, .028], 18, 1)
    K.tube('trim', [shell(s * a, 62, .001) for a in (10, 26, 42)], .0055, 5, 2)  # vents
    K.tube('trim', [shell(s * a, 24, .001) for a in (146, 160, 172)], .0055, 5, 2)
K.tube('trim', [shell(a, -30, .0005) for a in range(120, 241, 12)], .007, 5, 1)
# hair fringe under the brow
for i, (a, d) in enumerate([(-34, 0), (-20, .012), (-6, .004), (9, .016), (24, .006), (37, 0)]):
    K.tube('hair', [shell(a, 38, -.030), shell(a - 4, 24, -.034), shell(a - 9, 14 - d * 500, -.040)], [.016, .013, .003], 6, 2)

# visor, raised
VA, VE = [i * 11 for i in range(-7, 8)], [-20, -8, 4, 16, 28]
Vv = [shell(a, e, .011, 36) for e in VE for a in VA]
nv = len(VA)
Fv = [(i * nv + j, i * nv + j + 1, (i + 1) * nv + j + 1, (i + 1) * nv + j) for i in range(len(VE) - 1) for j in range(nv - 1)]
push([Vector((v.x, -v.z, v.y)) for v in Vv], Fv, [[(.5, .5)] * 4 for _ in Fv], 2, [{'Head': 1.0}] * len(Vv))

for (bone, _), (V, F, U) in K.parts.items():
    it = iter(U)
    push([(v[0], -v[2], v[1]) for v in V], F, [[next(it) for _ in f] for f in F], 0, [{bone: 1.0}] * len(V))

# ---------------------------------------------------------------- one skinned mesh
me = bpy.data.meshes.new('npc_bablu')
me.from_pydata(OUTV, [], OUTF)
uv = me.uv_layers.new(name='UVMap')
uv.data.foreach_set('uv', np.array(OUTU, np.float32).ravel())
me.polygons.foreach_set('material_index', OUTM)
me.shade_smooth()
me.set_sharp_from_angle(angle=math.radians(50))


def make_materials():
    helper = Kit(PALETTE)
    helper.node('x')
    helper.box('skin', (0, 0, 0), (1, 1, 1))
    tmp = helper.build()['x']
    pal = tmp.data.materials[0]
    D.remove(tmp)
    face = bpy.data.materials.new('kr_face')
    face.use_nodes = True
    b = face.node_tree.nodes['Principled BSDF']
    t = face.node_tree.nodes.new('ShaderNodeTexImage')
    t.image = bpy.data.images.load(FACE_PNG)
    face.node_tree.links.new(t.outputs['Color'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = .62
    vis = bpy.data.materials.new('kr_visor')
    vis.use_nodes = True
    b = vis.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (.25, .06, .04, 1)
    b.inputs['Roughness'].default_value = .06
    b.inputs['Alpha'].default_value = .42
    vis.surface_render_method = 'BLENDED'
    return pal, face, vis


for m in make_materials():
    me.materials.append(m)
bab = D.new('npc_bablu', me)
scene.collection.objects.link(bab)
groups = {}
for i, w in enumerate(OUTW):
    for b, x in w.items():
        if b not in groups:
            groups[b] = bab.vertex_groups.new(name=b)
        groups[b].add([i], x, 'REPLACE')
bab.parent = arm
bab.modifiers.new('arm', 'ARMATURE').object = arm
for n in ('SuperHero_Male', 'Eyes', 'Eyebrows'):
    D.remove(D[n])

# ---------------------------------------------------------------- riding pose
P = arm.pose.bones
for pb in P:
    pb.rotation_mode = 'QUATERNION'
up = bpy.context.view_layer.update
head = lambda n: P[n].matrix.translation.copy()


def turn(n, R):
    h = head(n)
    P[n].matrix = Matrix.Translation(h) @ R.to_matrix().to_4x4() @ Matrix.Translation(-h) @ P[n].matrix
    up()


def aim(n, child, target):
    turn(n, (head(child) - head(n)).rotation_difference(Vector(target) - head(n)))


def two_bone(a, b, c, target, pole):
    """Point a-b-c at target with the middle joint bent towards pole."""
    A, T = head(a), Vector(target)
    l1, l2 = (head(b) - A).length, (head(c) - head(b)).length
    d = T - A
    L = min(d.length, (l1 + l2) * .998)
    d.normalize()
    x = (l1 * l1 - l2 * l2 + L * L) / (2 * L)
    side = Vector(pole) - d * Vector(pole).dot(d)
    aim(a, b, A + d * x + side.normalized() * math.sqrt(max(l1 * l1 - x * x, 0)))
    aim(b, c, T)


from mathutils import Quaternion  # noqa: E402
rx = lambda deg: Quaternion((1, 0, 0), math.radians(deg))
X = Vector((1, 0, 0))
P['pelvis'].matrix = Matrix.Translation((0, .285 - .036, .945 - .971)) @ P['pelvis'].matrix
up()
turn('pelvis', rx(4))
for n, a in (('spine_01', 5), ('spine_02', 6), ('spine_03', 4), ('neck_01', -6), ('Head', -9)):
    turn(n, rx(a))
for s, side in LR:
    foot_rest = P['foot_' + side].matrix.to_quaternion()
    two_bone('thigh_' + side, 'calf_' + side, 'foot_' + side, (s * .200, .222, .435), (s * .42, -1, .25))
    now = P['foot_' + side].matrix.to_quaternion()
    turn('foot_' + side, Quaternion((0, 0, 1), math.radians(s * 7)) @ rx(4) @ foot_rest @ now.inverted())
    grip = Vector((s * .300, -.244, 1.103))
    two_bone('upperarm_' + side, 'lowerarm_' + side, 'hand_' + side, grip + Vector((s * -.004, .088, .036)), (s * .9, .5, -.75))
    aim('hand_' + side, 'middle_01_' + side, grip + Vector((s * .004, .004, .030)))
    # palm down
    m = P['hand_' + side].matrix
    fwd = (head('middle_01_' + side) - head('hand_' + side)).normalized()
    lat = (head('index_01_' + side) - head('pinky_01_' + side))
    lat = (lat - fwd * lat.dot(fwd)).normalized()
    want = Vector((-s, 0, 0))
    want = (want - fwd * want.dot(fwd)).normalized()
    turn('hand_' + side, lat.rotation_difference(want))
    bar = Vector((1, 0, 0))
    for f in ('index', 'middle', 'ring', 'pinky'):
        for j, a in (('01', 62), ('02', 84), ('03', 58)):
            turn(f'{f}_{j}_{side}', Quaternion(bar, math.radians(a)))
    # thumb goes under the grip, inside the fingers
    aim('thumb_01_' + side, 'thumb_02_' + side, grip + Vector((s * -.052, .030, -.012)))
    aim('thumb_02_' + side, 'thumb_03_' + side, grip + Vector((s * -.046, .000, -.030)))
    aim('thumb_03_' + side, 'thumb_04_leaf_' + side, grip + Vector((s * -.030, -.026, -.020)))

# the riding pose becomes the rest pose; fingers and legs are baked in
bpy.context.view_layer.objects.active = bab
bab.select_set(True)
bpy.ops.object.modifier_apply(modifier='arm')
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode='POSE')
bpy.ops.pose.armature_apply(selected=False)
bpy.ops.object.mode_set(mode='OBJECT')
KEEP = {'pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head'} | {f'{b}_{s}' for b in ('clavicle', 'upperarm', 'lowerarm', 'hand') for s in 'lr'}


def keeper(n):
    b = arm.data.bones[n]
    while b and b.name not in KEEP:
        b = b.parent
    return b.name if b else 'pelvis'


final = []
for v in bab.data.vertices:
    acc = {}
    for gr in v.groups:
        k = keeper(bab.vertex_groups[gr.group].name)
        acc[k] = acc.get(k, 0) + gr.weight
    top = sorted(acc.items(), key=lambda t: -t[1])[:4]
    t = sum(x for _, x in top) or 1
    final.append({b: x / t for b, x in top} or {'pelvis': 1})
bab.vertex_groups.clear()
vg = {b: bab.vertex_groups.new(name=b) for b in sorted(KEEP)}
for i, w in enumerate(final):
    for b, x in w.items():
        vg[b].add([i], x, 'REPLACE')
bpy.ops.object.mode_set(mode='EDIT')
for b in list(arm.data.edit_bones):
    if b.name not in KEEP:
        arm.data.edit_bones.remove(b)
bpy.ops.object.mode_set(mode='OBJECT')
bab.modifiers.new('arm', 'ARMATURE').object = arm
arm.name = 'bablu_rig'
me = bab.data
tris = {m.name: sum(len(p.vertices) - 2 for p in me.polygons if p.material_index == i) for i, m in enumerate(me.materials)}
print('TRIS', sum(tris.values()), tris, 'bones', len(arm.data.bones))
bpy.ops.object.select_all(action='DESELECT')
arm.select_set(True)
bab.select_set(True)
if arm.animation_data:
    arm.animation_data_clear()
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'npc_bablu.glb'), export_format='GLB', export_yup=True, use_selection=True, export_animations=False, export_image_format='AUTO')
if '--render' in args:
    bpy.ops.import_scene.gltf(filepath=os.path.join(OUT, 'kr_hero_bike.glb'))
    VIEWS = [
        ('bablu_front', (2.0, -3.5, 1.6), (0, .02, .93), 46),
        ('bablu_side', (5.6, .1, 1.1), (0, .10, .91), 62),
        ('bablu_back', (-1.5, 3.4, 1.9), (0, .10, 1.05), 54),
        ('bablu_face', (.55, -1.25, 1.66), (0, .02, 1.56), 58),
    ]
    pick = [a[8:] for a in args if a.startswith('--views=')]
    VIEWS = [v for v in VIEWS if not pick or v[0].split('_')[1] in pick[0]]
    studio(None, OUT, VIEWS, res=(800, 560), samples=12)
