"""Prototipo: voz «heterodina» por arrastre de osciladores (ecuación de Adler).

En un theremin, los dos osciladores de RF están débilmente acoplados. La fase
de batido φ no avanza uniformemente: dφ/dt = ω − K·sin φ  (Adler, 1946).
 - Si ω ≤ K los osciladores se enganchan (silencio: «zero-beat lock»).
 - Si ω es poco mayor que K, φ se frena en una parte del ciclo ⇒ onda
   pulsada y rica en armónicos (graves «zumbones»).
 - Si ω ≫ K, la onda tiende a un seno (agudos puros).
La frecuencia oída es sqrt(ω² − K²), así que para afinar se usa ω = sqrt(ω_t² + K²).
La salida del detector se modela como cos φ más una pequeña rectificación
asimétrica (armónicos pares). Coste: una suma, un seno y una multiplicación por muestra.
"""
import math, json
import numpy as np
FS = 48000; OS = 4

def adler_voice(f_target, k_hz, seconds=1.0, asym=0.18):
    K = 2 * math.pi * k_hz
    w = math.sqrt((2 * math.pi * f_target) ** 2 + K ** 2)
    dt = 1 / (FS * OS); n = int(seconds * FS * OS)
    phi = 0.0; out = np.empty(n)
    for i in range(n):                         # RK2 (punto medio)
        k1 = w - K * math.sin(phi)
        k2 = w - K * math.sin(phi + 0.5 * dt * k1)
        phi = (phi + dt * k2) % (2 * math.pi)
        c = math.cos(phi)
        out[i] = c + asym * (c * c - 0.5)      # detector ligeramente asimétrico
    # diezmado simple con promedio (el contenido útil está muy por debajo de Nyquist)
    return out.reshape(-1, OS).mean(axis=1)

def harmonics(x, f0, nh=12):
    x = x[len(x) // 4:]; w = np.hanning(len(x))
    X = np.abs(np.fft.rfft(x * w)); fr = np.fft.rfftfreq(len(x), 1 / FS); df = fr[1]
    # frecuencia real del pico fundamental (comprueba la afinación)
    lo, hi = int(f0 * 0.9 / df), int(f0 * 1.1 / df); i0 = lo + int(np.argmax(X[lo:hi])); fmeas = fr[i0]
    a = []
    for n in range(1, nh + 1):
        i = int(round(n * fmeas / df)); a.append(float(np.sqrt((X[max(1, i - 3):i + 4] ** 2).sum())))
    a = np.array(a); p = a ** 2; k = np.arange(1, nh + 1)
    return fmeas, round(float((k * p).sum() / p.sum()), 2), [round(20 * math.log10(v / a[0] + 1e-12), 1) for v in a[1:5]]

rows = []
for k_hz in [25, 50]:
    for note, f in [("C2", 65.41), ("C3", 130.81), ("C4", 261.63), ("C5", 523.25), ("C6", 1046.5)]:
        x = adler_voice(f, k_hz, seconds=0.6)
        fm, cent, h = harmonics(x, f)
        rows.append({"K_Hz": k_hz, "nota": note, "f_objetivo": f, "f_medida": round(fm, 1), "centroide": cent, "H2..H5_dB": h})
        print(rows[-1], flush=True)
json.dump(rows, open("out/adler_model.json", "w"), indent=1)
