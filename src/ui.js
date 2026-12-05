// =============================================================================
// ui.js — Overlay de landmarks, lecturas, barras y enlazado de controles
// =============================================================================
// Toda la manipulación del DOM y el dibujado del canvas vive aquí, separada de
// la lógica de audio/visión. main.js le pasa datos ya calculados.
// =============================================================================

import { freqToMidi, freqToNoteName, midiToFreq, noteNames } from "./scale.js";
import { pianoKeys } from "./keyboard.js";
import { CLASSIC_PITCH_START } from "./config.js";
import { frequencyToImagePosition, midiName } from "./lessons.js";
import { num, t, tx } from "./i18n.js";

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
      gpuChk: document.getElementById("gpuChk"),
      startStatus: document.getElementById("startStatus"),
      app: document.getElementById("app"),
      diagnostics: document.getElementById("diagnostics"),
      sessionStatus: document.getElementById("sessionStatus"),
      cameraSelect: document.getElementById("cameraSelect"),
      restartBtn: document.getElementById("restartBtn"),
      stopBtn: document.getElementById("stopBtn"),
      modeToggle: document.getElementById("modeToggle"),
      scaleSelect: document.getElementById("scaleSelect"),
      tonicSelect: document.getElementById("tonicSelect"),
      soundPresetSelect: document.getElementById("soundPresetSelect"),
      reverbRange: document.getElementById("reverbRange"),
      reverbValue: document.getElementById("reverbValue"),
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
      soundSummary: document.getElementById("soundSummary"),
      notesSummary: document.getElementById("notesSummary"),
      handsSummary: document.getElementById("handsSummary"),
      soundHint: document.getElementById("soundHint"),
      scaleHint: document.getElementById("scaleHint"),
      modeHint: document.getElementById("modeHint"),
      notationToggle: document.getElementById("notationToggle"),
      langBtn: document.getElementById("langBtn"),
      startLangBtn: document.getElementById("startLangBtn"),
      recHead: document.getElementById("recHead"),
      recCloseBtn: document.getElementById("recCloseBtn"),
      calibrateBtn: document.getElementById("calibrateBtn"),
      keyboardsChk: document.getElementById("keyboardsChk"),
      resetSettingsBtn: document.getElementById("resetSettingsBtn"),
      cabinetIrInput: document.getElementById("cabinetIrInput"),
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
        tuningCents: document.getElementById(`tuning-cents-${side}`),
        tuningDetail: document.getElementById(`tuning-detail-${side}`),
      };
    }

    this._populateTonics();
    this.guideConfig = null;
    this.playing = { left: null, right: null }; // nota que suena en cada mano (para el teclado)
  }

  // Tónicas en la notación elegida (al cambiarla se reescriben sin perder la elegida).
  _populateTonics() {
    const selected = this.el.tonicSelect.value || "0";
    this.el.tonicSelect.textContent = "";
    noteNames().forEach((name, pc) => {
      const opt = document.createElement("option");
      opt.value = String(pc);
      opt.textContent = name;
      this.el.tonicSelect.appendChild(opt);
    });
    this.el.tonicSelect.value = selected;
  }

  refreshNotation() { this._populateTonics(); }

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

  // Los avisos se escriben en español y se muestran traducidos (también si
  // luego se cambia de idioma).
  setStartStatus(text, isError = false, params) {
    tx(this.el.startStatus, text, params);
    this.el.startStatus.classList.toggle("error", isError);
  }

  setSessionStatus(text, isError = false, params) {
    tx(this.el.sessionStatus, text, params);
    this.el.sessionStatus.classList.toggle("error", isError);
  }

  // Lo elegido en cada sección (ya no hay cabeceras plegables, pero el resto
  // del código sigue calculando y pasando estos resúmenes).
  setSummaries({ sound, notes, hands }) {
    if (this.el.soundSummary) this.el.soundSummary.textContent = sound || "";
    if (this.el.notesSummary) this.el.notesSummary.textContent = notes || "";
    if (this.el.handsSummary) this.el.handsSummary.textContent = hands || "";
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
    this.el.performanceDescription.textContent = t(preset.description);
  }

  // Los avisos de los ajustes salen en la sección que esté abierta.
  setPerformanceStatus(text, isError = false) {
    document.querySelectorAll(".fold-status").forEach((el) => {
      el.textContent = text || "";
      el.classList.toggle("error", isError);
    });
  }

  setCameras(cameras, selectedId = "") {
    this.el.cameraSelect.textContent = "";
    cameras.forEach((camera) => {
      const option = document.createElement("option");
      option.value = camera.deviceId;
      // Sin nombre, la cámara se llama «Cámara N» (traducido).
      const unnamed = /^Cámara (\d+)$/.exec(camera.label);
      option.textContent = unnamed ? t("Cámara {n}", { n: unnamed[1] }) : camera.label;
      option.selected = camera.deviceId === selectedId;
      this.el.cameraSelect.appendChild(option);
    });
  }

  setDiagnostics(fps, latencySeconds, backend = "—") {
    const latencyMs = Number.isFinite(latencySeconds) && latencySeconds > 0
      ? `${Math.round(latencySeconds * 1000)} ms` : "—";
    const text = t("FPS {fps} · {backend} · latencia {ms}", { fps: fps ? fps.toFixed(0) : "—", backend, ms: latencyMs });
    if (this.el.diagnostics.textContent !== text) this.el.diagnostics.textContent = text;
  }

  // --- Dibujo del overlay ----------------------------------------------------
  clearOverlay() {
    this.cctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  setGuideConfig(config) { this.guideConfig = config; }

  drawGuides(mode) {
    if (mode !== "classic" || !this.guideConfig) return;
    const ctx = this.cctx, W = this.canvas.width, H = this.canvas.height;
    const { pitchLow, pitchHigh, volumeSilent, volumeLoud } = this.guideConfig;
    ctx.save();
    ctx.setLineDash([8, 7]);
    ctx.lineWidth = 2;
    for (const [value, color] of [[pitchLow, "#7aa2ff"], [pitchHigh, "#ff8db4"]]) {
      const x = (1 - value) * W;
      ctx.strokeStyle = color; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
    }
    for (const [value, color] of [[volumeSilent, "#ff5a6a"], [volumeLoud, "#5ee6c5"]]) {
      const y = (1 - value) * H;
      ctx.strokeStyle = color; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W * (1 - CLASSIC_PITCH_START), y); ctx.stroke();
    }
    ctx.restore();
  }

  // Lecciones: nota objetivo (y la siguiente, discontinua) en el lado de la
  // mano (side). Con la mano a la vista: flecha amarilla desde la mano hacia
  // la línea y, cuando está en la nota, un anillo verde que se llena mientras
  // la sostiene. geom = rango y calibración de esa mano.
  drawLessonTarget(target, geom, palm = null, side = "right") {
    const ctx = this.cctx, W = this.canvas.width, H = this.canvas.height;
    // El lienzo va en espejo: la derecha se ve a la derecha (x pequeñas del
    // lienzo) y la izquierda, a la izquierda. La etiqueta, hacia el centro.
    const left = side === "left";
    const x0 = left ? W * 0.5 : 0, x1 = left ? W : W * 0.5;
    const labelX = left ? x0 + 8 : x1 - 8, labelAlign = left ? "right" : "left";
    const color = left ? "#8fb3ff" : "#5ee6c5";
    const inTune = target.status === "in";
    const horizontal = geom.axis === "x";
    const point = (across, along) => horizontal ? [along, across] : [across, along];
    let targetPosition = null;
    ctx.save();
    for (const [midi, current] of [[target.next, false], [target.midi, true]]) {
      if (!Number.isFinite(midi)) continue;
      const pos = frequencyToImagePosition(midiToFreq(midi), geom);
      if (pos == null || pos < 0 || pos > 1) continue;
      const along = pos * (horizontal ? W : H);
      if (current) targetPosition = along;
      ctx.globalAlpha = current ? 0.95 : 0.5;
      ctx.strokeStyle = current && inTune ? "#9dffe6" : color;
      ctx.lineWidth = current ? (inTune ? 6 : 4) : 2;
      ctx.setLineDash(current ? [] : [6, 6]);
      ctx.beginPath();
      ctx.moveTo(...point(horizontal ? 50 : x0, along));
      ctx.lineTo(...point(horizontal ? H : x1, along));
      ctx.stroke();
      ctx.setLineDash([]);
      if (current) this._text(`▶ ${midiName(target.midi)}`, horizontal ? Math.max(28, along) : labelX,
        horizontal ? 63 : along - 9, horizontal ? "center" : labelAlign, color);
    }
    if (palm && targetPosition != null && target.status && target.status !== "demo") {
      const px = palm.x * W, py = palm.y * H;
      ctx.globalAlpha = 0.95;
      ctx.lineCap = "round";
      const across = horizontal ? py : px;
      const origin = horizontal ? px : py;
      const gap = targetPosition - origin;
      if (!inTune && Math.abs(gap) > 18) {
        const dir = Math.sign(gap);
        const from = origin + dir * 34, to = targetPosition - dir * 6;
        if ((to - from) * dir > 8) {
          ctx.strokeStyle = "#ffd166";
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.moveTo(...point(across, from)); ctx.lineTo(...point(across, to));
          ctx.moveTo(...point(across - 10, to - dir * 13));
          ctx.lineTo(...point(across, to)); ctx.lineTo(...point(across + 10, to - dir * 13));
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

  // El teclado comparte el eje de tono: arriba en Clásico y en los laterales en Dúo.
  // Los Do llevan su nombre y la tecla que suena se ilumina.
  drawKeyboard(geom, side = "right") {
    const { white, black } = pianoKeys(geom);
    if (!white.length) return;
    const ctx = this.cctx, W = this.canvas.width, H = this.canvas.height;
    const depth = Math.round(Math.min(48, Math.max(36, W * 0.05)));
    const blackDepth = Math.round(depth * 0.55);
    // Lienzo en espejo: la derecha de la pantalla son las x pequeñas.
    const stripMin = side === "left" ? W - depth : 0;
    const stripMax = stripMin + depth;
    const freq = this.playing[side];
    const playing = freq > 0 ? Math.round(freqToMidi(freq)) : null;
    const horizontal = geom.axis === "x";
    const rect = (key, d, back) => horizontal
      ? [key.from * W, 0, (key.to - key.from) * W, d]
      : [back ? stripMax - d : stripMin, key.from * H, d, Math.max(1, (key.to - key.from) * H)];
    ctx.save();
    ctx.globalAlpha = 0.9;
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
    // Nombre de los Do en la parte de la tecla sin negras.
    ctx.globalAlpha = 1;
    ctx.font = "700 8.5px system-ui, sans-serif";
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    ctx.fillStyle = "#17191f";
    const front = stripMin + (depth - blackDepth) / 2;
    for (const key of white) {
      if (!key.c) continue;
      ctx.save();
      const center = (key.from + key.to) / 2;
      if (horizontal) ctx.translate(center * W, (depth + blackDepth) / 2);
      else ctx.translate(front, center * H);
      ctx.scale(-1, 1);
      ctx.fillText(midiName(key.midi), 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }

  // Texto legible sobre el lienzo en espejo.
  _text(text, x, y, align, color) {
    const ctx = this.cctx;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(-1, 1);
    ctx.font = "600 15px system-ui, sans-serif";
    ctx.textAlign = align;
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(0, 0, 0, 0.55)";
    ctx.strokeText(text, 0, 0);
    ctx.fillStyle = color;
    ctx.fillText(text, 0, 0);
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
    // La tecla que suena: con la mano a la vista, dando nota y con volumen.
    this.playing[side] = data?.active && !data.volOnly && data.volume > 0.02 ? data.frequency : null;
    if (!data || !data.active) {
      r.card.classList.remove("active");
      r.state.textContent = "—";
      r.state.classList.remove("on");
      r.note.textContent = "—";
      r.freq.textContent = "— Hz";
      r.pitchbar.style.width = "0%";
      r.volbar.style.width = "0%";
      r.vol.textContent = "0%";
      this._setTuning(r, null);
      return;
    }
    r.card.classList.add("active");
    r.state.textContent = t("activa");
    r.state.classList.add("on");
    r.note.textContent = freqToNoteName(data.frequency);
    r.freq.textContent = `${data.frequency.toFixed(1)} Hz`;
    r.pitchbar.style.width = `${(data.yNorm * 100).toFixed(1)}%`;
    r.volbar.style.width = `${(data.volume * 100).toFixed(1)}%`;
    r.vol.textContent = `${Math.round(data.volume * 100)}%`;
    this._setTuning(r, data.volOnly ? null : data);
  }

  // Afinación por mano (cents, estabilidad, vibrato): siempre visible, sin
  // interruptor. En Clásico la mano de volumen no toca nota, así que no se
  // le pinta afinación (data === null para esa mano).
  _setTuning(r, data) {
    if (!r.tuningCents) return;
    if (!data || data.cents == null) {
      r.tuningCents.textContent = "";
      if (r.tuningDetail) r.tuningDetail.textContent = "";
      return;
    }
    const { cents, stabilityCents = null, vibratoHz = null } = data;
    r.tuningCents.textContent = `${cents >= 0 ? "+" : ""}${cents.toFixed(0)} ¢`;
    if (r.tuningDetail) {
      const stability = stabilityCents == null
        ? t("estabilidad —")
        : t("estabilidad ±{n} ¢", { n: num(stabilityCents, 1) });
      const vibrato = vibratoHz == null
        ? t("vibrato —")
        : t("vibrato {n} Hz", { n: num(vibratoHz, 1) });
      r.tuningDetail.textContent = `${stability} · ${vibrato}`;
    }
  }

  // --- Grabación -------------------------------------------------------------
  setRecording(isRec) {
    this.el.recBtn.classList.toggle("recording", isRec);
    this.el.recIcon.textContent = isRec ? "■" : "●";
    tx(this.el.recLabel, isRec ? "Detener" : "Grabar");
    tx(this.el.recStatus, isRec ? "Grabando…" : "");
    // El contador solo se ve mientras se graba.
    this.el.recHead?.classList.toggle("active", isRec);
  }

  setRecTimer(seconds) {
    const m = Math.floor(seconds / 60).toString().padStart(2, "0");
    const s = Math.floor(seconds % 60).toString().padStart(2, "0");
    this.el.recTimer.textContent = `${m}:${s}`;
  }

  setRecError(msg) {
    tx(this.el.recStatus, msg);
    this.el.recStatus.classList.add("error");
    this.el.recBtn.disabled = true;
    this.el.recBtn.title = t(msg); // el botón está en la cabecera: el motivo, al pasar el ratón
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
