"""Key poses of one face -> one atlas.

usage: prepare_poses.py base.png rig.json character out.webp name=pose.png:part ...

`part` says what the pose changes: eyes, mouth or face. Every pose is aligned
with the base image, its colours are matched, and only the part that changes
is kept: its alpha is the mask used by the player. Tiles are laid out in a
row, in the order given. Prints the layout as JSON.
"""
import json
import sys

import cv2
import numpy as np

SIZE = 448

base_file, rig_file, who, out, *poses = sys.argv[1:]
base = cv2.imread(base_file)
rig = json.load(open(rig_file))[who]
hx, hy, rx, ry = rig["head"]
x0, y0 = int(hx - SIZE / 2), int(hy + 20 - SIZE / 2)
box = np.s_[y0 : y0 + SIZE, x0 : x0 + SIZE]
grey = lambda i: cv2.cvtColor(i, cv2.COLOR_BGR2GRAY).astype(np.float32) / 255
yy, xx = np.mgrid[0:SIZE, 0:SIZE].astype(np.float32)
blob = lambda c, w, h: np.exp(-((((xx - c[0] + x0) / w) ** 2 + ((yy - c[1] + y0) / h) ** 2) ** 2))


def region(part):
    eyes = [e["c"] for e in rig["eyes"]]
    m = rig["mouth"]
    e = np.maximum(blob(eyes[0], 62, 46), blob(eyes[1], 62, 46))
    mo = blob((m["c"][0], m["c"][1] + 14), m["w"] * 1.75, 62)
    if part == "eyes":
        return e
    if part == "mouth":
        return mo
    brows = np.maximum(blob(rig["brows"][0], 78, 50), blob(rig["brows"][1], 78, 50))
    return np.maximum.reduce([e, mo, brows, blob(rig["inner"][0], 60, 50)])


tiles, names = [], []
for spec in poses:
    name, rest = spec.split("=")
    file, part = rest.rsplit(":", 1)
    pose = cv2.resize(cv2.imread(file), (base.shape[1], base.shape[0]), interpolation=cv2.INTER_CUBIC)
    mask = region(part)
    # Align on everything that must not have moved.
    still = ((1 - np.clip(region("face") * 1.3, 0, 1)) * 255).astype(np.uint8)
    warp = np.eye(2, 3, dtype=np.float32)
    _, warp = cv2.findTransformECC(
        grey(base[box]), grey(pose[box]), warp, cv2.MOTION_AFFINE,
        (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 200, 1e-6), still, 5)
    tile = cv2.warpAffine(pose[box], warp, (SIZE, SIZE), flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP,
                          borderMode=cv2.BORDER_REPLICATE).astype(np.float32)
    # Match the low frequencies of the skin around the part.
    ring = np.clip(cv2.GaussianBlur(mask, (0, 0), 14) * 2.2, 0, 1) * (mask < 0.35)
    w = cv2.GaussianBlur(ring, (0, 0), 30)[..., None] + 1e-4
    ref = base[box].astype(np.float32)
    shift = cv2.GaussianBlur((ref - tile) * ring[..., None], (0, 0), 30) / w
    tile = np.clip(tile + shift, 0, 255)
    error = np.abs(tile - ref)[ring > 0.2].mean()
    print(f"{who}.{name}: seam {error:.1f}", file=sys.stderr)
    tiles.append(np.dstack([tile, mask * 255]).astype(np.uint8))
    names.append(name)
cv2.imwrite(out, np.hstack(tiles), [cv2.IMWRITE_WEBP_QUALITY, 90])
print(json.dumps({"x": x0, "y": y0, "size": SIZE, "names": names}))
