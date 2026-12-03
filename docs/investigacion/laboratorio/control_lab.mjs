// Laboratorio de la ruta de control: usa los módulos REALES del theremin
// (mapping.js, oneEuro.js, scale.js, pitchTrajectory.js) sin modificarlos.
import { HandMapper } from "../../../src/mapping.js";
import { ScaleTuner, freqToMidi } from "../../../src/scale.js";
import { continuousPitchTransition } from "../../../src/pitchTrajectory.js";
import { writeFileSync } from "node:fs";

const SCALE_W = 0.15; // distancia muñeca(0)–MCP medio(9) en coordenadas normalizadas
function makeHand(palmY, pinchRatio = 0.8) {
  const lm = Array.from({ length: 21 }, () => ({ x: 0.5, y: palmY }));
  lm[0] = { x: 0.5, y: palmY + SCALE_W / 2 };
  lm[9] = { x: 0.5, y: palmY - SCALE_W / 2 };
  lm[4] = { x: 0.5, y: palmY };
  lm[8] = { x: 0.5 + pinchRatio * SCALE_W, y: palmY };
  return { landmarks: lm, palm: { x: 0.5, y: palmY } };
}

// PRNG determinista + gaussiana (Box–Muller)
let s = 12345;
const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());

const RANGES = {
  comfortable3: { minHz: 130.81, maxHz: 1046.5 },
  rockmore5: { minHz: 65.41, maxHz: 2093.0 },
  concert6: { minHz: 32.70319566, maxHz: 2093.004522 },
};
const cents = (f) => 1200 * Math.log2(f / 261.6256);

function newMapper(range) {
  const m = new HandMapper("classic");
  m.setPitchConfig({ ...range, inputLow: 0, inputHigh: 1 });
  return m;
}

// Ajuste por mínimos cuadrados de una sinusoide de frecuencia conocida.
function sineFit(ts, ys, f) {
  let sc = 0, ss = 0, cc = 0, sy = 0, cy = 0, n = ts.length, mean = ys.reduce((a, b) => a + b, 0) / n;
  for (let i = 0; i < n; i++) {
    const w = 2 * Math.PI * f * ts[i];
    const c = Math.cos(w), si = Math.sin(w), y = ys[i] - mean;
    sc += si * c; ss += si * si; cc += c * c; sy += si * y; cy += c * y;
  }
  const det = ss * cc - sc * sc;
  const a = (sy * cc - cy * sc) / det; // coef. seno
  const b = (cy * ss - sy * sc) / det; // coef. coseno
  return { amp: Math.hypot(a, b), phase: Math.atan2(b, a) };
}

const results = {};

// ---------------------------------------------------------------- E1 vibrato
results.vibrato = [];
for (const fps of [30, 60]) {
  for (const rangeKey of ["comfortable3", "concert6"]) {
    const range = RANGES[rangeKey];
    const oct = Math.log2(range.maxHz / range.minHz);
    for (const A of [0.004, 0.01, 0.025]) {
      for (const f of [1, 2, 3, 4, 5, 6, 7, 8, 10]) {
        const m = newMapper(range);
        const ts = [], yin = [], yout = [];
        const dur = 6;
        for (let i = 0; i < dur * fps; i++) {
          const t = i / fps;
          const y = 0.5 + A * Math.sin(2 * Math.PI * f * t);
          const out = m.process(makeHand(y), t);
          if (t > 2) { ts.push(t); yin.push(-(y - 0.5) * oct * 1200); yout.push(cents(out.frequency)); }
        }
        const fi = sineFit(ts, yin, f), fo = sineFit(ts, yout, f);
        let dphi = fi.phase - fo.phase; while (dphi < 0) dphi += 2 * Math.PI; while (dphi > 2 * Math.PI) dphi -= 2 * Math.PI;
        results.vibrato.push({
          fps, range: rangeKey, A, f,
          inCents: +fi.amp.toFixed(1), outCents: +fo.amp.toFixed(1),
          gainDb: +(20 * Math.log10(fo.amp / fi.amp)).toFixed(1),
          lagMs: +((dphi / (2 * Math.PI * f)) * 1000).toFixed(1),
        });
      }
    }
  }
}

// ---------------------------------------------------------------- E2 jitter
results.jitter = [];
for (const fps of [30, 60]) {
  for (const sigma of [0.0005, 0.001, 0.002, 0.004]) {
    for (const rangeKey of ["comfortable3", "concert6"]) {
      const range = RANGES[rangeKey];
      const oct = Math.log2(range.maxHz / range.minHz);
      const m = newMapper(range);
      const outs = [];
      for (let i = 0; i < 20 * fps; i++) {
        const t = i / fps;
        const out = m.process(makeHand(0.5 + sigma * gauss()), t);
        if (t > 1) outs.push(cents(out.frequency));
      }
      const mean = outs.reduce((a, b) => a + b, 0) / outs.length;
      const sd = Math.sqrt(outs.reduce((a, b) => a + (b - mean) ** 2, 0) / outs.length);
      results.jitter.push({
        fps, sigma, range: rangeKey,
        rawCents: +(sigma * oct * 1200).toFixed(1),
        filteredCents: +sd.toFixed(2),
        reduction: +((sigma * oct * 1200) / sd).toFixed(2),
      });
    }
  }
}

// ---------------------------------------------------------------- E3 escalón
// Control (frames) + audio (setTargetAtTime del Worklet, tau = transición/3).
results.step = [];
for (const fps of [30, 60]) {
  for (const glideMs of [10, 24, 55]) {
    const range = RANGES.comfortable3;
    const m = newMapper(range);
    const dtA = 1 / 48000;
    const frame = 1 / fps;
    const transition = continuousPitchTransition(glideMs / 1000, frame);
    const tau = Math.max(0.003, transition / 3);
    let audioF = null, t = 0;
    const startT = 1.0;
    const y0 = 0.6, y1 = 0.3; // sube ~0,9 octavas
    const c0 = cents(range.minHz * Math.pow(range.maxHz / range.minHz, 1 - y0));
    const c1 = cents(range.minHz * Math.pow(range.maxHz / range.minHz, 1 - y1));
    let target = null, nextFrame = 0;
    let t50 = null, t90 = null, t99 = null, ctl90 = null;
    for (t = 0; t < 2.5; t += dtA) {
      if (t >= nextFrame - 1e-12) {
        const y = t >= startT ? y1 : y0;
        const out = m.process(makeHand(y), nextFrame);
        target = out.frequency;
        if (ctl90 == null && t >= startT && (cents(target) - c0) / (c1 - c0) >= 0.9) ctl90 = t - startT;
        nextFrame += frame;
        if (audioF == null) audioF = target;
      }
      audioF = target + (audioF - target) * Math.exp(-dtA / tau);
      const prog = (cents(audioF) - c0) / (c1 - c0);
      if (t >= startT) {
        if (t50 == null && prog >= 0.5) t50 = t - startT;
        if (t90 == null && prog >= 0.9) t90 = t - startT;
        if (t99 == null && prog >= 0.99) t99 = t - startT;
      }
    }
    results.step.push({
      fps, glideMs, transitionMs: +(transition * 1000).toFixed(1),
      control90ms: +(ctl90 * 1000).toFixed(1),
      t50ms: +(t50 * 1000).toFixed(1), t90ms: +(t90 * 1000).toFixed(1), t99ms: +(t99 * 1000).toFixed(1),
    });
  }
}

// ---------------------------------------------------------------- E4 escala
// (a) mano que se detiene a 40 cents de una nota: tiempo hasta |error| < 5 cents
// (b) glissando lento: ¿se convierte en escalones?
results.scaleStop = [];
results.scaleGliss = [];
{
  const range = RANGES.comfortable3;
  const oct = Math.log2(range.maxHz / range.minHz);
  for (const fps of [30, 60]) {
    // (a) mover y detenerse en una posición 40 cents por encima de La4 (440 Hz, nota de Do mayor)
    const targetCentsAbove = 40;
    const f = 440 * Math.pow(2, targetCentsAbove / 1200);
    const yStop = 1 - Math.log2(f / range.minHz) / oct;
    const m = newMapper(range), tuner = new ScaleTuner();
    let tWithin = null; let prevT = null;
    for (let i = 0; i < 4 * fps; i++) {
      const t = i / fps;
      // primero viene de abajo moviéndose a 1,5 unidades/s y se detiene en t=1
      const y = t < 1 ? yStop + Math.max(0, (1 - t)) * 0.3 : yStop;
      const out = m.process(makeHand(y), t);
      const dt = prevT == null ? 1 / fps : t - prevT; prevT = t;
      const tuned = tuner.apply(out.frequency, out.velocity, "major", 0, dt);
      const err = 1200 * Math.log2(tuned / 440);
      if (t > 1 && tWithin == null && Math.abs(err) < 5) tWithin = t - 1;
    }
    results.scaleStop.push({ fps, startErrCents: targetCentsAbove, msTo5cents: tWithin == null ? null : +(tWithin * 1000).toFixed(0) });

    // (b) glissando lineal en altura a distintas velocidades (semitonos/s)
    for (const stPerSec of [1, 2, 4, 8, 12, 24]) {
      const v = (stPerSec / 12) / oct; // unidades yNorm/s
      const m2 = newMapper(range), tuner2 = new ScaleTuner();
      let prev = null; let maxDev = 0; let sumS = 0, nS = 0; const traj = [];
      for (let i = 0; i < 6 * fps; i++) {
        const t = i / fps;
        const y = 0.75 - v * t; // sube
        const out = m2.process(makeHand(y), t);
        const dt = prev == null ? 1 / fps : t - prev; prev = t;
        const tuned = tuner2.apply(out.frequency, out.velocity, "chromatic", 0, dt);
        if (t > 1) {
          const dev = Math.abs(1200 * Math.log2(tuned / out.frequency));
          maxDev = Math.max(maxDev, dev); sumS += tuner2.s; nS++;
          traj.push([+(t).toFixed(3), +cents(out.frequency).toFixed(1), +cents(tuned).toFixed(1)]);
        }
      }
      results.scaleGliss.push({ fps, stPerSec, yNormPerSec: +v.toFixed(3), meanSnap: +(sumS / nS).toFixed(2), maxDevCents: +maxDev.toFixed(1) });
      if (fps === 30 && (stPerSec === 2 || stPerSec === 12)) results[`glissTraj_${stPerSec}`] = traj.slice(0, 90);
    }
  }
}

// ---------------------------------------------------------------- E5 volumen
results.volume = [];
for (const pinch of [0.18, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.05]) {
  const norm = Math.min(1, Math.max(0, (pinch - 0.18) / (1.05 - 0.18)));
  const v = Math.pow(norm, 1.3);
  const rcaDb = v < 0.003 ? -Infinity : -48 * (1 - Math.sqrt(v));
  const otherDb = v < 0.003 ? -Infinity : 20 * Math.log10(Math.pow(v, 1.12));
  results.volume.push({ pinchRatio: pinch, volume: +v.toFixed(3), rcaDb: +rcaDb.toFixed(1), scifiDb: +otherDb.toFixed(1) });
}

writeFileSync("./out/control.json", JSON.stringify(results, null, 1));
console.log("vibrato (sel.)");
console.table(results.vibrato.filter(r => r.A === 0.01 && r.range === "comfortable3"));
console.log("jitter"); console.table(results.jitter);
console.log("escalón"); console.table(results.step);
console.log("escala parada"); console.table(results.scaleStop);
console.log("escala glissando"); console.table(results.scaleGliss);
console.log("volumen"); console.table(results.volume);
