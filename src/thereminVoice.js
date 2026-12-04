// =============================================================================
// thereminVoice.js — voz RCA/Rockmore y voz Sci‑Fi band-limited
// =============================================================================
// La voz RCA usa siete PeriodicWave en paralelo, medidas conceptualmente por
// registro. Las ondas graves son ricas y de balance tipo pulso redondeado; las
// agudas pierden armónicos hasta aproximarse a una senoide. Las anclas tienen
// la misma energía y el crossfade es lineal (suenan en fase), así que el nivel
// no ondula entre registros.
// =============================================================================

import { DEFAULT_SOUND_PRESET, SOUND_PRESETS, isHistoricalProfile } from "./config.js";
import {
  continuousPitchTransition,
  scheduleContinuousFrequency,
  updateFrameIntervalEstimate,
} from "./pitchTrajectory.js";
import { HumanVibrato } from "./vibrato.js";

// Frecuencias de las siete anclas del motor de respaldo (Do1–Do7).
const RCA_ANCHORS = [32.703, 65.41, 130.81, 261.63, 523.25, 1046.5, 2093.0]
  .map((frequency) => ({ frequency }));

const clamp01 = (value) => Math.min(1, Math.max(0, value));

// Modo «altavoces pequeños» (B5). Un altavoz de portátil apenas reproduce
// por debajo de ~150 Hz: se añaden armónicos de los graves (el oído
// reconstruye la fundamental ausente) y se atenúan con suavidad los
// registros medios y agudos para igualar la sonoridad.
export const SMALL_SPEAKERS = {
  exciterCrossoverHz: 160,  // por debajo se excita, por encima se suma
  exciterFullHz: 150,       // fundamental con excitador completo...
  exciterOffHz: 230,        // ...y sin excitador
  exciterGain: 1.1,
  tiltFromHz: 110,          // inclinación: 0 dB aquí...
  tiltDbPerOctave: -0.75,   // ...y −0,75 dB por octava hacia el agudo
  tiltMaxDb: -3,
};

export function smallSpeakerTiltDb(hz) {
  if (!(hz > 0)) return 0;
  const octaves = Math.log2(hz / SMALL_SPEAKERS.tiltFromHz);
  return Math.max(SMALL_SPEAKERS.tiltMaxDb, Math.min(0, octaves * SMALL_SPEAKERS.tiltDbPerOctave));
}

export function smallSpeakerExciterAmount(hz) {
  if (!(hz > 0)) return 0;
  const { exciterFullHz: full, exciterOffHz: off } = SMALL_SPEAKERS;
  return clamp01((off - hz) / (off - full));
}

// Rectificación de onda completa + cúbica suave: pares (2f, 4f) e impares (3f).
function exciterCurve(size = 2048) {
  const curve = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    const x = (i / (size - 1)) * 2 - 1;
    curve[i] = 0.75 * Math.abs(x) + 0.45 * x * x * x;
  }
  return curve;
}

// --- Timbre de las voces históricas (RCA/Rockmore) ---------------------------
// MISMA fórmula que theremin-worklet.js (el Worklet no puede importarse aquí):
// pulso con ciclo de trabajo «Forma» y paso bajo de 2 polos fijo en Hz,
// «Brillo»; con poco volumen la onda se acerca al seno. tests/voice.test.mjs
// comprueba que ambas implementaciones coinciden.
export function historicalDuty(shape) { return 0.12 + 0.38 * clamp01(shape); }
export function historicalBrightnessHz(brightness, amplitude) {
  return 350 * Math.pow(2, 5.1 * clamp01(brightness)) * (0.45 + 0.55 * clamp01(amplitude));
}
export function historicalHarmonicScale(amplitude) { return 0.3 + 0.7 * clamp01(amplitude); }

// Coeficientes (senos) de la voz histórica, relativos al fundamental.
export function historicalHarmonics(frequency, timbre, amplitude = 1, harmonics = 20) {
  const duty = historicalDuty(timbre.shape);
  const cornerHz = historicalBrightnessHz(timbre.brightness, amplitude);
  const scale = historicalHarmonicScale(amplitude);
  const dutyNorm = Math.sin(Math.PI * duty);
  const r1 = frequency / cornerHz;
  const fundamentalGain = 1 / (1 + r1 * r1);
  const imag = new Float32Array(harmonics + 1);
  imag[1] = 1;
  for (let n = 2; n <= harmonics; n++) {
    const r = (n * frequency) / cornerHz;
    imag[n] = (Math.sin(Math.PI * n * duty) / (n * dutyNorm)) * (1 / (1 + r * r) / fundamentalGain) * scale;
  }
  return imag;
}

function waveformStats(imag, points = 2048) {
  let peak = 0, energy = 0;
  for (let i = 0; i < points; i++) {
    const phase = (2 * Math.PI * i) / points;
    let value = 0;
    for (let n = 1; n < imag.length; n++) value += imag[n] * Math.sin(n * phase);
    peak = Math.max(peak, Math.abs(value));
    energy += value * value;
  }
  return { peak, rms: Math.sqrt(energy / points) };
}

// Todas las anclas con la MISMA energía (RMS) y ningún pico por encima de 1.
// La normalización automática de PeriodicWave igualaba picos, no sonoridad, y
// producía un rizado de ~8 dB a lo largo del registro (informe interno §3.6).
export function normalizedRcaAnchorCoefficients(timbre = SOUND_PRESETS.rca.timbre) {
  const raw = RCA_ANCHORS.map(({ frequency }) => historicalHarmonics(frequency, timbre));
  const stats = raw.map((imag) => waveformStats(imag));
  const targetRms = Math.min(...stats.map(({ peak, rms }) => rms / peak));
  return raw.map((imag, i) => imag.map((value) => (value * targetRms) / stats[i].rms));
}

// Pesos de mezcla entre las dos anclas vecinas. Las anclas suenan en fase, así
// que el fundido es LINEAL: uno equal-power (cos/sen) sumaba +3 dB en el centro.
export function rcaCrossfadeWeights(hz) {
  const logHz = Math.log2(hz);
  let lower = 0;
  while (
    lower < RCA_ANCHORS.length - 2
    && logHz > Math.log2(RCA_ANCHORS[lower + 1].frequency)
  ) lower++;
  const lowLog = Math.log2(RCA_ANCHORS[lower].frequency);
  const highLog = Math.log2(RCA_ANCHORS[lower + 1].frequency);
  const mix = clamp01((logHz - lowLog) / (highLog - lowLog));
  return { lower, upper: lower + 1, lowerWeight: 1 - mix, upperWeight: mix };
}

function buildRcaWave(ctx, imag) {
  const real = new Float32Array(imag.length);
  return ctx.createPeriodicWave(real, imag, { disableNormalization: true });
}

function buildSciFiWave(ctx) {
  const harmonics = 40;
  const duty = 0.31;
  const real = new Float32Array(harmonics + 1);
  const imag = new Float32Array(harmonics + 1);
  const fundamental = Math.abs(Math.sin(Math.PI * duty) / Math.PI) || 1;
  for (let n = 1; n <= harmonics; n++) {
    const pulse = Math.sin(Math.PI * n * duty) / (Math.PI * n * fundamental);
    const roundedEdge = Math.exp(-Math.pow((n - 1) / 16, 1.3));
    imag[n] = pulse * roundedEdge;
  }
  imag[1] = 1;
  return ctx.createPeriodicWave(real, imag, { disableNormalization: false });
}

function buildExperimentalWave(ctx) {
  const real = new Float32Array(25);
  const imag = new Float32Array(25);
  // Serie deliberadamente discontinua: fundamental sólida, segundo armónico
  // contenido y "islas" en 4º/7º/11º que producen un brillo hueco, no metálico.
  const partials = [0, 1, 0.10, -0.04, 0.24, 0.03, -0.08, 0.16, 0.02, -0.05, 0.08, 0.11];
  for (let n = 1; n < imag.length; n++) {
    const specified = partials[n] ?? (0.055 / Math.pow(n / 12, 1.35));
    imag[n] = specified * Math.exp(-Math.pow(n / 22, 1.7));
  }
  return ctx.createPeriodicWave(real, imag, { disableNormalization: false });
}

export class ThereminVoice {
  constructor(audioCtx, destination, options = {}) {
    this.ctx = audioCtx;
    this.destination = destination;
    this.maxGain = options.maxGain ?? 0.82;
    this.useWorklet = Boolean(options.useWorklet);
    this.workletNode = null;
    this.targetFreq = options.baseFreq ?? 220;
    this.targetAmp = 0;
    this.currentGainTarget = 0;
    this.controlIntervalEstimate = 1 / 30;
    this.presetKey = DEFAULT_SOUND_PRESET;
    this.started = false;
    this.vibratoActive = false;
    this.filterEnabled = true;
    this.creativeMorph = 0;
    this.timbre = null; // null = Forma/Brillo propios del preset
    this.controlResponse = {
      pitchGlideSeconds: null,
      volumeResponseSeconds: null,
    };

    this.mixGain = audioCtx.createGain();
    this.mixGain.gain.value = 0.58;

    this.shaper = audioCtx.createWaveShaper();
    // 2× elimina la mayor parte de la aspereza de la saturación sin duplicar
    // innecesariamente la carga que ya asume el AudioWorklet en tiempo real.
    this.shaper.oversample = "2x";
    this.shaper.curve = this._asymmetricCurve(1.55, 1.22, 0.91);

    this.dcBlock = audioCtx.createBiquadFilter();
    this.dcBlock.type = "highpass";
    this.dcBlock.frequency.value = 18;
    this.dcBlock.Q.value = 0.707;

    this.formantLow = audioCtx.createBiquadFilter();
    this.formantLow.type = "peaking";
    this.formantLow.frequency.value = 720;
    this.formantLow.Q.value = 0.72;
    this.formantLow.gain.value = 1.8;

    this.formantHigh = audioCtx.createBiquadFilter();
    this.formantHigh.type = "peaking";
    this.formantHigh.frequency.value = 1450;
    this.formantHigh.Q.value = 0.85;
    this.formantHigh.gain.value = 1.1;

    this.lowpass = audioCtx.createBiquadFilter();
    this.lowpass.type = "lowpass";
    this.lowpass.frequency.value = 4600;
    this.lowpass.Q.value = 0.64;

    this.voiceGain = audioCtx.createGain();
    this.voiceGain.gain.value = 0;
    // Modulación de volumen del vibrato automático (±4 % como máximo).
    this.tremoloGain = audioCtx.createGain();
    this.tremoloGain.gain.value = 1;
    this.tremoloDepth = audioCtx.createGain();
    this.tremoloDepth.gain.value = 0;
    this.humanVibrato = new HumanVibrato({ seed: Math.floor(Math.random() * 4294967295) });

    // B5: rama de excitador de graves (en paralelo, antes del volumen) y
    // ganancia de compensación por registro (después). Desactivados = neutros.
    this.smallSpeakers = false;
    this.registerGain = audioCtx.createGain();
    this.registerGain.gain.value = 1;
    this.exciterLowpass = audioCtx.createBiquadFilter();
    this.exciterLowpass.type = "lowpass";
    this.exciterLowpass.frequency.value = SMALL_SPEAKERS.exciterCrossoverHz;
    this.exciterLowpass.Q.value = 0.707;
    this.exciterShaper = audioCtx.createWaveShaper();
    this.exciterShaper.curve = exciterCurve();
    this.exciterShaper.oversample = "2x";
    this.exciterHighpass = audioCtx.createBiquadFilter();
    this.exciterHighpass.type = "highpass";
    this.exciterHighpass.frequency.value = SMALL_SPEAKERS.exciterCrossoverHz;
    this.exciterHighpass.Q.value = 0.707;
    this.exciterGain = audioCtx.createGain();
    this.exciterGain.gain.value = 0;

    this.mixGain
      .connect(this.shaper)
      .connect(this.dcBlock)
      .connect(this.formantLow)
      .connect(this.formantHigh)
      .connect(this.lowpass)
      .connect(this.voiceGain)
      .connect(this.tremoloGain)
      .connect(this.registerGain)
      .connect(destination);
    this.lowpass
      .connect(this.exciterLowpass)
      .connect(this.exciterShaper)
      .connect(this.exciterHighpass)
      .connect(this.exciterGain)
      .connect(this.voiceGain);

    this.rcaSources = [];
    this.sciFiSource = null;
    this.sciFiDrive = audioCtx.createWaveShaper();
    this.sciFiDrive.curve = this._asymmetricCurve(2.25, 1.65, 0.94);
    this.sciFiDrive.oversample = "4x";
    this.sciFiGain = null;
    this.experimentalSources = [];
    this.experimentalProfileGain = null;
    this.orbitLfo = null;
    this.orbitDepth = null;
    this.lfo = null;
    this.vibratoDepth = null;
  }

  _asymmetricCurve(positiveDrive, negativeDrive, negativeLevel) {
    const curve = new Float32Array(4096);
    const positiveNorm = Math.tanh(positiveDrive);
    const negativeNorm = Math.tanh(negativeDrive);
    for (let i = 0; i < curve.length; i++) {
      const x = (i / (curve.length - 1)) * 2 - 1;
      curve[i] = x >= 0
        ? Math.tanh(positiveDrive * x) / positiveNorm
        : negativeLevel * Math.tanh(negativeDrive * x) / negativeNorm;
    }
    return curve;
  }

  start() {
    if (this.started) return;
    const now = this.ctx.currentTime;

    this.lfo = this.ctx.createOscillator();
    this.lfo.type = "sine";
    this.vibratoDepth = this.ctx.createGain();
    this.vibratoDepth.gain.value = 0;
    this.lfo.connect(this.vibratoDepth);
    this.lfo.connect(this.tremoloDepth).connect(this.tremoloGain.gain);

    if (this.useWorklet) {
      this.workletNode = new AudioWorkletNode(this.ctx, "theremin-source", {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [1],
      });
      this.workletNode.connect(this.mixGain);
      this.vibratoDepth.connect(this.workletNode.parameters.get("detune"));
      this.workletNode.parameters.get("frequency").setValueAtTime(this.targetFreq, now);
      this.workletNode.port.postMessage({ type: "glide", frequency: this.targetFreq, immediate: true });
      this.lfo.start(now);
      this.started = true;
      this.setPreset(this.presetKey, true);
      this.setFrequency(this.targetFreq, true);
      return;
    }

    const anchorCoefficients = normalizedRcaAnchorCoefficients(this._historicalTimbre());
    for (const [index, anchor] of RCA_ANCHORS.entries()) {
      const oscillator = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      oscillator.setPeriodicWave(buildRcaWave(this.ctx, anchorCoefficients[index]));
      oscillator.frequency.setValueAtTime(this.targetFreq, now);
      gain.gain.value = 0;
      oscillator.connect(gain).connect(this.mixGain);
      this.vibratoDepth.connect(oscillator.detune);
      oscillator.start(now);
      this.rcaSources.push({ oscillator, gain, anchor });
    }

    const sciFiOscillator = this.ctx.createOscillator();
    sciFiOscillator.setPeriodicWave(buildSciFiWave(this.ctx));
    sciFiOscillator.frequency.setValueAtTime(this.targetFreq, now);
    this.sciFiGain = this.ctx.createGain();
    this.sciFiGain.gain.value = 0;
    sciFiOscillator.connect(this.sciFiDrive).connect(this.sciFiGain).connect(this.mixGain);
    this.vibratoDepth.connect(sciFiOscillator.detune);
    sciFiOscillator.start(now);
    this.sciFiSource = sciFiOscillator;

    const experimentalBus = this.ctx.createGain();
    experimentalBus.gain.value = 0.82;
    this.experimentalProfileGain = this.ctx.createGain();
    this.experimentalProfileGain.gain.value = 0;
    experimentalBus.connect(this.experimentalProfileGain).connect(this.mixGain);

    const experimentalMain = this.ctx.createOscillator();
    experimentalMain.setPeriodicWave(buildExperimentalWave(this.ctx));
    const experimentalMainGain = this.ctx.createGain();
    experimentalMainGain.gain.value = 0.86;
    experimentalMain.connect(experimentalMainGain).connect(experimentalBus);

    const experimentalFifth = this.ctx.createOscillator();
    experimentalFifth.type = "sine";
    const experimentalFifthGain = this.ctx.createGain();
    experimentalFifthGain.gain.value = 0.13;
    experimentalFifth.connect(experimentalFifthGain).connect(experimentalBus);

    const experimentalOctave = this.ctx.createOscillator();
    experimentalOctave.type = "sine";
    const experimentalOctaveGain = this.ctx.createGain();
    experimentalOctaveGain.gain.value = 0.075;
    experimentalOctave.connect(experimentalOctaveGain).connect(experimentalBus);

    this.orbitLfo = this.ctx.createOscillator();
    this.orbitLfo.type = "sine";
    this.orbitLfo.frequency.value = 0.19;
    this.orbitDepth = this.ctx.createGain();
    this.orbitDepth.gain.value = 0.038;
    this.orbitLfo.connect(this.orbitDepth).connect(experimentalFifthGain.gain);

    for (const source of [experimentalMain, experimentalFifth, experimentalOctave]) {
      this.vibratoDepth.connect(source.detune);
      source.start(now);
    }
    this.orbitLfo.start(now);
    this.experimentalSources = [
      { oscillator: experimentalMain, ratio: 1 },
      { oscillator: experimentalFifth, ratio: 1.5 },
      { oscillator: experimentalOctave, ratio: 2.006 },
    ];

    this.lfo.start(now);
    this.started = true;
    this.setPreset(this.presetKey, true);
    this.setFrequency(this.targetFreq, true);
  }

  stop() {
    if (!this.started) return;
    const now = this.ctx.currentTime;
    this.voiceGain.gain.cancelScheduledValues(now);
    this.voiceGain.gain.setTargetAtTime(0, now, 0.025);
    const stopAt = now + 0.3;
    if (this.workletNode) {
      try { this.workletNode.disconnect(); } catch (_) { /* ya desconectado */ }
      try { this.lfo?.stop(stopAt); } catch (_) { /* ya detenido */ }
      this.workletNode = null;
      this.started = false;
      return;
    }
    for (const { oscillator } of this.rcaSources) {
      try { oscillator.stop(stopAt); } catch (_) { /* ya detenido */ }
    }
    for (const { oscillator } of this.experimentalSources) {
      try { oscillator.stop(stopAt); } catch (_) { /* ya detenido */ }
    }
    for (const source of [this.sciFiSource, this.lfo, this.orbitLfo]) {
      try { source?.stop(stopAt); } catch (_) { /* ya detenido */ }
    }
    this.started = false;
  }

  _historicalTimbre() {
    const preset = SOUND_PRESETS[this.presetKey] ?? SOUND_PRESETS[DEFAULT_SOUND_PRESET];
    return this.timbre ?? preset.timbre ?? SOUND_PRESETS.rca.timbre;
  }

  // B5: activa o desactiva el modo «altavoces pequeños».
  setSmallSpeakers(enabled) {
    this.smallSpeakers = Boolean(enabled);
    this._updateRegisterCompensation(this.targetFreq, true);
  }

  _updateRegisterCompensation(hz, immediate = false) {
    const on = this.smallSpeakers;
    const exciter = on ? SMALL_SPEAKERS.exciterGain * smallSpeakerExciterAmount(hz) : 0;
    const gain = on ? Math.pow(10, smallSpeakerTiltDb(hz) / 20) : 1;
    const now = this.ctx.currentTime;
    const smooth = immediate ? 0.002 : 0.03;
    this.exciterGain.gain.setTargetAtTime(exciter, now, smooth);
    this.registerGain.gain.setTargetAtTime(gain, now, smooth);
  }

  // Forma y Brillo de las voces históricas (0–1). Sin argumento, vuelve a los
  // valores del preset.
  setTimbre(timbre = null) {
    this.timbre = timbre && Number.isFinite(timbre.shape) && Number.isFinite(timbre.brightness)
      ? { shape: clamp01(timbre.shape), brightness: clamp01(timbre.brightness) }
      : null;
    if (!this.started) return;
    const { shape, brightness } = this._historicalTimbre();
    if (this.workletNode) {
      this.workletNode.port.postMessage({ type: "timbre", shape, brightness });
      return;
    }
    const anchors = normalizedRcaAnchorCoefficients({ shape, brightness });
    this.rcaSources.forEach(({ oscillator }, index) => {
      oscillator.setPeriodicWave(buildRcaWave(this.ctx, anchors[index]));
    });
  }

  setPreset(presetKey, immediate = false) {
    const preset = SOUND_PRESETS[presetKey] ?? SOUND_PRESETS[DEFAULT_SOUND_PRESET];
    this.presetKey = SOUND_PRESETS[presetKey] ? presetKey : DEFAULT_SOUND_PRESET;
    if (!this.started) return;
    this.setTimbre(null);

    const now = this.ctx.currentTime;
    const timeConstant = immediate ? 0.001 : 0.035;
    this.lfo.frequency.setTargetAtTime(preset.vibratoRateHz ?? 5.5, now, timeConstant);
    if (this.workletNode) {
      this.workletNode.port.postMessage({ type: "profile", profile: preset.voiceProfile });
    } else {
    this.sciFiGain.gain.setTargetAtTime(
      (preset.voiceProfile === "scifi" ? 1 : 0) * (1 - this.creativeMorph), now, timeConstant
    );
    this.experimentalProfileGain.gain.setTargetAtTime(
      preset.voiceProfile === "experimental" ? 1 : this.creativeMorph, now, timeConstant
    );
    }

    // El RCA no tenía filtros formantes: su voz sale ahora del pulso y del
    // paso bajo «Brillo». Rockmore conserva un realce vocal suave.
    const historical = isHistoricalProfile(preset.voiceProfile);
    this.formantLow.gain.setTargetAtTime(
      preset.voiceProfile === "rockmore" ? 1.5 : (historical ? 0 : 0.6), now, 0.04
    );
    this.formantHigh.gain.setTargetAtTime(
      preset.voiceProfile === "rockmore" ? 1.0 : (historical ? 0 : 2.1), now, 0.04
    );
    this._updateRcaWeights(this.targetFreq, immediate);
    this._updateFilter(this.targetFreq, immediate);
    this._updateVibrato(true);
  }

  // at (opcional, A4): instante del AudioContext en el que debe sonar el
  // cambio (latencia constante). Si ya pasó, se aplica en cuanto se pueda.
  setFrequency(hz, immediate = false, controlIntervalSeconds = null, at = null) {
    if (!Number.isFinite(hz) || hz <= 0) return;
    this.targetFreq = hz;
    if (!this.started) return;
    const preset = SOUND_PRESETS[this.presetKey];
    const now = Math.max(this.ctx.currentTime, Number.isFinite(at) ? at : 0);
    const glide = immediate
      ? 0.001
      : (this.controlResponse.pitchGlideSeconds ?? preset.glideTimeConstant);
    this.controlIntervalEstimate = updateFrameIntervalEstimate(
      this.controlIntervalEstimate,
      controlIntervalSeconds
    );
    const transition = continuousPitchTransition(glide, this.controlIntervalEstimate);
    this._updateHumanVibrato(controlIntervalSeconds ?? this.controlIntervalEstimate, hz);
    if (this.workletNode) {
      // B8: el glide se calcula dentro del Worklet en log2(f), muestra a
      // muestra: un salto de octava tarda lo mismo hacia arriba que hacia
      // abajo y la nota recorre los cents de forma uniforme. Antes se
      // aproximaba en Hz con setTargetAtTime sobre el AudioParam.
      this.workletNode.port.postMessage({
        type: "glide",
        frequency: hz,
        timeConstant: immediate ? 0 : Math.max(0.003, transition / 3),
        immediate,
        ...(now > this.ctx.currentTime ? { at: now } : {}),
      });
      this._updateFilter(hz, immediate);
      if (this.smallSpeakers) this._updateRegisterCompensation(hz, immediate);
      return;
    }
    for (const { oscillator } of this.rcaSources) {
      scheduleContinuousFrequency(oscillator.frequency, hz, now, transition, immediate);
    }
    scheduleContinuousFrequency(this.sciFiSource.frequency, hz, now, transition, immediate);
    for (const { oscillator, ratio } of this.experimentalSources) {
      scheduleContinuousFrequency(
        oscillator.frequency, hz * ratio, now, transition, immediate
      );
    }
    this._updateRcaWeights(hz, immediate);
    this._updateFilter(hz, immediate);
    if (this.smallSpeakers) this._updateRegisterCompensation(hz, immediate);
  }

  _updateRcaWeights(hz, immediate = false) {
    if (!this.started) return;
    if (this.workletNode) return;
    const preset = SOUND_PRESETS[this.presetKey];
    // Sin Worklet, la Heterodina usa las anclas RCA (aproximación).
    const active = isHistoricalProfile(preset.voiceProfile);
    const now = this.ctx.currentTime;
    const smooth = immediate ? 0.001 : 0.018;
    const { lower, upper, lowerWeight, upperWeight } = rcaCrossfadeWeights(hz);

    for (let i = 0; i < this.rcaSources.length; i++) {
      let target = 0;
      if (active && i === lower) target = lowerWeight * (1 - this.creativeMorph);
      if (active && i === upper) target = upperWeight * (1 - this.creativeMorph);
      this.rcaSources[i].gain.gain.setTargetAtTime(target, now, smooth);
    }
  }

  _updateFilter(hz, immediate = false) {
    const preset = SOUND_PRESETS[this.presetKey];
    const now = this.ctx.currentTime;
    const smooth = immediate ? 0.001 : 0.025;
    let cutoff;
    if (!this.filterEnabled) cutoff = 20000;
    else if (preset.voiceProfile === "scifi") cutoff = 9200;
    else if (preset.voiceProfile === "experimental") cutoff = 7200;
    // Voces históricas: el color depende de «Brillo» dentro de la fuente;
    // este filtro solo suaviza los productos de la saturación.
    else if (preset.voiceProfile === "rockmore") cutoff = 7000;
    else cutoff = 9000;
    this.lowpass.frequency.setTargetAtTime(cutoff, now, smooth);
  }

  // fast = corte inmediato (puño, A6): ~4 ms al bajar en vez de la respuesta
  // del perfil.
  setAmplitude(value, fast = false, at = null) {
    this.targetAmp = clamp01(Number(value) || 0);
    if (!this.started) return;
    const preset = SOUND_PRESETS[this.presetKey];
    if (this.workletNode) {
      this.workletNode.parameters.get("timbreAmplitude")
        .setTargetAtTime(this.targetAmp, Math.max(this.ctx.currentTime, Number.isFinite(at) ? at : 0), 0.025);
    }
    let gain;
    if (this.targetAmp < 0.003) gain = 0;
    else if (isHistoricalProfile(preset.voiceProfile)) {
      const decibels = -48 * (1 - Math.sqrt(this.targetAmp));
      gain = Math.pow(10, decibels / 20);
    } else gain = Math.pow(this.targetAmp, 1.12);

    const now = Math.max(this.ctx.currentTime, Number.isFinite(at) ? at : 0);
    const gainTarget = gain * this.maxGain;
    const profileResponse = gainTarget >= this.currentGainTarget
      ? (preset.gainAttackTimeConstant ?? preset.gainTimeConstant)
      : (preset.gainReleaseTimeConstant ?? preset.gainTimeConstant);
    const response = fast && gainTarget < this.currentGainTarget
      ? 0.004 : (this.controlResponse.volumeResponseSeconds ?? profileResponse);
    this.voiceGain.gain.setTargetAtTime(gainTarget, now, response);
    this.currentGainTarget = gainTarget;
    this._updateVibrato(false);
  }

  // Al cambiar de preset: reconfigura el vibrato humano o lo apaga.
  _updateVibrato(forceRestart) {
    if (!this.started) return;
    const preset = SOUND_PRESETS[this.presetKey];
    const shouldRun = Boolean(preset.automaticVibrato);
    if (!forceRestart && shouldRun === this.vibratoActive) return;
    this.vibratoActive = shouldRun;
    this.humanVibrato.configure({
      rateHz: preset.vibratoRateHz,
      depthCents: preset.vibratoDepthCents,
      onsetDelay: preset.vibratoOnsetDelay,
      onsetTime: preset.vibratoOnsetTimeConstant,
    });
    this.humanVibrato.reset();
    if (!shouldRun) {
      const now = this.ctx.currentTime;
      this.vibratoDepth.gain.cancelScheduledValues(now);
      this.vibratoDepth.gain.setTargetAtTime(0, now, 0.025);
      this.tremoloDepth.gain.cancelScheduledValues(now);
      this.tremoloDepth.gain.setTargetAtTime(0, now, 0.025);
    }
  }

  // Cada frame de control: velocidad, profundidad y modulación de volumen del
  // vibrato automático (mejora B4). hz es el tono tocado, con el vibrato de la
  // mano si lo hay, pero sin el automático.
  _updateHumanVibrato(dt, hz) {
    if (!this.started || !this.vibratoActive) return;
    const target = this.humanVibrato.update(dt, this.targetAmp, 69 + 12 * Math.log2(hz / 440));
    const now = this.ctx.currentTime;
    this.lfo.frequency.setTargetAtTime(target.rateHz, now, 0.08);
    this.vibratoDepth.gain.setTargetAtTime(target.depthCents, now, 0.05);
    this.tremoloDepth.gain.setTargetAtTime(target.amDepth, now, 0.05);
  }

  setFilterEnabled(enabled) {
    this.filterEnabled = Boolean(enabled);
    if (this.started) this._updateFilter(this.targetFreq, false);
  }

  setControlResponse({ pitchGlideMs, volumeResponseMs }) {
    if (Number.isFinite(pitchGlideMs)) {
      this.controlResponse.pitchGlideSeconds = Math.min(0.15, Math.max(0.003, pitchGlideMs / 1000));
    }
    if (Number.isFinite(volumeResponseMs)) {
      this.controlResponse.volumeResponseSeconds = Math.min(
        0.2, Math.max(0.005, volumeResponseMs / 1000)
      );
    }
  }

  resetControlResponse() {
    this.controlResponse.pitchGlideSeconds = null;
    this.controlResponse.volumeResponseSeconds = null;
  }

  setCreativeMorph(value) {
    this.creativeMorph = Math.min(1, Math.max(0, Number(value) || 0));
    if (this.workletNode) {
      this.workletNode.port.postMessage({ type: "creativeMorph", value: this.creativeMorph });
    } else if (this.started) this.setPreset(this.presetKey, false);
  }

  // Compatibilidad con controles antiguos; los presets gobiernan la fuente.
  setCarrierType() {}
  setWarmthEnabled() {}
}
