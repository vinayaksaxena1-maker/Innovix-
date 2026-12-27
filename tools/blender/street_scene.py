"""Puts the exported GLBs together at the game's real street measurements, to prove they line up.
blender --background --factory-startup --python street_scene.py -- <glb dir> <out.png>"""
import math
import os
import sys
import bpy
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import srgb  # noqa: E402
SRC, PNG = [os.path.abspath(a) for a in sys.argv[sys.argv.index('--') + 1:][:2]]
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
LIB = {}


def load(name):
    if name not in LIB:
        old = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=f'{SRC}/{name}.glb')
        LIB[name] = [o for o in bpy.data.objects if o not in old]
        for o in LIB[name]:
            o.hide_render = True
    return LIB[name]


def put(name, x, along, turn=0, up=0, only=None, tint=None, skip='far', look=0):
    """Game street space: x across, along = metres ahead of the rider, turn in degrees."""
    root = bpy.data.objects.new('at', None)
    sc.collection.objects.link(root)
    root.location, root.rotation_euler = (x, along, up), (0, 0, math.radians(turn))
    for o in load(name):
        if o.type == 'MESH' and not o.name.startswith('Icosphere') and (not only or o.name.split('.')[0] in ((only,) if isinstance(only, str) else only)) and not o.name.startswith(skip):
            c = bpy.data.objects.new('i', o.data)
            sc.collection.objects.link(c)
            bpy.context.view_layer.update()
            c.parent, c.matrix_local = root, o.matrix_world.copy()
            for i, m in enumerate(o.data.materials):
                if look and m.name.startswith('kr_' + name):  # another colour of the same model
                    w = m.copy()
                    for q in w.node_tree.nodes:
                        if q.type == 'TEX_IMAGE' and q.image.colorspace_settings.name != 'Non-Color':
                            q.image = bpy.data.images.load(f'{SRC}/tex/{name}_{look}.jpg')
                    c.material_slots[i].link = 'OBJECT'
                    c.material_slots[i].material = w
                if tint and 'plaster' in m.name:
                    key = 'wall' + tint
                    w = bpy.data.materials.get(key)
                    if not w:
                        w = m.copy()
                        w.name = key
                        nt = w.node_tree
                        p, t = nt.nodes['Principled BSDF'], next(q for q in nt.nodes if q.type == 'TEX_IMAGE')
                        mix = nt.nodes.new('ShaderNodeMix')
                        mix.data_type, mix.blend_type = 'RGBA', 'MULTIPLY'
                        mix.inputs['Factor'].default_value = 1
                        nt.links.new(t.outputs['Color'], mix.inputs[6])
                        mix.inputs[7].default_value = (*[v ** 2.2 for v in srgb(tint)], 1)
                        nt.links.new(mix.outputs[2], p.inputs['Base Color'])
                    c.material_slots[i].link = 'OBJECT'
                    c.material_slots[i].material = w


COL = ['#EAD9B8', '#D9A14A', '#C98078', '#7FB3A0', '#C4704E', '#8FB9D3']
ROW = {-1: [('map_depot', 8, None), ('bld_shop_2f', 6, 'sweets'), ('bld_shop_1f', 6, 'chai_stall'), ('lm_green_park', 17.4, None), ('bld_shop_2f', 6, 'bakery'), ('bld_shop_3f', 4, 'paan')],
       1: [('bld_shop_1f', 6, 'kirana'), ('bld_shop_3f', 4, 'electronics'), ('bld_shop_2f', 6, 'kapda'), ('bld_house', 6, None), ('bld_shop_1f', 6, 'cycle_repair'), ('bld_shop_2f', 6, 'hardware'), ('bld_shop_3f', 4, 'pharmacy'), ('bld_shop_2f', 6, 'chai_stall'), ('bld_shop_1f', 6, 'sweets')]}
for s, row in ROW.items():
    a = 1.0
    for i, (b, w, shop) in enumerate(row):
        put(b, s * 10.58, a + w / 2, -s * 90, .0, only=('green_park', 'sign') if b == 'lm_green_park' else None, tint=COL[(i * 2 + (s > 0)) % 6] if b != 'map_depot' else '#F1E2C2')
        if shop:
            put('kit_shop_fronts', s * 10.58, a + w / 2, -s * 90, .32, only='shop_' + shop)
        a += w
    for k in range(-2, 18):
        for part in ('kerb', 'footpath'):
            put('kit_road', s * 7.5, 1.5 + k * 3, 0 if s > 0 else 180, only=part)
    for k, d in enumerate((13, 45)):
        put('prop_tree_' + 'ab'[(k + (s > 0)) % 2], s * 9.2, d + (6 if s > 0 else 0), 40 * k, .2)
    for d in (4, 26):
        put('prop_lamp', s * 7.95, d + (9 if s > 0 else 0), -s * 90, .2)
put('prop_power_pole', 8.3, 7, 0, .2)
put('prop_power_pole', 8.3, 30, 0, .2)
put('prop_chai_cart', -6.0, 17, 80)
put('prop_sabzi_thela', 6.2, 19, -95)
put('map_chauraha', 0, 56, 0, only='chhatri')
put('lm_green_park', -24, 36, -90, only=('floodlight',))
put('npc_gupta', -5.2, 14.9, 60)
put('npc_man_kurta', -8.6, 9.5, 180, .22)
put('npc_woman_saree', 8.9, 10.2, 200, .22)
put('npc_man_shirt', 8.6, 16.5, 10, .22)
put('npc_woman_salwar', -8.7, 19.5, -5, .22)
put('npc_man_shirt', -8.3, 27, 175, .22, look=2)
put('npc_woman_saree', 8.8, 24, 5, .22, look=1)
put('animal_gaay', 4.6, 10.6, -70)
put('animal_kutta', -4.6, 9.6, 115)
put('veh_auto', -2.9, 21, 180)
put('veh_erickshaw', 2.2, 27, 0)
put('veh_auto', -1.6, 36, 0)
put('kit_road', 7.5, 11, 0, only=('broken_edge',))
put('kit_road', -2.5, 9, 0, only=('manhole',))
for d in (9, 12, 15):
    put('prop_coin', -1.2, d, 0, .3)
put('hero_bike', 1.0, 3.6, 180)
put('npc_bablu', 1.0, 3.6, 180)


def flat(name, x0, x1, y0, y1, z, c, rough=.9):
    me = bpy.data.meshes.new(name)
    me.from_pydata([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], [], [(0, 1, 2, 3)])
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value, p.inputs['Roughness'].default_value = (*c, 1), rough
    me.materials.append(m)
    sc.collection.objects.link(bpy.data.objects.new(name, me))


flat('ground', -80, 80, -20, 160, -.02, (.20, .15, .11))
flat('asphalt', -7.5, 7.5, -20, 160, 0, (.075, .072, .07))
for k in range(16):
    flat('dash', -.07, .07, 2 + k * 5, 4.2 + k * 5, .006, (.75, .70, .58))
w = bpy.data.worlds.new('sky')
sc.world = w
w.use_nodes = True
w.node_tree.nodes['Background'].inputs[0].default_value = (.62, .68, .78, 1)
w.node_tree.nodes['Background'].inputs[1].default_value = .75
L = bpy.data.lights.new('sun', 'SUN')
L.energy, L.angle, L.color = 4.2, .02, (1, .84, .62)
o = bpy.data.objects.new('sun', L)
o.rotation_euler = (math.radians(40), math.radians(24), 0)
sc.collection.objects.link(o)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
sc.collection.objects.link(cam)
cam.location, cam.data.lens = (1.2, -1.6, 2.6), 24
cam.rotation_euler = (Vector((.2, 14, 2.5)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
sc.camera = cam
r = sc.render
r.engine, r.resolution_x, r.resolution_y, r.filepath = 'CYCLES', 1280, 720, PNG
sc.cycles.samples, sc.cycles.use_denoising, sc.cycles.max_bounces = 16, True, 4
sc.view_settings.view_transform = 'Khronos PBR Neutral'
print('SCENE tris', sum(sum(len(p.vertices) - 2 for p in q.data.polygons) for q in bpy.data.objects if q.type == 'MESH' and not q.hide_render))
bpy.ops.render.render(write_still=True)
