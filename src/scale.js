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

// Nombre de nota en español + octava a partir de una frecuencia.
export function freqToNoteName(freq) {
  const midi = Math.round(freqToMidi(freq));
  const name = NOTE_NAMES_ES[((midi % 12) + 12) % 12];
  const octave = Math.floor(midi / 12) - 1; // MIDI 12 => C0 (Do0)
  return `${name}${octave}`;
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

function nearestScaleNote(midi, scaleIntervals, tonicPc) {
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

    // Asentarse y soltarse usan umbrales distintos: el resto de vibrato que
    // queda en el centro no suelta la nota, y un glissando lento la suelta
    // despacio (sin saltos) al acercarse a la nota vecina.
    if (this.target == null) this.target = nearestScaleNote(this.center, intervals, tonicPc);
    const leftTarget = Math.abs(this.center - this.target) > 0.5 + SCALE_TUNE.hysteresis;
    this.stillTime = speed < SCALE_TUNE.settleSpeed ? this.stillTime + step : 0;
    if (!this.settled && this.stillTime >= SCALE_TUNE.dwell && !leftTarget) this.settled = true;
    let releaseTime = SCALE_TUNE.releaseTime;
    if (this.settled && speed > SCALE_TUNE.releaseSpeed) this.settled = false;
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
    this.s = this.gate * help + (1 - this.gate) * help * help;
    return midiToFreq(midi + this.gate * settledOffset + (1 - this.gate) * movingOffset);
  }
}
