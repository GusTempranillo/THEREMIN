// Segunda tanda: glissando bien acotado + búsqueda de parámetros One Euro.
import { HandMapper } from "../../../src/mapping.js";
import { ScaleTuner } from "../../../src/scale.js";
import { OneEuroFilter } from "../../../src/oneEuro.js";
import { writeFileSync } from "node:fs";

const SCALE_W = 0.15;
function makeHand(palmY, pinchRatio = 0.8) {
  const lm = Array.from({ length: 21 }, () => ({ x: 0.5, y: palmY }));
  lm[0] = { x: 0.5, y: palmY + SCALE_W / 2 };
  lm[9] = { x: 0.5, y: palmY - SCALE_W / 2 };
  lm[4] = { x: 0.5, y: palmY };
  lm[8] = { x: 0.5 + pinchRatio * SCALE_W, y: palmY };
  return { landmarks: lm, palm: { x: 0.5, y: palmY } };
}
let seed = 777;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
const out = {};

// ---------------- glissando acotado al encuadre (3 y 6 octavas)
out.gliss = [];
for (const [rk, range] of [["comfortable3", { minHz: 130.81, maxHz: 1046.5 }], ["concert6", { minHz: 32.703, maxHz: 2093.0 }]]) {
  const oct = Math.log2(range.maxHz / range.minHz);
  for (const stPerSec of [1, 2, 4, 8, 12, 18, 24, 36]) {
    const fps = 30;
    const v = (stPerSec / 12) / oct;
    const dur = Math.min(8, 0.7 / v);
    const m = new HandMapper("classic"); m.setPitchConfig({ ...range, inputLow: 0, inputHigh: 1 });
    const tuner = new ScaleTuner();
    let prev = null, maxDev = 0, sumS = 0, n = 0, sumDev = 0;
    for (let i = 0; i <= dur * fps; i++) {
      const t = i / fps;
      const y = 0.85 - v * t;
      const r = m.process(makeHand(y), t);
      const dt = prev == null ? 1 / fps : t - prev; prev = t;
      const tuned = tuner.apply(r.frequency, r.velocity, "chromatic", 0, dt);
      if (t > Math.min(0.4, dur * 0.3)) {
        const dev = Math.abs(1200 * Math.log2(tuned / r.frequency));
        maxDev = Math.max(maxDev, dev); sumDev += dev; sumS += tuner.s; n++;
      }
    }
    out.gliss.push({ range: rk, stPerSec, yNormPerSec: +v.toFixed(3), meanSnap: +(sumS / n).toFixed(2), meanDevCents: +(sumDev / n).toFixed(1), maxDevCents: +maxDev.toFixed(1) });
  }
}
console.table(out.gliss);

// ---------------- búsqueda de parámetros One Euro (posición)
// Métricas sobre la señal y normalizada (3 octavas => 1 % altura = 36 cents):
//  J  = desviación típica en reposo con ruido gaussiano σ (cents)
//  G6 = ganancia a 6 Hz para un vibrato de ±1 % de altura (dB)
//  L  = tiempo al 90 % para un salto de 0,3 de altura (ms)
//  Lag1 = retardo a 1 Hz (ms)
function evalFilter(params, fps, sigma) {
  const CENTS = 3 * 1200;
  // jitter
  let f = new OneEuroFilter(params); const vals = [];
  for (let i = 0; i < 30 * fps; i++) { const t = i / fps; const y = f.filter(0.5 + sigma * gauss(), t); if (t > 1) vals.push(y); }
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
  const J = Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length) * CENTS;
  // vibrato 6 Hz ±1 % con el mismo ruido
  const fit = (freq, A, withNoise) => {
    const g = new OneEuroFilter(params); let sc = 0, ss = 0, cc = 0, sy = 0, cy = 0; const ys = [], ts = [];
    for (let i = 0; i < 8 * fps; i++) { const t = i / fps; const y = g.filter(0.5 + A * Math.sin(2 * Math.PI * freq * t) + (withNoise ? sigma * gauss() : 0), t); if (t > 2) { ys.push(y - 0.5); ts.push(t); } }
    for (let i = 0; i < ys.length; i++) { const w = 2 * Math.PI * freq * ts[i], c = Math.cos(w), s = Math.sin(w); sc += s * c; ss += s * s; cc += c * c; sy += s * ys[i]; cy += c * ys[i]; }
    const det = ss * cc - sc * sc, a = (sy * cc - cy * sc) / det, b = (cy * ss - sy * sc) / det;
    return { gain: Math.hypot(a, b) / A, lag: (Math.atan2(-b, a) < 0 ? -Math.atan2(-b, a) : 2 * Math.PI - Math.atan2(-b, a)) / (2 * Math.PI * freq) };
  };
  const v6 = fit(6, 0.01, true);
  const v1 = fit(1, 0.05, false);
  // salto
  const h = new OneEuroFilter(params); let L = null;
  for (let i = 0; i < 3 * fps; i++) { const t = i / fps; const y = h.filter(t >= 1 ? 0.3 : 0.6, t); if (t >= 1 && L == null && (0.6 - y) / 0.3 >= 0.9) L = t - 1; }
  return { J: +J.toFixed(2), G6dB: +(20 * Math.log10(v6.gain)).toFixed(1), L90ms: +(L * 1000).toFixed(0), lag1Hz: +(Math.min(v1.lag, 1 - v1.lag) * 1000).toFixed(0) };
}

out.current = {};
for (const fps of [30, 60]) for (const sigma of [0.001, 0.002]) out.current[`${fps}fps_s${sigma}`] = evalFilter({ minCutoff: 1.8, beta: 0.32, dCutoff: 1.2 }, fps, sigma);
console.log("Actual (1.8 / 0.32 / 1.2):"); console.table(out.current);

out.grid = [];
for (const minCutoff of [0.6, 1.0, 1.5, 2.5]) for (const beta of [0.32, 2, 5, 10, 20, 40]) for (const dCutoff of [1.2, 3, 6]) {
  const params = { minCutoff, beta, dCutoff };
  const r30 = evalFilter(params, 30, 0.0015);
  const r60 = evalFilter(params, 60, 0.0015);
  out.grid.push({ minCutoff, beta, dCutoff, J30: r30.J, G6_30: r30.G6dB, L90_30: r30.L90ms, J60: r60.J, G6_60: r60.G6dB, L90_60: r60.L90ms });
}
// Frontera: J30 <= 3 cents (≈ JND/2 en notas sostenidas) y máxima G6, mínima L90
const good = out.grid.filter(r => r.J30 <= 3.0).sort((a, b) => (b.G6_30 - a.G6_30) || (a.L90_30 - b.L90_30)).slice(0, 12);
console.log("Mejores con jitter ≤ 3 cents a 30 fps (σ=0,15 % altura):"); console.table(good);
const good2 = out.grid.filter(r => r.J30 <= 2.0).sort((a, b) => (b.G6_30 - a.G6_30) || (a.L90_30 - b.L90_30)).slice(0, 6);
console.log("Mejores con jitter ≤ 2 cents:"); console.table(good2);
writeFileSync("./out/control2.json", JSON.stringify(out, null, 1));
