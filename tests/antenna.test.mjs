// Antena virtual (A5) y entrada sin cámara (C9).
import test from "node:test";
import assert from "node:assert/strict";
import { HandMapper, pitchNormFromPosition, positionFromPitchNorm } from "../src/mapping.js";
import { frequencyToImagePos, gridLines } from "../src/overlay.js";
import { PointerInput, syntheticHand } from "../src/pointerInput.js";

test("antenna: closer to the rod is higher; linearity 1 spreads octaves evenly", () => {
  const m = new HandMapper("classic");
  m.setPitchConfig({ minHz: 130.81, maxHz: 1046.5 });
  m.setAxis("horizontal", { linearity: 1 });
  const g = m.geometry();
  const f = (x) => { m.reset(); return m.process(syntheticHand(x, 0.5), 1).frequency; };
  assert.ok(Math.abs(f(g.rodX) - 1046.5) < 0.01);
  assert.ok(Math.abs(f(g.rodX + g.span) - 130.81) < 0.01);
  assert.ok(Math.abs(f(g.rodX + g.span / 2) - Math.sqrt(130.81 * 1046.5)) < 0.05);
  // Fuera de la zona se queda en los extremos, y la vertical no influye.
  assert.ok(Math.abs(f(0.95) - 130.81) < 0.01);
  m.reset();
  assert.ok(Math.abs(m.process(syntheticHand(g.rodX, 0.1), 2).frequency - 1046.5) < 0.01);
});

test("antenna linearity 0 compresses notes near the rod like a real theremin", () => {
  const g = { axis: "horizontal", rodX: 0.05, span: 0.5, linearity: 0, inputLow: 0, inputHigh: 1 };
  const near = pitchNormFromPosition(g, { x: 0.05 }) - pitchNormFromPosition(g, { x: 0.1 });
  const far = pitchNormFromPosition(g, { x: 0.5 }) - pitchNormFromPosition(g, { x: 0.55 });
  assert.ok(near > far * 5, `near ${near} far ${far}`);
  for (const lin of [0, 0.5, 1]) {
    for (const pn of [0, 0.2, 0.5, 0.9, 1]) {
      const pos = positionFromPitchNorm({ ...g, linearity: lin }, pn);
      assert.ok(Math.abs(pitchNormFromPosition({ ...g, linearity: lin }, pos) - pn) < 1e-9);
    }
  }
});

test("grid and trail positions follow the antenna axis", () => {
  const g = { axis: "horizontal", rodX: 0.05, span: 0.5, linearity: 1, minFrequency: 130.81, maxFrequency: 1046.5, inputLow: 0, inputHigh: 1 };
  assert.ok(Math.abs(frequencyToImagePos(1046.5, g) - 0.05) < 1e-6);
  assert.ok(Math.abs(frequencyToImagePos(130.81, g) - 0.55) < 1e-6);
  const lines = gridLines(g, "free", 0, 960);
  assert.deepEqual(lines.map((l) => l.name), ["Do3", "Do4", "Do5", "Do6"]);
  for (let i = 1; i < lines.length; i++) assert.ok(lines[i].pos < lines[i - 1].pos);
});

test("pointer input: semitone steps on both axes and silence when released", () => {
  const vertical = new HandMapper("classic");
  vertical.setPitchConfig({ minHz: 130.81, maxHz: 1046.5, inputLow: 0.1, inputHigh: 0.9 });
  const horizontal = new HandMapper("classic");
  horizontal.setPitchConfig({ minHz: 130.81, maxHz: 1046.5 });
  horizontal.setAxis("horizontal");
  for (const mapper of [vertical, horizontal]) {
    const p = new PointerInput({ getBoundingClientRect: () => ({}) }, {
      getPitchGeometry: () => mapper.geometry(),
      getVolumeCalibration: () => ({ silent: 0.2, loud: 0.8 }),
    });
    p.x = 0.3; p.y = 0.5;
    const freq = () => { mapper.reset(); return mapper.process(p.frame("classic").right, 1).frequency; };
    const before = freq();
    p.stepSemitones(1);
    const after = freq();
    assert.ok(Math.abs(1200 * Math.log2(after / before) - 100) < 0.5, `${mapper.axis}: ${after / before}`);
  }
  const p = new PointerInput({}, { getVolumeCalibration: () => ({ silent: 0.2, loud: 0.8 }) });
  const silentFrame = p.frame("classic");
  assert.ok(Math.abs((1 - silentFrame.left.palm.y) - 0.2) < 1e-9, "suelto = altura de silencio");
  p.keyHeld = true;
  const playing = p.frame("classic");
  assert.ok((1 - playing.left.palm.y) > 0.6);
  assert.equal(p.frame("duo").left, null);
  // La mano sintética no es un puño y su pinza da el volumen pedido.
  const m = new HandMapper("right");
  const r = m.process(syntheticHand(0.3, 0.5, 0.8), 1);
  assert.equal(r.fist, false);
  assert.ok(Math.abs(r.volume - 0.8) < 0.01, `pinza ${r.volume}`);
});
