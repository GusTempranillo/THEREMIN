// Worklet: glide logarítmico (B8) y voz Heterodina por arrastre de fase (B3).
import test from "node:test";
import assert from "node:assert/strict";

globalThis.sampleRate = 48000;
globalThis.AudioWorkletProcessor ??= class { constructor() { this.port = { onmessage: null }; } };
let Processor = null;
const previousRegister = globalThis.registerProcessor;
globalThis.registerProcessor = (_name, cls) => { Processor = cls; globalThis.__thereminProcessor = cls; };
const W = await import("../src/theremin-worklet.js?worklet-test");
Processor ??= globalThis.__thereminProcessor;
if (previousRegister) globalThis.registerProcessor = previousRegister;

function run(p, blocks, frequency = 220, amplitude = 1) {
  const B = 128, out = new Float32Array(blocks * B), blk = new Float32Array(B);
  const params = { frequency: new Float32Array(B).fill(frequency), detune: new Float32Array(B), timbreAmplitude: [amplitude] };
  const freqs = [];
  for (let b = 0; b < blocks; b++) {
    p.process([], [[blk]], params);
    out.set(blk, b * B);
    for (let i = 0; i < B; i++) freqs.push(p.frequencies[i]);
  }
  return { out, freqs };
}

test("glide moves in log2(f): same time up and down, exact target", () => {
  const tc = 0.02;
  const cents = (f, f0) => 1200 * Math.log2(f / f0);
  for (const [from, to] of [[220, 440], [440, 220]]) {
    const p = new Processor();
    p.port.onmessage({ data: { type: "glide", frequency: from, immediate: true } });
    run(p, 4);
    p.port.onmessage({ data: { type: "glide", frequency: to, timeConstant: tc } });
    const { freqs } = run(p, Math.ceil(0.25 * 48000 / 128));
    const atTc = freqs[Math.round(tc * 48000) - 1];
    const fraction = cents(atTc, from) / cents(to, from);
    assert.ok(Math.abs(fraction - (1 - Math.exp(-1))) < 0.01, `${from}→${to}: ${fraction}`);
    assert.ok(Math.abs(cents(freqs[freqs.length - 1], to)) < 0.01);
  }
});

test("the glide keeps moving while the voice is silent (no swoop on re-entry)", () => {
  const p = new Processor();
  p.port.onmessage({ data: { type: "glide", frequency: 220, immediate: true } });
  run(p, 4);
  p.port.onmessage({ data: { type: "glide", frequency: 660, timeConstant: 0.02 } });
  run(p, Math.ceil(0.2 * 48000 / 128), 220, 0); // 200 ms en silencio
  const { freqs } = run(p, 1, 220, 1);
  assert.ok(Math.abs(1200 * Math.log2(freqs[0] / 660)) < 1, `${freqs[0]}`);
});

test("without glide messages the AudioParam path is unchanged", () => {
  const p = new Processor();
  const { freqs } = run(p, 2, 330);
  assert.ok(freqs.every((f) => Math.abs(f - 330) < 1e-9));
  p.port.onmessage({ data: { type: "glide", frequency: 500, immediate: true } });
  assert.ok(run(p, 1, 330).freqs.every((f) => Math.abs(f - 500) < 1e-6));
  p.port.onmessage({ data: { type: "glideOff" } });
  assert.ok(run(p, 1, 330).freqs.every((f) => Math.abs(f - 330) < 1e-9));
});

test("Adler closed form satisfies dφ/dt = ω − K·sin φ with ω = √(ω_t² + K²)", () => {
  const f = 65.406, K = W.HETERODYNE_COUPLING_HZ;
  const Om = 2 * Math.PI * f, Kw = 2 * Math.PI * K, w = Math.hypot(Om, Kw);
  const h = 1e-6;
  let worst = 0;
  for (let psi = 0.01; psi < 2 * Math.PI; psi += 0.05) {
    const a = W.adlerPhase(psi, f), b = W.adlerPhase(psi + Om * h, f);
    // dφ = atan2 de la diferencia de ángulos (evita saltos de 2π)
    const dphi = Math.atan2(a.cos * b.sin - a.sin * b.cos, a.cos * b.cos + a.sin * b.sin);
    const lhs = dphi / h;
    const rhs = w - Kw * a.sin;
    worst = Math.max(worst, Math.abs(lhs - rhs) / w);
  }
  assert.ok(worst < 1e-3, `residuo relativo ${worst}`);
  // Agudos: casi uniforme (≈ seno); graves: fase muy irregular.
  const hi = W.adlerPhase(1, 2000), lo = W.adlerPhase(1, 65);
  assert.ok(Math.abs(Math.atan2(hi.sin, hi.cos) - 1) < 0.1);
  assert.ok(Math.abs(Math.atan2(lo.sin, lo.cos) - 1) > 0.3);
});

test("heterodyne voice stays in tune and is richer than RCA only in the bass", () => {
  const spectrum = (profile, f) => {
    const p = new Processor();
    p.port.onmessage({ data: { type: "profile", profile } });
    p.fade = 1;
    const { out } = run(p, 375, f);
    const x = out.subarray(12000);
    let crossings = 0;
    for (let i = 1; i < x.length; i++) if (x[i - 1] < 0 && x[i] >= 0) crossings++;
    // centroide de los 8 primeros armónicos (DFT directa en cada armónico)
    let num = 0, den = 0;
    for (let n = 1; n <= 8; n++) {
      let re = 0, im = 0;
      for (let i = 0; i < x.length; i++) {
        const ph = 2 * Math.PI * n * f * i / 48000;
        re += x[i] * Math.cos(ph); im += x[i] * Math.sin(ph);
      }
      const pw = re * re + im * im;
      num += n * pw; den += pw;
    }
    return { hz: crossings / (x.length / 48000), centroid: num / den };
  };
  const lowH = spectrum("heterodyne", 65.406), lowR = spectrum("rca", 65.406);
  const midH = spectrum("heterodyne", 523.25), midR = spectrum("rca", 523.25);
  assert.ok(Math.abs(lowH.hz - 65.406) < 0.7, `afinación ${lowH.hz}`);
  assert.ok(Math.abs(midH.hz - 523.25) < 1.5);
  assert.ok(lowH.centroid > lowR.centroid + 0.1, `grave ${lowH.centroid} vs ${lowR.centroid}`);
  assert.ok(Math.abs(midH.centroid - midR.centroid) < 0.15, `medio ${midH.centroid} vs ${midR.centroid}`);
});
