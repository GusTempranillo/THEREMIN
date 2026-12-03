"""Igual que mp_jitter.py, pero con la mano reducida dentro de un encuadre 1280x720
(alto de la imagen original = 45 % del encuadre), como en una webcam real."""
import sys, json, math
import numpy as np
import mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions
from PIL import Image
data = sys.argv[1]; PALM = [0, 5, 9, 13, 17]
opts = vision.HandLandmarkerOptions(base_options=BaseOptions(model_asset_path=f"{data}/hand_landmarker.task"),
    running_mode=vision.RunningMode.VIDEO, num_hands=2)
rng = np.random.default_rng(11); res = []
for name in ["thumb_up", "pointing_up", "victory", "fist"]:
    im = Image.open(f"{data}/{name}.jpg").convert("RGB")
    h = int(720 * 0.45); w = int(im.width * h / im.height)
    small = np.asarray(im.resize((w, h), Image.BILINEAR)).astype(np.float32)
    canvas = np.full((720, 1280, 3), 118, np.float32); y0, x0 = 200, 700
    canvas[y0:y0 + h, x0:x0 + w] = small
    for noise in [2.0, 6.0, 12.0]:
        with vision.HandLandmarker.create_from_options(opts) as lm:
            ys, pin, sc, det = [], [], [], 0
            for i in range(240):
                fr = np.clip(canvas + rng.normal(0, noise, canvas.shape), 0, 255).astype(np.uint8)
                r = lm.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=fr), int(i * 1000 / 30))
                if not r.hand_landmarks: continue
                det += 1; L = r.hand_landmarks[0]
                ys.append(np.mean([L[k].y for k in PALM]))
                s = math.hypot(L[0].x - L[9].x, L[0].y - L[9].y); sc.append(s)
                pin.append(math.hypot(L[4].x - L[8].x, L[4].y - L[8].y) / s)
        if len(ys) < 60: res.append({"img": name, "noise": noise, "det_pct": round(100 * det / 240)}); print(res[-1]); continue
        ys = np.array(ys[20:]); pin = np.array(pin[20:])
        res.append({"img": name, "noise": noise, "det_pct": round(100 * det / 240),
                    "hand_scale_0_9_vs_height": round(float(np.mean(sc)), 3),
                    "palm_y_sd": round(float(ys.std()), 5), "palm_y_sd_px": round(float(ys.std() * 720), 2),
                    "pinch_sd": round(float(pin.std()), 4)})
        print(res[-1], flush=True)
json.dump(res, open("out/mp_jitter_720p.json", "w"), indent=1)
