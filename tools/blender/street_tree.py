"""Two neem trees with painted trunks and a brick planter.
blender --background --factory-startup --python street_tree.py -- <out> [--render]   (run leaves.py first)"""
import math
import os
import random
import sys
import bpy
import numpy as np
from mathutils import Matrix, Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Kit, save_asset, studio  # noqa: E402
from street_palette import STREET  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:]
OUT = os.path.abspath(args[0])
bpy.ops.wm.read_factory_settings(use_empty=True)


def leaf_material():
    m = bpy.data.materials.new('kr_leaves')
    m.use_nodes = True
    nt = m.node_tree
    b, t, r = nt.nodes['Principled BSDF'], nt.nodes.new('ShaderNodeTexImage'), nt.nodes.new('ShaderNodeMath')
    t.image = bpy.data.images.load(os.path.join(OUT, 'neem_leaves.png'))
    r.operation = 'ROUND'  # exported as alphaMode MASK
    nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
    nt.links.new(t.outputs['Alpha'], r.inputs[0])
    nt.links.new(r.outputs[0], b.inputs['Alpha'])
    b.inputs['Roughness'].default_value = .75
    b.inputs['Specular IOR Level'].default_value = .2
    return m


LEAF = leaf_material()


def tree(name, seed, fork, spread, top, cards, size):
    """Leaves stay above 5.4 m, clear of the banners and the chase camera."""
    rnd = random.Random(seed)
    K = Kit(STREET)
    K.node('trunk')
    for s in (1, -1):
        for i in range(4):
            m = ('geru', 'cream')[(i + (s > 0)) % 2]
            K.box(m, (-.555 + i * .37, .15, s * .66), (.37, .30, .16), bevel=0)
            K.box(m, (s * .66, .15, -.435 + i * .29), (.16, .30, .29), bevel=0)
    K.box('soil', (0, .12, 0), (1.2, .24, 1.2), bevel=0)
    F = Vector((rnd.uniform(-.25, .25), fork, rnd.uniform(-.2, .2)))
    at = lambda t: Vector((F.x * t * t + .10 * math.sin(t * 7), F.y * t, F.z * t * t + .09 * math.sin(t * 5 + seed)))
    rad = lambda t: .19 + .17 * (1 - t) ** 1.4 + .16 * math.exp(-t * 16)
    paint = lambda y: 'geru' if y < 1.05 else 'cream' if y < 1.35 else 'bark'
    cut = [.2, .5, 1.05, 1.35, 2.2, 3.1, 4.0, 4.8, fork]
    for a, b in zip(cut, cut[1:]):
        P = [[(at(y / fork).x + rad(y / fork) * math.cos(k * math.pi / 4), y, at(y / fork).z + rad(y / fork) * math.sin(k * math.pi / 4)) for k in range(8)] for y in (a, b)]
        K.emit(paint(a), P[0] + P[1], [(k, (k + 1) % 8, (k + 1) % 8 + 8, k + 8) for k in range(8)])
    C = Vector((F.x, (5.4 + top) / 2 - .2, F.z))
    pads = []
    n = 6
    for i in range(n):
        a = 2 * math.pi * i / n + rnd.uniform(-.25, .25)
        r = spread * rnd.uniform(.50, .62)
        tip = Vector((F.x + r * math.cos(a), rnd.uniform(6.5, 6.9) if i % 2 else rnd.uniform(7.2, top - 1.7), F.z + r * math.sin(a)))
        start = at(rnd.uniform(.72, .98))
        mid = start.lerp(tip, .5) + Vector((0, .25, 0))
        K.tube('bark', [start, mid, tip], [.17, .11, .04], 5, 2)
        side = mid + Vector((rnd.uniform(-1, 1), rnd.uniform(.7, 1.3), rnd.uniform(-1, 1)))
        K.rod('bark', mid, side, .05, 4, .02)
        pads += [(tip, 1.0), (side, .85)]
    pads += [(Vector((F.x, top - 1.0, F.z)), 1.1), (C + Vector((0, .6, 0)), 1.25)]
    objs = list(K.build(sharp=50).values())
    V, U, N = [], [], []
    total = sum(w for _, w in pads)
    for p, w in pads:
        for _ in range(round(cards * w / total)):
            d = Vector((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(0, 1))).normalized()
            R = spread * .46 * w
            o = p + Vector((d.x * R, d.y * R * .66, d.z * R)) * rnd.uniform(.55, 1)
            h = size * rnd.uniform(.8, 1.15) / 2
            o.y = max(o.y, 5.4 + h * .7)
            out = ((o - C) * Vector((1, 1, 1)).length).normalized()
            face = (out + Vector((rnd.uniform(-.6, .6), rnd.uniform(.1, .9), rnd.uniform(-.6, .6)))).normalized()
            q = face.to_track_quat('Z', 'Y').to_matrix() @ Matrix.Rotation(rnd.uniform(0, 6.28), 3, 'Z')
            shade = (o.y - 5.4) / (top - 5.4) * .6 + min((o - C).length / spread, 1) * .4 + rnd.uniform(-.18, .18)
            cell = 0 if shade > .72 else 1 if shade > .52 else 2 if shade > .32 else 3
            u0, v0 = (cell % 2) * .5, .5 - (cell // 2) * .5
            for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                v = o + q @ Vector((a * h, b * h, -.12 * h * abs(a)))
                V.append((v.x, -v.z, v.y))
                U += [u0 + (a + 1) * .25, v0 + (b + 1) * .25]
                nn = (v - C + Vector((0, 1.6, 0))).normalized()
                N.append((nn.x, -nn.z, nn.y))
    me = bpy.data.meshes.new('leaves')
    me.from_pydata(V, [], [range(i, i + 4) for i in range(0, len(V), 4)])
    me.uv_layers.new(name='UVMap').data.foreach_set('uv', np.array(U, np.float32))
    me.materials.append(LEAF)
    LEAF.name = 'kr_leaves'
    me.shade_smooth()
    me.normals_split_custom_set_from_vertices(N)  # soft, dome-like shading
    ob = bpy.data.objects.new('leaves', me)
    bpy.context.scene.collection.objects.link(ob)
    return save_asset(objs + [ob], name, OUT, 2000)


A = tree('prop_tree_a', 3, 5.9, 3.5, 9.8, 640, 1.25)
B = tree('prop_tree_b', 8, 5.6, 2.6, 8.8, 520, 1.1)
if '--render' in args:
    A.location.x, B.location.x = -3.3, 3.6
    studio(None, OUT, [('tree_all', (3, -19, 2.4), (0, 0, 4.9), 44), ('tree_under', (-1.0, -6.5, 1.6), (-3.2, 0, 3.6), 26)], res=(900, 760), samples=12, sun=3)
