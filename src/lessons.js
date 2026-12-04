// =============================================================================
// lessons.js — lecciones guiadas paso a paso (para quien no ha tocado nunca)
// =============================================================================
// No cambian ningún ajuste ni el sonido: solo miran la nota que suena con la
// mano derecha, la comparan con la nota objetivo y dan consejos.
// Sin metrónomo ni cuenta atrás: cada nota espera a que la encuentres y la
// mantengas afinada un momento, como un profesor paciente. Mientras buscas, la
// guía dice si subir o bajar la mano; al terminar, estrellas y qué mejorar.
// La afinación se mide sobre la altura media de 1/6 s (un ciclo de vibrato):
// el vibrato no cuenta como desafinar. Progresión: una nota → pasos → acorde
// → escala → saltos → melodías → vibrato.
// Cómo se calla depende del modo: en Dúo, juntando pulgar e índice (pinza);
// en Clásico, bajando la mano izquierda. Los textos con dos versiones son
// { duo, classic } y se eligen con pick().
// =============================================================================

import { freqToMidi, freqToNoteName, midiToFreq } from "./scale.js";

export const LESSON_RULES = {
  toleranceCents: 35,     // «¡ahí!»: dentro de la nota
  closeCents: 100,        // «un poquito»: a menos de un semitono
  centerSeconds: 1 / 6,   // media de un ciclo de vibrato
  minAmplitude: 0.05,     // por debajo, la nota no suena
  decay: 2,               // al salirse, la barra baja al doble de lo que sube
  hintAfterSeconds: 6,    // buscando una nota más tiempo → pista
  vibratoWindow: 0.6,     // s analizados para reconocer el vibrato
  vibratoMinCents: 10,    // semiamplitud mínima de un vibrato que se oye
  vibratoMaxCents: 80,    // más ya es moverse de nota
  vibratoMinHz: 3,
  vibratoMaxHz: 10,
};

// Rellena {parámetros} de un texto.
export function fmt(text, params = {}) {
  return String(text).replace(/\{(\w+)\}/g, (m, key) => (key in params ? String(params[key]) : m));
}

// Elige la versión del modo (Dúo o Clásico) de un texto.
export function pick(text, mode = "duo") {
  if (text && typeof text === "object") return mode === "classic" ? text.classic : text.duo;
  return text;
}

const SILENCE_TIP = {
  duo: "Pulgar e índice separados: suena; juntos: calla.",
  classic: "La mano izquierda controla el volumen: arriba suena, abajo calla.",
};

// Notas en semitonos desde la tónica (0 = Do con tónica Do). hold = segundos
// que hay que sostener cada nota afinada para pasar a la siguiente.
export const LESSONS = [
  {
    id: "primera",
    title: "Tu primera nota",
    goal: "Encontrar una nota y sostenerla quieta.",
    tips: [
      "Pon la mano derecha delante de la cámara, con la palma abierta.",
      {
        duo: "Para que suene, separa el pulgar y el índice; para callar, júntalos.",
        classic: "Pon también la mano izquierda: súbela para que suene y bájala para callar.",
      },
      "Sube y baja la mano derecha despacio: arriba suena más agudo; abajo, más grave.",
      "Cuando tu mano esté sobre la línea verde, quédate quieto: la barra se llena.",
    ],
    liveTips: [
      SILENCE_TIP,
      "Mueve solo el antebrazo, como si subieras un ascensor.",
    ],
    notes: [0, 7, 0],
    hold: 1.5,
  },
  {
    id: "pasos",
    title: "Sube y baja",
    goal: "Pasos pequeños sin cortar el sonido: Do Re Mi Re Do.",
    tips: [
      "Cada nota está a un palmo pequeño de la anterior: fíjate en las líneas.",
      "No hace falta callar entre notas: deslizar de una a otra es la voz del theremin.",
    ],
    liveTips: [
      "Los cambios pequeños se oyen mucho: mueve la mano poco a poco.",
      "Si te pasas, vuelve despacio hacia la línea.",
    ],
    notes: [0, 2, 4, 2, 0],
    hold: 1,
  },
  {
    id: "acorde",
    title: "Do, Mi, Sol",
    goal: "Las tres notas del acorde de Do, subiendo y bajando.",
    tips: [
      "Ahora los pasos son algo más grandes.",
      "Escúchalo primero con «Escuchar»: te ayudará a reconocer cada nota.",
    ],
    liveTips: [
      "Antes de moverte, imagina cómo suena la siguiente nota.",
      "Mantén la mano a la misma distancia de la cámara.",
    ],
    notes: [0, 4, 7, 4, 0],
    hold: 1,
  },
  {
    id: "escala",
    title: "La escala de Do",
    goal: "Do Re Mi Fa Sol La Si Do: ocho escalones hacia arriba.",
    tips: [
      "Sube la mano escalón a escalón, sin prisa.",
      "Entre Mi y Fa, y entre Si y Do, el escalón es más corto: las líneas están más juntas.",
    ],
    liveTips: [
      "Relaja el hombro: el movimiento sale del codo.",
      "Mira la línea verde y escucha: tu oído aprende más rápido que tus ojos.",
    ],
    notes: [0, 2, 4, 5, 7, 9, 11, 12],
    hold: 0.8,
  },
  {
    id: "saltos",
    title: "Saltos limpios",
    goal: "Saltar de una nota a otra lejana sin que se oiga el deslizamiento.",
    tips: [
      {
        duo: "Junta el pulgar y el índice para callar, lleva la mano a la siguiente línea y sepáralos allí.",
        classic: "Baja la mano izquierda para callar, lleva la derecha a la siguiente línea y vuelve a subir la izquierda.",
      },
      "Así suena el salto limpio, sin el «uuuuh» del deslizamiento.",
    ],
    liveTips: [
      {
        duo: "Callar → mover → sonar: un pellizco en el aire entre nota y nota.",
        classic: "Callar → mover → sonar: la mano izquierda baja y sube como una puerta.",
      },
      "Si se oye el deslizamiento, no pasa nada: inténtalo callando un poco antes.",
    ],
    notes: [0, 7, 0, 12, 7, 0],
    hold: 0.8,
  },
  {
    id: "estrellita",
    title: "Estrellita",
    goal: "Tu primera canción: «Estrellita, ¿dónde estás?».",
    tips: [
      "Pulsa «Escuchar» para oír la melodía antes de tocarla.",
      "Cuando una nota se repite, calla un instante y vuelve a sonar para que se oiga dos veces.",
    ],
    liveTips: [
      "No hay prisa: la canción te espera en cada nota.",
      "Canta la melodía por dentro mientras la tocas.",
    ],
    notes: [0, 0, 7, 7, 9, 9, 7, 5, 5, 4, 4, 2, 2, 0],
    hold: 0.6,
  },
  {
    id: "himno",
    title: "Himno de la alegría",
    goal: "La melodía de Beethoven, casi toda por pasos pequeños.",
    tips: [
      "Empieza en Mi, no en Do: la línea verde te lo indica.",
      "Casi todo son escalones vecinos; solo al final baja hasta el Do.",
    ],
    liveTips: [
      "Las notas repetidas: calla un instante entre una y otra.",
      "Si una nota se te resiste, pulsa «Escuchar nota».",
    ],
    notes: [4, 4, 5, 7, 7, 5, 4, 2, 0, 0, 2, 4, 4, 2, 2],
    hold: 0.5,
  },
  {
    id: "vibrato",
    title: "Vibrato",
    goal: "Dar vida a una nota haciéndola temblar un poquito.",
    tips: [
      "Busca la nota y, cuando estés en ella, haz temblar la mano arriba y abajo, poquito y rápido.",
      "El temblor sale de la muñeca o del antebrazo, como al sacudir unas gotas de agua.",
    ],
    liveTips: [
      "Pequeño y regular: unas 5 o 6 oscilaciones por segundo.",
      "El centro del temblor tiene que quedarse en la línea verde.",
    ],
    notes: [7, 0],
    hold: 2,
    vibrato: true,
  },
];

// Consejos generales que se van alternando mientras se toca.
export const GENERAL_TIPS = [
  "Respira y ve despacio: la nota te espera.",
  SILENCE_TIP,
  "Mantén la mano a la misma distancia de la cámara.",
  "Con buena luz delante (no detrás) la cámara ve mejor tu mano.",
  "Mueve solo el antebrazo; el hombro, relajado.",
];

// Escalas con las que se pueden tocar todas las notas de las lecciones.
export const LESSON_SCALES = ["free", "chromatic", "major"];

// Nombre de la nota (Do4, Re#5…).
export function midiName(midi) {
  return freqToNoteName(midiToFreq(midi));
}

export function lessonById(id) {
  return LESSONS.find((l) => l.id === id) ?? null;
}

// Mejores estrellas por lección (en este navegador, aparte de los ajustes).
const PROGRESS_KEY = "theremin-web:lessons:v1";
export function loadLessonProgress() {
  try {
    const data = JSON.parse(localStorage.getItem(PROGRESS_KEY) ?? "{}");
    return data && typeof data === "object" ? data : {};
  } catch (_) {
    return {};
  }
}
export function saveLessonProgress(progress) {
  try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress)); } catch (_) { /* sin almacenamiento */ }
}

// Elige la octava de la lección para que quepa en el rango del instrumento,
// con un margen de 2 semitonos por arriba y por abajo (los bordes de la imagen
// son donde peor se ve la mano).
export function lessonBaseMidi(lesson, tonicPc, minHz, maxHz) {
  const lowest = Math.min(...lesson.notes), highest = Math.max(...lesson.notes);
  const lo = freqToMidi(minHz) + 2, hi = freqToMidi(maxHz) - 2;
  const tonic = ((Number(tonicPc) || 0) % 12 + 12) % 12;
  for (let octave = 4; octave >= 2; octave--) {
    const base = 12 * (octave + 1) + tonic;
    if (base + lowest >= lo && base + highest <= hi) return base;
  }
  for (let octave = 5; octave <= 7; octave++) {
    const base = 12 * (octave + 1) + tonic;
    if (base + lowest >= lo && base + highest <= hi) return base;
  }
  // No cabe entera: la centra en el rango.
  const mid = (lo + hi) / 2 - (lowest + highest) / 2;
  return Math.round((mid - tonic) / 12) * 12 + tonic;
}

// Altura en la imagen (0 = arriba, 1 = abajo) donde suena una frecuencia con
// el mapeo de la mano derecha. geom = { minFrequency, maxFrequency,
// inputLow, inputHigh } (los campos del HandMapper). null si queda fuera.
export function frequencyToImageY(freq, geom) {
  if (!(freq > 0) || !geom) return null;
  const span = Math.log(geom.maxFrequency / geom.minFrequency);
  if (!(span > 0)) return null;
  const pitchNorm = Math.log(freq / geom.minFrequency) / span;
  if (pitchNorm < -1e-4 || pitchNorm > 1 + 1e-4) return null;
  const low = Number.isFinite(geom.inputLow) ? geom.inputLow : 0;
  const high = Number.isFinite(geom.inputHigh) ? geom.inputHigh : 1;
  return 1 - (low + pitchNorm * (high - low));
}

// Vibrato de la mano en los últimos `vibratoWindow` s: semiamplitud (cents) y
// frecuencia (Hz, por cruces con el centro). history = [{ t, midi }].
export function vibratoInfo(history, rules = LESSON_RULES) {
  if (history.length < 6) return { ok: false, cents: 0, hz: 0 };
  const span = history[history.length - 1].t - history[0].t;
  if (span < rules.vibratoWindow * 0.7) return { ok: false, cents: 0, hz: 0 };
  // Quita la deriva lenta con una recta de mínimos cuadrados.
  const n = history.length;
  const mt = history.reduce((s, p) => s + p.t, 0) / n;
  const mm = history.reduce((s, p) => s + p.midi, 0) / n;
  let num = 0, den = 0;
  for (const p of history) { num += (p.t - mt) * (p.midi - mm); den += (p.t - mt) ** 2; }
  const slope = den > 0 ? num / den : 0;
  const residual = history.map((p) => (p.midi - mm - slope * (p.t - mt)) * 100);
  const cents = (Math.max(...residual) - Math.min(...residual)) / 2;
  // Cruces por cero con histéresis de 3 cents.
  let crossings = 0, sign = 0;
  for (const r of residual) {
    const s = r > 3 ? 1 : (r < -3 ? -1 : 0);
    if (s && sign && s !== sign) crossings++;
    if (s) sign = s;
  }
  const hz = span > 0 ? crossings / (2 * span) : 0;
  const ok = cents >= rules.vibratoMinCents && cents <= rules.vibratoMaxCents
    && hz >= rules.vibratoMinHz && hz <= rules.vibratoMaxHz;
  return { ok, cents, hz };
}

// Una lección en curso: avanza nota a nota cuando se sostiene afinada.
export class GuidedLesson {
  constructor(lesson, baseMidi, rules = {}) {
    this.lesson = lesson;
    this.rules = { ...LESSON_RULES, ...rules };
    this.targets = lesson.notes.map((offset) => baseMidi + offset);
    this.holdSeconds = lesson.hold ?? 1;
    this.index = 0;
    this.hold = 0;        // s sostenidos (con olvido) en la nota actual
    this.noteTime = 0;    // s desde que empezó la nota actual
    this.time = 0;
    this.history = [];    // { t, midi } mientras suena
    this.notes = this.targets.map(() => ({ seconds: 0, skipped: false }));
    this.closeTime = 0;   // s cerca pero fuera (para la tendencia)
    this.signedCents = 0; // ∫ cents dt cerca pero fuera
    this.silentTime = 0;
    this.missingTime = 0;
    this.vibratoTime = 0; // s en la nota sin vibrato (lección de vibrato)
    this.done = false;
  }

  get target() { return this.targets[this.index]; }
  get next() { return this.targets[this.index + 1]; }
  get repeated() { return this.index > 0 && this.targets[this.index - 1] === this.target; }

  // dt: s del fotograma. freq: Hz que suena (0 si nada). amplitude: 0–1.
  // present: ¿se ve la mano de tono?
  update(dt, { freq = 0, amplitude = 0, present = true } = {}) {
    if (this.done) return this.snapshot({ status: "done" });
    const r = this.rules;
    this.time += dt;
    this.noteTime += dt;
    const sounding = present && freq > 0 && amplitude >= r.minAmplitude;
    if (sounding) this.history.push({ t: this.time, midi: freqToMidi(freq) });
    else this.history.length = 0; // un silencio corta la media
    while (this.history.length && this.history[0].t < this.time - r.vibratoWindow) this.history.shift();

    let cents = null;
    const recent = this.history.filter((p) => p.t >= this.time - r.centerSeconds);
    if (recent.length) {
      cents = (recent.reduce((s, p) => s + p.midi, 0) / recent.length - this.target) * 100;
    }
    let status;
    if (!present) status = "nohand";
    else if (cents == null) status = "silent";
    else if (Math.abs(cents) <= r.toleranceCents) status = "in";
    else if (cents < 0) status = cents >= -r.closeCents ? "low" : "farLow";
    else status = cents <= r.closeCents ? "high" : "farHigh";

    const vibrato = this.lesson.vibrato ? vibratoInfo(this.history, r) : null;
    const counts = status === "in" && (!vibrato || vibrato.ok);
    if (counts) this.hold = Math.min(this.holdSeconds, this.hold + dt);
    else this.hold = Math.max(0, this.hold - r.decay * dt);

    if (status === "nohand") this.missingTime += dt;
    else if (status === "silent") this.silentTime += dt;
    else if (status === "low" || status === "high") {
      this.closeTime += dt;
      this.signedCents += cents * dt;
    } else if (status === "in" && vibrato && !vibrato.ok) this.vibratoTime += dt;

    const snap = this.snapshot({ status, cents, vibrato });
    if (this.hold >= this.holdSeconds) {
      this._finish(false);
      snap.advanced = true;
      snap.done = this.done;
    }
    return snap;
  }

  // Salta la nota actual (cuenta como no lograda).
  skip() {
    if (!this.done) this._finish(true);
  }

  _finish(skipped) {
    this.notes[this.index] = { seconds: this.noteTime, skipped };
    this.index++;
    this.hold = 0;
    this.noteTime = 0;
    if (this.index >= this.targets.length) this.done = true;
  }

  snapshot(extra = {}) {
    return {
      index: Math.min(this.index, this.targets.length - 1),
      total: this.targets.length,
      target: this.done ? null : this.target,
      next: this.done ? null : this.next,
      repeated: !this.done && this.repeated,
      hold: this.holdSeconds > 0 ? this.hold / this.holdSeconds : 0,
      noteTime: this.noteTime,
      struggling: !this.done && this.noteTime >= this.rules.hintAfterSeconds,
      done: this.done,
      advanced: false,
      ...extra,
    };
  }

  // Estrellas: 3 si cada nota se encontró en ≤ 1,5 s de media sin saltar
  // ninguna; 2 si ≤ 4 s y como mucho una saltada; si no, 1 (terminar ya vale).
  result() {
    const played = this.notes.filter((n) => !n.skipped);
    const skipped = this.notes.length - played.length;
    const search = played.map((n) => Math.max(0, n.seconds - this.holdSeconds));
    const avgSearch = search.length ? search.reduce((s, v) => s + v, 0) / search.length : Infinity;
    let stars = 1;
    if (skipped === 0 && avgSearch <= 1.5) stars = 3;
    else if (skipped <= 1 && avgSearch <= 4 && skipped < this.notes.length / 2) stars = 2;
    // La nota más difícil: la primera saltada o, si no hay, la más lenta.
    let hi = this.notes.findIndex((n) => n.skipped);
    if (hi < 0) {
      hi = 0;
      this.notes.forEach((n, i) => { if (n.seconds > this.notes[hi].seconds) hi = i; });
    }
    const hardest = this.notes.length
      ? { midi: this.targets[hi], seconds: this.notes[hi].seconds, skipped: this.notes[hi].skipped }
      : null;
    return {
      stars,
      seconds: this.time,
      skipped,
      avgSearch,
      hardest,
      tendencyCents: this.closeTime > 0.5 ? this.signedCents / this.closeTime : 0,
      silentShare: this.time > 0 ? this.silentTime / this.time : 0,
      missingShare: this.time > 0 ? this.missingTime / this.time : 0,
      vibratoShare: this.time > 0 ? this.vibratoTime / this.time : 0,
    };
  }
}

// Frase de la guía para el estado actual. ctx: { mode }.
export function coachMessage(snap, ctx = {}) {
  const name = snap.target != null ? midiName(snap.target) : "";
  switch (snap.status) {
    case "nohand":
      return { text: "Pon la mano derecha delante de la cámara ✋", tone: "wait" };
    case "silent":
      return {
        text: pick({
          duo: "Separa el pulgar y el índice para que suene ✋",
          classic: "Sube la mano izquierda (volumen) para que suene ✋",
        }, ctx.mode),
        tone: "wait",
      };
    case "farLow": return { text: fmt("Sube la mano ⬆⬆  (buscas {note})", { note: name }), tone: "far" };
    case "low": return { text: "Sube un poquito ⬆", tone: "close" };
    case "high": return { text: "Baja un poquito ⬇", tone: "close" };
    case "farHigh": return { text: fmt("Baja la mano ⬇⬇  (buscas {note})", { note: name }), tone: "far" };
    case "in":
      if (snap.vibrato && !snap.vibrato.ok) {
        return snap.vibrato.cents > LESSON_RULES.vibratoMaxCents
          ? { text: "Más pequeño: un temblor, no un salto 〰", tone: "close" }
          : { text: "¡Estás en la nota! Ahora hazla temblar, poquito y rápido 〰", tone: "close" };
      }
      if (snap.vibrato) return { text: "¡Así! Mantén ese vibrato…", tone: "in" };
      return {
        text: snap.repeated && snap.hold < 0.2
          ? fmt("Otra vez {note}: calla un instante y vuelve a sonar, o mantenla", { note: name })
          : "¡Ahí! Quieto…",
        tone: "in",
      };
    default:
      return { text: "", tone: "wait" };
  }
}

// Hasta tres consejos para después de la lección, de lo más útil a lo menos.
export function lessonAdvice(lesson, result, mode = "duo") {
  const advice = [];
  if (result.missingShare > 0.2) {
    advice.push("La cámara perdía tu mano a menudo: aléjate un poco y busca luz de frente.");
  }
  if (result.silentShare > 0.25) {
    advice.push(pick({
      duo: "La nota se cortaba mucho: mantén el pulgar y el índice separados mientras buscas.",
      classic: "La nota se cortaba mucho: mantén la mano izquierda arriba mientras buscas.",
    }, mode));
  }
  if (lesson.vibrato && result.vibratoShare > 0.3) {
    advice.push("El vibrato: un temblor pequeño y regular desde la muñeca, sin alejarte de la línea.");
  }
  if (result.tendencyCents > 25) {
    advice.push("Sueles quedarte un poco alto: al llegar, baja un pelín la mano y espera.");
  } else if (result.tendencyCents < -25) {
    advice.push("Sueles quedarte un poco bajo: al llegar, sube un pelín la mano y espera.");
  }
  if (result.skipped > 0) {
    advice.push("Antes de buscar una nota difícil, pulsa «Escuchar nota»: si la oyes primero, la mano la encuentra antes.");
  }
  if (result.hardest && !result.hardest.skipped && result.hardest.seconds > 4) {
    advice.push(fmt("La nota que más te costó fue {note}. Repite la lección: la segunda vez cuesta la mitad.", { note: midiName(result.hardest.midi) }));
  }
  if (result.stars === 3) advice.push("¡Perfecto! Prueba la siguiente lección.");
  else if (!advice.length) advice.push("Repite la lección para ganar soltura: cada vez encontrarás las notas antes.");
  return advice.slice(0, 3);
}
