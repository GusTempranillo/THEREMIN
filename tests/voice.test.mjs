// Motor de respaldo (OscillatorNode + PeriodicWave): el nivel no debe ondular
// entre registros (mejora B6 del informe interno).
import test from "node:test";
import assert from "node:assert/strict";
import { normalizedRcaAnchorCoefficients, rcaCrossfadeWeights } from "../src/thereminVoice.js";

function mixedStats(anchors, hz, points = 1024) {
  const { lower, upper, lowerWeight, upperWeight } = rcaCrossfadeWeights(hz);
  let energy = 0, peak = 0;
  for (let i = 0; i < points; i++) {
    const phase = (2 * Math.PI * i) / points;
    let value = 0;
    for (let n = 1; n < anchors[lower].length; n++) {
      value += (lowerWeight * anchors[lower][n] + upperWeight * anchors[upper][n]) * Math.sin(n * phase);
    }
    energy += value * value;
    peak = Math.max(peak, Math.abs(value));
  }
  return { rmsDb: 10 * Math.log10(energy / points), peak };
}

test("fallback RCA level stays within 1 dB from Do1 to Do7 and never clips", () => {
  const anchors = normalizedRcaAnchorCoefficients();
  const levels = [];
  for (let midi = 24; midi <= 96; midi += 0.5) {
    const { rmsDb, peak } = mixedStats(anchors, 440 * Math.pow(2, (midi - 69) / 12));
    levels.push(rmsDb);
    assert.ok(peak <= 1.0001, `pico ${peak.toFixed(3)} en MIDI ${midi}`);
  }
  const ripple = Math.max(...levels) - Math.min(...levels);
  assert.ok(ripple <= 1, `rizado de nivel ${ripple.toFixed(2)} dB`);
});

test("fallback crossfade weights are linear and complementary", () => {
  for (const hz of [40, 98, 200, 440, 700, 1500]) {
    const { lowerWeight, upperWeight } = rcaCrossfadeWeights(hz);
    assert.ok(Math.abs(lowerWeight + upperWeight - 1) < 1e-12);
  }
});

test("AudioWorklet renders finite, bounded audio for every profile and stays silent at zero volume", async () => {
  globalThis.sampleRate = 48000;
  globalThis.AudioWorkletProcessor = class { constructor() { this.port = { onmessage: null }; } };
  globalThis.registerProcessor = (_name, cls) => { globalThis.__thereminProcessor = cls; };
  await import("../src/theremin-worklet.js");
  const Processor = globalThis.__thereminProcessor;
  for (const profile of ["rca", "rockmore", "scifi", "experimental"]) {
    for (const [hz, amplitude] of [[32.7, 1], [440, 0.5], [2093, 1], [440, 0]]) {
      const processor = new Processor();
      processor.port.onmessage({ data: { type: "profile", profile } });
      processor.fade = 1;
      const block = new Float32Array(128);
      let peak = 0;
      for (let b = 0; b < 40; b++) {
        processor.process([], [[block]], {
          frequency: new Float32Array(128).fill(hz), detune: new Float32Array(128), timbreAmplitude: [amplitude],
        });
        for (const value of block) {
          assert.ok(Number.isFinite(value));
          peak = Math.max(peak, Math.abs(value));
        }
      }
      if (amplitude === 0) assert.equal(peak, 0, `${profile} no está en silencio`);
      else assert.ok(peak > 0.1 && peak < 1.6, `${profile} ${hz} Hz pico ${peak.toFixed(2)}`);
    }
  }
});

// --- Timbre histórico (mejoras B1–B2) -------------------------------------------
import { historicalHarmonics } from "../src/thereminVoice.js";
import { SOUND_PRESETS } from "../src/config.js";

function centroid(imag) {
  let num = 0, den = 0;
  for (let n = 1; n < imag.length; n++) { num += n * imag[n] ** 2; den += imag[n] ** 2; }
  return num / den;
}
const db = (value) => 20 * Math.log10(Math.abs(value));

test("RCA voice at Do4 meets the spectral targets of the report", () => {
  const h = historicalHarmonics(261.63, SOUND_PRESETS.rca.timbre, 1);
  assert.ok(db(h[2]) <= -3 && db(h[2]) >= -11, `H2 ${db(h[2]).toFixed(1)} dB`);
  assert.ok(db(h[3]) <= -10 && db(h[3]) >= -18, `H3 ${db(h[3]).toFixed(1)} dB`);
});

test("historical voice gets purer with pitch and darker with lower volume", () => {
  const timbre = SOUND_PRESETS.rca.timbre;
  const centroids = [65.41, 130.81, 261.63, 523.25, 1046.5].map((hz) => centroid(historicalHarmonics(hz, timbre, 1)));
  for (let i = 1; i < centroids.length; i++) assert.ok(centroids[i] < centroids[i - 1]);
  const loud = centroid(historicalHarmonics(261.63, timbre, 1));
  const soft = centroid(historicalHarmonics(261.63, timbre, 0.3));
  assert.ok(loud - soft >= 0.25, `diferencia de centroide ${(loud - soft).toFixed(2)}`);
});

test("worklet and fallback share the same historical timbre", async () => {
  globalThis.sampleRate = 48000;
  globalThis.AudioWorkletProcessor = class { constructor() { this.port = { onmessage: null }; } };
  globalThis.registerProcessor = (_name, cls) => { globalThis.__thereminProcessor = cls; };
  const worklet = await import("../src/theremin-worklet.js");
  const Processor = globalThis.__thereminProcessor;
  for (const key of ["rca", "rockmore"]) {
    assert.deepEqual(worklet.HISTORICAL_TIMBRE[key], SOUND_PRESETS[key].timbre);
  }
  const processor = new Processor();
  for (const [hz, amplitude] of [[130.81, 1], [261.63, 0.4], [523.25, 0.8]]) {
    const timbre = SOUND_PRESETS.rockmore.timbre;
    processor.shape = timbre.shape;
    processor.brightness = timbre.brightness;
    const target = new Float64Array(21);
    const top = processor._profileCoefficients("rockmore", target, hz, amplitude);
    const fallback = historicalHarmonics(hz, timbre, amplitude);
    for (let n = 1; n <= Math.min(top, 10); n++) {
      assert.ok(Math.abs(target[n] - fallback[n]) < 1e-6, `armónico ${n} a ${hz} Hz`);
    }
  }
});

test("Brillo and Forma have an audible range at Do3 and Do4", () => {
  for (const hz of [130.81, 261.63]) {
    const dark = centroid(historicalHarmonics(hz, { shape: 0.37, brightness: 0 }));
    const bright = centroid(historicalHarmonics(hz, { shape: 0.37, brightness: 1 }));
    const nasal = centroid(historicalHarmonics(hz, { shape: 0, brightness: 0.55 }));
    const hollow = centroid(historicalHarmonics(hz, { shape: 1, brightness: 0.55 }));
    assert.ok(bright - dark >= 0.4, `Brillo ${dark.toFixed(2)}→${bright.toFixed(2)} a ${hz} Hz`);
    assert.ok(nasal - hollow >= 0.5, `Forma ${nasal.toFixed(2)}→${hollow.toFixed(2)} a ${hz} Hz`);
  }
});
