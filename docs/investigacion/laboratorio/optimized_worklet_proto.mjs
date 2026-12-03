// Prototipo de optimización del _pulse del Worklet: mismos parámetros, pero
// (1) coeficientes armónicos calculados una vez por bloque de 128 muestras y
// (2) sin(nθ) por la recurrencia de Chebyshev: s_n = 2cosθ·s_{n-1} − s_{n−2}.
// Se compara contra el Worklet real en precisión (SNR) y velocidad.
globalThis.sampleRate = 48000;
globalThis.AudioWorkletProcessor = class { constructor() { this.port = { onmessage: null, postMessage() {} }; } };
let Orig = null; globalThis.registerProcessor = (n, c) => { Orig = c; };
await import("../../../src/theremin-worklet.js");

class Fast {
  constructor(profile) { this.phase = 0; this.profile = profile; this.coef = new Float64Array(24); }
  _coefs(frequency, amplitude) {
    const p = this.profile;
    let duty, richness, maxH;
    if (p === "rca" || p === "rockmore") {
      const octave = Math.max(0, Math.log2(frequency / 65.41));
      const base = p === "rockmore" ? 0.82 : 1;
      richness = Math.max(0.04, base * (1 - octave / 5.4)) * (0.72 + amplitude * 0.28);
      duty = p === "rockmore" ? 0.36 : 0.29 + Math.min(0.18, octave * 0.035);
      maxH = p === "rockmore" ? 14 : 16;
    } else { duty = 0.31; richness = 0.92; maxH = 20; }
    const safeNyquist = sampleRate * 0.46; let H = 1;
    this.coef[1] = 1;
    for (let n = 2; n <= maxH; n++) {
      const margin = safeNyquist / (frequency * n);
      if (margin <= 1) break;
      const x = Math.min(1, Math.max(0, (margin - 1) / 0.18));
      this.coef[n] = Math.sin(Math.PI * n * duty) / (n * Math.sin(Math.PI * duty)) * richness
        * Math.exp(-Math.pow(n / 18, 1.4)) * x * x * (3 - 2 * x);
      H = n;
    }
    this.H = H;
  }
  process(out, freqs, detunes, amplitude) {
    // coeficientes con la frecuencia media del bloque
    let fm = 0; for (let i = 0; i < out.length; i++) fm += freqs[i]; fm /= out.length;
    this._coefs(Math.min(5000, fm), amplitude);
    const c = this.coef, H = this.H, TWO_PI = 2 * Math.PI;
    for (let i = 0; i < out.length; i++) {
      const f = Math.min(5000, freqs[i] * Math.pow(2, detunes[i] / 1200));
      this.phase += TWO_PI * f / sampleRate; if (this.phase >= TWO_PI) this.phase -= TWO_PI;
      const s1 = Math.sin(this.phase), k = 2 * Math.cos(this.phase);
      let sPrev = 0, sCur = s1, v = s1;
      for (let n = 2; n <= H; n++) { const sNext = k * sCur - sPrev; sPrev = sCur; sCur = sNext; v += c[n] * sCur; }
      out[i] = v * 0.58;
    }
  }
}

function runOrig(profile, freqFn, N) {
  const p = new Orig(); p.port.onmessage({ data: { type: "profile", profile } }); p.fade = 1; p.previousProfile = profile;
  const B = 128, out = new Float32Array(N), blk = new Float32Array(B), fa = new Float32Array(B), da = new Float32Array(B);
  for (let o = 0; o < N; o += B) { for (let i = 0; i < B; i++) fa[i] = freqFn((o + i) / sampleRate); p.process([], [[blk]], { frequency: fa, detune: da, timbreAmplitude: [1] }); out.set(blk.subarray(0, Math.min(B, N - o)), o); }
  return out;
}
function runFast(profile, freqFn, N) {
  const p = new Fast(profile);
  const B = 128, out = new Float32Array(N), blk = new Float32Array(B), fa = new Float32Array(B), da = new Float32Array(B);
  for (let o = 0; o < N; o += B) { for (let i = 0; i < B; i++) fa[i] = freqFn((o + i) / sampleRate); p.process(blk, fa, da, 1); out.set(blk.subarray(0, Math.min(B, N - o)), o); }
  return out;
}
const snr = (a, b) => { let s = 0, e = 0; for (let i = 0; i < a.length; i++) { s += a[i] * a[i]; e += (a[i] - b[i]) ** 2; } return 10 * Math.log10(s / e); };

const results = [];
for (const profile of ["rca", "rockmore", "scifi"]) {
  for (const [label, fn] of [["C4 fija", () => 261.63], ["barrido C2→C7 4 s", (t) => 65.41 * Math.pow(2, 5 * t / 4)], ["vibrato 6 Hz ±50 c", (t) => 440 * Math.pow(2, 0.5 / 12 * Math.sin(2 * Math.PI * 6 * t))]]) {
    const N = 48000 * 4;
    const a = runOrig(profile, fn, N), b = runFast(profile, fn, N);
    const t0 = process.hrtime.bigint(); runOrig(profile, fn, N); const t1 = process.hrtime.bigint(); runFast(profile, fn, N); const t2 = process.hrtime.bigint();
    const blocks = N / 128;
    results.push({ profile, caso: label, SNR_dB: +snr(a, b).toFixed(1),
      original_us_bloque: +(Number(t1 - t0) / 1000 / blocks).toFixed(1), optimizado_us_bloque: +(Number(t2 - t1) / 1000 / blocks).toFixed(1),
      aceleracion: +(Number(t1 - t0) / Number(t2 - t1)).toFixed(1) });
  }
}
console.table(results);
import { writeFileSync } from "node:fs";
writeFileSync("./out/bench_optimized.json", JSON.stringify(results, null, 1));
