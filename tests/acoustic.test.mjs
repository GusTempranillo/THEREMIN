// Regresión acústica (mejora D2 del informe interno): umbrales medidos en el
// laboratorio convertidos en tests, para que ningún cambio vuelva a ensuciar
// el espectro, desequilibrar los presets o disparar el coste del Worklet.
import test from "node:test";
import assert from "node:assert/strict";

globalThis.sampleRate = 48000;
globalThis.AudioWorkletProcessor ??= class { constructor() { this.port = { onmessage: null }; } };
let Processor = globalThis.__thereminProcessor ?? null;
const previous = globalThis.registerProcessor;
globalThis.registerProcessor = (_n, cls) => { Processor = cls; globalThis.__thereminProcessor = cls; };
await import("../src/theremin-worklet.js?acoustic");
Processor ??= globalThis.__thereminProcessor;
if (previous) globalThis.registerProcessor = previous;

function render(profile, f, seconds = 0.75, amplitude = 1) {
  const p = new Processor();
  p.port.onmessage({ data: { type: "profile", profile } });
  p.fade = 1;
  const B = 128, n = Math.ceil(seconds * 48000 / B) * B, out = new Float32Array(n), blk = new Float32Array(B);
  const params = { frequency: new Float32Array(B).fill(f), detune: new Float32Array(B), timbreAmplitude: [amplitude] };
  for (let o = 0; o < n; o += B) { p.process([], [[blk]], params); out.set(blk, o); }
  return out;
}

// FFT radix-2 in situ (re, im).
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ar = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci;
        const ai = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k + len / 2] = re[i + k] - ar; im[i + k + len / 2] = im[i + k] - ai;
        re[i + k] += ar; im[i + k] += ai;
        [cr, ci] = [cr * wr - ci * wi, cr * wi + ci * wr];
      }
    }
  }
}

// Energía fuera de los armónicos (aliasing + ruido) respecto al total, en dB.
function inharmonicDb(x, f) {
  const N = 32768, re = new Float64Array(N), im = new Float64Array(N);
  const start = x.length - N;
  // Ventana Blackman-Harris de 4 términos (lóbulos laterales a −92 dB): la
  // fuga de la ventana no se confunde con aliasing.
  for (let i = 0; i < N; i++) {
    const w = 2 * Math.PI * i / (N - 1);
    re[i] = x[start + i] * (0.35875 - 0.48829 * Math.cos(w) + 0.14128 * Math.cos(2 * w) - 0.01168 * Math.cos(3 * w));
  }
  fft(re, im);
  const df = 48000 / N;
  let total = 0, outside = 0;
  for (let k = 1; k < N / 2; k++) {
    const p = re[k] * re[k] + im[k] * im[k];
    total += p;
    const h = (k * df) / f;
    if (Math.abs(h - Math.round(h)) * f > 8 * df || Math.round(h) < 1) outside += p;
  }
  return 10 * Math.log10(outside / total);
}

const rms = (x) => 20 * Math.log10(Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length));

test("no profile aliases above −60 dB in the top register", () => {
  for (const profile of ["rca", "rockmore", "heterodyne", "scifi"]) {
    for (const f of [1046.5, 2093.0, 3520.0]) {
      const db = inharmonicDb(render(profile, f), f);
      assert.ok(db < -60, `${profile} a ${f} Hz: ${db.toFixed(1)} dB`);
    }
  }
});

test("all voices sit within ±3 dB of RCA at Do4 (no preset jumps out)", () => {
  const ref = rms(render("rca", 261.63).subarray(4800));
  for (const profile of ["rockmore", "heterodyne", "scifi", "experimental"]) {
    const level = rms(render(profile, 261.63).subarray(4800));
    assert.ok(Math.abs(level - ref) < 3, `${profile}: ${(level - ref).toFixed(1)} dB`);
  }
});

test("the Worklet renders 10 s of audio well under real time", () => {
  for (const profile of ["rca", "heterodyne"]) {
    const t0 = performance.now();
    render(profile, 220, 10);
    const ms = performance.now() - t0;
    assert.ok(ms < 2500, `${profile}: ${ms.toFixed(0)} ms para 10 s`);
  }
});
