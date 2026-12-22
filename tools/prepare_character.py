"""Turn one portrait into a character: cut-out image and face rig.

    python tools/prepare_character.py portrait.png out_folder name [--table 1166]

Needs: pip install mediapipe onnxruntime opencv-python-headless pillow
The two models are downloaded once, next to this file, in models/.

Portraits must share one framing: 1086 x 1448, same camera, same table edge.
Hands and held objects are not detected: add them to the rig by hand.
"""

import argparse
import json
import urllib.request
from pathlib import Path

import cv2
import mediapipe as mp
import numpy as np
import onnxruntime
from mediapipe.tasks.python import BaseOptions, vision

SIZE = (1086, 1448)
MODELS = Path(__file__).parent / "models"
SOURCES = {
    "isnet-general-use.onnx": "https://github.com/danielgatis/rembg/releases/download/v0.0.0/isnet-general-use.onnx",
    "face_landmarker.task": "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
}


def model(name: str) -> str:
    path = MODELS / name
    if not path.exists():
        MODELS.mkdir(exist_ok=True)
        print(f"Downloading {name}")
        urllib.request.urlretrieve(SOURCES[name], path)
    return str(path)


def cut_out(image: np.ndarray, table: int) -> np.ndarray:
    session = onnxruntime.InferenceSession(model("isnet-general-use.onnx"), providers=["CPUExecutionProvider"])
    x = cv2.resize(image, (1024, 1024)).astype(np.float32) / 255 - 0.5
    y = session.run(None, {session.get_inputs()[0].name: x.transpose(2, 0, 1)[None]})[0][0, 0]
    y = (y - y.min()) / (y.max() - y.min())
    alpha = cv2.resize(y, SIZE, interpolation=cv2.INTER_CUBIC)
    alpha = np.clip((alpha - 0.05) / 0.9, 0, 1)
    alpha[table + 2 :] = 1  # The table always belongs to the character layer.
    return alpha


def rig(path: str) -> dict:
    options = vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path=model("face_landmarker.task")))
    with vision.FaceLandmarker.create_from_options(options) as finder:
        faces = finder.detect(mp.Image.create_from_file(path)).face_landmarks
    if len(faces) != 1:
        raise SystemExit(f"Expected one face, found {len(faces)}")
    p = np.array([[point.x * SIZE[0], point.y * SIZE[1]] for point in faces[0]])

    def frame(a: int, b: int):
        first, last = sorted((p[a], p[b]), key=lambda point: point[0])
        half = np.linalg.norm(last - first) / 2
        axis = (last - first) / (2 * half)
        return (first + last) / 2, axis, np.array([-axis[1], axis[0]]), half

    def r(value, digits=1):
        return [round(float(v), digits) for v in value] if np.ndim(value) else round(float(value), digits)

    def eye(outer, inner, upper, lower, brow):
        centre, axis, normal, half = frame(outer, inner)
        above = lambda i: float((p[i] - centre) @ normal)
        return {"c": r(centre), "ax": r(axis, 4), "w": r(half), "up": r(-above(upper)), "low": r(above(lower)), "top": r(-above(brow) * 0.78)}

    centre, axis, normal, half = frame(61, 291)
    return {
        "eyes": [eye(33, 133, 159, 145, 105), eye(263, 362, 386, 374, 334)],
        "brows": [r(p[105]), r(p[334])],
        "inner": [r(p[107]), r(p[336])],
        "mouth": {"c": r(centre), "ax": r(axis, 4), "w": r(half), "sag": r((p[13] - centre) @ normal), "chin": r((p[152] - centre) @ normal)},
        "nose": r(p[1]),
        "chin": r(p[152]),
        "head": r([(p[234][0] + p[454][0]) / 2, (p[10][1] + p[152][1]) / 2 - 20, (p[454][0] - p[234][0]) * 0.625, (p[152][1] - p[10][1]) * 0.675]),
        "hands": [[320, 1220], [880, 1205]],
        "gaze": [6.5, 4],
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("portrait")
    parser.add_argument("folder", type=Path)
    parser.add_argument("name")
    parser.add_argument("--table", type=int, default=1166, help="height of the table edge, in pixels")
    args = parser.parse_args()

    bgr = cv2.imread(args.portrait)
    if bgr is None:
        raise SystemExit(f"Cannot read {args.portrait}")
    if (bgr.shape[1], bgr.shape[0]) != SIZE:
        raise SystemExit(f"Expected {SIZE[0]} x {SIZE[1]}, got {bgr.shape[1]} x {bgr.shape[0]}")
    alpha = cut_out(cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB), args.table)
    args.folder.mkdir(parents=True, exist_ok=True)
    layer = np.dstack([bgr, (alpha * 255).astype(np.uint8)])
    cv2.imwrite(str(args.folder / f"{args.name}.webp"), layer, [cv2.IMWRITE_WEBP_QUALITY, 88])
    (args.folder / f"{args.name}.rig.json").write_text(json.dumps(rig(args.portrait), indent=2) + "\n")
    print(f"{args.name}: check the hands in {args.name}.rig.json")


if __name__ == "__main__":
    main()
