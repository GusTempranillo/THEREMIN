// =============================================================================
// settings.js — preferencias y calibración local (nunca salen del dispositivo)
// =============================================================================

const STORAGE_KEY = "theremin-web:settings:v5";
const LEGACY_STORAGE_KEYS = ["theremin-web:settings:v4"];

// Valores iniciales (y los de «Restablecer ajustes»): la configuración ideal
// para quien no ha tocado nunca. Sonido cálido con vibrato suave, una sola
// mano (Clásico; el puño calla), dos octavas centradas, escala de Do mayor con
// ayuda de afinación media y las notas de la escala dibujadas sobre el vídeo.
export const DEFAULT_SETTINGS = Object.freeze({
  soundPreset: "beginner",
  performancePreset: "beginner",
  mode: "classic",
  scale: "major",
  tonicPc: 0,
  tuningStrength: 0.5,     // ayuda de afinación (0–1)
  reference: "off",        // nota de referencia: off | tonic | fifth
  droneRecording: false,   // incluir la referencia en la grabación
  timbre: null,            // Forma/Brillo propios; null = los del sonido elegido
  creative: { x: 0, y: 0 },// Laboratorio creativo: carácter y espacio (0–1)
  reverb: 0.2,
  pitch: {
    minHz: 196.0,
    maxHz: 783.99,
    glideMs: 30,
    volumeResponseMs: 40,
    inputLow: 0,
    inputHigh: 1,
  },
  volumeCalibration: { silent: 0, loud: 1 },
  trainingEnabled: false,
  cameraDeviceId: "",
  cabinetEnabled: true,    // el sonido por defecto lleva altavoz de época
  guidesOpacity: 0.7,
  positionSmoothing: null, // { minCutoff, beta, sigma } medido al calibrar (A2)
  volumeCurve: 0.5,        // A6: 0 = suave (más recorrido en piano), 1 = rápida
  fistMute: true,          // A6: puño = silencio inmediato
  smallSpeakers: false,    // B5: excitador de graves y compensación por registro
  antennaMode: false,      // A5: tono horizontal con antena virtual (Clásico)
  antennaLinearity: 1,     // A5: 1 = octavas iguales; 0 = curva del theremin real
  gpuDelegate: false,      // A4: detección por GPU (experimental, al reiniciar)
  pitchPrediction: false,  // A4: predicción de un fotograma (experimental)
  constantLatency: false,  // A4: latencia constante por marca de tiempo (experimental)
  vibratoGain: 1,          // A8: amplificador de vibrato ×1–×3 (1 = apagado)
  restReminder: true,      // C11: recordatorio de postura y descanso
  guideLines: "scale",     // líneas de notas: scale | c | chromatic | none
  noteNaming: "names",     // rótulos de las líneas: names (nombres) | piano (teclado)
  notation: "latin",       // notación de toda la app: latin (Do Re Mi) | english (C D E)
});

function mergeDefaults(saved = {}) {
  const { axis: _legacyAxis, ...savedPitch } = saved.pitch ?? {};
  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    pitch: { ...DEFAULT_SETTINGS.pitch, ...savedPitch },
    volumeCalibration: {
      ...DEFAULT_SETTINGS.volumeCalibration,
      ...(saved.volumeCalibration ?? {}),
    },
    creative: { ...DEFAULT_SETTINGS.creative, ...(saved.creative ?? {}) },
  };
}

export function loadSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return mergeDefaults(JSON.parse(raw));

    for (const legacyKey of LEGACY_STORAGE_KEYS) {
      const legacyRaw = localStorage.getItem(legacyKey);
      if (!legacyRaw) continue;
      const migrated = migrateLegacySettings(JSON.parse(legacyRaw));
      localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
      localStorage.removeItem(legacyKey);
      return migrated;
    }
    return mergeDefaults();
  } catch (_) {
    return mergeDefaults();
  }
}

export function saveSettings(settings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(mergeDefaults(settings)));
    return true;
  } catch (_) {
    return false;
  }
}

export function resetSettings() {
  try {
    localStorage.removeItem(STORAGE_KEY);
    LEGACY_STORAGE_KEYS.forEach((key) => localStorage.removeItem(key));
  } catch (_) { /* almacenamiento bloqueado */ }
  return mergeDefaults();
}

export function migrateLegacySettings(saved = {}) {
  const legacyPitch = saved?.pitch ?? {};
  const customRange = saved?.performancePreset === "custom"
    && Number.isFinite(legacyPitch.minHz)
    && Number.isFinite(legacyPitch.maxHz)
    && legacyPitch.minHz > 0
    && legacyPitch.maxHz > legacyPitch.minHz;
  const migratedOctaves = customRange
    ? Math.log2(legacyPitch.maxHz / legacyPitch.minHz)
    : 6;
  const requiredSpan = Math.min(0.55, Math.max(0.22, migratedOctaves * 0.075));
  const verticalCalibration = legacyPitch.axis === "y"
    && Number.isFinite(legacyPitch.inputLow)
    && Number.isFinite(legacyPitch.inputHigh)
    && Math.abs(legacyPitch.inputHigh - legacyPitch.inputLow) >= requiredSpan;

  // v4 permitía calibrar el tono sobre X. Esos límites no representan la
  // altura de cámara y se descartan. Se conservan cámara, entrenamiento y la
  // calibración independiente de volumen. Las frecuencias personalizadas se
  // conservan porque no dependen del eje; sus límites espaciales sólo migran
  // cuando ya eran verticales y suficientemente amplios.
  const migrated = {
    ...DEFAULT_SETTINGS,
    cameraDeviceId: typeof saved?.cameraDeviceId === "string" ? saved.cameraDeviceId : "",
    trainingEnabled: Boolean(saved?.trainingEnabled),
    volumeCalibration: {
      ...DEFAULT_SETTINGS.volumeCalibration,
      ...(saved?.volumeCalibration ?? {}),
    },
    pitch: {
      ...DEFAULT_SETTINGS.pitch,
      ...(verticalCalibration ? {
        inputLow: Number.isFinite(legacyPitch.inputLow)
          ? legacyPitch.inputLow : DEFAULT_SETTINGS.pitch.inputLow,
        inputHigh: Number.isFinite(legacyPitch.inputHigh)
          ? legacyPitch.inputHigh : DEFAULT_SETTINGS.pitch.inputHigh,
      } : {}),
      ...(customRange ? {
        minHz: Number.isFinite(legacyPitch.minHz)
          ? legacyPitch.minHz : DEFAULT_SETTINGS.pitch.minHz,
        maxHz: Number.isFinite(legacyPitch.maxHz)
          ? legacyPitch.maxHz : DEFAULT_SETTINGS.pitch.maxHz,
        glideMs: Number.isFinite(legacyPitch.glideMs)
          ? legacyPitch.glideMs : DEFAULT_SETTINGS.pitch.glideMs,
        volumeResponseMs: Number.isFinite(legacyPitch.volumeResponseMs)
          ? legacyPitch.volumeResponseMs : DEFAULT_SETTINGS.pitch.volumeResponseMs,
      } : {}),
    },
  };
  if (customRange) migrated.performancePreset = "custom";
  return mergeDefaults(migrated);
}

// Progreso de las lecciones (mejores estrellas por lección). Va aparte para
// que «Restablecer ajustes» no borre lo aprendido.
const LESSONS_KEY = "theremin-web:lessons:v1";

export function loadLessonProgress() {
  try {
    const parsed = JSON.parse(localStorage.getItem(LESSONS_KEY) ?? "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (_) {
    return {};
  }
}

export function saveLessonProgress(progress) {
  try {
    localStorage.setItem(LESSONS_KEY, JSON.stringify(progress ?? {}));
    return true;
  } catch (_) {
    return false;
  }
}

export function normalizeCalibrated(value, low, high) {
  if (![value, low, high].every(Number.isFinite) || Math.abs(high - low) < 1e-5) return 0;
  return Math.min(1, Math.max(0, (value - low) / (high - low)));
}
