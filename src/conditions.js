// =============================================================================
// conditions.js — avisos de condiciones de uso (mejora C10)
// =============================================================================
// Vigila tres cosas que estropean la interpretación sin que el músico sepa por
// qué: pocos fps, detección intermitente de las manos y poca luz. Cada aviso
// tiene histéresis para no parpadear.
// =============================================================================

import { t } from "./i18n.js";

export const CONDITIONS = {
  warmupSeconds: 3,     // no se avisa en los primeros segundos de sesión
  windowSeconds: 4,     // ventana de observación
  lowFps: 24,           // aviso por debajo...
  okFps: 26,            // ...y se retira por encima
  dropsPerSecond: 1,    // pérdidas de mano por segundo que activan el aviso
  dropsClear: 0.25,
  darkLuma: 0.22,       // luminancia media 0–1
  okLuma: 0.27,
};

export const CONDITION_TEXT = {
  fps: (fps) => t("La cámara va a {fps} fps (menos de 24): el tono reaccionará tarde. Cierra otras pestañas o programas.", { fps: Math.round(fps) }),
  drops: () => t("La detección de las manos es intermitente: mejora la luz, usa un fondo liso o aléjate un poco de la cámara."),
  dark: () => t("Hay poca luz: ilumina las manos de frente y evita tener una ventana detrás."),
};

export class ConditionsMonitor {
  constructor() { this.reset(); }

  reset() {
    this.start = null;
    this.frames = [];          // { t, fps }
    this.drops = [];           // marcas de tiempo de pérdidas de mano
    this.present = { left: false, right: false };
    this.luma = null;
    this.active = { fps: false, drops: false, dark: false };
  }

  // t en segundos; hands = { left, right } tal como llegan del seguimiento.
  // edgeExit[side] = la mano tocaba el borde al perderse: es un gesto del
  // músico (salir del encuadre), no un fallo de detección, y no cuenta.
  update(t, fps, hands, edgeExit = {}) {
    if (!Number.isFinite(t)) return;
    if (this.start == null || t < this.start) { this.reset(); this.start = t; }
    if (Number.isFinite(fps) && fps > 0) this.frames.push({ t, fps });
    for (const side of ["left", "right"]) {
      const now = Boolean(hands?.[side]);
      if (this.present[side] && !now && !edgeExit[side]) this.drops.push(t);
      this.present[side] = now;
    }
    const oldest = t - CONDITIONS.windowSeconds;
    while (this.frames.length && this.frames[0].t < oldest) this.frames.shift();
    while (this.drops.length && this.drops[0] < oldest) this.drops.shift();
    if (t - this.start < CONDITIONS.warmupSeconds) return;

    const fpsNow = this.medianFps();
    if (fpsNow != null) {
      if (fpsNow < CONDITIONS.lowFps) this.active.fps = true;
      else if (fpsNow > CONDITIONS.okFps) this.active.fps = false;
    }
    const rate = this.drops.length / CONDITIONS.windowSeconds;
    if (rate >= CONDITIONS.dropsPerSecond) this.active.drops = true;
    else if (rate <= CONDITIONS.dropsClear) this.active.drops = false;
  }

  setLuma(luma) {
    if (!Number.isFinite(luma)) return;
    this.luma = luma;
    if (luma < CONDITIONS.darkLuma) this.active.dark = true;
    else if (luma > CONDITIONS.okLuma) this.active.dark = false;
  }

  medianFps() {
    if (!this.frames.length) return null;
    const values = this.frames.map((f) => f.fps).sort((a, b) => a - b);
    return values[Math.floor(values.length / 2)];
  }

  // Lista de textos activos, del más grave al menos grave.
  warnings() {
    const out = [];
    if (this.active.dark) out.push(CONDITION_TEXT.dark());
    if (this.active.drops) out.push(CONDITION_TEXT.drops());
    if (this.active.fps) out.push(CONDITION_TEXT.fps(this.medianFps() ?? 0));
    return out;
  }
}

// Luminancia media del vídeo (0–1) con un lienzo diminuto: barato y local.
export function videoLuma(video, canvas) {
  if (!video?.videoWidth || !canvas) return null;
  const w = 32, h = 18;
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(video, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) {
    sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
  }
  return sum / (w * h * 255);
}
