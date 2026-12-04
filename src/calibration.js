// =============================================================================
// calibration.js — calibración que mide al intérprete (mejoras A2 + C5)
// =============================================================================
// Durante 2 s con la mano quieta se mide el temblor real de la palma (cámara,
// luz y pulso juntos). Con esa desviación se elige el «minCutoff» del filtro
// One Euro: el mayor (menos retardo) que deja la nota sostenida con ≤ 2 ¢ de
// temblor. La elección se hace simulando el mismo filtro que usa la app sobre
// ruido de esa magnitud y a esos fps, así el resultado incluye el efecto de
// «beta» (la velocidad aparente del ruido también abre el filtro).
// =============================================================================

import { ONE_EURO } from "./config.js";
import { OneEuroFilter } from "./oneEuro.js";
import { t } from "./i18n.js";

export const TREMOR = {
  stillSeconds: 2,          // duración de la medida con la mano quieta
  countdownSeconds: 3,      // cuenta atrás antes de cada captura
  targetCents: 2,           // temblor admitido en nota sostenida (informe, A2)
  // De menos a más suave. Bajar minCutoff apenas toca el vibrato (−0,9 dB
  // de 1,0 a 0,35); bajar beta sí lo apaga (−1,6 dB con 30), así que solo se
  // usa como último recurso y nunca por debajo de 30.
  candidates: [
    { minCutoff: 1.4, beta: 40 }, { minCutoff: 1.0, beta: 40 }, { minCutoff: 0.8, beta: 40 },
    { minCutoff: 0.6, beta: 40 }, { minCutoff: 0.45, beta: 40 }, { minCutoff: 0.35, beta: 40 },
    { minCutoff: 0.35, beta: 34 }, { minCutoff: 0.35, beta: 30 },
  ],
  minDetection: 0.9,        // por debajo, la detección es poco fiable
  minFps: 24,
  darkLuma: 0.22,           // luminancia media 0–1 por debajo de la cual falta luz
};

// samples: [{ t (s), y }]. Devuelve la desviación tras quitar la deriva lenta
// (recta de mínimos cuadrados): solo queda el temblor.
export function tremorStats(samples) {
  const pts = (samples ?? []).filter((p) => Number.isFinite(p?.t) && Number.isFinite(p?.y));
  const n = pts.length;
  if (n < 3) return { n, sigma: null, fps: null, duration: 0 };
  const t0 = pts[0].t;
  let st = 0, sy = 0, stt = 0, sty = 0;
  for (const p of pts) {
    const t = p.t - t0;
    st += t; sy += p.y; stt += t * t; sty += t * p.y;
  }
  const den = n * stt - st * st;
  const slope = den > 0 ? (n * sty - st * sy) / den : 0;
  const icept = (sy - slope * st) / n;
  let ss = 0;
  for (const p of pts) {
    const r = p.y - (icept + slope * (p.t - t0));
    ss += r * r;
  }
  const duration = pts[n - 1].t - t0;
  return {
    n,
    sigma: Math.sqrt(ss / (n - 2)),
    fps: duration > 0 ? (n - 1) / duration : null,
    duration,
  };
}

// Generador reproducible (misma elección con la misma medida).
function gaussianSource(seed = 12345) {
  let s = seed >>> 0;
  const uniform = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return (s + 0.5) / 4294967296;
  };
  return () => Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform());
}

// Desviación de salida del filtro de posición ante ruido blanco de «sigma»
// a «fps» con la mano quieta, para unos parámetros { minCutoff, beta }.
export function filteredSigma(sigma, fps, params, seconds = 8) {
  if (!(sigma > 0) || !(fps > 0)) return 0;
  const filter = new OneEuroFilter({ ...ONE_EURO.position, ...params });
  const noise = gaussianSource();
  const n = Math.round(seconds * fps);
  const warm = Math.round(fps);
  let sum = 0, sum2 = 0, count = 0;
  for (let i = 0; i < n; i++) {
    const y = filter.filter(0.5 + sigma * noise(), i / fps);
    if (i < warm) continue;
    sum += y; sum2 += y * y; count++;
  }
  const mean = sum / count;
  return Math.sqrt(Math.max(0, sum2 / count - mean * mean));
}

// Elige el suavizado. centsPerUnit: cents por unidad de altura de pantalla
// en el mapeo más exigente (Clásico tras calibrar).
export function chooseSmoothing(sigma, fps, centsPerUnit, target = TREMOR.targetCents) {
  const rawCents = sigma * centsPerUnit;
  let best = null;
  for (const params of TREMOR.candidates) {
    const cents = filteredSigma(sigma, fps, params) * centsPerUnit;
    best = { ...params, predictedCents: cents, rawCents, reached: cents <= target };
    if (cents <= target) return best;
  }
  return best; // el más suave aunque no llegue: se avisa al usuario
}

// Diagnóstico de condiciones de la medida (C5 + C10).
export function calibrationWarnings({ detection, fps, luma, reached }) {
  const out = [];
  if (Number.isFinite(luma) && luma < TREMOR.darkLuma) {
    out.push(t("Hay poca luz: ilumina las manos de frente y evita tener una ventana detrás."));
  }
  if (Number.isFinite(detection) && detection < TREMOR.minDetection) {
    out.push(t("La mano se pierde a ratos: aléjate un poco, mejora la luz o usa un fondo liso."));
  }
  if (Number.isFinite(fps) && fps < TREMOR.minFps) {
    out.push(t("La cámara va a {fps} fps: cierra otras pestañas o programas.", { fps: Math.round(fps) }));
  }
  if (reached === false) {
    out.push(t("El temblor sigue siendo alto: apoya el codo o acerca la cámara."));
  }
  return out;
}
