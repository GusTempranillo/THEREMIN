// =============================================================================
// mapping.js — landmarks → frecuencia (log) y volumen (pinza)
// =============================================================================
// Convierte la señal cruda de una mano en frecuencia y volumen. Mantiene el
// estado de suavizado (One Euro) por mano y el cálculo de velocidad vertical
// (necesario para el modo escala "afina al parar").
// =============================================================================

import { OneEuroFilter } from "./oneEuro.js";
import { ONE_EURO, PITCH_RANGE, VOLUME } from "./config.js";

const clamp01 = (v) => Math.min(1, Math.max(0, v));

// A6: curva del volumen. curve 0 = suave (v², más recorrido en piano),
// 0,5 = lineal, 1 = rápida (√v, llega antes al forte).
export function volumeCurveExponent(curve = 0.5) {
  const c = Number.isFinite(curve) ? clamp01(curve) : 0.5;
  return Math.pow(2, (0.5 - c) * 2);
}

export function shapeVolume(volume, curve = 0.5) {
  return Number.isFinite(volume) ? Math.pow(clamp01(volume), volumeCurveExponent(curve)) : 0;
}

// A5: «antena virtual». El tono depende de la distancia horizontal de la
// palma a una varilla dibujada cerca del borde (como el theremin físico).
// linealidad 1 = octavas repartidas por igual; 0 = curva del instrumento
// real, con las notas apretadas cerca de la antena (u² con u = cercanía).
export const ANTENNA = { rodX: 0.05, span: 0.52, linearity: 1 };
export function antennaExponent(linearity = 1) {
  return 1 + (1 - (Number.isFinite(linearity) ? clamp01(linearity) : 1));
}

// Posición de la palma (imagen, 0–1) → altura tonal normalizada (0 grave, 1 agudo).
export function pitchNormFromPosition(geom, palm) {
  if (geom.axis === "horizontal") {
    const d = clamp01((palm.x - geom.rodX) / geom.span);
    return Math.pow(1 - d, antennaExponent(geom.linearity));
  }
  return clamp01(((1 - palm.y) - geom.inputLow) / (geom.inputHigh - geom.inputLow));
}

// Inversa: altura tonal normalizada → posición en la imagen ({ x } o { y }).
export function positionFromPitchNorm(geom, pitchNorm) {
  if (geom.axis === "horizontal") {
    const u = Math.pow(clamp01(pitchNorm), 1 / antennaExponent(geom.linearity));
    return { x: geom.rodX + (1 - u) * geom.span };
  }
  return { y: 1 - (geom.inputLow + pitchNorm * (geom.inputHigh - geom.inputLow)) };
}

// A6: puño. Distancia muñeca→punta frente a muñeca→nudillo de los cuatro
// dedos; basta con que uno siga extendido para que no sea puño. Medido con
// MediaPipe: puño 0,80–0,85; mano abierta o señalando ≥ 1,8.
export const FIST = { closeBelow: 1.05, openAbove: 1.25 };

export function fingerExtension(landmarks) {
  if (!landmarks || landmarks.length < 21) return null;
  const wrist = landmarks[0];
  let max = 0;
  for (const [tip, mcp] of [[8, 5], [12, 9], [16, 13], [20, 17]]) {
    const ratio = dist2D(landmarks[tip], wrist) / (dist2D(landmarks[mcp], wrist) || 1e-6);
    if (ratio > max) max = ratio;
  }
  return max;
}

function dist2D(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

// Estado de mapeo de una mano (uno por "left"/"right" o por la voz clásica).
export class HandMapper {
  // rangeKey: "left" | "right" | "classic"
  constructor(rangeKey) {
    this.range = PITCH_RANGE[rangeKey];
    this.minFrequency = this.range.fBase;
    this.maxFrequency = this.range.fBase * Math.pow(2, this.range.octaves);
    this.inputLow = 0;
    this.inputHigh = 1;
    this.axis = "vertical";
    this.predict = false;
    this._holt = null;
    this.antenna = { ...ANTENNA };
    this.yFilter = new OneEuroFilter(ONE_EURO.position);
    this.apertureFilter = new OneEuroFilter(ONE_EURO.aperture);
    this.velFilter = new OneEuroFilter({ minCutoff: 2.5, beta: 0.0, dCutoff: 1.0 });
    this._prevYNorm = null;
    this._prevT = null;
    this.fist = false;
  }

  // A4: predicción (doble suavizado exponencial de Holt) limitada a un
  // fotograma: nunca adelanta más que el último paso medido y se anula si
  // la mano frena del todo o cambia de sentido, para no pasarse al parar.
  setPrediction(enabled) {
    this.predict = Boolean(enabled);
    this._holt = null;
  }

  _predictOneFrame(x) {
    if (this._holt == null) {
      this._holt = { level: x, trend: 0, prev: x };
      return x;
    }
    const h = this._holt;
    const level = 0.6 * x + 0.4 * (h.level + h.trend);
    h.trend = 0.4 * (level - h.level) + 0.6 * h.trend;
    h.level = level;
    const step = x - h.prev;
    h.prev = x;
    let ahead = h.trend;
    if (Math.abs(step) < 1e-7 || Math.sign(ahead) !== Math.sign(step)) ahead = 0;
    else if (Math.abs(ahead) > Math.abs(step)) ahead = step;
    return x + ahead;
  }

  reset() {
    this._holt = null;
    this.fist = false;
    this.yFilter.reset();
    this.apertureFilter.reset();
    this.velFilter.reset();
    this._prevYNorm = null;
    this._prevT = null;
  }

  // Configura en caliente la extensión vertical usada por el tono. En cámara,
  // arriba (Y pequeña) es agudo y abajo (Y grande) es grave.
  setPitchConfig({
    minHz,
    maxHz,
    inputLow = this.inputLow,
    inputHigh = this.inputHigh,
  }) {
    if (!Number.isFinite(minHz) || !Number.isFinite(maxHz) || minHz <= 0 || maxHz <= minHz) {
      throw new RangeError("El rango de tono debe cumplir 0 < mínimo < máximo.");
    }
    this.minFrequency = minHz;
    this.maxFrequency = maxHz;
    this.inputLow = Number.isFinite(inputLow) ? inputLow : 0;
    this.inputHigh = Number.isFinite(inputHigh) && Math.abs(inputHigh - this.inputLow) > 1e-4
      ? inputHigh
      : 1;
    this.reset();
  }

  // Suavizado de la posición medido en la calibración (A2): { minCutoff, beta }.
  // null vuelve a los valores de config.js.
  setPositionSmoothing(params) {
    const p = params && Number.isFinite(params.minCutoff) ? params : {};
    this.yFilter = new OneEuroFilter({
      ...ONE_EURO.position,
      ...(Number.isFinite(p.minCutoff) ? { minCutoff: p.minCutoff } : {}),
      ...(Number.isFinite(p.beta) ? { beta: p.beta } : {}),
    });
  }

  // A5: eje del tono. "vertical" (por defecto) o "horizontal" (antena virtual).
  setAxis(axis, { linearity } = {}) {
    const next = axis === "horizontal" ? "horizontal" : "vertical";
    if (Number.isFinite(linearity)) this.antenna.linearity = clamp01(linearity);
    if (next !== this.axis) {
      this.axis = next;
      this.reset();
    }
  }

  // Geometría del mapeo de tono, para dibujar la rejilla de notas en pantalla.
  geometry() {
    return {
      axis: this.axis,
      minFrequency: this.minFrequency,
      maxFrequency: this.maxFrequency,
      inputLow: this.inputLow,
      inputHigh: this.inputHigh,
      rodX: this.antenna.rodX,
      span: this.antenna.span,
      linearity: this.antenna.linearity,
    };
  }

  // hand: { landmarks, palm }. tSeconds: marca de tiempo en segundos.
  // Devuelve { frequency, volume, yNorm, velocity }.
  process(hand, tSeconds) {
    // --- Tono: altura de la palma; nunca se cuantiza en modo Libre -----------
    const horizontal = this.axis === "horizontal";
    const positionRaw = horizontal ? hand.palm.x : hand.palm.y;
    const positionFiltered = this.yFilter.filter(positionRaw, tSeconds);
    const geom = this.geometry();
    // A4: predicción opcional de un fotograma (solo para el tono que suena).
    const positionPlayed = this.predict ? this._predictOneFrame(positionFiltered) : positionFiltered;
    const pitchNorm = pitchNormFromPosition(geom, { x: positionPlayed, y: positionPlayed });
    const pitchNormMeasured = this.predict
      ? pitchNormFromPosition(geom, { x: positionFiltered, y: positionFiltered }) : pitchNorm;
    const frequency = this.minFrequency
      * Math.pow(this.maxFrequency / this.minFrequency, pitchNorm);

    // --- Volumen: pinza pulgar(4)–índice(8) normalizada por escala de mano(0-9) ---
    const pinch = dist2D(hand.landmarks[4], hand.landmarks[8]);
    const handScale = dist2D(hand.landmarks[0], hand.landmarks[9]) || 1e-6;
    const ratioRaw = pinch / handScale;
    const ratioFiltered = this.apertureFilter.filter(ratioRaw, tSeconds);
    const norm = clamp01(
      (ratioFiltered - VOLUME.closedRatio) / (VOLUME.openRatio - VOLUME.closedRatio)
    );
    const volume = Math.pow(norm, VOLUME.curve); // curva perceptual v^1.3

    // --- Velocidad en el eje de tono, para el modo escala -------------------
    let velocity = 0;
    if (this._prevYNorm != null && this._prevT != null && tSeconds > this._prevT) {
      const dt = tSeconds - this._prevT;
      const rawVel = Math.abs(pitchNormMeasured - this._prevYNorm) / dt;
      velocity = this.velFilter.filter(rawVel, tSeconds);
    } else {
      this.velFilter.filter(0, tSeconds);
    }
    this._prevYNorm = pitchNormMeasured;
    this._prevT = tSeconds;

    // --- Puño (con histéresis) -----------------------------------------------
    const extension = fingerExtension(hand.landmarks);
    if (extension != null) {
      this.fist = this.fist ? extension < FIST.openAbove : extension < FIST.closeBelow;
    }

    return {
      frequency,
      volume,
      yNorm: pitchNorm,
      pitchNorm,
      velocity,
      fist: this.fist,
    };
  }
}
