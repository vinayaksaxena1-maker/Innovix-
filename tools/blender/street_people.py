"""Gupta ji and the four walkers. Usage:
  blender --background --factory-startup --python street_people.py -- <out> <base folder with Superhero_*_FullBody.gltf> [--render]

Heads and hands come from Quaternius Universal Base Characters (CC0); hair, clothes and everything else is built here.
Nodes: body, head, arm_l, arm_r, leg_l, leg_r, each with its origin on the joint. Game space: +X left, +Y up, +Z forward.
"""
import math
import os
import sys
import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from forms import vloft  # noqa: E402
from kit import Kit, save_asset, srgb, studio  # noqa: E402
from street_palette import STREET  # noqa: E402
from variants import VARIANTS, palette  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:]
OUT, BASE = os.path.abspath(args[0]), args[1]
LR = ((1, 'l'), (-1, 'r'))
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
D = bpy.data.objects
SRC = {}
for g, cz in (('Male', 1.68), ('Female', 1.64)):
    old = set(D)
    bpy.ops.import_scene.gltf(filepath=f'{BASE}/Superhero_{g}_FullBody.gltf')
    new = [o for o in D if o not in old]
    pick = lambda p: next(o for o in new if o.type == 'MESH' and o.name.lower().startswith(p))
    SRC[g] = dict(body=pick('superhero'), eyes=pick('eyes'), brows=pick('eyebrows'), cz=cz, all=new)


# ---------------------------------------------------------------- one face texture: man left, woman right
def bake_faces(path):
    cam = D.new('c', bpy.data.cameras.new('c'))
    sc.collection.objects.link(cam)
    cam.data.type, cam.data.ortho_scale = 'ORTHO', .30
    cam.rotation_euler = (math.pi / 2, 0, 0)
    w = bpy.data.worlds.new('flat')
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1)
    sc.world, sc.camera = w, cam
    r = sc.render
    r.engine, r.resolution_x, r.resolution_y = 'CYCLES', 256, 256
    sc.cycles.samples = 32
    sc.view_settings.view_transform = 'Standard'
    half = []
    for g, s in SRC.items():
        for o in D:
            o.hide_render = not (o in s['all'] and not o.name.startswith('Icosphere'))
        for node in s['brows'].data.materials[0].node_tree.nodes:
            if node.type == 'BSDF_PRINCIPLED':
                for link in list(node.inputs['Base Color'].links):
                    node.id_data.links.remove(link)
                node.inputs['Base Color'].default_value = (.012, .008, .006, 1)
        # softer look: thinner brows with the inner ends raised
        zb, thin = (1.708, .75) if g == 'Male' else (1.668, .60)
        for v in s['brows'].data.vertices:
            if v.co.z > zb:
                v.co = (v.co.x, v.co.y - .003, zb + .009 + (v.co.z - zb - .009) * thin + (.11 if g == 'Male' else .07) * (.034 - abs(v.co.x)))
        zm = 1.622 if g == 'Male' else 1.585  # a hint of a smile
        for v in s['body'].data.vertices:
            if v.co.y < -.05:
                v.co.z += .0065 * math.exp(-((abs(v.co.x) - .026) / .012) ** 2 - ((v.co.z - zm) / .013) ** 2)
        r.film_transparent = True
        cam.location = (0, -2, s['cz'])
        r.filepath = f'{OUT}/face_{g}.png'
        bpy.ops.render.render(write_still=True)
        im = bpy.data.images.load(r.filepath)
        a = np.array(im.pixels[:], np.float32).reshape(256, 256, 4)
        cheek = a[88:104, 92:108, :3].reshape(-1, 3).mean(0) if g == 'Male' else a[92:106, 92:106, :3].reshape(-1, 3).mean(0)
        a[..., :3] = a[..., :3] * a[..., 3:] + cheek * (1 - a[..., 3:])
        a[..., 3] = 1
        a[..., :3] = np.clip(a[..., :3] * np.array(srgb(STREET['skin'][0])) / cheek, 0, 1)
        half.append(a)
    sc.render.film_transparent = False
    a = np.concatenate(half, 1)
    img = bpy.data.images.new('faces', 512, 256)
    img.pixels.foreach_set(a.ravel())
    img.filepath_raw, img.file_format = path, 'PNG'
    img.save()
    D.remove(cam)


FACES = f'{OUT}/kr_faces.png'
bake_faces(FACES)


# ---------------------------------------------------------------- pieces cut from the base bodies, kept in Blender space
def cut(objs, keep, tris, move=None, smooth=0):
    bm = bmesh.new()
    for o in objs:
        bm.from_mesh(o.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not all(keep(v.co) for v in f.verts)], context='FACES')
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.0003)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.normal_update()
    if move:
        for v, co in [(v, v.co + v.normal * move(v.co)) for v in bm.verts]:
            v.co = co
    for _ in range(smooth):
        bmesh.ops.smooth_vert(bm, verts=[v for v in bm.verts if not v.is_boundary], factor=.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    me = bpy.data.meshes.new('t')
    n = len(bm.faces)
    bm.to_mesh(me)
    bm.free()
    o = D.new('t', me)
    sc.collection.objects.link(o)
    m = o.modifiers.new('d', 'DECIMATE')
    m.ratio = min(1, tris / n)
    ev = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    V, F = [v.co.copy() for v in ev.vertices], [list(p.vertices) for p in ev.polygons]
    D.remove(o)
    return V, F


def interp(x, table):
    for (a, p), (b, q) in zip(table, table[1:]):
        if x <= b:
            return p + (q - p) * min(max((x - a) / (b - a), 0), 1)
    return table[-1][1]


HAIRLINE = {'Male': [(-.10, 1.752), (-.075, 1.748), (-.045, 1.735), (-.026, 1.685), (-.008, 1.705), (.018, 1.712), (.036, 1.660), (.06, 1.605), (.12, 1.580)],
            'Female': [(-.10, 1.726), (-.075, 1.722), (-.045, 1.700), (-.026, 1.655), (-.005, 1.668), (.018, 1.672), (.036, 1.620), (.06, 1.565), (.12, 1.545)]}
HEAD, HAIR, HAND = {}, {}, {}
for g, s in SRC.items():
    line = lambda p: p.z - interp(p.y, HAIRLINE[g]) - (.006 * math.sin(p.x * 120 + 1) * (p.y < -.04) if g == 'Male' else 0)
    chin = 1.575 if g == 'Male' else 1.535
    low = chin - .075
    neck = lambda p: p.z > chin + .012 or p.y < -.045 and p.z > chin - .02 or math.hypot(p.x, p.y - .030) < .068
    ok = lambda p: p.z > low and abs(p.x) < .115 and line(p) < .028 and neck(p)
    V, F = cut([s['body']], ok, 500 if g == 'Male' else 450)
    e = cut([s['eyes']], lambda p: p.y < -.045, 70)
    HEAD[g] = (V + e[0], F + [[i + len(V) for i in f] for f in e[1]])
    thick = .014 if g == 'Male' else .024
    part = lambda p: 0 if g == 'Male' or p.y > .03 else .010 * max(0, 1 - abs(p.x) / .012)
    ear = .084 if g == 'Male' else .080
    scalp = lambda p: abs(p.x) < .13 and line(p) > -.004 and not (abs(p.x) > ear and p.z < (1.722 if g == 'Male' else 1.682) and p.y < .045)

    def volume(p):
        h = max(line(p), 0)
        v = .003 + min(h * .55, thick) - part(p)
        if g == 'Male':  # side-swept front
            v += min(h * .6, .016) * max(0, min(1, (.02 - p.y) / .09)) * (.75 + .25 * math.sin(p.x * 95 + p.y * 40)) * (1.1 - p.x * 3)
        return v
    HAIR[g] = cut([s['body']], scalp, 300 if g == 'Male' else 270, volume, 1)
    if g == 'Male':
        a = cut([s['body']], lambda p: ok(p) or p.z > 1.70 and abs(p.x) < .115, 560)
        HEAD['Bald'] = (a[0] + e[0], a[1] + [[i + len(a[0]) for i in f] for f in e[1]])
        HAIR['Bald'] = cut([s['body']], lambda p: scalp(p) and p.y > -.030 and p.z < 1.752 - max(0, .03 - p.y) * .25, 220, lambda p: .004 + min(max(line(p), 0) * .5, .016) * min(1, max(0, 1.756 - p.z) / .02), 1)
    HAND[g] = cut([s['body']], lambda p: p.x > (.715 if g == 'Male' else .655), 130)
    print('HAND', g, [round(f(v[i] for v in HAND[g][0]), 3) for f in (min, max) for i in range(3)], len(HEAD[g][1]), len(HAIR[g][1]), len(HAND[g][1]))
for s in SRC.values():
    for o in s['all']:
        D.remove(o)


class Person:
    """Shared body plan. s = size against the base character, sh = shoulder joint, hip = hip joint."""

    def __init__(self, name, g, s, variant=0, wide=1.0):
        self.name, self.g, self.s, self.limit = name, g, s, 3000
        cz, off = SRC[g]['cz'], 0 if g == 'Male' else .5
        self.K = Kit(palette(name, variant), lambda x, y, z: ((x / s / .30 + .5) * .5 + off, (y / s - cz) / .30 + .5))
        self.sh = Vector((.188 * wide, 1.448 * s, -.045)) if g == 'Male' else Vector((.158, 1.415 * s, -.035))
        self.hip = Vector((.088, .50 * 1.81 * s, -.03))
        self.neck = (1.575 if g == 'Male' else 1.535) * s - .045
        self.K.node('body')

    def part(self, node):
        K = self.K
        if node not in K.nodes:
            side = 1 if node.endswith('_l') else -1
            at = {'head': (0, self.neck, -.03), 'arm': (side * self.sh.x, self.sh.y, self.sh.z), 'leg': (side * self.hip.x, self.hip.y, self.hip.z)}.get(node.split('_')[0], (0, 0, 0))
            K.node(node, at, None if node == 'body' else 'body')
        K.cur = node

    def put(self, mat, mesh):
        V, F = mesh
        self.K.emit(mat, [(v[0] * self.s, v[2] * self.s, -v[1] * self.s) for v in V], F)

    def head(self, hair='hair', kind=None):
        self.part('head')
        self.put('livery', HEAD[kind or self.g])
        self.put(hair, HAIR[kind or self.g])

    def arm(self, s, sleeve, elbow, wrist, r=(.062, .050, .040), short=False, curl=30, turn=0):
        """elbow and wrist are given for the left side; short sleeves show the forearm."""
        K = self.K
        self.part('arm_' + ('l' if s > 0 else 'r'))
        f = lambda p: Vector((s * p[0], p[1], p[2]))
        a, e, w = f(self.sh), f(elbow), f(wrist)
        top, cap = a + Vector((s * -.062, .010, 0)), a + Vector((s * -.022, -.010, 0))
        if short:
            m = a.lerp(e, .80)
            K.tube(sleeve, [top, cap, a.lerp(e, .25), m], [r[0] * .45, r[0] * .88, r[0], r[0] * .96], 9, 1)
            K.tube('skin', [a.lerp(e, .6), e, e.lerp(w, .35), w], [r[1] * .82, r[1] * .80, r[1] * .78, r[2] * .70], 8, 1)
        else:
            K.tube(sleeve, [top, cap, a.lerp(e, .25), a.lerp(e, .85), e.lerp(w, .2), w], [r[0] * .45, r[0] * .88, r[0], r[1], r[1] * .97, r[2]], 9, 1)
        # hand: base arm axis +X follows the forearm, palm faces the body
        V, F = HAND[self.g]
        x0 = min(v.x for v in V)
        cy = [sum(v[i] for v in V if v.x < x0 + .02) / max(1, sum(v.x < x0 + .02 for v in V)) for i in (1, 2)]
        d = (w - e).normalized()
        inn = Vector((-s, 0, 0))
        inn = (inn - d * inn.dot(d)).normalized()
        if turn:
            inn = Matrix.Rotation(math.radians(turn * s), 3, d) @ inn
        fwd = d.cross(inn) * s
        if fwd.z < 0 and abs(d.z) < .8:
            fwd = -fwd
        out = []
        for v in V:
            x, y, z = (v.x - x0) * self.s, (v.y - cy[0]) * self.s, (v.z - cy[1]) * self.s
            t = max(0, x - .075)
            c = math.radians(curl) * min(1, t / .06)
            x2 = min(x, .075) + t * math.cos(c)
            out.append(w - d * .012 + d * x2 + fwd * -y + inn * (-z + t * math.sin(c)))
        K.emit('skin', out, F)
        return w, d

    def legs(self, mat, r=(.080, .070, .058), hem=.075, shoe='shade', sole='black', sandal=False, knee=.46):
        K = self.K
        for s, side in LR:
            self.part('leg_' + side)
            x = s * self.hip.x
            if mat:
                K.tube(mat, [(x, self.hip.y + .02, -.03), (x * 1.04, knee, -.015), (x * 1.06, hem, -.035)], r, 10, 2)
            X = x * 1.08
            old, K.M = K.M, Matrix.Translation((X, 0, -.03)) @ Matrix.Rotation(s * .12, 4, 'Y')
            if sandal:
                K.loft(sole, [(-.075, .022, 0, .034, 3), (.02, .022, 0, .036, 3), (.11, .022, 0, .045, 3), (.165, .020, .002, .026, 2.4)], 10, 1)
                K.loft('skin', [(-.066, .088, .02, .028, 2.4), (-.02, .100, .02, .031, 2.4), (.05, .070, .02, .034, 2.4), (.115, .044, .02, .040, 2.6), (.155, .034, .02, .022, 2.2)], 10, 1)
                K.tube(sole, [(-.042, .025, .085), (0, .068, .075), (.042, .025, .085)], .010, 5, 2)
                K.tube('skin', [(0, .03, -.02), (0, .12, -.014)], .034, 7, 1)
            else:
                K.loft(sole, [(-.085, .026, 0, .034, 3), (.0, .022, 0, .037, 3), (.12, .022, 0, .044, 3), (.175, .024, .004, .024, 2.4)], 10, 1)
                K.loft(shoe, [(-.082, .085, .02, .031, 2.4), (-.03, .100, .02, .036, 2.4), (.05, .076, .02, .038, 2.4), (.12, .052, .02, .042, 2.6), (.170, .036, .02, .022, 2.4)], 10, 1)
            K.M = old

    def surf(self, secs, ang, y, off):
        """Point on the outside of a vloft body at an angle (0 = his left, 90 = front)."""
        secs = sorted(secs)
        w, d, z, e = (interp(y, [(q[0], q[k]) for q in secs]) for k in (1, 2, 3, 4))
        a = math.radians(ang)
        ca, sa = math.cos(a), math.sin(a)
        return Vector(((w + off) * math.copysign(abs(ca) ** (2 / e), ca), y, z + (d + off) * math.copysign(abs(sa) ** (2 / e), sa)))

    def sash(self, rows, bands, off=.016, per=1, t=.012, secs=None):
        """Folded cloth strip. rows: pairs of edge points, each (angle, height) on the body or an (x, y, z) point.
        bands: (from, to, colour, columns) across the strip."""
        def column(u):
            pts = []
            for a, b in rows:
                q = [p + (r - p) * u for p, r in zip(a, b)]
                pts.append(Vector(q) if len(q) == 3 else self.surf(secs, q[0], q[1], off))
            return [Vector(q) for q in self.K.spline(pts, per)]
        for u0, u1, mat, cols in bands:
            C = [column(u0 + (u1 - u0) * k / cols) for k in range(cols + 1)]
            V, F, w = [], [], cols + 1
            for i in range(len(C[0])):
                row = [c[i] for c in C]
                up = max(0, (row[0].y - self.sh.y) * 12)
                N = [(Vector((q.x, 0, q.z + .03)).normalized() + Vector((0, up, 0))).normalized() for q in row]
                V += row + [q - n * t for q, n in reversed(list(zip(row, N)))]
            m = w * 2
            for i in range(len(C[0]) - 1):
                F += [(i * m + k, i * m + (k + 1) % m, i * m + m + (k + 1) % m, i * m + m + k) for k in range(m)]
            F += [tuple(range(m)), tuple(range(len(V) - m, len(V)))]
            self.K.emit(mat, V, F)

    def done(self, export=True):
        objs = self.K.build(FACES, sharp=60, look=('kr_faces', .62, 0))
        if export:
            root = save_asset(list(objs.values()), self.name, OUT, self.limit)
        else:
            root = D.new('v', None)
            sc.collection.objects.link(root)
            objs['body'].parent = root
        return root, objs


REST = ((.232, 1.09, -.055), (.236, .865, .030))  # elbow, wrist of a relaxed man


def placket(K, mat, secs, y0, y1, p, w=.012, n=5):
    for i in range(n):
        y = y0 + (y1 - y0) * i / (n - 1)
        K.blob(mat, p.surf(secs, 90, y, .003), (.007, .007, .004), n=5, m=2)


def man_shirt(v=0, export=True):
    p = Person('npc_man_shirt', 'Male', .93, v)
    K = p.K
    secs = [(.80, .172, .128, -.030, 2.7), (.90, .168, .124, -.028, 2.6), (1.02, .164, .118, -.026, 2.5), (1.20, .186, .122, -.030, 2.5), (1.32, .182, .098, -.036, 2.5), (1.385, .120, .070, -.036, 2.2), (1.425, .066, .062, -.032, 2)]
    vloft(K, 'tint_1', secs, 16, 1)
    placket(K, 'white', secs, .88, 1.34, p)
    for s, _ in LR:  # collar and pocket
        K.emit('tint_3', [(s * .008, 1.392, .046), (s * .070, 1.435, .0), (s * .085, 1.392, .018), (s * .050, 1.350, .062), (s * .046, 1.350, .050), (s * .066, 1.420, -.01)], [(0, 1, 2, 3), (0, 3, 4), (1, 2, 5), (2, 3, 4, 5), (0, 4, 5, 1)])
    q = p.surf(secs, 60, 1.19, .003)
    K.box('tint_3', q, (.075, .085, .008), (0, .52, 0), 0)
    K.rod('blue', q + Vector((.012, .02, .006)), q + Vector((.012, .058, .006)), .005, 4)
    p.legs('tint_2', shoe='wood_dark')
    p.head()
    for s, _ in LR:
        p.arm(s, 'tint_1', *REST, short=True)
    p.part('arm_l')
    K.tube('steel', [(.236 + .034 * math.cos(a), .885, .020 + .034 * math.sin(a)) for a in [i * math.pi / 4 for i in range(9)]], .008, 4, 1)
    return p.done(export)


def man_kurta(v=0, export=True):
    p = Person('npc_man_kurta', 'Male', .93, v)
    K = p.K
    secs = [(.50, .212, .205, -.022, 2.3), (.70, .196, .172, -.024, 2.4), (.92, .180, .130, -.026, 2.5), (1.05, .174, .122, -.026, 2.5), (1.20, .186, .124, -.030, 2.5), (1.32, .182, .098, -.036, 2.5), (1.385, .118, .070, -.036, 2.2), (1.44, .062, .060, -.032, 2)]
    vloft(K, 'tint_1', secs, 18, 1, wave=.045, waves=6)
    vest = [(.90, .192, .144, -.026, 2.6), (1.05, .184, .134, -.026, 2.5), (1.20, .194, .134, -.030, 2.5), (1.325, .192, .108, -.036, 2.5), (1.400, .112, .080, -.036, 2.2)]
    vloft(K, 'tint_3', vest, 16, 1)
    placket(K, 'gold_dark', vest, .96, 1.33, p)
    q = p.surf(vest, 58, 1.21, .003)
    K.box('white', q, (.05, .026, .008), (0, .54, 0), 0)
    p.legs('tint_2', r=(.090, .080, .070), hem=.065, shoe='wood', sole='wood_dark')
    p.head()
    for s, _ in LR:
        p.arm(s, 'tint_1', *REST, r=(.064, .054, .046))
    return p.done(export)


def bangles(p, w, d, mat, n=2):
    a = d.orthogonal().normalized()
    b = d.cross(a)
    for i in range(n):
        c = w - d * (.012 + i * .018)
        p.K.tube(mat, [c + (a * math.cos(t) + b * math.sin(t)) * .030 for t in [k * math.pi / 3 for k in range(7)]], .006, 3, 1)


WREST = ((.198, 1.02, -.045), (.200, .815, .030))


def woman_saree(v=0, export=True):
    p = Person('npc_woman_saree', 'Female', .89, v)
    K = p.K
    skirt = [(.035, .200, .168, -.020, 2.2), (.30, .186, .152, -.022, 2.2), (.62, .182, .146, -.030, 2.3), (.80, .178, .140, -.034, 2.3), (.95, .138, .106, -.026, 2.3)]
    torso = [(.92, .132, .098, -.026, 2.3), (1.02, .130, .096, -.026, 2.3), (1.12, .150, .118, -.018, 2.3), (1.21, .152, .100, -.030, 2.4), (1.275, .098, .064, -.034, 2.2), (1.32, .054, .052, -.030, 2)]
    vloft(K, 'tint_1', skirt, 24, 1, wave=.05, waves=8)
    vloft(K, 'tint_2', [(.030, .206, .174, -.020, 2.2), (.095, .206, .174, -.020, 2.2)], 24, 1, wave=.05, waves=8, flat=True)
    vloft(K, 'tint_2', torso, 14, 1)
    allb = [q for q in skirt[:-1]] + torso
    rows = [((222, .86), (222, 1.05)), ((165, .87), (170, 1.09)), ((120, .92), (128, 1.15)), ((82, 1.00), (104, 1.22)), ((48, 1.10), (84, 1.285)),
            ((.176, 1.265, -.02), (.058, 1.335, -.02)), ((-32, 1.12), (-92, 1.25)), ((-36, .92), (-96, .96)), ((-38, .70), (-98, .72)), ((-40, .46), (-100, .48))]
    p.sash(rows, [(.0, .14, 'tint_2', 1), (.14, .86, 'tint_1', 2), (.86, 1, 'tint_2', 1)], .024, 1, secs=allb)
    p.legs(None, sandal=True, sole='wood_dark')
    p.head()
    K.blob('hair', (0, 1.445, -.150), (.056, .056, .044), n=9, m=6)
    K.tube('white', [(.046 * math.cos(t), 1.445 + .046 * math.sin(t), -.176) for t in [k * math.pi / 4 for k in range(9)]], .011, 4, 1)  # gajra
    K.blob('red', (0, 1.497, .083), (.0075, .0075, .004), n=6, m=2)
    for s, _ in LR:
        K.blob('gold', (s * .078, 1.418, .004), (.008, .013, .008), n=5, m=3)
    for s, _ in LR:
        w, d = p.arm(s, 'tint_2', *WREST, r=(.050, .042, .034), short=True)
        bangles(p, w, d, 'tint_3', 2)
    return p.done(export)


def woman_salwar(v=0, export=True):
    p = Person('npc_woman_salwar', 'Female', .89, v)
    K = p.K
    secs = [(.47, .200, .192, -.022, 2.2), (.66, .184, .163, -.028, 2.3), (.80, .172, .134, -.032, 2.3), (.95, .134, .104, -.026, 2.3), (1.02, .130, .098, -.026, 2.3), (1.12, .150, .120, -.018, 2.3), (1.21, .152, .100, -.030, 2.4), (1.275, .098, .064, -.034, 2.2), (1.32, .054, .052, -.030, 2)]
    vloft(K, 'tint_1', secs, 20, 1, wave=.05, waves=6)
    vloft(K, 'tint_3', [(.466, .206, .198, -.022, 2.2), (.505, .206, .197, -.022, 2.2)], 20, 1, wave=.05, waves=6, flat=True)
    rows = [((-52, .62), (-84, .60)), ((-48, .92), (-82, .92)), ((-40, 1.14), (-78, 1.20)), ((.150, 1.285, -.03), (.060, 1.335, -.02)), ((52, 1.15), (68, 1.265)),
            ((90, 1.045), (90, 1.180)), ((128, 1.15), (112, 1.265)), ((-.150, 1.285, -.03), (-.060, 1.335, -.02)), ((-140, 1.14), (-102, 1.20)), ((-132, .92), (-98, .92)), ((-128, .58), (-96, .60))]
    p.sash(rows, [(0, 1, 'tint_3', 2)], .024, 2, secs=secs)
    p.legs('tint_2', r=(.074, .076, .050), hem=.070, shoe='tint_3', sole='wood_dark', knee=.42)
    p.head()
    K.tube('hair', [(0, 1.45, -.125), (0, 1.36, -.155), (0, 1.20, -.165), (0, 1.02, -.165), (0, .90, -.160)], [.040, .032, .030, .024, .010], 7, 2)
    K.tube('tint_3', [(0, .955, -.163), (0, .925, -.161)], .026, 7, 1)
    for s, _ in LR:
        K.blob('gold', (s * .078, 1.415, .004), (.007, .015, .007), n=5, m=3)
        p.arm(s, 'tint_1', *WREST, r=(.052, .044, .036))
    return p.done(export)


def gupta(v=0, export=True):
    p = Person('npc_gupta', 'Male', .92, wide=1.08)
    p.limit = 4000
    K = p.K
    secs = [(.54, .232, .190, .000, 2.3), (.72, .232, .196, .016, 2.3), (.86, .236, .214, .038, 2.3), (.98, .232, .216, .044, 2.3), (1.10, .214, .180, .018, 2.3), (1.22, .204, .140, -.020, 2.4), (1.315, .190, .104, -.034, 2.4), (1.375, .124, .076, -.034, 2.2), (1.425, .070, .066, -.030, 2)]
    vloft(K, 'biscuit', secs, 20, 1, wave=.03, waves=6)
    placket(K, 'white', secs, 1.10, 1.32, p, n=4)
    for s, _ in LR:
        K.box('gold_dark', p.surf(secs, 90 - s * 62, .74, .004), (.10, .012, .010), (0, s * 1.05, 0), 0)
    # chequered gamcha round the neck, both ends in front
    for s, _ in LR:
        rows = [((90 - s * 88, .0), (0, 0))]
        a = lambda deg: 90 - s * deg
        rows = [((0, 1.365, -.120), (0, 1.435, -.085)), ((s * .125, 1.392, -.070), (s * .072, 1.448, -.045)), ((s * .150, 1.375, .010), (s * .070, 1.420, .030)),
                ((a(50), 1.235), (a(22), 1.270)), ((a(38), 1.10), (a(14), 1.10)), ((a(34), .96), (a(12), .955)), ((a(33), .84 - .05 * (s < 0)), (a(12), .835 - .05 * (s < 0)))]
        p.sash(rows, [(0, .22, 'red', 1), (.22, .40, 'white', 1), (.40, .60, 'red', 1), (.60, .78, 'white', 1), (.78, 1, 'red', 1)], .018, 1, secs=secs)
    p.legs('cream', r=(.105, .090, .080), hem=.060, sandal=True, sole='wood_dark')
    p.head('grey_paint', 'Bald')
    for s, _ in LR:  # big moustache
        K.tube('hair', [(0, 1.492, .098), (s * .022, 1.490, .098), (s * .044, 1.480, .083), (s * .056, 1.492, .070)], [.009, .011, .008, .003], 6, 2)
        K.tube('iron', [(s * .034 + .024 * math.cos(t), 1.556 + .019 * math.sin(t), .092 - .010 * abs(math.cos(t) * s + 1) * .6) for t in [k * math.pi / 5 for k in range(11)]], .0022, 3, 1)
        K.rod('iron', (s * .058, 1.558, .080), (s * .076, 1.560, -.005), .0022, 3)
    K.rod('iron', (-.011, 1.560, .096), (.011, 1.560, .096), .0022, 3)
    # left hand carries the kettle, right hand offers a glass of chai
    w, d = p.arm(1, 'biscuit', (.285, 1.075, -.050), (.300, .860, .060), r=(.070, .062, .052), short=True, curl=75)
    c = w + d * .115
    K.tube('black', [c + Vector((0, -.095, -.085)), c + Vector((0, .0, -.050)), c + Vector((0, .0, .050)), c + Vector((0, -.095, .085))], .010, 6, 2)
    K.turn('steel', [(.075, -.27), (.105, -.24), (.108, -.17), (.085, -.11), (.060, -.095), (.055, -.085), (.012, -.075), (.014, -.06)], c, 11)
    K.tube('steel', [c + Vector((0, -.21, .095)), c + Vector((0, -.17, .150)), c + Vector((0, -.10, .185))], [.024, .016, .011], 7, 2)
    w, d = p.arm(-1, 'biscuit', (.270, 1.090, .020), (.215, 1.120, .255), r=(.070, .062, .052), short=True, curl=70, turn=0)
    c = w + d * .085 + Vector((.036, -.02, 0))
    K.turn('chai', [(.022, -.04), (.028, .035)], c, 9)
    K.turn('white', [(.0285, .035), (.030, .052)], c, 9)
    return p.done(export)


MAKE = [gupta, man_kurta, man_shirt, woman_saree, woman_salwar]
ROOTS = [f() for f in MAKE]
if '--render' in args:
    SWING = {'gupta': 0, 'woman_saree': 5, 'woman_salwar': 10}  # degrees; a longer step comes through the cloth
    for i, (f, (root, objs)) in enumerate(zip(MAKE, ROOTS)):
        root.location.x = i * .85
        for s, side in LR:  # small step, so the joints are tested too
            a = math.radians(s * SWING.get(f.__name__, 14))
            objs['leg_' + side].rotation_euler.x = a
            if f is not gupta:
                objs['arm_' + side].rotation_euler.x = -math.radians(s * 14)
    for j, f in enumerate(MAKE[1:]):
        for v in range(1, 4):
            root, _ = f(v, False)
            root.location = (20 + (j * 3 + v) * .62, 0, 0)
    V = [('ppl_front', (1.7, -6.2, 1.35), (1.7, 0, .86), 50, (1300, 620)), ('ppl_back', (1.0, 6.2, 1.6), (1.7, 0, .86), 50, (1300, 620)),
         ('ppl_face', (.42, -2.1, 1.55), (.42, 0, 1.42), 60, (1300, 620)), ('ppl_fem', (2.95, -2.1, 1.5), (2.95, 0, 1.28), 60, (1300, 620)), ('ppl_var', (24, -9.6, 1.4), (24, 0, .85), 44, (1300, 620))]
    pick = [a[8:] for a in args if a.startswith('--views=')]
    studio(None, OUT, [v[:4] for v in V if not pick or v[0][4:] in pick[0]], res=(1300, 620), samples=10, sun=2.5)
