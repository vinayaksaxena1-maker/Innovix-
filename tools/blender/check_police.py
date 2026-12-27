"""Size, triangles, nodes and materials of the police models: python check_police.py <folder>"""
import json, struct, sys, os
import numpy as np
NEED = {'veh_police_jeep': (15000, {'body', 'wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr', 'siren_red', 'siren_blue'}),
        'veh_police_bike': (15000, {'motorcycle_body', 'motorcycle_steering', 'motorcycle_wheel_front', 'motorcycle_wheel_rear', 'siren_red', 'siren_blue', 'siren_top'}),
        'npc_traffic_cop': (12000, {'near', 'far', 'Head', 'upperarm_l', 'upperarm_r'}), 'npc_tiwari': (12000, {'near', 'far', 'Head'}), 'npc_tiwari_ride': (12000, {'near', 'far', 'Head'})}
bad = 0
for name, (limit, need) in NEED.items():
    raw = open(os.path.join(sys.argv[1], name + '.glb'), 'rb').read()
    g = json.loads(raw[20:20 + struct.unpack('<I', raw[12:16])[0]])
    N, tri, lo, hi = g['nodes'], {}, np.full(3, 9.), np.full(3, -9.)

    def walk(i, off):
        n = N[i]
        off = off + np.array(n.get('translation', (0, 0, 0)))
        if 'mesh' in n:
            for p in g['meshes'][n['mesh']]['primitives']:
                a = g['accessors'][p['attributes']['POSITION']]
                o = 0 if 'skin' in n else off
                lo[:], hi[:] = np.minimum(lo, np.array(a['min']) + o), np.maximum(hi, np.array(a['max']) + o)
                tri[n['name']] = tri.get(n['name'], 0) + g['accessors'][p['indices']]['count'] // 3
        for c in n.get('children', ()):
            walk(c, off)
    for i in g['scenes'][0]['nodes']:
        walk(i, np.zeros(3))
    miss = need - {n.get('name') for n in N}
    t = tri.get('near') or sum(tri.values())
    ok = not miss and t <= limit and abs(lo[1] - (.31 if name.endswith('ride') else 0)) < .03  # the rider's feet are on the pegs
    bad += not ok
    print('ok ' if ok else 'BAD', name, 'tris', t, 'far', tri.get('far', '-'), 'size x y z', np.round(hi - lo, 2), 'ground', round(float(lo[1]), 3), 'materials', len(g['materials']), f'{len(raw) // 1024} KB', 'missing', miss or '-')
sys.exit(bad)
