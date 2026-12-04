// Latencia (A4): predicción limitada a un fotograma y latencia constante.
import test from "node:test";
import assert from "node:assert/strict";
import { ConstantLatency, contextTimeFor } from "../src/latency.js";
import { HandMapper } from "../src/mapping.js";
import { syntheticHand } from "../src/pointerInput.js";

function trace(predict, positions, fps = 30) {
  const m = new HandMapper("classic");
  m.setPitchConfig({ minHz: 130.81, maxHz: 1046.5 });
  m.setPrediction(predict);
  return positions.map((y, i) => m.process(syntheticHand(0.3, y), i / fps).yNorm);
}

test("prediction leads a moving hand and never overshoots a stop by more than one step", () => {
  // Rampa de 0,6 s y parada en seco.
  const pos = [];
  for (let i = 0; i < 60; i++) pos.push(i < 10 ? 0.8 : i < 28 ? 0.8 - (i - 10) * 0.025 : 0.35);
  const plain = trace(false, pos), pred = trace(true, pos);
  const target = 1 - 0.35;
  const reach = (arr) => arr.findIndex((v) => v >= target - 0.01);
  assert.ok(reach(pred) < reach(plain), `predicción ${reach(pred)} vs ${reach(plain)} fotogramas`);
  const step = 0.025;
  assert.ok(Math.max(...pred) <= target + step + 1e-9, "como mucho un paso de más");
  assert.ok(Math.abs(pred[pred.length - 1] - plain[plain.length - 1]) < 1e-4, "quieta = sin predicción");
  // Mano quieta con temblor: la predicción no lo amplifica más de 1 paso.
  const shaky = Array.from({ length: 90 }, (_, i) => 0.5 + 0.002 * Math.sin(i * 2.1));
  const a = trace(false, shaky).slice(30), b = trace(true, shaky).slice(30);
  const sd = (x) => Math.sqrt(x.reduce((s, v) => s + (v - x.reduce((p, q) => p + q, 0) / x.length) ** 2, 0) / x.length);
  assert.ok(sd(b) < sd(a) * 2.2, `${sd(b)} vs ${sd(a)}`);
});

test("constant latency schedules every frame at frame time + p90 delay", () => {
  const c = new ConstantLatency();
  let late = 0;
  const offsets = [];
  for (let i = 0; i < 300; i++) {
    const frameTime = i / 30;
    // Llegadas con jitter: 20 ms ± 8 ms y algún fotograma de 60 ms.
    const arrival = 0.02 + 0.008 * Math.sin(i * 1.7) + (i % 50 === 0 ? 0.04 : 0);
    const now = frameTime + arrival;
    const at = c.schedule(frameTime, now);
    assert.ok(at >= now);
    if (i > 60) {
      offsets.push(at - frameTime);
      if (at - frameTime > c.delay + 1e-9) late++;
    }
  }
  const spread = Math.max(...offsets) - Math.min(...offsets);
  assert.ok(c.delay > 0.026 && c.delay < 0.04, `retardo ${c.delay}`);
  assert.ok(late <= offsets.length * 0.1, `tarde: ${late}`);
  const onTime = offsets.filter((o) => Math.abs(o - c.delay) < 0.002).length;
  assert.ok(onTime >= offsets.length * 0.85, `constantes: ${onTime}/${offsets.length}, rango ${spread}`);
});

test("context time mapping uses getOutputTimestamp and refuses unknown clocks", () => {
  assert.equal(contextTimeFor(1000, { contextTime: 0, performanceTime: 0 }), null);
  assert.ok(Math.abs(contextTimeFor(1500, { contextTime: 2, performanceTime: 1000 }) - 2.5) < 1e-12);
});
