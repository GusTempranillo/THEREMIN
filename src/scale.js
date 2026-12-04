// =============================================================================
// scale.js — Escalas musicales + afinación "afina al parar"
// =============================================================================
// Define las escalas, convierte frecuencia ↔ nota y aplica una ayuda de
// afinación graduable: corrige el centro del tono cuando la mano se detiene,
// respeta el vibrato y nunca introduce saltos (todo en espacio de semitonos).
// =============================================================================

import { NOTE_NAMES_ES, A4_FREQ, A4_MIDI, SCALE_TUNE } from "./config.js";

// Intervalos (en semitonos desde la tónica) de cada escala.
export const SCALES = {
  free:       null, // sin afinación (theremin puro)
  chromatic:  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  pentatonic: [0, 2, 4, 7, 9],          // pentatónica mayor
  major:      [0, 2, 4, 5, 7, 9, 11],
  minor:      [0, 2, 3, 5, 7, 8, 10],   // menor natural
};

export const SCALE_LABELS = {
  free: "Libre",
  chromatic: "Cromática",
  pentatonic: "Pentatónica",
  major: "Mayor",
  minor: "menor",
};

// --- Conversión frecuencia ↔ MIDI ↔ nota -------------------------------------
export function freqToMidi(freq) {
  return A4_MIDI + 12 * Math.log2(freq / A4_FREQ);
}
export function midiToFreq(midi) {
  return A4_FREQ * Math.pow(2, (midi - A4_MIDI) / 12);
}

// Notación de toda la interfaz: latina (Do Re Mi) o anglosajona (C D E).
// Un único interruptor la cambia en las tarjetas, el afinador, la tónica,
// las lecciones y la sobreimpresión del vídeo.
export const NOTE_NAMES_EN = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
export const NOTATIONS = ["latin", "english"];
let notation = "latin";

export function setNotation(value) {
  notation = value === "english" ? "english" : "latin";
  return notation;
}
export function getNotation() { return notation; }
export function noteNames(which = notation) {
  return which === "english" ? NOTE_NAMES_EN : NOTE_NAMES_ES;
}

// Nombre de nota + octava (MIDI 12 => Do0 / C0) en la notación activa.
export function midiToNoteName(midi, which = notation) {
  const m = Math.round(midi);
  return `${noteNames(which)[((m % 12) + 12) % 12]}${Math.floor(m / 12) - 1}`;
}

export function freqToNoteName(freq) {
  return midiToNoteName(Math.round(freqToMidi(freq)));
}

// Pasa los nombres de nota con octava de un texto («Do3–Do6», «Si2–Fa6» o
// «C3–C6») a la notación pedida. Sirve para etiquetas fijas y mensajes.
const LATIN_TO_EN = { Do: "C", Re: "D", Mi: "E", Fa: "F", Sol: "G", La: "A", Si: "B" };
const EN_TO_LATIN = { C: "Do", D: "Re", E: "Mi", F: "Fa", G: "Sol", A: "La", B: "Si" };
export function localizeNoteText(text, which = notation) {
  const s = String(text ?? "");
  return which === "english"
    ? s.replace(/\b(Do|Re|Mi|Fa|Sol|La|Si)(#?)(-?\d)/g, (_m, n, sh, o) => `${LATIN_TO_EN[n]}${sh}${o}`)
    : s.replace(/\b([A-G])(#?)(-?\d)(?![\d.,])/g, (_m, n, sh, o) => `${EN_TO_LATIN[n]}${sh}${o}`);
}

// Notas de la escala que rodean a «midi» (lo ≤ midi < hi), en MIDI.
function neighbouringScaleNotes(midi, scaleIntervals, tonicPc) {
  const notes = [];
  const baseOct = Math.floor(midi / 12);
  for (let oct = baseOct - 1; oct <= baseOct + 1; oct++) {
    for (const interval of scaleIntervals) notes.push(oct * 12 + tonicPc + interval);
  }
  notes.sort((a, b) => a - b);
  let lo = notes[0], hi = notes[notes.length - 1];
  for (let i = 0; i < notes.length - 1; i++) {
    if (notes[i] <= midi && midi < notes[i + 1]) { lo = notes[i]; hi = notes[i + 1]; break; }
  }
  return { lo, hi };
}

// Curva continua y monótona entre dos notas vecinas. amount 0 = identidad;
// amount 1 = mesetas en cada nota y una rampa estrecha en el punto medio.
export function scaleGravity(midi, scaleIntervals, tonicPc, amount) {
  const a = Math.min(1, Math.max(0, amount));
  if (a <= 0) return midi;
  const { lo, hi } = neighbouringScaleNotes(midi, scaleIntervals, tonicPc);
  const x = (midi - lo) / (hi - lo);
  const width = 1 - (1 - SCALE_TUNE.minRampWidth) * a;
  const start = 0.5 - width / 2;
  const y = Math.min(1, Math.max(0, (x - start) / width));
  return lo + y * (hi - lo);
}

export function nearestScaleNote(midi, scaleIntervals, tonicPc) {
  const { lo, hi } = neighbouringScaleNotes(midi, scaleIntervals, tonicPc);
  return midi - lo <= hi - midi ? lo : hi;
}

// Ayuda de afinación graduable (informe interno, mejoras A3 y C4).
//  - Centro del tono: media de los últimos 1/6 s (anula un vibrato de 6 Hz y
//    retrasa solo ~80 ms).
//  - Al aterrizar (centro casi quieto) se fija la nota objetivo y se corrige
//    «ayuda × error»: 50 % deja la mitad del error, 100 % lo elimina. El
//    vibrato se suma encima sin tocar.
//  - En movimiento solo actúa una «gravedad» continua (ayuda²): nunca hay
//    escaleras salvo con 100 %, que cuantiza como la Theremini al máximo.
//  - Glissando intencionado (el centro avanza en una dirección durante 0,4 s):
//    la ayuda se aparta del todo y el deslizamiento es tan continuo como en
//    Libre; al parar en una nota, vuelve a afinar. Sin esto, un glissando lento
//    se «aparcaba» en cada nota y corría hasta la siguiente (escalera).
export class ScaleTuner {
  constructor() {
    this.reset();
  }

  reset() {
    this.history = [];    // [{ age, midi }] de la ventana del centro
    this.center = null;
    this.previousCenter = null;
    this.target = null;   // nota fijada al aterrizar (MIDI)
    this.stillTime = 0;
    this.settled = false;
    this.slowRelease = false;
    this.gate = 0;        // 0 = moviéndose, 1 = nota asentada
    this.s = 0;           // ayuda efectiva aplicada (0–1), útil para pruebas
    this.trail = [];      // [{ age, center }] de la ventana del glissando
    this.calm = 0;        // s con el centro casi quieto
    this.glide = 0;       // 0 = ayuda normal, 1 = glissando (ayuda apartada)
  }

  // freq: tono continuo. _velocity: se ignora (compatibilidad). scaleKey: clave
  // de SCALES. tonicPc: 0..11. dt: s desde el frame previo. strength: 0–1.
  apply(freq, _velocity, scaleKey, tonicPc, dt, strength = 1) {
    const intervals = SCALES[scaleKey];
    const help = Math.min(1, Math.max(0, Number(strength) || 0));
    if (!intervals || help <= 0 || !Number.isFinite(freq) || freq <= 0) {
      this.reset();
      return freq; // Libre o ayuda 0 %: identidad exacta
    }

    const step = dt > 0 ? Math.min(dt, 0.25) : 1 / 30;
    const midi = freqToMidi(freq);

    // Centro: media temporal de la última ventana.
    for (const sample of this.history) sample.age += step;
    this.history.push({ age: 0, midi });
    // «age» parte de 0: con 30 fps la ventana de 1/6 s guarda exactamente 5 muestras.
    while (this.history.length > 1 && this.history[0].age >= SCALE_TUNE.centerWindow - 1e-6) this.history.shift();
    this.center = this.history.reduce((sum, sample) => sum + sample.midi, 0) / this.history.length;
    if (this.previousCenter == null) this.previousCenter = this.center;
    const speed = Math.abs(this.center - this.previousCenter) / step; // semitonos/s
    this.previousCenter = this.center;

    // ¿Glissando intencionado? Avance sostenido del centro en la ventana larga
    // (el vibrato no avanza) y sin una parada reciente. Con 100 % no se aparta:
    // la ayuda máxima es tocar solo notas de la escala.
    for (const sample of this.trail) sample.age += step;
    this.trail.push({ age: 0, center: this.center });
    while (this.trail.length > 1 && this.trail[0].age > SCALE_TUNE.glideWindow + 1e-6) this.trail.shift();
    const travel = Math.abs(this.center - this.trail[0].center);
    this.calm = speed < SCALE_TUNE.calmSpeed ? this.calm + step : 0;
    const gliding = help < 1 && travel > SCALE_TUNE.glideDistance && this.calm < SCALE_TUNE.calmTime;
    const fade = gliding ? SCALE_TUNE.glideFade : SCALE_TUNE.glideReturn;
    this.glide += ((gliding ? 1 : 0) - this.glide) * (1 - Math.exp(-step / fade));

    // Asentarse y soltarse usan umbrales distintos: el resto de vibrato que
    // queda en el centro no suelta la nota, y un glissando lento la suelta
    // despacio (sin saltos) al acercarse a la nota vecina.
    if (this.target == null) this.target = nearestScaleNote(this.center, intervals, tonicPc);
    const leftTarget = Math.abs(this.center - this.target) > 0.5 + SCALE_TUNE.hysteresis;
    this.stillTime = speed < SCALE_TUNE.settleSpeed && !gliding ? this.stillTime + step : 0;
    if (!this.settled && this.stillTime >= SCALE_TUNE.dwell && !leftTarget) this.settled = true;
    let releaseTime = SCALE_TUNE.releaseTime;
    if (this.settled && (speed > SCALE_TUNE.releaseSpeed || gliding)) this.settled = false;
    else if (this.settled && leftTarget) { this.settled = false; this.slowRelease = true; }
    if (this.slowRelease) releaseTime = SCALE_TUNE.slowReleaseTime;
    const tau = (this.settled ? SCALE_TUNE.correctionTime : releaseTime) / 3;
    this.gate += ((this.settled ? 1 : 0) - this.gate) * (1 - Math.exp(-step / tau));
    if (!this.settled && this.gate < 0.02) {
      this.gate = 0;
      this.slowRelease = false;
      this.target = nearestScaleNote(this.center, intervals, tonicPc);
    }

    const settledOffset = help * (this.target - this.center);
    const movingOffset = scaleGravity(this.center, intervals, tonicPc, help * help) - this.center;
    const keep = 1 - this.glide; // durante un glissando la ayuda se aparta
    this.s = keep * (this.gate * help + (1 - this.gate) * help * help);
    return midiToFreq(midi + keep * (this.gate * settledOffset + (1 - this.gate) * movingOffset));
  }
}
