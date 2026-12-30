"""Makes the app icon sizes from tools/icon.png, unchanged apart from size. Run from app/: python3 tools/icons.py"""
from PIL import Image
src = Image.open("tools/icon.png").convert("RGB")
for s in (180, 192, 512):
    src.resize((s, s), Image.LANCZOS).save(f"public/icon-{s}.png", optimize=True)
