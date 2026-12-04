// AudioWorklet: fuente aditiva monofónica, band-limited y determinista.
//
// Optimización (informe interno, mejora B7): los coeficientes armónicos se
// calculan una vez por bloque de render con la frecuencia media del bloque, y
// sin(nθ) se obtiene con la recurrencia de Chebyshev
//   s_n = 2·cos θ · s_{n−1} − s_{n−2}
// en lugar de un seno, una potencia y una exponencial por armónico y muestra.
// Resultado medido: 10–21× más rápido con ≥ 74 dB de relación señal/error
// frente a la versión anterior (inaudible).
const SILENT_TIMBRE_AMPLITUDE = 0.003;
const MAX_HARMONICS = 20;
const TWO_PI = 2 * Math.PI;

// Caída espectral fija por armónico, antes recalculada en cada muestra.
const ROLLOFF = new Float64Array(MAX_HARMONICS + 1);
for (let n = 1; n <= MAX_HARMONICS; n++) ROLLOFF[n] = Math.exp(-Math.pow(n / 18, 1.4));

// Voces históricas (informe interno, mejoras B1–B2). Un pulso con ciclo de
// trabajo «Forma» pasa por un paso bajo de 2 polos fijo en Hz, «Brillo», como
// los transformadores y el condensador de tono del RCA o el BRIGHTNESS del
// Etherwave. Al estar fijo en Hz, los graves quedan ricos y los agudos se
// acercan al seno de forma natural. Más volumen ⇒ más brillo.
export const HISTORICAL_TIMBRE = {
  rca: { shape: 0.37, brightness: 0.55 },
  rockmore: { shape: 0.4, brightness: 0.45 },
  heterodyne: { shape: 0.42, brightness: 0.5 },
};

// Voz «Heterodina» (informe interno, mejora B3). Los dos osciladores de RF de
// un theremin real están débilmente acoplados y la fase de batido sigue la
// ecuación de Adler: dφ/dt = ω − K·sin φ. Con ω = √(ω_t² + K²) el batido
// suena exactamente a ω_t, y la solución es cerrada:
//   tan(φ/2) = (K + Ω·tan(ψ/2)) / ω,   ψ = fase uniforme a la nota (Ω = ω_t)
// Así no hay integración numérica ni error de afinación. φ avanza a tirones
// en los graves (onda «zumbona», rica en armónicos) y casi uniforme en los
// agudos (casi seno). El pulso de B1 se evalúa sobre φ en lugar de ψ.
export const HETERODYNE_COUPLING_HZ = 80; // 80 Hz: graves con más carácter; medios y agudos como B1

// Seno y coseno de la fase de Adler a partir de la fase uniforme ψ.
export function adlerPhase(psi, frequency, couplingHz = HETERODYNE_COUPLING_HZ) {
  const omega = Math.hypot(frequency, couplingHz);
  const kappa = couplingHz / omega;
  const rho = frequency / omega;
  const ch = Math.cos(psi / 2);
  const sh = Math.sin(psi / 2);
  const a = ch;
  const b = kappa * ch + rho * sh;
  const d = a * a + b * b;
  return { cos: (a * a - b * b) / d, sin: (2 * a * b) / d };
}
// Con poco volumen la onda se acerca al seno, como en el VCA del Etherwave,
// que deforma la onda a propósito al abrirse.
export function historicalHarmonicScale(amplitude) {
  return 0.3 + 0.7 * Math.min(1, Math.max(0, amplitude));
}
// Forma 0 → pulso estrecho del 12 % (nasal); Forma 1 → onda cuadrada del 50 % (hueca).
export function historicalDuty(shape) { return 0.12 + 0.38 * Math.min(1, Math.max(0, shape)); }
export function historicalBrightnessHz(brightness, amplitude) {
  // Brillo 0 → 350 Hz (apagado); Brillo 1 → 12 kHz (pulso sin filtrar).
  const base = 350 * Math.pow(2, 5.1 * Math.min(1, Math.max(0, brightness)));
  return base * (0.45 + 0.55 * Math.min(1, Math.max(0, amplitude)));
}

class ThereminSourceProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: "frequency", defaultValue: 220, minValue: 16, maxValue: 5000, automationRate: "a-rate" },
      { name: "detune", defaultValue: 0, minValue: -100, maxValue: 100, automationRate: "a-rate" },
      { name: "timbreAmplitude", defaultValue: 0, minValue: 0, maxValue: 1, automationRate: "k-rate" },
    ];
  }

  constructor() {
    super();
    this.phase = 0;
    this.fifthPhase = 0;
    this.octavePhase = 0;
    this.profile = "rca";
    this.previousProfile = "rca";
    this.fade = 1;
    this.creativeMorph = 0;
    // null = valores propios de cada voz histórica (HISTORICAL_TIMBRE).
    this.shape = null;
    this.brightness = null;
    this.frequencies = new Float64Array(128);
    // Glide logarítmico (mejora B8): si la voz envía objetivos «glide», la
    // frecuencia se interpola en log2(f) muestra a muestra; si no, se usa el
    // AudioParam «frequency» como antes.
    this.logFrequency = null;
    this.logTarget = null;
    this.glideCoefficient = 1;
    this.pendingGlides = [];
    // Bloqueador de continua a 5 Hz: la fase de Adler (Heterodina) no avanza
    // uniforme y el pulso adquiere un nivel medio; en las demás voces es
    // inaudible (−0,1 dB a 33 Hz).
    this.dcX = 0;
    this.dcY = 0;
    this.dcR = 1 - (2 * Math.PI * 5) / sampleRate;
    this.currentCoefficients = new Float64Array(MAX_HARMONICS + 1);
    this.previousCoefficients = new Float64Array(MAX_HARMONICS + 1);
    this.port.onmessage = ({ data }) => {
      if (data.type === "profile" && data.profile !== this.profile) {
        this.previousProfile = this.profile;
        this.profile = data.profile;
        this.fade = 0;
      } else if (data.type === "timbre") {
        this.shape = Number.isFinite(data.shape) ? data.shape : null;
        this.brightness = Number.isFinite(data.brightness) ? data.brightness : null;
      } else if (data.type === "glide") {
        // A4: con «at» (latencia constante) el objetivo espera a su momento.
        const now = typeof currentTime === "number" ? currentTime : null;
        if (Number.isFinite(data.at) && now != null && data.at > now) {
          this.pendingGlides.push(data);
          if (this.pendingGlides.length > 16) this._applyGlide(this.pendingGlides.shift());
        } else this._applyGlide(data);
      } else if (data.type === "glideOff") {
        this.logFrequency = null;
        this.logTarget = null;
      } else if (data.type === "creativeMorph") {
        this.creativeMorph = Math.min(1, Math.max(0, Number(data.value) || 0));
      }
    };
  }

  _applyDueGlides() {
    if (!this.pendingGlides.length || typeof currentTime !== "number") return;
    while (this.pendingGlides.length && this.pendingGlides[0].at <= currentTime) {
      this._applyGlide(this.pendingGlides.shift());
    }
  }

  _applyGlide(data) {
    const target = Number(data.frequency);
    if (!(target > 0)) return;
    this.logTarget = Math.log2(Math.min(5000, Math.max(16, target)));
    const tc = Math.max(0, Number(data.timeConstant) || 0);
    if (data.immediate || tc <= 0 || this.logFrequency == null) {
      this.logFrequency = this.logTarget;
      this.glideCoefficient = 1;
    } else {
      this.glideCoefficient = 1 - Math.exp(-1 / (tc * sampleRate));
    }
  }

  // Coeficientes del pulso band-limited. Devuelve el último armónico útil.
  _pulseCoefficients(target, frequency, duty, richness, maxHarmonics) {
    const safeNyquist = sampleRate * 0.46;
    const dutyNorm = Math.sin(Math.PI * duty);
    let top = 1;
    target[1] = 1;
    for (let n = 2; n <= maxHarmonics; n++) {
      // Un armónico no aparece/desaparece de golpe al cruzar Nyquist: se
      // desvanece en una banda del 18 %, evitando pequeños clics tímbricos.
      const margin = safeNyquist / (frequency * n);
      if (margin <= 1) break;
      const x = Math.min(1, Math.max(0, (margin - 1) / 0.18));
      const antiAlias = x * x * (3 - 2 * x);
      target[n] = (Math.sin(Math.PI * n * duty) / (n * dutyNorm)) * richness * ROLLOFF[n] * antiAlias;
      top = n;
    }
    return top;
  }

  // Pulso con paso bajo de 2 polos en Hz (|H| = 1 / (1 + (f/fc)²)).
  // warp > 0 (Heterodina): la fase de Adler modula sin(nφ) con un índice
  // ≈ n·warp, que abre bandas laterales; se reserva sitio bajo Nyquist para
  // ellas (regla de Carson) y así no hay aliasing en los agudos.
  _historicalCoefficients(target, frequency, duty, cornerHz, harmonicScale, warp = 0) {
    const safeNyquist = sampleRate * 0.46;
    const dutyNorm = Math.sin(Math.PI * duty);
    const r1 = frequency / cornerHz;
    const fundamentalGain = 1 / (1 + r1 * r1);
    let top = 1;
    target[1] = 1;
    for (let n = 2; n <= MAX_HARMONICS; n++) {
      const margin = safeNyquist / (frequency * (n + (warp > 0 ? 2 + 2 * n * warp : 0)));
      if (margin <= 1) break;
      const x = Math.min(1, Math.max(0, (margin - 1) / 0.18));
      const r = (n * frequency) / cornerHz;
      const lowpass = 1 / (1 + r * r) / fundamentalGain;
      target[n] = (Math.sin(Math.PI * n * duty) / (n * dutyNorm)) * lowpass * harmonicScale
        * x * x * (3 - 2 * x);
      top = n;
    }
    return top;
  }

  // Prepara los coeficientes de un perfil. Devuelve el último armónico, 0 para
  // un seno puro o −1 para el perfil experimental (que se calcula aparte).
  _profileCoefficients(profile, target, frequency, amplitude) {
    if (profile === "rca" || profile === "rockmore" || profile === "heterodyne") {
      const defaults = HISTORICAL_TIMBRE[profile];
      const duty = historicalDuty(this.shape ?? defaults.shape);
      const cornerHz = historicalBrightnessHz(this.brightness ?? defaults.brightness, amplitude);
      const warp = profile === "heterodyne"
        ? HETERODYNE_COUPLING_HZ / Math.hypot(frequency, HETERODYNE_COUPLING_HZ) : 0;
      return this._historicalCoefficients(
        target, frequency, duty, cornerHz, historicalHarmonicScale(amplitude), warp
      );
    }
    if (profile === "scifi") return this._pulseCoefficients(target, frequency, 0.31, 0.92, 20);
    if (profile === "experimental") return -1;
    return 0;
  }

  // Suma aditiva con la recurrencia de Chebyshev.
  _pulse(coefficients, top, sinPhase, twoCos) {
    let previous = 0;
    let current = sinPhase;
    let value = sinPhase;
    for (let n = 2; n <= top; n++) {
      const next = twoCos * current - previous;
      previous = current;
      current = next;
      value += coefficients[n] * current;
    }
    return value * 0.58;
  }

  _experimental(phase) {
    let value = Math.sin(phase)
      + 0.10 * Math.sin(2 * phase)
      - 0.04 * Math.sin(3 * phase)
      + 0.24 * Math.sin(4 * phase)
      + 0.16 * Math.sin(7 * phase)
      + 0.11 * Math.sin(11 * phase);
    value += 0.14 * Math.sin(this.fifthPhase) + 0.08 * Math.sin(this.octavePhase);
    return value * 0.56;
  }

  _sample(profile, top, coefficients, phase, sinPhase, twoCos, adler) {
    if (top < 0) return this._experimental(phase);
    if (top === 0) return sinPhase;
    if (profile === "heterodyne") return this._pulse(coefficients, top, adler.sin, 2 * adler.cos);
    return this._pulse(coefficients, top, sinPhase, twoCos);
  }

  process(_inputs, outputs, parameters) {
    const output = outputs[0][0];
    const frequencyValues = parameters.frequency;
    const detuneValues = parameters.detune;
    const amplitude = parameters.timbreAmplitude[0];
    // En Clásico la voz izquierda permanece creada pero silenciada. No debe
    // seguir calculando senos sin aportar señal.
    if (!Number.isFinite(amplitude) || amplitude <= SILENT_TIMBRE_AMPLITUDE) {
      // En silencio el glide sigue avanzando (como hacía el AudioParam): al
      // volver a sonar, la nota ya está donde debe y no hay barrido.
      this._applyDueGlides();
      if (this.logTarget != null) {
        this.logFrequency += (this.logTarget - this.logFrequency)
          * (1 - Math.pow(1 - this.glideCoefficient, output.length));
      }
      this.dcX = 0;
      this.dcY = 0;
      output.fill(0);
      return true;
    }
    if (this.frequencies.length < output.length) this.frequencies = new Float64Array(output.length);

    // 1.ª pasada: frecuencia efectiva por muestra y media del bloque.
    let frequencySum = 0;
    this._applyDueGlides();
    const gliding = this.logTarget != null;
    for (let i = 0; i < output.length; i++) {
      let baseFrequency;
      if (gliding) {
        this.logFrequency += (this.logTarget - this.logFrequency) * this.glideCoefficient;
        baseFrequency = Math.pow(2, this.logFrequency);
      } else baseFrequency = frequencyValues.length > 1 ? frequencyValues[i] : frequencyValues[0];
      const detune = detuneValues.length > 1 ? detuneValues[i] : detuneValues[0];
      const frequency = Math.min(5000, baseFrequency * Math.pow(2, detune / 1200));
      this.frequencies[i] = frequency;
      frequencySum += frequency;
    }
    const blockFrequency = frequencySum / output.length;

    const currentTop = this._profileCoefficients(
      this.profile, this.currentCoefficients, blockFrequency, amplitude
    );
    const fading = this.fade < 1;
    const previousTop = fading
      ? this._profileCoefficients(this.previousProfile, this.previousCoefficients, blockFrequency, amplitude)
      : currentTop;
    const morph = this.creativeMorph;
    const needsAdler = this.profile === "heterodyne" || (fading && this.previousProfile === "heterodyne");
    const adler = { sin: 0, cos: 1 };

    // 2.ª pasada: síntesis.
    for (let i = 0; i < output.length; i++) {
      const increment = TWO_PI * this.frequencies[i] / sampleRate;
      this.phase = (this.phase + increment) % TWO_PI;
      this.fifthPhase = (this.fifthPhase + increment * 1.5) % TWO_PI;
      this.octavePhase = (this.octavePhase + increment * 2.006) % TWO_PI;
      const sinPhase = Math.sin(this.phase);
      const twoCos = 2 * Math.cos(this.phase);

      if (needsAdler) {
        // Igual que adlerPhase(), sin crear objetos en el hilo de audio.
        const f = this.frequencies[i];
        const omega = Math.hypot(f, HETERODYNE_COUPLING_HZ);
        const ch = Math.cos(this.phase / 2);
        const sh = Math.sin(this.phase / 2);
        const b = (HETERODYNE_COUPLING_HZ / omega) * ch + (f / omega) * sh;
        const d = ch * ch + b * b;
        adler.cos = (ch * ch - b * b) / d;
        adler.sin = (2 * ch * b) / d;
      }
      const current = this._sample(
        this.profile, currentTop, this.currentCoefficients, this.phase, sinPhase, twoCos, adler
      );
      const previous = this.fade < 1
        ? this._sample(
          this.previousProfile, previousTop, this.previousCoefficients, this.phase, sinPhase, twoCos, adler
        )
        : current;
      const profileSample = previous * (1 - this.fade) + current * this.fade;
      const experimental = morph > 0 ? this._experimental(this.phase) : profileSample;
      const mixed = profileSample * (1 - morph) + experimental * morph;
      this.dcY = mixed - this.dcX + this.dcR * this.dcY;
      this.dcX = mixed;
      output[i] = this.dcY;
      this.fade = Math.min(1, this.fade + 1 / (sampleRate * 0.05));
    }
    return true;
  }
}

registerProcessor("theremin-source", ThereminSourceProcessor);
