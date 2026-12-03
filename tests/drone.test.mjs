// Tono de referencia (mejora C8 del informe interno).
import test from "node:test";
import assert from "node:assert/strict";
import { droneFrequencies } from "../src/audioEngine.js";

test("reference drone plays the tonic in octave 3 and its fifth", () => {
  const c = droneFrequencies(0);
  assert.ok(Math.abs(c.root - 130.81) < 0.01);
  assert.ok(Math.abs(c.fifth - 196.0) < 0.01);
  const a = droneFrequencies(9);
  assert.ok(Math.abs(a.root - 220) < 1e-9);
  assert.equal(droneFrequencies(12).root, droneFrequencies(0).root);
});
