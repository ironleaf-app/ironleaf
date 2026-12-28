# Ironleaf's icon (20 Nov 2026, the rename): the leaf mark on the iron tile, drawn by the brand kit
# (ironleaf-brand (the brand kit, kept outside this repository), src/build.py). This copies it into the app:
#   resources/icon.png (512 px), resources/icon.ico (16 to 256 px) and build-standalone/build/icon.ico.
# Run with any Python that has Pillow: python tools/make-icon.py [brand folder]
import os, shutil, sys
from PIL import Image

brand = sys.argv[1] if len(sys.argv) > 1 else os.environ.get('IRONLEAF_BRAND_DIR', 'ironleaf-brand')
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
shutil.copyfile(os.path.join(brand, 'icons', 'icon.png'), os.path.join(root, 'resources', 'icon.png'))
# The ICO: the kit's own small sizes (drawn for 16 to 64 px, where the stem would blur if scaled) and every size Windows
# asks for at its display scales (125%, 150%…), the rest scaled from the 1024 drawing.
SIZES = [16, 20, 24, 28, 30, 32, 36, 40, 48, 56, 60, 64, 72, 80, 96, 128, 256]
kit = Image.open(os.path.join(brand, 'icons', 'icon.ico'))
drawn = {}
for size in kit.info.get('sizes', []):
    kit.size = size
    drawn[size[0]] = kit.copy().convert('RGBA')
big = Image.open(os.path.join(brand, 'icons', 'icon-1024.png')).convert('RGBA')
frames = [drawn.get(n) or big.resize((n, n), Image.LANCZOS) for n in SIZES]
for out in (os.path.join(root, 'resources', 'icon.ico'), os.path.join(root, 'build-standalone', 'build', 'icon.ico')):
    frames[-1].save(out, format='ICO', sizes=[(n, n) for n in SIZES], append_images=frames[:-1])
