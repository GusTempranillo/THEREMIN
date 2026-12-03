// Pruebas de respuesta del control de tono (mejora A1 del informe interno).
// Usan el HandMapper real con manos sintéticas y ruido determinista.
import test from "node:test";
import assert from "node:assert/strict";
import { HandMapper } from "../src/mapping.js";

const SCALE = 0.15;
function hand(palmY) {
  const landmarks = Array.from({ length: 21 }, () => ({ x: 0.5, y: palmY }));
  landmarks[0] = { x: 0.5, y: palmY + SCALE / 2 };
  landmarks[9] = { x: 0.5, y: palmY - SCALE / 2 };
  landmarks[8] = { x: 0.5 + 0.8 * SCALE, y: palmY };
  return { landmarks, palm: { x: 0.5, y: palmY } };
}

function comfortableMapper() {
  const mapper = new HandMapper("classic");
  mapper.setPitchConfig({ minHz: 130.81, maxHz: 1046.5, inputLow: 0, inputHigh: 1 });
  return mapper;
}

const cents = (hz) => 1200 * Math.log2(hz / 261.6256);

function makeGauss(seed) {
  let state = seed >>> 0;
  const rnd = () => ((state = (state * 1664525 + 1013904223) >>> 0) / 4294967296);
  return () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
}

function sineAmplitude(times, values, frequency) {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  let sc = 0, ss = 0, cc = 0, sy = 0, cy = 0;
  for (let i = 0; i < times.length; i++) {
    const w = 2 * Math.PI * frequency * times[i];
    const c = Math.cos(w), s = Math.sin(w), y = values[i] - mean;
    sc += s * c; ss += s * s; cc += c * c; sy += s * y; cy += c * y;
  }
  const det = ss * cc - sc * sc;
  return Math.hypot((sy * cc - cy * sc) / det, (cy * ss - sy * sc) / det);
}

test("a 6 Hz hand vibrato keeps at least half its depth (≥ −6 dB) at 30 fps", () => {
  const mapper = comfortableMapper();
  const fps = 30, amplitude = 0.01;
  const times = [], out = [];
  for (let i = 0; i < 8 * fps; i++) {
    const t = i / fps;
    const result = mapper.process(hand(0.5 + amplitude * Math.sin(2 * Math.PI * 6 * t)), t);
    if (t > 2) { times.push(t); out.push(cents(result.frequency)); }
  }
  const inputCents = amplitude * 3 * 1200;
  const gainDb = 20 * Math.log10(sineAmplitude(times, out, 6) / inputCents);
  assert.ok(gainDb >= -6, `vibrato a 6 Hz atenuado ${gainDb.toFixed(1)} dB`);
});

test("a one-semitone jump reaches 90 % within 70 ms at 30 fps", () => {
  const mapper = comfortableMapper();
  const fps = 30, y0 = 0.5, y1 = 0.5 - 1 / 36;
  const c0 = cents(130.81 * Math.pow(8, 1 - y0));
  const c1 = cents(130.81 * Math.pow(8, 1 - y1));
  let reached = null;
  for (let i = 0; i < 3 * fps; i++) {
    const t = i / fps;
    const result = mapper.process(hand(t >= 1 ? y1 : y0), t);
    if (t >= 1 && reached == null && (cents(result.frequency) - c0) / (c1 - c0) >= 0.9) reached = t - 1;
  }
  assert.ok(reached != null && reached <= 0.07, `90 % alcanzado en ${reached} s`);
});

test("a still hand with measured MediaPipe noise stays within 1 cent", () => {
  const mapper = comfortableMapper();
  const gauss = makeGauss(2026);
  const fps = 30, sigma = 0.0006; // ruido del detector con poca luz (informe §3.2)
  const values = [];
  for (let i = 0; i < 30 * fps; i++) {
    const t = i / fps;
    const result = mapper.process(hand(0.5 + sigma * gauss()), t);
    if (t > 1) values.push(cents(result.frequency));
  }
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const sd = Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length);
  assert.ok(sd <= 1, `temblor en reposo ${sd.toFixed(2)} cents`);
});
