import test from "node:test";
import assert from "node:assert/strict";
import { sampleRockmore } from "../src/rockmoreSpectrum.js";

const sampleRate = 48000;
let Processor;
globalThis.sampleRate = sampleRate;
globalThis.AudioWorkletProcessor = class { port = {}; };
globalThis.registerProcessor = (_name, processor) => { Processor = processor; };
await import("../src/theremin-worklet.js");

function renderBlock(processor, frequency, amplitude = 0.8) {
  const filtered = new Float32Array(128);
  const direct = new Float32Array(128);
  processor.process([], [[filtered], [direct]], {
    frequency: [frequency], detune: [0], timbreAmplitude: [amplitude],
  });
  return { filtered, direct };
}

test("Classic RCA keeps its original Worklet output across registers", () => {
  // Captured at 48 kHz from the original RCA processor before changing Rockmore.
  const baseline = [
    [110, [0.012089457, 0.086364523, 0.331791282, 0.978030562, 0.367852002]],
    [440, [0.027926395, 0.239588872, 0.470188171, -0.218332142, 0.696926832]],
    [1760, [0.127569571, 0.546528757, 0.513306916, 0.458226740, -0.527544856]],
  ];
  for (const [frequency, expected] of baseline) {
    const { filtered, direct } = renderBlock(new Processor(), frequency);
    [0, 7, 31, 63, 127].forEach((index, i) => {
      assert.ok(Math.abs(filtered[index] - expected[i]) < 1e-7);
    });
    assert.ok(direct.every((sample) => sample === 0));
  }
});

test("Rockmore fades into the direct output and silences both outputs", () => {
  const voice = new Processor();
  voice.port.onmessage({ data: { type: "profile", profile: "rockmore" } });
  const transitioning = renderBlock(voice, 440);
  assert.ok(transitioning.filtered.some(Boolean) && transitioning.direct.some(Boolean));
  for (let block = 0; block < 19; block++) renderBlock(voice, 440);

  const steady = renderBlock(voice, 440);
  assert.ok(steady.filtered.every((sample) => sample === 0));
  assert.equal(steady.direct.at(-1), Math.fround(sampleRockmore(voice.phase, 440, sampleRate)));

  const silent = renderBlock(voice, 440, 0);
  assert.ok(silent.filtered.every((sample) => sample === 0));
  assert.ok(silent.direct.every((sample) => sample === 0));
});
