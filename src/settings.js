// =============================================================================
// settings.js — preferencias y calibración local (nunca salen del dispositivo)
// =============================================================================

import { CLASSIC_PITCH_START } from "./config.js";

const STORAGE_KEY = "theremin-web:settings:v6";
const LEGACY_STORAGE_KEYS = ["theremin-web:settings:v5", "theremin-web:settings:v4"];

export const DEFAULT_SETTINGS = Object.freeze({
  soundPreset: "scifi",
  performancePreset: "custom",
  mode: "duo",
  scale: "free",
  tonicPc: 0,
  reverb: 0.5,
  pitch: {
    minHz: 126.91, // 5,3 octavas por debajo del límite de 5000 Hz.
    maxHz: 5000,
    glideMs: 24,
    volumeResponseMs: 35,
    inputLow: CLASSIC_PITCH_START,
    inputHigh: 1,
  },
  volumeCalibration: { silent: 0, loud: 1 },
  trainingEnabled: false,
  cameraDeviceId: "",
  cabinetEnabled: false,
});

function mergeDefaults(saved = {}) {
  const { axis: _legacyAxis, ...savedPitch } = saved.pitch ?? {};
  const pitch = { ...DEFAULT_SETTINGS.pitch, ...savedPitch };
  if (!(pitch.inputLow >= CLASSIC_PITCH_START && pitch.inputHigh <= 1
    && pitch.inputHigh - pitch.inputLow > 1e-4)
    || !Number.isFinite(pitch.inputLow) || !Number.isFinite(pitch.inputHigh)) {
    pitch.inputLow = CLASSIC_PITCH_START;
    pitch.inputHigh = 1;
  }
  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    pitch,
    volumeCalibration: {
      ...DEFAULT_SETTINGS.volumeCalibration,
      ...(saved.volumeCalibration ?? {}),
    },
  };
}

export function loadSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return mergeDefaults(JSON.parse(raw));

    for (const legacyKey of LEGACY_STORAGE_KEYS) {
      const legacyRaw = localStorage.getItem(legacyKey);
      if (!legacyRaw) continue;
      const saved = JSON.parse(legacyRaw);
      const migrated = legacyKey.endsWith(":v5")
        ? mergeDefaults({
          ...saved,
          pitch: { ...saved.pitch, inputLow: CLASSIC_PITCH_START, inputHigh: 1 },
        })
        : migrateLegacySettings(saved);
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
  // v4 usaba otro campo de tono. Se conservan volumen, cámara y los Hz personalizados.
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

export function normalizeCalibrated(value, low, high) {
  if (![value, low, high].every(Number.isFinite) || Math.abs(high - low) < 1e-5) return 0;
  return Math.min(1, Math.max(0, (value - low) / (high - low)));
}
