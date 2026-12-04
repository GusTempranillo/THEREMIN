// =============================================================================
// overlay.js — geometría de las guías visuales sobre el vídeo
// =============================================================================
// Mejoras C2, C3 y C6 del informe interno:
//  - C2: rejilla de notas de la escala activa (en Libre, solo la tónica).
//  - C3: estela del tono de los últimos 4 s, coloreada y con grosor distinto
//        según esté afinada o no (nunca solo color).
//  - C6: zona de juego y estado de «mano perdida»: si la mano sale por un
//        borde, fundido rápido (intención del músico); si desaparece en el
//        centro, se mantiene hasta ~380 ms con fundido suave (fallo del
//        detector).
// Todo son funciones puras: ui.js dibuja y main.js decide el audio.
// =============================================================================

import { SCALES, freqToMidi, midiToFreq, midiToNoteName, nearestScaleNote } from "./scale.js";
import { positionFromPitchNorm } from "./mapping.js";

export const GUIDES = {
  defaultOpacity: 0.7,     // deslizador «Guías» (0 = sin ayudas visuales)
  trailSeconds: 4,         // C3: duración de la estela
  trailWidthFraction: 0.3, // ancho de la estela respecto al vídeo
  trailGapSeconds: 0.15,   // un hueco mayor corta la línea
  minLabelSpacingPx: 14,   // por debajo, solo se rotula la tónica
  centerSeconds: 1 / 6,    // media de un ciclo de vibrato (no lo castiga)
  edgeMargin: 0.04,        // un punto de la mano a menos de esto toca el borde
  inTuneCents: 10,         // mismo criterio que el afinador (C1)
  closeCents: 25,
  lostLabelSeconds: 1.5,   // tiempo que se muestra el aviso de mano perdida
};

export const HAND_LOSS = {
  edgeHoldSeconds: 0.04,    // un fotograma perdido en el borde no se oye
  edgeFadeSeconds: 0.10,    // salida por el borde: silencio a los 100 ms
  centerHoldSeconds: 0.12,  // pérdida en el centro: se mantiene...
  centerFadeSeconds: 0.38,  // ...y se funde en coseno hasta 380 ms
};

const clamp01 = (v) => Math.min(1, Math.max(0, v));

// Frecuencia → altura en la imagen (0 arriba, 1 abajo) con el mismo mapeo
// logarítmico que HandMapper. Devuelve null si la frecuencia no es válida.
export function frequencyToImageY(freq, geom) {
  if (!(freq > 0) || !geom) return null;
  const { minFrequency, maxFrequency, inputLow, inputHigh } = geom;
  const span = Math.log(maxFrequency / minFrequency);
  if (!(span > 0)) return null;
  const pitchNorm = Math.log(freq / minFrequency) / span;
  return 1 - (inputLow + pitchNorm * (inputHigh - inputLow));
}

// Igual para cualquier eje: devuelve la coordenada de imagen a lo largo del
// eje del tono (y en vertical, x con la antena virtual de A5).
export function frequencyToImagePos(freq, geom) {
  if (geom?.axis !== "horizontal") return frequencyToImageY(freq, geom);
  if (!(freq > 0)) return null;
  const span = Math.log(geom.maxFrequency / geom.minFrequency);
  if (!(span > 0)) return null;
  const pitchNorm = Math.log(freq / geom.minFrequency) / span;
  if (pitchNorm < -1e-4 || pitchNorm > 1 + 1e-4) return null; // fuera de la zona de la antena
  return positionFromPitchNorm(geom, pitchNorm).x;
}

// Cómo se rotulan las líneas: «names» (nombre de la nota en la notación
// activa, ver scale.js) o «piano» (teclado dibujado en el borde).
export const GUIDE_LINE_MODES = ["scale", "c", "chromatic", "none"];
export const NOTE_NAMINGS = ["names", "piano"];

// naming «latin» o «english» fuerza una notación; si no, usa la activa.
export function noteLabel(midi, naming) {
  return midiToNoteName(midi, naming === "latin" || naming === "english" ? naming : undefined);
}

// C2: líneas de la rejilla visibles en la imagen. Modos («lines»):
//  - scale: notas de la escala elegida (en Libre, solo la tónica);
//  - c: solo los Do de cada octava;
//  - chromatic: los 12 semitonos;
//  - none: ninguna.
// Rotula todas si hay sitio; si no, solo las destacadas (tónica o Do), para
// no tapar el vídeo con texto.
export function gridLines(geom, scaleKey, tonicPc, heightPx, { lines: mode = "scale", naming } = {}) {
  if (!geom || mode === "none") return [];
  const tonic = mode === "c" ? 0 : ((Number(tonicPc) || 0) % 12 + 12) % 12;
  const intervals = mode === "chromatic" ? SCALES.chromatic
    : mode === "c" ? [0] : (SCALES[scaleKey] ?? [0]);
  const lo = Math.ceil(freqToMidi(geom.minFrequency) - 1e-3); // tolera 0,1 ¢
  const hi = Math.floor(freqToMidi(geom.maxFrequency) + 1e-3);
  const lines = [];
  for (let midi = lo; midi <= hi; midi++) {
    const degree = ((midi - tonic) % 12 + 12) % 12;
    if (!intervals.includes(degree)) continue;
    const pos = frequencyToImagePos(midiToFreq(midi), geom);
    if (pos == null || pos < -0.002 || pos > 1.002) continue;
    // «y» se conserva por compatibilidad: en horizontal es la x de la línea.
    lines.push({
      midi, y: clamp01(pos), pos: clamp01(pos), name: noteLabel(midi, naming), tonic: degree === 0, label: false,
    });
  }
  const px = Number(heightPx) || 0;
  lines.forEach((line, i) => {
    const gaps = [];
    if (i > 0) gaps.push(Math.abs(line.y - lines[i - 1].y) * px);
    if (i < lines.length - 1) gaps.push(Math.abs(lines[i + 1].y - line.y) * px);
    const spacing = gaps.length ? Math.min(...gaps) : Infinity;
    line.label = line.tonic || spacing >= GUIDES.minLabelSpacingPx;
  });
  return lines;
}

// Teclado de piano a lo largo del eje del tono, como uno real: 7 teclas
// blancas iguales y juntas por octava (12 semitonos repartidos en 7) y las
// negras encima, centradas en su semitono. El límite Si|Do de cada octava
// cae a medio semitono por debajo del Do, igual que la rejilla, así que cada
// línea de nota queda dentro de su tecla.
// Devuelve { white: [{ midi, from, to, c }], black: [{ midi, from, to }] }
// en coordenadas de imagen (0–1) a lo largo del eje.
const WHITE_PCS = [0, 2, 4, 5, 7, 9, 11];
const BLACK_PCS = [1, 3, 6, 8, 10];
const BLACK_HALF = 0.475; // media anchura de una negra, en semitonos

export function pianoKeys(geom) {
  const keys = { white: [], black: [] };
  if (!geom) return keys;
  const minM = freqToMidi(geom.minFrequency) - 1e-3; // tolera 0,1 ¢ en los extremos
  const maxM = freqToMidi(geom.maxFrequency) + 1e-3;
  // Con la antena virtual la posición solo existe dentro del rango: se recorta.
  // En vertical se deja salir (las teclas de los extremos quedan enteras).
  const horizontal = geom.axis === "horizontal";
  const pos = (m) => frequencyToImagePos(midiToFreq(horizontal ? Math.min(maxM, Math.max(minM, m)) : m), geom);
  // Solo las teclas cuya nota está en el rango (en vertical, enteras).
  const push = (list, key, lo, hi) => {
    if (key.midi < minM || key.midi > maxM) return;
    const a = pos(lo), b = pos(hi);
    if (a == null || b == null || Math.abs(b - a) < 1e-9) return;
    list.push({ ...key, from: Math.min(a, b), to: Math.max(a, b) });
  };
  for (let c = Math.floor((minM + 0.5) / 12) * 12; c - 0.5 <= maxM; c += 12) {
    WHITE_PCS.forEach((pc, i) => {
      push(keys.white, { midi: c + pc, c: pc === 0 }, c - 0.5 + (i * 12) / 7, c - 0.5 + ((i + 1) * 12) / 7);
    });
    for (const pc of BLACK_PCS) push(keys.black, { midi: c + pc }, c + pc - BLACK_HALF, c + pc + BLACK_HALF);
  }
  return keys;
}

// Desviación en cents respecto a la nota de referencia más cercana: la de la
// escala activa o, en Libre, el semitono más próximo (como el afinador).
export function tuningErrorCents(freq, scaleKey, tonicPc) {
  if (!(freq > 0)) return null;
  const midi = freqToMidi(freq);
  const intervals = SCALES[scaleKey] ?? SCALES.chromatic;
  const target = nearestScaleNote(midi, intervals, ((Number(tonicPc) || 0) % 12 + 12) % 12);
  return (midi - target) * 100;
}

// Clase de afinación para la estela: color + grosor (no solo color).
export function tuningClass(cents) {
  if (cents == null) return "none";
  const a = Math.abs(cents);
  if (a <= GUIDES.inTuneCents) return "in";
  if (a <= GUIDES.closeCents) return "close";
  return "out";
}

// C3: estela de tono. Guarda {t, freq, centerFreq} de los últimos «seconds»
// segundos. centerFreq es la media de 1/6 s: el color se decide sobre ella
// para no castigar el vibrato (informe interno, §7.2, trampa 2).
export class PitchTrail {
  constructor(seconds = GUIDES.trailSeconds) {
    this.seconds = seconds;
    this.points = [];
  }

  push(t, freq) {
    if (!Number.isFinite(t) || !(freq > 0)) return;
    const last = this.points[this.points.length - 1];
    if (last && t < last.t) this.points.length = 0; // reloj reiniciado
    const midi = freqToMidi(freq);
    let sum = midi, n = 1;
    for (let i = this.points.length - 1; i >= 0; i--) {
      const p = this.points[i];
      if (t - p.t > GUIDES.centerSeconds) break;
      sum += p.midi;
      n++;
    }
    this.points.push({ t, freq, midi, centerFreq: midiToFreq(sum / n) });
    this.prune(t);
  }

  prune(now) {
    const oldest = now - this.seconds;
    let drop = 0;
    while (drop < this.points.length && this.points[drop].t < oldest) drop++;
    if (drop) this.points.splice(0, drop);
  }

  clear() { this.points.length = 0; }

  // Tramos continuos (se cortan en los huecos) listos para dibujar.
  segments(now, gap = GUIDES.trailGapSeconds) {
    this.prune(now);
    const out = [];
    let current = [];
    for (let i = 0; i < this.points.length; i++) {
      const p = this.points[i];
      if (current.length && p.t - current[current.length - 1].t > gap) {
        out.push(current);
        current = [];
      }
      current.push(p);
    }
    if (current.length) out.push(current);
    return out;
  }
}

// C6: ¿algún punto de la mano toca el borde del encuadre?
export function handTouchesEdge(hand, margin = GUIDES.edgeMargin) {
  const points = hand?.landmarks?.length ? hand.landmarks : (hand?.palm ? [hand.palm] : []);
  for (const p of points) {
    if (p.x < margin || p.x > 1 - margin || p.y < margin || p.y > 1 - margin) return true;
  }
  return false;
}

// C6: ganancia durante una pérdida de mano. elapsed en segundos desde que
// dejó de verse; atEdge indica si salió tocando el borde.
export function handLossGain(elapsed, atEdge) {
  if (!(elapsed > 0)) return 1;
  const hold = atEdge ? HAND_LOSS.edgeHoldSeconds : HAND_LOSS.centerHoldSeconds;
  const end = atEdge ? HAND_LOSS.edgeFadeSeconds : HAND_LOSS.centerFadeSeconds;
  if (elapsed <= hold) return 1;
  if (elapsed >= end) return 0;
  const u = (elapsed - hold) / (end - hold);
  return atEdge ? 1 - u : 0.5 * (1 + Math.cos(Math.PI * u));
}

export function handLossLimit(atEdge) {
  return atEdge ? HAND_LOSS.edgeFadeSeconds : HAND_LOSS.centerFadeSeconds;
}
