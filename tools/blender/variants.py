"""Colour variants. People and animals have one baked texture per colour: tex/<name>_<1..3>.jpg replaces the colour map.
For vehicles the game repaints the three tint cells of the shared palette; the mesh stays the same.
python variants.py <out.json> writes the table (with palette cell numbers) for the game."""
import json
import sys
from street_palette import STREET

T = ('tint_1', 'tint_2', 'tint_3')
VARIANTS = {
    # body, trim, seats
    'veh_erickshaw': [('#1E8580', '#F3E6CB', '#C5281E'), ('#2C62B0', '#F3E6CB', '#D9A21F'), ('#D8611C', '#F3E6CB', '#2F4A7A')],
}


BAKED = ['npc_man_kurta', 'npc_man_shirt', 'npc_woman_saree', 'npc_woman_salwar', 'animal_gaay', 'animal_kutta']


def palette(name, i=0):
    return dict(STREET, **{t: (h, .75, 0, 0) for t, h in zip(T, VARIANTS[name][i])}) if name in VARIANTS else STREET


if __name__ == '__main__':
    keys = list(STREET)
    json.dump({'cells': len(keys), 'tint': [keys.index(t) for t in T], 'variants': VARIANTS, 'textures': {n: 4 for n in BAKED}}, open(sys.argv[1], 'w'), indent=1)
