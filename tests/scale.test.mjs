// Ayuda de afinación graduable (mejoras A3 y C4 del informe interno).
import test from "node:test";
import assert from "node:assert/strict";
import { ScaleTuner } from "../src/scale.js";

const fps = 30, dt = 1 / fps;
const toHz = (midi) => 440 * Math.pow(2, (midi - 69) / 12);
const cents = (a, b) => 1200 * Math.log2(a / b);

test("a 2 st/s glissando stays continuous with 50 % help", () => {
  const tuner = new ScaleTuner();
  let sum = 0, n = 0, maxJump = 0, previous = null;
  for (let i = 0; i < 4 * fps; i++) {
    const input = toHz(60 + 2 * i * dt);
    const output = tuner.apply(input, 0, "chromatic", 0, dt, 0.5);
    if (i > fps) {
      sum += Math.abs(cents(output, input)); n++;
      maxJump = Math.max(maxJump, Math.abs(cents(output, previous)));
    }
    previous = output;
  }
  assert.ok(sum / n <= 8, `desviación media ${(sum / n).toFixed(1)} cents`);
  assert.ok(maxJump <= 12, `salto máximo entre frames ${maxJump.toFixed(1)} cents`);
});

test("a stopped hand glides onto the note instead of jumping", () => {
  const tuner = new ScaleTuner();
  const stopAt = 1, target = 69.4; // +40 cents sobre La4, Do mayor
  let t10 = null, t90 = null, finalError = null;
  for (let i = 0; i < 3 * fps; i++) {
    const t = i * dt;
    const midi = t < stopAt ? target - 3 * (stopAt - t) : target;
    const error = cents(tuner.apply(toHz(midi), 0, "major", 0, dt, 1), 440);
    if (t >= stopAt) {
      const progress = (40 - error) / 40;
      if (t10 == null && progress >= 0.1) t10 = t - stopAt;
      if (t90 == null && progress >= 0.9) t90 = t - stopAt;
      finalError = error;
    }
  }
  assert.ok(Math.abs(finalError) < 5, `error final ${finalError.toFixed(1)} cents`);
  assert.ok(t90 != null && t90 <= 0.45, `90 % de la corrección en ${t90} s`);
  assert.ok(t90 - t10 >= 0.05, "la corrección no debe sonar como un salto");
});

test("full help keeps a 6 Hz vibrato and centres it on the note", () => {
  const tuner = new ScaleTuner();
  const times = [], outputs = [];
  for (let i = 0; i < 6 * fps; i++) {
    const t = i * dt;
    const input = toHz(69.2 + 0.3 * Math.sin(2 * Math.PI * 6 * t));
    const output = cents(tuner.apply(input, 0, "major", 0, dt, 1), 440);
    if (t > 2) { times.push(t); outputs.push(output); }
  }
  const mean = outputs.reduce((a, b) => a + b, 0) / outputs.length;
  let sc = 0, ss = 0, cc = 0, sy = 0, cy = 0;
  times.forEach((t, i) => {
    const w = 2 * Math.PI * 6 * t, c = Math.cos(w), s = Math.sin(w), y = outputs[i] - mean;
    sc += s * c; ss += s * s; cc += c * c; sy += s * y; cy += c * y;
  });
  const det = ss * cc - sc * sc;
  const depth = Math.hypot((sy * cc - cy * sc) / det, (cy * ss - sy * sc) / det);
  assert.ok(depth >= 24, `vibrato conservado ±${depth.toFixed(1)} cents de ±30`);
  assert.ok(Math.abs(mean) <= 5, `centro a ${mean.toFixed(1)} cents de la nota`);
});

test("0 % help is an exact identity even with a scale selected", () => {
  const tuner = new ScaleTuner();
  for (let i = 0; i < 60; i++) {
    const input = toHz(60 + i * 0.037);
    assert.equal(tuner.apply(input, 0, "major", 0, dt, 0), input);
  }
});

test("each help level is clearly different on held notes", () => {
  // Melodía en Do mayor: aterrizajes a 10–40 cents de la nota, con deriva lenta.
  let seed = 5;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const notes = [60, 62, 64, 65, 67, 69, 71, 72];
  const path = [];
  let current = 60;
  for (let k = 0; k < 12; k++) {
    const note = notes[Math.floor(rnd() * notes.length)];
    const landing = note + (rnd() < 0.5 ? -1 : 1) * (0.1 + 0.3 * rnd());
    const drift = (rnd() - 0.5) * 0.3;
    for (let i = 0; i < 4; i++) path.push({ midi: current + (landing - current) * (i + 1) / 4, note: null });
    for (let i = 0; i < 21; i++) path.push({ midi: landing + drift * i * dt, note, late: i > 10 });
    current = path[path.length - 1].midi;
  }
  const lateError = (strength) => {
    const tuner = new ScaleTuner();
    let sum = 0, n = 0;
    for (const p of path) {
      const out = 69 + 12 * Math.log2(tuner.apply(toHz(p.midi), 0, "major", 0, dt, strength) / 440);
      if (p.late) { sum += Math.abs(out - p.note) * 100; n++; }
    }
    return sum / n;
  };
  const e0 = lateError(0), e50 = lateError(0.5), e100 = lateError(1);
  assert.ok(e0 >= 20, `sin ayuda ${e0.toFixed(1)} cents`);
  assert.ok(e50 <= 0.6 * e0, `50 %: ${e50.toFixed(1)} frente a ${e0.toFixed(1)} cents`);
  assert.ok(e100 <= 2, `100 %: ${e100.toFixed(1)} cents`);
});
