"""Análisis espectral de la voz del theremin.

Toma la salida REAL del AudioWorklet (renderizada en Node) y le aplica la
cadena de nodos de thereminVoice.js con la semántica de la especificación Web
Audio (BiquadFilter con Q en dB para lowpass/highpass, WaveShaper con
interpolación lineal y sobremuestreo 2x aproximado con resample_poly).
"""
import json, math
import numpy as np
from scipy.signal import lfilter, resample_poly, freqz

FS = 48000
OUT = "out"

# ---------------------------------------------------------------- nodos Web Audio
def biquad(kind, f0, Q, gain_db=0.0, fs=FS):
    w0 = 2 * math.pi * f0 / fs
    c, s = math.cos(w0), math.sin(w0)
    if kind in ("lowpass", "highpass"):
        alpha = s / (2 * 10 ** (Q / 20))  # Web Audio: Q en dB para LP/HP
        if kind == "lowpass":
            b = [(1 - c) / 2, 1 - c, (1 - c) / 2]
        else:
            b = [(1 + c) / 2, -(1 + c), (1 + c) / 2]
        a = [1 + alpha, -2 * c, 1 - alpha]
    elif kind == "peaking":
        A = 10 ** (gain_db / 40)
        alpha = s / (2 * Q)
        b = [1 + alpha * A, -2 * c, 1 - alpha * A]
        a = [1 + alpha / A, -2 * c, 1 - alpha / A]
    b = np.array(b) / a[0]; a = np.array(a) / a[0]
    return b, a

def asym_curve(pos_drive, neg_drive, neg_level, n=4096):
    x = np.linspace(-1, 1, n)
    pn, nn = math.tanh(pos_drive), math.tanh(neg_drive)
    return np.where(x >= 0, np.tanh(pos_drive * x) / pn, neg_level * np.tanh(neg_drive * x) / nn)

def cabinet_curve(n=4096):
    x = np.linspace(-1, 1, n)
    drive = np.where(x >= 0, 1.42, 1.24); level = np.where(x >= 0, 1.0, 0.95)
    return level * np.tanh(drive * x) / np.tanh(drive)

def waveshape(x, curve, oversample=2):
    if oversample > 1:
        x = resample_poly(x, oversample, 1)
    n = len(curve)
    v = (n - 1) / 2 * (x + 1)
    v = np.clip(v, 0, n - 1)
    k = np.minimum(np.floor(v).astype(int), n - 2)
    f = v - k
    y = (1 - f) * curve[k] + f * curve[k + 1]
    if oversample > 1:
        y = resample_poly(y, 1, oversample)
    return y

FORMANTS = {  # (gain low @720, gain high @1450)
    "rca": (1.8, 1.1), "rockmore": (2.5, 1.7), "scifi": (0.6, 2.1), "experimental": (0.6, 2.1)}

def lp_cutoff(profile, hz):
    octs = max(0.0, math.log2(hz / 65.41))
    if profile == "scifi": return 9200
    if profile == "experimental": return 7200
    if profile == "rockmore": return max(2450, 5100 - octs * 690)
    return max(2700, 5600 - octs * 650)

def voice_chain(src, profile, hz):
    x = src * 0.58                                   # mixGain
    x = waveshape(x, asym_curve(1.55, 1.22, 0.91), 2)  # shaper 2x
    for b, a in [biquad("highpass", 18, 0.707),
                 biquad("peaking", 720, 0.72, FORMANTS[profile][0]),
                 biquad("peaking", 1450, 0.85, FORMANTS[profile][1]),
                 biquad("lowpass", lp_cutoff(profile, hz), 0.64)]:
        x = lfilter(b, a, x)
    return x

def cabinet_chain(x):
    for b, a in [biquad("highpass", 68, 0.72), biquad("peaking", 215, 0.82, 3.1),
                 biquad("peaking", 860, 0.68, 2.0), biquad("lowpass", 5000, 0.66)]:
        x = lfilter(b, a, x)
    x = waveshape(x * 0.5, cabinet_curve(), 2)   # nivel de entrada típico (sin compresor)
    return x * 0.92

# ---------------------------------------------------------------- métricas
def harmonic_profile(x, f0, nh=30):
    x = x[len(x) // 4:]                        # descarta el transitorio de filtros
    N = len(x)
    w = np.hanning(N)
    X = np.abs(np.fft.rfft(x * w)) * 2 / w.sum()
    freqs = np.fft.rfftfreq(N, 1 / FS)
    df = freqs[1]
    amps = []
    for n in range(1, nh + 1):
        fn = n * f0
        if fn >= FS / 2 - 50: amps.append(0.0); continue
        i = int(round(fn / df)); lo, hi = max(1, i - 3), min(len(X) - 1, i + 3)
        amps.append(float(np.sqrt(np.sum(X[lo:hi + 1] ** 2) / 1.5)))  # energía de la ventana Hann
    amps = np.array(amps)
    # energía inarmónica (aliasing, intermodulación): todo lo que no cae a ±2 % de un armónico
    mask = np.ones_like(X, dtype=bool); mask[:int(20 / df)] = False
    for n in range(1, int((FS / 2) / f0) + 2):
        c = n * f0; mask[(freqs > c * 0.98 - 3 * df) & (freqs < c * 1.02 + 3 * df)] = False
    inh = float(np.sum(X[mask] ** 2)); tot = float(np.sum(X[int(20 / df):] ** 2))
    return amps, inh / tot if tot > 0 else 0.0

def metrics(amps, f0):
    p = amps ** 2
    tot = p.sum()
    n = np.arange(1, len(amps) + 1)
    centroid_h = float((n * p).sum() / tot)       # en número de armónico (ponderado en potencia)
    odd = p[0::2][1:].sum(); even = p[1::2].sum()  # impares (3,5,7..) vs pares (2,4,6..)
    t1 = amps[0] / amps.sum(); t2 = amps[1:4].sum() / amps.sum(); t3 = amps[4:].sum() / amps.sum()
    thd = math.sqrt(p[1:].sum() / p[0]) if p[0] > 0 else 0
    db = 20 * np.log10(np.maximum(amps, 1e-9) / amps[0])
    # pendiente espectral (dB/octava) por regresión en armónicos 1..12 audibles
    k = min(12, int(np.sum(amps > amps[0] * 1e-4)))
    slope = float(np.polyfit(np.log2(n[:k]), db[:k], 1)[0]) if k >= 3 else float("nan")
    return {
        "centroid_harm": round(centroid_h, 2), "centroid_hz": round(centroid_h * f0, 0),
        "odd_even_db": round(10 * math.log10(odd / even), 1) if even > 0 and odd > 0 else None,
        "tristimulus": [round(float(t1), 2), round(float(t2), 2), round(float(t3), 2)],
        "thd_pct": round(thd * 100, 1), "slope_db_oct": round(slope, 1),
        "H_db": [round(float(v), 1) for v in db[:12]],
    }

manifest = json.load(open(f"{OUT}/wav/manifest.json"))
rows = []
for m in manifest:
    if m["note"] == "sweep": continue
    src = np.fromfile(m["file"], dtype=np.float32).astype(np.float64)
    f0 = m["f"]
    raw_amps, raw_inh = harmonic_profile(src, f0)
    out = voice_chain(src, m["profile"], f0)
    if m["profile"] == "rockmore":
        out = cabinet_chain(out)                   # el preset Rockmore activa el cabinet
    out_amps, out_inh = harmonic_profile(out, f0)
    peak = float(np.max(np.abs(src * 0.58)))
    rows.append({
        "profile": m["profile"], "note": m["note"], "f0": f0, "amp": m["amp"],
        "shaper_in_peak": round(peak, 3),
        "raw": metrics(raw_amps, f0), "out": metrics(out_amps, f0),
        "inharmonic_db_out": round(10 * math.log10(out_inh + 1e-15), 1),
    })

json.dump(rows, open(f"{OUT}/spectra.json", "w"), indent=1)
print(f"{'perfil':13}{'nota':5}{'amp':>5} {'cent_raw':>9}{'cent_out':>9}{'Hz_out':>8}{'odd/even':>9}{'slope':>7}{'THD%':>7}{'inarm dB':>9}  H2..H6 (dB re H1)")
for r in rows:
    o = r["out"]
    print(f"{r['profile']:13}{r['note']:5}{r['amp']:>5} {r['raw']['centroid_harm']:>9}{o['centroid_harm']:>9}{o['centroid_hz']:>8}{str(o['odd_even_db']):>9}{o['slope_db_oct']:>7}{o['thd_pct']:>7}{r['inharmonic_db_out']:>9}  {o['H_db'][1:6]}")

# ---------------------------------------------------------------- respuesta del EQ estático
resp = {}
f = np.geomspace(20, 20000, 400)
for prof in ["rca", "rockmore", "scifi"]:
    for hz in [130.81, 523.25]:
        H = np.ones_like(f, dtype=complex)
        chain = [biquad("highpass", 18, 0.707), biquad("peaking", 720, 0.72, FORMANTS[prof][0]),
                 biquad("peaking", 1450, 0.85, FORMANTS[prof][1]), biquad("lowpass", lp_cutoff(prof, hz), 0.64)]
        if prof == "rockmore":
            chain += [biquad("highpass", 68, 0.72), biquad("peaking", 215, 0.82, 3.1),
                      biquad("peaking", 860, 0.68, 2.0), biquad("lowpass", 5000, 0.66)]
        for b, a in chain:
            _, h = freqz(b, a, worN=f, fs=FS); H *= h
        resp[f"{prof}@{hz}"] = (20 * np.log10(np.abs(H))).round(2).tolist()
resp["freqs"] = f.round(1).tolist()
json.dump(resp, open(f"{OUT}/eq_response.json", "w"))
for k, v in resp.items():
    if k == "freqs": continue
    arr = np.array(v); print(k, "pico", round(arr.max(), 1), "dB en", round(f[arr.argmax()]), "Hz; -3 dB alto en",
          round(f[np.where((arr < arr.max() - 3) & (f > f[arr.argmax()]))[0][0]]) if np.any((arr < arr.max() - 3) & (f > f[arr.argmax()])) else None, "Hz")
