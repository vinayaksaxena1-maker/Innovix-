"""Make the Blender exports small enough for a phone.

    python tools/pack_models.py

Reads tools/blender/models (full-size exports) and writes public/models/kanpur (what the game loads):
unused attributes dropped, normals/UVs/weights quantised, shared textures written once, images resized and saved as WebP.
hero_bike.glb is already in its final form and is left alone."""
import io, json, os, struct
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SRC, DST = os.path.join(HERE, 'blender', 'models'), os.path.join(HERE, '..', 'public', 'models', 'kanpur')
COLOR, NORMAL, BIG = 768, 512, 1536
SHARED = {'palette_color', 'palette_orm', 'palette_emit', 'plaster', 'brick', 'neem_leaves'}
NOT_YET = {'npc_tiwari'}  # standing Inspector: no level places him so far
OWN_PALETTE = {'npc_bablu'}  # painted with its own palette, so it keeps its images
TYPES = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
WIDTH = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def resize(data, size, quality=82):
    im = Image.open(io.BytesIO(data))
    if max(im.size) > size:
        im = im.resize((size, size), Image.LANCZOS)
    out = io.BytesIO()
    if im.mode == 'RGBA':
        im.save(out, 'PNG', optimize=True)
    else:
        im.convert('RGB').save(out, 'WEBP', quality=quality, method=6)
    return out.getvalue()


def pack(name):
    raw = open(f'{SRC}/{name}.glb', 'rb').read()
    n = struct.unpack_from('<I', raw, 12)[0]
    g, blob = json.loads(raw[20:20 + n]), raw[28 + n:]
    views, out = [], bytearray()

    def view(data, **extra):
        out.extend(b'\0' * (-len(out) % 4))
        views.append({'buffer': 0, 'byteOffset': len(out), 'byteLength': len(data), **extra})
        out.extend(data)
        return len(views) - 1

    def read(i):
        a = g['accessors'][i]
        v = g['bufferViews'][a['bufferView']]
        t, w = TYPES[a['componentType']], WIDTH[a['type']]
        assert 'byteStride' not in v or v['byteStride'] == w * t().nbytes
        return np.frombuffer(blob, t, a['count'] * w, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(a['count'], w)

    accessors = []

    def put(arr, kind, normalized=False, target=None, bounds=False):
        """Rows are padded to four bytes, as glTF asks for vertex data."""
        size = arr.shape[1] * arr.itemsize
        pad, extra = -size % 4, {}
        data = arr.tobytes()
        if target == 34962:
            if pad:
                rows = np.zeros((len(arr), size + pad), np.uint8)
                rows[:, :size] = np.frombuffer(data, np.uint8).reshape(len(arr), size)
                data = rows.tobytes()
            extra = {'byteStride': size + pad}
        if target:
            extra['target'] = target
        a = {'bufferView': view(data, **extra), 'componentType': next(k for k, t in TYPES.items() if t == arr.dtype.type), 'count': len(arr), 'type': kind}
        if normalized:
            a['normalized'] = True
        if bounds:
            a['min'], a['max'] = arr.min(0).tolist(), arr.max(0).tolist()
        accessors.append(a)
        return len(accessors) - 1

    for m in g['meshes']:
        for p in m['primitives']:
            new = {}
            for key, i in p['attributes'].items():
                a = read(i)
                if key == 'POSITION':
                    new[key] = put(a, 'VEC3', target=34962, bounds=True)
                elif key == 'NORMAL':
                    new[key] = put(np.round(a * 127).astype(np.int8), 'VEC3', True, 34962)
                elif key == 'TEXCOORD_0':
                    unit = a.min() >= 0 and a.max() <= 1
                    new[key] = put(np.round(a * 65535).astype(np.uint16) if unit else a, 'VEC2', bool(unit), 34962)
                elif key == 'JOINTS_0':
                    new[key] = put(a.astype(np.uint8), 'VEC4', target=34962)
                elif key == 'WEIGHTS_0':
                    w = np.round(a / a.sum(1, keepdims=True) * 255).astype(int)
                    w[np.arange(len(w)), w.argmax(1)] += 255 - w.sum(1)
                    new[key] = put(w.astype(np.uint8), 'VEC4', True, 34962)
            p['attributes'] = new
            p['indices'] = put(read(p['indices']).astype(np.uint16 if g['accessors'][p['indices']]['count'] and read(p['indices']).max() < 65535 else np.uint32), 'SCALAR', target=34963)
    for s in g.get('skins', []):
        s['inverseBindMatrices'] = put(read(s['inverseBindMatrices']), 'MAT4')

    images = []
    keep = {}
    for i, im in enumerate(g.get('images', [])):
        v = g['bufferViews'][im['bufferView']]
        data = blob[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']]
        if im['name'] in SHARED and name not in OWN_PALETTE:
            ext = 'jpg' if 'jpeg' in im['mimeType'] else 'png'
            with open(f"{DST}/tex/{im['name']}.{ext}", 'wb') as f:
                f.write(resize(data, 512) if im['name'] == 'neem_leaves' else data)
            continue
        if not im['name'].startswith('palette'):
            data = resize(data, BIG if name.startswith('lm_') else NORMAL if im['name'].endswith('_n') else COLOR)
        keep[i] = len(images)
        images.append({'name': im['name'], 'mimeType': 'image/png' if data[:4] == b'\x89PNG' else 'image/webp', 'bufferView': view(data)})
    for m in g['materials']:
        m['name'] = m['name'].split('.')[0]
        m.get('extensions', {}).pop('KHR_materials_clearcoat', None)
        pbr = m.get('pbrMetallicRoughness', {})
        for box, slot in ((m, 'normalTexture'), (m, 'emissiveTexture'), (pbr, 'baseColorTexture'), (pbr, 'metallicRoughnessTexture')):
            if slot in box and g['textures'][box[slot]['index']]['source'] not in keep:
                del box[slot]  # the game puts the shared texture back by material name
    webp = {i for i, im in enumerate(images) if im['mimeType'] == 'image/webp'}

    def texture(t):
        i = keep[t['source']]
        rest = {k: v for k, v in t.items() if k != 'source'}
        return {**rest, 'extensions': {'EXT_texture_webp': {'source': i}}} if i in webp else {**rest, 'source': i}
    used = [t for t in g.get('textures', []) if t['source'] in keep]
    for m in g['materials']:
        pbr = m.get('pbrMetallicRoughness', {})
        for box, slot in ((m, 'normalTexture'), (m, 'emissiveTexture'), (pbr, 'baseColorTexture'), (pbr, 'metallicRoughnessTexture')):
            if slot in box:
                box[slot]['index'] = used.index(g['textures'][box[slot]['index']])
        if not m.get('extensions'):
            m.pop('extensions', None)
    for key, value in (('images', images), ('textures', [texture(t) for t in used])):
        g.pop(key, None)
        if value:
            g[key] = value
    if not used:
        g.pop('samplers', None)
    g['extensionsUsed'] = sorted({e for m in g['materials'] for e in m.get('extensions', {})} | {'KHR_mesh_quantization'} | ({'EXT_texture_webp'} if webp else set()))
    g['extensionsRequired'] = ['KHR_mesh_quantization'] + (['EXT_texture_webp'] if webp else [])
    out.extend(b'\0' * (-len(out) % 4))
    g['accessors'], g['bufferViews'], g['buffers'] = accessors, views, [{'byteLength': len(out)}]
    js = json.dumps(g, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    with open(f'{DST}/{name}.glb', 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(out)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(out), 0x004E4942) + out)
    return len(raw), 28 + len(js) + len(out)


os.makedirs(f'{DST}/tex', exist_ok=True)
total = [0, 0]
for f in sorted(os.listdir(SRC)):
    if f.endswith('.glb') and f[:-4] not in NOT_YET:
        a, b = pack(f[:-4])
        total = [total[0] + a, total[1] + b]
        print(f'{f:28}{a // 1024:6}K -> {b // 1024:5}K')
for f in sorted(os.listdir(f'{SRC}/tex')):
    a = open(f'{SRC}/tex/{f}', 'rb').read()
    b = resize(a, COLOR)
    open(f'{DST}/tex/{os.path.splitext(f)[0]}.webp', 'wb').write(b)
    total = [total[0] + len(a), total[1] + len(b)]
print(f'total {total[0] // 1024}K -> {total[1] // 1024}K')
