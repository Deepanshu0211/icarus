"""Split the supplied Icarus artwork into independent layers.

Nothing is drawn here: every output pixel comes from the supplied images.
- 1.webp (empty sky)      -> paper base + ink layers (sun, clouds L/R) + loose feathers
- 3.webp (Icarus flying)  -> sepia-toned body + loose feathers (transparent)
- 4.webp (Icarus falling) -> body + every loose / burning feather as its own sprite
- 5.webp, 6.webp          -> sepia-toned plates (heavens, Crete)
Positions of all pieces are written to pieces.json (percent of the 1344x756 canvas).
"""
import json, os, shutil, sys
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

SRC = sys.argv[1]
OUT = sys.argv[2]
W, H = 1344, 756
os.makedirs(f"{OUT}/source", exist_ok=True)
os.makedirs(f"{OUT}/layers", exist_ok=True)
os.makedirs(f"{OUT}/feathers", exist_ok=True)

names = {
    "1.webp": "sky-empty.webp", "2.webp": "sky-fall-composite.webp",
    "3.webp": "icarus-flight.webp", "4.webp": "icarus-fall.webp",
    "5.webp": "heavens.webp", "6.webp": "crete.webp",
}
for k, v in names.items():
    shutil.copy(f"{SRC}/{k}", f"{OUT}/source/{v}")

def save(arr, path, q=88):
    Image.fromarray(arr.astype(np.uint8)).save(path, "WEBP", quality=q, method=6)

pieces = {}

# ---------- tone ramp sampled from the falling figure (already sepia) ----------
f4 = np.array(Image.open(f"{SRC}/4.webp").convert("RGBA")).astype(float)
op = f4[..., 3] > 200
lum4 = f4[..., :3].mean(axis=2)
dark = np.percentile(f4[..., :3][op & (lum4 < np.percentile(lum4[op], 3))], 50, axis=0)

sky = np.array(Image.open(f"{SRC}/1.webp").convert("RGB")).astype(float)
paper_mid = np.median(sky[250:500, 450:800].reshape(-1, 3), axis=0)
light = np.minimum(paper_mid + np.array([10, 10, 12]), 252)
print("tone dark", dark.round(), "light", light.round(), "paper", paper_mid.round())

def tone(path, out):
    a = np.array(Image.open(path).convert("RGBA")).astype(float)
    l = (a[..., :3] @ [0.299, 0.587, 0.114]) / 255.0
    l = np.clip((l - 0.02) / 0.96, 0, 1) ** 1.05
    rgb = dark[None, None] * (1 - l[..., None]) + light[None, None] * l[..., None]
    res = np.dstack([rgb, a[..., 3]])
    return res

# ---------- 1. sky decomposition ----------
L = sky @ [0.299, 0.587, 0.114]
small = Image.fromarray(sky.astype(np.uint8)).resize((W // 4, H // 4), Image.BOX)
small = small.filter(ImageFilter.MaxFilter(7)).filter(ImageFilter.GaussianBlur(4))
paper_est = np.array(small.resize((W, H), Image.BICUBIC).filter(ImageFilter.GaussianBlur(6))).astype(float)
Lp = paper_est @ [0.299, 0.587, 0.114]
INK = np.array([52, 47, 42], float)
Li = INK @ [0.299, 0.587, 0.114]
alpha = np.clip((Lp - L) / (Lp - Li), 0, 1)
alpha = np.clip((alpha - 0.045) / 0.955, 0, 1)

mask = ndimage.binary_dilation(alpha > 0, iterations=2).astype(float)
mask = ndimage.gaussian_filter(mask, 1.2)
paper = sky * (1 - mask[..., None]) + paper_est * mask[..., None]
save(paper, f"{OUT}/layers/paper.webp", 86)

# region masks
yy, xx = np.mgrid[0:H, 0:W]
top_pts = [(0, 2000), (870, 2000), (880, 420), (910, 385), (940, 358), (1000, 350), (1045, 365),
           (1058, 300), (1075, 250), (1110, 228), (1180, 216), (1260, 230), (1344, 233)]
xs, ys = zip(*top_pts)
cloud_top = np.interp(xx, xs, ys)
feather_boxes = [(78, 265, 148, 325), (228, 400, 285, 457), (90, 548, 133, 590),
                 (1228, 180, 1282, 235), (1160, 543, 1225, 600)]
feather_mask = np.zeros((H, W), bool)
ink_bin = alpha > 0.08
for i, (x0, y0, x1, y1) in enumerate(feather_boxes):
    sub = np.zeros((H, W), bool); sub[y0:y1, x0:x1] = ink_bin[y0:y1, x0:x1]
    lab, n = ndimage.label(ndimage.binary_dilation(sub, iterations=2))
    if n == 0:
        continue
    sizes = ndimage.sum(np.ones_like(lab), lab, range(1, n + 1))
    keep = lab == (np.argmax(sizes) + 1)
    keep = ndimage.binary_dilation(keep, iterations=2)
    keep[:y0 - 3, :] = False; keep[y1 + 3:, :] = False; keep[:, :x0 - 3] = False; keep[:, x1 + 3:] = False
    feather_mask |= keep
    fa = alpha * keep
    by, bx = np.where(fa > 0.01)
    bx0, bx1, by0, by1 = bx.min(), bx.max() + 1, by.min(), by.max() + 1
    rgba = np.dstack([np.broadcast_to(INK, (H, W, 3)), fa * 255])[by0:by1, bx0:bx1]
    # 2x upscale so the sprites stay crisp when enlarged
    img = Image.fromarray(rgba.astype(np.uint8)).resize(((bx1 - bx0) * 2, (by1 - by0) * 2), Image.LANCZOS)
    img.save(f"{OUT}/feathers/sky-{i + 1}.webp", "WEBP", quality=90, method=6)
    pieces.setdefault("sky", []).append({"src": f"feathers/sky-{i + 1}.webp",
        "x": bx0 / W * 100, "y": by0 / H * 100, "w": (bx1 - bx0) / W * 100})

sun_mask = ((xx - 980) ** 2 + (yy - 172) ** 2 < 232 ** 2) & (yy < cloud_top - 4) & ~feather_mask
left_mask = (xx < 640) & ~feather_mask
right_mask = (xx >= 640) & ~sun_mask & ~feather_mask
for name, m in [("sun", sun_mask), ("clouds-left", left_mask), ("clouds-right", right_mask)]:
    a = alpha * m
    rgba = np.dstack([np.broadcast_to(INK, (H, W, 3)), a * 255])
    save(rgba, f"{OUT}/layers/{name}.webp", 90)

# fidelity check: recomposite
comp = paper.copy()
for m in [sun_mask, left_mask, right_mask, feather_mask]:
    a = (alpha * m)[..., None]
    comp = comp * (1 - a) + INK * a
print("recomposite mean abs diff:", np.abs(comp - sky).mean().round(2), "(0-255)")

# ---------- 2/3. figures: body + loose feathers ----------
def split_figure(arr, key, feather_ids_fn, out_body, toned):
    a = arr[..., 3]
    lab, n = ndimage.label(a > 12)
    sizes = ndimage.sum(np.ones_like(a), lab, range(1, n + 1))
    objs = ndimage.find_objects(lab)
    ids = feather_ids_fn(sizes, objs)
    body = arr.copy()
    lst = []
    for i in ids:
        s = objs[i]
        y0, y1 = max(s[0].start - 2, 0), min(s[0].stop + 2, H)
        x0, x1 = max(s[1].start - 2, 0), min(s[1].stop + 2, W)
        m = ndimage.binary_dilation(lab == i + 1, iterations=2)
        sprite = arr[y0:y1, x0:x1].copy()
        sprite[..., 3] *= m[y0:y1, x0:x1]
        body[..., 3] *= ~m
        fn = f"feathers/{key}-{len(lst) + 1}.webp"
        save(sprite, f"{OUT}/{fn}", 90)
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        lst.append({"src": fn, "x": x0 / W * 100, "y": y0 / H * 100, "w": (x1 - x0) / W * 100,
                    "cx": cx, "cy": cy, "area": int(sizes[i])})
    save(body, f"{OUT}/{out_body}", 90)
    main = objs[int(np.argmax(sizes))]
    pieces[key] = lst
    pieces[key + "-body"] = {"x0": main[1].start, "x1": main[1].stop, "y0": main[0].start, "y1": main[0].stop}

flight = tone(f"{SRC}/3.webp", None)
def flight_ids(sizes, objs):
    out = []
    for i in np.argsort(-sizes)[1:]:
        s = objs[i]
        if sizes[i] < 140: break
        if s[1].start > 1190 and s[0].start > 600:  # not a feather (corner mark)
            continue
        out.append(int(i))
    return out
split_figure(flight, "flight", flight_ids, "layers/icarus-flight.webp", True)

fall = f4.copy()
def fall_ids(sizes, objs):
    out = []
    for i in np.argsort(-sizes)[1:]:
        s = objs[i]
        if sizes[i] < 110: break
        if s[1].start > 1190 and s[0].start > 600:
            continue
        out.append(int(i))
    return out
split_figure(fall, "fall", fall_ids, "layers/icarus-fall.webp", False)

# ---------- 5/6 plates ----------
save(tone(f"{SRC}/5.webp", None), f"{OUT}/layers/heavens.webp", 86)
save(tone(f"{SRC}/6.webp", None), f"{OUT}/layers/crete.webp", 86)

with open(f"{OUT}/pieces.json", "w") as fh:
    json.dump(pieces, fh, indent=1)
print({k: (len(v) if isinstance(v, list) else v) for k, v in pieces.items()})

# ---------- 7. Icarus reaching (added later; single piece, toned only) ----------
if os.path.exists(f"{SRC}/7.webp"):
    shutil.copy(f"{SRC}/7.webp", f"{OUT}/source/icarus-reach.webp")
    save(tone(f"{SRC}/7.webp", None), f"{OUT}/layers/icarus-reach.webp", 88)

# ---------- 8/9. Daedalus (added later): seated inventor, and in flight ----------
for k, name in (("8.webp", "daedalus-maker.webp"), ("9.webp", "daedalus-flight.webp")):
    if os.path.exists(f"{SRC}/{k}"):
        shutil.copy(f"{SRC}/{k}", f"{OUT}/source/{name}")
        save(tone(f"{SRC}/{k}", None), f"{OUT}/layers/{name}", 88)

# ---------- Icaria: the far ridges of the Crete plate, as an island on the horizon ----------
def isle():
    im = Image.open(f"{OUT}/layers/crete.webp").convert("RGBA").crop((130, 120, 1260, 270))
    a = np.array(im).astype(float)
    h = a.shape[0]
    a[..., 3] *= np.clip((h * 0.78 - np.arange(h)) / (h * 0.3), 0, 1)[:, None]  # keep only the far ridges
    Image.fromarray(a.astype(np.uint8), "RGBA").save(f"{OUT}/layers/isle.webp", "WEBP", quality=88, method=6)

isle()

# ---------- 10. Daedalus gliding (added later): searching over the water in Icaria ----------
if os.path.exists(f"{OUT}/source/daedalus-glide.png"):
    save(tone(f"{OUT}/source/daedalus-glide.png", None), f"{OUT}/layers/daedalus-glide.webp", 88)
