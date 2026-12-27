"""Detailed shapes baked onto a light game mesh. Runs inside Blender; everything here is in Blender space (Z up, -Y front).

A Figure is made of pieces. Each piece has a high-poly source and a reduced copy; all copies share one UV atlas.
Folds, wrinkles and muscles become the normal map, contact shade is multiplied into the colour texture."""
import math
import bpy
import bmesh
import numpy as np
from mathutils import Vector, noise
from mathutils.bvhtree import BVHTree

D = bpy.data


def link(o):
    bpy.context.scene.collection.objects.link(o)
    return o


def new_object(name, verts, faces):
    me = D.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], [list(f) for f in faces])
    me.update()
    return link(D.objects.new(name, me))


def evaluated(o):
    """Replace o by a plain mesh with its modifiers applied."""
    me = D.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    old = o.data
    o.modifiers.clear()
    o.data = me
    if old.users == 0:
        D.meshes.remove(old)
    return o


def join(objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    return objs[0]


def smooth01(a, b, t):
    t = min(max((t - a) / (b - a), 0), 1)
    return t * t * (3 - 2 * t)


def fbm(p, f=(1, 1, 1), seed=0):
    return noise.fractal(Vector((p[0] * f[0] + seed * 7.3, p[1] * f[1] + seed * 3.1, p[2] * f[2])), 1.0, 2.0, 3)


def fuse(objs, voxel, smooth=6, folds=None):
    """Union of closed shapes as one smooth skin; folds(co, normal) -> metres along the normal."""
    o = join(objs)
    m = o.modifiers.new('r', 'REMESH')
    m.mode, m.voxel_size = 'VOXEL', voxel
    m = o.modifiers.new('s', 'SMOOTH')
    m.factor, m.iterations = .5, smooth
    evaluated(o)
    if folds:
        displace(o, folds)
    return o


def displace(o, fn, relax=1):
    me = o.data
    N = [v.normal.copy() for v in me.vertices]
    for v, n in zip(me.vertices, N):
        v.co += n * fn(v.co, n)
    if relax:
        m = o.modifiers.new('s', 'SMOOTH')
        m.factor, m.iterations = .5, relax
        evaluated(o)


def tube(points, radii, seg=16, per=6):
    """Closed round tube through points (smooth spline); radii may be (a, b) pairs for an oval section."""
    from kit import Kit
    rr = [(r, r) if np.isscalar(r) else r for r in radii]
    P = Kit.spline([(*p, *r) for p, r in zip(points, rr)], per)
    V, F, n = [], [], None
    C = [Vector(q[:3]) for q in P]
    for i, c in enumerate(C):
        t = (C[min(i + 1, len(C) - 1)] - C[max(i - 1, 0)]).normalized()
        if n is None:
            n = Vector((1, 0, 0))
            if abs(t.x) > .9:
                n = Vector((0, 0, 1))
        n = (n - t * n.dot(t)).normalized()
        b = t.cross(n)
        for k in range(seg):
            a = 2 * math.pi * k / seg
            V.append(c + n * math.cos(a) * P[i][3] + b * math.sin(a) * P[i][4])
    for i in range(len(C) - 1):
        F += [(i * seg + k, i * seg + (k + 1) % seg, (i + 1) * seg + (k + 1) % seg, (i + 1) * seg + k) for k in range(seg)]
    F += [tuple(range(seg))[::-1], tuple(range(len(V) - seg, len(V)))]
    return new_object('tube', V, F)


def ball(c, size, rot=(0, 0, 0), sub=3):
    from mathutils import Euler, Matrix
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1)
    M = Matrix.Translation(c) @ Euler(rot).to_matrix().to_4x4() @ Matrix.Diagonal((*size, 1))
    bmesh.ops.transform(bm, matrix=M, verts=bm.verts)
    me = D.meshes.new('ball')
    bm.to_mesh(me)
    bm.free()
    return link(D.objects.new('ball', me))


def tree(o):
    return BVHTree.FromPolygons([v.co for v in o.data.vertices], [p.vertices for p in o.data.polygons])


def emissive(mat, tint=None):
    """Bake helper: show a material's plain colour, without light."""
    nt = mat.node_tree
    p = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if not p:
        return
    e = nt.nodes.new('ShaderNodeEmission')
    src = p.inputs['Base Color']
    if src.links and tint is None:
        nt.links.new(src.links[0].from_socket, e.inputs['Color'])
    else:
        e.inputs['Color'].default_value = (*(tint or src.default_value[:3]), 1)
    out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
    nt.links.new(e.outputs[0], out.inputs['Surface'])


def srgb_lin(c):
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


def lin_srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055)


def rgb(h):
    return np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)], np.float32)


class Figure:
    def __init__(self, name, out, size=1024):
        self.name, self.out, self.size, self.pieces = name, out, size, []

    def add(self, name, high, tris, colour=None, tex=False, density=1.0, keep_uv=False, low=None, flat=False):
        """colour(P, par) -> sRGB array for the texels of this piece; tex=True takes the colour of the high mesh's materials."""
        if low is None:
            low = link(high.copy())
            low.data = high.data.copy()
            n = sum(len(p.vertices) - 2 for p in low.data.polygons)
            if tris < n:
                m = low.modifiers.new('t', 'TRIANGULATE')
                m = low.modifiers.new('d', 'DECIMATE')
                m.ratio = tris / n
            else:
                low.modifiers.new('t', 'TRIANGULATE')
            evaluated(low)
        high.data.shade_smooth()
        low.data.shade_smooth()
        self.pieces.append(dict(name=name, high=high, low=low, colour=colour, tex=tex, density=density, keep_uv=keep_uv, flat=flat))

    # ------------------------------------------------------------ atlas
    def unwrap(self):
        for i, p in enumerate(self.pieces):
            me = p['low'].data
            if not p['keep_uv']:
                while me.uv_layers:
                    me.uv_layers.remove(me.uv_layers[0])
            else:
                while len(me.uv_layers) > 1:
                    me.uv_layers.remove(me.uv_layers[-1])
            uv = me.uv_layers[0] if me.uv_layers else me.uv_layers.new()
            uv.name = 'UVMap'
            a = me.attributes.new('piece', 'INT', 'FACE')
            a.data.foreach_set('value', [i] * len(me.polygons))
            me.materials.clear()
        o = self.low = join([p['low'] for p in self.pieces])
        o.name = self.name
        self.mat = D.materials.new('kr_' + self.name)
        self.mat.use_nodes = True
        o.data.materials.append(self.mat)
        bpy.context.view_layer.objects.active = o
        ids = lambda: [d.value for d in o.data.attributes['piece'].data]
        pid = ids()

        def select(fn):
            bpy.ops.object.mode_set(mode='OBJECT')
            for f, i in zip(o.data.polygons, pid):
                f.select = fn(i)
            bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_mode(type='FACE')
        if any(not p['keep_uv'] for p in self.pieces):
            select(lambda i: not self.pieces[i]['keep_uv'])
            bpy.ops.uv.smart_project(angle_limit=math.radians(70), island_margin=0)
        select(lambda i: True)
        bpy.ops.uv.select_all(action='SELECT')
        bpy.ops.uv.average_islands_scale()
        bpy.ops.object.mode_set(mode='OBJECT')
        uv = o.data.uv_layers['UVMap'].data
        for f, i in zip(o.data.polygons, pid):
            k = self.pieces[i]['density']
            if k != 1:
                for li in f.loop_indices:
                    uv[li].uv = uv[li].uv * k
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.select_all(action='SELECT')
        bpy.ops.uv.pack_islands(rotate=True, margin_method='FRACTION', margin=.0065)
        bpy.ops.object.mode_set(mode='OBJECT')

    # ------------------------------------------------------------ passes
    def _image(self, name, fill, data=True):
        im = D.images.new(name, self.size, self.size, float_buffer=True, alpha=True)
        im.colorspace_settings.name = 'Non-Color' if data else 'Linear Rec.709'
        im.pixels.foreach_set(np.tile(np.array(fill, np.float32), self.size ** 2))
        return im

    def _target(self, im):
        nt = self.mat.node_tree
        n = nt.nodes.get('bake') or nt.nodes.new('ShaderNodeTexImage')
        n.name, n.image = 'bake', im
        for q in nt.nodes:
            q.select = q == n
        nt.nodes.active = n

    def _self_pass(self, im, build):
        """Emission from the low mesh itself."""
        nt = self.mat.node_tree
        e = nt.nodes.new('ShaderNodeEmission')
        nt.links.new(build(nt), e.inputs['Color'])
        out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
        old = out.inputs['Surface'].links[0].from_socket
        nt.links.new(e.outputs[0], out.inputs['Surface'])
        self._target(im)
        self._bake('EMIT', [], self.low)
        nt.links.new(old, out.inputs['Surface'])

    def _bake(self, kind, sel, act, **kw):
        bpy.ops.object.select_all(action='DESELECT')
        for o in sel:
            o.select_set(True)
        act.select_set(True)
        bpy.context.view_layer.objects.active = act
        bpy.ops.object.bake(type=kind, use_clear=False, margin=3, margin_type='EXTEND', use_selected_to_active=bool(sel), **kw)

    @staticmethod
    def _only(low, keep):
        part = link(low.copy())
        part.data = low.data.copy()
        bm = bmesh.new()
        bm.from_mesh(part.data)
        la = bm.faces.layers.int['piece']
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f[la] not in keep], context='FACES')
        bm.to_mesh(part.data)
        bm.free()
        part.hide_render = False
        return part

    def read(self, im):
        a = np.empty(self.size ** 2 * 4, np.float32)
        im.pixels.foreach_get(a)
        return a.reshape(-1, 4)

    def bake(self, ao=.9, reach=.02, distance=.35, apart=()):
        self.unwrap()
        sc = bpy.context.scene
        sc.render.engine = 'CYCLES'
        sc.cycles.samples = 1
        sc.cycles.use_denoising = False
        world = D.worlds.new('b')
        world.light_settings.distance = distance
        sc.world = world
        low = self.low
        everything = [o for o in D.objects if o.type == 'MESH']
        for o in everything:
            o.hide_render = True
        low.hide_render = False
        nor, col = self._image('nor', (.5, .5, 1, 1)), self._image('col', (0, 0, 0, 0), False)
        pos, par, pid = self._image('pos', (0, 0, 0, 0)), self._image('par', (0, 0, 0, 0)), self._image('pid', (0, 0, 0, 0))
        attr = lambda name: lambda nt: self._attr(nt, name)
        if 'par' not in low.data.attributes:
            low.data.attributes.new('par', 'FLOAT_VECTOR', 'POINT')
        a = low.data.attributes.new('pidv', 'FLOAT_VECTOR', 'FACE')
        a.data.foreach_set('vector', np.repeat(np.array([d.value for d in low.data.attributes['piece'].data], np.float32), 3))
        self._self_pass(pos, lambda nt: nt.nodes.new('ShaderNodeNewGeometry').outputs['Position'])
        self._self_pass(par, attr('par'))
        self._self_pass(pid, attr('pidv'))
        # colour and normals piece by piece, so a sleeve never picks up the hand beside it
        for i, p in enumerate(self.pieces):
            part = self._only(low, {i})
            highs = p['high'] if isinstance(p['high'], list) else [p['high']]
            for h in highs:
                h.hide_render = False
            part.hide_render, low.hide_render = False, True
            kw = dict(cage_extrusion=reach, max_ray_distance=reach * 2)
            self._target(nor)
            self._bake('NORMAL', highs, part, **kw)
            if p['tex']:
                for h in highs:
                    for m in h.data.materials:
                        emissive(m)
                self._target(col)
                self._bake('EMIT', highs, part, **kw)
            for h in highs:
                h.hide_render = True
            low.hide_render = False
            D.objects.remove(part)
        sc.cycles.samples = 40
        occ = self._image('occ', (1, 1, 1, 1))
        self._target(occ)
        ground = new_object('g', [(-3, -3, 0), (3, -3, 0), (3, 3, 0), (-3, 3, 0)], [(0, 1, 2, 3)])
        groups = [[i for i, p in enumerate(self.pieces) if p['name'].startswith(apart) == w] for w in (False, True)] if apart else [range(len(self.pieces))]
        for g in groups:  # hands move, so they must not leave a shadow on the clothes
            part = self._only(low, set(g))
            low.hide_render = True
            self._bake('AO', [], part)
            D.objects.remove(part)
        low.hide_render = False
        D.objects.remove(ground)
        P, A, I = self.read(pos), self.read(par), self.read(pid)
        self.P, self.A, self.O, self.C, self.N = P[:, :3], A[:, :3], self.read(occ)[:, 0], self.read(col), self.read(nor)
        self.I = np.where(P[:, 3] > .5, np.rint(I[:, 0]).astype(int), -1)
        self.ao = ao
        for i, p in enumerate(self.pieces):
            if p['flat']:
                self.N[self.I == i, :3] = (.5, .5, 1)
        for im in (nor, col, pos, par, pid, occ):
            D.images.remove(im)

    @staticmethod
    def _attr(nt, name):
        n = nt.nodes.new('ShaderNodeAttribute')
        n.attribute_name = name
        return n.outputs['Vector']

    # ------------------------------------------------------------ textures
    def compose(self, variant=0):
        """sRGB colour of the whole atlas for one colour variant."""
        out = np.full((self.size ** 2, 3), .5, np.float32)
        for i, p in enumerate(self.pieces):
            m = self.I == i
            if not m.any():
                continue
            base = lin_srgb(self.C[m, :3]) if p['tex'] else None
            c = p['colour'](self.P[m], self.A[m], base, variant) if p['colour'] else base
            out[m] = c
        o = 1 - self.ao * (1 - np.clip(self.O, 0, 1)) ** 1.15
        shade = np.stack([o ** .85, o, o ** 1.06], 1)  # shade stays a little warm
        return np.clip(out * shade, 0, 1)

    def save(self, arr, path):
        a = np.ones((self.size ** 2, 4), np.float32)
        a[:, :3] = arr
        im = D.images.new('s', self.size, self.size, alpha=False)
        im.pixels.foreach_set(a.ravel())
        im.filepath_raw, im.file_format = path, 'JPEG'
        im.save(quality=88)
        D.images.remove(im)

    def material(self, variant=0, rough=.82, normal=1.0):
        """Final game material; textures are written next to the model."""
        cp, np_ = f'{self.out}/tex/{self.name}_{variant}.jpg', f'{self.out}/tex/{self.name}_n.jpg'
        self.save(self.compose(variant), cp)
        if variant == 0:
            self.save(self.N[:, :3], np_)
        m = D.materials.new(f'kr_{self.name}')
        m.use_nodes = True
        nt = m.node_tree
        b = nt.nodes['Principled BSDF']
        b.inputs['Roughness'].default_value = rough
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = D.images.load(cp)
        nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
        q = nt.nodes.new('ShaderNodeTexImage')
        q.image = D.images.load(np_)
        q.image.colorspace_settings.name = 'Non-Color'
        n = nt.nodes.new('ShaderNodeNormalMap')
        n.inputs['Strength'].default_value = normal
        nt.links.new(q.outputs['Color'], n.inputs['Color'])
        nt.links.new(n.outputs[0], b.inputs['Normal'])
        return m


def export(fig, arm, path, far_tris):
    """Final material, a light copy for distance, skinning, GLB. Nodes: <asset> (rig) > near, far."""
    low = fig.low
    arm.name, arm.data.name = fig.name, 'rig'
    low.name = 'near'
    low.data.materials.clear()
    low.data.materials.append(fig.material(0))
    far = link(low.copy())
    far.data = low.data.copy()
    far.name = 'far'
    m = far.modifiers.new('d', 'DECIMATE')
    m.ratio = min(1, far_tris / len(low.data.polygons))
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = far
    far.select_set(True)
    bpy.ops.object.modifier_apply(modifier='d')
    for o in (low, far):
        o.data.shade_smooth()
        o.parent = arm
        o.modifiers.clear()
        o.modifiers.new('arm', 'ARMATURE').object = arm
    print('FIGURE', fig.name, 'near', len(low.data.polygons), 'far', len(far.data.polygons), 'height', round(max(v.co.z for v in low.data.vertices), 2))
    bpy.ops.object.select_all(action='DESELECT')
    for o in (arm, low, far):
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_yup=True, use_selection=True, export_animations=False, export_image_format='AUTO')
    return low, far
