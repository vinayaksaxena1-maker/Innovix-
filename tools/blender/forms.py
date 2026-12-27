"""Rounded upright shapes, wheels and simple seated people shared by the vehicle and character scripts (game space)."""
import math
from mathutils import Matrix


def vloft(K, mat, secs, n=14, per=2, wave=0, waves=0, flat=False):
    """flat keeps the folds equal over the height. Upright loft. secs: (y, half_width, half_depth, z_centre, exponent[, x_centre]); wave adds cloth folds, growing downwards."""
    secs = [(*s, 0) if len(s) == 5 else s for s in secs]
    S = K.spline(secs, per)
    y0, y1 = S[0][0], S[-1][0]
    rings = []
    for y, w, d, zc, e, xc in S:
        k = wave if flat else wave * abs((y - y1) / (y0 - y1)) if wave else 0
        ring = []
        for i in range(n):
            a = 2 * math.pi * i / n
            ca, sa = math.cos(a), math.sin(a)
            f = 1 + k * math.cos(waves * a)
            ring.append((xc + f * w * math.copysign(abs(ca) ** (2 / e), ca), y, zc + f * d * math.copysign(abs(sa) ** (2 / e), sa)))
        rings.append(ring)
    K.rings(mat, rings)


def wheel(K, name, c, r, w, parent=None, rim='steel', hub='iron', spokes=0, seg=16):
    """Own node, spins around X at its centre."""
    x, y, z = c
    K.node(name, c, parent)
    h = w / 2
    t = r * (.13 if spokes else .30)
    K.lathe('rubber', [(r - t, -h * .8), (r - t * .2, -h), (r, -h * .4), (r, h * .4), (r - t * .2, h), (r - t, h * .8)], y, z, seg, x)
    if spokes:
        K.lathe(rim, [(r - t * 1.7, 0), (r - t * .95, -h * .85), (r - t * .95, h * .85)], y, z, seg, x)
        for i in range(spokes):
            a = math.pi * i / spokes
            u, v = (r - t * 1.3) * math.cos(a), (r - t * 1.3) * math.sin(a)
            K.rod(rim, (x, y - v, z - u), (x, y + v, z + u), .008, 3)
    else:
        K.lathe(rim, [(.01, -h * .3), (r * .45, -h * .3), (r * .72, -h * .8), (r * .72, h * .8), (r * .45, h * .3), (.01, h * .3)], y, z, seg, x)
    K.rod(hub, (x - h * 1.05, y, z), (x + h * 1.05, y, z), r * .17, 8)


def sitter(K, c, turn=0, shirt='sky', pants='shade', hands=None, woman=False, hair='hair'):
    """Seated person; c is the point on the seat under the hips. hands: two points (own space) to hold, else on the knees."""
    old = K.M
    K.M = Matrix.Translation(c) @ Matrix.Rotation(math.radians(turn), 4, 'Y')
    vloft(K, shirt, [(-.02, .165, .120, 0, 2.6), (.12, .155, .110, -.01, 2.5), (.32, .180, .110, -.02, 2.5), (.45, .175, .085, -.02, 2.4), (.505, .070, .060, -.015, 2)], 10, 1)
    K.rod('skin', (0, .47, -.01), (0, .60, .01), .045, 6)
    K.blob('skin', (0, .668, .026), (.074, .100, .090), n=8, m=6)
    K.blob(hair, (0, .705, -.006), (.084, .092, .094), n=8, m=5)
    K.blob('skin', (0, .655, .118), (.012, .020, .014), n=4, m=2)
    if woman:
        K.blob(hair, (0, .63, -.10), (.045, .05, .045), n=7, m=5)
        vloft(K, 'tint_2' if shirt == 'tint_1' else 'pink', [(.12, .172, .122, -.01, 2.5), (.45, .183, .096, -.02, 2.4), (.51, .085, .072, -.015, 2)], 10, 1)
    else:
        K.tube(hair, [(-.035, .632, .117), (0, .640, .124), (.035, .632, .117)], .008, 4, 1)
    for s in (1, -1):
        h = hands[0 if s > 0 else 1] if hands else (s * .10, .10, .36)
        e = tuple((a + b) / 2 + d for a, b, d in zip((s * .19, .40, -.02), h, (s * .07, -.09, -.05)))
        K.tube(shirt, [(s * .165, .42, -.02), e], [.055, .046], 6, 1)
        K.tube('skin', [e, h], [.040, .028], 6, 1)
        K.blob('skin', h, (.032, .032, .045), n=5, m=3)
        K.tube(pants, [(s * .09, .03, .03), (s * .11, .05, .40), (s * .11, -.32, .42)], [.085, .070, .052], 6, 1)
        K.box('shade', (s * .11, -.36, .47), (.085, .06, .22), bevel=0)
    K.M = old
