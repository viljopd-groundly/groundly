# Lägger in ett klubbmärke från en bildfil: python3 tools/add-crest.py <vårt klubb-id> <bildfil> [<id> <fil> ...]
# Vit bakgrund utanför märket blir genomskinlig, tomrum beskärs, högst 200 px. Skriver en provbild (ljus och mörk) till /tmp/marken.png
import json, os, sys
from PIL import Image, ImageDraw
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."); a = sys.argv[1:]; par = list(zip(a[::2], a[1::2]))
c = Image.new("RGBA", (220 * len(par), 440), (223, 232, 224, 255)); c.paste((20, 40, 30, 255), (0, 220, c.width, 440))
bp = os.path.join(R, "tools", "logo_bad.json"); bad = json.load(open(bp))
for k, (i, f) in enumerate(par):
    m = Image.open(f).convert("RGBA")
    for xy in [(0, 0), (m.width - 1, 0), (0, m.height - 1), (m.width - 1, m.height - 1)]:
        p = m.getpixel(xy)
        if p[3] > 250 and min(p[:3]) > 235: ImageDraw.floodfill(m, xy, (255, 255, 255, 0), thresh=40)
    m = m.crop(m.getchannel("A").getbbox())
    if max(m.size) > 200: m.thumbnail((200, 200), Image.LANCZOS)
    m.save(os.path.join(R, "site", "logos", "c", i + ".png")); bad.pop(i, None); print(i, m.size)
    for y in (10, 230): c.alpha_composite(m, (k * 220 + 10, y))
c.save("/tmp/marken.png"); json.dump(bad, open(bp, "w"), separators=(",", ":"), ensure_ascii=False)
