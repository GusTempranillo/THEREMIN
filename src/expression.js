// =============================================================================
// expression.js — amplificador de vibrato (A8) y recordatorio de descanso (C11)
// =============================================================================

// A8 (experimental): separa la banda de 4–8 Hz del tono (un paso banda de
// 2.º orden centrado en 6 Hz sobre la altura en semitonos) y la escala ×1–×3.
// Un movimiento pequeño y cómodo da un vibrato amplio; el centro de la nota y
// los deslizamientos lentos no cambian. El añadido se limita a ±1 semitono.
export const VIBRATO_AMP = { centerHz: 6, q: 1.4, maxExtraSemitones: 1 }; // banda ≈ 4–8,5 Hz

export class VibratoAmplifier {
  constructor() { this.reset(); }

  reset() {
    this.x1 = this.x2 = this.y1 = this.y2 = 0;
    this.fs = 0;
    this.started = false;
  }

  _design(fs) {
    const w0 = 2 * Math.PI * Math.min(VIBRATO_AMP.centerHz, fs * 0.45) / fs;
    const alpha = Math.sin(w0) / (2 * VIBRATO_AMP.q);
    const a0 = 1 + alpha;
    this.b0 = alpha / a0;
    this.b2 = -alpha / a0;
    this.a1 = (-2 * Math.cos(w0)) / a0;
    this.a2 = (1 - alpha) / a0;
    this.fs = fs;
  }

  // midi: altura actual (semitonos); dt: segundos desde el fotograma anterior;
  // gain: ×1 (apagado) a ×3. Devuelve la altura con el vibrato escalado.
  process(midi, dt, gain) {
    if (!Number.isFinite(midi)) return midi;
    const fs = dt > 0 ? 1 / dt : 30;
    if (!this.started || Math.abs(fs - this.fs) > this.fs * 0.15) {
      this._design(fs);
      if (!this.started) {
        this.x1 = this.x2 = midi;
        this.y1 = this.y2 = 0;
        this.started = true;
      }
    }
    const y = this.b0 * midi + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = midi;
    this.y2 = this.y1; this.y1 = y;
    if (!(gain > 1)) return midi;
    const extra = Math.max(-VIBRATO_AMP.maxExtraSemitones,
      Math.min(VIBRATO_AMP.maxExtraSemitones, (gain - 1) * y));
    return midi + extra;
  }
}

// C11: recordatorio de postura y descanso cada 12 min de juego (no de
// sesión), sin retos ni prisas. Se pospone si no se está tocando.
export const REST = { everySeconds: 12 * 60, activeAmplitude: 0.05 };
// Texto base en español; la interfaz lo traduce al mostrarlo (i18n.js).
export const REST_TEXT = "Llevas un rato tocando: baja los hombros, deja los codos a la altura de la cintura y descansa los brazos un minuto.";

export class RestReminder {
  constructor(everySeconds = REST.everySeconds) {
    this.everySeconds = everySeconds;
    this.reset();
  }

  reset() { this.active = 0; }

  // Devuelve true cuando toca recordar (y vuelve a empezar la cuenta).
  update(dt, amplitude) {
    if (!(dt > 0) || !(amplitude >= REST.activeAmplitude)) return false;
    this.active += Math.min(dt, 0.25);
    if (this.active < this.everySeconds) return false;
    this.active = 0;
    return true;
  }
}
