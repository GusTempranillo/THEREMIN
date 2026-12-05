// =============================================================================
// main.js — Orquestación: une visión, mapeo, escala, audio, grabación y UI
// =============================================================================
// Flujo: clic EMPEZAR → resume audio + cámara → init MediaPipe → por frame:
//   landmarks → One Euro (en mapping) → frecuencia/volumen → afinación →
//   voice.setFrequency/setAmplitude → actualiza UI.
// =============================================================================

import { HandTracking } from "./handTracking.js?v=3";
import { HandMapper } from "./mapping.js";
import {
  SCALE_LABELS, ScaleTuner, freqToMidi, freqToNoteName, getNotation, midiToFreq, noteNames, setNotation,
} from "./scale.js";
import { AudioEngine } from "./audioEngine.js";
import { AudioRecorder, blobToWav } from "./recorder.js";
import { UI } from "./ui.js?v=2";
import { PanelLayout } from "./layout.js";
import { LessonCoach } from "./coach.js";
import { lessonBaseMidi, loadLessonProgress, saveLessonProgress } from "./lessons.js";
// «tr» y no «t»: en este archivo «t» es el tiempo de cada fotograma.
import { getLanguage, initLanguage, num, onLanguageChange, setLanguage, t as tr } from "./i18n.js";
import { DEFAULT_SETTINGS, loadSettings, normalizeCalibrated, resetSettings, saveSettings } from "./settings.js?v=3";
import {
  CLASSIC_PITCH_START,
  DEFAULT_PERFORMANCE_PRESET,
  DEFAULT_SOUND_PRESET,
  PERFORMANCE_PRESETS,
  PITCH_RANGE,
  SOUND_PRESETS,
} from "./config.js";

// Límite del control «Octavas» (banda de configuración): el mismo número de
// octavas para las dos manos del Dúo y para Clásico. No es un techo en Hz
// compartido (eso haría que la mano derecha, más aguda de partida, se quedara
// corta antes que la izquierda): es un límite de octavas, igual para ambas.
const MAX_OCTAVES = 5.3;

// Reverb, escala, perfil de ejecución y cabinet siempre arrancan en su valor
// por defecto. La calibración de las manos sí se conserva.
const savedSettings = loadSettings();
let persistedSettings = {
  ...savedSettings,
  reverb: DEFAULT_SETTINGS.reverb,
  scale: DEFAULT_SETTINGS.scale,
  performancePreset: DEFAULT_SETTINGS.performancePreset,
  cabinetEnabled: DEFAULT_SETTINGS.cabinetEnabled,
  pitch: {
    ...DEFAULT_SETTINGS.pitch,
    inputLow: savedSettings.pitch.inputLow,
    inputHigh: savedSettings.pitch.inputHigh,
  },
};
const state = {
  mode: persistedSettings.mode ?? "duo",
  scale: persistedSettings.scale ?? "free",
  tonicPc: persistedSettings.tonicPc ?? 0,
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
  demoPlaying: false, // «Escuchar» de las lecciones: las manos no suenan mientras tanto
};

// Explicaciones de la escala y del modo elegidos (sección Notas y Manos).
const SCALE_HINTS = {
  free: "Libre: todas las alturas, como un theremin real.",
  chromatic: "Cromática: al parar la mano, la nota se ajusta al semitono más cercano.",
  pentatonic: "Pentatónica: 5 notas que siempre suenan bien juntas; al parar, se ajusta a ellas.",
  major: "Mayor: Do Re Mi… desde la tónica; al parar la mano, se ajusta a ella.",
  minor: "menor: de sonido más melancólico; al parar la mano, se ajusta a ella.",
};
const MODE_HINTS = {
  duo: "Dúo: cada mano es una voz (izquierda grave, derecha aguda). Separa el pulgar y el índice para que suene; júntalos para callar.",
  classic: "Clásico: mueve la derecha en horizontal en el 75 % derecho de la imagen. Más a la derecha, más agudo. La izquierda regula el volumen en vertical.",
};
// Notación de las notas (Do Re Mi o C D E), guardada aparte de los ajustes de sonido.
const NOTATION_KEY = "theremin-web:notation:v1";
// Idioma de la interfaz: español por defecto; inglés con el botón 🌐 (o
// ?lang=en en la dirección). Traduce ya los textos fijos de la página. Al
// cambiar de idioma la notación pasa a la habitual (Do Re Mi / C D E); luego
// se puede elegir la otra en «Notas».
const languageStart = initLanguage();
try {
  const savedNotation = localStorage.getItem(NOTATION_KEY);
  setNotation(languageStart.changed || !savedNotation
    ? (languageStart.lang === "en" ? "english" : "latin") : savedNotation);
  if (languageStart.changed) localStorage.setItem(NOTATION_KEY, getNotation());
} catch (_) { /* sin almacenamiento */ }

const ui = new UI();

// Paneles plegables (uno abierto, justo debajo de la imagen; Biblioteca y
// Laboratorio desde el pie) y altura de la imagen calculada para no tener que
// desplazar la página. Solo es distribución: no toca sonido ni detección.
const panelLayout = new PanelLayout({
  app: document.getElementById("app"),
  header: document.querySelector(".topbar"),
  stage: document.querySelector(".stage"),
  panels: document.getElementById("panels"),
  footer: document.querySelector(".app-footer"),
  extras: [document.getElementById("configBand")],
});
panelLayout.attach();
// El lienzo de las guías sigue el tamaño de la imagen cuando cambia la distribución.
new ResizeObserver(() => ui.resizeCanvas()).observe(document.querySelector(".video-wrap"));

// Componentes de audio/visión (se crean al pulsar EMPEZAR).
let engine = null;
let tracking = null;
let recorder = null;
let latestHands = { left: null, right: null };
let controlsWired = false;
let calibrationStep = -1;
const pitchHistory = { left: [], right: [] };
const HAND_DROPOUT_GRACE_SECONDS = 0.11;
const TRACKING_WATCHDOG_TIMEOUT_MS = 260;
const missingSince = { left: null, right: null };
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
// Lecciones guiadas: la guía va sobre el vídeo (coach.js). No cambian ningún
// ajuste: solo leen la nota que suena con la mano derecha. Para eso se apunta
// aquí el volumen de la voz derecha en cada fotograma (no lo modifica).
let lessonAmplitude = 0;
let lessonLeft = { freq: 0, amplitude: 0 }; // la voz izquierda en Dúo (para «Dos voces»)
const coach = new LessonCoach({
  getBaseMidi: (def) => {
    const g = lessonGeometry();
    const right = lessonBaseMidi(def, state.tonicPc, g.minFrequency, g.maxFrequency);
    if (def.kind !== "duo") return right;
    const l = mapperGeometry(mappers.left);
    return { right, left: lessonBaseMidi({ notes: def.left }, state.tonicPc, l.minFrequency, l.maxFrequency) };
  },
  getContext: () => ({ mode: state.mode, scale: state.scale, scaleLabel: SCALE_LABELS[state.scale] }),
  playNotes: playDemo,
  stopNotes: stopDemo,
  setMode: (mode) => ui.el.modeToggle.querySelector(`[data-mode="${mode}"]`)?.click(),
  onOpen: () => {
    panelLayout.closeAll();
    document.querySelector(".video-wrap")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  },
  loadProgress: loadLessonProgress,
  saveProgress: saveLessonProgress,
});
coach.attach();

const tuners = {
  left: new ScaleTuner(),
  right: new ScaleTuner(),
  classic: new ScaleTuner(),
};

ui.setPerformancePanel(
  state.performancePreset,
  PERFORMANCE_PRESETS[state.performancePreset]
);
document.title = tr("Theremin Web — cámara + Web Audio");
renderLanguageButtons();
for (const button of [ui.el.langBtn, ui.el.startLangBtn]) {
  button?.addEventListener("click", () => setLanguage(getLanguage() === "en" ? "es" : "en"));
}
onLanguageChange((lang) => {
  setNotation(lang === "en" ? "english" : "latin");
  try { localStorage.setItem(NOTATION_KEY, getNotation()); } catch (_) { /* sin almacenamiento */ }
  ui.refreshNotation();
  ui.el.tonicSelect.value = String(state.tonicPc);
  document.title = tr("Theremin Web — cámara + Web Audio");
  renderLanguageButtons();
  ui.el.performanceDescription.textContent = tr(PERFORMANCE_PRESETS[state.performancePreset]?.description ?? "");
  syncOctaveControlFromFrequencies();
  ui.setPerformanceStatus("");
  if (calibrationStep >= 0) updateCalibrationDialog();
  coach.refreshTexts();
  updateContextualUi();
});
ui.el.soundPresetSelect.value = state.soundPreset;
ui.el.scaleSelect.value = state.scale;
ui.el.tonicSelect.value = String(state.tonicPc);
// Teclados en los laterales: a la vista salvo que se hayan quitado (se guarda
// aparte de los ajustes de sonido).
const KEYBOARDS_KEY = "theremin-web:keyboards:v1";
try { ui.el.keyboardsChk.checked = localStorage.getItem(KEYBOARDS_KEY) !== "off"; } catch (_) { /* sin almacenamiento */ }
ui.el.keyboardsChk.addEventListener("change", () => {
  try { localStorage.setItem(KEYBOARDS_KEY, ui.el.keyboardsChk.checked ? "on" : "off"); } catch (_) { /* sin almacenamiento */ }
});
setReverbDisplay(Math.round(persistedSettings.reverb * 10));
ui.el.modeToggle.querySelectorAll(".seg-btn").forEach((button) => {
  button.classList.toggle("active", button.dataset.mode === state.mode);
});
for (const [id, value] of [
  ["pitchMinHz", persistedSettings.pitch.minHz],
  ["pitchMaxHz", persistedSettings.pitch.maxHz],
  ["pitchGlideRange", persistedSettings.pitch.glideMs],
  ["volumeResponseRange", persistedSettings.pitch.volumeResponseMs],
]) ui.el[id].value = String(value);
applyPerformanceConfig(false);
applyDuoOctaves(Number(ui.el.octaveSpanRange.value));
updateContextualUi();

let lastFrameT = null;
let recTimerId = null;

// --- Arranque ----------------------------------------------------------------
ui.el.startBtn.addEventListener("click", onStart);

async function onStart() {
  if (state.started) return;
  ui.el.startBtn.disabled = true;
  ui.el.gpuChk.disabled = true;
  const preferGpu = ui.el.gpuChk.checked;
  try {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      throw new Error(
        "La cámara necesita una conexión HTTPS válida (o localhost)."
      );
    }

    ui.setStartStatus("Iniciando audio…");
    ui.setSessionStatus("Iniciando audio…");
    engine = new AudioEngine();
    await engine.resume();
    await engine.setupVoices();
    applyPerformanceConfig(false);

    // Pedir la cámara antes de descargar MediaPipe evita que una incidencia
    // de CDN/modelo parezca un bucle sin solicitud de permiso.
    ui.setStartStatus("Pidiendo cámara…");
    ui.setSessionStatus("Solicitando cámara…");
    tracking = new HandTracking(ui.video);
    tracking.setRoleBoundary(state.mode === "classic" ? 1 - CLASSIC_PITCH_START : 0.5);
    await tracking.startCamera(persistedSettings.cameraDeviceId);

    ui.setStartStatus("Cargando modelo de manos…");
    ui.setSessionStatus("Cargando seguimiento…");
    await withTimeout(
      tracking.init({ preferGpu }),
      preferGpu ? 50000 : 30000,
      "La carga del modelo de manos está tardando demasiado. Comprueba la conexión del sitio."
    );
    const cameras = await tracking.listCameras();
    const activeDevice = tracking.stream?.getVideoTracks()?.[0]?.getSettings()?.deviceId ?? "";
    ui.setCameras(cameras, activeDevice);

    // Aplica el perfil completo (voz, cabinet y efectos) antes de abrir el loop.
    const preset = engine.setSoundPreset(ui.el.soundPresetSelect.value, true);
    state.soundPreset = ui.el.soundPresetSelect.value;
    engine.setReverbAmount(persistedSettings.reverb ?? preset.reverb);
    engine.setCabinetEnabled(Boolean(persistedSettings.cabinetEnabled), true);
    setReverbDisplay(Math.round((persistedSettings.reverb ?? preset.reverb) * 10));

    // Grabación (solo audio) desde la mezcla maestra.
    recorder = new AudioRecorder(engine.recordDestination.stream);
    if (!recorder.isSupported()) {
      ui.setRecError("Grabación no soportada en este navegador");
    }

    tracking.onResults = onHands;
    tracking.onTrackingError = () => {
      silenceForTrackingGap();
      ui.setSessionStatus("No se pudo recuperar el seguimiento en CPU. Reinicia la sesión.", true);
    };
    resetHandContinuity();
    tracking.start();

    state.started = true;
    startTrackingWatchdog();
    ui.showApp();
    panelLayout.closeAll();
    panelLayout.fit();
    ui.setSessionStatus("Cámara y audio listos");
    if (!controlsWired) { wireControls(); controlsWired = true; }
  } catch (err) {
    console.error(err);
    tracking?.close();
    tracking = null;
    await engine?.close();
    engine = null;
    const message = startupErrorMessage(err);
    ui.setStartStatus(message.text, true, message.params);
    ui.setSessionStatus("No se pudo iniciar la sesión", true);
    ui.el.startBtn.disabled = false;
    ui.el.gpuChk.disabled = false;
  }
}

// Texto en español (y sus parámetros) para mostrarlo traducido.
function startupErrorMessage(error) {
  const text = (s, params) => ({ text: s, params });
  switch (error?.name) {
    case "NotAllowedError":
      return text("El navegador ha bloqueado la cámara. Permítela para este sitio y recarga.");
    case "NotFoundError":
      return text("No se ha encontrado ninguna webcam disponible.");
    case "NotReadableError":
      return text("La webcam está ocupada por otra aplicación o no responde.");
    case "OverconstrainedError":
      return text("La webcam no admite la configuración solicitada.");
    case "SecurityError":
      return text("El navegador no permite usar la webcam desde este sitio.");
    case "TimeoutError":
      return text(error.message);
    default: {
      // El aviso de HTTP lleva un número: se traduce con su parámetro.
      const http = /^El modelo de manos no responde \(HTTP (\d+)\)\.$/.exec(error?.message ?? "");
      if (http) return text("El modelo de manos no responde (HTTP {status}).", { status: http[1] });
      if (error?.message?.startsWith("MediaPipe")) return text(error.message);
      return error?.message
        ? text("No se pudo iniciar la cámara: {msg}", { msg: tr(error.message) })
        : text("No se pudo iniciar la cámara. Comprueba HTTPS y los permisos del sitio.");
    }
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
  coach.close();
  state.started = false;
  state.gesturePlaying = false;
  state.drone = false;
  state.frozenFrequency = null;
  state.latestPerformedFrequency = null;
  stopTrackingWatchdog();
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
  ui.el.gpuChk.disabled = false;
}

async function restartApp() {
  await stopApp();
  await onStart();
}

async function restartSession() {
  const shouldResetSettings = window.confirm(tr(
    "¿También quieres restablecer los ajustes predeterminados?\n\nAceptar: reiniciar y restablecer ajustes.\nCancelar: reiniciar solo la sesión."
  ));
  if (shouldResetSettings) {
    resetSettings();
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

  // Durante el «Escuchar» de una lección suena la demostración, no las manos.
  if (!state.demoPlaying) {
    if (state.mode === "duo") {
      processSide("left", hands.left, t, dt);
      processSide("right", hands.right, t, dt);
    } else {
      processClassic(hands, t, dt);
    }
  }
  if (!hands.right) lessonAmplitude = 0;
  if (!hands.left || state.mode !== "duo") lessonLeft = { freq: 0, amplitude: 0 };
  if (coach.running && !state.demoPlaying) {
    coach.update(dt, {
      freq: hands.right ? state.latestPerformedFrequency ?? 0 : 0,
      amplitude: lessonAmplitude,
      present: Boolean(hands.right),
      left: { ...lessonLeft, present: Boolean(hands.left) },
      leftPresent: Boolean(hands.left),
    });
  }

  // El audio queda programado antes de cualquier trabajo de canvas/DOM que
  // pueda introducir jitter en un dispositivo lento.
  ui.clearOverlay();
  // Teclados de piano: con el rango y la calibración de cada
  // mano que da notas (en Clásico, solo la derecha). Solo dibujo.
  if (ui.el.keyboardsChk?.checked) {
    if (state.mode === "duo") {
      ui.drawKeyboard(mapperGeometry(mappers.right), "right");
      ui.drawKeyboard(mapperGeometry(mappers.left), "left");
    } else ui.drawKeyboard(mapperGeometry(mappers.classic), "right");
  }
  ui.drawGuides(state.mode);
  if (hands.left) ui.drawHand("left", hands.left.landmarks, hands.left.palm);
  if (hands.right) ui.drawHand("right", hands.right.landmarks, hands.right.palm);
  const lessonTarget = coach.target;
  if (lessonTarget) {
    ui.drawLessonTarget(lessonTarget, lessonGeometry(), hands.right?.palm ?? null);
    if (lessonTarget.left) {
      ui.drawLessonTarget(lessonTarget.left, mapperGeometry(mappers.left), hands.left?.palm ?? null, "left");
    }
  }
  ui.setDiagnostics(
    tracking?.fps ?? 0,
    (engine?.ctx?.baseLatency ?? 0) + (engine?.ctx?.outputLatency ?? 0),
    tracking?.delegate === "CPU" && tracking.gpuRequested ? tr("CPU (respaldo)") : tracking?.delegate
  );
}

function handAvailability(side, hand, timestamp) {
  if (hand) {
    missingSince[side] = null;
    return "present";
  }
  if (missingSince[side] == null) missingSince[side] = timestamp;
  return timestamp - missingSince[side] <= HAND_DROPOUT_GRACE_SECONDS
    ? "grace" : "expired";
}

function resetHandContinuity() {
  missingSince.left = null;
  missingSince.right = null;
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
      pitchHistory[side] = [];
      ui.updateReadout(side, { active: false });
    }
    return;
  }

  const m = mappers[side].process(hand, t);
  const tunedFreq = tuners[side].apply(
    m.frequency, m.velocity, state.scale, state.tonicPc, dt
  );
  const performedFrequency = side === "right" && state.drone && state.frozenFrequency
    ? state.frozenFrequency : tunedFreq;
  if (side === "right") state.latestPerformedFrequency = performedFrequency;
  voice.setFrequency(performedFrequency, false, dt);
  voice.setAmplitude(m.volume);
  if (side === "right") lessonAmplitude = m.volume;
  else lessonLeft = { freq: performedFrequency, amplitude: m.volume };

  // En Dúo cada mano toca su propia nota: cada una lleva su afinación.
  const tuning = updateTraining(side, performedFrequency, t);
  ui.updateReadout(side, {
    active: true, frequency: performedFrequency, volume: m.volume, yNorm: m.yNorm,
    ...tuning,
  });
  if (side === "right") recordGestureFrame(performedFrequency, m.volume, t);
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
  let volume = leftAvailability === "grace" ? lastClassicVolume : 0;
  if (leftAvailability === "present") {
    const lm = mappers.left.process(left, t);
    volume = normalizeCalibrated(
      lm.yNorm,
      persistedSettings.volumeCalibration.silent,
      persistedSettings.volumeCalibration.loud
    );
    lastClassicVolume = volume;
    ui.updateReadout("left", {
      active: true, frequency: 0, volume, yNorm: lm.yNorm, volOnly: true,
    });
    ui.readouts.left.note.textContent = "VOL";
    ui.readouts.left.freq.textContent = tr("control de volumen");
  } else if (leftAvailability === "expired") {
    mappers.left.reset();
    ui.updateReadout("left", { active: false });
    lastClassicVolume = 0;
  }
  // La mano izquierda solo controla volumen en Clásico: no tiene afinación.
  pitchHistory.left = [];

  if (rightAvailability === "present") {
    const m = mappers.classic.process(right, t);
    const voiceProfile = SOUND_PRESETS[state.soundPreset].voiceProfile;
    const rcaPerformance = voiceProfile === "rca" || voiceProfile === "rockmore";
    const tunedFreq = tuners.classic.apply(
      m.frequency, m.velocity, state.scale, state.tonicPc, dt
    );
    const performedFrequency = state.drone && state.frozenFrequency
      ? state.frozenFrequency : tunedFreq;
    state.latestPerformedFrequency = performedFrequency;
    voice.setFrequency(performedFrequency, false, dt);
    // RCA/Rockmore exige la mano de volumen: no se inventa una envolvente con
    // la pinza derecha cuando la izquierda desaparece.
    const hasVolumeHand = leftAvailability === "present" || leftAvailability === "grace";
    const amplitude = hasVolumeHand ? volume : (rcaPerformance ? 0 : m.volume);
    voice.setAmplitude(amplitude);
    lessonAmplitude = amplitude;
    const tuning = updateTraining("right", performedFrequency, t);
    ui.updateReadout("right", {
      active: true, frequency: performedFrequency,
      volume: amplitude, yNorm: m.yNorm,
      ...tuning,
    });
    recordGestureFrame(performedFrequency, amplitude, t);
  } else if (rightAvailability === "expired") {
    engine.silence("right");
    mappers.classic.reset();
    pitchHistory.right = [];
    ui.updateReadout("right", { active: false });
  } else {
    // Aunque el tono se mantenga durante un dropout breve, la antena de
    // volumen debe conservar toda su rapidez para staccato y silencio.
    const hasVolumeHand = leftAvailability === "present" || leftAvailability === "grace";
    voice.setAmplitude(hasVolumeHand ? volume : 0);
  }
}

// --- Lecciones guiadas -------------------------------------------------------
// Rango y calibración de la mano que da el tono (para colocar la lección y
// dibujar la línea de la nota objetivo). Solo se leen.
function lessonGeometry() {
  return mapperGeometry(state.mode === "duo" ? mappers.right : mappers.classic);
}
function mapperGeometry(m) {
  return { minFrequency: m.minFrequency, maxFrequency: m.maxFrequency, inputLow: m.inputLow, inputHigh: m.inputHigh, axis: m.pitchAxis };
}

// «Escuchar»: la voz derecha toca la demostración sola (las manos no suenan
// mientras tanto) y onNote mueve la línea verde. score = [{ midi, hold, slide,
// left, swell }]: con slide > 0 se llega a la nota deslizando (glissando) en
// slide s, con la voz enviando pasos cada 30 ms como lo haría la mano; si no,
// salta. left = nota de la voz izquierda a la vez («Dos voces», en Dúo).
// swell = s de una «respiración» del volumen (crece y se apaga).
let demoRun = 0;
function playDemo(score, onNote) {
  if (!engine) return Promise.resolve();
  const run = ++demoRun;
  state.demoPlaying = true;
  engine.silence("left");
  const voice = engine.getVoice("right");
  const leftVoice = engine.getVoice("left");
  const STEP_MS = 30;
  return new Promise((resolve) => {
    let index = 0;
    const alive = () => run === demoRun;
    const finish = () => {
      voice.setAmplitude(0);
      leftVoice?.setAmplitude(0);
      state.demoPlaying = false;
      resolve();
    };
    // Sostiene la nota; si la siguiente no llega deslizando, deja un pequeño
    // hueco antes (así las notas repetidas se oyen).
    const hold = (event) => {
      const legato = (score[index]?.slide ?? 0) > 0;
      if (!legato) {
        setTimeout(() => {
          if (!alive()) return;
          voice.setAmplitude(0);
          leftVoice?.setAmplitude(0);
        }, event.hold * 850);
      }
      setTimeout(() => (alive() ? step() : resolve()), event.hold * 1000);
    };
    const step = () => {
      if (index >= score.length) return finish();
      const event = score[index++];
      const prev = score[index - 2];
      if (prev && event.slide > 0) {
        const started = performance.now();
        voice.setAmplitude(0.75);
        const glide = () => {
          if (!alive()) return resolve();
          const k = Math.min(1, (performance.now() - started) / (event.slide * 1000));
          const midi = prev.midi + (event.midi - prev.midi) * k;
          onNote?.(midi);
          voice.setFrequency(midiToFreq(midi), false, STEP_MS / 1000);
          if (k < 1) setTimeout(glide, STEP_MS);
          else hold(event);
        };
        glide();
      } else if (event.swell > 0) {
        // Respiración: la nota fija y el volumen sube y baja (seno).
        onNote?.(event.midi);
        voice.setFrequency(midiToFreq(event.midi), true);
        const started = performance.now();
        const breathe = () => {
          if (!alive()) return resolve();
          const k = Math.min(1, (performance.now() - started) / (event.swell * 1000));
          voice.setAmplitude(0.75 * Math.sin(Math.PI * k));
          if (k < 1) setTimeout(breathe, STEP_MS);
          else hold(event);
        };
        breathe();
      } else {
        onNote?.(event.midi, event.left);
        voice.setFrequency(midiToFreq(event.midi), index === 1);
        voice.setAmplitude(0.75);
        if (event.left != null && leftVoice) {
          leftVoice.setFrequency(midiToFreq(event.left), index === 1);
          leftVoice.setAmplitude(0.6);
        }
        hold(event);
      }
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
  const presetModes = { rca: "classic", rockmore: "classic", scifi: "duo", experimental: "duo" };
  const defaultPresetByMode = { classic: "rca", duo: DEFAULT_SOUND_PRESET };
  const modeButtons = ui.el.modeToggle.querySelectorAll(".seg-btn");

  const applyMode = (mode) => {
    state.mode = mode;
    tracking?.setRoleBoundary(mode === "classic" ? 1 - CLASSIC_PITCH_START : 0.5);
    modeButtons.forEach((button) => {
      button.classList.toggle("active", button.dataset.mode === mode);
    });
    applyPerformanceConfig(false);
    // Silencia todo al cambiar de modo para evitar voces colgadas.
    engine.silence("left");
    engine.silence("right");
    Object.values(mappers).forEach((mapper) => mapper.reset());
    Object.values(tuners).forEach((tuner) => tuner.reset());
    resetHandContinuity();
  };

  const applySoundPreset = (key) => {
    state.soundPreset = key;
    ui.el.soundPresetSelect.value = key;
    const preset = engine.setSoundPreset(key);
    persistedSettings.cabinetEnabled = Boolean(preset.cabinet);
    engine.setCabinetEnabled(persistedSettings.cabinetEnabled);
    setReverbDisplay(Math.round(preset.reverb * 10));
  };

  modeButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const mode = button.dataset.mode;
      if (presetModes[state.soundPreset] !== mode) {
        applySoundPreset(defaultPresetByMode[mode]);
      }
      applyMode(mode);
      persistCurrentSettings();
    });
  });
  ui.el.soundPresetSelect.addEventListener("change", (event) => {
    applySoundPreset(event.target.value);
    const mode = presetModes[state.soundPreset];
    if (mode && mode !== state.mode) applyMode(mode);
    persistCurrentSettings();
  });

  ui.el.scaleSelect.addEventListener("change", (e) => {
    state.scale = e.target.value; persistCurrentSettings(); updateContextualUi();
  });
  ui.el.tonicSelect.addEventListener("change", (e) => {
    state.tonicPc = parseInt(e.target.value, 10); persistCurrentSettings(); updateContextualUi();
  });
  // Notación: solo cambia cómo se escriben las notas (tarjetas, tónica, lecciones).
  ui.el.notationToggle?.querySelectorAll(".seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      setNotation(btn.dataset.notation);
      try { localStorage.setItem(NOTATION_KEY, getNotation()); } catch (_) { /* sin almacenamiento */ }
      ui.refreshNotation();
      ui.el.tonicSelect.value = String(state.tonicPc);
      coach.refreshTexts();
      updateContextualUi();
    });
  });
  ui.el.reverbRange.addEventListener("input", (e) => {
    engine.setReverbAmount(Number(e.target.value) / 10);
    if (ui.el.reverbValue) ui.el.reverbValue.textContent = `(${e.target.value})`;
    persistCurrentSettings();
    updateContextualUi();
  });

  ui.el.performancePresetSelect.addEventListener("change", (event) => {
    const key = event.target.value;
    state.performancePreset = key;
    const preset = PERFORMANCE_PRESETS[key];
    if (key !== "custom") ui.setPerformancePanel(key, preset);
    else ui.el.performanceDescription.textContent = tr(preset.description);
    applyPerformanceConfig(true);
  });

  const applyCustomPerformance = () => {
    state.performancePreset = "custom";
    ui.el.performancePresetSelect.value = "custom";
    ui.el.performanceDescription.textContent = tr(PERFORMANCE_PRESETS.custom.description);
    applyPerformanceConfig(true);
  };
  const applyFrequencyEdit = () => {
    syncOctaveControlFromFrequencies();
    applyCustomPerformance();
  };
  const applyOctaveSpan = (octaves) => {
    const minHz = Number(ui.el.pitchMinHz.value);
    if (!Number.isFinite(minHz) || minHz <= 0) return;
    const boundedOctaves = Math.min(MAX_OCTAVES, Math.max(1, octaves));
    const maxHz = Math.min(5000, minHz * Math.pow(2, boundedOctaves));
    ui.el.pitchMaxHz.value = maxHz.toFixed(2);
    syncOctaveControlFromFrequencies();
    applyCustomPerformance();
  };
  ui.el.pitchMinHz.addEventListener("input", applyFrequencyEdit);
  ui.el.pitchMaxHz.addEventListener("input", applyFrequencyEdit);
  ui.el.octaveSpanRange.addEventListener("input", () => {
    const octaves = Number(ui.el.octaveSpanRange.value);
    applyOctaveSpan(octaves);
    applyDuoOctaves(octaves);
  });
  ui.el.octaveDownBtn?.addEventListener("click", () => {
    applyOctaveSpan(Number(ui.el.octaveSpanRange.value) - 0.5);
  });
  ui.el.octaveUpBtn?.addEventListener("click", () => {
    applyOctaveSpan(Number(ui.el.octaveSpanRange.value) + 0.5);
  });
  ui.el.pitchGlideRange.addEventListener("input", applyCustomPerformance);
  ui.el.volumeResponseRange.addEventListener("input", applyCustomPerformance);

  ui.el.calibrateBtn.addEventListener("click", startCalibration);
  ui.el.calibrationCaptureBtn.addEventListener("click", captureCalibrationStep);
  ui.el.calibrationCancelBtn.addEventListener("click", () => {
    calibrationStep = -1;
    ui.el.calibrationDialog.close();
  });
  ui.el.resetSettingsBtn.addEventListener("click", () => {
    if (!window.confirm(tr("¿Volver a los ajustes iniciales? Se perderán el sonido, el rango y la calibración que tengas guardados."))) return;
    resetSettings();
    window.location.reload();
  });
  ui.el.recCloseBtn?.addEventListener("click", () => ui.el.recResult.classList.add("hidden"));
  ui.el.cabinetIrInput.addEventListener("change", async () => {
    const file = ui.el.cabinetIrInput.files?.[0];
    if (!file || !engine) return;
    try {
      const info = await engine.loadCabinetImpulse(await file.arrayBuffer());
      ui.setPerformanceStatus(tr("IR cargada: {s} s · {n} canal(es)", { s: num(info.duration, 2), n: info.channels }));
      persistedSettings.cabinetEnabled = true;
      engine.setCabinetEnabled(true);
    } catch (error) {
      ui.setPerformanceStatus(tr("No se pudo cargar la IR: {msg}", { msg: error.message }), true);
    }
  });

  // (El «Laboratorio creativo» —carácter X/Y, congelar nota y gestos— se quitó
  // de la página: nadie lo usaba. Sus valores quedan en su estado por defecto.)

  // Grabación.
  ui.el.recBtn.addEventListener("click", toggleRecording);
}

// Pone el valor del slider de reverb y su lectura numérica «(n)» junto a la
// etiqueta, siempre sincronizados.
function setReverbDisplay(value) {
  ui.el.reverbRange.value = String(value);
  if (ui.el.reverbValue) ui.el.reverbValue.textContent = `(${value})`;
}

// Octavas del Dúo: cada mano conserva su nota base (grave/aguda) y extiende
// su registro hasta el número de octavas elegido en la banda (hasta MAX_OCTAVES).
// El límite es el mismo número de octavas para las dos manos (no un techo
// compartido en Hz), así que ambas llegan al mismo número de octavas aunque
// la mano derecha suene más aguda que la izquierda en términos absolutos.
function applyDuoOctaves(octaves) {
  const bounded = Math.min(MAX_OCTAVES, Math.max(1, octaves));
  for (const side of ["left", "right"]) {
    const fBase = PITCH_RANGE[side].fBase;
    const maxHz = fBase * Math.pow(2, bounded);
    mappers[side].setPitchConfig({ minHz: fBase, maxHz });
  }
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
      tr("Rango no válido: mínimo ≥ 16 Hz, máximo ≤ 5000 Hz y máximo mayor que mínimo."),
      true
    );
    return false;
  }

  mappers.classic.setPitchConfig({
    minHz,
    maxHz,
    inputLow: persistedSettings.pitch.inputLow,
    inputHigh: persistedSettings.pitch.inputHigh,
  });
  ui.setGuideConfig({
    pitchLow: mappers.classic.inputLow,
    pitchHigh: mappers.classic.inputHigh,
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
    ui.setPerformanceStatus(tr("{min}–{max} · {n} octavas · campo horizontal continuo", {
      min: freqToNoteName(minHz), max: freqToNoteName(maxHz), n: num(octaves, 2),
    }));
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
  // El slider admite décimas (0.1): redondeamos a esa misma precisión para
  // que su posición coincida con el número que se muestra junto a «Octavas».
  const sliderOctaves = Math.min(MAX_OCTAVES, Math.max(1, Math.round(octaves * 10) / 10));
  ui.el.octaveSpanRange.value = String(sliderOctaves);
  ui.el.octaveSpanValue.textContent = `${num(octaves, 1)} oct`;
}

function persistCurrentSettings() {
  updateContextualUi();
  persistedSettings = {
    ...persistedSettings,
    soundPreset: state.soundPreset,
    performancePreset: state.performancePreset,
    mode: state.mode,
    scale: state.scale,
    tonicPc: state.tonicPc,
    reverb: Number(ui.el.reverbRange.value) / 10,
    cameraDeviceId: ui.el.cameraSelect.value || persistedSettings.cameraDeviceId,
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

// Cabeceras de las secciones (lo elegido), explicaciones de lo elegido y, en
// Dúo, en gris lo que solo se aplica en Clásico. Solo toca la página.
function updateContextualUi() {
  const duo = state.mode !== "classic";
  ui.el.app.classList.toggle("classic-mode", !duo);
  const soundOption = ui.el.soundPresetSelect.options[ui.el.soundPresetSelect.selectedIndex];
  const scaleLabel = ui.el.scaleSelect.options[ui.el.scaleSelect.selectedIndex]?.textContent ?? "Libre";
  const tonic = noteNames()[state.tonicPc] ?? "";
  const range = duo ? tr("registros fijos") : `${Number(ui.el.pitchMinHz.value) > 0 ? freqToNoteName(Number(ui.el.pitchMinHz.value)) : ""}–${Number(ui.el.pitchMaxHz.value) > 0 ? freqToNoteName(Number(ui.el.pitchMaxHz.value)) : ""}`;
  ui.setSummaries({
    sound: `${soundOption?.textContent ?? ""} · ${tr("sala {n}", { n: ui.el.reverbRange.value })}${persistedSettings.cabinetEnabled ? ` · ${tr("altavoz 1929")}` : ""}`,
    notes: `${scaleLabel} · ${tonic} · ${range}`,
    hands: tr(duo ? "Dúo · pellizco = volumen" : "Clásico · izquierda = volumen"),
  });
  if (ui.el.soundHint) ui.el.soundHint.textContent = soundOption?.title ?? "";
  if (ui.el.scaleHint) ui.el.scaleHint.textContent = tr(SCALE_HINTS[state.scale] ?? "");
  if (ui.el.modeHint) ui.el.modeHint.textContent = tr(MODE_HINTS[duo ? "duo" : "classic"]);
  ui.el.notationToggle?.querySelectorAll(".seg-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.notation === getNotation());
  });
  document.querySelectorAll(".classic-only").forEach((block) => {
    block.classList.toggle("is-off", duo);
    block.querySelectorAll("input, select, button").forEach((el) => { el.disabled = duo; });
  });
}

// Botón 🌐: muestra el otro idioma (en ese idioma).
function renderLanguageButtons() {
  const english = getLanguage() === "en";
  for (const button of [ui.el.langBtn, ui.el.startLangBtn]) {
    if (!button) continue;
    button.textContent = english ? "Español" : "English";
    button.lang = english ? "es" : "en";
    button.setAttribute("aria-label", english ? "Cambiar a español" : "Switch to English");
  }
}

const CALIBRATION_STEPS = [
  { hand: "right", key: "pitchLow", text: "Coloca la mano derecha en el extremo izquierdo de la zona de tono." },
  { hand: "right", key: "pitchHigh", text: "Coloca la mano derecha en el extremo derecho de la zona de tono." },
  { hand: "left", key: "volumeSilent", text: "Coloca la mano izquierda en silencio, cerca de la antena de volumen." },
  { hand: "left", key: "volumeLoud", text: "Coloca la mano izquierda en la posición de volumen máximo." },
];
let calibrationValues = {};
let calibrationCaptureBusy = false;

function startCalibration() {
  if (!applyPerformanceConfig(false)) return;
  calibrationStep = 0;
  calibrationValues = {};
  updateCalibrationDialog();
  ui.el.calibrationDialog.showModal();
}

function updateCalibrationDialog() {
  const step = CALIBRATION_STEPS[calibrationStep];
  ui.el.calibrationInstruction.textContent = tr(step?.text ?? "Calibración completada.");
  ui.el.calibrationProgress.textContent = `${calibrationStep + 1} / ${CALIBRATION_STEPS.length}`;
}

async function captureCalibrationStep() {
  if (calibrationCaptureBusy || calibrationStep < 0) return;
  const step = CALIBRATION_STEPS[calibrationStep];
  const stepIndex = calibrationStep;
  calibrationCaptureBusy = true;
  ui.el.calibrationCaptureBtn.disabled = true;
  ui.el.calibrationProgress.textContent = tr("Midiendo posición estable…");

  const samples = [];
  const startedAt = performance.now();
  while (
    performance.now() - startedAt < 340
    && calibrationStep === stepIndex
    && ui.el.calibrationDialog.open
  ) {
    const hand = latestHands[step.hand];
    if (hand) {
      const position = 1 - hand.palm[step.hand === "right" ? "x" : "y"];
      if (step.hand === "left" || position >= CLASSIC_PITCH_START) samples.push(position);
    }
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
  calibrationCaptureBusy = false;
  ui.el.calibrationCaptureBtn.disabled = false;
  if (calibrationStep !== stepIndex || !ui.el.calibrationDialog.open) return;
  if (samples.length < 6) {
    ui.el.calibrationProgress.textContent = tr(step.hand === "right" ? "Pon la mano derecha dentro de la zona de tono." : "No se detecta la mano izquierda.");
    return;
  }
  samples.sort((a, b) => a - b);
  calibrationValues[step.key] = samples[Math.floor(samples.length / 2)];

  calibrationStep++;
  if (calibrationStep < CALIBRATION_STEPS.length) {
    updateCalibrationDialog();
    return;
  }
  const octaves = Math.log2(
    Number(ui.el.pitchMaxHz.value) / Number(ui.el.pitchMinHz.value)
  );
  const minimumPitchSpan = Math.min(0.55, Math.max(0.22, octaves * 0.075));
  if (calibrationValues.pitchHigh - calibrationValues.pitchLow < minimumPitchSpan) {
    calibrationStep = 0;
    calibrationValues = {};
    ui.el.calibrationInstruction.textContent = tr(CALIBRATION_STEPS[0].text);
    ui.el.calibrationProgress.textContent = tr("El recorrido de tono es demasiado corto para {n} octavas. Ve de izquierda a derecha y usa al menos el {p} % del ancho.", {
      n: num(octaves, 1), p: Math.round(minimumPitchSpan * 100),
    });
    return;
  }
  if (Math.abs(calibrationValues.volumeLoud - calibrationValues.volumeSilent) < 0.12) {
    calibrationStep = 0;
    calibrationValues = {};
    ui.el.calibrationInstruction.textContent = tr(CALIBRATION_STEPS[0].text);
    ui.el.calibrationProgress.textContent = tr("Las posiciones de volumen están demasiado próximas. Repite con un recorrido mayor.");
    return;
  }
  persistedSettings.pitch.inputLow = calibrationValues.pitchLow;
  persistedSettings.pitch.inputHigh = calibrationValues.pitchHigh;
  persistedSettings.volumeCalibration = {
    silent: calibrationValues.volumeSilent,
    loud: calibrationValues.volumeLoud,
  };
  saveSettings(persistedSettings);
  applyPerformanceConfig(true);
  calibrationStep = -1;
  ui.el.calibrationDialog.close();
}

// Afinación por mano (cents, estabilidad, vibrato): siempre activa, se pinta
// en la tarjeta lateral de cada mano (izquierda y derecha). Cada mano lleva su
// propio historial de cents, porque en Dúo cada una toca su propia nota.
function updateTraining(side, frequency, timestamp) {
  if (!Number.isFinite(frequency) || frequency <= 0) {
    pitchHistory[side] = [];
    return null;
  }
  const midi = freqToMidi(frequency);
  const cents = (midi - Math.round(midi)) * 100;
  const hist = pitchHistory[side];
  hist.push({ t: timestamp, cents });
  while (hist.length && timestamp - hist[0].t > 1.2) hist.shift();
  const mean = hist.reduce((sum, point) => sum + point.cents, 0) / hist.length;
  const variance = hist.reduce((sum, point) => sum + (point.cents - mean) ** 2, 0) / hist.length;
  let crossings = 0;
  for (let i = 1; i < hist.length; i++) {
    if ((hist[i - 1].cents - mean) * (hist[i].cents - mean) < 0) crossings++;
  }
  const duration = hist.length > 1 ? timestamp - hist[0].t : 0;
  const vibratoHz = duration > 0.5 && crossings >= 3 ? crossings / (2 * duration) : null;
  return { cents, stabilityCents: Math.sqrt(variance), vibratoHz };
}

// Grabación de gestos del antiguo «Laboratorio creativo»: ya no hay botón que
// la active, así que no hace nada (se deja para no tocar la ruta del sonido).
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
