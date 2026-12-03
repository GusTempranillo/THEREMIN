// Ejecuta el AudioWorklet REAL (src/theremin-worklet.js) fuera del navegador.
// Simula el entorno AudioWorkletGlobalScope: sampleRate, AudioWorkletProcessor,
// registerProcessor y MessagePort. Escribe muestras float32 para analizarlas.
import { writeFileSync, mkdirSync } from "node:fs";

globalThis.sampleRate = 48000;
globalThis.AudioWorkletProcessor = class { constructor() { this.port = { onmessage: null, postMessage() {} }; } };
let Registered = null;
globalThis.registerProcessor = (name, cls) => { Registered = cls; };
await import("../../../src/theremin-worklet.js");

function render({ profile, freq, amp, seconds = 1.0, detuneLfo = null, morph = 0 }) {
  const proc = new Registered();
  proc.port.onmessage({ data: { type: "profile", profile } });
  proc.fade = 1; proc.previousProfile = profile;
  if (morph) proc.port.onmessage({ data: { type: "creativeMorph", value: morph } });
  const N = Math.round(seconds * sampleRate), B = 128;
  const outBuf = new Float32Array(N);
  const block = new Float32Array(B);
  const fArr = new Float32Array(B), dArr = new Float32Array(B);
  for (let off = 0; off < N; off += B) {
    for (let i = 0; i < B; i++) {
      fArr[i] = typeof freq === "function" ? freq((off + i) / sampleRate) : freq;
      dArr[i] = detuneLfo ? detuneLfo((off + i) / sampleRate) : 0;
    }
    proc.process([], [[block]], { frequency: fArr, detune: dArr, timbreAmplitude: [amp] });
    outBuf.set(block.subarray(0, Math.min(B, N - off)), off);
  }
  return outBuf;
}

mkdirSync("./out/wav", { recursive: true });
const notes = { C2: 65.406, C3: 130.813, C4: 261.626, A4: 440, C5: 523.251, C6: 1046.502, C7: 2093.005 };
const manifest = [];
for (const profile of ["rca", "rockmore", "scifi", "experimental"]) {
  for (const [name, f] of Object.entries(notes)) {
    for (const amp of [1.0, 0.3]) {
      const x = render({ profile, freq: f, amp, seconds: 1.0 });
      const file = `./out/wav/${profile}_${name}_a${amp}.f32`;
      writeFileSync(file, Buffer.from(x.buffer));
      manifest.push({ profile, note: name, f, amp, file });
    }
  }
}
// barrido glissando C2→C7 en 4 s (para continuidad y aliasing)
for (const profile of ["rca", "scifi"]) {
  const x = render({ profile, freq: (t) => 65.406 * Math.pow(2, 5 * t / 4), amp: 1, seconds: 4 });
  const file = `./out/wav/${profile}_sweep.f32`;
  writeFileSync(file, Buffer.from(x.buffer));
  manifest.push({ profile, note: "sweep", f: 0, amp: 1, file });
}
writeFileSync("./out/wav/manifest.json", JSON.stringify(manifest, null, 1));

// ---------------- Benchmark de CPU (presupuesto: 128 muestras = 2,667 ms a 48 kHz)
function bench(profile, f, seconds = 20) {
  const proc = new Registered();
  proc.port.onmessage({ data: { type: "profile", profile } }); proc.fade = 1; proc.previousProfile = profile;
  const B = 128, blocks = Math.round(seconds * sampleRate / B);
  const block = new Float32Array(B), fArr = new Float32Array(B).fill(f), dArr = new Float32Array(B);
  for (let i = 0; i < 200; i++) proc.process([], [[block]], { frequency: fArr, detune: dArr, timbreAmplitude: [1] });
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < blocks; i++) proc.process([], [[block]], { frequency: fArr, detune: dArr, timbreAmplitude: [1] });
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  return { profile, f, usPerBlock: +(ms * 1000 / blocks).toFixed(1), budgetPct: +(100 * (ms / blocks) / (1000 * B / sampleRate)).toFixed(2) };
}
const benches = [];
for (const [p, f] of [["rca", 65.4], ["rca", 261.6], ["rca", 1046.5], ["rockmore", 261.6], ["scifi", 261.6], ["experimental", 261.6]]) benches.push(bench(p, f));
console.table(benches);
writeFileSync("./out/bench_current.json", JSON.stringify(benches, null, 1));
console.log("renders:", manifest.length);
