"""Colour variants. The game repaints the three tint cells of the shared palette; the mesh stays the same.
python variants.py <out.json> writes the table (with palette cell numbers) for the game."""
import json
import sys
from street_palette import STREET

T = ('tint_1', 'tint_2', 'tint_3')
VARIANTS = {
    # kurta, pajama, waistcoat
    'npc_man_kurta': [('#E9DFC8', '#EFE9DC', '#5B3A29'), ('#6FA3B8', '#E8E2D4', '#2F3B4A'), ('#C98A3A', '#EADFC9', '#6B2220'), ('#8FA878', '#E6DFCF', '#3C4A36')],
    # shirt, trousers, collar and pocket trim
    'npc_man_shirt': [('#7FB0CF', '#3B3F4A', '#5F8FAF'), ('#D9A441', '#4A3B30', '#B98527'), ('#B5544A', '#2F343D', '#93413A'), ('#A9C2A0', '#5A4C3E', '#86A27C')],
    # saree, border and blouse, bangles
    'npc_woman_saree': [('#C2185B', '#F2B21B', '#F2B21B'), ('#1F7F7A', '#E86A1C', '#C5281E'), ('#E0861F', '#8E2036', '#8E2036'), ('#5B4A9E', '#E8C15A', '#E8C15A')],
    # kurti, salwar, dupatta
    'npc_woman_salwar': [('#E4B62F', '#F0E6D2', '#D8477F'), ('#D8567F', '#F0E6D2', '#5FA9A0'), ('#4E8F86', '#EDE3CF', '#EE8A3C'), ('#7A5AA6', '#EDE3CF', '#E9C65B')],
    # coat, belly and muzzle, patches
    'animal_gaay': [('#EDE6DA', '#F5F0E6', '#EDE6DA'), ('#9A5B34', '#D9B48C', '#9A5B34'), ('#F0EAE0', '#F5F0E6', '#2E2825'), ('#8D8A85', '#D8D3CA', '#6E6A66')],
    'animal_kutta': [('#B9854F', '#E6D2B0', '#B9854F'), ('#E9DFCC', '#F3ECDF', '#9A6236'), ('#3A302B', '#C79A66', '#3A302B'), ('#7A4E30', '#D9B991', '#7A4E30')],
    # body, trim, seats
    'veh_erickshaw': [('#1E8580', '#F3E6CB', '#C5281E'), ('#2C62B0', '#F3E6CB', '#D9A21F'), ('#D8611C', '#F3E6CB', '#2F4A7A')],
}


def palette(name, i=0):
    return dict(STREET, **{t: (h, .75, 0, 0) for t, h in zip(T, VARIANTS[name][i])}) if name in VARIANTS else STREET


if __name__ == '__main__':
    keys = list(STREET)
    json.dump({'cells': len(keys), 'tint': [keys.index(t) for t in T], 'variants': VARIANTS}, open(sys.argv[1], 'w'), indent=1)
