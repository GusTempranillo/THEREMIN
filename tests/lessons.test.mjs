import test from "node:test";
import assert from "node:assert/strict";
import {
  GuidedLesson, LESSONS, LESSON_RULES, coachMessage, frequencyToImageY, lessonAdvice, lessonBaseMidi,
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
        assert.equal(((base % 12) + 12) % 12, tonic);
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
    const y = frequencyToImageY(freq, geom);
    // Mapeo de mapping.js: pitchNorm = ((1 - y) - low) / (high - low).
    const pitchNorm = ((1 - y) - geom.inputLow) / (geom.inputHigh - geom.inputLow);
    const back = geom.minFrequency * (geom.maxFrequency / geom.minFrequency) ** pitchNorm;
    assert.ok(Math.abs(back - freq) < 1e-6);
  }
  assert.equal(frequencyToImageY(100, geom), null, "fuera del rango no se dibuja");
});
