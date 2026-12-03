// Vibrato automático humano (mejora B4 del informe interno).
import test from "node:test";
import assert from "node:assert/strict";
import { HumanVibrato } from "../src/vibrato.js";

const dt = 1 / 30;
const run = (vibrato, seconds, amplitude, pitch = () => 69) => {
  const out = [];
  for (let i = 0; i < seconds / dt; i++) out.push(vibrato.update(dt, typeof amplitude === "function" ? amplitude(i * dt) : amplitude, pitch(i * dt)));
  return out;
};
const mean = (values) => values.reduce((a, b) => a + b, 0) / values.length;

test("vibrato waits for its onset and then reaches its depth", () => {
  const v = new HumanVibrato({ rateHz: 6, depthCents: 34, onsetDelay: 0.4, onsetTime: 0.24, seed: 3 });
  const frames = run(v, 3, 1);
  assert.ok(frames.slice(0, 11).every((f) => f.depthCents === 0), "sin vibrato antes de 0,4 s");
  const settled = mean(frames.slice(45).map((f) => f.depthCents));
  assert.ok(settled > 25 && settled < 43, `profundidad asentada ${settled.toFixed(1)} cents`);
});

test("rate and depth drift irregularly around their base values", () => {
  const v = new HumanVibrato({ rateHz: 6, depthCents: 34, seed: 9 });
  const frames = run(v, 30, 1).slice(60);
  const rates = frames.map((f) => f.rateHz);
  const m = mean(rates);
  const sd = Math.sqrt(mean(rates.map((r) => (r - m) ** 2)));
  assert.ok(Math.abs(m - 6) < 0.3, `velocidad media ${m.toFixed(2)} Hz`);
  assert.ok(sd / 6 > 0.03 && sd / 6 < 0.13, `variación de velocidad ${(100 * sd / 6).toFixed(1)} %`);
  const depths = frames.map((f) => f.depthCents);
  const dm = mean(depths);
  const dsd = Math.sqrt(mean(depths.map((d) => (d - dm) ** 2)));
  assert.ok(dsd / dm > 0.08, `variación de profundidad ${(100 * dsd / dm).toFixed(1)} %`);
});

test("vibrato grows with volume and adds a small amplitude modulation", () => {
  const soft = mean(run(new HumanVibrato({ seed: 4 }), 6, 0.3).slice(60).map((f) => f.depthCents));
  const loud = mean(run(new HumanVibrato({ seed: 4 }), 6, 1).slice(60).map((f) => f.depthCents));
  assert.ok(soft < 0.8 * loud, `suave ${soft.toFixed(1)} frente a fuerte ${loud.toFixed(1)} cents`);
  const am = run(new HumanVibrato({ seed: 4 }), 3, 1).slice(60).map((f) => f.amDepth);
  assert.ok(Math.max(...am) <= 0.04 && mean(am) > 0.02);
});

test("it speeds up when the note is released", () => {
  // Misma semilla: la única diferencia entre ambas ejecuciones es soltar la nota.
  const held = run(new HumanVibrato({ rateHz: 6, seed: 7 }), 3, 1);
  const released = run(new HumanVibrato({ rateHz: 6, seed: 7 }), 3, (t) => (t < 2 ? 1 : 0.4));
  const ratio = mean(released.slice(62, 72).map((f, i) => f.rateHz / held[62 + i].rateHz));
  assert.ok(ratio > 1.1 && ratio < 1.2, `aceleración ${(100 * (ratio - 1)).toFixed(1)} %`);
  assert.ok(Math.abs(released[40].rateHz / held[40].rateHz - 1) < 1e-12, "antes de soltar, idénticas");
});

test("it steps aside when the hand already makes vibrato", () => {
  const v = new HumanVibrato({ depthCents: 34, seed: 5 });
  const frames = run(v, 4, 1, (t) => 69 + 0.3 * Math.sin(2 * Math.PI * 6 * t));
  const late = mean(frames.slice(60).map((f) => f.depthCents));
  assert.ok(late < 4, `vibrato automático con vibrato de mano: ${late.toFixed(1)} cents`);
});

test("note changes are not mistaken for hand vibrato", () => {
  // Notas de 1,6 s con silencio de 0,15 s y saltos de varias notas, tono fijo en cada una.
  const melody = [60, 64, 67, 72, 67, 64];
  const v = new HumanVibrato({ depthCents: 34, onsetDelay: 0.4, onsetTime: 0.24, seed: 2 });
  const depths = [];
  for (let i = 0; i < melody.length * 1.75 / dt; i++) {
    const t = i * dt, k = t % 1.75, note = melody[Math.floor(t / 1.75)];
    const frame = v.update(dt, k < 1.6 ? 1 : 0, note);
    if (k > 1.1 && k < 1.6) depths.push(frame.depthCents);
  }
  const m = mean(depths);
  assert.ok(m > 22, `vibrato automático al final de cada nota: ${m.toFixed(1)} cents`);
});
