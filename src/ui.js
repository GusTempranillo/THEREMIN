// =============================================================================
// ui.js — Overlay de landmarks, lecturas, barras y enlazado de controles
// =============================================================================
// Toda la manipulación del DOM y el dibujado del canvas vive aquí, separada de
// la lógica de audio/visión. main.js le pasa datos ya calculados.
// =============================================================================

import {
  freqToMidi, freqToNoteName, localizeNoteText, midiToFreq, noteNames, setNotation,
} from "./scale.js";
import {
  GUIDES, PitchTrail, frequencyToImagePos, gridLines, noteLabel, pianoKeys, tuningClass, tuningErrorCents,
} from "./overlay.js";
import { PERFORMANCE_PRESETS } from "./config.js";
import { num, t, tx } from "./i18n.js";

// Margen en el que una nota se considera afinada (≈ umbral de discriminación).
const IN_TUNE_CENTS = 5;

// Texto del afinador: forma (♭/♯/✓) + número, para no depender solo del color.
export function tunerReading(frequency) {
  if (!Number.isFinite(frequency) || frequency <= 0) return null;
  const midi = freqToMidi(frequency);
  const cents = (midi - Math.round(midi)) * 100;
  const rounded = Math.round(cents);
  const inTune = Math.abs(cents) <= IN_TUNE_CENTS;
  const signed = `${rounded > 0 ? "+" : rounded < 0 ? "−" : "±"}${Math.abs(rounded)} ¢`;
  const symbol = inTune ? "✓" : cents < 0 ? "♭" : "♯";
  return { cents, inTune, text: `${symbol} ${signed}`, needlePercent: 50 + Math.max(-50, Math.min(50, cents)) };
}

// Conexiones entre landmarks de la mano (esqueleto) para el overlay.
const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],          // pulgar
  [0, 5], [5, 6], [6, 7], [7, 8],          // índice
  [5, 9], [9, 10], [10, 11], [11, 12],     // medio
  [9, 13], [13, 14], [14, 15], [15, 16],   // anular
  [13, 17], [17, 18], [18, 19], [19, 20],  // meñique
  [0, 17],                                  // base de la palma
];

const SIDE_COLORS = { left: "#7aa2ff", right: "#ff8db4" };

export class UI {
  constructor() {
    this.video = document.getElementById("video");
    this.canvas = document.getElementById("overlay");
    this.cctx = this.canvas.getContext("2d");

    this.el = {
      startScreen: document.getElementById("startScreen"),
      startBtn: document.getElementById("startBtn"),
      startStatus: document.getElementById("startStatus"),
      app: document.getElementById("app"),
      diagnostics: document.getElementById("diagnostics"),
      sessionStatus: document.getElementById("sessionStatus"),
      cameraSelect: document.getElementById("cameraSelect"),
      langBtn: document.getElementById("langBtn"),
      startLangBtn: document.getElementById("startLangBtn"),
      restartBtn: document.getElementById("restartBtn"),
      stopBtn: document.getElementById("stopBtn"),
      modeToggle: document.getElementById("modeToggle"),
      scaleSelect: document.getElementById("scaleSelect"),
      tonicSelect: document.getElementById("tonicSelect"),
      soundPresetSelect: document.getElementById("soundPresetSelect"),
      reverbRange: document.getElementById("reverbRange"),
      timbreControls: document.getElementById("timbreControls"),
      tuningHelpControl: document.getElementById("tuningHelpControl"),
      droneSelect: document.getElementById("droneSelect"),
      droneRecordChk: document.getElementById("droneRecordChk"),
      tuningHelpRange: document.getElementById("tuningHelpRange"),
      tuningHelpValue: document.getElementById("tuningHelpValue"),
      guidesRange: document.getElementById("guidesRange"),
      conditionsWarning: document.getElementById("conditionsWarning"),
      startPointerBtn: document.getElementById("startPointerBtn"),
      videoWrap: document.querySelector(".video-wrap"),
      pointerHint: document.getElementById("pointerHint"),
      noteAnnouncer: document.getElementById("noteAnnouncer"),
      volumeSourceBadge: document.getElementById("volumeSourceBadge"),
      volumeCurveRange: document.getElementById("volumeCurveRange"),
      volumeCurveValue: document.getElementById("volumeCurveValue"),
      fistMuteChk: document.getElementById("fistMuteChk"),
      antennaChk: document.getElementById("antennaChk"),
      gpuChk: document.getElementById("gpuChk"),
      vibratoGainRange: document.getElementById("vibratoGainRange"),
      vibratoGainValue: document.getElementById("vibratoGainValue"),
      restReminderChk: document.getElementById("restReminderChk"),
      restToast: document.getElementById("restToast"),
      restToastText: document.getElementById("restToastText"),
      restToastBtn: document.getElementById("restToastBtn"),
      midiChk: document.getElementById("midiChk"),
      midiSelect: document.getElementById("midiSelect"),
      midiStatus: document.getElementById("midiStatus"),
      predictionChk: document.getElementById("predictionChk"),
      constantLatencyChk: document.getElementById("constantLatencyChk"),
      antennaLinearityRange: document.getElementById("antennaLinearityRange"),
      antennaLinearityValue: document.getElementById("antennaLinearityValue"),
      smallSpeakersChk: document.getElementById("smallSpeakersChk"),
      calibrationPose: document.getElementById("calibrationPose"),
      guidesValue: document.getElementById("guidesValue"),
      guideLinesSelect: document.getElementById("guideLinesSelect"),
      noteNamingSelect: document.getElementById("noteNamingSelect"),
      notationToggle: document.getElementById("notationToggle"),
      brightnessRange: document.getElementById("brightnessRange"),
      brightnessValue: document.getElementById("brightnessValue"),
      shapeRange: document.getElementById("shapeRange"),
      shapeValue: document.getElementById("shapeValue"),
      performancePresetSelect: document.getElementById("performancePresetSelect"),
      pitchMinHz: document.getElementById("pitchMinHz"),
      pitchMaxHz: document.getElementById("pitchMaxHz"),
      octaveSpanRange: document.getElementById("octaveSpanRange"),
      octaveSpanValue: document.getElementById("octaveSpanValue"),
      octaveDownBtn: document.getElementById("octaveDownBtn"),
      octaveUpBtn: document.getElementById("octaveUpBtn"),
      pitchGlideRange: document.getElementById("pitchGlideRange"),
      pitchGlideValue: document.getElementById("pitchGlideValue"),
      volumeResponseRange: document.getElementById("volumeResponseRange"),
      volumeResponseValue: document.getElementById("volumeResponseValue"),
      performanceDescription: document.getElementById("performanceDescription"),
      performanceStatus: document.getElementById("performanceStatus"),
      calibrateBtn: document.getElementById("calibrateBtn"),
      trainingChk: document.getElementById("trainingChk"),
      resetSettingsBtn: document.getElementById("resetSettingsBtn"),
      cabinetChk: document.getElementById("cabinetChk"),
      cabinetIrInput: document.getElementById("cabinetIrInput"),
      trainingPanel: document.getElementById("trainingPanel"),
      trainingCents: document.getElementById("trainingCents"),
      trainingStability: document.getElementById("trainingStability"),
      trainingVibrato: document.getElementById("trainingVibrato"),
      creativeX: document.getElementById("creativeX"),
      creativeY: document.getElementById("creativeY"),
      droneBtn: document.getElementById("droneBtn"),
      gestureRecBtn: document.getElementById("gestureRecBtn"),
      gesturePlayBtn: document.getElementById("gesturePlayBtn"),
      gestureExportBtn: document.getElementById("gestureExportBtn"),
      gestureImportInput: document.getElementById("gestureImportInput"),
      calibrationDialog: document.getElementById("calibrationDialog"),
      calibrationInstruction: document.getElementById("calibrationInstruction"),
      calibrationProgress: document.getElementById("calibrationProgress"),
      calibrationCaptureBtn: document.getElementById("calibrationCaptureBtn"),
      calibrationCancelBtn: document.getElementById("calibrationCancelBtn"),
      recBtn: document.getElementById("recBtn"),
      recIcon: document.getElementById("recIcon"),
      recLabel: document.getElementById("recLabel"),
      recTimer: document.getElementById("recTimer"),
      recStatus: document.getElementById("recStatus"),
      recResult: document.getElementById("recResult"),
      recPlayer: document.getElementById("recPlayer"),
      dlWav: document.getElementById("dlWav"),
    };

    // Lecturas por lado (cacheadas).
    this.readouts = {};
    for (const side of ["left", "right"]) {
      this.readouts[side] = {
        card: document.getElementById(`readout-${side}`),
        state: document.getElementById(`state-${side}`),
        note: document.getElementById(`note-${side}`),
        freq: document.getElementById(`freq-${side}`),
        pitchbar: document.getElementById(`pitchbar-${side}`),
        volbar: document.getElementById(`volbar-${side}`),
        vol: document.getElementById(`vol-${side}`),
        tuner: document.getElementById(`tuner-${side}`),
        tuneNeedle: document.getElementById(`tuneneedle-${side}`),
        tuneText: document.getElementById(`tunetext-${side}`),
      };
    }

    this._populateTonics();
    this.guideConfig = null;
    this.guideOpacity = GUIDES.defaultOpacity;
    this.guideLines = "scale";   // scale | c | chromatic | none
    this.noteNaming = "names";   // names | piano (la notación va aparte)
    this.notation = "latin";     // latin | english
    this.trails = { left: new PitchTrail(), right: new PitchTrail() };
  }

  _populateTonics() {
    noteNames().forEach((name, pc) => {
      const opt = document.createElement("option");
      opt.value = String(pc);
      opt.textContent = name;
      if (pc === 0) opt.selected = true; // Do por defecto
      this.el.tonicSelect.appendChild(opt);
    });
  }

  // Interruptor de notación: latina (Do Re Mi) o anglosajona (C D E). Cambia
  // la tónica, las etiquetas de los perfiles y, a partir del siguiente
  // fotograma, tarjetas, afinador, lecciones y sobreimpresión.
  setNotation(value) {
    this.notation = setNotation(value);
    const names = noteNames();
    for (const opt of this.el.tonicSelect.options) opt.textContent = names[Number(opt.value)] ?? opt.textContent;
    this.refreshPerformanceOptions();
    const status = document.getElementById("performanceStatus");
    if (status) status.textContent = localizeNoteText(status.textContent);
    for (const button of this.el.notationToggle?.querySelectorAll("[data-notation]") ?? []) {
      const active = button.dataset.notation === this.notation;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    }
  }

  // Rótulos de los perfiles de ejecución en el idioma y la notación activos.
  refreshPerformanceOptions() {
    for (const opt of this.el.performancePresetSelect?.options ?? []) {
      const label = PERFORMANCE_PRESETS[opt.value]?.label;
      if (label) opt.textContent = localizeNoteText(t(label));
    }
  }

  // Ajusta el canvas al tamaño real renderizado del vídeo.
  resizeCanvas() {
    const rect = this.video.getBoundingClientRect();
    if (rect.width && rect.height) {
      const width = Math.round(rect.width);
      const height = Math.round(rect.height);
      if (this.canvas.width !== width) this.canvas.width = width;
      if (this.canvas.height !== height) this.canvas.height = height;
    }
  }

  showApp() {
    this.el.startScreen.classList.add("hidden");
    this.el.app.classList.remove("hidden");
    this.resizeCanvas();
  }

  // Los textos de estado llegan en español (con {parámetros}) y se traducen
  // aquí; tx los vuelve a traducir si se cambia de idioma.
  setStartStatus(text, isError = false, params) {
    tx(this.el.startStatus, text, params);
    this.el.startStatus.classList.toggle("error", isError);
  }

  setSessionStatus(text, isError = false, params) {
    tx(this.el.sessionStatus, text, params);
    this.el.sessionStatus.classList.toggle("error", isError);
  }


  setPerformancePanel(presetKey, preset) {
    this.el.performancePresetSelect.value = presetKey;
    this.el.pitchMinHz.value = preset.minHz.toFixed(2);
    this.el.pitchMaxHz.value = preset.maxHz.toFixed(2);
    const octaves = Math.log2(preset.maxHz / preset.minHz);
    this.el.octaveSpanRange.value = String(Math.round(octaves * 2) / 2);
    this.el.octaveSpanValue.textContent = `${num(octaves, 1)} oct`;
    this.el.pitchGlideRange.value = String(preset.pitchGlideMs);
    this.el.volumeResponseRange.value = String(preset.volumeResponseMs);
    this.el.pitchGlideValue.textContent = `${preset.pitchGlideMs} ms`;
    this.el.volumeResponseValue.textContent = `${preset.volumeResponseMs} ms`;
    tx(this.el.performanceDescription, preset.description);
  }

  // Controles Forma/Brillo: valores del preset y desactivados fuera de las voces históricas.
  setTimbreControls(timbre, enabled) {
    const brightness = Math.round((timbre?.brightness ?? 0.55) * 100);
    const shape = Math.round((timbre?.shape ?? 0.37) * 100);
    this.el.brightnessRange.value = String(brightness);
    this.el.shapeRange.value = String(shape);
    this.el.brightnessValue.textContent = String(brightness);
    this.el.shapeValue.textContent = String(shape);
    this.el.brightnessRange.disabled = !enabled;
    this.el.shapeRange.disabled = !enabled;
    this.el.timbreControls.classList.toggle("disabled", !enabled);
  }

  // «Ayuda» de afinación: solo tiene sentido con una escala distinta de Libre.
  setTuningHelp(strength, enabled) {
    const percent = Math.round(Math.min(1, Math.max(0, strength)) * 100);
    this.el.tuningHelpRange.value = String(percent);
    this.el.tuningHelpValue.textContent = `${percent} %`;
    this.el.tuningHelpRange.disabled = !enabled;
    this.el.tuningHelpControl.classList.toggle("disabled", !enabled);
  }

  setPerformanceStatus(text, isError = false, params) {
    tx(this.el.performanceStatus, text || "", params);
    this.el.performanceStatus.classList.toggle("error", isError);
  }

  setCameras(cameras, selectedId = "") {
    this.el.cameraSelect.textContent = "";
    cameras.forEach((camera) => {
      const option = document.createElement("option");
      option.value = camera.deviceId;
      option.textContent = camera.label;
      option.selected = camera.deviceId === selectedId;
      this.el.cameraSelect.appendChild(option);
    });
  }

  setTraining({ enabled, cents = 0, stabilityCents = null, vibratoHz = null }) {
    this.el.trainingPanel.classList.toggle("hidden", !enabled);
    if (!enabled) return;
    this.el.trainingCents.textContent = `${cents >= 0 ? "+" : ""}${cents.toFixed(0)} ¢`;
    this.el.trainingStability.textContent = stabilityCents == null
      ? t("estabilidad —")
      : t("estabilidad ±{c} ¢", { c: num(stabilityCents, 1) });
    this.el.trainingVibrato.textContent = vibratoHz == null
      ? t("vibrato —")
      : t("vibrato {hz} Hz", { hz: num(vibratoHz, 1) });
  }

  setDiagnostics(fps, latencySeconds) {
    const latencyMs = Number.isFinite(latencySeconds) && latencySeconds > 0
      ? `${Math.round(latencySeconds * 1000)} ms` : "—";
    this.el.diagnostics.textContent = t("FPS {fps} · latencia {lat}", { fps: fps ? fps.toFixed(0) : "—", lat: latencyMs });
  }

  // --- Dibujo del overlay ----------------------------------------------------
  clearOverlay() {
    this.cctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  setGuideConfig(config) { this.guideConfig = config; }

  setGuideOpacity(value) {
    const v = Math.min(1, Math.max(0, Number(value)));
    this.guideOpacity = Number.isFinite(v) ? v : GUIDES.defaultOpacity;
    const percent = Math.round(this.guideOpacity * 100);
    if (this.el.guidesRange) this.el.guidesRange.value = String(percent);
    if (this.el.guidesValue) this.el.guidesValue.textContent = `${percent} %`;
  }

  // C11: aviso de descanso no bloqueante; se cierra solo a los 20 s.
  showRestToast(text) {
    tx(this.el.restToastText, text);
    this.el.restToast.classList.remove("hidden");
    clearTimeout(this._restTimer);
    this._restTimer = setTimeout(() => this.el.restToast.classList.add("hidden"), 20000);
  }

  // C9: modo sin cámara (ratón, táctil o teclado).
  setPointerMode(on) {
    this.el.pointerHint?.classList.toggle("hidden", !on);
    const wrap = this.el.videoWrap;
    if (wrap) {
      wrap.classList.toggle("pointer-mode", Boolean(on));
      // Zona enfocable: así ↑/↓ y Espacio llegan aunque se acabe de pulsar un botón.
      if (on) {
        wrap.tabIndex = 0;
        wrap.setAttribute("aria-label", t("Zona de juego: flechas arriba y abajo para el tono, Espacio para sonar"));
      } else {
        wrap.removeAttribute("tabindex");
        wrap.removeAttribute("aria-label");
      }
    }
    if (this.el.calibrateBtn) {
      this.el.calibrateBtn.disabled = Boolean(on);
      this.el.calibrateBtn.title = on ? t("La calibración necesita la cámara.") : "";
    }
    if (this.el.cameraSelect) this.el.cameraSelect.hidden = Boolean(on);
  }

  // C9: anuncia la nota a los lectores de pantalla como mucho una vez por
  // segundo y solo cuando lleva 300 ms estable (no inunda de mensajes).
  _announceNote(name) {
    const el = this.el.noteAnnouncer;
    if (!el) return;
    const now = performance.now();
    if (name !== this._noteCandidate) {
      this._noteCandidate = name;
      this._noteSince = now;
      return;
    }
    if (name === this._noteAnnounced || now - this._noteSince < 300) return;
    if (now - (this._noteAnnouncedAt ?? -Infinity) < 1000) return;
    this._noteAnnounced = name;
    this._noteAnnouncedAt = now;
    el.textContent = name ? t("Nota {name}", { name }) : t("Silencio");
  }

  // A6: aviso de la fuente del volumen en Clásico (solo si cambia).
  setVolumeSource(text) {
    const el = this.el.volumeSourceBadge;
    if (!el || (text ?? "") === (this._volumeSourceText ?? "")) return;
    this._volumeSourceText = text ?? "";
    tx(el, text ?? "");
    el.classList.toggle("hidden", !text);
  }

  setVolumeCurve(curve) {
    const c = Math.min(1, Math.max(0, Number(curve)));
    const percent = Math.round((Number.isFinite(c) ? c : 0.5) * 100);
    if (this.el.volumeCurveRange) this.el.volumeCurveRange.value = String(percent);
    if (this.el.volumeCurveValue) {
      this.el.volumeCurveValue.textContent = percent === 50 ? t("lineal")
        : (percent < 50 ? t("suave {n}", { n: 50 - percent }) : t("rápida {n}", { n: percent - 50 }));
    }
  }

  // C10: avisos de fps, detección intermitente o poca luz (solo si cambian).
  setConditionsWarning(lines) {
    const el = this.el.conditionsWarning;
    if (!el) return;
    const text = (lines ?? []).map((line) => t(line.text ?? line, line.params)).join(" ");
    if (text === this._conditionsText) return;
    this._conditionsText = text;
    el.textContent = text;
    el.classList.toggle("hidden", !text);
  }

  // A2 + C5: pictograma de postura (pantalla vista por el músico, sin espejo
  // que aclarar: la mano derecha sale a la derecha).
  setCalibrationPose(pose) {
    const el = this.el.calibrationPose;
    if (!el) return;
    if (!pose) { el.innerHTML = ""; return; }
    const x = pose.side === "right" ? 128 : 52;
    const y = 8 + pose.y * 84;
    const color = SIDE_COLORS[pose.side];
    const still = pose.still
      ? `<circle cx="${x}" cy="${y}" r="17" fill="none" stroke="${color}" stroke-width="1.5" stroke-dasharray="3 4"/>` : "";
    el.innerHTML = `<svg viewBox="0 0 180 100" role="img">
      <rect x="1" y="1" width="178" height="98" rx="8" fill="#0c0e14" stroke="#2b3245" stroke-width="2"/>
      <line x1="90" y1="6" x2="90" y2="94" stroke="#2b3245" stroke-dasharray="3 5"/>
      <circle cx="90" cy="30" r="10" fill="#222838"/>
      <path d="M70 100 Q90 50 110 100" fill="#222838"/>
      <line x1="${x}" y1="${y}" x2="${pose.side === "right" ? 104 : 76}" y2="62" stroke="#3a4258" stroke-width="5" stroke-linecap="round"/>
      <circle cx="${x}" cy="${y}" r="9" fill="${color}"/>${still}
      <text x="${x}" y="${y > 60 ? y - 22 : y + 30}" fill="#e8ecf4" font-size="11"
        text-anchor="middle">${t(pose.label ?? "")}</text>
    </svg>`;
  }

  // Qué líneas de notas se dibujan y cómo se nombran (selectores junto a Guías).
  setGuideStyle({ lines, naming } = {}) {
    if (lines) this.guideLines = lines;
    if (naming) this.noteNaming = naming;
    if (this.el.guideLinesSelect) this.el.guideLinesSelect.value = this.guideLines;
    if (this.el.noteNamingSelect) this.el.noteNamingSelect.value = this.noteNaming;
  }

  pushPitch(side, t, freq) { this.trails[side]?.push(t, freq); }

  clearTrails() { Object.values(this.trails).forEach((trail) => trail.clear()); }

  // El lienzo está en espejo (CSS scaleX(-1)): el texto se dibuja con una
  // contra-transformación. «align» se expresa en coordenadas de pantalla.
  _text(text, x, y, align, color) {
    const ctx = this.cctx;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(-1, 1);
    ctx.textAlign = align;
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(0, 0, 0, 0.55)";
    ctx.strokeText(text, 0, 0);
    ctx.fillStyle = color;
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }

  // Regiones en coordenadas del lienzo (sin espejo). La mano derecha aparece
  // en la mitad de x pequeña, que en pantalla queda a la derecha.
  _regions(mode) {
    const W = this.canvas.width;
    return mode === "classic"
      ? { right: [0, W * 0.64], left: [W * 0.66, W] }
      : { right: [0, W * 0.5], left: [W * 0.5, W] };
  }

  // frame: { mode, t, scale, tonicPc, sides: { left|right: { hand, geom, lost } } }
  drawGuides(frame) {
    if (!frame) return;
    this._lastTrailT = frame.t;
    const ctx = this.cctx, W = this.canvas.width, H = this.canvas.height;
    if (!W || !H) return;
    const a = this.guideOpacity;
    const regions = this._regions(frame.mode);
    ctx.save();
    ctx.font = "600 11px system-ui, sans-serif";
    ctx.textBaseline = "middle";
    if (a > 0) {
      if (frame.mode === "classic") this._drawClassicZones(regions, a, frame.sides?.right?.geom);
      else this._drawDuoDivider(a);
      for (const side of ["right", "left"]) {
        const info = frame.sides?.[side];
        if (!info?.geom) continue;
        this._drawGrid(info.geom, regions[side], side, frame.scale, frame.tonicPc, a);
      }
      for (const side of ["right", "left"]) {
        const info = frame.sides?.[side];
        if (!info?.geom) continue;
        const anchor = info.hand?.palm ?? info.lost?.palm;
        if (anchor) this._drawTrail(side, info.geom, anchor, frame, a);
      }
    }
    // C7: la nota de la lección se ve aunque las guías estén a 0 %.
    if (frame.target && frame.sides?.right?.geom) {
      const right = frame.sides.right;
      this._drawTarget(right.geom, regions.right, frame.target, Math.max(a, 0.85),
        right.hand?.palm ?? null);
    }
    for (const side of ["right", "left"]) {
      const info = frame.sides?.[side];
      if (info?.hand?.synthetic) continue; // modo sin cámara: no hay encuadre
      if (info?.hand) this._drawEdgeWarning(info.hand, regions[side]);
      else if (info?.lost) this._drawLostHand(side, info.lost);
    }
    ctx.restore();
  }

  _drawDuoDivider(a) {
    const ctx = this.cctx, W = this.canvas.width, H = this.canvas.height;
    ctx.save();
    ctx.globalAlpha = 0.35 * a;
    ctx.strokeStyle = "#ffffff";
    ctx.setLineDash([3, 7]);
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(W / 2, 0); ctx.lineTo(W / 2, H); ctx.stroke();
    ctx.restore();
  }

  // C6: zona de tono (calibrada) y zona de volumen, cada una en su lado.
  _drawClassicZones(regions, a, pitchGeom) {
    if (!this.guideConfig) return;
    const ctx = this.cctx, H = this.canvas.height;
    const { pitchLow, pitchHigh, volumeSilent, volumeLoud } = this.guideConfig;
    const zone = ([x0, x1], v0, v1, colorLow, colorHigh, labelLow, labelHigh, align, labelX) => {
      const yLow = (1 - v0) * H, yHigh = (1 - v1) * H;
      const top = Math.min(yLow, yHigh), bottom = Math.max(yLow, yHigh);
      ctx.save();
      ctx.globalAlpha = 0.16 * a;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(x0 + 4, top, x1 - x0 - 8, bottom - top);
      ctx.globalAlpha = 0.9 * a;
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 7]);
      for (const [y, color] of [[yLow, colorLow], [yHigh, colorHigh]]) {
        ctx.strokeStyle = color;
        ctx.beginPath(); ctx.moveTo(x0 + 4, y); ctx.lineTo(x1 - 4, y); ctx.stroke();
      }
      ctx.setLineDash([]);
      this._text(labelLow, labelX, yLow + (yLow >= yHigh ? 10 : -10), align, colorLow);
      this._text(labelHigh, labelX, yHigh + (yHigh < yLow ? -10 : 10), align, colorHigh);
      ctx.restore();
    };
    if (pitchGeom?.axis === "horizontal") this._drawAntenna(pitchGeom, a);
    else {
      zone(regions.right, pitchLow, pitchHigh, "#7aa2ff", "#ff8db4", t("grave"), t("agudo"),
        "left", regions.right[1] - 8);
    }
    zone(regions.left, volumeSilent, volumeLoud, "#ff5a6a", "#5ee6c5", t("silencio"), t("fuerte"),
      "left", regions.left[1] - 8);
  }

  // A5: varilla de la antena virtual y zona de tono horizontal.
  _drawAntenna(geom, a) {
    const ctx = this.cctx, W = this.canvas.width, H = this.canvas.height;
    const rod = geom.rodX * W, far = (geom.rodX + geom.span) * W;
    ctx.save();
    ctx.globalAlpha = 0.14 * a;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(Math.min(rod, far), 0, Math.abs(far - rod), H);
    ctx.globalAlpha = Math.max(0.6, a);
    const gradient = ctx.createLinearGradient(rod - 4, 0, rod + 4, 0);
    gradient.addColorStop(0, "#6b7280");
    gradient.addColorStop(0.5, "#f3f4f6");
    gradient.addColorStop(1, "#6b7280");
    ctx.fillStyle = gradient;
    ctx.fillRect(rod - 3, H * 0.06, 6, H * 0.9);
    ctx.beginPath(); ctx.arc(rod, H * 0.06, 6, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 0.9 * a;
    ctx.strokeStyle = "#7aa2ff";
    ctx.setLineDash([8, 7]);
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(far, 0); ctx.lineTo(far, H); ctx.stroke();
    ctx.setLineDash([]);
    this._text(t("agudo"), rod + 10, H - 12, "right", "#ff8db4");
    this._text(t("grave"), far - 6, H - 12, "left", "#7aa2ff");
    ctx.restore();
  }

  // C2: rejilla de notas. Tónica más marcada; rótulos en el borde exterior.
  _drawGrid(geom, [x0, x1], side, scale, tonicPc, a) {
    const ctx = this.cctx, W = this.canvas.width, H = this.canvas.height;
    const horizontal = geom.axis === "horizontal";
    const piano = this.noteNaming === "piano";
    const options = { lines: this.guideLines };
    const lines = gridLines(geom, scale, tonicPc, horizontal ? W : H, options);
    const keyDepth = piano ? (horizontal ? 34 : 44) : 0; // ancho del teclado (alto en horizontal)
    const outerRight = side === "right"; // en pantalla, el borde exterior es el derecho
    if (piano) this._drawPianoKeys(geom, [x0, x1], outerRight, keyDepth, side, a);
    ctx.save();
    for (const line of lines) {
      const p = Math.round(line.pos * (horizontal ? W : H)) + 0.5;
      ctx.globalAlpha = (line.tonic ? 0.55 : 0.28) * a;
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = line.tonic ? 1.5 : 1;
      ctx.beginPath();
      if (horizontal) { ctx.moveTo(p, Math.max(22, keyDepth + 2)); ctx.lineTo(p, H); }
      else if (outerRight) { ctx.moveTo(x0 + keyDepth, p); ctx.lineTo(x1, p); }
      else { ctx.moveTo(x0, p); ctx.lineTo(x1 - keyDepth, p); }
      ctx.stroke();
      if (line.label && !piano) {
        ctx.globalAlpha = (line.tonic ? 0.95 : 0.75) * a;
        if (horizontal) this._text(line.name, p, 12, "center", "#ffffff");
        else {
          this._text(line.name, outerRight ? x0 + 6 : x1 - 6, p < 14 ? p + 8 : p - 7,
            outerRight ? "right" : "left", "#ffffff");
        }
      }
    }
    ctx.restore();
  }

  // Teclado de piano en el borde exterior (arriba con la antena virtual), como
  // un teclado real girado: blancas juntas a lo ancho de la franja y negras
  // encima, pegadas a la izquierda de la pantalla (grave abajo, agudo arriba).
  // Las Do llevan su nombre y la tecla que suena se ilumina.
  _drawPianoKeys(geom, [x0, x1], outerRight, depth, side, a) {
    const ctx = this.cctx, W = this.canvas.width, H = this.canvas.height;
    const horizontal = geom.axis === "horizontal";
    const { white, black } = pianoKeys(geom);
    const last = this.trails[side]?.points.at(-1);
    const playing = last && this._lastTrailT != null && last.t >= this._lastTrailT - 0.15
      ? Math.round(freqToMidi(last.freq)) : null;
    const span = horizontal ? W : H;
    const blackDepth = Math.round(depth * 0.6);
    // Franja en coordenadas del lienzo (que va en espejo: x mayor = izquierda).
    const stripMin = horizontal ? 0 : (outerRight ? x0 : x1 - depth);
    const stripMax = stripMin + depth;
    const rect = (key, d, fromBack) => {
      const from = key.from * span, size = Math.max(1, (key.to - key.from) * span);
      if (horizontal) return [from, 0, size, d];             // negras arriba
      return [fromBack ? stripMax - d : stripMin, from, d, size]; // negras a la izquierda
    };
    const fade = Math.min(1, a / 0.5);
    ctx.save();
    ctx.globalAlpha = 0.95 * fade;
    for (const key of white) {
      const [rx, ry, rw, rh] = rect(key, depth, false);
      ctx.fillStyle = key.midi === playing ? "#5ee6c5" : "#f5f5f2";
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeStyle = "rgba(30, 32, 38, 0.7)";
      ctx.lineWidth = 1;
      ctx.strokeRect(rx + 0.5, ry + 0.5, rw - 1, rh - 1);
    }
    for (const key of black) {
      const [rx, ry, rw, rh] = rect(key, blackDepth, true);
      ctx.fillStyle = key.midi === playing ? "#5ee6c5" : "#17191f";
      ctx.fillRect(rx, ry, rw, rh);
    }
    // Nombres de las Do en la parte delantera de la tecla (donde no hay negras).
    ctx.font = "700 9px system-ui, sans-serif";
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    ctx.fillStyle = "#17191f";
    for (const key of white) {
      if (!key.c) continue;
      const mid = ((key.from + key.to) / 2) * span;
      const front = horizontal ? (blackDepth + depth) / 2 : stripMin + (depth - blackDepth) / 2;
      ctx.save();
      if (horizontal) ctx.translate(mid, front);
      else ctx.translate(front, mid);
      ctx.scale(-1, 1);
      ctx.fillText(noteLabel(key.midi), 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }

  // C7: nota objetivo de la lección (y la siguiente, discontinua). Con la
  // mano a la vista: flecha amarilla desde la mano hacia la línea y, cuando
  // está en la nota, un anillo verde que se llena mientras la sostiene.
  _drawTarget(geom, [x0, x1], target, a, palm = null) {
    const ctx = this.cctx, W = this.canvas.width, H = this.canvas.height;
    const horizontal = geom.axis === "horizontal";
    const inTune = target.status === "in";
    let targetPos = null;
    ctx.save();
    for (const [midi, current] of [[target.next, false], [target.midi, true]]) {
      if (!Number.isFinite(midi)) continue;
      const pos = frequencyToImagePos(midiToFreq(midi), geom);
      if (pos == null || pos < 0 || pos > 1) continue;
      if (current) targetPos = pos;
      ctx.globalAlpha = (current ? 0.95 : 0.5) * a;
      ctx.strokeStyle = current && inTune ? "#9dffe6" : "#5ee6c5";
      ctx.lineWidth = current ? (inTune ? 6 : 4) : 2;
      ctx.setLineDash(current ? [] : [6, 6]);
      ctx.beginPath();
      if (horizontal) { ctx.moveTo(pos * W, 22); ctx.lineTo(pos * W, H); }
      else { ctx.moveTo(x0, pos * H); ctx.lineTo(x1, pos * H); }
      ctx.stroke();
      ctx.setLineDash([]);
      if (current) {
        const label = `▶ ${noteLabel(target.midi)}`;
        if (horizontal) this._text(label, pos * W, 30, "center", "#5ee6c5");
        else this._text(label, x1 - 8, pos * H - 9, "left", "#5ee6c5");
      }
    }
    if (palm && targetPos != null && target.status && target.status !== "demo") {
      const px = palm.x * W, py = palm.y * H;
      ctx.globalAlpha = 0.95;
      ctx.lineCap = "round";
      // Distancia de la mano a la línea, en el eje del tono.
      const handAt = horizontal ? px : py;
      const lineAt = targetPos * (horizontal ? W : H);
      const gap = lineAt - handAt;
      if (!inTune && Math.abs(gap) > 18) {
        const dir = Math.sign(gap);
        const from = handAt + dir * 34, to = lineAt - dir * 6;
        if ((to - from) * dir > 8) {
          ctx.strokeStyle = "#ffd166";
          ctx.lineWidth = 5;
          ctx.beginPath();
          if (horizontal) {
            ctx.moveTo(from, py); ctx.lineTo(to, py);
            ctx.moveTo(to - dir * 13, py - 10); ctx.lineTo(to, py); ctx.lineTo(to - dir * 13, py + 10);
          } else {
            ctx.moveTo(px, from); ctx.lineTo(px, to);
            ctx.moveTo(px - 10, to - dir * 13); ctx.lineTo(px, to); ctx.lineTo(px + 10, to - dir * 13);
          }
          ctx.stroke();
        }
      }
      const hold = Math.min(1, Math.max(0, target.hold ?? 0));
      if (inTune || hold > 0) {
        ctx.lineWidth = 5;
        ctx.strokeStyle = "rgba(94, 230, 197, 0.25)";
        ctx.beginPath(); ctx.arc(px, py, 28, 0, Math.PI * 2); ctx.stroke();
        if (hold > 0) {
          ctx.strokeStyle = "#5ee6c5";
          // Antihorario en el lienzo = horario en pantalla (va en espejo).
          ctx.beginPath(); ctx.arc(px, py, 28, -Math.PI / 2, -Math.PI / 2 - hold * Math.PI * 2, true); ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  // C3: estela del tono que suena (4 s). Sale de la mano hacia el centro;
  // afinado = verde y grueso, cerca = ámbar, desafinado = rojo y fino.
  _drawTrail(side, geom, anchor, frame, a) {
    const ctx = this.cctx, W = this.canvas.width, H = this.canvas.height;
    const trail = this.trails[side];
    if (!trail) return;
    const seconds = trail.seconds;
    // Con la antena virtual el tono va en horizontal y el tiempo en vertical.
    const horizontal = geom.axis === "horizontal";
    const anchorX = anchor.x * W, anchorY = anchor.y * H;
    const width = (horizontal ? H : W) * GUIDES.trailWidthFraction;
    const dir = horizontal ? (anchorY < H / 2 ? 1 : -1) : (anchorX < W / 2 ? 1 : -1);
    const styles = {
      in: { color: "#5ee6c5", width: 4 },
      close: { color: "#ffd166", width: 3 },
      out: { color: "#ff5a6a", width: 2 },
    };
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const segment of trail.segments(frame.t)) {
      const pts = segment.map((p) => {
        const pos = frequencyToImagePos(p.freq, geom);
        const along = dir * ((frame.t - p.t) / seconds) * width;
        const pitchPx = pos == null ? null : Math.min(1, Math.max(0, pos)) * (horizontal ? W : H);
        return {
          x: horizontal ? pitchPx : anchorX + along,
          y: horizontal ? (pitchPx == null ? null : anchorY + along) : pitchPx,
          cls: tuningClass(tuningErrorCents(p.centerFreq ?? p.freq, frame.scale, frame.tonicPc)),
          age: (frame.t - p.t) / seconds,
        };
      });
      // Agrupa tramos de la misma clase y edad parecida (pocos trazos).
      let i = 0;
      while (i < pts.length - 1) {
        const start = i;
        const cls = pts[i + 1].cls;
        const bucket = Math.floor(pts[i + 1].age * 6);
        while (i < pts.length - 1 && pts[i + 1].cls === cls
          && Math.floor(pts[i + 1].age * 6) === bucket) i++;
        if (pts[start].y == null) continue;
        const style = styles[cls] ?? styles.out;
        ctx.globalAlpha = a * (1 - 0.75 * Math.min(1, bucket / 6));
        ctx.strokeStyle = style.color;
        ctx.lineWidth = style.width;
        ctx.beginPath();
        ctx.moveTo(pts[start].x, pts[start].y);
        for (let k = start + 1; k <= i; k++) if (pts[k].y != null) ctx.lineTo(pts[k].x, pts[k].y);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // C6: aviso cuando la mano roza el borde (pronto dejará de detectarse).
  _drawEdgeWarning(hand, [x0, x1]) {
    const ctx = this.cctx, W = this.canvas.width, H = this.canvas.height;
    const m = GUIDES.edgeMargin;
    const pts = hand.landmarks ?? [];
    if (!pts.length) return;
    const edges = {
      top: pts.some((p) => p.y < m), bottom: pts.some((p) => p.y > 1 - m),
      near: pts.some((p) => p.x < m), far: pts.some((p) => p.x > 1 - m),
    };
    if (!Object.values(edges).some(Boolean)) return;
    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = "#ffd166";
    ctx.lineWidth = 5;
    ctx.beginPath();
    if (edges.top) { ctx.moveTo(x0, 2); ctx.lineTo(x1, 2); }
    if (edges.bottom) { ctx.moveTo(x0, H - 2); ctx.lineTo(x1, H - 2); }
    if (edges.near) { ctx.moveTo(2, 0); ctx.lineTo(2, H); }
    if (edges.far) { ctx.moveTo(W - 2, 0); ctx.lineTo(W - 2, H); }
    ctx.stroke();
    ctx.restore();
  }

  // C6: mano perdida. Círculo discontinuo donde se vio por última vez.
  _drawLostHand(side, lost) {
    if (!(lost.elapsed > 0.08) || lost.elapsed > GUIDES.lostLabelSeconds) return;
    const ctx = this.cctx, W = this.canvas.width, H = this.canvas.height;
    const x = Math.min(W - 30, Math.max(30, lost.palm.x * W));
    const y = Math.min(H - 54, Math.max(30, lost.palm.y * H));
    const fade = 1 - Math.max(0, lost.elapsed - 1) / Math.max(0.01, GUIDES.lostLabelSeconds - 1);
    ctx.save();
    ctx.globalAlpha = 0.9 * fade;
    ctx.strokeStyle = SIDE_COLORS[side];
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 5]);
    ctx.beginPath(); ctx.arc(x, y, 26, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    this._text(t(lost.atEdge ? "fuera del encuadre" : "buscando la mano…"), x, y + 40, "center", "#ffffff");
    ctx.restore();
  }

  // C9: en el modo sin cámara se dibuja un cursor en lugar de un esqueleto.
  drawPointer(side, palm) {
    const ctx = this.cctx, W = this.canvas.width, H = this.canvas.height;
    ctx.save();
    ctx.strokeStyle = SIDE_COLORS[side];
    ctx.fillStyle = SIDE_COLORS[side];
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(palm.x * W, palm.y * H, 14, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(palm.x * W, palm.y * H, 4, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  drawHand(side, landmarks, palm) {
    const ctx = this.cctx;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const color = SIDE_COLORS[side];

    ctx.lineWidth = 3;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;

    // Conexiones (esqueleto).
    ctx.beginPath();
    for (const [a, b] of HAND_CONNECTIONS) {
      ctx.moveTo(landmarks[a].x * W, landmarks[a].y * H);
      ctx.lineTo(landmarks[b].x * W, landmarks[b].y * H);
    }
    ctx.stroke();

    // Puntos.
    for (const lm of landmarks) {
      ctx.beginPath();
      ctx.arc(lm.x * W, lm.y * H, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Resalta la pinza pulgar(4)–índice(8).
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(landmarks[4].x * W, landmarks[4].y * H);
    ctx.lineTo(landmarks[8].x * W, landmarks[8].y * H);
    ctx.stroke();
    ctx.setLineDash([]);

    // Centroide de palma (punto de control del tono).
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(palm.x * W, palm.y * H, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // --- Lecturas --------------------------------------------------------------
  updateReadout(side, data) {
    const r = this.readouts[side];
    if (!data || !data.active) {
      r.card.classList.remove("active");
      r.state.textContent = "—";
      r.state.classList.remove("on");
      r.note.textContent = "—";
      r.freq.textContent = "— Hz";
      r.pitchbar.style.width = "0%";
      r.volbar.style.width = "0%";
      r.vol.textContent = "0%";
      this._updateTuner(r, null);
      if (side === "right") this._announceNote("");
      return;
    }
    this._updateTuner(r, data.volOnly ? null : tunerReading(data.frequency), data.volOnly);
    r.card.classList.add("active");
    r.state.textContent = t("activa");
    r.state.classList.add("on");
    r.note.textContent = freqToNoteName(data.frequency);
    if (side === "right" && !data.volOnly) {
      this._announceNote(data.volume > 0.02 ? freqToNoteName(data.frequency) : "");
    }
    r.freq.textContent = `${data.frequency.toFixed(1)} Hz`;
    r.pitchbar.style.width = `${(data.yNorm * 100).toFixed(1)}%`;
    r.volbar.style.width = `${(data.volume * 100).toFixed(1)}%`;
    r.vol.textContent = `${Math.round(data.volume * 100)}%`;
  }

  _updateTuner(r, reading, hidden = false) {
    if (!r.tuner) return;
    r.tuner.classList.toggle("off", hidden);
    if (!reading) {
      r.tuner.classList.remove("in-tune");
      r.tuneNeedle.style.left = "50%";
      r.tuneText.textContent = "—";
      return;
    }
    r.tuner.classList.toggle("in-tune", reading.inTune);
    r.tuneNeedle.style.left = `${reading.needlePercent.toFixed(1)}%`;
    r.tuneText.textContent = reading.text;
  }

  // --- Grabación -------------------------------------------------------------
  setRecording(isRec) {
    this.el.recBtn.classList.toggle("recording", isRec);
    this.el.recIcon.textContent = isRec ? "■" : "●";
    tx(this.el.recLabel, isRec ? "Detener" : "Grabar");
    tx(this.el.recStatus, isRec ? "Grabando…" : "");
  }

  setRecTimer(seconds) {
    const m = Math.floor(seconds / 60).toString().padStart(2, "0");
    const s = Math.floor(seconds % 60).toString().padStart(2, "0");
    this.el.recTimer.textContent = `${m}:${s}`;
  }

  setRecError(msg, params) {
    tx(this.el.recStatus, msg, params);
    this.el.recStatus.classList.add("error");
    this.el.recBtn.disabled = true;
  }

  showRecResult({ webmUrl, wavUrl, durationSeconds }) {
    this.el.recResult.classList.remove("hidden");
    this.el.recPlayer.src = webmUrl;
    tx(this.el.recStatus, "Grabación lista · {d}", { d: this.formatDuration(durationSeconds) });
    if (wavUrl) {
      this.el.dlWav.href = wavUrl;
      this.el.dlWav.classList.remove("hidden");
    } else {
      this.el.dlWav.classList.add("hidden");
    }
  }

  formatDuration(seconds) {
    const m = Math.floor(seconds / 60).toString().padStart(2, "0");
    const s = Math.floor(seconds % 60).toString().padStart(2, "0");
    return `${m}:${s}`;
  }
}
