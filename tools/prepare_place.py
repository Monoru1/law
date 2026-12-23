"""Picture of a place -> webp and relief map.

usage: prepare_place.py picture.png out_folder [width]

Needs tools/models/depth.onnx (Depth Anything V2 small, Apache 2.0).
The relief is widened a little: near things keep their edges when the head moves.
"""
import sys
from pathlib import Path

import cv2
import numpy as np
import onnxruntime as ort

source, folder = Path(sys.argv[1]), Path(sys.argv[2])
width = int(sys.argv[3]) if len(sys.argv) > 3 else 2560
picture = cv2.imread(str(source))
h, w = picture.shape[:2]
out = str(folder / source.stem)
cv2.imwrite(out + ".webp", cv2.resize(picture, (width, round(h * width / w)), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_WEBP_QUALITY, 82])
session = ort.InferenceSession(str(Path(__file__).parent / "models/depth.onnx"), providers=["CPUExecutionProvider"])
size = (770, round(770 * h / w / 14) * 14)
x = cv2.cvtColor(cv2.resize(picture, size, interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2RGB).astype(np.float32) / 255
x = ((x - [0.485, 0.456, 0.406]) / [0.229, 0.224, 0.225]).astype(np.float32).transpose(2, 0, 1)[None]
depth = session.run(None, {session.get_inputs()[0].name: x})[0].squeeze()
low, high = np.percentile(depth, [1, 99])
depth = np.clip((depth - low) / (high - low), 0, 1).astype(np.float32)
depth = cv2.GaussianBlur(cv2.dilate(depth, np.ones((5, 5))), (0, 0), 2.2)
cv2.imwrite(out + ".d.webp", (cv2.resize(depth, (640, round(640 * h / w))) * 255).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 88])
