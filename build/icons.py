import os
from PIL import Image, ImageDraw

OUT = r"D:\Baker\web\icons"
os.makedirs(OUT, exist_ok=True)
BG   = (8, 11, 16, 255)
BG2  = (11, 15, 22, 255)
CY   = (79, 216, 224, 255)
GOLD = (201, 166, 90, 255)

def draw_icon(size, pad_ratio=0.0):
    S = size * 4
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    pad = int(S * pad_ratio)
    box = (pad, pad, S - pad, S - pad)
    r = int((box[2]-box[0]) * 0.21)
    d.rounded_rectangle(box, radius=r, fill=BG)
    d.rounded_rectangle(box, radius=r, outline=(28, 40, 54, 255), width=max(2, S//170))

    cx = (box[0]+box[2])/2.0
    cy = (box[1]+box[3])/2.0 - box[2]*0.045
    R  = (box[2]-box[0]) * 0.245

    # 外菱形环
    outer = [(cx, cy-R), (cx+R, cy), (cx, cy+R), (cx-R, cy)]
    inner = [(cx, cy-R*0.60), (cx+R*0.60, cy), (cx, cy+R*0.60), (cx-R*0.60, cy)]
    d.polygon(outer, fill=CY)
    d.polygon(inner, fill=BG2)
    # 中心实心小菱形
    s = R*0.26
    d.polygon([(cx, cy-s), (cx+s, cy), (cx, cy+s), (cx-s, cy)], fill=CY)
    # 底部金色横条
    barh = max(3, int(box[2]*0.026))
    halfw = box[2]*0.155
    by = cy + R*1.42
    d.rounded_rectangle([cx-halfw, by-barh, cx+halfw, by+barh], radius=barh//2, fill=GOLD)
    return img.resize((size, size), Image.LANCZOS)

for name, sz in {"icon-192.png":192, "icon-512.png":512,
                 "apple-touch-icon.png":180, "favicon-32.png":32}.items():
    draw_icon(sz).save(os.path.join(OUT, name))
draw_icon(512, pad_ratio=0.10).save(os.path.join(OUT, "icon-maskable-512.png"))
draw_icon(256).save(os.path.join(r"D:\Baker\build", "icon.ico"),
                    sizes=[(16,16),(24,24),(32,32),(48,48),(64,64),(128,128),(256,256)])
print("icons ok")
