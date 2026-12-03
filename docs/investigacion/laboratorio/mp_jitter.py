"""Temblor (jitter) real del HandLandmarker de MediaPipe sobre una mano inmóvil.

Cada imagen de prueba se repite 240 veces como vídeo (modo VIDEO, con
seguimiento entre fotogramas) añadiendo ruido de sensor gaussiano distinto en
cada fotograma. Como la mano no se mueve, toda variación de los landmarks es
temblor del detector. Se mide sobre las mismas magnitudes que usa el theremin:
centroide de palma (landmarks 0,5,9,13,17) y razón de pinza 4–8 / 0–9.
Uso: python3 -I mp_jitter.py <carpeta_datos>
"""
import sys, json, math
import numpy as np
import mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions
from PIL import Image

data = sys.argv[1]
PALM = [0, 5, 9, 13, 17]
opts = vision.HandLandmarkerOptions(
    base_options=BaseOptions(model_asset_path=f"{data}/hand_landmarker.task", delegate=BaseOptions.Delegate.CPU),
    running_mode=vision.RunningMode.VIDEO, num_hands=2,
    min_hand_detection_confidence=0.5, min_hand_presence_confidence=0.5, min_tracking_confidence=0.5)

rng = np.random.default_rng(7)
results = []
for name in ["thumb_up", "pointing_up", "victory", "fist"]:
    base = np.asarray(Image.open(f"{data}/{name}.jpg").convert("RGB")).astype(np.float32)
    # simula una webcam 1280x720 ⇒ escala la mano a ~1/3 de la altura del encuadre
    for noise in [2.0, 6.0, 12.0]:
        with vision.HandLandmarker.create_from_options(opts) as lm:
            ys, xs, pinch, detected = [], [], [], 0
            for i in range(240):
                frame = np.clip(base + rng.normal(0, noise, base.shape), 0, 255).astype(np.uint8)
                img = mp.Image(image_format=mp.ImageFormat.SRGB, data=frame)
                r = lm.detect_for_video(img, int(i * 1000 / 30))
                if not r.hand_landmarks: continue
                detected += 1
                L = r.hand_landmarks[0]
                ys.append(np.mean([L[k].y for k in PALM])); xs.append(np.mean([L[k].x for k in PALM]))
                d = math.hypot(L[4].x - L[8].x, L[4].y - L[8].y); s = math.hypot(L[0].x - L[9].x, L[0].y - L[9].y)
                pinch.append(d / s)
        ys, xs, pinch = np.array(ys[20:]), np.array(xs[20:]), np.array(pinch[20:])
        if len(ys) < 50:
            results.append({"img": name, "noise": noise, "detected": detected}); continue
        dy = np.diff(ys)
        # espectro del temblor: fracción de potencia por encima de 5 Hz (fps 30 ⇒ Nyquist 15 Hz)
        Y = np.abs(np.fft.rfft(ys - ys.mean())) ** 2; fr = np.fft.rfftfreq(len(ys), 1 / 30)
        hi = float(Y[fr > 5].sum() / Y[1:].sum())
        h, w = base.shape[:2]
        results.append({
            "img": name, "noise_sd_8bit": noise, "detected_pct": round(100 * detected / 240),
            "img_px": f"{w}x{h}", "hand_scale_0_9": round(float(np.mean([0])), 3),
            "palm_y_sd": round(float(ys.std()), 5), "palm_y_sd_px720": round(float(ys.std() * 720), 2),
            "palm_x_sd": round(float(xs.std()), 5),
            "frame_to_frame_sd": round(float(dy.std()), 5),
            "pinch_ratio_sd": round(float(pinch.std()), 4), "pinch_ratio_mean": round(float(pinch.mean()), 3),
            "power_above_5Hz_pct": round(100 * hi, 1),
        })
        print(results[-1], flush=True)
json.dump(results, open("out/mp_jitter.json", "w"), indent=1)
