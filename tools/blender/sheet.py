"""Contact sheet: python sheet.py <columns> <out.png> <in.png>..."""
import sys
from PIL import Image
n, dst, src = int(sys.argv[1]), sys.argv[2], [Image.open(p).convert('RGB') for p in sys.argv[3:]]
w, h = src[0].size
s = Image.new('RGB', (w * n, h * -(-len(src) // n)))
for i, im in enumerate(src):
    s.paste(im, (i % n * w, i // n * h))
s.save(dst)
