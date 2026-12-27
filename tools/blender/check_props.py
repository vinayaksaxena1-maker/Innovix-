"""Read the exported GLBs without Blender and print size, bounds and materials. python check_props.py out/prop_*.glb"""
import json
import struct
import sys
from pathlib import Path
for f in sys.argv[1:]:
    b = Path(f).read_bytes()
    j = json.loads(b[20:20 + struct.unpack('<I', b[12:16])[0]])
    acc, lo, hi, tris = j['accessors'], [9e9] * 3, [-9e9] * 3, 0

    def walk(i, off):
        global tris
        n = j['nodes'][i]
        assert 'rotation' not in n and 'scale' not in n, n
        off = [a + c for a, c in zip(off, n.get('translation', (0, 0, 0)))]
        for p in j['meshes'][n['mesh']]['primitives'] if 'mesh' in n else []:
            a = acc[p['attributes']['POSITION']]
            tris += acc[p['indices']]['count'] // 3
            for k in range(3):
                lo[k], hi[k] = min(lo[k], a['min'][k] + off[k]), max(hi[k], a['max'][k] + off[k])
        for c in n.get('children', []):
            walk(c, off)
    for r in j['scenes'][0]['nodes']:
        walk(r, [0, 0, 0])
    print(f"{Path(f).stem:18}{tris:5} tris {len(b) // 1024:4} KB  min {[round(v, 2) for v in lo]} max {[round(v, 2) for v in hi]}  {[m['name'] + ':' + m.get('alphaMode', 'OPAQUE') for m in j['materials']]} {[n['name'] for n in j['nodes']]}")
