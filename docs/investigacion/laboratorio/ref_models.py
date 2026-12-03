"""Modelos de referencia aproximados (a partir de descripciones técnicas, no de
espectros medidos): RCA ≈ pulso 25 % + paso bajo 2 polos ~2 kHz; Etherwave ≈
pulso con ciclo 30 % y 60 % y flancos redondeados (paso bajo de 1 polo, 'brightness').
Calcula centroide (en armónicos), H2 y H3 para compararlos con nuestra voz RCA."""
import json, math
import numpy as np
def spectrum(f0, duty, lp_hz, poles, nh=40):
    a = []
    for n in range(1, nh + 1):
        p = abs(math.sin(math.pi * n * duty)) / n
        h = 1 / math.sqrt(1 + (n * f0 / lp_hz) ** 2) ** poles
        a.append(p * h)
    a = np.array(a); return a / a[0]
def desc(a):
    p = a ** 2; n = np.arange(1, len(a) + 1)
    return round(float((n * p).sum() / p.sum()), 2), round(20 * math.log10(max(a[1], 1e-9)), 1), round(20 * math.log10(max(a[2], 1e-9)), 1)
ours = {r["note"]: r for r in json.load(open("out/spectra.json")) if r["profile"] == "rca" and r["amp"] == 1.0}
rows = []
for note, f0 in [("C2", 65.41), ("C3", 130.81), ("C4", 261.63), ("C5", 523.25), ("C6", 1046.5)]:
    r = {"nota": note, "nuestra_RCA": (ours[note]["out"]["centroid_harm"], ours[note]["out"]["H_db"][1], ours[note]["out"]["H_db"][2])}
    r["ref_RCA_pulso25_LP2k"] = desc(spectrum(f0, 0.25, 2000, 2))
    r["ref_Etherwave_30_brillante"] = desc(spectrum(f0, 0.30, 4000, 1))
    r["ref_Etherwave_60_oscuro"] = desc(spectrum(f0, 0.60, 1500, 1))
    rows.append(r)
for r in rows: print(r)
json.dump(rows, open("out/ref_models.json", "w"), indent=1)
