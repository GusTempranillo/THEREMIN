import test from "node:test";
import assert from "node:assert/strict";
import {
  GuidedLesson, LESSONS, LESSON_RULES, coachMessage, frequencyToImagePosition, lessonAdvice, lessonBaseMidi,
  midiName, pick, vibratoInfo,
} from "../src/lessons.js";
import { freqToMidi, midiToFreq } from "../src/scale.js";
import { PITCH_RANGE } from "../src/config.js";

const rightRange = () => {
  const r = PITCH_RANGE.right;
  return [r.fBase, r.fBase * 2 ** r.octaves];
};

test("every lesson fits the right hand range of Duo and of the classic profiles", () => {
  for (const [minHz, maxHz] of [rightRange(), [130.81, 1046.5], [32.7, 2093]]) {
    for (const lesson of LESSONS) {
      for (let tonic = 0; tonic < 12; tonic++) {
        const base = lessonBaseMidi(lesson, tonic, minHz, maxHz);
        const notes = lesson.notes.map((n) => base + n);
        assert.ok(Math.min(...notes) >= freqToMidi(minHz) - 1e-9, `${lesson.id} baja de ${minHz}`);
        assert.ok(Math.max(...notes) <= freqToMidi(maxHz) + 1e-9, `${lesson.id} sube de ${maxHz}`);
        const degree = (((base - tonic) % 12) + 12) % 12;
        if (lesson.glide) assert.ok([0, 2, 4, 5, 7, 9, 11].includes(degree), "glissando en una nota de la escala");
        else assert.equal(degree, 0);
      }
    }
  }
});

test("a note advances only after being held in tune; a silence does not count", () => {
  const lesson = new GuidedLesson(LESSONS[0], 72);
  const dt = 1 / 30;
  const target = midiToFreq(72);
  // Desafinado (60 cents alto): no avanza.
  for (let i = 0; i < 90; i++) lesson.update(dt, { freq: target * 2 ** (60 / 1200), amplitude: 0.8 });
  assert.equal(lesson.index, 0);
  // Afinado pero callado: no avanza.
  for (let i = 0; i < 90; i++) lesson.update(dt, { freq: target, amplitude: 0 });
  assert.equal(lesson.index, 0);
  // Afinado y sonando 1,5 s: avanza.
  let snap;
  for (let i = 0; i < 50; i++) snap = lesson.update(dt, { freq: target, amplitude: 0.8 });
  assert.equal(lesson.index, 1);
  assert.equal(snap.target, 79);
});

test("finishing quickly gives three stars; skipping notes gives fewer", () => {
  const dt = 1 / 30;
  const fast = new GuidedLesson(LESSONS[1], 60);
  while (!fast.done) fast.update(dt, { freq: midiToFreq(fast.target), amplitude: 0.8 });
  assert.equal(fast.result().stars, 3);
  const slow = new GuidedLesson(LESSONS[1], 60);
  slow.skip(); slow.skip(); slow.skip();
  while (!slow.done) slow.update(dt, { freq: midiToFreq(slow.target), amplitude: 0.8 });
  assert.equal(slow.result().stars, 1);
});

test("the vibrato lesson asks for a real vibrato around the note", () => {
  const dt = 1 / 30;
  const still = new GuidedLesson(LESSONS.find((l) => l.vibrato), 60);
  for (let i = 0; i < 120; i++) still.update(dt, { freq: midiToFreq(still.target), amplitude: 0.8 });
  assert.equal(still.index, 0, "una nota quieta no vale");
  const history = [];
  for (let i = 0; i < 30; i++) history.push({ t: i / 30, midi: 67 + 0.3 * Math.sin(2 * Math.PI * 5.5 * i / 30) });
  const info = vibratoInfo(history, LESSON_RULES);
  assert.ok(info.ok, JSON.stringify(info));
});

test("messages say how to silence and to sound in each mode", () => {
  const silent = { status: "silent", target: 60 };
  assert.match(coachMessage(silent, { mode: "duo" }).text, /pulgar y el índice/);
  assert.match(coachMessage(silent, { mode: "classic" }).text, /mano izquierda/);
  assert.match(coachMessage({ status: "farLow", target: 60 }).text, new RegExp(midiName(60)));
  const lesson = LESSONS.find((l) => l.id === "saltos");
  assert.match(pick(lesson.tips[0], "duo"), /pulgar/);
  assert.match(pick(lesson.tips[0], "classic"), /izquierda/);
  const advice = lessonAdvice(LESSONS[0], { silentShare: 0.5, stars: 1, skipped: 0 }, "classic");
  assert.ok(advice.some((a) => /izquierda/.test(a)));
  // Ningún texto habla del puño (en esta versión no calla).
  const all = JSON.stringify(LESSONS) + JSON.stringify(advice);
  assert.doesNotMatch(all, /puño/);
});

test("the target line is drawn where the hand plays that note", () => {
  const geom = { minFrequency: 261.63, maxFrequency: 1046.5, inputLow: 0.1, inputHigh: 0.9 };
  for (const freq of [261.63, 440, 1046.5]) {
    const y = frequencyToImagePosition(freq, geom);
    // Mapeo de mapping.js: pitchNorm = ((1 - y) - low) / (high - low).
    const pitchNorm = ((1 - y) - geom.inputLow) / (geom.inputHigh - geom.inputLow);
    const back = geom.minFrequency * (geom.maxFrequency / geom.minFrequency) ** pitchNorm;
    assert.ok(Math.abs(back - freq) < 1e-6);
  }
  assert.equal(frequencyToImagePosition(100, geom), null, "fuera del rango no se dibuja");
});

// --- Glissandi ---------------------------------------------------------------
import { GlideLesson, createLesson } from "../src/lessons.js";

// Toca una trayectoria: midiAt(t) (null = callado) durante `seconds` a 30 fps.
function play(lesson, midiAt, seconds, t0 = 0) {
  let snap = null;
  for (let i = 0; i < Math.round(seconds * 30); i++) {
    const m = midiAt(t0 + i / 30);
    snap = lesson.update(1 / 30, m == null ? { freq: 0, amplitude: 0 } : { freq: midiToFreq(m), amplitude: 0.8 });
  }
  return snap;
}
const slide = (a, b, secs) => (t) => a + (b - a) * Math.min(1, t / secs);
const sirena = () => LESSONS.find((l) => l.id === "sirena");

test("glissando lessons use the glide engine and fit the ranges", () => {
  const glides = LESSONS.filter((l) => l.glide);
  assert.ok(glides.length >= 3);
  for (const def of glides) {
    assert.ok(createLesson(def, 60) instanceof GlideLesson);
    assert.ok(def.glide.min < def.glide.max);
  }
  assert.ok(!(createLesson(LESSONS[0], 60) instanceof GlideLesson));
});

test("a smooth glissando up and down in time completes the siren with three stars", () => {
  const lesson = createLesson(sirena(), 60);
  play(lesson, () => 60, 0.8);                 // buscar y sostener Do
  assert.equal(lesson.index, 1);
  assert.equal(lesson.phase, "ready");
  play(lesson, slide(60, 72, 2.5), 3.3);        // glissando de 2,5 s y sostener
  assert.equal(lesson.index, 2, "llega y sostiene");
  play(lesson, slide(72, 60, 2.5), 3.3);
  assert.ok(lesson.done);
  const r = lesson.result();
  assert.equal(r.failsTotal, 0);
  assert.equal(r.stars, 3);
});

test("a jump, a cut, going back or overshooting are not a glissando; then you retry from the start note", () => {
  // Demasiado rápido.
  let lesson = createLesson(sirena(), 60);
  play(lesson, () => 60, 0.8);
  let snap = play(lesson, slide(60, 72, 0.2), 0.4);
  assert.equal(snap.status, "retry");
  assert.equal(snap.reason.why, "fast");
  assert.match(coachMessage(snap).text, /Demasiado rápido/);
  assert.equal(lesson.displayTarget, 60, "hay que volver a la nota de salida");
  play(lesson, () => 60, 0.5);                 // vuelve
  assert.equal(lesson.phase, "ready");
  play(lesson, slide(60, 72, 2), 2.8);
  assert.equal(lesson.index, 2);
  // Un corte de 0,3 s a mitad.
  lesson = createLesson(sirena(), 60);
  play(lesson, () => 60, 0.8);
  snap = play(lesson, (t) => (t > 0.8 && t < 1.1 ? null : slide(60, 72, 2.5)(t)), 1.3);
  assert.equal(snap.reason?.why, "broken");
  // Volver atrás.
  lesson = createLesson(sirena(), 60);
  play(lesson, () => 60, 0.8);
  snap = play(lesson, (t) => (t < 1 ? slide(60, 66, 1)(t) : 66 - (t - 1) * 3), 1.5);
  assert.equal(snap.reason?.why, "reversed");
  // Pasarse de golpe más de un semitono.
  lesson = createLesson(LESSONS.find((l) => l.id === "aterrizaje"), 60);
  play(lesson, () => 60, 1);
  snap = play(lesson, (t) => (t < 0.5 ? slide(60, 70, 0.5)(t) : 74), 0.6);
  assert.equal(snap.reason?.why, "overshoot");
});

test("after three failed tries the glissando is accepted as it comes", () => {
  const lesson = createLesson(sirena(), 60);
  play(lesson, () => 60, 0.8);
  for (let i = 0; i < 3; i++) {
    play(lesson, slide(60, 72, 0.2), 0.4);     // demasiado rápido
    play(lesson, () => 60, 0.5);               // vuelve
  }
  assert.equal(lesson.fails.fast, 3);
  play(lesson, slide(60, 72, 0.2), 1.2);       // otra vez rápido, pero ya vale
  assert.equal(lesson.index, 2);
  assert.equal(lesson.result().stars, 1);
  const advice = lessonAdvice(sirena(), lesson.result(), "duo");
  assert.match(advice[0], /despacio/);
});

test("glissando messages say where to go and how long to take", () => {
  const lesson = createLesson(sirena(), 60);
  let snap = play(lesson, () => 60, 0.8);
  snap = play(lesson, () => 60, 0.1);
  assert.equal(snap.status, "ready");
  assert.match(coachMessage(snap).text, new RegExp(`${midiName(72)}.*1,5–4 s`));
  snap = play(lesson, slide(60, 72, 2.5), 0.6);
  assert.equal(snap.status, "sliding");
  assert.ok(snap.progress > 0 && snap.progress < 1);
});

// --- Con las dos manos -------------------------------------------------------
import { DuoLesson, SWELL, VolumeLesson } from "../src/lessons.js";

test("no redundant lessons: every lesson teaches something different", () => {
  const ids = LESSONS.map((l) => l.id);
  for (const gone of ["acorde", "himno", "ovni"]) assert.ok(!ids.includes(gone), gone);
  const keys = LESSONS.map((l) => JSON.stringify([l.notes, l.left ?? null, l.glide ?? null, l.kind ?? null]));
  assert.equal(new Set(keys).size, keys.length);
  for (const id of ["volumen", "duo"]) assert.ok(LESSONS.find((l) => l.id === id)?.mode, `${id} dice su modo`);
});

test("two voices: the bar fills only with both hands in tune at once", () => {
  const def = LESSONS.find((l) => l.id === "duo");
  const lesson = createLesson(def, { right: 60, left: 48 });
  assert.ok(lesson instanceof DuoLesson);
  assert.deepEqual([lesson.leftTarget, lesson.target], [48, 64]);
  const at = (l, r) => ({
    freq: r == null ? 0 : midiToFreq(r), amplitude: 0.8, present: r != null,
    left: { freq: l == null ? 0 : midiToFreq(l), amplitude: 0.8, present: l != null },
  });
  let snap;
  for (let i = 0; i < 60; i++) snap = lesson.update(1 / 30, at(null, 64));
  assert.equal(lesson.index, 0, "sin la izquierda no avanza");
  assert.equal(snap.hand, "left");
  assert.match(coachMessage(snap).text, /izquierda/);
  for (let i = 0; i < 20; i++) snap = lesson.update(1 / 30, at(47.3, 64));
  assert.equal(snap.status, "low");
  assert.match(coachMessage(snap).text, /^Izquierda: sube/);
  for (let i = 0; i < 40; i++) snap = lesson.update(1 / 30, at(48, 64));
  assert.equal(lesson.index, 1, "las dos afinadas 1 s: siguiente acorde");
});

test("volume hand: three slow breaths with the right hand still", () => {
  const def = LESSONS.find((l) => l.id === "volumen");
  const make = () => createLesson(def, 60);
  assert.ok(make() instanceof VolumeLesson);
  // Respiración de `secs` s con la derecha en `pitch(t)`.
  const breath = (lesson, secs, pitch = () => 67) => {
    let snap;
    const n = Math.round((secs + 0.4) * 30);
    for (let i = 0; i < n; i++) {
      const t = i / 30;
      const a = t < secs ? 0.8 * Math.sin(Math.PI * t / secs) : 0;
      snap = lesson.update(1 / 30, { freq: midiToFreq(pitch(t)), amplitude: a, present: true, leftPresent: true });
    }
    return snap;
  };
  let lesson = make();
  lesson.update(1 / 30, { freq: midiToFreq(67), amplitude: 0, present: true, leftPresent: true });
  breath(lesson, 2); breath(lesson, 2); breath(lesson, 2);
  assert.ok(lesson.done);
  assert.equal(lesson.result().stars, 3);
  // Demasiado rápida: no cuenta.
  lesson = make();
  let snap = breath(lesson, 0.5);
  assert.equal(lesson.index, 0);
  assert.equal(lesson.fails.fast, 1);
  assert.match(coachMessage(snap).text, /Demasiado rápido/);
  // La derecha se mueve con la izquierda: no cuenta.
  lesson = make();
  snap = breath(lesson, 2, (t) => 67 + t);
  assert.equal(lesson.fails.pitch, 1);
  assert.ok(SWELL.minSeconds <= 1);
  // Sin la mano izquierda, lo dice.
  snap = make().update(1 / 30, { freq: midiToFreq(67), amplitude: 0, present: true, leftPresent: false });
  assert.match(coachMessage(snap).text, /mano izquierda/);
});

// --- Notación ---------------------------------------------------------------
import { setNotation } from "../src/scale.js";
import { noteText } from "../src/lessons.js";

test("notation: Do Re Mi or C D E everywhere, same octave", () => {
  try {
    setNotation("english");
    assert.equal(midiName(60), "C4");
    assert.equal(midiName(61), "C#4");
    assert.equal(noteText("La escala de {Do}: {Do} {Re} {Mi} {Fa} {Sol} {La} {Si}"), "La escala de C: C D E F G A B");
  } finally {
    setNotation("latin");
  }
  assert.equal(midiName(60), "Do4");
  assert.equal(noteText("La escala de {Do}"), "La escala de Do");
  // Ningún título u objetivo deja una nota sin marcar (saldría siempre en latino).
  for (const l of LESSONS) {
    for (const text of [l.title, l.goal]) {
      assert.doesNotMatch(text.replace(/\{(Do|Re|Mi|Fa|Sol|La|Si)\}/g, ""), /\b(Do|Re|Mi|Fa|Sol|Si)\b/, text);
    }
  }
});
