"""Decals shared by the police jeep and bike: python police_livery.py <out.png>. Own lettering, no real force emblem."""
import sys
from street_palette import STREET

S = 2
W, H = 1024, 512
# name: (x, y, w, h) in atlas pixels
AREA = {'side': (0, 0, 1024, 290), 'hood': (0, 296, 380, 104), 'plate': (0, 406, 240, 60), 'pannier': (390, 296, 250, 166), 'tank': (650, 296, 370, 185), 'badge': (250, 406, 60, 60)}
BLUE = '#1B3F94'
RED, WHITE, INK = (STREET[n][0] for n in ('red', 'white', 'black'))


def uv(area, u, v):
    """Point of an area, u to the right and v upwards, both 0..1, as texture coordinates."""
    x, y, w, h = AREA[area]
    return (x + 1 + u * (w - 2)) / W, 1 - (y + 1 + (1 - v) * (h - 2)) / H


if __name__ == '__main__':  # Blender only needs the table above and has no PIL
    from PIL import Image, ImageDraw, ImageFont, features
    im = Image.new('RGB', (W * S, H * S), WHITE)
    d = ImageDraw.Draw(im)
    HINDI = 'पुलिस' if features.check('raqm') else 'पु\u093fलस'  # without shaping the short i is typed before its letter

    def rect(a, x0, y0, x1, y1, c):
        x, y, w, h = AREA[a]
        d.rectangle([(x + x0 * w) * S, (y + y0 * h) * S, (x + x1 * w) * S - 1, (y + y1 * h) * S - 1], fill=c)

    def text(a, t, cx, cy, size, c, font='arialbd.ttf', stretch=1.0):
        x, y, w, h = AREA[a]
        f = ImageFont.truetype(f'C:/Windows/Fonts/{font}', size * S)
        b = d.textbbox((0, 0), t, font=f)
        m = Image.new('L', (b[2] - b[0] + 4, b[3] - b[1] + 4), 0)
        ImageDraw.Draw(m).text((2 - b[0], 2 - b[1]), t, font=f, fill=255)
        m = m.resize((int(m.width * stretch), m.height), Image.LANCZOS)
        im.paste(Image.new('RGB', m.size, c), (int((x + cx * w) * S - m.width / 2), int((y + cy * h) * S - m.height / 2)), m)

    text('side', 'POLICE', .25, .33, 118, BLUE)
    text('side', HINDI, .77, .33, 136, BLUE, 'NirmalaB.ttf')
    rect('side', 0, .66, 1, .79, RED)
    rect('side', 0, .83, 1, 1, BLUE)
    rect('hood', 0, 0, 1, 1, WHITE)
    text('hood', 'POLICE', .5, .5, 88, BLUE)
    rect('plate', 0, 0, 1, 1, INK)
    rect('plate', .012, .05, .988, .95, WHITE)
    text('plate', 'UP 78 P 112', .5, .5, 36, INK)
    rect('pannier', 0, .74, 1, .84, RED)
    rect('pannier', 0, .87, 1, 1, BLUE)
    text('pannier', 'POLICE', .5, .24, 52, BLUE)
    text('pannier', HINDI, .5, .54, 46, BLUE, 'NirmalaB.ttf')
    # tank and side panel, in the side view of the hero bike's livery (380 x 190 sheet pixels)
    x, y, w, h = AREA['tank']
    p = lambda pts: [((x + px / 380 * w) * S, (y + py / 190 * h) * S) for px, py in pts]
    d.polygon(p([(20, 112), (60, 84), (120, 74), (215, 78), (215, 98), (120, 95), (70, 104), (34, 128)]), BLUE)
    d.polygon(p([(40, 130), (76, 109), (124, 100), (215, 103), (215, 111), (126, 109), (82, 117), (52, 135)]), RED)
    d.polygon(p([(225, 180), (268, 152), (320, 126), (375, 104), (375, 122), (322, 146), (275, 180)]), BLUE)
    im.resize((W, H), Image.LANCZOS).save(sys.argv[1])
