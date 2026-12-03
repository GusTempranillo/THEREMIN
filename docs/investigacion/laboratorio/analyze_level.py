"""(1) Nivel RMS vs altura en la ruta Worklet (producción).
(2) Ruta de respaldo (OscillatorNode + PeriodicWave): efecto del crossfade
equal-power entre anclas coherentes en fase (posible rizado de +3 dB)."""
import json, math, subprocess
import numpy as np
import sys
sys.path.insert(0, ".")
from analyze_audio import voice_chain, FS  # reutiliza la cadena Web Audio

OUT = "out"

# ---------- (1) nivel vs altura, ruta Worklet: renderiza notas cada semitono con Node
js = r"""
globalThis.sampleRate=48000;
globalThis.AudioWorkletProcessor=class{constructor(){this.port={onmessage:null,postMessage(){}}}};
let R=null; globalThis.registerProcessor=(n,c)=>{R=c};
await import('../../../src/theremin-worklet.js');
import {writeFileSync} from 'node:fs';
const res={};
for (const profile of ['rca','rockmore','scifi']) {
  for (let midi=24; midi<=96; midi+=3) {
    const f=440*Math.pow(2,(midi-69)/12);
    const p=new R(); p.port.onmessage({data:{type:'profile',profile}}); p.fade=1; p.previousProfile=profile;
    const N=24000, B=128, out=new Float32Array(N), blk=new Float32Array(B);
    const fa=new Float32Array(B).fill(f), da=new Float32Array(B);
    for (let o=0;o<N;o+=B){p.process([],[[blk]],{frequency:fa,detune:da,timbreAmplitude:[1]}); out.set(blk.subarray(0,Math.min(B,N-o)),o);}
    writeFileSync(`out/wav/lvl_${profile}_${midi}.f32`, Buffer.from(out.buffer));
  }
}
"""
open("_lvl.mjs", "w").write(js)
subprocess.run(["node", "_lvl.mjs"], check=True, cwd=".")

def a_weight_db(f):
    f2 = f * f
    ra = (12194 ** 2 * f2 * f2) / ((f2 + 20.6 ** 2) * math.sqrt((f2 + 107.7 ** 2) * (f2 + 737.9 ** 2)) * (f2 + 12194 ** 2))
    return 20 * math.log10(ra) + 2.0

level = {}
for profile in ["rca", "rockmore", "scifi"]:
    rows = []
    for midi in range(24, 97, 3):
        f0 = 440 * 2 ** ((midi - 69) / 12)
        x = np.fromfile(f"{OUT}/wav/lvl_{profile}_{midi}.f32", dtype=np.float32).astype(float)
        y = voice_chain(x, profile, f0)[6000:]
        rms = 20 * math.log10(np.sqrt(np.mean(y ** 2)))
        # nivel ponderado A (aprox. sonoridad en altavoz plano)
        Y = np.abs(np.fft.rfft(y * np.hanning(len(y)))) ** 2
        fr = np.fft.rfftfreq(len(y), 1 / FS)
        w = np.array([10 ** (a_weight_db(max(v, 10)) / 10) for v in fr])
        aw = 10 * math.log10((Y * w).sum() / Y.sum()) + rms
        rows.append((midi, round(f0, 1), round(rms, 1), round(aw, 1)))
    level[profile] = rows
    r = np.array([v[2] for v in rows]); a = np.array([v[3] for v in rows])
    print(f"{profile:9} RMS min/max {r.min():.1f}/{r.max():.1f} dB (rango {r.max()-r.min():.1f} dB) · "
          f"ponderado A rango {a.max()-a.min():.1f} dB (de {a[0]:.1f} en Do1 a {a[-1]:.1f} en Do7)")
json.dump(level, open(f"{OUT}/level_vs_pitch.json", "w"))

# ---------- (2) ruta de respaldo: PeriodicWave RCA + crossfade equal-power
ANCH = [(32.703, .26, 1.06, 16), (65.41, .28, 1.0, 14), (130.81, .30, .88, 12), (261.63, .34, .66, 9),
        (523.25, .39, .42, 7), (1046.5, .45, .18, 5), (2093.0, .49, .05, 3)]
def g(freq, c, w):
    d = math.log2(freq / c) / w; return math.exp(-.5 * d * d)
def anchor_wave(fa, duty, rich, roll, n=4096):
    t = np.arange(n) / n; wave = np.zeros(n)
    fund = abs(math.sin(math.pi * duty) / math.pi) or 1
    coefs = []
    for k in range(1, 33):
        pulse = math.sin(math.pi * k * duty) / (math.pi * k) / fund
        roll_k = math.exp(-((k - 1) / roll) ** 1.35)
        form = 1 + .2 * g(k * fa, 720, .62) + .12 * g(k * fa, 1450, .68)
        c = pulse * roll_k * form * (1 if k == 1 else rich)
        if k == 1: c = 1
        coefs.append(c); wave += c * np.sin(2 * np.pi * k * t)
    norm = np.max(np.abs(wave))               # normalización de PeriodicWave
    return wave / norm, np.array(coefs) / norm
waves = [anchor_wave(*a) for a in ANCH]
print("\nRespaldo nativo: amplitud del fundamental tras normalización por ancla:",
      [round(float(c[0]), 3) for _, c in waves])
ripple = []
for midi in np.arange(24, 96.01, 0.5):
    f = 440 * 2 ** ((midi - 69) / 12); lf = math.log2(f)
    lo = 0
    while lo < len(ANCH) - 2 and lf > math.log2(ANCH[lo + 1][0]): lo += 1
    mix = min(1, max(0, (lf - math.log2(ANCH[lo][0])) / (math.log2(ANCH[lo + 1][0]) - math.log2(ANCH[lo][0]))))
    a, b = math.cos(mix * math.pi / 2), math.sin(mix * math.pi / 2)
    w = a * waves[lo][0] + b * waves[lo + 1][0]
    ripple.append((float(midi), round(20 * math.log10(np.sqrt(np.mean(w ** 2))), 2), round(float(np.max(np.abs(w))), 3)))
rp = np.array([r[1] for r in ripple]); pk = np.array([r[2] for r in ripple])
print(f"Rizado RMS entre anclas: {rp.max()-rp.min():.1f} dB; pico máx. a la entrada del mezclador {pk.max():.2f} (1,0 en las anclas)")
# compara con crossfade lineal (equal-gain)
rip2 = []
for midi in np.arange(24, 96.01, 0.5):
    f = 440 * 2 ** ((midi - 69) / 12); lf = math.log2(f); lo = 0
    while lo < len(ANCH) - 2 and lf > math.log2(ANCH[lo + 1][0]): lo += 1
    mix = min(1, max(0, (lf - math.log2(ANCH[lo][0])) / (math.log2(ANCH[lo + 1][0]) - math.log2(ANCH[lo][0]))))
    w = (1 - mix) * waves[lo][0] + mix * waves[lo + 1][0]
    rip2.append(20 * math.log10(np.sqrt(np.mean(w ** 2))))
print(f"Con crossfade lineal (equal-gain) el rizado sería {max(rip2)-min(rip2):.1f} dB")
json.dump({"equal_power": ripple, "linear": rip2}, open(f"{OUT}/fallback_ripple.json", "w"))
