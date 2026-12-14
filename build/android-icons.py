import os
from PIL import Image, ImageDraw

RES = r"D:\Baker\android\app\src\main\res"
CY   = (79, 216, 224, 255)
GOLD = (201, 166, 90, 255)

def mark(size, pad_ratio=0.0, with_bg=False):
    """画 BAKER 标记：菱形环 + 中心小菱形 + 金色底条。"""
    S = size * 4
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if with_bg:
        d.rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 0.21), fill=(8, 11, 16, 255))
    cx = S / 2.0
    cy = S / 2.0 - S * 0.03
    span = S * (0.5 - pad_ratio)
    R = span * 0.49
    outer = [(cx, cy - R), (cx + R, cy), (cx, cy + R), (cx - R, cy)]
    inner = [(cx, cy - R * 0.60), (cx + R * 0.60, cy), (cx, cy + R * 0.60), (cx - R * 0.60, cy)]
    d.polygon(outer, fill=CY)
    d.polygon(inner, fill=(11, 15, 22, 255) if with_bg else (0, 0, 0, 0))
    s = R * 0.26
    d.polygon([(cx, cy - s), (cx + s, cy), (cx, cy + s), (cx - s, cy)], fill=CY)
    barh = max(3, int(S * 0.026))
    halfw = S * (0.5 - pad_ratio) * 0.31
    by = cy + R * 1.45
    d.rounded_rectangle([cx - halfw, by - barh, cx + halfw, by + barh], radius=barh // 2, fill=GOLD)
    return img.resize((size, size), Image.LANCZOS)

# 传统图标（API < 26 与部分启动器仍会用）
legacy = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
for dpi, px in legacy.items():
    p = os.path.join(RES, "mipmap-" + dpi)
    os.makedirs(p, exist_ok=True)
    mark(px, pad_ratio=0.16, with_bg=True).save(os.path.join(p, "ic_launcher.png"))

# 自适应图标前景：108dp，内容压在中间安全区
fg = {"mdpi": 108, "hdpi": 162, "xhdpi": 216, "xxhdpi": 324, "xxxhdpi": 432}
for dpi, px in fg.items():
    p = os.path.join(RES, "mipmap-" + dpi)
    os.makedirs(p, exist_ok=True)
    mark(px, pad_ratio=0.145).save(os.path.join(p, "ic_fg.png"))

p26 = os.path.join(RES, "mipmap-anydpi-v26")
os.makedirs(p26, exist_ok=True)
print("res icons ok")
