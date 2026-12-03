// =============================================================================
// vibrato.js — Vibrato automático «humano» (informe interno, mejora B4)
// =============================================================================
// Un vibrato de seno perfecto suena mecánico. Este módulo decide, en cada frame
// de control, la velocidad, la profundidad y una pequeña modulación de volumen
// siguiendo lo medido en cantantes, violinistas y thereministas:
//  - velocidad ~6 Hz con variación lenta e irregular de ±8 % (Prame 1994);
//  - profundidad con variación de ±20 %; entra con retraso y crece con el
//    volumen, como hace una thereminista (Timmers & Desain 2000);
//  - acelera ~15 % al soltar la nota (Prame 1994);
//  - modulación de amplitud sincronizada (Mellody & Wakefield 2000);
//  - se retira si la mano ya hace vibrato, para no duplicarlo.
// No toca el audio: devuelve objetivos que ThereminVoice aplica a sus nodos.
// =============================================================================

const clamp01 = (value) => Math.min(1, Math.max(0, value));

export const HUMAN_VIBRATO = {
  rateJitter: 0.08,       // ±8 % de velocidad (desviación típica relativa)
  depthJitter: 0.2,       // ±20 % de profundidad
  driftTime: 0.7,         // s: lo lento que cambian esas variaciones
  releaseSpeedUp: 0.15,   // +15 % de velocidad al soltar la nota
  amDepth: 0.04,          // ±4 % de amplitud (≈ ±0,35 dB) a plena profundidad
  handWindow: 1 / 6,      // s: centro del tono para medir el vibrato de la mano
  handFullCents: 18,      // vibrato manual a partir del cual el automático se apaga
  transitionSpeed: 3,     // st/s del centro: por encima es un cambio de nota, no vibrato
  noteOnLevel: 0.05,      // volumen que inicia una nota
  noteOffLevel: 0.02,     // volumen por debajo del cual la nota termina
};

export class HumanVibrato {
  constructor({ rateHz = 6, depthCents = 34, onsetDelay = 0.4, onsetTime = 0.25, seed = 1 } = {}) {
    this.base = { rateHz, depthCents, onsetDelay, onsetTime };
    this.seed = seed >>> 0 || 1;
    this.reset();
  }

  configure({ rateHz, depthCents, onsetDelay, onsetTime } = {}) {
    if (Number.isFinite(rateHz)) this.base.rateHz = rateHz;
    if (Number.isFinite(depthCents)) this.base.depthCents = depthCents;
    if (Number.isFinite(onsetDelay)) this.base.onsetDelay = onsetDelay;
    if (Number.isFinite(onsetTime)) this.base.onsetTime = onsetTime;
  }

  reset() {
    this.noteOn = false;
    this.noteTime = 0;
    this.peakAmplitude = 0;
    this.rateDrift = 0;
    this.depthDrift = 0;
    this.history = [];
    this.previousCenter = null;
    this.handEnergy = 0;
  }

  _random() {
    this.seed = (this.seed * 1664525 + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  _gauss() {
    return Math.sqrt(-2 * Math.log(this._random() + 1e-12)) * Math.cos(2 * Math.PI * this._random());
  }

  // Profundidad (cents) del vibrato que ya hace la mano: lo que queda del tono
  // al quitarle su media de 1/6 s, como valor eficaz × √2.
  // Los cambios de nota (saltos o deslizamientos rápidos del centro) no
  // cuentan: solo la oscilación alrededor de una nota sostenida.
  _handVibratoCents(step, pitchMidi) {
    if (!Number.isFinite(pitchMidi)) return 0;
    for (const sample of this.history) sample.age += step;
    this.history.push({ age: 0, midi: pitchMidi });
    while (this.history.length > 1 && this.history[0].age >= HUMAN_VIBRATO.handWindow - 1e-6) this.history.shift();
    const center = this.history.reduce((sum, sample) => sum + sample.midi, 0) / this.history.length;
    const centerSpeed = this.previousCenter == null ? 0 : Math.abs(center - this.previousCenter) / step;
    this.previousCenter = center;
    const k = 1 - Math.exp(-step / 0.3);
    if (centerSpeed > HUMAN_VIBRATO.transitionSpeed) {
      this.handEnergy *= 1 - k; // en una transición, se olvida poco a poco
    } else {
      const residual = Math.max(-100, Math.min(100, (pitchMidi - center) * 100));
      this.handEnergy += (residual * residual - this.handEnergy) * k;
    }
    return Math.sqrt(2 * this.handEnergy);
  }

  // dt: s desde el frame anterior. amplitude: volumen 0–1 de la voz.
  // pitchMidi: tono que se está tocando (sin el vibrato automático).
  update(dt, amplitude, pitchMidi = null) {
    const step = dt > 0 ? Math.min(dt, 0.25) : 1 / 30;
    const level = clamp01(Number(amplitude) || 0);

    // Notas: empiezan al subir el volumen y terminan al bajarlo.
    if (!this.noteOn && level > HUMAN_VIBRATO.noteOnLevel) {
      this.noteOn = true;
      this.noteTime = 0;
      this.peakAmplitude = level;
    } else if (this.noteOn && level < HUMAN_VIBRATO.noteOffLevel) {
      this.noteOn = false;
    }
    if (this.noteOn) {
      this.noteTime += step;
      this.peakAmplitude = Math.max(level, this.peakAmplitude * Math.exp(-step / 1.5));
    }

    // Variaciones lentas e irregulares (proceso de Ornstein–Uhlenbeck).
    const a = Math.exp(-step / HUMAN_VIBRATO.driftTime);
    const noise = Math.sqrt(1 - a * a);
    this.rateDrift = a * this.rateDrift + noise * this._gauss();
    this.depthDrift = a * this.depthDrift + noise * this._gauss();

    const { rateHz, depthCents, onsetDelay, onsetTime } = this.base;
    const sinceOnset = this.noteTime - onsetDelay;
    const onset = this.noteOn && sinceOnset > 0 ? 1 - Math.exp(-sinceOnset / onsetTime) : 0;
    const loudness = 0.55 + 0.45 * level;
    const handCents = this._handVibratoCents(step, pitchMidi);
    const handFree = clamp01(1 - handCents / HUMAN_VIBRATO.handFullCents);
    const releasing = this.noteOn && this.peakAmplitude > 0 && level < 0.6 * this.peakAmplitude;
    const releaseFactor = releasing ? 1 + HUMAN_VIBRATO.releaseSpeedUp : 1;

    const depthScale = onset * loudness * handFree * Math.max(0, 1 + HUMAN_VIBRATO.depthJitter * this.depthDrift);
    return {
      rateHz: rateHz * (1 + HUMAN_VIBRATO.rateJitter * this.rateDrift) * releaseFactor,
      depthCents: depthCents * depthScale,
      amDepth: HUMAN_VIBRATO.amDepth * Math.min(1, depthScale),
      handVibratoCents: handCents,
    };
  }
}
