// Teclados de los laterales: cada nota del rango tiene su tecla y su altura
// cae dentro de ella (con la misma calibración que el mapeo).
import test from "node:test";
import assert from "node:assert/strict";
import { midiToImageY, pianoKeys } from "../src/keyboard.js";
import { PITCH_RANGE } from "../src/config.js";

const geom = (range, inputLow = 0, inputHigh = 1) => ({
  minFrequency: range.fBase, maxFrequency: range.fBase * 2 ** range.octaves, inputLow, inputHigh,
});

test("Duo right hand: C4–C6 has 15 white and 10 black keys", () => {
  const keys = pianoKeys(geom(PITCH_RANGE.right));
  assert.equal(keys.white.length, 15);
  assert.equal(keys.black.length, 10);
  assert.deepEqual(keys.white.filter((k) => k.c).map((k) => k.midi), [60, 72, 84]);
});

test("every note sits inside its key, also with a calibration", () => {
  for (const g of [geom(PITCH_RANGE.left), geom({ fBase: 130.81, octaves: 3 }, 0.2, 0.85)]) {
    const { white, black } = pianoKeys(g);
    for (const key of [...white, ...black]) {
      const y = midiToImageY(key.midi, g);
      assert.ok(y > key.from && y < key.to, `nota ${key.midi}`);
    }
    // Agudo arriba: el Do más agudo queda por encima del más grave.
    const cs = white.filter((k) => k.c);
    assert.ok(cs.at(-1).from < cs[0].from);
  }
});

test("no keys without a valid range", () => {
  assert.deepEqual(pianoKeys(null), { white: [], black: [] });
  assert.deepEqual(pianoKeys({ minFrequency: 200, maxFrequency: 100 }), { white: [], black: [] });
});
