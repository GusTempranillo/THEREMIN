// =============================================================================
// keyboard.js — teclados alineados con el eje de tono
// =============================================================================
// Solo dibujo: un teclado a lo largo del eje del tono junto a cada mano que da
// notas (laterales en Dúo, arriba en Clásico). Usa el mismo rango y la
// misma calibración que el mapeo, así que cada tecla queda donde suena su nota. No toca el sonido ni la detección.
//
// Como un teclado real girado: 7 blancas iguales y juntas por octava (12
// semitonos repartidos en 7) y las negras encima, centradas en su semitono.
// El límite Si|Do de cada octava cae medio semitono por debajo del Do, así que
// la altura de cada nota queda dentro de su tecla.
// =============================================================================

import { freqToMidi } from "./scale.js";

const WHITE_PCS = [0, 2, 4, 5, 7, 9, 11];
const BLACK_PCS = [1, 3, 6, 8, 10];
const BLACK_HALF = 0.475; // media anchura de una negra, en semitonos

// Coordenada del lienzo de un MIDI (X en espejo o Y), sin recortar al
// rango: sirve para los bordes de las teclas de los extremos.
export function midiToImagePosition(midi, geom) {
  const lo = freqToMidi(geom.minFrequency), hi = freqToMidi(geom.maxFrequency);
  if (!(hi > lo)) return null;
  const pitchNorm = (midi - lo) / (hi - lo);
  const low = Number.isFinite(geom.inputLow) ? geom.inputLow : 0;
  const high = Number.isFinite(geom.inputHigh) ? geom.inputHigh : 1;
  return 1 - (low + pitchNorm * (high - low));
}

// { white: [{ midi, from, to, c }], black: [{ midi, from, to }] } con from < to
// en coordenadas del lienzo (0–1). Solo las teclas cuya nota está en el rango.
export function pianoKeys(geom) {
  const keys = { white: [], black: [] };
  if (!geom || !(geom.minFrequency > 0) || !(geom.maxFrequency > geom.minFrequency)) return keys;
  const minM = freqToMidi(geom.minFrequency) - 1e-3; // tolera 0,1 ¢ en los extremos
  const maxM = freqToMidi(geom.maxFrequency) + 1e-3;
  const push = (list, key, lo, hi) => {
    if (key.midi < minM || key.midi > maxM) return;
    const a = midiToImagePosition(lo, geom), b = midiToImagePosition(hi, geom);
    if (a == null || b == null || Math.abs(b - a) < 1e-9) return;
    const min = geom.axis === "x" ? 1 - geom.inputHigh : -Infinity;
    const max = geom.axis === "x" ? 1 - geom.inputLow : Infinity;
    const from = Math.max(min, Math.min(a, b));
    const to = Math.min(max, Math.max(a, b));
    if (to > from) list.push({ ...key, from, to });
  };
  for (let c = Math.floor((minM + 0.5) / 12) * 12; c - 0.5 <= maxM; c += 12) {
    WHITE_PCS.forEach((pc, i) => {
      push(keys.white, { midi: c + pc, c: pc === 0 }, c - 0.5 + (i * 12) / 7, c - 0.5 + ((i + 1) * 12) / 7);
    });
    for (const pc of BLACK_PCS) push(keys.black, { midi: c + pc }, c + pc - BLACK_HALF, c + pc + BLACK_HALF);
  }
  return keys;
}
