// =============================================================================
// pointerInput.js — tocar sin cámara: ratón, pantalla táctil o teclado (C9)
// =============================================================================
// WCAG 2.5.4 pide que lo que se maneja con movimiento también se pueda
// manejar con controles normales. Esta entrada fabrica «manos» sintéticas con
// el mismo formato que el seguimiento de MediaPipe, así todo lo demás (escala,
// ayuda, guías, grabación, Dúo/Clásico) funciona igual.
//  - Arrastrar arriba/abajo = tono; pulsar = sonar (la presión del lápiz o del
//    dedo, si el dispositivo la da, es el volumen).
//  - Teclado: ↑/↓ un semitono (Mayús: una octava), Espacio o Intro = sonar.
// =============================================================================

import { VOLUME } from "./config.js";
import { pitchNormFromPosition, positionFromPitchNorm } from "./mapping.js";

const clamp01 = (v) => Math.min(1, Math.max(0, v));
export const POINTER_DEFAULT_VOLUME = 0.8;
const HAND_SCALE = 0.1; // distancia muñeca→nudillo medio, en unidades de imagen

// Mano abierta sintética con la palma en (x, y) (coordenadas de imagen, sin
// espejo) y la pinza abierta según «volume» (0–1), como la leería mapping.js.
export function syntheticHand(x, y, volume = 1) {
  const landmarks = Array.from({ length: 21 }, () => ({ x, y, z: 0 }));
  landmarks[0] = { x, y: y + HAND_SCALE, z: 0 };                 // muñeca
  const fingers = [[5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]];
  fingers.forEach((chain, i) => {
    const fx = x + (i - 1.5) * 0.025;
    chain.forEach((index, k) => {
      landmarks[index] = { x: fx, y: y - k * 0.03, z: 0 };         // dedos extendidos
    });
  });
  const norm = Math.pow(clamp01(volume), 1 / VOLUME.curve);
  const pinch = HAND_SCALE * (VOLUME.closedRatio + norm * (VOLUME.openRatio - VOLUME.closedRatio));
  landmarks[1] = { x: x + 0.03, y: y + 0.06, z: 0 };
  landmarks[2] = { x: x + 0.05, y: y + 0.03, z: 0 };
  landmarks[3] = { x: x + 0.06, y, z: 0 };
  landmarks[4] = { x: landmarks[8].x + pinch, y: landmarks[8].y, z: 0 }; // pulgar
  return { landmarks, palm: { x, y }, score: 1, synthetic: true };
}

export class PointerInput {
  // element: zona de juego. getPitchGeometry(): geometría del tono (para los
  // pasos de semitono). getVolumeCalibration(): { silent, loud }.
  constructor(element, { getPitchGeometry, getVolumeCalibration } = {}) {
    this.element = element;
    this.getPitchGeometry = getPitchGeometry ?? (() => null);
    this.getVolumeCalibration = getVolumeCalibration ?? (() => ({ silent: 0, loud: 1 }));
    this.x = 0.3;       // coordenadas de imagen (lienzo sin espejo)
    this.y = 0.5;
    this.pressed = false;
    this.keyHeld = false;
    this.volume = 0;
    this.pointerId = null;
    this._handlers = [];
  }

  attach() {
    const on = (target, type, fn, opts) => {
      target.addEventListener(type, fn, opts);
      this._handlers.push([target, type, fn, opts]);
    };
    this.element.style.touchAction = "none";
    on(this.element, "pointerdown", (e) => {
      this.pointerId = e.pointerId;
      this.element.setPointerCapture?.(e.pointerId);
      this.pressed = true;
      this._move(e);
      e.preventDefault();
    });
    on(this.element, "pointermove", (e) => {
      if (this.pointerId == null || e.pointerId === this.pointerId) this._move(e);
    });
    const release = (e) => {
      if (e.pointerId !== this.pointerId) return;
      this.pressed = false;
      this.pointerId = null;
    };
    on(this.element, "pointerup", release);
    on(this.element, "pointercancel", release);
    on(window, "keydown", (e) => this._key(e, true));
    on(window, "keyup", (e) => this._key(e, false));
  }

  detach() {
    for (const [target, type, fn, opts] of this._handlers) target.removeEventListener(type, fn, opts);
    this._handlers = [];
    this.element.style.touchAction = "";
    this.pressed = false;
    this.keyHeld = false;
  }

  _move(e) {
    const rect = this.element.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    // El vídeo y el lienzo van en espejo: x de pantalla → 1 − x de imagen.
    this.x = clamp01(1 - (e.clientX - rect.left) / rect.width);
    this.y = clamp01((e.clientY - rect.top) / rect.height);
    const pressure = Number(e.pressure);
    // El ratón informa 0,5 fijo al pulsar: se usa el volumen por defecto.
    this.volume = pressure > 0 && pressure !== 0.5 ? clamp01(pressure * 1.25) : POINTER_DEFAULT_VOLUME;
  }

  _key(e, down) {
    const tag = (e.target?.tagName ?? "").toLowerCase();
    if (["input", "select", "textarea", "button"].includes(tag) || e.target?.isContentEditable) return;
    if (e.key === " " || e.key === "Enter") {
      this.keyHeld = down;
      if (down) this.volume = POINTER_DEFAULT_VOLUME;
      e.preventDefault();
    } else if (down && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      this.stepSemitones((e.key === "ArrowUp" ? 1 : -1) * (e.shiftKey ? 12 : 1));
      e.preventDefault();
    }
  }

  // Sube o baja la posición del tono un número de semitonos (en vertical o,
  // con la antena virtual, en horizontal).
  stepSemitones(semitones) {
    const g = this.getPitchGeometry();
    if (!g) return;
    const span = 12 * Math.log2(g.maxFrequency / g.minFrequency);
    const current = pitchNormFromPosition(g, { x: this.x, y: this.y });
    const next = positionFromPitchNorm(g, clamp01(current + semitones / span));
    if (next.x != null) this.x = clamp01(next.x);
    if (next.y != null) this.y = clamp01(next.y);
  }

  // Manos sintéticas del fotograma actual (mismo formato que HandTracking).
  // En Dúo solo suena la voz derecha; en Clásico la izquierda da el volumen.
  frame(mode = "classic") {
    const sounding = this.pressed || this.keyHeld;
    const volume = sounding ? this.volume || POINTER_DEFAULT_VOLUME : 0;
    const { silent, loud } = this.getVolumeCalibration();
    const volumeY = 1 - (silent + volume * (loud - silent));
    return {
      right: syntheticHand(this.x, this.y, volume),
      left: mode === "duo" ? null : syntheticHand(0.8, clamp01(volumeY), 1),
    };
  }
}
