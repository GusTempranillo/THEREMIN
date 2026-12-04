// Lecciones (C7), amplificador de vibrato (A8), descanso (C11) y MIDI (A9).
import test from "node:test";
import assert from "node:assert/strict";
import {
  GuidedLesson, LESSONS, LESSON_RULES, coachMessage, lessonAdvice, lessonBaseMidi, midiName, vibratoInfo,
} from "../src/lessons.js";
import { RestReminder, VibratoAmplifier } from "../src/expression.js";
import { midiSetupMessages, midiStep } from "../src/midiOut.js";
import { midiToFreq } from "../src/scale.js";

// Toca una lección: fn(t, objetivo) da el MIDI que suena en cada fotograma.
const play = (g, fn, { fps = 30, maxSeconds = 60, amplitude = 0.8 } = {}) => {
  let t = 0, last = null;
  while (!g.done && t < maxSeconds) {
    t += 1 / fps;
    last = g.update(1 / fps, { freq: midiToFreq(fn(t, g.target)), amplitude, present: true });
  }
  return { last, t };
};
const lesson = (id) => LESSONS.find((l) => l.id === id);

test("lessons fit the instrument range, centred on Do4 in the beginner range", () => {
  for (const def of LESSONS) {
    for (const [minHz, maxHz] of [[196, 783.99], [130.81, 1046.5], [261.63, 1046.5], [32.7, 2093]]) {
      const base = lessonBaseMidi(def, 0, minHz, maxHz);
      const midis = def.notes.map((o) => base + o);
      assert.ok(midiToFreq(Math.min(...midis)) >= minHz * 0.9999
        && midiToFreq(Math.max(...midis)) <= maxHz * 1.0001, `${def.id} ${minHz}-${maxHz}`);
    }
    assert.equal(lessonBaseMidi(def, 0, 196, 783.99), 60, `${def.id}: Do4 en Primeros pasos`);
    assert.ok(def.tips.length >= 2 && def.goal && def.title, `${def.id}: textos`);
  }
  assert.equal(midiName(72), "Do5");
  assert.equal(lessonBaseMidi(LESSONS[0], 9, 130.81, 1046.5) % 12, 9, "respeta la tónica");
});

test("a note advances only after being held in tune; vibrato does not count as out of tune", () => {
  const def = lesson("himno");
  const exact = new GuidedLesson(def, 60);
  const run = play(exact, (t, m) => m);
  assert.ok(exact.done);
  // Lo sostenido más lo que tarda la media de 1/6 s en cruzar cada salto.
  assert.ok(run.t >= def.notes.length * def.hold && run.t < def.notes.length * (def.hold + 0.15), `tiempo ${run.t}`);
  assert.equal(exact.result().stars, 3);
  // Vibrato de ±35 ¢ a 6 Hz: se mide el centro, así que avanza igual.
  const vib = new GuidedLesson(def, 60);
  play(vib, (t, m) => m + 0.35 * Math.sin(2 * Math.PI * 6 * t));
  assert.ok(vib.done);
  assert.equal(vib.result().stars, 3);
  // 60 ¢ bajo: nunca avanza y la guía pide subir un poco.
  const flat = new GuidedLesson(def, 60);
  const r = play(flat, (t, m) => m - 0.6, { maxSeconds: 10 });
  assert.equal(flat.index, 0);
  assert.equal(r.last.status, "low");
  assert.match(coachMessage(r.last).text, /Sube un poquito/);
  // Sin sonido: «silent», y con la mano izquierda abajo lo explica.
  const silent = new GuidedLesson(def, 60);
  const s = play(silent, (t, m) => m, { maxSeconds: 2, amplitude: 0 });
  assert.equal(s.last.status, "silent");
  assert.equal(s.last.hold, 0);
  assert.match(coachMessage(s.last, { muteReason: "volumeHand" }).text, /mano izquierda/);
  assert.match(coachMessage(s.last, { muteReason: "fist" }).text, /Abre la mano/);
});

test("guide directions, forgiving hold and hints", () => {
  const g = new GuidedLesson(lesson("primera"), 60);
  const at = (midi, seconds = 0.3) => {
    let snap;
    for (let i = 0; i < seconds * 30; i++) snap = g.update(1 / 30, { freq: midiToFreq(midi), amplitude: 1, present: true });
    return snap;
  };
  assert.equal(at(58).status, "farLow");
  assert.equal(at(59.5).status, "low");
  assert.equal(at(60.5).status, "high");
  assert.equal(at(63).status, "farHigh");
  assert.match(coachMessage(at(63)).text, /Baja la mano/);
  const holding = at(60, 0.6);
  assert.equal(holding.status, "in");
  assert.ok(holding.hold > 0.3 && holding.hold < 0.5, `progreso ${holding.hold}`);
  // Un tropiezo breve no borra lo sostenido: baja al doble de lo que sube.
  const slip = at(62, 0.1);
  assert.ok(slip.hold > 0.2, `tras tropiezo ${slip.hold}`);
  const missing = g.update(1 / 30, { freq: 0, amplitude: 0, present: false });
  assert.equal(missing.status, "nohand");
  assert.match(coachMessage(missing).text, /mano derecha/);
  assert.match(coachMessage(missing, { pointer: true }).text, /Pulsa/);
  const stuck = at(66, LESSON_RULES.hintAfterSeconds + 0.5);
  assert.ok(stuck.struggling, "pista tras buscar mucho");
});

test("results: stars, skips and advice", () => {
  const def = lesson("acorde");
  const skipped = new GuidedLesson(def, 60);
  def.notes.forEach(() => skipped.skip());
  assert.ok(skipped.done);
  const rs = skipped.result();
  assert.equal(rs.stars, 1);
  assert.equal(rs.skipped, def.notes.length);
  assert.ok(lessonAdvice(def, rs).some((a) => /Escuchar nota/.test(a)));
  // Llega siempre por arriba y tarda: 2 estrellas y consejo de bajar un pelín.
  const sharp = new GuidedLesson(def, 60);
  play(sharp, (t, m) => {
    const since = sharp.noteTime;
    return since < 2.5 ? m + 0.6 : m;
  });
  const r2 = sharp.result();
  assert.equal(r2.stars, 2);
  assert.ok(r2.tendencyCents > 25, `tendencia ${r2.tendencyCents}`);
  assert.ok(lessonAdvice(def, r2).some((a) => /un poco alto/.test(a)));
  const perfect = new GuidedLesson(def, 60);
  play(perfect, (t, m) => m);
  assert.ok(lessonAdvice(def, perfect.result()).some((a) => /Perfecto/.test(a)));
});

test("vibrato lesson waits for a real vibrato", () => {
  assert.equal(vibratoInfo([]).ok, false);
  const def = lesson("vibrato");
  const still = new GuidedLesson(def, 60);
  const r = play(still, (t, m) => m + 0.02 * Math.sin(t * 37), { maxSeconds: 5 });
  assert.equal(still.index, 0, "sin vibrato no avanza");
  assert.equal(r.last.status, "in");
  assert.match(coachMessage(r.last).text, /temblar/);
  const real = new GuidedLesson(def, 60);
  play(real, (t, m) => m + 0.25 * Math.sin(2 * Math.PI * 5.5 * t));
  assert.ok(real.done, "con vibrato de 5,5 Hz y ±25 ¢ termina");
  const wide = vibratoInfo(Array.from({ length: 20 }, (_, i) => ({ t: i / 30, midi: 60 + 1.5 * Math.sin(2 * Math.PI * 5 * i / 30) })));
  assert.equal(wide.ok, false, "±150 ¢ ya no es vibrato");
});

test("vibrato amplifier scales the 6 Hz band and leaves slow movement alone", () => {
  const amp = new VibratoAmplifier();
  const fps = 30;
  let maxIn = 0, maxOut = 0;
  for (let i = 0; i < fps * 6; i++) {
    const v = 0.1 * Math.sin(2 * Math.PI * 6 * i / fps);
    const y = amp.process(69 + v, 1 / fps, 2.5) - 69;
    if (i > fps * 2) { maxIn = Math.max(maxIn, Math.abs(v)); maxOut = Math.max(maxOut, Math.abs(y)); }
  }
  assert.ok(maxOut / maxIn > 2.1 && maxOut / maxIn < 2.7, `ganancia ${maxOut / maxIn}`);
  const slow = new VibratoAmplifier();
  let worst = 0;
  for (let i = 0; i < fps * 6; i++) {
    const m = 60 + 5 * (i / (fps * 6)); // glissando lento: 5 st en 6 s
    worst = Math.max(worst, Math.abs(slow.process(m, 1 / fps, 3) - m));
  }
  assert.ok(worst < 0.05, `deriva en glissando lento ${worst}`);
  const off = new VibratoAmplifier();
  assert.equal(off.process(61.3, 1 / 30, 1), 61.3);
});

test("rest reminder counts only playing time", () => {
  const r = new RestReminder(10);
  let fired = 0;
  for (let i = 0; i < 660; i++) if (r.update(1 / 30, i % 60 < 30 ? 0.5 : 0)) fired++;
  assert.equal(fired, 1); // 22 s de sesión, 11 s tocando
});

test("MIDI: note + bend, legato retrigger beyond ±12, note off on silence", () => {
  assert.deepEqual(midiSetupMessages()[2], [0xb0, 6, 12]);
  let { state, messages } = midiStep(null, 69.25, 0.5);
  assert.deepEqual(messages.find((m) => (m[0] & 0xf0) === 0x90), [0x90, 69, 100]);
  const bend = messages.find((m) => (m[0] & 0xf0) === 0xe0);
  assert.equal((bend[2] << 7) | bend[1], Math.round(8192 + (0.25 / 12) * 8192));
  ({ state, messages } = midiStep(state, 75, 0.5));
  assert.ok(!messages.some((m) => (m[0] & 0xf0) === 0x90), "dentro del bend: sin nueva nota");
  ({ state, messages } = midiStep(state, 83, 0.5));
  const on = messages.findIndex((m) => (m[0] & 0xf0) === 0x90);
  const off = messages.findIndex((m) => (m[0] & 0xf0) === 0x80);
  assert.ok(on >= 0 && off > on, "legato: entra la nueva y luego sale la vieja");
  ({ state, messages } = midiStep(state, 83, 0));
  assert.deepEqual(messages, [[0x80, 83, 0]]);
  assert.equal(state.note, null);
});
