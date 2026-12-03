// Afinador visible (mejora C1 del informe interno): forma + texto, no solo color.
import test from "node:test";
import assert from "node:assert/strict";
import { tunerReading } from "../src/ui.js";

test("tuner marks in-tune, flat and sharp notes with symbol and cents", () => {
  const a4 = tunerReading(440);
  assert.equal(a4.inTune, true);
  assert.equal(a4.text, "✓ ±0 ¢");
  const sharp = tunerReading(440 * Math.pow(2, 20 / 1200));
  assert.equal(sharp.inTune, false);
  assert.equal(sharp.text, "♯ +20 ¢");
  const flat = tunerReading(440 * Math.pow(2, -12 / 1200));
  assert.equal(flat.text, "♭ −12 ¢");
  assert.ok(Math.abs(flat.needlePercent - 38) < 1e-6);
});

test("tuner needle stays inside its scale and ignores invalid input", () => {
  for (let c = -60; c <= 60; c += 5) {
    const reading = tunerReading(261.63 * Math.pow(2, c / 1200));
    assert.ok(reading.needlePercent >= 0 && reading.needlePercent <= 100);
  }
  assert.equal(tunerReading(0), null);
  assert.equal(tunerReading(Number.NaN), null);
});
