"""Traffic constable and Inspector Tiwari. Not run alone: npc_people.py loads it for who = traffic_cop | tiwari
and lends it the body, the cloth builders and the Figure. No real force emblem or name anywhere."""
import math
import numpy as np
from mathutils import Matrix, Quaternion, Vector

FWD = Vector((0, 1, 0))


def patch(T, c, w, h, thick, ray=FWD, across=Vector((1, 0, 0)), n=8, point=0.0, lift=0.0):
    """Small sheet lying on the cloth T, centred where a ray through c meets it."""
    c, ray, across = Vector(c), Vector(ray).normalized(), Vector(across).normalized()
    down = ray.cross(across)
    down = -down if down.z > 0 or (abs(down.z) < .1 and down.y > 0) else down
    V = []
    for j in range(n):
        for i in range(n):
            u, t = i / (n - 1) - .5, j / (n - 1) - .5
            q = c + across * w * u + down * (h * t + (point * (1 - 2 * abs(u)) if j == n - 1 else 0))
            hit = T.ray_cast(q - ray * .5, ray)
            V.append((hit[0] or q) - ray * (thick * .8 + lift))
    o = new_object('patch', V, [(j * n + i, (j + 1) * n + i, (j + 1) * n + i + 1, j * n + i + 1) for j in range(n - 1) for i in range(n - 1)])
    m = o.modifiers.new('t', 'SOLIDIFY')
    m.thickness, m.offset = thick, 0
    return evaluated(o)


def skull():
    """Radius of head and hair round the hat line, as a function of the angle (-90 degrees is the front)."""
    both = [link(o.copy()) for o in (body, hair_obj)]
    for o in both:  # joining writes into the mesh, so give it its own
        o.data = o.data.copy()
    both = join(both)
    T = tree(both)
    D.objects.remove(both)
    zc = CHIN + .170
    P = []
    for k in range(48):
        a = 2 * math.pi * k / 48
        d = Vector((math.cos(a), math.sin(a), 0))
        hit = T.ray_cast(Vector((0, .03, zc)) + d * .3, -d)
        P.append(.3 - hit[3])
    P = [sum(P[(k + j) % 48] for j in range(-2, 3)) / 5 for k in range(48)]
    top_ = max(v.co.z for v in hair_obj.data.vertices)
    return lambda a: P[round(a / (2 * math.pi) * 48) % 48], zc, top_


def peaked_cap(crown, band, piping, badge):
    R, zc, zt = skull()
    n = 72

    def surface(profile, name, thick=.004):
        """profile: (grow, height, extra height at the front) from the bottom ring to the top."""
        V = []
        for g, h, f in profile:
            for k in range(n):
                a = 2 * math.pi * k / n
                front = max(-math.sin(a), 0)
                r = max(R(a) + g, .001) if g > -.09 else .004
                V.append((r * math.cos(a), .03 + r * math.sin(a), zc + h + f * front ** 1.5 - .10 * r * math.sin(a)))
        Fc = [(i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k) for i in range(len(profile) - 1) for k in range(n)]
        Fc.append(tuple(range((len(profile) - 1) * n, len(profile) * n)))
        o = new_object(name, V, Fc)
        m = o.modifiers.new('t', 'SOLIDIFY')
        m.thickness, m.offset = thick, -1
        return evaluated(o)
    hi = zt - zc + .012  # clears the hair
    c = surface([(.007, .034, 0), (.012, .040, .002), (.030, .056, .014), (.040, .068, .024), (.041, .074, .027), (.034, .080, .029), (.010, max(hi, .084), .024), (-.040, max(hi, .084) + .004, .014), (-.095, max(hi, .084) + .004, .010)], 'crown')
    displace(c, lambda p, q: .0022 * fbm(p, (14, 14, 14), 6))
    F.add('cap_crown', c, 420, crown)
    b = surface([(.006, -.012, 0), (.0105, -.010, 0), (.0115, .012, 0), (.0105, .036, 0), (.004, .038, 0)], 'band')
    F.add('cap_band', b, 300, band)
    rim = [Vector(((R(a) + .0425) * math.cos(a), .03 + (R(a) + .0425) * math.sin(a), zc + .071 + .0255 * max(-math.sin(a), 0) ** 1.5 - .10 * (R(a) + .04) * math.sin(a))) for a in (2 * math.pi * k / 40 for k in range(41))]
    F.add('cap_piping', tube(rim, [.0028] * 41, 6, 1), 300, solid(piping))
    # shiny peak
    V, nu, nv = [], 33, 9
    for i in range(nu):
        t = i / (nu - 1) * 2 - 1
        a = math.radians(-90 + 72 * t)
        reach = .058 * (1 - abs(t) ** 2.6)
        for j in range(nv):
            q = j / (nv - 1)
            r = R(a) + .006 + reach * q
            V.append((r * math.cos(a), .03 + r * math.sin(a), zc - .006 + .10 * R(a) * -math.sin(a) - .026 * q ** 1.25 * (1 - abs(t) ** 2.6) + .006 * (1 - abs(t)) * math.sin(q * math.pi)))
    o = new_object('peak', V, [(i * nv + j, i * nv + j + 1, (i + 1) * nv + j + 1, (i + 1) * nv + j) for i in range(nu - 1) for j in range(nv - 1)])
    m = o.modifiers.new('t', 'SOLIDIFY')
    m.thickness, m.offset = .004, 0

    def peak(p, a, c_, v):
        out = tone(rgb('#17181B'), p, .03)
        shine = np.exp(-((p[:, 1] + .150) / .012) ** 2) * np.exp(-(p[:, 0] / .06) ** 2)
        return np.clip(out + .20 * shine[:, None], 0, 1)
    F.add('cap_peak', evaluated(o), 260, peak)
    fr = -(R(1.5 * math.pi) + .0125)
    y, z = .03 + fr, zc + .012 + .10 * -fr
    strap = [Vector(((R(a) + .0145) * math.cos(a), .03 + (R(a) + .0145) * math.sin(a), zc - .002 - .10 * R(a) * math.sin(a))) for a in (math.radians(-90 + 66 * k / 8) for k in range(-8, 9))]
    F.add('cap_strap', tube(strap, [(.0022, .0038)] * 17, 6, 1), 160, solid(badge))
    # plain shield with a boss: no real emblem
    sh = join([ball((0, y - .003, z + .021), (.0135, .0045, .0165), sub=2), ball((0, y - .007, z + .023), (.0062, .003, .0062), sub=2)])
    F.add('cap_badge', sh, 180, lambda p, a, c_, v: np.where((np.hypot(p[:, 0], p[:, 2] - z - .023) < .0066)[:, None], rgb('#A3221F'), tone(rgb(badge), p, .06)))


def uniform(shirt, trouser, belt, metal, slide, boots, sleeve=.80, waist=1.004):
    """Tucked shirt with shoulder straps and two flap pockets, belt with a plain buckle, creased trousers, shoes."""
    def trousers(p, a, c, v):
        out = tone(rgb(trouser), p, .05)
        crease = (np.abs(np.abs(p[:, 0]) - .114) < .0025) & (p[:, 1] < .02) & (p[:, 2] < .86)
        out[crease] *= 1.10
        return np.clip(out, 0, 1)
    layer(legs(trousers, ease=.013, cling=.10, tris=1050))
    o, n = top(waist - .02, sleeve, .013, .20, .02, 1.505, tris=1550, neck_r=.112)
    F.add('shirt', o, n, lambda p, a, c, v: front_line(p, tone(rgb(shirt), p, .035), .015))
    cull('trousers', o, waist + .01)
    layer(o)
    T = tree(o)
    placket(o, 1.09, 1.42, 5, metal, .0056)
    collar(o, solid(shirt, .035), back=179, skin=region(lambda p, b: base(b) in ('neck_01', 'spine_03', 'clavicle') and p.z > 1.44 and abs(p.x) < .15, fill=False))
    P_, Fl, Bt = [], [], []
    for s, _ in LR:
        P_.append(patch(T, (s * .080, 0, 1.285), .088, .100, .004, point=.010))
        Fl.append(patch(T, (s * .080, 0, 1.325), .094, .034, .005, point=.012, lift=.004))
        hit = T.ray_cast(Vector((s * .080, -.6, 1.303)), FWD)[0]
        Bt.append(ball(hit + Vector((0, -.012, 0)), (.0052, .003, .0052), sub=1))
    F.add('pockets', join(P_), 150, solid(shirt, .035))
    F.add('pocket_flaps', join(Fl), 150, lambda p, a, c, v: tone(rgb(shirt) * .95, p, .03))
    F.add('pocket_buttons', join(Bt), 60, solid(metal, 0))
    b = fuse([drape(waist - .012, waist + .032, .004, 1, 0, ns=120, nz=10)], .0055, 2)
    F.add('belt', b, 260, solid(belt, .05))
    fy = tree(b).ray_cast(Vector((0, -.6, waist + .010)), FWD)[0]
    F.add('buckle', fuse([ball(fy + Vector((0, -.002, 0)), (.030, .007, .022))], .003, 1), 90, lambda p, a, c, v: tone(rgb(metal), p, .05) * np.where((np.hypot(p[:, 0] / .020, (p[:, 2] - fy.z) / .013) < 1)[:, None], .82, 1))
    S, G_ = [], []
    DOWN = Vector((0, 0, -1))
    for s, side in LR:
        out = Vector((s, .10, 0)).normalized()
        c = Vector((s * .142, .042, 1.5))
        S.append(patch(T, c, .070, .040, .006, DOWN, out))
        hit = T.ray_cast(Vector((s * .150, .044, 1.8)), DOWN)[0]
        G_.append((s, hit))
    F.add('straps', join(S), 150, lambda p, a, c, v: np.where((np.abs(np.abs(p[:, 0]) - .166) < .008)[:, None], rgb(slide[0]), np.where((np.abs(np.abs(p[:, 0]) - .153) < .005)[:, None], rgb(slide[1]), tone(rgb(slide[2]), p, .03))))
    shoes(boots, '#1A1715')
    return o, T


def name_plate(T, colour='#17181B'):
    F.add('plate', patch(T, (-.080, 0, 1.362), .064, .014, .005, lift=.002, n=5), 40, lambda p, a, c, v: np.where(((np.abs(p[:, 0] + .080) < .024) & (np.abs(p[:, 2] - 1.362) < .0028))[:, None], rgb('#E9E4D6'), rgb(colour)))


def traffic_cop():
    o, T = uniform('#F1F0EA', '#9C8455', '#2A1D16', '#C9A24B', ('#1F3F8F', '#B8332C', '#F1F0EA'), '#1B1817')
    name_plate(T)
    # whistle cord from the left shoulder strap to the pocket
    front = lambda x, z: T.ray_cast(Vector((x, -.6, z)), FWD)[0] + Vector((0, -.007, 0))
    sh = T.ray_cast(Vector((.118, .02, 1.8)), Vector((0, 0, -1)))[0] + Vector((0, 0, .008))
    pts = [sh, front(.108, 1.44), front(.112, 1.38), front(.104, 1.335), front(.088, 1.318)]
    F.add('cord', tube(pts, [.0042] * 5, 8, 6), 150, lambda p, a, c, v: np.where((np.mod(p[:, 2] * 1000, 14) < 7)[:, None], rgb('#1F3F8F'), rgb('#DAD9D2')))
    # blue band with a white stripe on both sleeves
    def band(c, ax, half, lift):
        u = ax.orthogonal().normalized()
        w, rows, m = ax.cross(u), [], 24
        for d, out in ((-half, -.003), (-half + .002, lift), (half - .002, lift), (half, -.003)):
            for k in range(m):
                dr = u * math.cos(2 * math.pi * k / m) + w * math.sin(2 * math.pi * k / m)
                hit = T.ray_cast(c + dr * .12, -dr)
                rows.append(c + ax * d + dr * ((.12 - hit[3] if hit[0] and hit[3] < .09 else .06) + out))
        ob = new_object('arm', rows, [(i * m + k, i * m + (k + 1) % m, (i + 1) * m + (k + 1) % m, (i + 1) * m + k) for i in range(3) for k in range(m)])
        if ob.data.polygons[m].normal.dot(ob.data.polygons[m].center - c) < 0:
            ob.data.flip_normals()
        return ob
    A_, B_ = [], []
    for s, side in LR:
        a, e = BONE['upperarm_' + side][0], BONE['lowerarm_' + side][0]
        ax, c = (e - a).normalized(), a.lerp(e, .56)
        A_.append(band(c, ax, .025, .0055))
        B_.append(band(c, ax, .007, .0080))
    F.add('armband', join(A_), 300, solid('#1F3F8F', .05))
    F.add('armband_stripe', join(B_), 300, solid('#E9E7DF', .03))
    peaked_cap(solid('#F1F0EA', .03), solid('#1F3F8F', .05), '#B8332C', '#C9A24B')
    add_skin(forearm=.40)


def tiwari():
    KH = '#A98F5C'
    o, T = uniform(KH, '#94794A', '#4A2A1A', '#D0A848', ('#A3221F', '#1F3F8F', KH), '#4A2A1A')
    name_plate(T)
    stars = []
    for s, _ in LR:
        for x in (.114, .126, .138):
            h = T.ray_cast(Vector((s * x, .040, 1.8)), Vector((0, 0, -1)))
            stars.append(ball(h[0] + h[1] * .008, (.0058, .0058, .0035), sub=1))
    F.add('stars', join(stars), 200, solid('#E0B850', .03))
    rib = patch(T, (.080, 0, 1.365), .060, .016, .004, lift=.002, n=6)
    F.add('ribbons', rib, 60, lambda p, a, c, v: np.stack([rgb(h) for h in ('#A3221F', '#E8E2D0', '#1F3F8F', '#D9A53A', '#2E6B46', '#A3221F')])[np.clip(((p[:, 0] - .050) / .010).astype(int), 0, 5)])
    peaked_cap(solid(KH, .04), solid('#5A2A1C', .05), '#A3221F', '#D0A848')
    face = tree(body)
    at = lambda x, z: face.ray_cast(Vector((x, -.4, z)), FWD)[0]
    zl = CHIN + .0625
    M_ = []
    for s, _ in LR:  # thick moustache with raised tips
        pts = [at(s * x, zl + dz) + Vector((0, -.004, 0)) for x, dz in ((.001, .003), (.014, .003), (.028, -.004), (.041, -.004), (.051, .006), (.055, .016))]
        M_.append(tube(pts, [.0070, .0098, .0092, .0070, .0042, .0012], 12, 5))
    F.add('moustache', fuse(M_, .0016, 2, lambda p, n: .0008 * math.sin(p.x * 900 + p.z * 500)), 320, solid('#17110F', .2), density=1.5)
    # dark glasses
    E = [v.co for v in eyes.data.vertices]
    ez = sum(p.z for p in E) / len(E) - .003
    ex = sum(abs(p.x) for p in E) / len(E)
    ey = min(p.y for p in E) - .013
    L, W = [], []
    shape = [(.0, .0165), (.35, .0175), (.75, .0195), (1.2, .0205), (1.57, .0185), (2.0, .0195), (2.5, .0225), (2.9, .0235), (3.14, .0225), (3.5, .0220), (4.0, .0215), (4.7, .0205), (5.3, .0200), (5.9, .0180), (6.283, .0165)]
    for s, _ in LR:
        def pt(a, k, s=s):
            r = np.interp(a % (2 * math.pi), [q[0] for q in shape], [q[1] for q in shape]) * k * 1.24
            x, z = -r * math.cos(a) * 1.10, r * math.sin(a) * .94  # a = 0 points to the nose
            xx = ex + x
            return Vector((s * xx, ey + .75 * max(xx - .012, 0) ** 1.35 * 1.0 - .002 * (1 - k), ez + z))
        n = 28
        V = [pt(0, 0)] + [pt(2 * math.pi * k / n, q) for q in (.5, 1) for k in range(n)]
        Fc = [(0, 1 + k, 1 + (k + 1) % n) for k in range(n)] + [(1 + k, 1 + n + k, 1 + n + (k + 1) % n, 1 + (k + 1) % n) for k in range(n)]
        ob = new_object('lens', V, Fc)
        if ob.data.polygons[0].normal.y > 0:
            ob.data.flip_normals()
        m = ob.modifiers.new('t', 'SOLIDIFY')
        m.thickness = .002
        L.append(evaluated(ob))
        W.append(tube([pt(2 * math.pi * k / n, 1.02) for k in range(n + 1)], [.0016] * (n + 1), 5, 1))
        o_ = pt(2.75, 1.03)
        ear = Vector((s * .078, .035, ez + .004))
        side_ = face.ray_cast(Vector((s * .3, -.03, ez + .004)), Vector((-s, 0, 0)))[0]
        W.append(tube([o_, Vector((side_.x + s * .006, -.035, ez + .006)), Vector((side_.x + s * .005, .02, ez + .003))], [.0020, .0022, .0022], 6, 4))
    for dz in (.004, .012):
        W.append(tube([Vector((x, ey - .002, ez + dz)) for x in (-ex + .016, 0, ex - .016)], [.0016] * 3, 5, 3))

    def lens(p, a, c, v):
        t = np.clip((p[:, 2] - ez + .022) / .044, 0, 1)[:, None]
        out = rgb('#3B342C') * (1 - t) + rgb('#0E0F11') * t
        glint = np.exp(-(((np.abs(p[:, 0]) - ex) * .8 + (p[:, 2] - ez) * .6 - .004) / .0032) ** 2)[:, None]
        return np.clip(out + .16 * glint, 0, 1)
    F.add('glasses', join(L), 230, lens, density=1.4, flat=True)
    F.add('glasses_wire', join(W), 420, solid('#C9A24B', .03))
    add_skin(forearm=.40)


def ride(arm, meshes, path):
    """Same person sitting on the police bike: the pose becomes the rest pose of a second file with the bike's origin."""
    P = arm.pose.bones
    for pb in P:
        pb.rotation_mode = 'QUATERNION'
    up_ = bpy.context.view_layer.update
    head_ = lambda n: P[n].matrix.translation.copy()
    rx = lambda d: Quaternion((1, 0, 0), math.radians(d))

    def turn_(n, R):
        h = head_(n)
        P[n].matrix = Matrix.Translation(h) @ R.to_matrix().to_4x4() @ Matrix.Translation(-h) @ P[n].matrix
        up_()
    aim_ = lambda n, c, t: turn_(n, (head_(c) - head_(n)).rotation_difference(Vector(t) - head_(n)))

    def two_bone(a, b, c, target, pole):
        A, T = head_(a), Vector(target)
        l1, l2 = (head_(b) - A).length, (head_(c) - head_(b)).length
        d = T - A
        L = min(d.length, (l1 + l2) * .998)
        d.normalize()
        x = (l1 * l1 - l2 * l2 + L * L) / (2 * L)
        side = Vector(pole) - d * Vector(pole).dot(d)
        aim_(a, b, A + d * x + side.normalized() * math.sqrt(max(l1 * l1 - x * x, 0)))
        aim_(b, c, T)
    hip = P['pelvis'].matrix.translation.copy()
    P['pelvis'].matrix = Matrix.Translation(Vector((0, .235, .930)) - hip) @ P['pelvis'].matrix
    up_()
    for n, a in (('pelvis', 3), ('spine_01', 5), ('spine_02', 6), ('spine_03', 5), ('neck_01', -6), ('Head', -10)):
        turn_(n, rx(a))
    for s, side in LR:
        rest = P['foot_' + side].matrix.to_quaternion()
        two_bone('thigh_' + side, 'calf_' + side, 'foot_' + side, (s * .200, .222, .420), (s * .42, -1, .25))
        turn_('foot_' + side, Quaternion((0, 0, 1), math.radians(s * 7)) @ rx(4) @ rest @ P['foot_' + side].matrix.to_quaternion().inverted())
        grip = Vector((s * .300, -.244, 1.103))
        two_bone('upperarm_' + side, 'lowerarm_' + side, 'hand_' + side, grip + Vector((s * .004, .080, .042)), (s * .9, .5, -.75))
        # knuckles forward, palm down over the grip
        q = P['hand_' + side].matrix.to_quaternion()
        turn_('hand_' + side, HAND[side] @ q.inverted())
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes:
        bpy.context.view_layer.objects.active = o
        o.select_set(True)
        bpy.ops.object.modifier_apply(modifier='arm')
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='POSE')
    bpy.ops.pose.armature_apply(selected=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    for o in meshes:
        o.modifiers.new('arm', 'ARMATURE').object = arm
        o.select_set(True)
    arm.select_set(True)
    arm.name = F.name + '_ride'
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_yup=True, use_selection=True, export_animations=False, export_image_format='AUTO')
    print('RIDE', path)


def hand_goal():
    """Orientation of each wrist on the bike, found from the standing hand: fingers forward and down, palm down."""
    out = {}
    for s, side in LR:
        f = (BONE['middle_01_' + side][0] - BONE['hand_' + side][0]).normalized()
        l = BONE['index_01_' + side][0] - BONE['pinky_01_' + side][0]
        l = (l - f * l.dot(f)).normalized()
        A = Matrix((f, l, f.cross(l))).transposed()
        g = Vector((s * .04, -.93, -.36)).normalized()
        k = Vector((-s, 0, 0))
        k = (k - g * k.dot(g)).normalized()
        B = Matrix((g, k, g.cross(k))).transposed()
        out[side] = (B @ A.transposed()).to_quaternion() @ arm.data.bones['hand_' + side].matrix_local.to_quaternion()
    return out


HAND = hand_goal()
