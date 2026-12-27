"""One palette for all street props, so they can share a material in the game. name: (hex, rough, metal, emit)"""
STREET = {
    'orange': ('#EE6A1C', .6, 0, 0), 'cream': ('#F3E6CB', .7, 0, 0), 'teal': ('#2F7C7A', .65, 0, 0), 'teal_dark': ('#1F5755', .75, 0, 0),
    'wood': ('#7B4B2B', .8, 0, 0), 'wood_dark': ('#4E2E1B', .85, 0, 0), 'wood_light': ('#B98550', .8, 0, 0), 'iron': ('#2A2B2E', .5, .5, 0),
    'steel': ('#B9BDC0', .28, .9, 0), 'rubber': ('#17171A', .9, 0, 0), 'concrete': ('#9C968B', .95, 0, 0), 'yellow': ('#F2B21B', .5, 0, 0),
    'black': ('#1B1B1D', .6, 0, 0), 'white': ('#EFEFEA', .5, 0, 0), 'red': ('#C5281E', .55, 0, 0), 'chai': ('#C07A3C', .25, 0, 0),
    'biscuit': ('#D9A24E', .5, 0, 0), 'tomato': ('#D5301D', .35, 0, 0), 'onion': ('#A8456A', .45, 0, 0), 'potato': ('#B98F58', .8, 0, 0),
    'brinjal': ('#4A2257', .25, 0, 0), 'green': ('#5E9A35', .6, 0, 0), 'leaf': ('#3F7A2B', .7, 0, 0), 'jute': ('#A98353', .95, 0, 0),
    'gold': ('#FFC23A', .3, .45, .15), 'gold_dark': ('#A8650C', .45, .3, 0), 'glow': ('#FFD58A', .4, 0, 1), 'amber': ('#FF9A1F', .3, 0, .6),
    'bark': ('#6E503A', .95, 0, 0), 'soil': ('#4A3524', 1, 0, 0), 'geru': ('#8A351F', .9, 0, 0), 'grey_paint': ('#6E7C80', .55, .2, 0),
    'trim': ('#F0E4CC', .85, 0, 0), 'glass': ('#22313A', .15, 0, 0), 'shade': ('#4A3A30', .95, 0, 0), 'inside': ('#3E5A58', .95, 0, 0),
    'shutter': ('#5F7480', .5, .4, 0), 'shutter_dark': ('#46565F', .55, .4, 0), 'stone': ('#B9AB95', .95, 0, 0), 'stone_dark': ('#857A6B', .95, 0, 0),
    'blue': ('#2C5F9E', .6, 0, 0), 'sky': ('#7FB4D6', .7, 0, 0), 'pink': ('#D8477F', .7, 0, 0), 'purple': ('#70408C', .7, 0, 0),
    'screen': ('#5FC3F2', .3, 0, .7), 'paper': ('#E9E2D2', .9, 0, 0), 'bulb': ('#FFE2A8', .4, 0, 1), 'marble': ('#EDE4D6', .45, 0, 0),
    'brick_red': ('#A5523A', .95, 0, 0), 'signal_green': ('#35D06A', .3, 0, 1), 'signal_red': ('#FF3B2E', .3, 0, 1), 'water': ('#3D4A3C', .2, 0, 0),
    'skin': ('#9A6240', .65, 0, 0), 'hair': ('#15100E', .75, 0, 0), 'auto_green': ('#1F7A3E', .45, 0, 0), 'khaki': ('#A68A5B', .85, 0, 0),
    'maroon': ('#6B2220', .8, 0, 0), 'hoof': ('#3A322C', .7, 0, 0), 'horn': ('#8B8172', .5, 0, 0), 'glass_blue': ('#4F8FB5', .12, .1, 0),
    # recoloured per variant by the game, see variants.py
    'tint_1': ('#2F7C7A', .75, 0, 0), 'tint_2': ('#F3E6CB', .75, 0, 0), 'tint_3': ('#C5281E', .75, 0, 0),
    'signal_blue': ('#2A6BFF', .3, 0, 1),  # took the last free cell
}
# fixed at 64 cells: adding a colour later does not move the UVs of models already exported
for _i in range(64 - len(STREET)):
    STREET[f'_{_i}'] = ('#FF00FF', 1, 0, 0)
assert len(STREET) == 64, 'palette is full: reuse a colour, or re-export every model'
