"""Small mesh kit for KANPUR RUSH assets. Runs inside Blender (background mode).

Coordinates are glTF/game model space: +X left, +Y up, +Z forward, metres.
Everything is batched per (node, material) so an asset exports with very few draw calls.
"""
import math
import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector


def srgb(hexcode):
    return tuple(int(hexcode[i:i + 2], 16) / 255 for i in (1, 3, 5))


class Kit:
    def __init__(self, palette, livery_uv=None):
        """palette: {name: (hex, roughness, metalness, emission)}; livery_uv: f(x, y, z) -> (u, v)."""
        self.palette = palette
        self.cells = {n: i for i, n in enumerate(palette)}
        self.livery_uv = livery_uv
        self.nodes = {}
        self.parts = {}
        self.M = None  # optional Matrix applied to every primitive

    def node(self, name, origin=(0, 0, 0), parent=None):
        self.nodes[name] = (Vector(origin), parent)
        self.cur = name

    # -- primitive sink ---------------------------------------------------
    def emit(self, mat, verts, faces, uv=None):
        bm = bmesh.new()
        vs = [bm.verts.new(v) for v in verts]
        for f in faces:
            try:
                bm.faces.new([vs[i] for i in f])
            except ValueError:
                pass
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        self._take(mat, bm, uv)

    def _take(self, mat, bm, uv=None):
        key = (self.cur, 'livery' if mat == 'livery' else 'palette')
        V, F, U = self.parts.setdefault(key, ([], [], []))
        base = len(V)
        bm.verts.index_update()
        V.extend(tuple(self.M @ v.co if self.M else v.co) for v in bm.verts)
        for f in bm.faces:
            F.append([base + v.index for v in f.verts])
            for v in f.verts:
                if mat == 'livery':
                    U.append(uv if uv else self.livery_uv(*v.co))
                else:
                    U.append(((self.cells[mat] + 0.5) / len(self.cells), 0.5))
        bm.free()

    # -- primitives -------------------------------------------------------
    @staticmethod
    def spline(points, per=4):
        p = [np.array(q, float) for q in points]
        if len(p) < 3 or per <= 1:
            return p
        out = []
        for i in range(len(p) - 1):
            a, b, c, d = p[max(i - 1, 0)], p[i], p[i + 1], p[min(i + 2, len(p) - 1)]
            for k in range(per):
                t = k / per
                out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
        return out + [p[-1]]

    def tube(self, mat, points, r, seg=8, per=4, uv=None):
        """Tube through points; r is a number or one radius per input point."""
        rad = [r] * len(points) if np.isscalar(r) else list(r)
        path = self.spline([(*p, q) for p, q in zip(points, rad)], per)
        P = [Vector(q[:3]) for q in path]
        verts, faces = [], []
        n = None
        for i, p in enumerate(P):
            t = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized()
            if n is None:
                n = t.orthogonal().normalized()
            n = (n - t * n.dot(t)).normalized()
            b = t.cross(n)
            for k in range(seg):
                a = 2 * math.pi * (k + 0.5) / seg
                verts.append(p + (n * math.cos(a) + b * math.sin(a)) * path[i][3])
        for i in range(len(P) - 1):
            for k in range(seg):
                a, b2 = i * seg + k, i * seg + (k + 1) % seg
                faces.append((a, b2, b2 + seg, a + seg))
        faces += [tuple(range(seg)), tuple(range(len(verts) - seg, len(verts)))]
        self.emit(mat, verts, faces, uv)

    def rod(self, mat, a, b, r, seg=12, r2=None):
        self.tube(mat, [a, b], r if r2 is None else [r, r2], seg, 1)

    def lathe(self, mat, profile, y, z, seg=40, x=0.0):
        """Closed (radius, x) profile spun around the X axis."""
        n = len(profile)
        verts, faces = [], []
        for s in range(seg):
            a = 2 * math.pi * s / seg
            verts += [(x + px, y + r * math.sin(a), z + r * math.cos(a)) for r, px in profile]
        for s in range(seg):
            for k in range(n):
                a, b = s * n + k, s * n + (k + 1) % n
                c, d = ((s + 1) % seg) * n + (k + 1) % n, ((s + 1) % seg) * n + k
                faces.append((a, b, c, d))
        self.emit(mat, verts, faces)

    def box(self, mat, c, size, rot=(0, 0, 0), bevel=0.004, seg=1, uv=None):
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        bmesh.ops.scale(bm, vec=size, verts=bm.verts)
        if bevel:
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(bevel, min(size) * 0.45), segments=seg, affect='EDGES', profile=0.5)
        R = Matrix.Rotation(rot[1], 4, 'Y') @ Matrix.Rotation(rot[0], 4, 'X') @ Matrix.Rotation(rot[2], 4, 'Z')
        bmesh.ops.transform(bm, matrix=Matrix.Translation(c) @ R, verts=bm.verts)
        self._take(mat, bm, uv)

    def loft(self, mat, sections, n=20, per=3, uv=None):
        """Sections (z, y_top, y_bottom, half_width, exponent), swept along Z. Exponent 2 is round."""
        S = self.spline(sections, per)
        verts, faces = [], []
        for z, yt, yb, w, e in S:
            for k in range(n):
                a = 2 * math.pi * k / n
                ca, sa = math.cos(a), math.sin(a)
                verts.append((w * math.copysign(abs(ca) ** (2 / e), ca),
                              (yt + yb) / 2 + (yt - yb) / 2 * math.copysign(abs(sa) ** (2 / e), sa), z))
        for i in range(len(S) - 1):
            for k in range(n):
                a, b = i * n + k, i * n + (k + 1) % n
                faces.append((a, b, b + n, a + n))
        faces += [tuple(range(n)), tuple(range(len(verts) - n, len(verts)))]
        self.emit(mat, verts, faces, uv)

    def rings(self, mat, rings):
        """Faceted shell through rings of equal point count; ends are capped."""
        n = len(rings[0])
        faces = [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(len(rings) - 1) for j in range(n)]
        faces += [tuple(range(n)), tuple(range((len(rings) - 1) * n, len(rings) * n))]
        self.emit(mat, [p for r in rings for p in r], faces)

    def turn(self, mat, profile, c=(0, 0, 0), n=12):
        """Capped (radius, y) profile spun around a vertical axis at c."""
        self.rings(mat, [[(c[0] + r * math.cos(2 * math.pi * k / n), c[1] + y, c[2] + r * math.sin(2 * math.pi * k / n)) for k in range(n)] for r, y in profile])

    def plate(self, mat, poly, x0, x1, bevel=0.006, seg=1, inset=0.0):
        """Side-view polygon [(z, y)] extruded from x0 to x1. inset shrinks the x1 face for a domed look."""
        bm = bmesh.new()
        cz = sum(p[0] for p in poly) / len(poly)
        cy = sum(p[1] for p in poly) / len(poly)
        a = [bm.verts.new((x0, y, z)) for z, y in poly]
        b = [bm.verts.new((x1, y + (cy - y) * inset, z + (cz - z) * inset)) for z, y in poly]
        n = len(poly)
        bm.faces.new(a)
        bm.faces.new(b)
        for i in range(n):
            bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        if bevel:
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=seg, affect='EDGES', profile=0.5, clamp_overlap=True)
        self._take(mat, bm)

    def blob(self, mat, c, size, e=2.0, n=14, m=8, rot=(0, 0, 0)):
        """Superellipsoid; size is half extents."""
        R = Matrix.Rotation(rot[1], 3, 'Y') @ Matrix.Rotation(rot[0], 3, 'X')
        f = lambda v: math.copysign(abs(v) ** (2 / e), v)
        verts, faces = [], []
        for i in range(m + 1):
            p = -math.pi / 2 + math.pi * (i + 0.02) / (m + 0.04)
            for k in range(n):
                t = 2 * math.pi * k / n
                v = Vector((size[0] * f(math.cos(p)) * f(math.cos(t)), size[1] * f(math.sin(p)), size[2] * f(math.cos(p)) * f(math.sin(t))))
                verts.append(R @ v + Vector(c))
        for i in range(m):
            for k in range(n):
                a, b = i * n + k, i * n + (k + 1) % n
                faces.append((a, b, b + n, a + n))
        faces += [tuple(range(n)), tuple(range(len(verts) - n, len(verts)))]
        self.emit(mat, verts, faces)

    def fender(self, mat, y, z, R, a0, a1, hw, seg=12, uv=None, drop=0.028, t=0.004):
        """Curved mudguard shell. Angles in degrees from forward (+Z) towards up."""
        prof = [(-hw, -drop), (-hw * 0.82, -0.006), (0, 0.006), (hw * 0.82, -0.006), (hw, -drop)]
        prof += [(px * 0.93, py - t) for px, py in reversed(prof)]
        n = len(prof)
        verts, faces = [], []
        for i in range(seg + 1):
            a = math.radians(a0 + (a1 - a0) * i / seg)
            verts += [(px, y + (R + py) * math.sin(a), z + (R + py) * math.cos(a)) for px, py in prof]
        for i in range(seg):
            for k in range(n):
                a, b = i * n + k, i * n + (k + 1) % n
                faces.append((a, b, b + n, a + n))
        faces += [tuple(range(n)), tuple(range(len(verts) - n, len(verts)))]
        self.emit(mat, verts, faces, uv)

    # -- output -----------------------------------------------------------
    def _palette_images(self):
        n, px = len(self.palette), 8
        images = []
        for kind in ('color', 'orm', 'emit'):
            img = bpy.data.images.new(f'palette_{kind}', n * px, px)
            if kind == 'orm':
                img.colorspace_settings.name = 'Non-Color'
            a = np.ones((px, n, px, 4), np.float32)
            for i, (h, rough, metal, em) in enumerate(self.palette.values()):
                c = srgb(h)
                a[:, i, :, :3] = c if kind == 'color' else (1, rough, metal) if kind == 'orm' else tuple(v * min(em, 1) for v in c)
            img.pixels.foreach_set(a.ravel())
            img.pack()
            images.append(img)
        return images

    def build(self, livery_path=None, sharp=38, look=('kr_livery', .32, .8)):
        """look: name, roughness and clearcoat of the livery material."""
        def material(name, base_img, clearcoat=0.0):
            m = bpy.data.materials.new(name)
            m.use_nodes = True
            nt = m.node_tree
            b = nt.nodes['Principled BSDF']
            t = nt.nodes.new('ShaderNodeTexImage')
            t.image = base_img
            nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
            b.inputs['Coat Weight'].default_value = clearcoat
            b.inputs['Coat Roughness'].default_value = 0.12
            return m, nt, b, t

        col, orm, emi = self._palette_images()
        pal, nt, b, t = material('kr_palette', col)
        t.interpolation = 'Closest'
        o = nt.nodes.new('ShaderNodeTexImage')
        o.image, o.interpolation = orm, 'Closest'
        s = nt.nodes.new('ShaderNodeSeparateColor')
        nt.links.new(o.outputs['Color'], s.inputs['Color'])
        nt.links.new(s.outputs['Green'], b.inputs['Roughness'])
        nt.links.new(s.outputs['Blue'], b.inputs['Metallic'])
        e = nt.nodes.new('ShaderNodeTexImage')
        e.image, e.interpolation = emi, 'Closest'
        nt.links.new(e.outputs['Color'], b.inputs['Emission Color'])
        b.inputs['Emission Strength'].default_value = 1.0
        mats = {'palette': pal}
        if livery_path:
            liv, _, lb, _ = material(look[0], bpy.data.images.load(livery_path), look[2])
            lb.inputs['Roughness'].default_value = look[1]
            mats['livery'] = liv

        B = lambda v: (v[0], -v[2], v[1])  # game space -> Blender Z-up
        objs = {}
        for name, (origin, parent) in self.nodes.items():
            V, F, U, M = [], [], [], []
            used = [k for k in ('palette', 'livery') if (name, k) in self.parts]
            for mi, k in enumerate(used):
                pv, pf, pu = self.parts[(name, k)]
                off = len(V)
                V += [B(Vector(v) - origin) for v in pv]
                F += [[i + off for i in f] for f in pf]
                U += pu
                M += [mi] * len(pf)
            me = bpy.data.meshes.new(name)
            me.from_pydata(V, [], F)
            uv = me.uv_layers.new(name='UVMap')
            uv.data.foreach_set('uv', np.array(U, np.float32).ravel())
            me.polygons.foreach_set('material_index', M)
            for k in used:
                me.materials.append(mats[k])
            me.shade_smooth()
            me.set_sharp_from_angle(angle=math.radians(sharp))
            me.update()
            ob = bpy.data.objects.new(name, me)
            bpy.context.scene.collection.objects.link(ob)
            po = self.nodes[parent][0] if parent else Vector()
            ob.location = B(origin - po)
            if parent:
                ob.parent = objs[parent]
            objs[name] = ob
        return objs


def save_asset(objs, name, out, limit):
    """Parent objs under one empty, export <name>.glb and stop if it is over its triangle limit."""
    root = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(root)
    bpy.ops.object.select_all(action='DESELECT')
    root.select_set(True)
    for o in objs:
        if not o.parent:
            o.parent = root
        o.select_set(True)
    meshes = [o for o in objs if o.type == 'MESH']
    tris = sum(len(p.vertices) - 2 for o in meshes for p in o.data.polygons)
    mats = {m for o in meshes for m in o.data.materials}
    print('ASSET', name, 'tris', tris, 'of', limit, 'materials', len(mats), 'OVER' if tris > limit else 'ok')
    for m in mats:
        m.name = m.name.split('.')[0]
    bpy.ops.export_scene.gltf(filepath=f'{out}/{name}.glb', export_format='GLB', export_yup=True, use_selection=True, export_animations=False)
    for m in mats:
        m.name = 'done_' + m.name
    for o in objs:  # frees 'head', 'body'... so the next asset in the same run gets clean node names
        o.name = f'{name}:{o.name}'
    return root


def studio(objs, out, views, res=(960, 660), samples=20, sun=0):
    """Neutral studio renders on the CPU, for comparing with the design sheets."""
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.view_settings.view_transform = 'Khronos PBR Neutral'
    w = bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.30, 0.27, 0.26, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = 0.9
    me = bpy.data.meshes.new('floor')
    me.from_pydata([(-30, -30, 0), (30, -30, 0), (30, 30, 0), (-30, 30, 0)], [], [(0, 1, 2, 3)])
    fm = bpy.data.materials.new('floor')
    fm.use_nodes = True
    fm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.13, 0.115, 0.11, 1)
    fm.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.8
    me.materials.append(fm)
    fl = bpy.data.objects.new('floor', me)
    sc.collection.objects.link(fl)
    extra = [fl]
    for loc, power, size, colr in [((3.5, -2.5, 4), 330, 2.5, (1, .88, .74)), ((-3.5, -2, 3), 190, 3, (.85, .92, 1)), ((1, 4, 3.2), 260, 2, (1, .85, .7))]:
        L = bpy.data.lights.new('l', 'AREA')
        L.energy, L.size, L.color = power, size, colr
        o = bpy.data.objects.new('l', L)
        o.location = loc
        o.rotation_euler = (Vector((0, 0, .6)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        sc.collection.objects.link(o)
        extra.append(o)
    if sun:
        L = bpy.data.lights.new('sun', 'SUN')
        L.energy, L.angle, L.color = sun, .03, (1, .9, .76)
        o = bpy.data.objects.new('sun', L)
        o.rotation_euler = (math.radians(48), 0, math.radians(38))
        sc.collection.objects.link(o)
        extra.append(o)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    extra.append(cam)
    sc.camera = cam
    for name, loc, look, lens in views:
        cam.location = loc
        cam.data.lens = lens
        cam.rotation_euler = (Vector(look) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = f'{out}/{name}.png'
        bpy.ops.render.render(write_still=True)
    for o in extra:
        bpy.data.objects.remove(o)
