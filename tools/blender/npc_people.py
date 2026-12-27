"""Gupta ji and the four walkers, second version: cloth grown over a real body, folds baked, one skinned mesh each.
  blender --background --factory-startup --python npc_people.py -- <out> <base pack folder> <who> [--render]
who: man_shirt man_kurta woman_saree woman_salwar gupta, and from npc_police.py traffic_cop tiwari
Body, head, hands, feet and the men's hair come from Quaternius Universal Base Characters (CC0); clothes are built here."""
import math
import os
import sys
import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bakekit import Figure, ball, displace, evaluated, export, fbm, fuse, join, link, new_object, rgb, smooth01, tree, tube  # noqa: E402
from kit import studio  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:]
OUT, PACK, WHO = os.path.abspath(args[0]), args[1], args[2]
os.makedirs(f'{OUT}/tex', exist_ok=True)
D = bpy.data
LR = ((1, 'l'), (-1, 'r'))
POLICE = WHO in ('traffic_cop', 'tiwari')
SOLO = POLICE or WHO == 'gupta'  # one colour, posed hands
FEM = WHO.startswith('woman')
G = 'Female' if FEM else 'Male'
SIZE = .90 if FEM else .95
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=f'{PACK}/Base Characters/Godot - UE/Superhero_{G}_FullBody.gltf')
arm = next(o for o in D.objects if o.type == 'ARMATURE')
find = lambda p: next(o for o in D.objects if o.type == 'MESH' and o.name.lower().startswith(p))
body, eyes, brows = find('superhero'), find('eyes'), find('eyebrows')
for o in list(D.objects):
    if o.name.startswith('Icosphere'):
        D.objects.remove(o)
CHIN = 1.535 if FEM else 1.575


# ---------------------------------------------------------------- everyday proportions
def reshape(p):
    x, y, z = p
    s, ax = math.copysign(1, x), abs(x)
    k = smooth01(1.0, 1.22, z)
    if z < CHIN - .02:
        if FEM:
            ax = ax * (1 - .05 * k) if ax < .20 else ax - .010 * k
        else:
            ax = ax * (1 - .165 * k) if ax < .212 else ax - .035 * k
            y = y * (1 - .10 * k) if ax < .2 else y
    if ax > .24 and z > 1.25:
        f, cz = (.78, 1.456) if not FEM else (.86, 1.42)
        y, z = .069 + (y - .069) * f, cz + (z - cz) * f
    elif z < .93 and ax > .01 and not FEM:
        ax, y = .114 + (ax - .114) * .92, .05 + (y - .05) * .92
    if WHO == 'gupta' and ax < .24:  # belly, rounder hips and face
        b = math.exp(-((z - 1.10) / .15) ** 2) * smooth01(.24, .10, ax)
        y -= .115 * b * smooth01(.08, -.10, p[1])
        ax *= 1 + .16 * math.exp(-((z - 1.08) / .17) ** 2)
        if CHIN - .06 < z < CHIN + .12:
            ax *= 1 + .07 * math.exp(-((z - CHIN - .03) / .045) ** 2)
    if WHO == 'tiwari' and ax < .24:  # broad face, small paunch
        b = math.exp(-((z - 1.12) / .14) ** 2) * smooth01(.24, .10, ax)
        y -= .060 * b * smooth01(.08, -.10, p[1])
        ax *= 1 + .07 * math.exp(-((z - 1.10) / .17) ** 2)
        if CHIN - .06 < z < CHIN + .12:
            ax *= 1 + .085 * math.exp(-((z - CHIN - .025) / .045) ** 2)
    if WHO == 'traffic_cop' and z > CHIN - .03:  # long, narrow face with a slimmer jaw
        ax *= .945 - .05 * math.exp(-((z - CHIN - .01) / .035) ** 2)
        y = y - .004 * math.exp(-((z - CHIN - .10) / .02) ** 2) * (ax < .015)
    if WHO == 'man_kurta' and z > CHIN - .03:
        ax *= .955
    if WHO == 'woman_salwar' and z > CHIN - .03:
        ax *= .97
    return Vector((s * ax, y, z))


def face_tweaks():
    """Softer brows and a hint of a smile."""
    zb, thin, rise = (1.668, .45, .07) if FEM else (1.708, .50, .12)
    for v in brows.data.vertices:
        if v.co.z > zb:
            v.co = (v.co.x, v.co.y - .002, zb + .009 + (v.co.z - zb - .009) * thin + rise * (.034 - abs(v.co.x)))
    zm = 1.585 if FEM else 1.622
    for v in body.data.vertices:
        if v.co.y < -.05 and v.co.z > 1.5:
            v.co.z += .0065 * math.exp(-((abs(v.co.x) - .026) / .012) ** 2 - ((v.co.z - zm) / .013) ** 2)


face_tweaks()
hair_obj = None
if True:
    old = set(D.objects)
    kind = 'BuzzedFemale' if FEM else 'Buzzed' if SOLO else 'SimpleParted'
    bpy.ops.import_scene.gltf(filepath=f'{PACK}/Hairstyles/Origin at 0/glTF (Godot)/Hair_{kind}.gltf')
    new = [o for o in D.objects if o not in old]
    hair_obj = next(o for o in new if o.type == 'MESH' and o.name.startswith('Hair'))
    M = hair_obj.matrix_world.copy()
    hair_obj.parent = None
    hair_obj.modifiers.clear()
    hair_obj.vertex_groups.clear()
    hair_obj.data.transform(M)
    hair_obj.matrix_world = Matrix()
    for o in new:
        if o != hair_obj:
            D.objects.remove(o)
for o in (body, eyes, brows) + ((hair_obj,) if hair_obj else ()):
    for v in o.data.vertices:
        v.co = reshape(v.co)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode='EDIT')
for b in arm.data.edit_bones:
    b.use_connect = False
for b in arm.data.edit_bones:
    if b.head.z > 1.0:
        b.head, b.tail = reshape(b.head), reshape(b.tail)
bpy.ops.object.mode_set(mode='OBJECT')

# ---------------------------------------------------------------- relaxed standing pose, baked into the body
PB = arm.pose.bones
for pb in PB:
    pb.rotation_mode = 'QUATERNION'
up = bpy.context.view_layer.update
head = lambda n: PB[n].matrix.translation.copy()


def turn(n, R):
    h = head(n)
    PB[n].matrix = Matrix.Translation(h) @ R.to_matrix().to_4x4() @ Matrix.Translation(-h) @ PB[n].matrix
    up()


def aim(n, child, d):
    turn(n, (head(child) - head(n)).rotation_difference(Vector(d)))


up()
for s, side in LR:
    turn('clavicle_' + side, Quaternion((0, 1, 0), math.radians(s * 5)))
    halt = WHO == 'traffic_cop' and s < 0  # right palm held up: stop
    aim('upperarm_' + side, 'lowerarm_' + side, (s * .62, -.62, .08) if halt else (s * (.20 if WHO == 'man_shirt' else .30), .05, -1))
    fore = {'gupta': (s * .02, -.95, -.10) if s < 0 else (s * .10, -.22, -1)}.get(WHO, (s * .08, -.20, -1))
    fore = (s * .10, -.30, 1) if halt else fore
    aim('lowerarm_' + side, 'hand_' + side, fore)
    aim('hand_' + side, 'middle_01_' + side, (0, .12, 1) if halt else fore)
    # palm towards the body
    fwd = (head('middle_01_' + side) - head('hand_' + side)).normalized()
    lat = head('index_01_' + side) - head('pinky_01_' + side)
    lat = (lat - fwd * lat.dot(fwd)).normalized()
    want = Vector((0, -1, 0)) if abs(fwd.z) > .6 else Vector((0, 0, 1))
    want = Vector((-s, 0, 0)) if halt else want
    want = (want - fwd * want.dot(fwd)).normalized()
    turn('hand_' + side, lat.rotation_difference(want))
    axis = (head('index_01_' + side) - head('pinky_01_' + side)).normalized() * -s
    k = {'gupta': 2.6, 'tiwari': 2.4}.get(WHO, .15 if halt else 1.0)
    for f in ('index', 'middle', 'ring', 'pinky'):
        for j, a in (('01', 16), ('02', 22), ('03', 14)):
            turn(f'{f}_{j}_{side}', Quaternion(axis, math.radians(a * k)))
for o in (body, eyes, brows):
    evaluated(o)
    o.parent = None
    o.matrix_world = Matrix()
GROUP = {g.index: g.name for g in body.vertex_groups}
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode='POSE')
bpy.ops.pose.armature_apply(selected=False)
bpy.ops.object.mode_set(mode='OBJECT')
BONE = {b.name: (b.head_local.copy(), b.tail_local.copy()) for b in arm.data.bones}
KEEP = {'pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head'} | {f'{b}_{s}' for b in ('clavicle', 'upperarm', 'lowerarm', 'hand', 'thigh', 'calf', 'foot') for s in 'lr'}


def keeper(n):
    b = arm.data.bones.get(n)
    while b and b.name not in KEEP:
        b = b.parent
    return b.name if b else 'pelvis'


def body_weights(v):
    acc = {}
    for g in v.groups:
        if g.weight > .001:
            k = keeper(GROUP[g.group])
            acc[k] = acc.get(k, 0) + g.weight
    return acc or {'pelvis': 1}


BW = [body_weights(v) for v in body.data.vertices]
MAIN = [max(w, key=w.get) for w in BW]
kd = KDTree(len(body.data.vertices))
for v in body.data.vertices:
    kd.insert(v.co, v.index)
kd.balance()
base = lambda b: b[:-2] if b[-2:] in ('_l', '_r') else b


kd_trunk = KDTree(len(body.data.vertices))
for v in body.data.vertices:
    if base(MAIN[v.index]) not in ('upperarm', 'lowerarm', 'hand'):
        kd_trunk.insert(v.co, v.index)
kd_trunk.balance()


def near_weights(p, n=6, arms=True):
    acc = {}
    for _, i, d in (kd if arms else kd_trunk).find_n(p, n):
        for b, w in BW[i].items():
            acc[b] = acc.get(b, 0) + w / (d + .006)
    return acc


def on_arm(p):
    side = 'l' if p.x > 0 else 'r'
    J = [BONE[b + '_' + side][0] for b in ('upperarm', 'lowerarm', 'hand')]
    J.append(J[2] + (J[2] - J[1]) * .8)
    best = 9
    for a, b in zip(J, J[1:]):
        t = min(max((p - a).dot(b - a) / (b - a).length_squared, 0), 1)
        best = min(best, (p - a.lerp(b, t)).length)
    return best < .072


# ---------------------------------------------------------------- building blocks
def region(keep, offset=0, fill=True, name='part', fine=False):
    """Copy of the body where keep(vertex, bone) holds, grown by offset and closed."""
    o = link(body.copy())
    o.data = body.data.copy()
    o.name = name
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bm.verts.ensure_lookup_table()
    if fine:  # split the faces the edge runs through, so necklines and hems are clean
        ok = [keep(v.co, MAIN[v.index]) for v in bm.verts]
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if not any(ok[v.index] for v in f.verts)], context='FACES')
        bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if ok[e.verts[0].index] != ok[e.verts[1].index]], cuts=5, use_grid_fill=True)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        near = [MAIN[kd.find(v.co)[1]] for v in bm.verts]
        bm.verts.index_update()
    else:
        near = MAIN
    dead = [f for f in bm.faces if not all(keep(v.co, near[v.index]) for v in f.verts)]
    bmesh.ops.delete(bm, geom=dead, context='FACES')
    if fill or offset:
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.0004)
    if offset:
        bm.normal_update()
        for v, co in [(v, v.co + v.normal * (offset(v.co) if callable(offset) else offset)) for v in bm.verts]:
            v.co = co
    if fill:
        rim = [e for e in bm.edges if e.is_boundary]  # close every opening with a fan to its middle
        root = {}

        def find_(v):
            while root.setdefault(v, v) != v:
                v = root[v]
            return v
        for e in rim:
            root[find_(e.verts[0])] = find_(e.verts[1])
        loops = {}
        for e in rim:
            loops.setdefault(find_(e.verts[0]), []).append(e)
        for es in loops.values():
            c = bm.verts.new(sum((v.co for e in es for v in e.verts), Vector()) / (2 * len(es)))
            for e in es:
                l = e.link_loops[0]
                bm.faces.new((l.link_loop_next.vert, l.vert, c))
        bmesh.ops.triangulate(bm, faces=bm.faces)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(o.data)
    bm.free()
    if fill:
        o.data.materials.clear()
    return o


TORSO = ('pelvis', 'spine_01', 'spine_02', 'spine_03', 'thigh', 'clavicle', 'neck_01')
trunk = tree(region(lambda p, b: base(b) in TORSO and abs(p.x) < .24, 0))
YC = .035
INNER = []


def layer(o):
    """Cloth already made: what is draped later stays outside it."""
    me = o.data
    INNER.append(BVHTree.FromPolygons([v.co for v in me.vertices], [f.vertices for f in me.polygons if not on_arm(f.center)]))


def cull(name, outer, z, depth=-1):
    """Drop the hidden part of an inner piece, so it can never show through when the legs move."""
    low = next(p for p in F.pieces if p['name'] == name)['low']
    T = tree(outer)
    inside = []
    for v in low.data.vertices:
        hit = T.find_nearest(v.co)
        inside.append(v.co.z > z and (v.co - hit[0]).dot(hit[1]) < -depth)
    bm = bmesh.new()
    bm.from_mesh(low.data)
    bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if all(inside[v.index] for v in f.verts)], context='FACES')
    bm.to_mesh(low.data)
    bm.free()


def drape(z0, z1, ease, cling, flare=0.0, folds=None, ns=96, nz=70, grow=None):
    """Cloth hanging from the body between heights z1 (top) and z0 (hem). cling 0 hangs straight, 1 follows the waist."""
    R = np.zeros((nz, ns))
    zs = np.linspace(z1, z0, nz)
    dz = (z1 - z0) / (nz - 1)
    for i, z in enumerate(zs):
        for k in range(ns):
            a = 2 * math.pi * k / ns
            d = Vector((math.cos(a), math.sin(a), 0))
            hit = trunk.ray_cast(Vector((0, YC, z)) + d * .6, -d)
            r = .6 - hit[3] if hit[0] else 0
            R[i, k] = r + ease if r > 0 else 0
            for T in INNER:
                hit = T.ray_cast(Vector((0, YC, z)) + d * .6, -d)
                if hit[0]:
                    R[i, k] = max(R[i, k], .6 - hit[3] + .010)
        for _ in range(3):  # bridge the gap between the legs
            R[i] = np.maximum(R[i], (np.roll(R[i], 2) + np.roll(R[i], -2)) / 2)
        if i:
            R[i] = np.maximum(R[i], R[i - 1] - dz * cling + dz * flare * smooth01(z1, z1 - .3, z))
    for _ in range(4):
        R = (R + np.roll(R, 1, 1) + np.roll(R, -1, 1)) / 3
    V, F = [], []
    for i, z in enumerate(zs):
        for k in range(ns):
            a = 2 * math.pi * k / ns
            r = R[i, k] + (folds(a, (z1 - z) / (z1 - z0), z) if folds else 0)
            V.append((r * math.cos(a), YC + r * math.sin(a), z))
    for i in range(nz - 1):
        F += [(i * ns + k, (i + 1) * ns + k, (i + 1) * ns + (k + 1) % ns, i * ns + (k + 1) % ns) for k in range(ns)]
    F += [tuple(range((nz - 1) * ns, nz * ns))[::-1], tuple(range(ns))]
    return new_object('drape', V, F)


def cloth_folds(amp=.0035, elbow=.004, seed=1):
    E = {side: BONE['lowerarm_' + side][0] for _, side in LR}

    def f(p, n):
        d = amp * fbm(p, (11, 11, 3.2), seed)
        s = 'l' if p.x > 0 else 'r'
        if abs(p.x) > .19:
            q = p - E[s]
            m = math.exp(-(q.length / .085) ** 2)
            d += elbow * m * math.sin(q.z * 95 + q.y * 40 + 2 * fbm(p, (9, 9, 9), seed))
            d += amp * .9 * fbm(p, (7, 7, 22), seed + 3)
        return d
    return f


def sash(path, solid, width, lift=.010, thick=.007, pleats=5, depth=.004, n=90, m=28, low=(34, 6), ends=None):
    """Long folded cloth laid over `solid`. path: (point, direction across, width factor). Returns the high mesh and a coarse copy."""
    T = tree(solid)
    from kit import Kit
    rows = [np.array([*p, *Vector(a).normalized(), w]) for p, a, w in path]
    S = Kit.spline(rows, 12)
    S = [S[int(i * (len(S) - 1) / (n - 1))] for i in range(n)]

    def grid(n_, m_, fine):
        P = []
        for i in range(n_):
            q = S[int(round(i * (n - 1) / (n_ - 1)))]
            c, a, w = Vector(q[:3]), Vector(q[3:6]).normalized(), q[6] * width
            row = []
            for k in range(m_):
                u = k / (m_ - 1)
                g = c + a * (u - .5) * w
                hit = T.find_nearest(g)
                nrm = (g - hit[0])
                nrm = nrm.normalized() if nrm.dot(hit[1]) > 0 and nrm.length > 1e-5 else hit[1]
                out = max((g - hit[0]).dot(hit[1]), 0)
                e = lift + (depth * (1 + math.sin(u * pleats * 2 * math.pi + 1.2 * math.sin(i / n_ * 9))) if fine else depth)
                row.append(hit[0] + hit[1] * max(e, min(out, .10) if out > e else e))
            P.append(row)
        for _ in range(5 if fine else 1):  # iron out the projection
            P = [[(P[max(i - 1, 0)][k] + P[i][k] * 2 + P[min(i + 1, n_ - 1)][k]) / 4 for k in range(m_)] for i in range(n_)]
        V = [p for r in P for p in r]
        F = [(i * m_ + k, i * m_ + k + 1, (i + 1) * m_ + k + 1, (i + 1) * m_ + k) for i in range(n_ - 1) for k in range(m_ - 1)]
        o = new_object('sash', V, F)
        # outward facing
        if sum(f.normal.dot(f.center - Vector((0, YC, f.center.z))) for f in o.data.polygons) < 0:
            o.data.flip_normals()
        at = o.data.attributes.new('par', 'FLOAT_VECTOR', 'POINT')
        at.data.foreach_set('vector', np.array([(k / (m_ - 1), i / (n_ - 1), 1) for i in range(n_) for k in range(m_)], np.float32).ravel())
        sm = o.modifiers.new('t', 'SOLIDIFY')
        sm.thickness, sm.offset = thick, -1
        evaluated(o)
        return o
    hi, lo = grid(n, m, True), grid(*low, False)
    lo.modifiers.new('t', 'TRIANGULATE')
    evaluated(lo)
    return hi, lo


# ---------------------------------------------------------------- colours
def tone(c, p, amount=.05, seed=0):
    """Slight unevenness, so cloth does not look like plastic."""
    n = np.sin(p[:, 0] * 61 + p[:, 2] * 23 + seed) * np.sin(p[:, 1] * 47 - p[:, 2] * 37) * .5
    n = n + (np.random.default_rng(seed).random(len(p)) - .5) * .9
    return np.clip(np.broadcast_to(c, (len(p), 3)) * (1 + amount * n[:, None]), 0, 1)


SKIN = {'man_shirt': '#A26A45', 'man_kurta': '#93603E', 'woman_saree': '#AE7650', 'woman_salwar': '#B57E57', 'gupta': '#9B6541', 'traffic_cop': '#8E5C3B', 'tiwari': '#976441'}[WHO]


def skin_colour(p, a, c, v):
    lum = c.mean(1, keepdims=True)
    face = (p[:, 2] > CHIN + .02) & (p[:, 1] < -.05) & (np.abs(p[:, 0]) > .02) & (np.abs(p[:, 0]) < .055) & (p[:, 2] < CHIN + .085)
    ref = np.median(c[face], 0) if face.any() else np.median(c, 0)
    out = c * (rgb(SKIN) / ref)
    return np.clip(out, 0, 1)


def solid(h, amount=.05):
    return lambda p, a, c, v: tone(rgb(h[v] if isinstance(h, (list, tuple)) else h), p, amount)


def hair_colour(dark):
    return lambda p, a, c, v: np.clip(rgb(dark) * (.55 + .9 * c.mean(1, keepdims=True)), 0, 1)


# ---------------------------------------------------------------- shared body pieces
F = Figure('npc_' + WHO, OUT, 1024)
HANDS = lambda p, b: base(b) == 'hand'


def add_skin(forearm=None, feet=False, neck=.085):
    h = region(lambda p, b: base(b) in ('Head', 'neck_01', 'spine_03', 'clavicle') and p.z > CHIN - neck and abs(p.x) < .13, fill=False)
    F.add('head', h, 1800, skin_colour, tex=True, density=2.1, keep_uv=True)
    F.add('eyes', eyes, 260, lambda p, a, c, v: c, tex=True, density=2.4, keep_uv=True)
    for m in brows.data.materials:
        for n in m.node_tree.nodes:
            if n.type == 'BSDF_PRINCIPLED':
                for l in list(n.inputs['Base Color'].links):
                    m.node_tree.links.remove(l)
    F.add('brows', brows, 260, solid('#2A1C16' if WHO != 'gupta' else '#6B645D', 0), density=1.6, flat=True)
    cut = forearm or .04
    for s, side in LR:
        w, e = BONE['hand_' + side][0], BONE['lowerarm_' + side][0]
        ax = (e - w).normalized()
        sh = (BONE['upperarm_' + side][0] - e).normalized()  # on a bent arm the cut along the forearm is not enough
        o = region(lambda p, b: p.x * s > 0 and base(b) in ('hand', 'lowerarm', 'upperarm') and (p - w).dot(ax) < cut and (not POLICE or base(b) != 'upperarm' or (p - e).dot(sh) < .13), fill=False)
        F.add('hand_' + side, o, 420 if not forearm else 640, skin_colour_body, tex=True, density=1.15, keep_uv=True)
    if feet:
        o = region(lambda p, b: p.z < .16 and base(b) in ('foot', 'calf', 'ball'), fill=False)
        F.add('feet', o, 760, skin_colour_body, tex=True, density=.9, keep_uv=True)


def skin_colour_body(p, a, c, v):
    ref = np.median(c, 0)
    c = np.where((c.max(1) - c.min(1) < .10)[:, None], ref, c)  # the pack's underwear
    return np.clip(c * (rgb(SKIN) * .96 / ref), 0, 1)


def placket(sol, z0, z1, n, colour, r=.0062):
    T = tree(sol)
    b = []
    for i in range(n):
        z = z0 + (z1 - z0) * i / (n - 1)
        hit = T.ray_cast(Vector((.004, -.6, z)), Vector((0, 1, 0)))
        if not hit[0]:
            print('NOHIT', z, [round(f(v.co[k] for v in sol.data.vertices), 3) for f in (min, max) for k in range(3)], len(sol.data.vertices))
            continue
        b.append(ball(hit[0] + Vector((0, -.001, 0)), (r, .003, r), sub=2))
    o = join(b)
    F.add('buttons', o, n * 40, solid(colour, 0))


def leg_tube(s, side, z0, z1, ease, cling, flare, cuff=None, ns=40, nz=60):
    T = tree(region(lambda p, b: p.x * s > .004 and base(b) in ('pelvis', 'thigh', 'calf', 'foot') and p.z < 1.0, fill=False))
    J = [BONE[b + '_' + side][0] for b in ('thigh', 'calf', 'foot')]
    V, prev = [], None
    for i in range(nz):
        z = z1 + (z0 - z1) * i / (nz - 1)
        a_, b_ = (J[0], J[1]) if z > J[1].z else (J[1], J[2])
        c = a_.lerp(b_, min(max((a_.z - z) / (a_.z - b_.z), 0), 1))
        c = Vector((c.x, c.y, z))
        R = []
        for k in range(ns):
            a = 2 * math.pi * k / ns
            hit = T.ray_cast(c, Vector((math.cos(a), math.sin(a), 0)), .2)
            R.append((hit[3] if hit[0] else .06) + ease)
        R = [(R[k - 1] + R[k] + R[(k + 1) % ns]) / 3 for k in range(ns)]
        if prev:
            dz = (z1 - z0) / (nz - 1)
            R = [max(r, q - dz * cling + dz * flare) for r, q in zip(R, prev)]
        prev = R
        k_ = 1 if not cuff else 1 - (1 - cuff) * smooth01(z0 + .14, z0 + .015, z)
        V += [c + Vector((math.cos(2 * math.pi * k / ns), math.sin(2 * math.pi * k / ns), 0)) * R[k] * k_ for k in range(ns)]
    Fc = [(i * ns + k, (i + 1) * ns + k, (i + 1) * ns + (k + 1) % ns, i * ns + (k + 1) % ns) for i in range(nz - 1) for k in range(ns)]
    Fc += [tuple(range(ns)), tuple(range(len(V) - ns, len(V)))[::-1]]
    return new_object('leg', V, Fc)


def legs(colour, z0=.075, ease=.012, cling=.10, flare=0.0, cuff=None, tris=1100, amp=.004, name='trousers'):
    hip = region(lambda p, b: base(b) in ('pelvis', 'thigh', 'spine_01') and .80 < p.z < 1.04, .012)

    def f(p, n):
        return (amp * fbm(p, (10, 10, 3), 5) + amp * 1.2 * math.exp(-((p.z - .52) / .08) ** 2) * math.sin(p.z * 80 + p.x * 30 + 2 * fbm(p, (8, 8, 8)))
                + amp * smooth01(.28, .12, p.z) * math.sin(p.z * 100 + 2.5 * fbm(p, (9, 9, 5))))
    o = fuse([hip] + [leg_tube(s, side, z0, .90, ease, cling, flare, cuff) for s, side in LR], .008, 7, f)
    F.add(name, o, tris, colour)
    return o


def shoes(colour, sole='#E8DDC8'):
    for s, side in LR:
        f, t = BONE['foot_' + side][0], BONE['ball_' + side][0] if 'ball_' + side in BONE else None
        x = f.x
        up_ = fuse([tube([(x, .085, .060), (x, .04, .068), (x, -.03, .062), (x * 1.03, -.10, .046), (x * 1.05, -.165, .034), (x * 1.05, -.195, .030)], [(.026, .036), (.040, .052), (.043, .046), (.050, .034), (.043, .022), (.018, .010)], 24),
                    tube([(x, .040, .06), (x, .045, .125)], [(.044, .052), (.043, .050)], 24, 1)], .005, 5)
        F.add('shoe_' + side, up_, 200, solid(colour, .06))
        so = fuse([tube([(x, .100, .013), (x, .05, .013), (x, -.03, .013), (x * 1.03, -.10, .013), (x * 1.05, -.17, .015), (x * 1.05, -.205, .018)], [(.028, .012), (.044, .014), (.043, .014), (.053, .014), (.045, .012), (.018, .006)], 24)], .004, 2)
        F.add('sole_' + side, so, 90, solid(sole, .04))


# ---------------------------------------------------------------- the people
WEIGHT = {}


def hang(p, w):
    """Weights of cloth below the hips: it moves with both legs, more on its own side."""
    z = p.z
    k = smooth01(.98, .72, z) * (.80 if WHO in ('woman_saree', 'gupta') else .92)
    side = smooth01(-.08, .08, p.x)
    low = smooth01(.52, .10, z) * .45
    return {'pelvis': 1 - k, 'thigh_l': k * side * (1 - low), 'thigh_r': k * (1 - side) * (1 - low), 'calf_l': k * side * low, 'calf_r': k * (1 - side) * low}


UPPER = ('spine_01', 'spine_02', 'spine_03', 'clavicle', 'upperarm', 'neck_01', 'pelvis')


def sleeve_tube(side, length, ease, ns=36):
    a, e, w = (BONE[b + '_' + side][0] for b in ('upperarm', 'lowerarm', 'hand'))
    sg = 1 if side == 'l' else -1
    T = tree(region(lambda p, b: p.x * sg > .10 and base(b) in ('upperarm', 'lowerarm', 'clavicle', 'spine_03'), fill=False))
    L1, L2 = (e - a).length, (w - e).length
    total = L1 * min(length, 1) + L2 * max(length - 1, 0)
    V, prev, n_ = [], None, int(total / .008)
    u = Vector((0, -1, 0))
    for i in range(n_ + 1):
        d = .03 + (total - .03) * i / n_
        c = a.lerp(e, d / L1) if d < L1 else e.lerp(w, (d - L1) / L2)
        t = ((e - a).normalized().lerp((w - e).normalized(), smooth01(L1 - .05, L1 + .05, d))).normalized()
        x = (u - t * u.dot(t)).normalized()
        y = t.cross(x)
        R = []
        for k in range(ns):
            q = 2 * math.pi * k / ns
            hit = T.ray_cast(c, x * math.cos(q) + y * math.sin(q), .085)
            R.append(min(hit[3] if hit[0] else .05, .062) + ease)
        for _ in range(3):
            R = [(R[k - 1] + R[k] + R[(k + 1) % ns]) / 3 for k in range(ns)]
        if prev:
            R = [max(r, q - (total / n_) * .07) for r, q in zip(R, prev)]
        prev = R
        V += [c + (x * math.cos(2 * math.pi * k / ns) + y * math.sin(2 * math.pi * k / ns)) * R[k] for k in range(ns)]
    Fc = [(i * ns + k, i * ns + (k + 1) % ns, (i + 1) * ns + (k + 1) % ns, (i + 1) * ns + k) for i in range(n_) for k in range(ns)]
    Fc += [tuple(range(ns))[::-1], tuple(range(len(V) - ns, len(V)))]
    return new_object('sleeve', V, Fc)


def top(hem, sleeve, ease, cling, flare, neck_z, voxel=.0075, folds=None, skirt=None, tris=1700, neck_r=.082, taper=.6):
    """Shirt or kurta: body, sleeves to `sleeve` (0 shoulder, 1 elbow, 2 wrist) and a hanging lower part in one skin."""
    parts = []

    def keep(p, b):
        if p.z > neck_z + .22 * max(p.y, 0) and math.hypot(p.x, p.y - .03) < neck_r + .25 * max(neck_z + .03 - p.z, 0):
            return False
        bb = base(b)
        if bb in ('upperarm', 'lowerarm', 'hand'):
            side = b[-1]
            e, w, a = BONE['lowerarm_' + side][0], BONE['hand_' + side][0], BONE['upperarm_' + side][0]
            return bb == 'upperarm' and (p - a).dot((e - a).normalized()) < (e - a).length * min(sleeve, .3)
        return bb in UPPER and p.z > max(1.0, hem)

    def off(p):
        return ease * (1 - taper * smooth01(neck_z - .05, neck_z - .01, p.z))
    parts.append(region(keep, off, fine=True))
    if sleeve > .3:
        parts += [sleeve_tube(side, sleeve, ease + .004) for _, side in LR]
    if hem < 1.05:
        parts.append(drape(hem, 1.27, ease, cling, flare, skirt))
    return fuse(parts, voxel, 12, folds or cloth_folds()), tris


NECK = tree(region(lambda p, b: base(b) in ('neck_01', 'Head', 'spine_03', 'clavicle') and abs(p.x) < .14, fill=False))


def neck_at(a, z):
    d = Vector((math.cos(a), math.sin(a), 0))
    hit = NECK.ray_cast(Vector((0, .03, z)) + d * .2, -d)
    return .2 - hit[3] if hit[0] else .07


def NR(a, z):
    return min(sum(neck_at(a + math.radians(k * 9), z) for k in range(-3, 4)) / 7, .100)


def collar(sol, colour, z=1.515, leaf=.050, back=175, skin=None):
    """Two folded collar leaves that sit on the neck and rest on the shirt (and on `skin`, where the shirt is cut wide)."""
    T = tree(sol)
    S = tree(skin) if skin else None
    objs = []
    for s, _ in LR:
        V, nu, nv = [], 22, 9
        for i in range(nu):
            t = i / (nu - 1)
            a = math.radians(-90 + s * (5 + back * t))
            topz = z + .030 * smooth01(0, .75, t)
            r = NR(a, topz + .012) + .006
            point = math.exp(-(t / .15) ** 2)
            for j in range(nv):
                q = j / (nv - 1)
                rr = r + .003 + .034 * q ** .8
                p = Vector((rr * math.cos(a) + s * .010 * q * point, .03 + rr * math.sin(a), topz + .004 * math.sin(q * math.pi) - (leaf + .022 * point) * q))
                hit = T.find_nearest(p)
                d = (p - hit[0]).dot(hit[1])
                if d < .005 or q > .75:
                    p = hit[0] + hit[1] * max(min(d, .008), .005)
                hit = S.find_nearest(p) if S else None
                if hit and (p - hit[0]).dot(hit[1]) < .006:
                    p = hit[0] + hit[1] * .006
                V.append(p)
        o = new_object('collar', V, [(i * nv + j, i * nv + j + 1, (i + 1) * nv + j + 1, (i + 1) * nv + j) for i in range(nu - 1) for j in range(nv - 1)])
        m = o.modifiers.new('s', 'SMOOTH')
        m.factor, m.iterations = .5, 3
        m = o.modifiers.new('t', 'SOLIDIFY')
        m.thickness, m.offset = .005, 0
        m = o.modifiers.new('s2', 'SUBSURF')
        m.levels = m.render_levels = 1
        objs.append(evaluated(o))
    F.add('collar', join(objs), 420, colour)


def band_collar(colour, z=1.505, h=.034, gap=8):
    V, n = [], 40
    for i in range(n):
        t = i / (n - 1)
        a = math.radians(-90 + gap + (360 - 2 * gap) * t)
        up = z + .035 * math.sin(math.pi * t)
        for q in (0, .33, .66, 1):
            zz = up + h * (q - .35)
            r = NR(a, up + .012) + .006 + .05 * max(up - zz, 0)
            V.append((r * math.cos(a), .03 + r * math.sin(a), zz))
    o = new_object('collar', V, [(i * 4 + j, (i + 1) * 4 + j, (i + 1) * 4 + j + 1, i * 4 + j + 1) for i in range(n - 1) for j in range(3)])
    m = o.modifiers.new('t', 'SOLIDIFY')
    m.thickness, m.offset = .006, 1
    F.add('collar', evaluated(o), 260, colour)


def checks(p, base_, line, step=.034, w=.0045, k=.6, both=True, arm_x=.215):
    out = tone(rgb(base_), p, .04)
    u = np.where(np.abs(p[:, 0]) > arm_x, p[:, 1], np.arctan2(p[:, 1] - YC, p[:, 0]) * .16)
    m = (np.mod(u, step) < w).astype(np.float32)
    if both:
        m = np.maximum(m, np.mod(p[:, 2], step) < w)
    return out * (1 - k * m[:, None]) + rgb(line) * k * m[:, None]


def front_line(p, out, half=.016, z=1.46):
    e = np.abs(np.abs(p[:, 0] - .004) - half) < .0018
    out[e & (p[:, 1] < 0) & (p[:, 2] < z)] *= .74
    return out


def man_shirt():
    cols = [('#7FAACB', '#4F7FA3', '#3B3F4A'), ('#CDA552', '#9C7430', '#4A3B30'), ('#B25F52', '#7E3A32', '#2F343D'), ('#A9BC9E', '#74896A', '#5A4C3E')]
    t = legs(lambda p, a, c, v: tone(rgb(cols[v][2]), p, .07))
    layer(t)
    o, n = top(.845, .80, .012, .12, .07, 1.505)
    F.add('shirt', o, n, lambda p, a, c, v: front_line(p, checks(p, *cols[v][:2])))
    placket(o, .93, 1.42, 6, '#F2EEE4')
    collar(o, lambda p, a, c, v: tone(rgb(cols[v][0]), p, .04))
    pocket(o, lambda p, a, c, v: checks(p, *cols[v][:2]) * .95)
    cull('trousers', o, .835)
    shoes('#3A2A20', '#1E1A18')
    add_skin(forearm=.40)


def man_kurta():
    cols = [('#E9E2D2', '#5A3F2E', '#EFEAE0'), ('#8FB2C4', '#2F3A4E', '#EDE8DC'), ('#D8A24A', '#4B2E28', '#F0EBDF'), ('#C9D0B8', '#39453A', '#EDE8DC')]
    layer(legs(lambda p, a, c, v: tone(rgb(cols[v][2]), p, .05), ease=.014, cling=.12))
    o, n = top(.555, 1.93, .014, .10, .05, 1.505, tris=2100, skirt=lambda a, t, z: .007 * smooth01(.45, 1, t) * math.sin(a * 11 + 2 * math.sin(a * 3)))
    F.add('kurta', o, n, lambda p, a, c, v: front_line(p, tone(rgb(cols[v][0]), p, .05), .013))
    cull('trousers', o, .57)
    layer(o)
    w, n = top(.86, .02, .026, .15, .0, 1.480, neck_r=.092, taper=0, tris=1100, folds=lambda p, n: .002 * fbm(p, (9, 9, 3), 4) - .004 * math.exp(-(p.x / .003) ** 2) * (p.y < 0))

    def vest(p, a, c, v):
        out = tone(rgb(cols[v][1]), p, .10)
        out[(np.abs(p[:, 0]) < .0022) & (p[:, 1] < 0)] *= .45
        return out
    F.add('vest', w, n, vest)
    placket(w, .95, 1.40, 5, '#C9A45A', .0075)
    band_collar(lambda p, a, c, v: tone(rgb(cols[v][0]), p, .04))
    cull('kurta', w, .91, .002)
    shoes('#7A4A2A', '#3A281C')
    add_skin()


def hair_shape(parts, colour='#1E1512', tris=900):
    """The pack's short hair gives the hairline; volume, parting and strands are added."""
    bm = bmesh.new()
    bm.from_mesh(hair_obj.data)  # combed back: no sideburns
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < CHIN + .095 - .55 * (v.co.y - .02) and v.co.y < .06], context='VERTS')
    bm.to_mesh(hair_obj.data)
    bm.free()
    m = hair_obj.modifiers.new('t', 'SOLIDIFY')
    m.thickness, m.offset = .017, 1
    evaluated(hair_obj)
    zt = max(v.co.z for v in hair_obj.data.vertices)

    def strands(p, n):
        a = math.atan2(p.x, zt - .02 - p.z)
        return .0018 * math.sin((p.y * 210 if p.z > zt - .10 else a * 60) + 3 * fbm(p, (14, 14, 14))) - .003 * math.exp(-(p.x / .004) ** 2) * (p.y < .03) * (p.z > zt - .075)
    o = fuse([hair_obj] + parts, .0045, 5, strands)
    F.add('hair_cap', o, tris, solid(colour, .22), density=1.1)


def jewels(o, name='jewel', colour='#D6A63A', tris=200):
    F.add(name, o, tris, solid(colour, .03))


def ring(c, axis, r, w=.004, n=20):
    q = Vector((0, 0, 1)).rotation_difference(axis)
    V, Fc = [], []
    for i in range(n):
        a = 2 * math.pi * i / n
        for k in range(6):
            b = 2 * math.pi * k / 6
            V.append(c + q @ Vector(((r + w * math.cos(b)) * math.cos(a), (r + w * math.cos(b)) * math.sin(a), w * 1.6 * math.sin(b))))
    Fc = [(i * 6 + k, ((i + 1) % n) * 6 + k, ((i + 1) % n) * 6 + (k + 1) % 6, i * 6 + (k + 1) % 6) for i in range(n) for k in range(6)]
    return new_object('ring', V, Fc)


def ornaments(bangle):
    front = tree(body)
    f = front.ray_cast(Vector((0, -.4, 1.692)), Vector((0, 1, 0)))[0]
    jewels(ball(f, (.0052, .002, .0052), sub=2), 'bindi', '#A3121E', 40)
    ears = []
    for s, side in LR:
        e = front.ray_cast(Vector((s * .3, .025, CHIN + .045)), Vector((-s, 0, 0)))[0]
        ears += [ball(e + Vector((s * .002, 0, -.006)), (.005, .005, .006), sub=1), ball(e + Vector((s * .002, 0, -.019)), (.007, .007, .008), sub=2)]
    jewels(join(ears), 'earrings', tris=160)
    R = []
    for s, side in LR:
        w, e = BONE['hand_' + side][0], BONE['lowerarm_' + side][0]
        ax = (e - w).normalized()
        R += [ring(w + ax * k, ax, .031, .0035) for k in (.030, .040, .050)]
    F.add('bangles', join(R), 600, lambda p, a, c, v: tone(rgb(bangle[v]), p, .03))


def woman_saree():
    cols = [('#B3263C', '#D9A740', '#2F5D46'), ('#1F6F78', '#E0B04C', '#A23B52'), ('#D98A2B', '#8C1F3B', '#7A2438'), ('#6B3F86', '#D9B25A', '#C27A2E')]
    skin = region(lambda p, b: base(b) in ('spine_01', 'spine_02', 'spine_03', 'pelvis') and .98 < p.z < 1.28 and abs(p.x) < .19, fill=False)
    F.add('waist', skin, 260, skin_colour_body, tex=True, density=.8, keep_uv=True)
    b, n = top(1.205, .62, .007, 0, 0, 1.425, voxel=.006, neck_r=.098, tris=1000, folds=cloth_folds(.0016, .002))

    def blouse(p, a, c, v):
        out = tone(rgb(cols[v][2]), p, .05)
        ax = np.abs(p[:, 0])
        e = (ax > .19) & (p[:, 2] < p[ax > .19][:, 2].min() + .022)
        out[e] = rgb(cols[v][1])
        return out
    F.add('blouse', b, n, blouse)

    def pleats(a, t, z):
        d = (a - 1.5 * math.pi) / .55
        m = math.exp(-d * d) * smooth01(0, .12, t)
        return m * (.012 * math.sin(a * 34) + .010) + .008 * smooth01(.2, 1, t) * math.sin(a * 9 + 2 * t)
    sk = drape(.030, 1.045, .012, .10, .06, pleats, ns=160, nz=90)
    sk = fuse([sk], .0068, 2, lambda p, n: .0025 * fbm(p, (8, 8, 2.5), 2))

    def saree(p, a, c, v):
        out = tone(rgb(cols[v][0]), p, .05)
        z = p[:, 2]
        th = np.arctan2(p[:, 1] - YC, p[:, 0])
        out[(z < .115)] = tone(rgb(cols[v][1]), p[z < .115], .05)
        out[(z < .100) & (z > .088)] = rgb(cols[v][0])
        dots = (np.mod(th * .2 + np.floor(z / .07) * .035, .07) - .035) ** 2 + (np.mod(z, .07) - .035) ** 2 < .0065 ** 2
        out[dots & (z > .13)] = rgb(cols[v][1])
        return out
    F.add('skirt', sk, 1700, saree)
    solid_ = join([link(o.copy()) for o in (b, sk, skin)])
    path = [((-.16, -.03, 1.00), (0, 0, -1), .8), ((-.09, -.13, 1.07), (.35, 0, -1), 1), ((-.01, -.15, 1.17), (.55, 0, -.9), 1.05), ((.055, -.15, 1.28), (.75, 0, -.7), .92), ((.100, -.09, 1.38), (.95, 0, -.3), .62), ((.110, .00, 1.45), (1, .1, 0), .45),
            ((.110, .10, 1.44), (1, 0, 0), .45), ((.10, .17, 1.28), (1, 0, 0), .72), ((.09, .17, 1.05), (1, 0, 0), .95), ((.08, .20, .80), (1, 0, 0), 1.05), ((.08, .22, .56), (1, 0, 0), 1.1)]
    hi, lo = sash(path, solid_, .27, pleats=6, depth=.004, low=(46, 7))
    D.objects.remove(solid_)

    def pallu(p, a, c, v):
        out = tone(rgb(cols[v][0]), p, .05)
        u, t = a[:, 0], a[:, 1]
        edge = (np.minimum(u, 1 - u) < .10) | (t > .93)
        out[edge] = tone(rgb(cols[v][1]), p[edge], .05)
        s_ = (np.minimum(u, 1 - u) > .125) & (np.minimum(u, 1 - u) < .15)
        out[s_] = rgb(cols[v][1])
        dots = (np.mod(u * .235 + np.floor(t * 24) * .03, .06) - .03) ** 2 + ((np.mod(t * 24, 1) - .5) * .06) ** 2 < .0062 ** 2
        out[dots & ~edge] = rgb(cols[v][1])
        return out
    F.add('sash', hi, 0, pallu, low=lo)
    zt = max(v.co.z for v in hair_obj.data.vertices)
    hair_shape([ball((0, .135, zt - .125), (.056, .046, .052))])
    ornaments([cols[i][1] for i in range(4)])
    add_skin(forearm=.40, feet=True, neck=.17)


def woman_salwar():
    cols = [('#2F8F83', '#F0C35A', '#F1E6CF'), ('#C2476B', '#F3D9A4', '#3B3157'), ('#E0A030', '#A8324A', '#8E2B45'), ('#5873B8', '#F2DDB0', '#E9E0CE')]
    layer(legs(lambda p, a, c, v: tone(rgb(cols[v][2]), p, .05), z0=.085, ease=.016, cling=.05, flare=.0, cuff=.66, amp=.005))
    k, n = top(.50, .72, .012, .10, .15, 1.430, neck_r=.092, tris=1900, skirt=lambda a, t, z: .011 * smooth01(.35, 1, t) * math.sin(a * 10 + math.sin(a * 2)))

    def kurti(p, a, c, v):
        out = tone(rgb(cols[v][0]), p, .05)
        ax, z = np.abs(p[:, 0]), p[:, 2]
        th = np.arctan2(p[:, 1] - YC, p[:, 0]) * .2
        f = (np.mod(th + np.floor(z / .055) * .0275, .055) - .0275) ** 2 + (np.mod(z, .055) - .0275) ** 2
        out[(f < .0060 ** 2)] = rgb(cols[v][1])
        yoke = (p[:, 1] < .02) & (ax < .036) & (z > 1.22)
        out[yoke] = tone(rgb(cols[v][1]), p[yoke], .05)
        out[(p[:, 1] < .02) & (ax < .028) & (z > 1.23)] = rgb(cols[v][0]) * .85
        sl = ax > .20
        hem = (z < .535) | (sl & (z < p[sl][:, 2].min() + .024))
        out[hem] = tone(rgb(cols[v][1]), p[hem], .05)
        return out
    F.add('kurti', k, n, kurti)
    cull('trousers', k, .515)
    path = [((.105, .22, .80), (1, 0, 0), 1), ((.105, .17, 1.08), (1, 0, 0), .9), ((.108, .13, 1.33), (1, 0, 0), .75), ((.095, .045, 1.455), (1, 0, 0), .55), ((.088, -.05, 1.395), (1, 0, -.15), .58), ((.070, -.12, 1.31), (.9, 0, -.5), .62),
            ((.038, -.15, 1.25), (.5, 0, -.9), .66), ((0, -.15, 1.232), (0, 0, -1), .68),
            ((-.038, -.15, 1.25), (-.5, 0, -.9), .66), ((-.070, -.12, 1.31), (-.9, 0, -.5), .62), ((-.088, -.05, 1.395), (-1, 0, -.15), .58), ((-.095, .045, 1.455), (-1, 0, 0), .55), ((-.108, .13, 1.33), (-1, 0, 0), .75), ((-.105, .17, 1.08), (-1, 0, 0), .9), ((-.105, .22, .80), (-1, 0, 0), 1)]
    hi, lo = sash(path, k, .15, pleats=4, depth=.0045, n=140, m=22, low=(64, 7), lift=.020)

    def dupatta(p, a, c, v):
        out = tone(rgb(cols[v][2]), p, .05)
        u, t = a[:, 0], a[:, 1]
        e = (np.minimum(u, 1 - u) < .09) | (np.minimum(t, 1 - t) < .035)
        out[e] = tone(rgb(cols[v][1]), p[e], .05)
        return out
    F.add('sash', hi, 0, dupatta, low=lo)
    zt = max(v.co.z for v in hair_obj.data.vertices)
    braid = []
    from kit import Kit
    T = tree(join([link(o.copy()) for o in (k, hi)]))
    front = lambda x, z: T.ray_cast(Vector((x, -.6, z)), Vector((0, 1, 0)))[0].y - .020
    zn = zt - .135
    line = Kit.spline([(0, .125, zn), (-.055, .100, zn - .045), (-.083, .030, zn - .085), (-.082, front(-.082, 1.38), 1.385), (-.080, front(-.080, 1.29), 1.29), (-.078, front(-.078, 1.19), 1.19), (-.078, front(-.078, 1.10), 1.10)], 8)
    pts = [Vector(q) for q in line]
    for i in range(34):  # plait brought forward over the right shoulder
        t = i / 33
        d, j = t * sum((b - a).length for a, b in zip(pts, pts[1:])), 0
        while j < len(pts) - 2 and d > (pts[j + 1] - pts[j]).length:
            d -= (pts[j + 1] - pts[j]).length
            j += 1
        c = pts[j].lerp(pts[j + 1], min(d / max((pts[j + 1] - pts[j]).length, 1e-6), 1))
        braid.append(ball(c + Vector((.007 * (-1) ** i, 0, 0)), (.021 - .006 * t, .019 - .005 * t, .021), (0, .5 * (-1) ** i, 0)))
    braid.append(ball(pts[-1] + Vector((0, 0, -.030)), (.010, .010, .030)))
    hair_shape(braid, tris=2300)
    ornaments([cols[i][1] for i in range(4)])
    shoes('#8A4B34', '#5B3626')
    add_skin(forearm=.40, neck=.13)


def gupta():
    def fold(a, t, z):
        d = (a - 1.5 * math.pi) / .35
        return .012 * math.exp(-d * d) * (1 + math.sin(a * 30)) + .009 * smooth01(.2, 1, t) * math.sin(a * 8 + 1.5 * math.sin(a * 3))
    sk = fuse([drape(.10, 1.03, .010, .05, .02, fold, ns=130)], .0075, 3, lambda p, n: .003 * fbm(p, (8, 8, 2.5), 2))

    def lungi(p, a, c, v):
        out = checks(p, '#3F6C94', '#E8E2D2', .055, .006, .75, arm_x=9)
        th = np.arctan2(p[:, 1] - YC, p[:, 0]) * .16
        m = ((np.mod(th - .02, .055) < .003) | (np.mod(p[:, 2] - .02, .055) < .003))
        out[m] = out[m] * .4 + rgb('#1E3049') * .6
        return out
    F.add('skirt', sk, 1300, lungi)
    layer(sk)
    o, n = top(.80, .82, .013, .22, .0, 1.500, neck_r=.088)
    F.add('kurta', o, n, lambda p, a, c, v: front_line(p, tone(rgb('#E6DCC4'), p, .06), .013))
    placket(o, 1.24, 1.42, 3, '#8A6A44')
    band_collar(lambda p, a, c, v: tone(rgb('#DDD2B8'), p, .04))
    cull('skirt', o, .86)
    path = [((.125, -.13, 1.10), (1, 0, 0), 1), ((.115, -.13, 1.27), (1, 0, 0), .9), ((.095, -.06, 1.43), (1, 0, 0), .75), ((.085, .04, 1.505), (1, .3, 0), .65), ((.055, .110, 1.49), (.5, .2, -1), .65),
            ((0, .130, 1.475), (0, 0, -1), .7), ((-.055, .110, 1.49), (-.5, .2, -1), .65), ((-.085, .04, 1.505), (-1, .3, 0), .65), ((-.095, -.06, 1.43), (-1, 0, 0), .75), ((-.115, -.13, 1.27), (-1, 0, 0), .9), ((-.125, -.13, 1.06), (-1, 0, 0), 1)]
    hi, lo = sash(path, o, .105, pleats=3, depth=.0045, n=120, m=18, low=(48, 5))

    def gamcha(p, a, c, v):
        u, t = a[:, 0] * .105, a[:, 1] * 1.25
        out = tone(rgb('#C23A2E'), p, .05)
        m = (np.mod(u, .021) < .005) | (np.mod(t, .021) < .005)
        out[m] = out[m] * .25 + rgb('#F1E8D6') * .75
        out[np.minimum(a[:, 1], 1 - a[:, 1]) < .02] = rgb('#F1E8D6')
        return out
    F.add('sash', hi, 0, gamcha, low=lo)
    front = tree(body)
    lip = lambda x, z: front.ray_cast(Vector((x, -.4, z)), Vector((0, 1, 0)))[0]
    zl = CHIN + .062
    M_ = []
    for s, _ in LR:  # full moustache
        pts = [lip(s * x, zl + dz) + Vector((0, -.002, 0)) for x, dz in ((.002, .004), (.014, .003), (.027, -.004), (.038, -.007), (.044, -.001))]
        M_.append(tube(pts, [.0055, .0075, .0068, .0045, .0015], 12, 5))
    F.add('extra_head', fuse(M_, .0016, 2, lambda p, n: .0007 * math.sin(p.x * 900 + p.z * 500)), 260, solid('#57504A', .2), density=1.6)
    # kettle hanging from the right fist
    h = (BONE['middle_01_r'][0] + BONE['index_01_r'][0]) / 2 + Vector((0, -.012, -.020))
    k = h + Vector((0, 0, -.135))
    P = lambda x, y, z: k + Vector((x, y, z))
    pot = fuse([tube([P(0, 0, z) for z in (-.085, -.075, -.03, .02, .055, .066)], [.070, .080, .088, .074, .048, .040], 40, 5),
                tube([P(0, 0, z) for z in (.060, .070, .078)], [.044, .042, .012], 32, 3), ball(P(0, 0, .088), (.010, .010, .010)),
                tube([P(0, -.07, -.045), P(0, -.110, -.015), P(0, -.128, .040), P(0, -.150, .058)], [.019, .015, .011, .010], 18)], .004, 3)

    def metal(p, a, c, v):
        out = tone(rgb('#B9BBBC'), p, .10)
        low_ = np.clip((k.z - .02 - p[:, 2]) / .07, 0, 1)[:, None]
        return out * (1 - .55 * low_)  # soot
    F.add('kettle', pot, 700, metal)
    grip = tube([P(0, .062, .035), P(0, .072, .085), P(0, .045, .128), P(0, 0, .138), P(0, -.045, .128), P(0, -.072, .085), P(0, -.062, .035)], [.0055] * 7, 10, 5)
    F.add('kettle_grip', grip, 220, solid('#4A3B32'))
    add_skin(forearm=.40, feet=True)
    for s, side in LR:  # chappals
        x = BONE['foot_' + side][0].x
        so = fuse([tube([(x, .105, .008), (x, .05, .008), (x, -.03, .008), (x * 1.04, -.11, .008), (x * 1.06, -.175, .008), (x * 1.06, -.205, .008)], [(.028, .010), (.044, .012), (.044, .012), (.056, .012), (.047, .010), (.018, .006)], 24)], .004, 2)
        F.add('sole_' + side, so, 90, solid('#5A3A28'))


def pocket(sol, colour, c=(.082, 1.300), w=.092, h=.105):
    T = tree(sol)
    n = 12
    V = []
    for j in range(n):
        for i in range(n):
            x, z = c[0] + w * (i / (n - 1) - .5), c[1] + h * (.5 - j / (n - 1))
            if j == n - 1:
                z -= .010 * (1 - abs(i / (n - 1) - .5) * 2)
            hit = T.ray_cast(Vector((x, -.6, z)), Vector((0, 1, 0)))
            V.append(hit[0] + Vector((0, -.0045, 0)))
    o = new_object('pocket', V, [(j * n + i, (j + 1) * n + i, (j + 1) * n + i + 1, j * n + i + 1) for j in range(n - 1) for i in range(n - 1)])
    m = o.modifiers.new('t', 'SOLIDIFY')
    m.thickness = .005
    evaluated(o)
    F.add('pocket', o, 60, colour)


if POLICE:
    exec(compile(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'npc_police.py'), encoding='utf-8').read(), 'npc_police.py', 'exec'))
globals()[WHO]()

if not FEM:
    F.add('hair', hair_obj, 1100 if not SOLO else 500, hair_colour('#2A1E19' if WHO != 'gupta' else '#8A857E'), tex=True, density=1.2, keep_uv=True)

# ---------------------------------------------------------------- bake, skin, export
F.bake(apart=('hand',) if POLICE else ('hand', 'bangles', 'kettle', 'trousers'))
low = F.low
HANGING = {'skirt', 'shirt', 'kurta', 'kurti', 'sash', 'vest'}
names = [p['name'] for p in F.pieces]
vert_piece = {}
for f, d in zip(low.data.polygons, low.data.attributes['piece'].data):
    for v in f.vertices:
        vert_piece[v] = names[d.value]
low.vertex_groups.clear()
vg = {b: low.vertex_groups.new(name=b) for b in sorted(KEEP)}
for v in low.data.vertices:
    n = vert_piece.get(v.index, '')
    if (n in ('head', 'eyes', 'brows', 'hair', 'extra_head', 'bindi', 'earrings') or n.startswith(('cap', 'glasses', 'moustache'))) and v.co.z > CHIN - .01:
        w = {'Head': 1}
    elif n.startswith(('shoe', 'sole')):
        w = {'foot_' + ('l' if v.co.x > 0 else 'r'): 1}
    elif n.startswith('kettle'):
        w = {'hand_r': 1}
    else:
        arms = n.startswith('hand') or n.startswith('armband') or n in ('bangles', 'shirt', 'kurta', 'kurti', 'blouse') and (v.co.z > 1.30 or (on_arm(v.co) and (v.co.z > 1.12 or n == 'bangles' or WHO == 'man_kurta' and kd_trunk.find(v.co)[2] > .05)))
        w = near_weights(v.co, 6 if arms else 10, arms)
        if n in HANGING and v.co.z < 1.02 and not arms:
            h, k = hang(v.co, w), smooth01(1.02, .92, v.co.z)
            t = sum(w.values())
            w = {b: w.get(b, 0) / t * (1 - k) + h.get(b, 0) * k for b in set(w) | set(h)}
    best = sorted(w.items(), key=lambda q: -q[1])[:4]
    t = sum(x for _, x in best)
    for b, x in best:
        vg[b].add([v.index], x / t, 'REPLACE')
bpy.context.view_layer.objects.active = arm
bpy.ops.object.select_all(action='DESELECT')
arm.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
for b in list(arm.data.edit_bones):
    if b.name not in KEEP:
        arm.data.edit_bones.remove(b)
bpy.ops.object.mode_set(mode='OBJECT')
if arm.animation_data:
    arm.animation_data_clear()
for o in list(D.objects):
    if o not in (arm, low):
        D.objects.remove(o)
for a in ('piece', 'par', 'pidv'):
    low.data.attributes.remove(low.data.attributes[a])
arm.data.transform(Matrix.Scale(SIZE, 4))
low.data.transform(Matrix.Scale(SIZE, 4))
arm.matrix_world = Matrix()
low, far = export(F, arm, f'{OUT}/npc_{WHO}.glb', 2000)
VAR = 1 if SOLO else 4
extra = [F.material(v) for v in range(1, VAR)]

if '--render' in args:
    def step(a, deg):
        pb = a.pose.bones
        for pbn in pb:
            pbn.rotation_mode = 'QUATERNION'

        def tw(n, d):
            h = pb[n].matrix.translation.copy()
            pb[n].matrix = Matrix.Translation(h) @ Matrix.Rotation(math.radians(d), 4, 'X') @ Matrix.Translation(-h) @ pb[n].matrix
            bpy.context.view_layer.update()
        for s, side in LR:
            tw('thigh_' + side, -s * deg)
            tw('calf_' + side, deg * (.5 if s > 0 else 1.1))
            if not SOLO:
                tw('upperarm_' + side, s * deg * .8)
                tw('lowerarm_' + side, -deg * .5)
    far.hide_render = True
    copies = [(arm, low)]
    for k, mat in enumerate([low.data.materials[0], *extra] if VAR > 1 else [low.data.materials[0]] * 3):
        if k == 0:
            continue
        a2, l2 = link(arm.copy()), link(low.copy())
        l2.data = low.data.copy()
        l2.data.materials[0] = mat
        l2.parent = a2
        l2.modifiers[0].object = a2
        copies.append((a2, l2))
    for k, (a, _) in enumerate(copies):
        a.location.x = -k * .95
        a.rotation_mode = 'XYZ'
        a.rotation_euler.z = math.radians((-22, 25, 172, 95)[k] if VAR > 1 else (-22, 172, 95)[k])
        if k in (1, 2, 3) and not SOLO:
            step(a, 20 if WHO != 'woman_saree' else 11)
    w = (len(copies) - 1) * .95 / 2
    V = [(f'p_{WHO}', (-w, -6.4, 1.25), (-w, 0, .87), 60), (f'pf_{WHO}', (.36, -1.35, 1.58 * SIZE / .95), (-.02, 0, 1.46 * SIZE / .95), 58)]
    studio(None, OUT, V, res=(1000, 620), samples=14, sun=2.2)
if WHO == 'tiwari':
    for o in list(D.objects):
        if o not in (arm, low, far):
            D.objects.remove(o)
    arm.location.x, arm.rotation_euler.z, arm.rotation_mode = 0, 0, 'XYZ'
    arm.rotation_euler = (0, 0, 0)
    bpy.context.view_layer.update()
    ride(arm, (low, far), f'{OUT}/npc_tiwari_ride.glb')
    if '--render' in args:
        bpy.ops.import_scene.gltf(filepath=f'{OUT}/veh_police_bike.glb')
        far.hide_render = True
        studio(None, OUT, [('p_ride_front', (2.1, -3.5, 1.6), (0, .02, .95), 46), ('p_ride_side', (5.6, .1, 1.1), (0, .10, .95), 60), ('p_ride_hand', (.9, -1.5, 1.75), (.12, -.12, 1.16), 46), ('p_ride_back', (-1.7, 3.3, 1.9), (0, .15, .95), 48)], res=(800, 620), samples=12, sun=2.2)
