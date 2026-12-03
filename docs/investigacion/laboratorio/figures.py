import json
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

OUT = "out"
FIG = "../img"
import os; os.makedirs(FIG, exist_ok=True)
S1, S2, S3 = "#257de0", "#f47230", "#00b894"
TXT, TXT2, GRID = "#191919", "#666666", "#e6e6e6"
plt.rcParams.update({
    "font.family": "DejaVu Sans", "font.size": 10, "text.color": TXT, "axes.labelcolor": TXT2,
    "xtick.color": TXT2, "ytick.color": TXT2, "axes.edgecolor": GRID, "axes.grid": True,
    "grid.color": GRID, "grid.linewidth": 0.8, "axes.spines.top": False, "axes.spines.right": False,
    "figure.facecolor": "white", "axes.facecolor": "white", "lines.linewidth": 2,
})

def finish(fig, ax, name, title, subtitle):
    ax.set_title(title, loc="left", fontsize=12, fontweight="bold", color=TXT, pad=22)
    ax.text(0, 1.02, subtitle, transform=ax.transAxes, fontsize=9, color=TXT2)
    fig.tight_layout(); fig.savefig(f"{FIG}/{name}", dpi=150); plt.close(fig)

# ---- Figura 1: respuesta del filtro al vibrato manual
v = json.load(open(f"{OUT}/vib_curves.json"))
fig, ax = plt.subplots(figsize=(7.2, 3.8))
ax.axvspan(5, 7, color="#f3f3f3", zorder=0); ax.text(6, -14.6, "banda de vibrato\n5–7 Hz", ha="center", fontsize=8, color=TXT2)
ax.plot(v["freqs"], v["actual"], color=S2, marker="o", markersize=4, label="Actual (1,8 / 0,32 / 1,2)")
ax.plot(v["freqs"], v["propuesta"], color=S1, marker="s", markersize=4, label="Propuesta (1,0 / 40 / 3)")
ax.text(9.6, v["actual"][19] + 0.7, "actual", color=TXT, fontsize=9)
ax.text(10.1, v["propuesta"][19] + 0.6, "propuesta", color=TXT, fontsize=9)
ax.set_xlabel("Frecuencia del movimiento de la mano (Hz)"); ax.set_ylabel("Ganancia (dB)")
ax.set_ylim(-16, 1); ax.set_xlim(0, 12); ax.legend(frameon=False, loc="lower left", fontsize=8)
finish(fig, ax, "fig1_vibrato_filtro.png", "El filtro actual se come el vibrato de la mano",
       "Ganancia del filtro One Euro de tono para un movimiento de ±1 % de la altura, cámara a 30 fps")

# ---- Figura 2: perfil armónico de la voz RCA (salida tras la cadena)
rows = json.load(open(f"{OUT}/spectra.json"))
sel = {r["note"]: r for r in rows if r["profile"] == "rca" and r["amp"] == 1.0}
fig, ax = plt.subplots(figsize=(7.2, 3.8))
for note, col, mk in [("C2", S1, "o"), ("C4", S2, "s"), ("C6", S3, "^")]:
    h = sel[note]["out"]["H_db"][:10]
    ax.plot(range(1, 11), h, color=col, marker=mk, markersize=5, label={"C2": "Do2 (65 Hz)", "C4": "Do4 (262 Hz)", "C6": "Do6 (1047 Hz)"}[note])
    ax.text(10.2, h[-1], {"C2": "Do2", "C4": "Do4", "C6": "Do6"}[note], fontsize=9, va="center")
ax.set_xticks(range(1, 11)); ax.set_xlim(0.7, 10.9); ax.set_ylim(-75, 3)
ax.set_xlabel("Armónico (1 = fundamental)"); ax.set_ylabel("Nivel respecto al fundamental (dB)")
ax.legend(frameon=False, loc="lower left", fontsize=8)
finish(fig, ax, "fig2_espectro_rca.png", "La voz RCA es casi senoidal por encima de Do5",
       "Nivel de los 10 primeros armónicos, voz «Clásico — RCA» renderizada con el AudioWorklet real")

# ---- Figura 3: glissando lento en escala cromática
c = json.load(open(f"{OUT}/control.json"))
tr = np.array(c["glissTraj_2"])
fig, ax = plt.subplots(figsize=(7.2, 3.8))
ax.plot(tr[:, 0], tr[:, 1], color=S1, label="Gesto (continuo)")
ax.step(tr[:, 0], tr[:, 2], color=S2, where="post", label="Sonido (escala cromática)")
ax.set_xlabel("Tiempo (s)"); ax.set_ylabel("Altura (cents sobre Do4)")
ax.set_xlim(tr[0, 0], tr[-1, 0] + 0.1); ax.legend(frameon=False, loc="upper left", fontsize=8)
finish(fig, ax, "fig3_glissando_escala.png", "«Afina al parar» convierte los glissandi lentos en escalera",
       "Mano subiendo a 2 semitonos/s con escala Cromática, perfil Webcam cómoda (3 octavas), 30 fps")
print(os.listdir(FIG))
