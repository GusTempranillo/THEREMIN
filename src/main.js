// =============================================================================
// main.js — Orquestación: une visión, mapeo, escala, audio, grabación y UI
// =============================================================================
// Flujo: clic EMPEZAR → resume audio + cámara → init MediaPipe → por frame:
//   landmarks → One Euro (en mapping) → frecuencia/volumen → afinación →
//   voice.setFrequency/setAmplitude → actualiza UI.
// =============================================================================

import { HandTracking } from "./handTracking.js";
import { HandMapper, shapeVolume } from "./mapping.js";
import {
  NOTATIONS, ScaleTuner, freqToMidi, freqToNoteName, midiToFreq,
} from "./scale.js";
import { AudioEngine } from "./audioEngine.js";
import { AudioRecorder, blobToWav } from "./recorder.js";
import { UI } from "./ui.js";
import {
  GUIDE_LINE_MODES, NOTE_NAMINGS, handLossGain, handLossLimit, handTouchesEdge,
} from "./overlay.js";
import { TREMOR, calibrationWarnings, chooseSmoothing, tremorStats } from "./calibration.js";
import { ConditionsMonitor, videoLuma } from "./conditions.js";
import { PointerInput } from "./pointerInput.js";
import { ConstantLatency, contextTimeFor } from "./latency.js";
import { lessonBaseMidi } from "./lessons.js";
import { LessonCoach } from "./coach.js";
import { REST_TEXT, RestReminder, VibratoAmplifier } from "./expression.js";
import { MidiOutput } from "./midiOut.js";
import { PanelLayout } from "./layout.js";
// «tr» y no «t»: en este archivo «t» es el tiempo de cada fotograma.
import { getLanguage, initLanguage, num, onLanguageChange, setLanguage, t as tr, tx } from "./i18n.js";
import {
  DEFAULT_SETTINGS, loadLessonProgress, loadSettings, normalizeCalibrated, resetSettings,
  saveLessonProgress, saveSettings,
} from "./settings.js";
import {
  DEFAULT_PERFORMANCE_PRESET,
  DEFAULT_SOUND_PRESET,
  PERFORMANCE_PRESETS,
  SCALE_TUNE,
  SOUND_PRESETS,
  isHistoricalProfile,
} from "./config.js";

// Al volver a abrir la web en el mismo navegador todo sigue como se dejó.
// Sin ajustes guardados (o tras «Restablecer ajustes») se parte de
// DEFAULT_SETTINGS: la configuración pensada para quien empieza.
let persistedSettings = loadSettings();

// Idioma de la interfaz: español por defecto; inglés con el botón de la
// cabecera (o ?lang=en). Traduce ya los textos fijos del HTML.
const languageStart = initLanguage();
const state = {
  mode: persistedSettings.mode ?? "duo",
  scale: persistedSettings.scale ?? "free",
  tonicPc: persistedSettings.tonicPc ?? 0,
  tuningStrength: Number.isFinite(persistedSettings.tuningStrength)
    ? persistedSettings.tuningStrength : SCALE_TUNE.defaultStrength,
  reference: ["off", "tonic", "fifth"].includes(persistedSettings.reference)
    ? persistedSettings.reference : "off", // tono de referencia (C8); «drone» es «Congelar nota»
  droneRecording: Boolean(persistedSettings.droneRecording),
  demoPlaying: false, // «Escuchar» de las lecciones: la voz toca sola
  volumeCurve: persistedSettings.volumeCurve ?? DEFAULT_SETTINGS.volumeCurve,
  fistMute: persistedSettings.fistMute ?? DEFAULT_SETTINGS.fistMute,
  smallSpeakers: persistedSettings.smallSpeakers ?? DEFAULT_SETTINGS.smallSpeakers,
  soundPreset: SOUND_PRESETS[persistedSettings.soundPreset]
    ? persistedSettings.soundPreset : DEFAULT_SOUND_PRESET,
  performancePreset: PERFORMANCE_PRESETS[persistedSettings.performancePreset]
    ? persistedSettings.performancePreset : DEFAULT_PERFORMANCE_PRESET,
  started: false,
  drone: false,
  frozenFrequency: null,
  latestPerformedFrequency: null,
  gestureRecording: false,
  gestureStart: 0,
  gestureEvents: [],
  gesturePlaying: false,
};

const ui = new UI();

// Componentes de audio/visión (se crean al pulsar EMPEZAR).
let engine = null;
let tracking = null;
let recorder = null;
let latestHands = { left: null, right: null };
let controlsWired = false;
let calibrationStep = -1;
let pitchHistory = [];
// C6: la tolerancia a una pérdida de mano depende de dónde se perdió
// (overlay.js: borde = fundido rápido; centro = hasta 380 ms con fundido).
const TRACKING_WATCHDOG_TIMEOUT_MS = 260;
const missingSince = { left: null, right: null };
const lastSeen = { left: null, right: null };   // { palm, atEdge }
const lossGain = { left: 1, right: 1 };
const lastAmplitude = { left: 0, right: 0 };
const performed = { left: null, right: null }; // tono que suena, por mano
const conditions = new ConditionsMonitor();
const constantLatency = new ConstantLatency(); // A4 (opcional)
const vibratoAmps = { left: new VibratoAmplifier(), right: new VibratoAmplifier() }; // A8
const restReminder = new RestReminder(); // C11
let muteReason = null; // por qué no suena la voz derecha: "fist" | "volumeHand" | null
let midiOut = null; // A9
const lumaCanvas = document.createElement("canvas");
let lastLumaT = -Infinity;
let lastClassicVolume = 0;
let trackingWatchdogId = null;
let lastTrackingCallbackWallTime = 0;
let trackingTimedOut = false;

// Mapeadores: en Dúo, una por mano; en Clásico, una de tono + control de vol.
const mappers = {
  left: new HandMapper("left"),
  right: new HandMapper("right"),
  classic: new HandMapper("classic"),
};
const tuners = {
  left: new ScaleTuner(),
  right: new ScaleTuner(),
  classic: new ScaleTuner(),
};

ui.setPerformancePanel(
  state.performancePreset,
  PERFORMANCE_PRESETS[state.performancePreset]
);
ui.el.soundPresetSelect.value = state.soundPreset;
ui.el.scaleSelect.value = state.scale;
ui.el.tonicSelect.value = String(state.tonicPc);
ui.el.trainingChk.checked = Boolean(persistedSettings.trainingEnabled);
ui.el.cabinetChk.checked = Boolean(persistedSettings.cabinetEnabled);
ui.el.reverbRange.value = String(Math.round(persistedSettings.reverb * 10));
ui.el.droneSelect.value = state.reference;
ui.el.droneRecordChk.checked = state.droneRecording;
ui.el.creativeX.value = String(Math.round((persistedSettings.creative?.x ?? 0) * 100));
ui.el.creativeY.value = String(Math.round((persistedSettings.creative?.y ?? 0) * 100));
syncTimbreControls(state.soundPreset, persistedSettings.timbre);
ui.setTuningHelp(state.tuningStrength, state.scale !== "free");
ui.setGuideOpacity(persistedSettings.guidesOpacity ?? DEFAULT_SETTINGS.guidesOpacity);
// Notación (Do Re Mi / C D E). Ajustes anteriores guardaban «english» como
// nombre de las líneas: se respeta como notación.
ui.setNotation(persistedSettings.noteNaming === "english" ? "english"
  : (NOTATIONS.includes(persistedSettings.notation) ? persistedSettings.notation : "latin"));
ui.setGuideStyle({
  lines: GUIDE_LINE_MODES.includes(persistedSettings.guideLines) ? persistedSettings.guideLines : "scale",
  naming: NOTE_NAMINGS.includes(persistedSettings.noteNaming) ? persistedSettings.noteNaming : "names",
});
ui.setVolumeCurve(state.volumeCurve);

// Paneles plegables (uno abierto, justo debajo de la imagen; Biblioteca y
// Laboratorio desde el pie) y altura de la imagen calculada para no tener que
// desplazar la página. Todo empieza plegado.
const panelLayout = new PanelLayout({
  app: ui.el.app,
  header: document.querySelector(".topbar"),
  stage: document.querySelector(".stage"),
  panels: document.getElementById("panels"),
  footer: document.querySelector(".app-footer"),
});
panelLayout.attach();

// C7: lecciones guiadas. La guía vive sobre el vídeo (coach.js).
const coach = new LessonCoach({
  getBaseMidi: (def) => {
    const [minHz, maxHz] = lessonRange();
    return lessonBaseMidi(def, state.tonicPc, minHz, maxHz);
  },
  playNotes: playDemo,
  stopNotes: stopDemo,
  onOpen: () => {
    panelLayout.closeAll();
    ui.el.videoWrap?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    // Sin cámara se toca con el teclado: el foco pasa a la zona de juego.
    if (state.inputMode === "pointer") ui.el.videoWrap?.focus({ preventScroll: true });
  },
  loadProgress: loadLessonProgress,
  saveProgress: saveLessonProgress,
});
coach.attach();

// Al llegar en otro idioma (?lang=en desde un documento en inglés), la
// notación acompaña: C D E en inglés, Do Re Mi en español.
if (languageStart.changed) {
  ui.setNotation(getLanguage() === "en" ? "english" : "latin");
  persistedSettings = { ...persistedSettings, notation: ui.notation };
  saveSettings(persistedSettings);
}
document.title = tr("Theremin Web — cámara + Web Audio");

// Botón de idioma (cabecera y pantalla de inicio): muestra el otro idioma.
function renderLanguageButtons() {
  const english = getLanguage() === "en";
  for (const button of [ui.el.langBtn, ui.el.startLangBtn]) {
    if (!button) continue;
    button.textContent = english ? "Español" : "English";
    button.lang = english ? "es" : "en";
    button.setAttribute("aria-label", english ? "Cambiar a español" : "Switch to English");
  }
}
renderLanguageButtons();
for (const button of [ui.el.langBtn, ui.el.startLangBtn]) {
  button?.addEventListener("click", () => setLanguage(getLanguage() === "en" ? "es" : "en"));
}
onLanguageChange((lang) => {
  ui.setNotation(lang === "en" ? "english" : "latin");
  persistCurrentSettings();
  document.title = tr("Theremin Web — cámara + Web Audio");
  renderLanguageButtons();
  ui.setVolumeCurve(state.volumeCurve);
  syncOctaveControlFromFrequencies();
  coach.refreshLanguage();
  if (state.started && state.inputMode === "pointer") ui.setPointerMode(true);
  if (calibrationStep >= 0) ui.setCalibrationPose(CALIBRATION_STEPS[calibrationStep]?.pose ?? null);
});
ui.el.fistMuteChk.checked = state.fistMute;
ui.el.antennaChk.checked = Boolean(persistedSettings.antennaMode);
ui.el.gpuChk.checked = Boolean(persistedSettings.gpuDelegate);
ui.el.predictionChk.checked = Boolean(persistedSettings.pitchPrediction);
ui.el.constantLatencyChk.checked = Boolean(persistedSettings.constantLatency);
ui.el.antennaLinearityRange.value = String(Math.round((persistedSettings.antennaLinearity ?? 1) * 100));
ui.el.antennaLinearityValue.textContent = `${ui.el.antennaLinearityRange.value} %`;
ui.el.smallSpeakersChk.checked = state.smallSpeakers;
ui.el.modeToggle.querySelectorAll(".seg-btn").forEach((button) => {
  button.classList.toggle("active", button.dataset.mode === state.mode);
});
ui.setTraining({ enabled: Boolean(persistedSettings.trainingEnabled) });
for (const [id, value] of [
  ["pitchMinHz", persistedSettings.pitch.minHz],
  ["pitchMaxHz", persistedSettings.pitch.maxHz],
  ["pitchGlideRange", persistedSettings.pitch.glideMs],
  ["volumeResponseRange", persistedSettings.pitch.volumeResponseMs],
]) ui.el[id].value = String(value);
applyPerformanceConfig(false);

let lastFrameT = null;
let recTimerId = null;
let pointer = null;        // C9: entrada sin cámara (ratón, táctil, teclado)
let frameAt = null;        // instante del AudioContext en que suena el fotograma
let pointerRafId = null;

// --- Arranque ----------------------------------------------------------------
ui.el.startBtn.addEventListener("click", () => onStart());
ui.el.startPointerBtn?.addEventListener("click", () => onStart({ pointerMode: true }));

async function onStart({ pointerMode = false } = {}) {
  if (state.started) return;
  ui.el.startBtn.disabled = true;
  if (ui.el.startPointerBtn) ui.el.startPointerBtn.disabled = true;
  try {
    if (!pointerMode && (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia)) {
      throw new Error(tr("La cámara necesita una conexión HTTPS válida (o localhost)."));
    }

    ui.setStartStatus("Iniciando audio…");
    ui.setSessionStatus("Iniciando audio…");
    engine = new AudioEngine();
    await engine.resume();
    await engine.setupVoices();
    applyPerformanceConfig(false);

    if (!pointerMode) {
      // Pedir la cámara antes de descargar MediaPipe evita que una incidencia
      // de CDN/modelo parezca un bucle sin solicitud de permiso.
      ui.setStartStatus("Pidiendo cámara…");
      ui.setSessionStatus("Solicitando cámara…");
      tracking = new HandTracking(ui.video);
      await tracking.startCamera(persistedSettings.cameraDeviceId);

      ui.setStartStatus("Cargando modelo de manos…");
      ui.setSessionStatus("Cargando seguimiento…");
      await withTimeout(
        tracking.init({ gpu: Boolean(persistedSettings.gpuDelegate) }),
        30000,
        "La carga del modelo de manos está tardando demasiado. Comprueba la conexión del sitio."
      );
      const cameras = await tracking.listCameras();
      const activeDevice = tracking.stream?.getVideoTracks()?.[0]?.getSettings()?.deviceId ?? "";
      ui.setCameras(cameras, activeDevice);
      if (tracking.gpuFallback) ui.setPerformanceStatus("La GPU no respondió: la detección usa la CPU.", true);
    }

    // Aplica el perfil completo (voz, cabinet y efectos) antes de abrir el loop.
    const preset = engine.setSoundPreset(ui.el.soundPresetSelect.value, true);
    state.soundPreset = ui.el.soundPresetSelect.value;
    engine.setReverbAmount(persistedSettings.reverb ?? preset.reverb);
    syncTimbreControls(state.soundPreset, persistedSettings.timbre);
    if (persistedSettings.timbre) engine.setTimbre(persistedSettings.timbre);
    if (persistedSettings.creative?.x || persistedSettings.creative?.y) {
      engine.setCreativeMorph(persistedSettings.creative.x, persistedSettings.creative.y);
    }
    engine.setDroneRecording(state.droneRecording);
    engine.setDrone(state.reference, state.tonicPc);
    engine.setSmallSpeakers(state.smallSpeakers);
    engine.setCabinetEnabled(Boolean(persistedSettings.cabinetEnabled), true);
    ui.el.reverbRange.value = String(Math.round((persistedSettings.reverb ?? preset.reverb) * 10));

    // Grabación (solo audio) desde la mezcla maestra.
    recorder = new AudioRecorder(engine.recordDestination.stream);
    if (!recorder.isSupported()) {
      ui.setRecError("Grabación no soportada en este navegador");
    }

    resetHandContinuity();
    state.inputMode = pointerMode ? "pointer" : "camera";
    if (pointerMode) startPointerLoop();
    else {
      tracking.onResults = onHands;
      tracking.start();
    }

    state.started = true;
    startTrackingWatchdog();
    ui.showApp();
    panelLayout.closeAll();
    panelLayout.fit();
    ui.setPointerMode(pointerMode);
    ui.setSessionStatus(pointerMode ? "Modo sin cámara listo" : "Cámara y audio listos");
    if (!controlsWired) { wireControls(); controlsWired = true; }
    window.addEventListener("resize", () => ui.resizeCanvas());
  } catch (err) {
    console.error(err);
    tracking?.close();
    tracking = null;
    await engine?.close();
    engine = null;
    ui.setStartStatus(
      startupErrorMessage(err),
      true
    );
    ui.setSessionStatus("No se pudo iniciar la sesión", true);
    ui.el.startBtn.disabled = false;
    if (ui.el.startPointerBtn) ui.el.startPointerBtn.disabled = false;
  }
}

// C9: bucle de la entrada sin cámara (una «mano» sintética por fotograma).
function startPointerLoop() {
  stopPointerLoop();
  pointer = new PointerInput(ui.el.videoWrap, {
    getPitchGeometry: () => (state.mode === "duo" ? mappers.right : mappers.classic).geometry(),
    getVolumeCalibration: () => persistedSettings.volumeCalibration,
  });
  pointer.attach();
  const tick = () => {
    if (!pointer) return;
    onHands(pointer.frame(state.mode), { timestampSeconds: performance.now() / 1000 });
    pointerRafId = requestAnimationFrame(tick);
  };
  pointerRafId = requestAnimationFrame(tick);
}

function stopPointerLoop() {
  if (pointerRafId != null) cancelAnimationFrame(pointerRafId);
  pointerRafId = null;
  pointer?.detach();
  pointer = null;
}

function startupErrorMessage(error) {
  switch (error?.name) {
    case "NotAllowedError":
      return "El navegador ha bloqueado la cámara. Permítela para este sitio y recarga.";
    case "NotFoundError":
      return "No se ha encontrado ninguna webcam disponible.";
    case "NotReadableError":
      return "La webcam está ocupada por otra aplicación o no responde.";
    case "OverconstrainedError":
      return "La webcam no admite la configuración solicitada.";
    case "SecurityError":
      return "El navegador no permite usar la webcam desde este sitio.";
    case "TimeoutError":
      return error.message;
    default:
      if (error?.message?.startsWith("MediaPipe")) return error.message;
      return error?.message
        ? tr("No se pudo iniciar la cámara: {msg}", { msg: error.message })
        : "No se pudo iniciar la cámara. Comprueba HTTPS y los permisos del sitio.";
  }
}

function withTimeout(promise, timeoutMs, message) {
  let timeoutId;
  const timeout = new Promise((_, reject) => {
    timeoutId = setTimeout(() => {
      const error = new Error(message);
      error.name = "TimeoutError";
      reject(error);
    }, timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timeoutId));
}

async function stopApp({ showStart = false } = {}) {
  state.started = false;
  state.gesturePlaying = false;
  state.drone = false;
  state.frozenFrequency = null;
  state.latestPerformedFrequency = null;
  if (controlsWired) {
    ui.el.droneBtn.classList.remove("active");
    tx(ui.el.droneBtn, "Congelar nota");
  }
  stopTrackingWatchdog();
  stopPointerLoop();
  stopDemo();
  coach.close();
  resetHandContinuity();
  if (recTimerId) clearInterval(recTimerId);
  if (recorder?.recorder?.state === "recording") {
    try { await recorder.stop(); } catch (_) { /* cierre de emergencia */ }
  }
  tracking?.close();
  tracking = null;
  recorder = null;
  await engine?.close();
  engine = null;
  if (showStart) {
    ui.el.app.classList.add("hidden");
    ui.el.startScreen.classList.remove("hidden");
  }
  ui.setSessionStatus("Sesión detenida");
  ui.el.startBtn.disabled = false;
  if (ui.el.startPointerBtn) ui.el.startPointerBtn.disabled = false;
}

async function restartApp() {
  const pointerMode = state.inputMode === "pointer";
  await stopApp();
  await onStart({ pointerMode });
}

async function restartSession() {
  const shouldResetSettings = window.confirm(
    tr("¿También quieres restablecer los ajustes predeterminados?\n\nAceptar: reiniciar y restablecer ajustes.\nCancelar: reiniciar solo la sesión.")
  );
  if (shouldResetSettings) {
    resetToDefaults();
    window.location.reload();
    return;
  }
  await restartApp();
}

// --- Bucle por frame (callback de detección) ---------------------------------
function onHands(hands, frameInfo = {}) {
  lastTrackingCallbackWallTime = performance.now();
  trackingTimedOut = false;
  if (state.gesturePlaying) return;
  latestHands = hands;
  const fallbackTime = performance.now() / 1000;
  const t = Number.isFinite(frameInfo.timestampSeconds)
    ? frameInfo.timestampSeconds : fallbackTime;
  const dt = lastFrameT != null && t > lastFrameT
    ? Math.min(0.25, Math.max(1 / 240, t - lastFrameT))
    : 1 / Math.max(24, tracking?.fps || 30);
  lastFrameT = t;
  frameAt = scheduleFrame(t);

  // Mientras suena el «Escuchar» de una lección, las manos no tocan (pero
  // las guías se siguen dibujando).
  if (!state.demoPlaying) {
    if (state.mode === "duo") {
      processSide("left", hands.left, t, dt);
      processSide("right", hands.right, t, dt);
    } else {
      processClassic(hands, t, dt);
    }
  }
  const rightAmplitude = hands.right && !state.demoPlaying ? lastAmplitude.right : 0;
  if (!state.demoPlaying) {
    midiOut?.send(performed.right > 0 ? freqToMidi(performed.right) : Number.NaN, rightAmplitude);
  }
  if (coach.running && !state.demoPlaying) {
    coach.update(dt, {
      freq: performed.right ?? 0,
      amplitude: rightAmplitude,
      present: Boolean(hands.right),
      pointer: state.inputMode === "pointer",
      muteReason,
    });
  }
  if (persistedSettings.restReminder !== false
    && restReminder.update(dt, Math.max(rightAmplitude, hands.left ? lastAmplitude.left : 0))) {
    ui.showRestToast(REST_TEXT);
  }

  // El audio queda programado antes de cualquier trabajo de canvas/DOM que
  // pueda introducir jitter en un dispositivo lento.
  ui.resizeCanvas();
  ui.clearOverlay();
  drawGuideFrame(hands, t);
  updateConditions(hands, t);
  for (const side of ["left", "right"]) {
    const hand = hands[side];
    if (!hand) continue;
    if (hand.synthetic) {
      if (side === "right") ui.drawPointer(side, hand.palm); // la izquierda es solo volumen
    } else ui.drawHand(side, hand.landmarks, hand.palm);
  }
  ui.setDiagnostics(
    tracking?.fps ?? 0,
    (engine?.ctx?.baseLatency ?? 0) + (engine?.ctx?.outputLatency ?? 0)
      + (frameAt != null ? Math.max(0, frameAt - engine.ctx.currentTime) : 0)
  );
}

function handAvailability(side, hand, timestamp) {
  if (hand) {
    missingSince[side] = null;
    lastSeen[side] = { palm: { x: hand.palm.x, y: hand.palm.y }, atEdge: handTouchesEdge(hand) };
    lossGain[side] = 1;
    return "present";
  }
  if (missingSince[side] == null) missingSince[side] = timestamp;
  const elapsed = timestamp - missingSince[side];
  const atEdge = lastSeen[side]?.atEdge ?? true;
  lossGain[side] = handLossGain(elapsed, atEdge);
  return elapsed < handLossLimit(atEdge) ? "grace" : "expired";
}

// C10: avisos de fps, detección intermitente (no cuenta salir por el borde)
// y poca luz (luminancia del vídeo cada 2 s en un lienzo de 32×18).
function updateConditions(hands, t) {
  conditions.update(t, tracking?.fps, hands, {
    left: lastSeen.left?.atEdge ?? false, right: lastSeen.right?.atEdge ?? false,
  });
  if (t - lastLumaT >= 2 || t < lastLumaT) {
    lastLumaT = t;
    conditions.setLuma(videoLuma(ui.video, lumaCanvas));
  }
  ui.setConditionsWarning(conditions.warnings());
}

// A8: amplificador de vibrato (×1 = apagado). No actúa sobre «Congelar nota».
function withVibratoGain(side, frequency, dt) {
  const gain = persistedSettings.vibratoGain ?? 1;
  if (!(frequency > 0) || (state.drone && state.frozenFrequency)) return frequency;
  const midi = vibratoAmps[side].process(freqToMidi(frequency), dt, gain);
  return gain > 1 ? midiToFreq(midi) : frequency;
}

// C7: lecciones. Rango del instrumento para colocar la lección.
function lessonRange() {
  const g = (state.mode === "duo" ? mappers.right : mappers.classic).geometry();
  return [g.minFrequency, g.maxFrequency];
}

// Durante una lección, una escala que no contiene sus notas (menor,
// pentatónica) llevaría la ayuda de afinación a la nota equivocada: se usa la
// mayor de la misma tónica. Libre y Cromática no estorban.
function tuneScale() {
  return coach.active && !["free", "chromatic", "major"].includes(state.scale) ? "major" : state.scale;
}

// «Escuchar» de las lecciones: la voz derecha toca las notas sola (las manos
// no suenan mientras tanto) y onNote mueve la línea verde con cada nota.
let demoRun = 0;
function playDemo(midis, seconds, onNote) {
  if (!engine) return Promise.resolve();
  const run = ++demoRun;
  state.demoPlaying = true;
  engine.silence("left");
  const voice = engine.getVoice("right");
  return new Promise((resolve) => {
    let index = 0;
    const step = () => {
      if (run !== demoRun) return resolve();
      if (index >= midis.length) {
        voice.setAmplitude(0);
        state.demoPlaying = false;
        return resolve();
      }
      const midi = midis[index++];
      onNote?.(midi);
      voice.setFrequency(midiToFreq(midi), index === 1);
      voice.setAmplitude(0.75);
      // Un pequeño hueco antes de la siguiente: las notas repetidas se oyen.
      setTimeout(() => { if (run === demoRun) voice.setAmplitude(0); }, seconds * 850);
      setTimeout(step, seconds * 1000);
    };
    step();
  });
}

function stopDemo() {
  if (!state.demoPlaying) return;
  demoRun++;
  state.demoPlaying = false;
  engine?.getVoice("right")?.setAmplitude(0);
}

// A9: salida MIDI (pide permiso al activarla; no se guarda entre sesiones).
async function setMidiEnabled(enabled) {
  if (!enabled) {
    midiOut?.close();
    midiOut = null;
    ui.el.midiSelect.hidden = true;
    ui.el.midiStatus.textContent = "";
    return;
  }
  if (!MidiOutput.supported()) {
    ui.el.midiChk.checked = false;
    tx(ui.el.midiStatus, "Este navegador no admite Web MIDI.");
    return;
  }
  try {
    const out = new MidiOutput();
    const ports = await out.open();
    if (!ports.length) {
      ui.el.midiChk.checked = false;
      tx(ui.el.midiStatus, "No hay salidas MIDI. Conecta un sintetizador o abre un puerto virtual.");
      return;
    }
    ui.el.midiSelect.replaceChildren(...ports.map((p) => new Option(p.name, p.id)));
    ui.el.midiSelect.hidden = false;
    out.select(ports[0].id);
    midiOut = out;
    tx(ui.el.midiStatus, "Nota + pitch bend ±12 + CC 11.");
  } catch (error) {
    ui.el.midiChk.checked = false;
    tx(ui.el.midiStatus, "Permiso MIDI denegado.");
  }
}

// A4: con «Latencia constante» activada, cada fotograma suena en su marca de
// tiempo + un retardo fijo (p90 de la llegada); si no, null = «ahora».
function scheduleFrame(tSeconds) {
  if (!persistedSettings.constantLatency || !engine?.ctx?.getOutputTimestamp) return null;
  const frameTime = contextTimeFor(tSeconds * 1000, engine.ctx.getOutputTimestamp());
  if (frameTime == null) return null;
  return constantLatency.schedule(frameTime, engine.ctx.currentTime);
}

// Guías visuales (C2, C3, C6): se dibujan después de programar el audio.
function drawGuideFrame(hands, t) {
  const sides = {};
  for (const side of ["left", "right"]) {
    const hand = hands[side];
    if (hand && performed[side] > 0) ui.pushPitch(side, t, performed[side]);
    const lostFor = missingSince[side] == null ? null : t - missingSince[side];
    sides[side] = {
      hand,
      geom: state.mode === "duo" ? mappers[side].geometry()
        : (side === "right" ? mappers.classic.geometry() : null),
      lost: lostFor != null && lastSeen[side]
        ? { elapsed: lostFor, atEdge: lastSeen[side].atEdge, palm: lastSeen[side].palm }
        : null,
    };
  }
  ui.drawGuides({
    mode: state.mode, t, scale: tuneScale(), tonicPc: state.tonicPc, sides, target: coach.target,
  });
}

function resetHandContinuity() {
  missingSince.left = null;
  missingSince.right = null;
  lastSeen.left = null;
  lastSeen.right = null;
  lossGain.left = 1;
  lossGain.right = 1;
  lastAmplitude.left = 0;
  lastAmplitude.right = 0;
  performed.left = null;
  performed.right = null;
  ui.clearTrails();
  conditions.reset();
  vibratoAmps.left.reset();
  vibratoAmps.right.reset();
  midiOut?.panic();
  ui.setConditionsWarning([]);
  ui.setVolumeSource(null);
  lastClassicVolume = 0;
  lastFrameT = null;
}

function silenceForTrackingGap() {
  engine?.silence("left");
  engine?.silence("right");
  Object.values(mappers).forEach((mapper) => mapper.reset());
  Object.values(tuners).forEach((tuner) => tuner.reset());
  ui.updateReadout("left", { active: false });
  ui.updateReadout("right", { active: false });
  ui.clearOverlay();
  resetHandContinuity();
}

function startTrackingWatchdog() {
  stopTrackingWatchdog();
  lastTrackingCallbackWallTime = performance.now();
  trackingTimedOut = false;
  trackingWatchdogId = setInterval(() => {
    if (!state.started || state.gesturePlaying || trackingTimedOut) return;
    if (performance.now() - lastTrackingCallbackWallTime <= TRACKING_WATCHDOG_TIMEOUT_MS) return;
    trackingTimedOut = true;
    silenceForTrackingGap();
  }, 100);
}

function stopTrackingWatchdog() {
  if (trackingWatchdogId != null) clearInterval(trackingWatchdogId);
  trackingWatchdogId = null;
  trackingTimedOut = false;
}

// Modo Dúo: cada mano controla su propia voz (tono Y + volumen pinza).
function processSide(side, hand, t, dt) {
  const voice = engine.getVoice(side);
  const availability = handAvailability(side, hand, t);
  if (availability !== "present") {
    if (availability === "expired") {
      engine.silence(side);
      mappers[side].reset();
      ui.updateReadout(side, { active: false });
    } else voice.setAmplitude(lastAmplitude[side] * lossGain[side], false, frameAt);
    return;
  }

  const m = mappers[side].process(hand, t);
  const tunedFreq = tuners[side].apply(
    m.frequency, m.velocity, tuneScale(), state.tonicPc, dt, state.tuningStrength
  );
  const performedFrequency = side === "right" && state.drone && state.frozenFrequency
    ? state.frozenFrequency : tunedFreq;
  if (side === "right") state.latestPerformedFrequency = performedFrequency;
  performed[side] = performedFrequency;
  const playedFrequency = withVibratoGain(side, performedFrequency, dt);
  performed[side] = playedFrequency;
  // A6: puño = silencio inmediato; la curva del volumen se aplica a la pinza.
  const fist = state.fistMute && m.fist;
  const amplitude = fist ? 0 : shapeVolume(m.volume, state.volumeCurve);
  lastAmplitude[side] = amplitude;
  if (side === "right") muteReason = fist ? "fist" : null;
  voice.setFrequency(playedFrequency, false, dt, frameAt);
  voice.setAmplitude(amplitude, fist, frameAt);

  ui.updateReadout(side, {
    active: true, frequency: performedFrequency, volume: amplitude, yNorm: m.yNorm,
  });
  if (side === "right") {
    updateTraining(performedFrequency, t);
    recordGestureFrame(playedFrequency, amplitude, t);
  }
}

// Modo Clásico: mano derecha = tono (rango amplio); mano izquierda = volumen
// por su posición vertical. Una sola voz audible (la izquierda se silencia).
function processClassic(hands, t, dt) {
  const right = hands.right;
  const left = hands.left;
  const voice = engine.getVoice("right");
  const rightAvailability = handAvailability("right", right, t);
  const leftAvailability = handAvailability("left", left, t);

  engine.silence("left"); // en clásico solo suena una voz

  // Volumen a partir de la altura de la mano izquierda (arriba = más fuerte).
  let volume = leftAvailability === "grace" ? lastClassicVolume * lossGain.left : 0;
  let volumeFist = false;
  if (leftAvailability === "present") {
    const lm = mappers.left.process(left, t);
    volumeFist = state.fistMute && lm.fist;
    volume = volumeFist ? 0 : shapeVolume(normalizeCalibrated(
      lm.yNorm,
      persistedSettings.volumeCalibration.silent,
      persistedSettings.volumeCalibration.loud
    ), state.volumeCurve);
    lastClassicVolume = volume;
    ui.updateReadout("left", {
      active: true, frequency: 0, volume, yNorm: lm.yNorm, volOnly: true,
    });
    ui.readouts.left.note.textContent = "VOL";
    ui.readouts.left.freq.textContent = tr(volumeFist ? "puño: silencio" : "control de volumen");
  } else if (leftAvailability === "expired") {
    mappers.left.reset();
    ui.updateReadout("left", { active: false });
    lastClassicVolume = 0;
  }

  if (rightAvailability === "present") {
    const m = mappers.classic.process(right, t);
    const soundPreset = SOUND_PRESETS[state.soundPreset] ?? SOUND_PRESETS[DEFAULT_SOUND_PRESET];
    const rcaPerformance = isHistoricalProfile(soundPreset.voiceProfile);
    // Sonido para principiantes: sin mano izquierda suena a volumen fijo.
    const oneHandVolume = Number.isFinite(soundPreset.oneHandVolume) ? soundPreset.oneHandVolume : null;
    const tunedFreq = tuners.classic.apply(
      m.frequency, m.velocity, tuneScale(), state.tonicPc, dt, state.tuningStrength
    );
    const performedFrequency = state.drone && state.frozenFrequency
      ? state.frozenFrequency : tunedFreq;
    state.latestPerformedFrequency = performedFrequency;
    const playedFrequency = withVibratoGain("right", performedFrequency, dt);
    performed.right = playedFrequency;
    voice.setFrequency(playedFrequency, false, dt, frameAt);
    // RCA/Rockmore exige la mano de volumen: no se inventa una envolvente con
    // la pinza derecha cuando la izquierda desaparece.
    const hasVolumeHand = leftAvailability === "present" || leftAvailability === "grace";
    const rightFist = !hasVolumeHand && state.fistMute && m.fist;
    const amplitude = hasVolumeHand ? volume
      : (rightFist ? 0 : (oneHandVolume
        ?? (rcaPerformance ? 0 : shapeVolume(m.volume, state.volumeCurve))));
    lastAmplitude.right = amplitude;
    // (sin cámara la «mano izquierda» es el botón pulsado: no hay que avisar)
    muteReason = volumeFist || rightFist ? "fist"
      : (hasVolumeHand && amplitude < 0.05 && !left?.synthetic ? "volumeHand" : null);
    voice.setAmplitude(amplitude, volumeFist || rightFist, frameAt);
    // A6: indica de dónde sale el volumen cuando no se ve la mano izquierda.
    if (oneHandVolume != null) {
      // Con una sola mano basta; si la izquierda aparece abajo, explica el silencio.
      ui.setVolumeSource(muteReason === "volumeHand"
        ? "Mano izquierda abajo = silencio: súbela o sácala de la imagen." : null);
    } else ui.setVolumeSource(hasVolumeHand ? null : (rcaPerformance
      ? "Sin mano izquierda: en RCA el volumen solo responde a la mano izquierda."
      : "Volumen con la pinza de la mano derecha (no se ve la izquierda)."));
    ui.updateReadout("right", {
      active: true, frequency: performedFrequency,
      volume: amplitude, yNorm: m.yNorm,
    });
    updateTraining(performedFrequency, t);
    recordGestureFrame(playedFrequency, amplitude, t);
  } else if (rightAvailability === "expired") {
    engine.silence("right");
    mappers.classic.reset();
    ui.updateReadout("right", { active: false });
    ui.setVolumeSource(null);
  } else {
    // Aunque el tono se mantenga durante un dropout breve, la antena de
    // volumen debe conservar toda su rapidez para staccato y silencio.
    // Si la mano de tono se pierde en el centro, el tono se mantiene y se
    // funde suavemente (C6); por el borde, el fundido es rápido.
    const hasVolumeHand = leftAvailability === "present" || leftAvailability === "grace";
    voice.setAmplitude((hasVolumeHand ? volume : lastAmplitude.right) * lossGain.right, volumeFist, frameAt);
  }
}

// --- Controles ---------------------------------------------------------------
function wireControls() {
  ui.el.stopBtn.addEventListener("click", () => stopApp({ showStart: true }));
  ui.el.restartBtn.addEventListener("click", restartSession);
  ui.el.cameraSelect.addEventListener("change", async (event) => {
    if (!tracking) return;
    trackingTimedOut = true;
    silenceForTrackingGap();
    await tracking.switchCamera(event.target.value);
    lastTrackingCallbackWallTime = performance.now();
    trackingTimedOut = false;
    persistedSettings.cameraDeviceId = event.target.value;
    persistCurrentSettings();
  });
  // Modo Dúo/Clásico.
  ui.el.modeToggle.querySelectorAll(".seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      ui.el.modeToggle.querySelectorAll(".seg-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.mode = btn.dataset.mode;
      applyPerformanceConfig(false);
      // Silencia todo al cambiar de modo para evitar voces colgadas.
      engine.silence("left");
      engine.silence("right");
      Object.values(mappers).forEach((m) => m.reset());
      Object.values(tuners).forEach((tn) => tn.reset());
      resetHandContinuity();
      persistCurrentSettings();
    });
  });

  ui.el.scaleSelect.addEventListener("change", (e) => {
    state.scale = e.target.value;
    ui.setTuningHelp(state.tuningStrength, state.scale !== "free");
    persistCurrentSettings();
  });
  ui.el.volumeCurveRange.addEventListener("input", () => {
    state.volumeCurve = Number(ui.el.volumeCurveRange.value) / 100;
    ui.setVolumeCurve(state.volumeCurve);
    persistCurrentSettings();
  });
  for (const [id, key] of [
    ["gpuChk", "gpuDelegate"], ["predictionChk", "pitchPrediction"], ["constantLatencyChk", "constantLatency"],
  ]) {
    ui.el[id].addEventListener("change", () => {
      persistedSettings[key] = ui.el[id].checked;
      persistCurrentSettings();
      applyPerformanceConfig(false);
    });
  }
  ui.el.restReminderChk.checked = persistedSettings.restReminder !== false;
  ui.el.restReminderChk.addEventListener("change", () => {
    persistedSettings.restReminder = ui.el.restReminderChk.checked;
    restReminder.reset();
    persistCurrentSettings();
  });
  ui.el.restToastBtn.addEventListener("click", () => ui.el.restToast.classList.add("hidden"));
  const showVibratoGain = () => {
    ui.el.vibratoGainValue.textContent = `×${num(Number(ui.el.vibratoGainRange.value) / 100, 2).replace(/0$/, "")}`;
  };
  ui.el.vibratoGainRange.value = String(Math.round((persistedSettings.vibratoGain ?? 1) * 100));
  showVibratoGain();
  onLanguageChange(showVibratoGain);
  ui.el.vibratoGainRange.addEventListener("input", () => {
    persistedSettings.vibratoGain = Number(ui.el.vibratoGainRange.value) / 100;
    showVibratoGain();
    persistCurrentSettings();
  });
  ui.el.midiChk.addEventListener("change", () => setMidiEnabled(ui.el.midiChk.checked));
  ui.el.midiSelect.addEventListener("change", () => midiOut?.select(ui.el.midiSelect.value));
  ui.el.antennaChk.addEventListener("change", () => {
    persistedSettings.antennaMode = ui.el.antennaChk.checked;
    persistCurrentSettings();
    applyPerformanceConfig(false);
    ui.clearTrails();
  });
  ui.el.antennaLinearityRange.addEventListener("input", () => {
    persistedSettings.antennaLinearity = Number(ui.el.antennaLinearityRange.value) / 100;
    ui.el.antennaLinearityValue.textContent = `${ui.el.antennaLinearityRange.value} %`;
    persistCurrentSettings();
    applyPerformanceConfig(false);
  });
  ui.el.fistMuteChk.addEventListener("change", () => {
    state.fistMute = ui.el.fistMuteChk.checked;
    persistCurrentSettings();
  });
  ui.el.smallSpeakersChk.addEventListener("change", () => {
    state.smallSpeakers = ui.el.smallSpeakersChk.checked;
    engine?.setSmallSpeakers(state.smallSpeakers);
    persistCurrentSettings();
  });
  ui.el.notationToggle.addEventListener("click", (e) => {
    const button = e.target.closest("[data-notation]");
    if (!button) return;
    ui.setNotation(button.dataset.notation);
    persistCurrentSettings();
  });
  ui.el.guideLinesSelect.addEventListener("change", () => {
    ui.setGuideStyle({ lines: ui.el.guideLinesSelect.value });
    persistCurrentSettings();
  });
  ui.el.noteNamingSelect.addEventListener("change", () => {
    ui.setGuideStyle({ naming: ui.el.noteNamingSelect.value });
    persistCurrentSettings();
  });
  ui.el.guidesRange.addEventListener("input", () => {
    ui.setGuideOpacity(Number(ui.el.guidesRange.value) / 100);
    persistCurrentSettings();
  });
  ui.el.tuningHelpRange.addEventListener("input", () => {
    state.tuningStrength = Number(ui.el.tuningHelpRange.value) / 100;
    ui.el.tuningHelpValue.textContent = `${ui.el.tuningHelpRange.value} %`;
    persistCurrentSettings();
  });
  ui.el.tonicSelect.addEventListener("change", (e) => {
    state.tonicPc = parseInt(e.target.value, 10);
    engine?.setDrone(state.reference, state.tonicPc);
    persistCurrentSettings();
  });
  ui.el.droneSelect.addEventListener("change", (e) => {
    state.reference = e.target.value;
    engine?.setDrone(state.reference, state.tonicPc);
    persistCurrentSettings();
  });
  ui.el.droneRecordChk.addEventListener("change", (e) => {
    state.droneRecording = e.target.checked;
    engine?.setDroneRecording(state.droneRecording);
    persistCurrentSettings();
  });
  ui.el.soundPresetSelect.addEventListener("change", (e) => {
    state.soundPreset = e.target.value;
    const preset = engine.setSoundPreset(state.soundPreset);
    ui.el.cabinetChk.checked = Boolean(preset.cabinet);
    persistedSettings.cabinetEnabled = Boolean(preset.cabinet);
    engine.setCabinetEnabled(persistedSettings.cabinetEnabled);
    ui.el.reverbRange.value = String(Math.round(preset.reverb * 10));
    persistedSettings.timbre = null; // cada sonido trae su Forma y Brillo
    syncTimbreControls(state.soundPreset);
    persistCurrentSettings();
  });
  const applyTimbre = () => {
    ui.el.brightnessValue.textContent = ui.el.brightnessRange.value;
    ui.el.shapeValue.textContent = ui.el.shapeRange.value;
    persistedSettings.timbre = {
      shape: Number(ui.el.shapeRange.value) / 100,
      brightness: Number(ui.el.brightnessRange.value) / 100,
    };
    engine?.setTimbre(persistedSettings.timbre);
    persistCurrentSettings();
  };
  ui.el.brightnessRange.addEventListener("input", applyTimbre);
  ui.el.shapeRange.addEventListener("input", applyTimbre);
  ui.el.reverbRange.addEventListener("input", (e) => {
    engine.setReverbAmount(Number(e.target.value) / 10);
    persistCurrentSettings();
  });

  ui.el.performancePresetSelect.addEventListener("change", (event) => {
    const key = event.target.value;
    state.performancePreset = key;
    const preset = PERFORMANCE_PRESETS[key];
    if (key !== "custom") ui.setPerformancePanel(key, preset);
    else tx(ui.el.performanceDescription, preset.description);
    applyPerformanceConfig(true);
  });

  const applyCustomPerformance = () => {
    state.performancePreset = "custom";
    ui.el.performancePresetSelect.value = "custom";
    tx(ui.el.performanceDescription, PERFORMANCE_PRESETS.custom.description);
    applyPerformanceConfig(true);
  };
  const applyFrequencyEdit = () => {
    syncOctaveControlFromFrequencies();
    applyCustomPerformance();
  };
  const applyOctaveSpan = (octaves) => {
    const minHz = Number(ui.el.pitchMinHz.value);
    if (!Number.isFinite(minHz) || minHz <= 0) return;
    const boundedOctaves = Math.min(7, Math.max(1, octaves));
    const maxHz = Math.min(5000, minHz * Math.pow(2, boundedOctaves));
    ui.el.pitchMaxHz.value = maxHz.toFixed(2);
    syncOctaveControlFromFrequencies();
    applyCustomPerformance();
  };
  ui.el.pitchMinHz.addEventListener("input", applyFrequencyEdit);
  ui.el.pitchMaxHz.addEventListener("input", applyFrequencyEdit);
  ui.el.octaveSpanRange.addEventListener("input", () => {
    applyOctaveSpan(Number(ui.el.octaveSpanRange.value));
  });
  ui.el.octaveDownBtn.addEventListener("click", () => {
    applyOctaveSpan(Number(ui.el.octaveSpanRange.value) - 0.5);
  });
  ui.el.octaveUpBtn.addEventListener("click", () => {
    applyOctaveSpan(Number(ui.el.octaveSpanRange.value) + 0.5);
  });
  ui.el.pitchGlideRange.addEventListener("input", applyCustomPerformance);
  ui.el.volumeResponseRange.addEventListener("input", applyCustomPerformance);

  ui.el.calibrateBtn.addEventListener("click", startCalibration);
  ui.el.calibrationCaptureBtn.addEventListener("click", captureCalibrationStep);
  ui.el.calibrationCancelBtn.addEventListener("click", () => {
    calibrationStep = -1;
    calibrationRun++;
    calibrationCaptureBusy = false;
    ui.el.calibrationCaptureBtn.disabled = false;
    ui.el.calibrationDialog.close();
  });
  ui.el.trainingChk.addEventListener("change", () => {
    persistedSettings.trainingEnabled = ui.el.trainingChk.checked;
    ui.setTraining({ enabled: persistedSettings.trainingEnabled });
    persistCurrentSettings();
  });
  ui.el.resetSettingsBtn.addEventListener("click", () => {
    resetToDefaults();
    window.location.reload();
  });
  ui.el.cabinetChk.addEventListener("change", () => {
    persistedSettings.cabinetEnabled = ui.el.cabinetChk.checked;
    engine?.setCabinetEnabled(persistedSettings.cabinetEnabled);
    persistCurrentSettings();
  });
  ui.el.cabinetIrInput.addEventListener("change", async () => {
    const file = ui.el.cabinetIrInput.files?.[0];
    if (!file || !engine) return;
    try {
      const info = await engine.loadCabinetImpulse(await file.arrayBuffer());
      ui.setPerformanceStatus("IR cargada: {s} s · {ch} canal(es)", false, { s: num(info.duration, 2), ch: info.channels });
      ui.el.cabinetChk.checked = true;
      persistedSettings.cabinetEnabled = true;
      engine.setCabinetEnabled(true);
    } catch (error) {
      ui.setPerformanceStatus("No se pudo cargar la IR: {msg}", true, { msg: error.message });
    }
  });

  const updateCreative = () => {
    persistedSettings.creative = {
      x: Number(ui.el.creativeX.value) / 100,
      y: Number(ui.el.creativeY.value) / 100,
    };
    engine?.setCreativeMorph(persistedSettings.creative.x, persistedSettings.creative.y);
    persistCurrentSettings();
  };
  ui.el.creativeX.addEventListener("input", updateCreative);
  ui.el.creativeY.addEventListener("input", updateCreative);
  ui.el.droneBtn.addEventListener("click", () => {
    if (!state.drone) {
      if (!Number.isFinite(state.latestPerformedFrequency)) {
        ui.setPerformanceStatus("Muestra la mano de tono antes de congelar una nota.", true);
        return;
      }
      state.drone = true;
      state.frozenFrequency = state.latestPerformedFrequency;
      ui.setPerformanceStatus("Nota congelada en {hz} Hz.", false, { hz: num(state.frozenFrequency, 2) });
    } else {
      state.drone = false;
      state.frozenFrequency = null;
      ui.setPerformanceStatus("Nota liberada.");
    }
    ui.el.droneBtn.classList.toggle("active", state.drone);
    tx(ui.el.droneBtn, state.drone ? "Liberar nota" : "Congelar nota");
  });
  ui.el.gestureRecBtn.addEventListener("click", toggleGestureRecording);
  ui.el.gesturePlayBtn.addEventListener("click", playGestureRecording);
  ui.el.gestureExportBtn.addEventListener("click", exportGestureRecording);
  ui.el.gestureImportInput.addEventListener("change", importGestureRecording);

  // Grabación.
  ui.el.recBtn.addEventListener("click", toggleRecording);
}

// Forma y Brillo: los guardados por el usuario o, si no hay, los del sonido.
// Solo se habilitan con las voces históricas.
function syncTimbreControls(presetKey, timbre = null) {
  const preset = SOUND_PRESETS[presetKey] ?? SOUND_PRESETS[DEFAULT_SOUND_PRESET];
  const historical = isHistoricalProfile(preset.voiceProfile);
  ui.setTimbreControls(historical && timbre ? timbre : preset.timbre, historical);
}

function applyPerformanceConfig(showStatus = true) {
  const minHz = Number(ui.el.pitchMinHz.value);
  const maxHz = Number(ui.el.pitchMaxHz.value);
  const pitchGlideMs = Number(ui.el.pitchGlideRange.value);
  const volumeResponseMs = Number(ui.el.volumeResponseRange.value);

  syncOctaveControlFromFrequencies();
  ui.el.pitchGlideValue.textContent = `${pitchGlideMs} ms`;
  ui.el.volumeResponseValue.textContent = `${volumeResponseMs} ms`;

  if (
    !Number.isFinite(minHz) || !Number.isFinite(maxHz)
    || minHz < 16 || maxHz > 5000 || maxHz <= minHz * 1.05
  ) {
    ui.setPerformanceStatus(
      "Rango no válido: mínimo ≥ 16 Hz, máximo ≤ 5000 Hz y máximo mayor que mínimo.",
      true
    );
    return false;
  }

  for (const mapper of Object.values(mappers)) {
    mapper.setPositionSmoothing(persistedSettings.positionSmoothing);
  }
  // A5: la antena virtual solo existe en Clásico (mano derecha).
  for (const mapper of Object.values(mappers)) {
    mapper.setPrediction(Boolean(persistedSettings.pitchPrediction));
  }
  constantLatency.reset();
  mappers.classic.setAxis(persistedSettings.antennaMode ? "horizontal" : "vertical", {
    linearity: persistedSettings.antennaLinearity ?? 1,
  });
  mappers.classic.setPitchConfig({
    minHz,
    maxHz,
    inputLow: persistedSettings.pitch.inputLow,
    inputHigh: persistedSettings.pitch.inputHigh,
  });
  ui.setGuideConfig({
    pitchLow: persistedSettings.pitch.inputLow,
    pitchHigh: persistedSettings.pitch.inputHigh,
    volumeSilent: persistedSettings.volumeCalibration.silent,
    volumeLoud: persistedSettings.volumeCalibration.loud,
  });
  if (engine) {
    if (state.mode === "classic") {
      engine.resetControlResponse();
      engine.setControlResponse({ pitchGlideMs, volumeResponseMs }, "right");
    } else engine.resetControlResponse();
  }

  if (showStatus) {
    const octaves = Math.log2(maxHz / minHz);
    ui.setPerformanceStatus("{min}–{max} · {oct} octavas · campo vertical continuo", false, {
      min: freqToNoteName(minHz), max: freqToNoteName(maxHz), oct: num(octaves, 2),
    });
  } else ui.setPerformanceStatus("");
  if (showStatus) persistCurrentSettings();
  return true;
}

function syncOctaveControlFromFrequencies() {
  const minHz = Number(ui.el.pitchMinHz.value);
  const maxHz = Number(ui.el.pitchMaxHz.value);
  if (!Number.isFinite(minHz) || !Number.isFinite(maxHz) || minHz <= 0 || maxHz <= minHz) {
    ui.el.octaveSpanValue.textContent = "— oct";
    return;
  }
  const octaves = Math.log2(maxHz / minHz);
  const sliderOctaves = Math.min(7, Math.max(1, Math.round(octaves * 2) / 2));
  ui.el.octaveSpanRange.value = String(sliderOctaves);
  ui.el.octaveSpanValue.textContent = `${num(octaves, 1)} oct`;
}

// «Restablecer ajustes»: vuelve a la configuración inicial. El idioma se
// conserva y la notación lo acompaña (C D E si la interfaz está en inglés).
function resetToDefaults() {
  resetSettings();
  if (getLanguage() === "en") saveSettings({ ...DEFAULT_SETTINGS, notation: "english" });
}

function persistCurrentSettings() {
  persistedSettings = {
    ...persistedSettings,
    soundPreset: state.soundPreset,
    performancePreset: state.performancePreset,
    mode: state.mode,
    scale: state.scale,
    tonicPc: state.tonicPc,
    tuningStrength: state.tuningStrength,
    reference: state.reference,
    droneRecording: state.droneRecording,
    reverb: Number(ui.el.reverbRange.value) / 10,
    trainingEnabled: ui.el.trainingChk.checked,
    cameraDeviceId: ui.el.cameraSelect.value || persistedSettings.cameraDeviceId,
    cabinetEnabled: ui.el.cabinetChk.checked,
    guidesOpacity: ui.guideOpacity,
    guideLines: ui.guideLines,
    noteNaming: ui.noteNaming,
    notation: ui.notation,
    volumeCurve: state.volumeCurve,
    fistMute: state.fistMute,
    smallSpeakers: state.smallSpeakers,
    pitch: {
      ...persistedSettings.pitch,
      minHz: Number(ui.el.pitchMinHz.value),
      maxHz: Number(ui.el.pitchMaxHz.value),
      glideMs: Number(ui.el.pitchGlideRange.value),
      volumeResponseMs: Number(ui.el.volumeResponseRange.value),
    },
  };
  saveSettings(persistedSettings);
}

// Calibración guiada (A2 + C5): pictograma de postura, cuenta atrás en cada
// paso y, primero, 2 s con la mano quieta para medir el temblor real.
const CALIBRATION_STEPS = [
  {
    hand: "right", key: "still", still: true,
    pose: { side: "right", y: 0.5, still: true, label: "quieta 2 s" },
    text: "Mantén la mano derecha quieta a media altura, como si sostuvieras una nota. Mediremos tu temblor durante 2 s.",
  },
  {
    hand: "right", key: "pitchLow", pose: { side: "right", y: 0.85, label: "grave" },
    text: "Coloca la mano derecha en la posición de la nota más grave.",
  },
  {
    hand: "right", key: "pitchHigh", pose: { side: "right", y: 0.12, label: "agudo" },
    text: "Coloca la mano derecha en la posición de la nota más aguda.",
  },
  {
    hand: "left", key: "volumeSilent", pose: { side: "left", y: 0.82, label: "silencio" },
    text: "Coloca la mano izquierda en silencio, cerca de la antena de volumen.",
  },
  {
    hand: "left", key: "volumeLoud", pose: { side: "left", y: 0.25, label: "fuerte" },
    text: "Coloca la mano izquierda en la posición de volumen máximo.",
  },
];
let calibrationValues = {};
let calibrationCaptureBusy = false;
let calibrationRun = 0; // invalida cuentas atrás de una calibración anterior

function startCalibration() {
  if (!applyPerformanceConfig(false)) return;
  calibrationRun++;
  calibrationStep = 0;
  calibrationValues = {};
  ui.el.calibrationCaptureBtn.hidden = false;
  tx(ui.el.calibrationCancelBtn, "Cancelar");
  updateCalibrationDialog();
  ui.el.calibrationDialog.showModal();
}

function updateCalibrationDialog(message = null) {
  const step = CALIBRATION_STEPS[calibrationStep];
  ui.setCalibrationPose(step?.pose ?? null);
  tx(ui.el.calibrationInstruction, step?.text ?? "Calibración completada.");
  ui.el.calibrationProgress.classList.remove("countdown");
  if (message) tx(ui.el.calibrationProgress, message.text ?? message, message.params);
  else {
    tx(ui.el.calibrationProgress, "Paso {n} de {total}. Pulsa «Capturar» y tendrás {s} s para colocarte.", {
      n: calibrationStep + 1, total: CALIBRATION_STEPS.length, s: TREMOR.countdownSeconds,
    });
  }
}

const calibrationStillValid = (run, stepIndex) => run === calibrationRun
  && calibrationStep === stepIndex && ui.el.calibrationDialog.open;

async function waitCalibration(ms, run, stepIndex) {
  const end = performance.now() + ms;
  while (performance.now() < end) {
    if (!calibrationStillValid(run, stepIndex)) return false;
    await new Promise((resolve) => setTimeout(resolve, Math.min(100, end - performance.now())));
  }
  return calibrationStillValid(run, stepIndex);
}

// Recoge una muestra por fotograma procesado (no por refresco de pantalla).
// Con pocos fps alarga la medida (hasta 3×) para reunir «minFrames».
async function sampleCalibrationHand(side, durationMs, run, stepIndex, minFrames = 6) {
  const samples = [];
  let frames = 0;
  let lastHands = latestHands;
  const startedAt = performance.now();
  while (true) {
    const elapsed = performance.now() - startedAt;
    if (elapsed >= durationMs && (frames >= minFrames || elapsed >= durationMs * 3)) break;
    if (!calibrationStillValid(run, stepIndex)) return null;
    if (latestHands !== lastHands) {
      lastHands = latestHands;
      frames++;
      const hand = latestHands[side];
      if (hand) samples.push({ t: lastFrameT ?? performance.now() / 1000, y: hand.palm.y });
    }
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
  return { samples, frames };
}

async function captureCalibrationStep() {
  if (calibrationCaptureBusy || calibrationStep < 0) return;
  const step = CALIBRATION_STEPS[calibrationStep];
  const stepIndex = calibrationStep;
  const run = calibrationRun;
  const handName = step.hand === "right" ? "derecha" : "izquierda"; // se traduce al mostrarlo
  calibrationCaptureBusy = true;
  ui.el.calibrationCaptureBtn.disabled = true;
  try {
    for (let n = TREMOR.countdownSeconds; n > 0; n--) {
      ui.el.calibrationProgress.classList.add("countdown");
      tx(ui.el.calibrationProgress, String(n));
      if (!(await waitCalibration(1000, run, stepIndex))) return;
    }
    ui.el.calibrationProgress.classList.remove("countdown");
    tx(ui.el.calibrationProgress, step.still
      ? "Midiendo el temblor… no muevas la mano."
      : "Midiendo posición estable…");
    const result = await sampleCalibrationHand(
      step.hand, step.still ? TREMOR.stillSeconds * 1000 : 500, run, stepIndex
    );
    if (!result) return;
    const { samples, frames } = result;
    const detection = frames ? samples.length / frames : 0;
    if (samples.length < (step.still ? 12 : 4) || detection < 0.5) {
      updateCalibrationDialog({
        text: handName === "derecha"
          ? "No se detecta bien la mano derecha. Revisa la luz y vuelve a pulsar «Capturar»."
          : "No se detecta bien la mano izquierda. Revisa la luz y vuelve a pulsar «Capturar».",
      });
      return;
    }
    if (step.still) {
      const stats = tremorStats(samples);
      calibrationValues.still = {
        ...stats,
        detection,
        luma: videoLuma(ui.video, lumaCanvas),
        fps: stats.fps ?? tracking?.fps ?? null,
      };
    } else {
      const ys = samples.map((sample) => 1 - sample.y).sort((a, b) => a - b);
      calibrationValues[step.key] = ys[Math.floor(ys.length / 2)];
    }
  } finally {
    if (run === calibrationRun) {
      calibrationCaptureBusy = false;
      ui.el.calibrationCaptureBtn.disabled = false;
    }
  }

  calibrationStep++;
  if (calibrationStep < CALIBRATION_STEPS.length) {
    updateCalibrationDialog();
    return;
  }
  finishCalibration();
}

function finishCalibration() {
  const octaves = Math.log2(
    Number(ui.el.pitchMaxHz.value) / Number(ui.el.pitchMinHz.value)
  );
  const restart = (message) => {
    calibrationStep = 1; // el temblor ya está medido
    updateCalibrationDialog(message);
  };
  const minimumPitchSpan = Math.min(0.55, Math.max(0.22, octaves * 0.075));
  const pitchSpan = Math.abs(calibrationValues.pitchHigh - calibrationValues.pitchLow);
  if (pitchSpan < minimumPitchSpan) {
    restart({
      text: "El recorrido de tono es demasiado corto para {oct} octavas. Usa al menos el {pct} % de la altura.",
      params: { oct: num(octaves, 1), pct: Math.round(minimumPitchSpan * 100) },
    });
    return;
  }
  if (Math.abs(calibrationValues.volumeLoud - calibrationValues.volumeSilent) < 0.12) {
    restart({ text: "Las posiciones de volumen están demasiado próximas. Repite con un recorrido mayor." });
    return;
  }
  persistedSettings.pitch.inputLow = calibrationValues.pitchLow;
  persistedSettings.pitch.inputHigh = calibrationValues.pitchHigh;
  persistedSettings.volumeCalibration = {
    silent: calibrationValues.volumeSilent,
    loud: calibrationValues.volumeLoud,
  };

  // A2: suavizado a la medida del temblor, en el mapeo más exigente (Clásico).
  const still = calibrationValues.still;
  const centsPerUnit = 1200 * octaves / pitchSpan;
  let summary = { text: "Calibración completada." };
  let warnings = [];
  if (still?.sigma != null && still.fps) {
    const choice = chooseSmoothing(still.sigma, still.fps, centsPerUnit);
    persistedSettings.positionSmoothing = {
      minCutoff: choice.minCutoff, beta: choice.beta, sigma: still.sigma,
    };
    summary = {
      text: "Calibración completada. Temblor de la mano quieta: ±{raw} ¢; con el suavizado ajustado queda en ±{pred} ¢ (objetivo ≤ {target} ¢). Cámara a {fps} fps.",
      params: {
        raw: num(choice.rawCents, 1), pred: num(choice.predictedCents, 1),
        target: TREMOR.targetCents, fps: Math.round(still.fps),
      },
    };
    warnings = calibrationWarnings({
      detection: still.detection, fps: still.fps, luma: still.luma, reached: choice.reached,
    });
  }
  saveSettings(persistedSettings);
  applyPerformanceConfig(true);
  calibrationStep = -1;
  ui.setCalibrationPose(null);
  tx(ui.el.calibrationInstruction, summary.text, summary.params);
  ui.el.calibrationProgress.classList.remove("countdown");
  tx(ui.el.calibrationProgress, "");
  if (warnings.length) {
    const list = document.createElement("ul");
    list.className = "calibration-warnings";
    for (const text of warnings) {
      const item = document.createElement("li");
      item.textContent = text;
      list.append(item);
    }
    ui.el.calibrationProgress.append(list);
  } else tx(ui.el.calibrationProgress, "Condiciones correctas: luz, detección y fps.");
  ui.el.calibrationCaptureBtn.hidden = true;
  tx(ui.el.calibrationCancelBtn, "Cerrar");
}

function updateTraining(frequency, timestamp) {
  const enabled = ui.el.trainingChk.checked;
  if (!enabled || !Number.isFinite(frequency)) {
    ui.setTraining({ enabled: false });
    return;
  }
  const midi = freqToMidi(frequency);
  const cents = (midi - Math.round(midi)) * 100;
  pitchHistory.push({ t: timestamp, cents, frequency });
  pitchHistory = pitchHistory.filter((point) => timestamp - point.t <= 1.2);
  const mean = pitchHistory.reduce((sum, point) => sum + point.cents, 0) / pitchHistory.length;
  const variance = pitchHistory.reduce((sum, point) => sum + (point.cents - mean) ** 2, 0) / pitchHistory.length;
  let crossings = 0;
  for (let i = 1; i < pitchHistory.length; i++) {
    if ((pitchHistory[i - 1].cents - mean) * (pitchHistory[i].cents - mean) < 0) crossings++;
  }
  const duration = pitchHistory.length > 1 ? timestamp - pitchHistory[0].t : 0;
  const vibratoHz = duration > 0.5 && crossings >= 3 ? crossings / (2 * duration) : null;
  ui.setTraining({
    enabled: true,
    cents,
    stabilityCents: Math.sqrt(variance),
    vibratoHz,
  });
}

function recordGestureFrame(frequency, amplitude, timestamp) {
  if (!state.gestureRecording) return;
  const elapsed = timestamp - state.gestureStart;
  const last = state.gestureEvents[state.gestureEvents.length - 1];
  if (last && elapsed - last.t < 1 / 30) return;
  state.gestureEvents.push({
    t: elapsed,
    frequency,
    amplitude,
    preset: state.soundPreset,
  });
}

function toggleGestureRecording() {
  state.gestureRecording = !state.gestureRecording;
  if (state.gestureRecording) {
    state.gestureEvents = [];
    state.gestureStart = performance.now() / 1000;
  }
  ui.el.gestureRecBtn.classList.toggle("active", state.gestureRecording);
  tx(ui.el.gestureRecBtn, state.gestureRecording ? "Detener gestos" : "Grabar gestos");
  ui.el.gesturePlayBtn.disabled = state.gestureRecording || !state.gestureEvents.length;
  ui.el.gestureExportBtn.disabled = state.gestureRecording || !state.gestureEvents.length;
}

function playGestureRecording() {
  if (!engine || !state.gestureEvents.length || state.gesturePlaying) return;
  state.gesturePlaying = true;
  engine.silence("left");
  const voice = engine.getVoice("right");
  const startedAt = performance.now() / 1000;
  let index = 0;
  const tick = () => {
    if (!state.gesturePlaying) return;
    const elapsed = performance.now() / 1000 - startedAt;
    while (index < state.gestureEvents.length && state.gestureEvents[index].t <= elapsed) {
      const event = state.gestureEvents[index++];
      if (event.preset !== state.soundPreset) {
        state.soundPreset = event.preset;
        engine.setSoundPreset(event.preset);
      }
      voice.setFrequency(event.frequency);
      voice.setAmplitude(event.amplitude);
    }
    if (index < state.gestureEvents.length) requestAnimationFrame(tick);
    else {
      voice.setAmplitude(0);
      state.gesturePlaying = false;
    }
  };
  requestAnimationFrame(tick);
}

function exportGestureRecording() {
  if (!state.gestureEvents.length) return;
  const blob = new Blob([JSON.stringify({ version: 1, events: state.gestureEvents }, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = tr("theremin-gestos.json");
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function importGestureRecording() {
  const file = ui.el.gestureImportInput.files?.[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    if (!Array.isArray(parsed.events) || parsed.events.length > 18000) {
      throw new Error(tr("Formato o duración no válidos"));
    }
    state.gestureEvents = parsed.events.filter((event) =>
      Number.isFinite(event.t) && Number.isFinite(event.frequency) && Number.isFinite(event.amplitude)
    );
    ui.el.gesturePlayBtn.disabled = !state.gestureEvents.length;
    ui.el.gestureExportBtn.disabled = !state.gestureEvents.length;
    ui.setPerformanceStatus("{n} eventos de gesto importados.", false, { n: state.gestureEvents.length });
  } catch (error) {
    ui.setPerformanceStatus("No se pudo importar: {msg}", true, { msg: error.message });
  }
}

// --- Grabación ---------------------------------------------------------------
function toggleRecording() {
  if (!recorder || !recorder.isSupported()) return;
  if (recorder.recorder && recorder.recorder.state === "recording") {
    stopRecording();
  } else {
    startRecording();
  }
}

function startRecording() {
  ui.el.recResult.classList.add("hidden");
  recorder.start();
  ui.setRecording(true);
  recTimerId = setInterval(() => ui.setRecTimer(recorder.elapsedSeconds()), 200);
}

async function stopRecording() {
  clearInterval(recTimerId);
  const durationSeconds = recorder.elapsedSeconds();
  const webmBlob = await recorder.stop();
  ui.setRecording(false);
  if (!webmBlob) return;

  const webmUrl = URL.createObjectURL(webmBlob);
  let wavUrl = null, wavBlob = null;
  try {
    wavBlob = await blobToWav(webmBlob, engine.ctx);
    wavUrl = URL.createObjectURL(wavBlob);
  } catch (err) {
    console.warn("No se pudo generar WAV:", err);
  }
  ui.showRecResult({ webmUrl, wavUrl, durationSeconds });
}
