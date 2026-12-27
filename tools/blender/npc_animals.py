"""Street cow and street dog, second version: one smooth skin, painted and baked, on a small rig.
  blender --background --factory-startup --python npc_animals.py -- <out> gaay|kutta [--render]
Bones: body, neck, head, tail_1, tail_2, and per leg up_, lo_, foot_ + fl fr bl br."""
import math
import os
import sys
import bpy
import numpy as np
from mathutils import Matrix, Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bakekit import Figure, ball, export, fbm, fuse, join, link, rgb, smooth01, tube  # noqa: E402
from kit import studio  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:]
OUT, WHO = os.path.abspath(args[0]), args[1]
os.makedirs(f'{OUT}/tex', exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
D = bpy.data
F = Figure('animal_' + WHO, OUT, 1024)
SG = ((1, 'l'), (-1, 'r'))
V3 = Vector


def ss(a, b, t):
    t = np.clip((t - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def cloud(p, f, seed=0):
    """Smooth vectorised noise, about -1..1."""
    r = np.random.default_rng(seed)
    out = np.zeros(len(p))
    for i in range(14):
        d = r.normal(size=3)
        d /= np.linalg.norm(d)
        out += np.sin(p @ d * f * r.uniform(.6, 1.7) + r.uniform(0, 7))
    return out / 3.8


def mix(c, h, k):
    return c * (1 - k[:, None]) + rgb(h) * k[:, None]


def fur(p, c, amount=.10, f=90):
    n = cloud(p * np.array([1, .35, 1]), f, 3) * .5 + (np.random.default_rng(1).random(len(p)) - .5) * .8
    return np.clip(c * (1 + amount * n[:, None]), 0, 1)


def plain(h, a=.08):
    return lambda p, q, c, v: fur(p, np.repeat(rgb(h)[None], len(p), 0), a)


def eyes(c, r, lid):
    E = []
    for s, _ in SG:
        E.append(ball((s * c[0], c[1], c[2]), (r, r, r)))
    o = join(E)

    def col(p, q, _, v):
        p = q
        out = np.repeat(rgb('#1A100B')[None], len(p), 0)
        side = np.stack([np.sign(p[:, 0]) * .75, np.full(len(p), -.35), np.full(len(p), .56)], 1)
        d = p - np.stack([np.sign(p[:, 0]) * c[0], np.full(len(p), c[1]), np.full(len(p), c[2])], 1)
        glint = np.linalg.norm(d / r - side, axis=1) < .24
        out[glint] = rgb('#E9E4DC')
        return out
    F.add('eyes', o, 220, col, density=2.2, flat=True)


def gaay():
    parts = [tube([(0, y, z) for y, z, *_ in B], [(a, b) for *_, a, b in B], 40, 8) for B in [[(.82, 1.12, .07, .10), (.76, 1.12, .15, .19), (.62, 1.10, .215, .25), (.40, 1.07, .25, .285), (.10, 1.02, .285, .325), (-.22, 1.02, .265, .325), (-.48, 1.06, .205, .30), (-.66, 1.13, .14, .22), (-.74, 1.16, .08, .14)]]]
    parts += [ball((0, -.42, 1.40), (.090, .19, .115), (.30, 0, 0)), ball((0, -.24, 1.31), (.12, .30, .075)), ball((0, -.56, 1.36), (.075, .18, .08), (-.6, 0, 0)),
              tube([(0, -.46, 1.14), (0, -.74, 1.29), (0, -.96, 1.43)], [(.15, .25), (.095, .165), (.08, .11)], 32, 8),
              tube([(0, -.36, .74), (0, -.60, .80), (0, -.80, .98), (0, -.93, 1.17), (0, -1.02, 1.30)], [(.03, .05), (.026, .11), (.022, .10), (.020, .08), (.018, .05)], 20, 6),
              tube([(0, -.94, 1.505), (0, -1.02, 1.46), (0, -1.12, 1.375), (0, -1.23, 1.275), (0, -1.32, 1.20), (0, -1.375, 1.155)], [(.072, .075), (.098, .115), (.088, .105), (.063, .078), (.066, .064), (.040, .036)], 32, 7),
              ball((0, .34, .745), (.105, .15, .085))]
    for s, _ in SG:
        parts += [ball((s * .165, .52, 1.265), (.055, .09, .05)), ball((s * .084, -1.075, 1.452), (.026, .046, .024), (.6, 0, 0)),
                  ball((s * .165, -.44, 1.03), (.10, .165, .25), (.12, 0, 0)), ball((s * .175, .58, 1.00), (.105, .19, .26), (-.15, 0, 0)),
                  tube([(s * .175, -.44, .92), (s * .17, -.42, .72), (s * .165, -.415, .56), (s * .165, -.42, .46), (s * .165, -.41, .33), (s * .165, -.41, .18), (s * .165, -.42, .115), (s * .165, -.445, .065)],
                       [(.085, .11), (.062, .075), (.046, .052), (.050, .056), (.033, .037), (.031, .035), (.042, .046), (.040, .048)], 24, 6),
                  tube([(s * .18, .56, .95), (s * .18, .54, .76), (s * .175, .60, .62), (s * .17, .675, .52), (s * .17, .665, .42), (s * .17, .645, .30), (s * .17, .635, .17), (s * .17, .625, .115), (s * .17, .60, .065)],
                       [(.095, .17), (.075, .12), (.050, .072), (.044, .058), (.036, .044), (.032, .037), (.031, .035), (.042, .046), (.040, .048)], 24, 6),
                  tube([(s * .075, -.965, 1.47), (s * .15, -.95, 1.465), (s * .235, -.945, 1.425), (s * .30, -.955, 1.37)], [(.020, .024), (.014, .044), (.012, .046), (.005, .010)], 20, 6)]
    parts.append(tube([(0, .78, 1.21), (0, .865, 1.17), (0, .895, 1.05), (0, .90, .85), (0, .90, .66)], [.040, .032, .022, .016, .015], 16, 8))

    def form(p, n):
        d = .0022 * fbm(p, (14, 14, 14), 1)
        ax = abs(p.x)
        if ax > .12 and -.30 < p.y < .34 and p.z > .84:  # ribs, faint
            d += .0035 * math.sin(p.y * 62 + p.z * 6) * smooth01(-.30, -.2, p.y) * smooth01(.34, .15, p.y)
        if .20 < p.y < .46 and p.z > .95 and ax > .1:  # hollow in front of the hip
            d -= .022 * math.exp(-((p.y - .34) / .09) ** 2 - ((p.z - 1.16) / .10) ** 2)
        if -.98 < p.y < -.5 and p.z < 1.28:  # neck and dewlap folds
            d += .0035 * math.sin((p.y * .8 + p.z * .75) * 85 + 2 * fbm(p, (6, 6, 6))) * smooth01(1.28, 1.05, p.z)
        for s in (1, -1):  # nostrils, eye sockets
            d -= .016 * math.exp(-((p.x - s * .036) / .013) ** 2 - ((p.y + 1.375) / .022) ** 2 - ((p.z - 1.178) / .013) ** 2)
        if p.y < -1.26:
            d -= .006 * math.exp(-((p.z - 1.135 - (p.y + 1.36) * -.25) / .005) ** 2)
        return d
    o = fuse(parts, .0105, 16, form)
    look = [dict(b='#D9D2C6', d='#8F857B', l='#A79C90', patch=None), dict(b='#9A5B34', d='#5E3320', l='#C08A5E', patch=None), dict(b='#E4DDD0', d='#B9AC9C', l='#D8CFC0', patch='#2A2220'), dict(b='#C79A68', d='#8A623C', l='#DDC09A', patch='#EDE6D8')]

    def coat(p, q, c, v):
        p, L = q, look[v]
        y, z, ax = p[:, 1], p[:, 2], np.abs(p[:, 0])
        out = np.repeat(rgb(L['b'])[None], len(p), 0)
        out = mix(out, L['d'], .75 * ss(1.25, 1.45, z) * ss(-.15, -.3, y) * ss(-.85, -.6, y))
        out = mix(out, L['d'], .55 * ss(-.70, -1.0, y) * ss(1.0, 1.25, z))
        out = mix(out, L['l'], .7 * ss(.95, .72, z) * ss(-.3, 0, y + .3))
        if L['patch']:
            out = mix(out, L['patch'], ss(.18, .30, cloud(p, 5.2, 11 + v)) * ss(.30, .42, z))
        out = mix(out, L['d'], .7 * ss(.55, .15, z))
        out = mix(out, '#C98F7F', ss(.80, .74, z) * ss(.16, .22, y) * ss(.52, .46, y) * (ax < .13))
        out = mix(out, '#E8DFD0', .75 * np.exp(-((y + 1.24) / .055) ** 2) * (z > 1.0))
        out = mix(out, '#3A2B27', ss(-1.305, -1.335, y))
        out = mix(out, '#C99A88', .8 * np.exp(-((ax - .20) / .06) ** 2) * (y < -.955) * (y > -1.02) * (z > 1.36) * (ax > .11))
        out = mix(out, '#2B1E1A', .85 * np.exp(-(((ax - .100) / .03) ** 2 + ((y + 1.085) / .040) ** 2 + ((z - 1.432) / .021) ** 2) * 1.1))
        return fur(p, out)
    F.add('body', o, 5200, coat)
    eyes((.0865, -1.086, 1.432), .0190, None)
    H = []
    for s, _ in SG:
        H.append(tube([(s * .045, -.945, 1.525), (s * .095, -.945, 1.565), (s * .150, -.955, 1.63), (s * .165, -.985, 1.71), (s * .135, -1.01, 1.785)], [.030, .028, .023, .015, .004], 16, 7))
    F.add('horns', join(H), 360, lambda p, q, c, v: fur(p, mix(np.repeat(rgb('#8D7D68')[None], len(p), 0), '#2C2420', ss(1.66, 1.77, p[:, 2])) * (1 - .12 * (np.sin(p[:, 2] * 420) > .4))[:, None], .1))
    H = []
    for s, _ in SG:
        for x, y in ((.165, -.455), (.17, .59)):
            for t in (-1, 1):
                H.append(tube([(s * x + t * .021, y + .035, .001), (s * x + t * .021, y + .03, .035), (s * x + t * .019, y + .015, .085)], [(.022, .058), (.021, .052), (.017, .040)], 14, 3))
    F.add('hooves', join(H), 560, lambda p, q, c, v: fur(p, mix(np.repeat(rgb('#3B302A')[None], len(p), 0), '#6A5A4C', ss(.05, 0, p[:, 2])), .12))
    F.add('tuft', fuse([tube([(0, .90, .70), (0, .905, .60), (0, .91, .50), (0, .90, .40)], [.014, .036, .040, .006], 18, 8)], .006, 1, lambda p, n: .006 * math.sin(math.atan2(p.y - .905, p.x) * 9 + p.z * 25)), 240, plain('#241B18', .25))
    # rope and bell
    c, ax = V3((0, -.80, 1.25)), V3((0, -.72, .52)).normalized()
    q = V3((0, 0, 1)).rotation_difference(ax)
    loop = [c + q @ V3((.112 * math.cos(a), .185 * math.sin(a), 0)) for a in np.linspace(0, 2 * math.pi, 25)]
    F.add('rope', tube(loop, [.0085] * 25, 10, 2), 420, lambda p, q_, c_, v: np.where((np.sin(p[:, 0] * 160 + p[:, 2] * 190) > 0)[:, None], rgb('#B5342B'), rgb('#D9A441')))
    b = min(loop, key=lambda p: p.z)
    F.add('bell', fuse([tube([b + V3((0, -.008, dz)) for dz in (.0, -.018, -.05, -.075)], [.012, .024, .030, .037], 20, 4)], .003, 2), 160, plain('#B98A33', .1))
    J = dict(body=((0, .60, 1.1), (0, -.50, 1.1), .30), neck=((0, -.52, 1.18), (0, -.94, 1.42), .16), head=((0, -.97, 1.46), (0, -1.36, 1.17), .11),
             tail_1=((0, .84, 1.20), (0, .90, .90), .03), tail_2=((0, .90, .90), (0, .90, .42), .035))
    for s, side in SG:
        J['up_f' + side] = ((s * .17, -.42, .98), (s * .165, -.42, .47), .085)
        J['lo_f' + side] = ((s * .165, -.42, .47), (s * .165, -.415, .13), .045)
        J['foot_f' + side] = ((s * .165, -.42, .13), (s * .165, -.46, .02), .05)
        J['up_b' + side] = ((s * .18, .56, .98), (s * .17, .665, .52), .11)
        J['lo_b' + side] = ((s * .17, .665, .52), (s * .17, .635, .13), .045)
        J['foot_b' + side] = ((s * .17, .635, .13), (s * .17, .59, .02), .05)
    return J


def kutta():
    parts = [tube([(0, y, z) for y, z, *_ in B], [(a, b) for *_, a, b in B], 32, 8) for B in [[(.315, .470, .025, .03), (.285, .470, .055, .06), (.20, .467, .070, .076), (.07, .450, .068, .076), (-.08, .425, .082, .108), (-.20, .432, .080, .115), (-.285, .470, .056, .08), (-.32, .49, .03, .045)]]]
    parts += [tube([(0, -.24, .49), (0, -.33, .585), (0, -.395, .675)], [(.062, .085), (.048, .060), (.044, .050)], 24, 8),
              ball((0, -.415, .705), (.054, .066, .053)), ball((0, -.445, .725), (.036, .04, .032)),
              tube([(0, -.44, .695), (0, -.495, .684), (0, -.55, .673), (0, -.588, .668)], [(.043, .043), (.031, .033), (.025, .028), (.017, .020)], 20, 7)]
    for s, _ in SG:
        parts += [tube([(s * .030, -.400, .735), (s * .040, -.398, .768), (s * .046, -.400, .796), (s * .050, -.404, .818)], [(.030, .015), (.027, .012), (.016, .008), (.003, .003)], 16, 6),
                  ball((s * .055, -.215, .42), (.036, .062, .085), (.2, 0, 0)), ball((s * .055, .225, .42), (.038, .072, .085), (-.2, 0, 0)),
                  tube([(s * .062, -.225, .40), (s * .062, -.215, .31), (s * .060, -.205, .235), (s * .060, -.212, .15), (s * .060, -.212, .075), (s * .060, -.225, .035)], [(.034, .046), (.025, .031), (.021, .024), (.017, .019), (.0165, .019), (.020, .023)], 18, 6),
                  tube([(s * .062, .215, .40), (s * .062, .195, .31), (s * .060, .225, .235), (s * .058, .278, .165), (s * .058, .270, .10), (s * .058, .258, .055), (s * .058, .245, .030)], [(.036, .066), (.030, .046), (.022, .029), (.017, .021), (.0155, .018), (.017, .020), (.019, .022)], 18, 6),
                  ball((s * .060, -.245, .020), (.025, .036, .021)), ball((s * .058, .225, .020), (.024, .035, .021))]
    parts.append(tube([(0, .29, .488), (0, .345, .525), (0, .372, .590), (0, .345, .645), (0, .290, .650), (0, .262, .612)], [.018, .021, .025, .025, .020, .006], 16, 8))

    def form(p, n):
        d = .0012 * fbm(p, (40, 40, 40), 1)
        if abs(p.x) > .03 and -.12 < p.y < .12 and p.z > .36:
            d += .0013 * math.sin(p.y * 170 + p.z * 20)
        if p.z < .032:  # toes
            d -= .0035 * (abs(math.sin((abs(p.x) - .060) * 190)) < .22) * (p.y < -.255 or .17 < p.y < .212)
        if p.y < -.47 and .62 < p.z < .70:  # mouth line
            d -= .0035 * math.exp(-((p.z - .659 - (p.y + .588) * -.05) / .0022) ** 2)
        for s in (1, -1):
            d -= .007 * math.exp(-((p.x - s * .047) / .012) ** 2 - ((p.y + .388 + .02) / .010) ** 2 - ((p.z - .785) / .022) ** 2)
        return d
    o = fuse(parts, .0042, 5, form)
    look = [dict(b='#B9834E', d='#7E5230', l='#EADBC2', patch=None), dict(b='#E9DFCF', d='#CDBDA5', l='#F2EBDF', patch='#A2683C'), dict(b='#2E2623', d='#1C1715', l='#C48B55', patch=None), dict(b='#8C6B50', d='#4C382B', l='#D8C2A4', patch='#4C382B')]

    def coat(p, q, c, v):
        p, L = q, look[v]
        y, z, ax = p[:, 1], p[:, 2], np.abs(p[:, 0])
        out = np.repeat(rgb(L['b'])[None], len(p), 0)
        out = mix(out, L['d'], .65 * ss(.49, .55, z) * ss(-.25, -.1, y))
        out = mix(out, L['l'], .85 * ss(.385, .335, z) * ss(-.30, -.24, y) * (ax < .05))
        out = mix(out, L['l'], .85 * ss(-.255, -.30, y) * ss(.57, .50, z))
        out = mix(out, L['l'], .85 * ss(.12, .05, z))
        out = mix(out, L['l'], .7 * ss(-.48, -.52, y) * ss(.688, .672, z))
        if L['patch']:
            out = mix(out, L['patch'], ss(.15, .28, cloud(p, 14, 21 + v)) * ss(.16, .22, z))
        out = mix(out, '#2A1E1A', .5 * ss(-.50, -.57, y) * ss(.60, .64, z))
        out = mix(out, L['d'], .7 * ss(.80, .84, z))
        out = mix(out, '#C99584', .75 * ss(.765, .78, z) * ss(.83, .81, z) * (y < -.398))
        out = mix(out, '#1C1412', ss(-.580, -.590, y) * ss(.662, .668, z))
        out = mix(out, '#1E1512', .8 * np.exp(-(((ax - .036) / .012) ** 2 + ((y + .468) / .014) ** 2 + ((z - .716) / .009) ** 2)))
        out = mix(out, '#2A1C19', .8 * np.exp(-((z - .659 - (y + .588) * -.05) / .0024) ** 2) * (y < -.475))
        return fur(p, out, .12, 260)
    F.add('body', o, 4300, coat)
    eyes((.0300, -.462, .7150), .0082, None)
    F.add('nose', ball((0, -.597, .681), (.0150, .012, .0115)), 80, plain('#17110F', .02), flat=True)
    J = dict(body=((0, .24, .45), (0, -.22, .44), .085), neck=((0, -.27, .50), (0, -.385, .655), .055), head=((0, -.40, .69), (0, -.59, .67), .05),
             tail_1=((0, .30, .49), (0, .372, .59), .024), tail_2=((0, .372, .59), (0, .27, .63), .03))
    for s, side in SG:
        J['up_f' + side] = ((s * .06, -.22, .42), (s * .06, -.207, .235), .033)
        J['lo_f' + side] = ((s * .06, -.207, .235), (s * .06, -.212, .06), .02)
        J['foot_f' + side] = ((s * .06, -.212, .06), (s * .06, -.26, .015), .025)
        J['up_b' + side] = ((s * .06, .21, .42), (s * .058, .235, .225), .042)
        J['lo_b' + side] = ((s * .058, .235, .225), (s * .058, .265, .075), .022)
        J['foot_b' + side] = ((s * .058, .265, .075), (s * .058, .21, .015), .025)
    return J


J = {'gaay': gaay, 'kutta': kutta}[WHO]()


def warp(p):
    """Dog: shorter neck, bigger head, sturdier body."""
    if WHO == 'gaay':
        return p
    k = smooth01(-.24, -.38, p.y)
    c = V3((0, -.40, .68))
    p = p.lerp(c + (p - c) * 1.13, k)
    return V3((p.x * (1 + .13 * (1 - k)), p.y + .035 * k, p.z - .060 * k))


for q in F.pieces:
    me = q['low'].data
    a = me.attributes.new('par', 'FLOAT_VECTOR', 'POINT')
    a.data.foreach_set('vector', np.array([v.co[:] for v in me.vertices], np.float32).ravel())
    for o in (me, q['high'].data):
        for v in o.vertices:
            v.co = warp(v.co)
J = {n: (tuple(warp(V3(a))), tuple(warp(V3(b))), r) for n, (a, b, r) in J.items()}
F.bake(ao=.75, reach=.016 if WHO == 'gaay' else .012, distance=.5 if WHO == 'gaay' else .2)
low = F.low
ad = D.armatures.new('rig')
arm = link(D.objects.new('rig', ad))
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode='EDIT')
for n, (a, b, _) in J.items():
    e = ad.edit_bones.new(n)
    e.head, e.tail = a, b
for n in J:
    k = n.split('_')
    up = {'neck': 'body', 'head': 'neck', 'tail_1': 'body', 'tail_2': 'tail_1'}.get(n) or {'up': 'body', 'lo': 'up_' + k[-1], 'foot': 'lo_' + k[-1]}.get(k[0])
    if up:
        ad.edit_bones[n].parent = ad.edit_bones[up]
bpy.ops.object.mode_set(mode='OBJECT')
vg = {n: low.vertex_groups.new(name=n) for n in J}
piece = {}
for f, d in zip(low.data.polygons, low.data.attributes['piece'].data):
    for i in f.vertices:
        piece[i] = F.pieces[d.value]['name']
for v in low.data.vertices:
    n, w = piece[v.index], {}
    if n in ('eyes', 'horns', 'nose'):
        w = {'head': 1}
    elif n in ('rope', 'bell'):
        w = {'neck': 1}
    elif n == 'tuft':
        w = {'tail_2': 1}
    else:
        for b, (a, c, r) in J.items():
            if b[-1] in 'lr' and b[-2] in 'fb' and b != 'tail_1' and (v.co.x > 0) != (b[-1] == 'l'):
                continue
            a, c = V3(a), V3(c)
            t = min(max((v.co - a).dot(c - a) / (c - a).length_squared, 0), 1)
            d = (v.co - a.lerp(c, t)).length / r
            if b.startswith('up_'):  # the shoulder belongs mostly to the body
                d *= 1 + .8 * smooth01(.5, 0, t)
            w[b] = 1 / (d + .12) ** 5
    best = sorted(w.items(), key=lambda q: -q[1])[:4]
    t = sum(x for _, x in best)
    for b, x in best:
        if x / t > .01:
            vg[b].add([v.index], x / t, 'REPLACE')
for o in list(D.objects):
    if o not in (arm, low):
        D.objects.remove(o)
for a in ('piece', 'par', 'pidv'):
    low.data.attributes.remove(low.data.attributes[a])
low, far = export(F, arm, f'{OUT}/animal_{WHO}.glb', 2000 if WHO == 'gaay' else 1200)

if '--render' in args:
    mats = [low.data.materials[0]] + [F.material(v) for v in range(1, 4)]
    far.hide_render = True
    COW = WHO == 'gaay'

    def pose(a, R, drop=0):
        for pb in a.pose.bones:
            pb.rotation_mode = 'QUATERNION'
        for n, deg in R.items():
            pb = a.pose.bones[n]
            h = pb.matrix.translation.copy()
            pb.matrix = Matrix.Translation(h) @ Matrix.Rotation(math.radians(deg), 4, 'X') @ Matrix.Translation(-h) @ pb.matrix
            bpy.context.view_layer.update()
        a.location.z -= drop
    g = 2.5 if COW else 1.15
    WALK = dict(up_fl=-20, lo_fl=6, up_fr=16, lo_fr=14, up_bl=16, lo_bl=6, up_br=-16, lo_br=8, tail_1=8, neck=5)
    RUN = dict(up_fl=-45, lo_fl=10, up_fr=-30, lo_fr=20, up_bl=42, lo_bl=-10, up_br=30, lo_br=-5, neck=8)
    SIT = dict(up_fl=-78, lo_fl=150, foot_fl=30, up_fr=-78, lo_fr=150, foot_fr=30, up_bl=-62, lo_bl=88, foot_bl=40, up_br=-62, lo_br=88, foot_br=40, tail_1=-20, neck=-6)
    copies = [(arm, low)]
    for k in range(1, 4):
        a2, l2 = link(arm.copy()), link(low.copy())
        l2.data = low.data.copy()
        l2.data.materials[0] = mats[k]
        l2.parent, l2.modifiers[0].object = a2, a2
        copies.append((a2, l2))
    for k, (a, _) in enumerate(copies):
        a.location = (-(k % 2) * g, (k // 2) * g * 1.0, 0)
        a.rotation_euler.z = math.radians((-62, -62, -62, -62)[k])
    pose(copies[1][0], WALK)
    pose(copies[2][0], WALK if COW else RUN)
    if COW:
        pose(copies[3][0], SIT, .70)
    q = 1 if COW else .42
    studio(None, OUT, [(f'p_{WHO}', (-g / 2, -8.2 * q, 4.6 * q), (-g / 2, g * .42, .62 * q), 50), (f'pf_{WHO}', (-1.9 * q, -2.7 * q, 1.75 * q), (-.55 * q, -.25 * q, 1.15 * q if COW else .50), 50)] + ([('ps_gaay', (-7.0, .0, 2.0), (-2.6, 2.5, .55), 50)] if COW else []), res=(1000, 620), samples=14, sun=2.2)
