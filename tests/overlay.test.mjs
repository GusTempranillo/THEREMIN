// Guías visuales y pérdida de mano (mejoras C2, C3 y C6 del informe interno).
import test from "node:test";
import assert from "node:assert/strict";
import {
  GUIDES, PitchTrail, frequencyToImageY, gridLines, handLossGain, handLossLimit,
  handTouchesEdge, noteLabel, pianoKeys, tuningClass, tuningErrorCents,
} from "../src/overlay.js";
import { HandMapper } from "../src/mapping.js";
import { freqToNoteName, localizeNoteText, setNotation } from "../src/scale.js";
import { midiName } from "../src/lessons.js";

function fakeHand(x, y) {
  const landmarks = Array.from({ length: 21 }, () => ({ x, y }));
  landmarks[4] = { x: x - 0.02, y };
  landmarks[8] = { x: x + 0.02, y };
  landmarks[9] = { x, y: y - 0.08 };
  return { landmarks, palm: { x, y } };
}

test("note grid lines land exactly where the hand plays that pitch", () => {
  const mapper = new HandMapper("classic");
  mapper.setPitchConfig({ minHz: 130.81, maxHz: 1046.5, inputLow: 0.15, inputHigh: 0.9 });
  for (const y of [0.12, 0.3, 0.55, 0.8]) {
    mapper.reset();
    const { frequency } = mapper.process(fakeHand(0.3, y), 1);
    const yBack = frequencyToImageY(frequency, mapper.geometry());
    if (frequency > 130.82 && frequency < 1046.4) assert.ok(Math.abs(yBack - y) < 1e-9);
  }
  assert.equal(frequencyToImageY(0, mapper.geometry()), null);
});

test("grid shows only the tonic in Libre and the whole scale otherwise", () => {
  const geom = { minFrequency: 130.81, maxFrequency: 1046.5, inputLow: 0, inputHigh: 1 };
  const free = gridLines(geom, "free", 0, 720);
  assert.deepEqual(free.map((l) => l.name), ["Do3", "Do4", "Do5", "Do6"]);
  assert.ok(free.every((l) => l.tonic && l.label));
  const major = gridLines(geom, "major", 0, 720);
  assert.equal(major.length, 22); // 3 octavas × 7 + Do6
  assert.ok(major.every((l) => l.label));
  const solTonic = gridLines(geom, "free", 7, 720);
  assert.ok(solTonic.every((l) => l.name.startsWith("Sol")));
  // Seis octavas cromáticas en 360 px: solo se rotula la tónica.
  const dense = gridLines(
    { minFrequency: 32.7032, maxFrequency: 2093.005, inputLow: 0, inputHigh: 1 }, "chromatic", 0, 360
  );
  assert.equal(dense.length, 73);
  assert.ok(dense.filter((l) => l.label).every((l) => l.tonic));
  // De arriba (agudo, y pequeña) a abajo: la y decrece al subir la nota.
  for (let i = 1; i < major.length; i++) assert.ok(major[i].y < major[i - 1].y);
});

test("trail colours tuning by scale note and never by colour alone", () => {
  assert.equal(Math.round(tuningErrorCents(440, "free", 0)), 0);
  assert.equal(Math.round(tuningErrorCents(440 * 2 ** (30 / 1200), "free", 0)), 30);
  assert.equal(Math.round(Math.abs(tuningErrorCents(440 * 2 ** (1 / 12), "major", 0))), 100);
  assert.equal(tuningClass(5), "in");
  assert.equal(tuningClass(-20), "close");
  assert.equal(tuningClass(60), "out");
  assert.equal(tuningClass(null), "none");
  assert.equal(GUIDES.inTuneCents, 10);
});

test("pitch trail keeps the last 4 s and breaks at gaps", () => {
  const trail = new PitchTrail();
  for (let i = 0; i <= 180; i++) trail.push(i / 30, 220);
  assert.ok(trail.points[0].t >= 6 - 4 - 1e-9);
  assert.equal(trail.segments(6).length, 1);
  for (let i = 0; i < 30; i++) trail.push(6.5 + i / 30, 330);
  const segments = trail.segments(7.5);
  assert.equal(segments.length, 2);
  trail.push(1, 220); // reloj reiniciado
  assert.equal(trail.points.length, 1);
  trail.push(2, Number.NaN);
  assert.equal(trail.points.length, 1);
});

test("hand lost in the centre holds ~380 ms; at the edge it fades in 100 ms", () => {
  assert.equal(handTouchesEdge(fakeHand(0.5, 0.5)), false);
  assert.equal(handTouchesEdge(fakeHand(0.5, 0.985)), true);
  assert.equal(handTouchesEdge(fakeHand(0.01, 0.5)), true);
  assert.equal(handLossGain(0.1, false), 1);
  assert.ok(handLossGain(0.25, false) > 0.2 && handLossGain(0.25, false) < 0.8);
  assert.equal(handLossGain(0.38, false), 0);
  assert.equal(handLossGain(0.033, true), 1); // un fotograma perdido no se oye
  assert.equal(handLossGain(0.1, true), 0);
  assert.equal(handLossLimit(false), 0.38);
  assert.equal(handLossLimit(true), 0.1);
  for (const edge of [true, false]) {
    let prev = 1;
    for (let t = 0; t <= 0.5; t += 0.005) {
      const g = handLossGain(t, edge);
      assert.ok(g <= prev + 1e-12 && g >= 0);
      prev = g;
    }
  }
});

test("trail judges tuning on the vibrato centre, not on its peaks", () => {
  const trail = new PitchTrail();
  for (let i = 0; i <= 120; i++) {
    const t = i / 60;
    trail.push(t, 440 * 2 ** ((25 * Math.sin(2 * Math.PI * 6 * t)) / 1200)); // ±25 ¢ a 6 Hz
  }
  const late = trail.points.filter((p) => p.t > 0.5);
  const peaks = late.filter((p) => tuningClass(tuningErrorCents(p.freq, "free", 0)) !== "in");
  const centred = late.filter((p) => tuningClass(tuningErrorCents(p.centerFreq, "free", 0)) !== "in");
  assert.ok(peaks.length > late.length * 0.3);
  assert.equal(centred.length, 0);
});

test("line modes: only C, chromatic, none; names follow the notation switch", () => {
  const geom = { minFrequency: 130.81, maxFrequency: 1046.5, inputLow: 0, inputHigh: 1 };
  const c = gridLines(geom, "major", 7, 720, { lines: "c" });
  assert.deepEqual(c.map((l) => l.name), ["Do3", "Do4", "Do5", "Do6"], "Do aunque la tónica sea Sol");
  assert.ok(c.every((l) => l.tonic));
  const chromatic = gridLines(geom, "free", 0, 720, { lines: "chromatic" });
  assert.equal(chromatic.length, 37);
  assert.equal(chromatic.filter((l) => l.tonic).length, 4);
  assert.deepEqual(gridLines(geom, "major", 0, 720, { lines: "none" }), []);
  try {
    setNotation("english");
    assert.deepEqual(gridLines(geom, "major", 0, 720).slice(0, 3).map((l) => l.name), ["C3", "D3", "E3"]);
    assert.equal(noteLabel(70), "A#4");
    assert.equal(freqToNoteName(440), "A4");
    assert.equal(midiName(72), "C5", "lecciones");
    assert.equal(localizeNoteText("Webcam cómoda · Do3–Do6 (3 oct)"), "Webcam cómoda · C3–C6 (3 oct)");
    assert.equal(localizeNoteText("RCA 1929 · Si2–Fa6 (≈3,5 oct)"), "RCA 1929 · B2–F6 (≈3,5 oct)");
  } finally {
    setNotation("latin");
  }
  assert.equal(noteLabel(70), "La#4");
  assert.equal(freqToNoteName(440), "La4");
  assert.equal(localizeNoteText("C3–C6 · 3,00 octavas · RCA 1929"), "Do3–Do6 · 3,00 octavas · RCA 1929");
  assert.equal(noteLabel(70, "english"), "A#4", "se puede forzar una notación");
  // Por defecto se mantiene el comportamiento anterior (escala elegida).
  assert.deepEqual(gridLines(geom, "free", 0, 720).map((l) => l.name), ["Do3", "Do4", "Do5", "Do6"]);
});

test("piano keyboard: equal white keys side by side, black keys on top of their semitone", () => {
  for (const geom of [
    { minFrequency: 130.81, maxFrequency: 1046.5, inputLow: 0.1, inputHigh: 0.9 },
    { axis: "horizontal", rodX: 0.05, span: 0.52, linearity: 1, minFrequency: 130.81, maxFrequency: 1046.5, inputLow: 0, inputHigh: 1 },
  ]) {
    const { white, black } = pianoKeys(geom);
    const horizontal = geom.axis === "horizontal";
    // Do3–Do6: 3 octavas de blancas (21) + la Do6 (en vertical, entera).
    assert.equal(white.filter((k) => k.c).length, 4);
    assert.equal(white.length, 22);
    assert.equal(black.length, 15);
    const sorted = [...white].sort((p, q) => p.from - q.from);
    for (let i = 1; i < sorted.length; i++) {
      assert.ok(Math.abs(sorted[i].from - sorted[i - 1].to) < 1e-9, "blancas juntas, sin huecos");
    }
    if (!horizontal) {
      const sizes = white.map((k) => k.to - k.from);
      assert.ok(Math.max(...sizes) - Math.min(...sizes) < 1e-9, "blancas iguales");
    }
    const lines = gridLines(geom, "free", 0, 720, { lines: "chromatic" });
    for (const line of lines) {
      const list = [1, 3, 6, 8, 10].includes(((line.midi % 12) + 12) % 12) ? black : white;
      const key = list.find((k) => k.midi === line.midi);
      assert.ok(key && line.pos >= key.from - 1e-9 && line.pos <= key.to + 1e-9, `línea ${line.name} dentro de su tecla`);
    }
    // Cada negra queda entre dos blancas (cubre una frontera entre blancas).
    for (const k of black) {
      assert.ok(sorted.some((w) => w.to > k.from && w.to < k.to), `negra ${k.midi} sobre una frontera`);
    }
  }
});
