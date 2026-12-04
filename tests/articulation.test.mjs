// Articulación (A6) y modo altavoces pequeños (B5).
import test from "node:test";
import assert from "node:assert/strict";
import { FIST, HandMapper, fingerExtension, shapeVolume, volumeCurveExponent } from "../src/mapping.js";
import { smallSpeakerExciterAmount, smallSpeakerTiltDb } from "../src/thereminVoice.js";

// Landmarks reales de MediaPipe 0.10 sobre las imágenes de ejemplo de Google.
const L = {"fist":[[0.477,0.661],[0.613,0.558],[0.711,0.432],[0.684,0.32],[0.559,0.321],[0.608,0.307],[0.629,0.214],[0.624,0.329],[0.608,0.368],[0.516,0.322],[0.529,0.248],[0.548,0.381],[0.544,0.388],[0.432,0.349],[0.449,0.276],[0.477,0.396],[0.468,0.408],[0.348,0.378],[0.386,0.328],[0.411,0.397],[0.394,0.411]],"pointing_up":[[0.479,0.743],[0.54,0.662],[0.577,0.561],[0.526,0.502],[0.443,0.495],[0.473,0.439],[0.48,0.329],[0.484,0.259],[0.474,0.196],[0.391,0.472],[0.418,0.422],[0.458,0.523],[0.451,0.555],[0.331,0.518],[0.357,0.487],[0.408,0.574],[0.4,0.593],[0.278,0.574],[0.309,0.539],[0.355,0.592],[0.349,0.611]],"victory":[[0.516,0.804],[0.606,0.711],[0.628,0.588],[0.527,0.521],[0.424,0.499],[0.561,0.449],[0.577,0.323],[0.58,0.242],[0.583,0.169],[0.47,0.46],[0.444,0.317],[0.427,0.223],[0.407,0.143],[0.395,0.506],[0.362,0.439],[0.415,0.527],[0.449,0.594],[0.332,0.573],[0.309,0.504],[0.356,0.558],[0.393,0.612]]};
const hand = (name) => {
  const landmarks = L[name].map(([x, y]) => ({ x, y }));
  const palm = landmarks[9];
  return { landmarks, palm };
};

test("fist is detected on a real fist and not on open or pointing hands", () => {
  assert.ok(fingerExtension(hand("fist").landmarks) < FIST.closeBelow);
  assert.ok(fingerExtension(hand("pointing_up").landmarks) > FIST.openAbove);
  assert.ok(fingerExtension(hand("victory").landmarks) > FIST.openAbove);
  const m = new HandMapper("left");
  assert.equal(m.process(hand("pointing_up"), 0).fist, false);
  assert.equal(m.process(hand("fist"), 0.033).fist, true);
  assert.equal(m.process(hand("victory"), 0.066).fist, false);
  m.reset();
  assert.equal(m.fist, false);
});

test("fist detection has hysteresis between close and open thresholds", () => {
  const m = new HandMapper("left");
  const scaled = (k) => {
    const base = hand("fist");
    const w = base.landmarks[0];
    // Estira solo las puntas hacia fuera (factor k sobre su distancia a la muñeca).
    const landmarks = base.landmarks.map((p, i) => ([8, 12, 16, 20].includes(i)
      ? { x: w.x + (p.x - w.x) * k, y: w.y + (p.y - w.y) * k } : p));
    return { landmarks, palm: base.palm };
  };
  assert.equal(m.process(scaled(1), 0).fist, true);
  assert.equal(m.process(scaled(1.35), 0.03).fist, true, "entre umbrales sigue cerrado");
  assert.equal(m.process(scaled(1.7), 0.06).fist, false);
  assert.equal(m.process(scaled(1.35), 0.09).fist, false, "entre umbrales sigue abierto");
});

test("volume curve: 0 soft, 0.5 linear, 1 fast, always monotonic in [0,1]", () => {
  assert.equal(volumeCurveExponent(0.5), 1);
  assert.equal(volumeCurveExponent(0), 2);
  assert.equal(volumeCurveExponent(1), 0.5);
  assert.equal(shapeVolume(0.5, 0.5), 0.5);
  assert.equal(shapeVolume(0.5, 0), 0.25);
  assert.ok(Math.abs(shapeVolume(0.25, 1) - 0.5) < 1e-12);
  for (const c of [0, 0.3, 0.5, 0.8, 1]) {
    assert.equal(shapeVolume(0, c), 0);
    assert.equal(shapeVolume(1, c), 1);
    let prev = 0;
    for (let v = 0; v <= 1; v += 0.05) {
      const y = shapeVolume(v, c);
      assert.ok(y >= prev - 1e-12);
      prev = y;
    }
  }
  assert.equal(shapeVolume(2, 0.5), 1);
  assert.equal(shapeVolume(Number.NaN, Number.NaN), 0);
});

test("small-speakers mode excites only the bass and never boosts", () => {
  assert.equal(smallSpeakerExciterAmount(65.4), 1);
  assert.equal(smallSpeakerExciterAmount(130.8), 1);
  assert.ok(smallSpeakerExciterAmount(190) > 0 && smallSpeakerExciterAmount(190) < 1);
  assert.equal(smallSpeakerExciterAmount(261.6), 0);
  assert.equal(smallSpeakerTiltDb(65.4), 0);
  assert.ok(smallSpeakerTiltDb(523.3) < -1 && smallSpeakerTiltDb(523.3) > -2);
  assert.equal(smallSpeakerTiltDb(5000), -3);
  for (let f = 30; f < 4000; f *= 1.1) assert.ok(smallSpeakerTiltDb(f) <= 0);
});
