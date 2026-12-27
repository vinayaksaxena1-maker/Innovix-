"""Three shop houses and one home. blender --background --factory-startup --python street_buildings.py -- <out> [--render]
Run walls.py first. The shop openings are filled by shop_fronts.py."""
import math
import os
import sys
import bpy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from building_parts import *  # noqa: E402,F403
from kit import save_asset, studio  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:]
OUT = os.path.abspath(args[0])
bpy.ops.wm.read_factory_settings(use_empty=True)
MADE = {}


def finish(K, name, limit=3000):
    MADE[name] = save_asset(list(K.build(f'{OUT}/plaster.jpg', look=PLASTER).values()), name, OUT, limit)


GAP = (-OPEN_W / 2 - .06, OPEN_W / 2 + .06)

# ---------------------------------------------------------------- one storey, 6 m, with bench and water pot
K, W, D = kit('shop_1f'), 6.0, 6.0
shell(K, W, GROUND, D)
dado(K, W, 1.05, GAP)
sign(K, 0)
band(K, W, GROUND - .02)
parapet(K, W, GROUND + .14, D)
for i in range(4):  # jali vents
    for j in range(2):
        B(K, 'shade', -2.62 + i * .15, -2.52 + i * .15, 2.55 + j * .15, 2.65 + j * .15, 0, .012)
B(K, 'shutter', 1.98, 2.86, 1.22, 2.55, 0, .04)
for i in range(6):
    B(K, 'shutter_dark', 1.98, 2.86, 1.30 + i * .21, 1.34 + i * .21, .04, .055)
meter(K, -2.05, 1.45)
pipe(K, 2.93, .1, 4.0)
B(K, 'wood', -2.95, -1.70, .46, .52, .30, .66)
for x in (-2.85, -1.80):
    for z in (.35, .61):
        B(K, 'wood_dark', x - .03, x + .03, 0, .46, z - .03, z + .03)
K.turn('brick_red', [(.10, 0), (.22, .12), (.25, .26), (.17, .42), (.10, .47), (.14, .53)], (2.35, 0, .42), 12)
finish(K, 'bld_shop_1f')

# ---------------------------------------------------------------- two storeys, 6 m, balcony
K = kit('shop_2f')
H = GROUND + FLOOR
shell(K, W, H, D)
dado(K, W, 1.05, GAP)
sign(K, 0)
band(K, W, GROUND - .10, 'trim', .12, .10)
balcony(K, -2.75, 1.05, GROUND + .15)
door(K, -.35, GROUND + .15)
window(K, -1.75, GROUND + 1.0)
window(K, 2.0, GROUND + 1.0)
K.box('trim', (-.35, GROUND + 2.62, .34), (1.1, .06, .70), (.12, 0, 0), 0)
clothes(K, -2.6, .9, GROUND + 1.95, .72, 1)
ac(K, 2.0, GROUND + .22)
band(K, W, H - .02)
parapet(K, W, H + .14, D)
tank(K, -1.6, H, -3.2)
pipe(K, 2.90, .1, H)
meter(K, -2.2, 1.45)
for z, m in ((-1.4, 'green'), (-2.4, 'leaf')):  # pots on the balcony
    K.turn('geru', [(.09, 0), (.13, .2)], (z, GROUND + .15, .72), 7)
    K.blob(m, (z, GROUND + .48, .72), (.17, .18, .17), n=6, m=3)
finish(K, 'bld_shop_2f')

# ---------------------------------------------------------------- three storeys, 4 m, narrow
K, W = kit('shop_3f'), 4.0
H = GROUND + 2 * FLOOR
shell(K, W, H, D)
dado(K, W, 1.05, GAP)
sign(K, 0, 3.1)
for f in (0, 1):
    y = GROUND + f * FLOOR
    band(K, W, y - .10, 'geru' if f else 'trim', .12, .10)
    if f:
        balcony(K, -1.75, 1.75, y + .15, .8)
        door(K, .75, y + .15, .85)
        window(K, -.75, y + 1.0, 1.0, 1.25, 'blue')
        clothes(K, -1.6, 1.6, y + 1.98, .62, 4)
    else:
        for x in (-.95, .95):
            window(K, x, y + .95, .9, 1.35, 'blue')
        ac(K, 0, y + .30)
for s in LR:  # full height fins
    a, b = sorted((s * 1.98, s * 1.82))
    B(K, 'trim', a, b, GROUND + .02, H, 0, .10)
band(K, W, H - .02)
parapet(K, W, H + .14, D, arches=5)
B(K, 'livery', -1.8, .1, H, H + 2.2, -4.6, -2.4)  # stair room
B(K, 'trim', -1.95, .25, H + 2.2, H + 2.32, -4.75, -2.25)
B(K, 'teal', -1.1, -.4, H, H + 1.8, -2.4, -2.36)
tank(K, 1.15, H, -3.2, .5)
K.turn('white', [(.05, 0), (.36, .16)], (-.85, H + 2.55, -2.9), 10)  # dish
K.rod('iron', (-.85, H + 2.3, -2.9), (-.85, H + 2.58, -2.9), .02, 4)
pipe(K, -1.68, GROUND + .1, H)
finish(K, 'bld_shop_3f')

# ---------------------------------------------------------------- family home, 6 m, shop shutter down
K, W = kit('house'), 6.0
H = GROUND + FLOOR
B(K, 'livery', -W / 2, W / 2, 0, H, -D, 0)
dado(K, W, 1.05)
B(K, 'trim', .15, 2.75, .20, 2.92, .02, .10)
B(K, 'shutter', .30, 2.60, .22, 2.78, .10, .13)
for i in range(13):
    B(K, 'shutter_dark', .30, 2.60, .34 + i * .19, .375 + i * .19, .13, .15)
B(K, 'iron', 1.33, 1.57, .30, .36, .15, .19)
B(K, 'stone', .15, 2.75, 0, .20, .02, .34)
for i in range(3):  # raised doorstep
    B(K, 'stone' if i % 2 else 'stone_dark', -2.5 + i * .12, -.5 - i * .12, i * .15, (i + 1) * .15, .02, .95 - i * .28)
x, y = -1.5, .45
B(K, 'trim', x - .78, x - .54, y, y + 2.0, .02, .12)
B(K, 'trim', x + .54, x + .78, y, y + 2.0, .02, .12)
pointed_arch(K, 'trim', x - .54, x + .54, y + 2.0, y + 3.0, .02, .12, back=False)
B(K, 'trim', x - .78, x - .54, y + 2.0, y + 3.0, .02, .12)
B(K, 'trim', x + .54, x + .78, y + 2.0, y + 3.0, .02, .12)
B(K, 'wood', x - .54, x + .54, y + 2.0, y + 2.9, .02, .05)
door(K, x, y, 1.0, 1.95, 'wood')
B(K, 'geru', x - .86, x + .86, y + 3.0, y + 3.12, .02, .20)
band(K, W, GROUND - .10, 'trim', .12, .10)
balcony(K, -.10, 2.80, GROUND + .15)
door(K, .65, GROUND + .15, paint='blue')
window(K, 2.05, GROUND + 1.0, .9, 1.25, 'blue')
window(K, -1.65, GROUND + .9, 1.3, 1.4, 'blue')
clothes(K, .05, 2.65, GROUND + 1.95, .72, 6)
band(K, W, H - .02)
parapet(K, W, H + .14, D)
tank(K, 1.6, H, -3.4)
meter(K, -2.75, 1.45)
pipe(K, 2.92, .1, H)
K.box('white', (-2.35, .18, .80), (.36, .36, .36), bevel=0)  # tulsi stand
K.box('geru', (-2.35, .40, .80), (.42, .08, .42), bevel=0)
K.blob('leaf', (-2.35, .72, .80), (.20, .28, .20), n=7, m=4)
finish(K, 'bld_house')

if '--render' in args:
    tint = {'bld_shop_1f': ('#EAD9B8', -8.5), 'bld_shop_2f': ('#D9A14A', -2.5), 'bld_shop_3f': ('#C98078', 2.5), 'bld_house': ('#7FB3A0', 7.5)}
    from kit import srgb
    for n, (h, x) in tint.items():
        MADE[n].location.x = x
        for m in MADE[n].children[0].data.materials:
            if 'plaster' in m.name:
                nt = m.node_tree
                p, t = nt.nodes['Principled BSDF'], next(q for q in nt.nodes if q.type == 'TEX_IMAGE')
                mix = nt.nodes.new('ShaderNodeMix')
                mix.data_type, mix.blend_type = 'RGBA', 'MULTIPLY'
                mix.inputs['Factor'].default_value = 1
                nt.links.new(t.outputs['Color'], mix.inputs[6])
                mix.inputs[7].default_value = (*[c ** 2.2 for c in srgb(h)], 1)
                nt.links.new(mix.outputs[2], p.inputs['Base Color'])
    studio(None, OUT, [('bld_row', (2, -25, 3.2), (-.3, 0, 5.0), 42), ('bld_near', (-7.2, -9, 2.0), (-5.0, 0, 3.2), 30)], res=(1100, 700), samples=12, sun=3)
