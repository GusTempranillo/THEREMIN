// Calibración que mide al intérprete (A2 + C5) y avisos de condiciones (C10).
import test from "node:test";
import assert from "node:assert/strict";
import {
  TREMOR, calibrationWarnings, chooseSmoothing, filteredSigma, tremorStats,
} from "../src/calibration.js";
import { ConditionsMonitor } from "../src/conditions.js";

function noisy(sigma, fps, seconds, drift = 0, seed = 7) {
  let s = seed;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const out = [];
  for (let i = 0; i < fps * seconds; i++) {
    const g = Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
    out.push({ t: 10 + i / fps, y: 0.5 + drift * i / fps + sigma * g });
  }
  return out;
}

test("tremor measure ignores slow drift and recovers sigma and fps", () => {
  const stats = tremorStats(noisy(0.001, 30, 2, 0.02));
  assert.ok(Math.abs(stats.sigma - 0.001) < 0.0003, `sigma ${stats.sigma}`);
  assert.ok(Math.abs(stats.fps - 30) < 0.5);
  assert.equal(tremorStats([{ t: 0, y: 0.5 }]).sigma, null);
});

test("smoothing choice keeps least lag when steady and smooths more when shaky", () => {
  const steady = chooseSmoothing(0.0003, 30, 4800);
  assert.equal(steady.minCutoff, TREMOR.candidates[0].minCutoff);
  assert.ok(steady.reached && steady.predictedCents <= 2);
  const medium = chooseSmoothing(0.001, 15, 4800);
  assert.ok(medium.minCutoff < 1.0 && medium.reached);
  const shaky = chooseSmoothing(0.004, 30, 4800);
  assert.equal(shaky.reached, false);
  assert.ok(shaky.predictedCents < shaky.rawCents / 2);
  assert.ok(shaky.beta >= 30, "beta never drops below 30 (vibrato)");
  // Más suavizado ⇒ menos ruido de salida (monótono en los candidatos).
  let prev = Infinity;
  for (const params of TREMOR.candidates) {
    const sigma = filteredSigma(0.002, 30, params);
    assert.ok(sigma <= prev + 1e-12);
    prev = sigma;
  }
});

test("calibration warnings name light, detection, fps and residual tremor", () => {
  assert.deepEqual(calibrationWarnings({ detection: 1, fps: 30, luma: 0.5, reached: true }), []);
  const all = calibrationWarnings({ detection: 0.7, fps: 15, luma: 0.1, reached: false });
  assert.equal(all.length, 4);
  assert.match(all[0], /poca luz/);
  assert.match(all[2], /15 fps/);
});

test("conditions monitor warns on low fps and flicker, with hysteresis", () => {
  const m = new ConditionsMonitor();
  const hand = { palm: { x: 0.3, y: 0.5 } };
  for (let i = 0; i < 150; i++) m.update(i / 30, 30, { right: hand, left: null });
  assert.deepEqual(m.warnings(), []);
  for (let i = 150; i < 300; i++) m.update(i / 20, 20, { right: hand, left: null });
  assert.match(m.warnings().join(" "), /20 fps/);
  for (let i = 0; i < 60; i++) m.update(15 + i / 30, 25, { right: hand, left: null });
  assert.match(m.warnings().join(" "), /fps/, "25 fps no retira aún el aviso");
  for (let i = 0; i < 150; i++) m.update(17 + i / 30, 30, { right: hand, left: null });
  assert.deepEqual(m.warnings(), []);
  // Parpadeo: la mano desaparece en el centro 2 veces por segundo.
  for (let i = 0; i < 150; i++) m.update(22 + i / 30, 30, { right: i % 15 < 12 ? hand : null });
  assert.match(m.warnings().join(" "), /intermitente/);
  // Salir por el borde no cuenta como fallo de detección.
  const e = new ConditionsMonitor();
  for (let i = 0; i < 300; i++) {
    e.update(i / 30, 30, { right: i % 15 < 12 ? hand : null }, { right: true });
  }
  assert.deepEqual(e.warnings(), []);
  e.setLuma(0.1);
  assert.match(e.warnings()[0], /poca luz/);
  e.setLuma(0.25);
  assert.match(e.warnings()[0], /poca luz/, "histéresis");
  e.setLuma(0.3);
  assert.deepEqual(e.warnings(), []);
});
