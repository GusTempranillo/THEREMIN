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

import { freqToMidi, freqToNoteName, getNotation, midiToFreq } from "./scale.js";
// «tr» y no «t»: en este archivo «t» es a veces un tiempo.
import { getLanguage, num, t as tr } from "./i18n.js";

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
  // Glissandi: el sonido no puede cortarse más de esto, ni volver atrás más
  // de esto desde lo más lejos que ha llegado (absorbe el temblor de la mano).
  glideSilenceSeconds: 0.2,
  glideBackCents: 60,
  glideLenientAfter: 3,   // fallos en el mismo glissando → se acepta como salga
};

// Rellena {parámetros} de un texto.
export function fmt(text, params = {}) {
  // Se traduce la plantilla y también los parámetros de texto (modo, mano,
  // escala…); los nombres de nota y los números no tienen traducción.
  return tr(text).replace(/\{(\w+)\}/g, (m, key) => (key in params ? tr(String(params[key])) : m));
}

// Los nombres de nota de los textos van como {Do}, {Re}…: se escriben en la
// notación elegida (Do Re Mi o C D E).
const LATIN_TO_EN = { Do: "C", Re: "D", Mi: "E", Fa: "F", Sol: "G", La: "A", Si: "B" };
export function noteText(text) {
  return tr(String(text)).replace(/\{(Do|Re|Mi|Fa|Sol|La|Si)\}/g, (m, n) => (getNotation() === "english" ? LATIN_TO_EN[n] : n));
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
      {
        duo: "Sube y baja la mano derecha despacio: arriba suena más agudo; abajo, más grave.",
        classic: "Mueve la mano derecha a izquierda y derecha. Cuanto más a la derecha, más agudo.",
      },
      "Cuando tu mano esté sobre la línea verde, quédate quieto: la barra se llena.",
    ],
    liveTips: [
      SILENCE_TIP,
      {
        duo: "Mueve solo el antebrazo, como si subieras un ascensor.",
        classic: "Mueve solo el antebrazo de un lado al otro.",
      },
    ],
    notes: [0, 7, 0],
    hold: 1.5,
  },
  {
    id: "pasos",
    title: "Sube y baja",
    goal: "Pasos pequeños sin cortar el sonido: {Do} {Re} {Mi} {Re} {Do}.",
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
    id: "escala",
    title: "La escala de {Do}",
    goal: "{Do} {Re} {Mi} {Fa} {Sol} {La} {Si} {Do}: ocho escalones hacia arriba.",
    tips: [
      {
        duo: "Sube la mano escalón a escalón, sin prisa.",
        classic: "Mueve la mano hacia la derecha, nota a nota y sin prisa.",
      },
      "Entre {Mi} y {Fa}, y entre {Si} y {Do}, el escalón es más corto: las líneas están más juntas.",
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
  // --- Con las dos manos. Cada una es para un modo (mode); si el instrumento
  // está en el otro, la guía ofrece cambiarlo.
  {
    id: "volumen",
    title: "Mano de volumen",
    goal: "Sostén una nota con la derecha y dale forma con la izquierda: crecer y apagarse.",
    mode: "classic",
    kind: "volume",
    tips: [
      "En el modo Clásico la derecha da la nota y la izquierda el volumen, como en un theremin de verdad.",
      "Empieza con la izquierda abajo (silencio), súbela despacio hasta arriba y vuelve a bajarla: una respiración.",
      "La derecha no se mueve: solo cambia el volumen.",
    ],
    liveTips: [
      "Despacio: que el sonido crezca poco a poco, como una ola.",
      "Las dos manos son independientes: la derecha, quieta; la izquierda, sube y baja.",
    ],
    notes: [7, 7, 7],
    hold: 1,
  },
  {
    id: "duo",
    title: "Dos voces",
    goal: "La izquierda sostiene el bajo y la derecha canta encima: acordes a dos manos.",
    mode: "duo",
    kind: "duo",
    tips: [
      "En el modo Dúo cada mano es una voz: la izquierda, grave; la derecha, aguda.",
      "Primero coloca la izquierda en su línea y déjala quieta; luego busca con la derecha.",
      "La barra solo se llena cuando las dos están en su nota a la vez.",
    ],
    liveTips: [
      "Mueve una mano cada vez: la otra espera quieta.",
      "Escucha cómo suenan juntas: cuando las dos afinan, el acorde se vuelve limpio.",
    ],
    left: [0, 0, 5, 7, 0],
    notes: [4, 7, 9, 11, 12],
    hold: 1,
  },
  {
    id: "vibrato",
    title: "Vibrato",
    goal: "Dar vida a una nota haciéndola temblar un poquito.",
    tips: [
      {
        duo: "Busca la nota y, cuando estés en ella, haz temblar la mano arriba y abajo, poquito y rápido.",
        classic: "Busca la nota y oscila a izquierda y derecha con un gesto pequeño y rápido.",
      },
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
  // --- Glissandi: la voz propia del theremin. De una nota a la siguiente se
  // llega deslizando, sin callar, sin volver atrás y en el tiempo indicado
  // (glide.min–glide.max segundos). La primera nota se busca como siempre.
  {
    id: "sirena",
    title: "La sirena",
    goal: "Un glissando lento: subir una octava deslizando y volver a bajar.",
    tips: [
      "El glissando es la voz más famosa del theremin: un deslizamiento continuo, sin escalones.",
      {
        duo: "Desde la primera nota, sube la mano despacio y a velocidad constante, sin callar, hasta la línea verde.",
        classic: "Desde la primera nota, mueve la mano a la derecha despacio y sin callar hasta la línea verde.",
      },
      "Tómate entre 1,5 y 4 segundos: como una sirena que sube y baja.",
    ],
    liveTips: [
      {
        duo: "Imagina que la mano sube por una rampa lisa.",
        classic: "Desliza la mano a velocidad constante.",
      },
      "Velocidad constante: ni frenazos ni acelerones.",
    ],
    notes: [0, 12, 0],
    hold: 0.6,
    glide: { min: 1.5, max: 4 },
  },
  {
    id: "portamento",
    title: "Portamento",
    goal: "Unir notas cercanas con un deslizamiento corto, como quien canta.",
    tips: [
      "Un portamento es un glissando corto que une dos notas cantando.",
      "Desliza a la siguiente nota en menos de un segundo, sin callar, y quédate quieto al llegar.",
    ],
    liveTips: [
      "Corto y suave: el deslizamiento es un adorno, la nota es lo importante.",
      "Al llegar, frena y mantén la nota.",
    ],
    notes: [0, 4, 7, 4, 0],
    hold: 0.6,
    glide: { min: 0.25, max: 1 },
  },
  {
    id: "aterrizaje",
    title: "Aterrizaje",
    goal: "Deslizar deprisa y frenar justo en la nota, sin pasarse.",
    tips: [
      "Ahora el glissando es rápido: menos de un segundo y medio.",
      "Lo difícil es frenar justo en la línea verde. Si te pasas, cuenta como volver atrás.",
    ],
    liveTips: [
      "Mira la línea antes de salir: así sabes dónde frenar.",
      "Frena un poco antes de llegar, como un coche ante un semáforo.",
    ],
    notes: [0, 12, 0, 7, 0],
    hold: 0.8,
    glide: { min: 0.3, max: 1.5 },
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
  // Glissandi: no hace falta empezar en la tónica. Se elige una nota de su
  // escala mayor que deje el mayor margen posible arriba y abajo (en Dúo, la
  // octava de la sirena no cabe en Do sin tocar el borde de la imagen).
  if (lesson.glide) {
    const MAJOR = [0, 2, 4, 5, 7, 9, 11];
    let best = null;
    for (let base = Math.ceil(lo - 2 - lowest); base + highest <= hi + 2; base++) {
      if (!MAJOR.includes((((base - tonic) % 12) + 12) % 12)) continue;
      const margin = Math.min(base + lowest - (lo - 2), hi + 2 - (base + highest));
      if (!best || margin > best.margin) best = { base, margin };
    }
    if (best) return best.base;
  }
  // No cabe entera: la centra en el rango.
  const mid = (lo + hi) / 2 - (lowest + highest) / 2;
  return Math.round((mid - tonic) / 12) * 12 + tonic;
}

// Coordenada del lienzo (X en espejo o Y) donde suena una frecuencia con
// el mapeo de la mano derecha. geom = { minFrequency, maxFrequency,
// inputLow, inputHigh } (los campos del HandMapper). null si queda fuera.
export function frequencyToImagePosition(freq, geom) {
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

// Glissando: tiempos para «Escuchar» y para los textos (p. ej. «1,5–4»).
export function glideSeconds(glide) {
  return (glide.min + glide.max) / 2;
}
export function glideRangeText(glide) {
  const n = (v) => (getLanguage() === "es" ? String(v).replace(".", ",") : String(v));
  return `${n(glide.min)}–${n(glide.max)}`;
}

// Una lección de glissandi. La primera nota se busca y se sostiene como en
// GuidedLesson; a cada una de las siguientes hay que llegar deslizando desde
// la anterior: sin callar más de glideSilenceSeconds, sin volver atrás más de
// glideBackCents y tardando entre glide.min y glide.max s. Al llegar, se
// sostiene `hold` s. Si el glissando falla, hay que volver a la nota de
// salida y repetirlo; tras glideLenientAfter fallos se acepta como salga.
// Fases: find (primera nota) → ready → sliding → hold → ready… ; retry tras un fallo.
export class GlideLesson extends GuidedLesson {
  constructor(lesson, baseMidi, rules = {}) {
    super(lesson, baseMidi, rules);
    this.glide = lesson.glide;
    this.phase = "find";
    this.fails = { fast: 0, slow: 0, broken: 0, reversed: 0, overshoot: 0 };
    this.noteFails = 0;
    this.reason = null;
    this.atStart = false;
    this.startClock = 0;
  }

  get from() { return this.index > 0 ? this.targets[this.index - 1] : null; }

  // Nota que hay que buscar ahora: la de salida si hay que volver a ella.
  get displayTarget() {
    if (this.done) return null;
    return this.phase === "retry" || (this.phase === "ready" && !this.atStart) ? this.from : this.target;
  }

  update(dt, { freq = 0, amplitude = 0, present = true } = {}) {
    if (this.phase === "find" || this.phase === "hold") {
      const snap = super.update(dt, { freq, amplitude, present });
      if (snap.advanced && !this.done) this._toReady(true);
      return this._decorate(snap);
    }
    if (this.done) return this.snapshot({ status: "done" });
    const r = this.rules;
    this.time += dt;
    this.noteTime += dt;
    const sounding = present && freq > 0 && amplitude >= r.minAmplitude;
    const midi = sounding ? freqToMidi(freq) : null;
    if (sounding) this.history.push({ t: this.time, midi });
    else this.history.length = 0;
    while (this.history.length && this.history[0].t < this.time - r.vibratoWindow) this.history.shift();
    const dir = Math.sign(this.target - this.from) || 1;
    const fromCents = midi == null ? null : (midi - this.from) * 100;
    let status;

    if (this.phase === "ready" || this.phase === "retry") {
      if (!present) status = "nohand";
      else if (midi == null) status = "silent";
      else if (Math.abs(fromCents) <= r.toleranceCents) {
        // En la nota de salida: tras un fallo hay que estar en ella un momento.
        this.startClock += dt;
        if (this.phase === "retry" && this.startClock >= 0.3) this.phase = "ready";
        if (this.phase === "ready") this.atStart = true;
        this.leaveTime = this.time;
        status = this.phase === "retry" ? "retry" : "ready";
      } else if (this.phase === "ready" && this.atStart && fromCents * dir > r.toleranceCents) {
        // Sale hacia la nota de destino: empieza el glissando.
        this.phase = "sliding";
        this.best = fromCents * dir;
        this.silence = 0;
        status = "sliding";
      } else {
        this.startClock = 0;
        if (this.phase === "ready") this.atStart = false;
        status = this.phase === "retry" ? "retry" : "return";
      }
    }

    if (this.phase === "sliding" && status !== "sliding") {
      // Fotogramas siguientes del glissando.
      if (midi == null) {
        this.silence += dt;
        status = "sliding";
        if (this.silence > r.glideSilenceSeconds) return this._fail("broken");
      } else {
        this.silence = 0;
        const progress = fromCents * dir;
        this.best = Math.max(this.best, progress);
        if (this.best - progress > r.glideBackCents) return this._fail("reversed");
        status = "sliding";
      }
    }
    if (this.phase === "sliding" && midi != null) {
      const slideTime = this.time - this.leaveTime;
      const lenient = this.noteFails >= r.glideLenientAfter;
      const total = Math.abs(this.target - this.from) * 100;
      // Llegada: a la nota o más allá (a buena velocidad se puede saltar la
      // franja de ±35 ¢ entre dos fotogramas). Pasarse más de un semitono no vale.
      if (fromCents * dir >= total - r.toleranceCents) {
        if (!lenient && fromCents * dir > total + r.closeCents) return this._fail("overshoot");
        if (!lenient && slideTime < this.glide.min) return this._fail("fast", slideTime);
        if (!lenient && slideTime > this.glide.max) return this._fail("slow", slideTime);
        // Llegó bien: ahora a sostenerla.
        this.phase = "hold";
        this.hold = 0;
        this.history = [{ t: this.time, midi }];
        status = "in";
      } else if (!lenient && slideTime > this.glide.max + 1.5) {
        return this._fail("slow", slideTime);
      }
    }

    const total = Math.abs(this.target - this.from) * 100;
    const progress = this.phase === "sliding" && midi != null
      ? Math.min(1, Math.max(0, (fromCents * dir) / total)) : 0;
    return this._decorate(this.snapshot({ status, progress }));
  }

  _toReady(atStart) {
    this.phase = "ready";
    this.atStart = atStart;
    this.startClock = 0;
    this.noteFails = 0;
    this.leaveTime = this.time;
  }

  _fail(reason, seconds = null) {
    this.fails[reason] += 1;
    this.noteFails += 1;
    this.reason = { why: reason, seconds };
    this.phase = "retry";
    this.atStart = false;
    this.startClock = 0;
    return this._decorate(this.snapshot({ status: "retry" }));
  }

  // Al terminar de sostener una nota (super._finish) se pasa a la siguiente.
  _finish(skipped) {
    super._finish(skipped);
    if (!this.done && this.index > 0) this._toReady(!skipped);
  }

  skip() {
    if (this.done) return;
    this._finish(true);
  }

  _decorate(snap) {
    return {
      ...snap,
      glide: this.glide,
      phase: this.phase,
      from: this.from,
      display: this.displayTarget,
      reason: this.reason,
      lenient: this.noteFails >= this.rules.glideLenientAfter,
      struggling: snap.struggling || (!this.done && this.noteFails >= 2),
    };
  }

  result() {
    const base = super.result();
    const failsTotal = Object.values(this.fails).reduce((s, v) => s + v, 0);
    const slides = Math.max(1, this.targets.length - 1);
    let stars = 1;
    if (base.skipped === 0 && failsTotal === 0) stars = 3;
    else if (base.skipped <= 1 && failsTotal <= slides) stars = 2;
    return { ...base, stars, glide: true, fails: { ...this.fails }, failsTotal };
  }
}

// Estado de una mano respecto a su nota: media de 1/6 s (el vibrato no
// cuenta) y si está dentro, cerca o lejos. history se va actualizando.
function handState(history, time, { freq = 0, amplitude = 0, present = false } = {}, target, r, needSound = true) {
  const sounding = present && freq > 0 && (!needSound || amplitude >= r.minAmplitude);
  if (sounding) history.push({ t: time, midi: freqToMidi(freq) });
  else history.length = 0;
  while (history.length && history[0].t < time - r.vibratoWindow) history.shift();
  const recent = history.filter((p) => p.t >= time - r.centerSeconds);
  const cents = recent.length ? (recent.reduce((s, p) => s + p.midi, 0) / recent.length - target) * 100 : null;
  let status;
  if (!present) status = "nohand";
  else if (cents == null) status = "silent";
  else if (Math.abs(cents) <= r.toleranceCents) status = "in";
  else if (cents < 0) status = cents >= -r.closeCents ? "low" : "farLow";
  else status = cents <= r.closeCents ? "high" : "farHigh";
  return { status, cents };
}
const STATUS_RANK = { nohand: 0, silent: 1, farLow: 2, farHigh: 2, low: 3, high: 3, in: 4 };

// Dos voces (modo Dúo): cada paso es una nota para la izquierda y otra para la
// derecha; la barra solo se llena con las dos afinadas a la vez.
export class DuoLesson extends GuidedLesson {
  constructor(lesson, baseMidi, rules = {}, leftBase = baseMidi - 24) {
    super(lesson, baseMidi, rules);
    this.leftTargets = lesson.left.map((offset) => leftBase + offset);
    this.leftHistory = [];
  }

  get leftTarget() { return this.leftTargets[this.index]; }
  get leftNext() { return this.leftTargets[this.index + 1]; }

  // input: { freq, amplitude, present } de la derecha y left: lo mismo de la izquierda.
  update(dt, { freq = 0, amplitude = 0, present = true, left = {} } = {}) {
    if (this.done) return this.snapshot({ status: "done", kind: "duo" });
    const r = this.rules;
    this.time += dt;
    this.noteTime += dt;
    const right = handState(this.history, this.time, { freq, amplitude, present }, this.target, r);
    const leftHand = handState(this.leftHistory, this.time, left, this.leftTarget, r);
    const both = right.status === "in" && leftHand.status === "in";
    if (both) this.hold = Math.min(this.holdSeconds, this.hold + dt);
    else this.hold = Math.max(0, this.hold - r.decay * dt);
    // La mano que más falla (a igualdad, la izquierda: se coloca primero).
    const hand = STATUS_RANK[leftHand.status] <= STATUS_RANK[right.status] ? "left" : "right";
    const status = both ? "in" : (hand === "left" ? leftHand.status : right.status);
    if (status === "nohand") this.missingTime += dt;
    else if (status === "silent") this.silentTime += dt;
    const snap = this.snapshot({
      status, hand, kind: "duo", leftTarget: this.leftTarget, leftStatus: leftHand.status, rightStatus: right.status,
    });
    if (this.hold >= this.holdSeconds) {
      this._finish(false);
      snap.advanced = true;
      snap.done = this.done;
    }
    return snap;
  }
}

// Mano de volumen (modo Clásico): la derecha sostiene la nota y la izquierda
// hace «respiraciones» (crecer y apagarse). Cada nota de la lección es una
// respiración: empieza en silencio, sube por encima de `high`, vuelve por
// debajo de `low`, tarda al menos `minSeconds` y la derecha no se sale de su
// nota más de `pitchCents`.
export const SWELL = { low: 0.12, high: 0.6, minSeconds: 1, pitchCents: 60 };

export class VolumeLesson extends GuidedLesson {
  constructor(lesson, baseMidi, rules = {}) {
    super(lesson, baseMidi, rules);
    this.swell = "start";   // start → low → rising → falling → low…
    this.swellTime = 0;
    this.swellOk = true;
    this.fails = { fast: 0, pitch: 0 };
    this.reason = null;     // { why, until } para avisar un momento tras un fallo
  }

  // input: { freq, amplitude, present } (la nota de la derecha y el volumen
  // que da la izquierda) y leftPresent.
  update(dt, { freq = 0, amplitude = 0, present = true, leftPresent = true } = {}) {
    if (this.done) return this.snapshot({ status: "done", kind: "volume" });
    const r = this.rules;
    this.time += dt;
    this.noteTime += dt;
    // La nota de la derecha se mide aunque la izquierda la tenga en silencio.
    const right = handState(this.history, this.time, { freq, amplitude, present }, this.target, r, false);
    const pitchOk = right.cents != null && Math.abs(right.cents) <= SWELL.pitchCents;
    const a = amplitude;
    let advanced = false;
    if (this.swell === "start") {
      if (a < SWELL.low) this.swell = "low";
    } else if (this.swell === "low") {
      if (a >= SWELL.low && pitchOk) { this.swell = "rising"; this.swellTime = 0; this.swellOk = true; }
    } else {
      this.swellTime += dt;
      if (!pitchOk && present) this.swellOk = false;
      if (this.swell === "rising" && a > SWELL.high) this.swell = "falling";
      else if (a < SWELL.low) {
        const complete = this.swell === "falling";
        this.swell = "low";
        if (complete) {
          if (!this.swellOk) this._swellFail("pitch");
          else if (this.swellTime < SWELL.minSeconds) this._swellFail("fast");
          else {
            this.hold = this.holdSeconds;
            this._finish(false);
            advanced = true;
          }
        }
      }
    }
    // Barra: la respiración en curso (subir = media barra, bajar = la otra media).
    let fill = 0;
    if (this.swell === "rising") fill = 0.5 * Math.min(1, a / SWELL.high);
    else if (this.swell === "falling") fill = 0.5 + 0.5 * Math.min(1, Math.max(0, (SWELL.high - a) / (SWELL.high - SWELL.low)));
    let status;
    if (!present) status = "nohand";
    else if (!leftPresent) status = "noleft";
    else if (this.reason && this.time < this.reason.until) status = this.reason.why === "fast" ? "swellFast" : "swellPitch";
    else if (!pitchOk && right.status !== "silent") status = right.status;
    else if (this.swell === "start") status = "swellStart";
    else if (this.swell === "falling") status = "swellDown";
    else status = "swellUp";
    if (status === "nohand" || status === "noleft") this.missingTime += dt;
    const snap = this.snapshot({ status, kind: "volume", rightStatus: right.status });
    snap.hold = this.done ? 1 : fill;
    if (advanced) { snap.advanced = true; snap.done = this.done; }
    return snap;
  }

  _swellFail(why) {
    this.fails[why] += 1;
    this.reason = { why, until: this.time + 1.8 };
  }

  result() {
    const base = super.result();
    const failsTotal = this.fails.fast + this.fails.pitch;
    const stars = base.skipped === 0 && failsTotal === 0 ? 3 : (base.skipped <= 1 && failsTotal <= 2 ? 2 : 1);
    return { ...base, stars, kind: "volume", fails: { ...this.fails }, failsTotal };
  }
}

// La clase que corresponde a cada lección. Para «Dos voces», baseMidi es
// { left, right } (cada mano tiene su registro).
export function createLesson(def, baseMidi, rules) {
  if (def.kind === "duo") {
    const bases = typeof baseMidi === "object" ? baseMidi : { right: baseMidi, left: baseMidi - 24 };
    return new DuoLesson(def, bases.right, rules, bases.left);
  }
  if (def.kind === "volume") return new VolumeLesson(def, baseMidi, rules);
  return def.glide ? new GlideLesson(def, baseMidi, rules) : new GuidedLesson(def, baseMidi, rules);
}

// Frase de la guía para el estado actual. ctx: { mode }.
export function coachMessage(snap, ctx = {}) {
  const name = snap.target != null ? midiName(snap.target) : "";
  const horizontal = ctx.mode === "classic";
  if (snap.kind === "volume") {
    switch (snap.status) {
      case "noleft": return { text: "Pon la mano izquierda en la imagen: es la del volumen ✋", tone: "wait" };
      case "swellStart": return { text: "Baja la mano izquierda: empieza en silencio ⬇", tone: "wait" };
      case "swellUp":
        return { text: fmt("Sube la izquierda despacio: crescendo ⬆  (la derecha, quieta en {note})", { note: name }), tone: "in" };
      case "swellDown": return { text: "Ahora bájala despacio: diminuendo ⬇", tone: "in" };
      case "swellFast": return { text: "Demasiado rápido: que crezca y se apague más despacio", tone: "far" };
      case "swellPitch":
        return { text: fmt("La derecha se movió: mantenla en {note} mientras respiras", { note: name }), tone: "far" };
      case "farLow": case "low": return { text: fmt("Derecha: muévela hacia la derecha ➡ hasta {note}", { note: name }), tone: "close" };
      case "farHigh": case "high": return { text: fmt("Derecha: muévela hacia la izquierda ⬅ hasta {note}", { note: name }), tone: "close" };
      default: break; // nohand: como siempre
    }
  }
  if (snap.kind === "duo") {
    if (snap.status === "in") return { text: "¡Las dos en su nota! Quietas…", tone: "in" };
    const left = snap.hand === "left";
    const hand = left ? "Izquierda" : "Derecha";
    const note = midiName(left ? snap.leftTarget : snap.target);
    switch (snap.status) {
      case "nohand":
        return { text: left ? "Pon también la mano izquierda delante de la cámara ✋" : "Pon la mano derecha delante de la cámara ✋", tone: "wait" };
      case "silent": return { text: fmt("{hand}: separa el pulgar y el índice para que suene", { hand }), tone: "wait" };
      case "farLow": return { text: fmt("{hand}: sube ⬆⬆  (buscas {note})", { hand, note }), tone: "far" };
      case "low": return { text: fmt("{hand}: sube un poquito ⬆", { hand }), tone: "close" };
      case "high": return { text: fmt("{hand}: baja un poquito ⬇", { hand }), tone: "close" };
      case "farHigh": return { text: fmt("{hand}: baja ⬇⬇  (buscas {note})", { hand, note }), tone: "far" };
      default: break;
    }
  }
  if (snap.glide) {
    const descending = snap.from != null && snap.target < snap.from;
    const [rise, fall] = horizontal ? ["➡", "⬅"] : ["⬆", "⬇"];
    const arrow = descending ? fall : rise;
    const from = snap.from != null ? midiName(snap.from) : "";
    const s = glideRangeText(snap.glide);
    switch (snap.status) {
      case "ready":
        return { text: fmt("Ahora desliza hasta {note} {arrow} sin callar, en {s} s", { note: name, arrow, s }), tone: "in" };
      case "sliding":
        return { text: fmt("Deslizando {arrow} sigue hasta {note}…", { note: name, arrow }), tone: "close" };
      case "return":
        return { text: fmt("Vuelve a {note} para empezar el glissando", { note: from }), tone: "wait" };
      case "retry": {
        const why = snap.reason?.why;
        const t = snap.reason?.seconds != null ? num(Math.round(snap.reason.seconds * 10) / 10, 1).replace(/[.,]0$/, "") : "";
        const text = {
          fast: fmt("Demasiado rápido ({t} s): tómate {s} s.", { t, s }),
          slow: fmt("Demasiado lento ({t} s): {s} s, sin pararte.", { t, s }),
          broken: "Se cortó el sonido: el glissando va sin callar.",
          reversed: "Has vuelto atrás: desliza siempre en la misma dirección.",
          overshoot: fmt("Te has pasado de {note}: frena un poco antes de llegar.", { note: name }),
        }[why] ?? "";
        return { text: fmt("{why} Vuelve a {note} y repítelo.", { why: text, note: from }), tone: "far" };
      }
      default:
        break; // nohand, silent y los de sostener la nota: como siempre
    }
  }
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
    case "farLow": return { text: horizontal ? fmt("Mueve la mano a la derecha ➡ (buscas {note})", { note: name }) : fmt("Sube la mano ⬆⬆  (buscas {note})", { note: name }), tone: "far" };
    case "low": return { text: horizontal ? "Mueve un poco a la derecha ➡" : "Sube un poquito ⬆", tone: "close" };
    case "high": return { text: horizontal ? "Mueve un poco a la izquierda ⬅" : "Baja un poquito ⬇", tone: "close" };
    case "farHigh": return { text: horizontal ? fmt("Mueve la mano a la izquierda ⬅ (buscas {note})", { note: name }) : fmt("Baja la mano ⬇⬇  (buscas {note})", { note: name }), tone: "far" };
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
  if (result.kind === "volume") {
    if (result.fails?.fast) advice.push("Las respiraciones, más despacio: al menos un segundo para crecer y apagarse.");
    if (result.fails?.pitch) advice.push("La derecha se movía con la izquierda: déjala quieta, con el codo apoyado si puedes.");
  }
  if (lesson.kind === "duo" && result.stars < 3) {
    advice.push("Coloca primero la izquierda y no la muevas mientras buscas con la derecha.");
  }
  if (result.glide) {
    const tips = {
      broken: pick({
        duo: "No calles durante el glissando: el pulgar y el índice, separados todo el camino.",
        classic: "No calles durante el glissando: la mano izquierda, arriba todo el camino.",
      }, mode),
      reversed: "Ve siempre en la misma dirección: frena un poco antes de llegar para no pasarte.",
      fast: "Más despacio: cuenta «uno, dos» mientras deslizas.",
      slow: "Algo más rápido y sin pararte por el camino: una rampa lisa.",
      overshoot: "Al llegar te pasabas: frena un poco antes de la línea verde.",
    };
    Object.entries(result.fails ?? {})
      .filter(([, n]) => n > 0)
      .sort((a, b) => b[1] - a[1])
      .forEach(([why]) => advice.push(tips[why]));
  }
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
