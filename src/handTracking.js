// =============================================================================
// handTracking.js — MediaPipe Tasks Vision (HandLandmarker) + bucle de detección
// =============================================================================
// Carga el HandLandmarker desde CDN (versión fijada), abre la webcam y emite,
// por cada frame, las dos manos detectadas ya etiquetadas como "izquierda" /
// "derecha" REALES del usuario (corrigiendo la lateralidad por el espejado).
// =============================================================================

// El bundle se sirve desde el propio sitio para que un VPS no dependa de un
// CDN externo durante el arranque. La versión 0.10.35 queda fijada también en
// config.js (MEDIAPIPE_VERSION); mantener ambas sincronizadas.
const MEDIAPIPE_VERSION = "0.10.35";
const MP_BUNDLE = new URL(
  "../vendor/mediapipe/vision_bundle.mjs",
  import.meta.url
).href;

import { WASM_BASE_URL, HAND_MODEL_URL } from "./config.js";
import { t } from "./i18n.js";

// Índices de landmarks que forman la palma (para el centroide estable del tono).
const PALM_LANDMARKS = [0, 5, 9, 13, 17];
const MAX_TRACK_MISSING_FRAMES = 12;
const MISSING_VELOCITY_DECAY = 0.55;

export class HandTracking {
  constructor(videoEl) {
    this.video = videoEl;
    this.landmarker = null;
    this.stream = null;
    this.running = false;
    this._rafId = null;
    this._lastVideoTime = -1;
    this._lastTimestamp = 0;
    this.onResults = null; // callback(framePayload)
    this.deviceId = "";
    this._tracks = { left: null, right: null };
    this.fps = 0;
    this._lastFrameClock = 0;
    this.delegate = "CPU";
  }

  // Crea el HandLandmarker (descarga WASM + modelo). Llamar una sola vez.
  // gpu = true prueba el delegado GPU (mejora A4, experimental) con un tiempo
  // límite y vuelve a CPU si falla o tarda: en algunos equipos la GPU se
  // queda esperando al crear el contexto.
  async init({ gpu = false } = {}) {
    const { FilesetResolver, HandLandmarker } = await withTimeout(
      import(MP_BUNDLE),
      10000,
      t("MediaPipe no ha podido cargar su módulo local.")
    );
    const vision = await withTimeout(
      FilesetResolver.forVisionTasks(WASM_BASE_URL),
      15000,
      t("MediaPipe no ha podido cargar el motor WASM local.")
    );
    const modelAssetBuffer = await loadModelAsset(HAND_MODEL_URL);
    const options = (delegate) => ({
      // CPU es la ruta más compatible entre navegadores y VPS.
      baseOptions: { modelAssetBuffer, delegate },
      numHands: 2,
      runningMode: "VIDEO",
      minHandDetectionConfidence: 0.5,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    this.delegate = "CPU";
    this.gpuFallback = false;
    if (gpu) {
      const attempt = HandLandmarker.createFromOptions(vision, options("GPU"));
      try {
        this.landmarker = await withTimeout(attempt, 6000, "GPU sin respuesta");
        this.delegate = "GPU";
        return;
      } catch (error) {
        console.warn("Delegado GPU no disponible; se usa CPU.", error);
        this.gpuFallback = true;
        // Si la GPU termina después del tiempo límite, se cierra para no
        // dejar dos modelos cargados.
        attempt.then((late) => { try { late.close(); } catch (_) { /* nada */ } }).catch(() => {});
      }
    }
    this.landmarker = await withTimeout(
      HandLandmarker.createFromOptions(vision, options("CPU")),
      15000,
      t("MediaPipe no ha podido inicializar el modelo de manos.")
    );
  }

  // Pide la cámara y empieza a reproducir el vídeo (sin audio).
  async startCamera(deviceId = "") {
    if (this.stream) this.stream.getTracks().forEach((track) => track.stop());
    this.deviceId = deviceId || "";
    this.stream = await navigator.mediaDevices.getUserMedia({
      video: {
        ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: "user" }),
        width: { ideal: 1280 },
        height: { ideal: 720 },
        frameRate: { ideal: 60, max: 60 },
      },
      audio: false,
    });
    this.video.srcObject = this.stream;
    await this.video.play();
    // Espera a tener dimensiones reales antes de procesar.
    if (!this.video.videoWidth) {
      await new Promise((res) => {
        this.video.onloadedmetadata = () => res();
      });
    }
  }

  async listCameras() {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices
      .filter((device) => device.kind === "videoinput")
      .map((device, index) => ({
        deviceId: device.deviceId,
        label: device.label || t("Cámara {n}", { n: index + 1 }),
      }));
  }

  async switchCamera(deviceId) {
    const wasRunning = this.running;
    this.stop(false);
    await this.startCamera(deviceId);
    this._lastVideoTime = -1;
    this._tracks = { left: null, right: null };
    if (wasRunning) this.start();
  }

  start() {
    if (this.running) return;
    this.running = true;
    this._loop();
  }

  stop(releaseStream = true) {
    this.running = false;
    if (this._rafId != null) {
      if (this.video.cancelVideoFrameCallback && this._usingRVFC) {
        this.video.cancelVideoFrameCallback(this._rafId);
      } else {
        cancelAnimationFrame(this._rafId);
      }
      this._rafId = null;
    }
    if (releaseStream && this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
  }

  close() {
    this.stop(true);
    try { this.landmarker?.close(); } catch (_) { /* API no disponible */ }
    this.landmarker = null;
    this._tracks = { left: null, right: null };
  }

  // Bucle de detección: usa requestVideoFrameCallback si está disponible
  // (sincronizado con frames de vídeo reales) y si no requestAnimationFrame.
  _loop() {
    const useRVFC = typeof this.video.requestVideoFrameCallback === "function";
    this._usingRVFC = useRVFC;

    const tick = (frameTimestampMs) => {
      if (!this.running) return;
      this._processFrame(frameTimestampMs);
      this._rafId = useRVFC
        ? this.video.requestVideoFrameCallback(tick)
        : requestAnimationFrame(tick);
    };

    this._rafId = useRVFC
      ? this.video.requestVideoFrameCallback(tick)
      : requestAnimationFrame(tick);
  }

  _processFrame(frameTimestampMs = performance.now()) {
    if (!this.landmarker || this.video.readyState < 2) return;

    // Evita procesar el mismo frame dos veces (rVFC ya lo garantiza, rAF no).
    if (this.video.currentTime === this._lastVideoTime) return;
    this._lastVideoTime = this.video.currentTime;
    const frameClock = Number.isFinite(frameTimestampMs)
      ? frameTimestampMs : performance.now();
    if (this._lastFrameClock) {
      const instantFps = 1000 / Math.max(1, frameClock - this._lastFrameClock);
      this.fps = this.fps ? this.fps * 0.9 + instantFps * 0.1 : instantFps;
    }
    this._lastFrameClock = frameClock;

    let result;
    let timestamp = frameClock;
    try {
      if (timestamp <= this._lastTimestamp) timestamp = this._lastTimestamp + 1;
      this._lastTimestamp = timestamp;
      result = this.landmarker.detectForVideo(this.video, timestamp);
    } catch (err) {
      // Un frame ocasional puede fallar si el GPU pipeline aún no está listo.
      if (this.onResults) {
        this.onResults(
          { left: null, right: null },
          { timestampSeconds: timestamp / 1000, inferenceError: true }
        );
      }
      return;
    }

    const hands = this._interpretHands(result);
    if (this.onResults) {
      this.onResults(hands, { timestampSeconds: timestamp / 1000 });
    }
  }

  // Devuelve { left, right } donde cada uno es null o un objeto con landmarks,
  // centroide de palma y score. La lateralidad se INVIERTE respecto a MediaPipe
  // porque el feed está espejado (selfie): así la mano derecha REAL del usuario
  // controla el rango agudo.
  _interpretHands(result) {
    const out = { left: null, right: null };
    if (!result || !result.landmarks) return out;

    const detected = [];
    for (let i = 0; i < result.landmarks.length; i++) {
      const landmarks = result.landmarks[i];
      const handedness = result.handednesses?.[i]?.[0];

      const palm = this._palmCentroid(landmarks);
      const payload = {
        landmarks,
        palm,
        score: handedness?.score ?? 1,
        handedness: handedness?.categoryName ?? "Unknown",
      };

      detected.push(payload);
    }
    this._assignTrackedHands(detected, out);
    return out;
  }

  _assignTrackedHands(detected, out) {
    if (!detected.length) {
      for (const side of ["left", "right"]) {
        this._ageMissingTrack(side);
      }
      return;
    }

    const distance = (hand, track) => {
      if (!track) return 1e6;
      const predictedX = track.x + track.vx;
      const predictedY = track.y + track.vy;
      return Math.hypot(hand.palm.x - predictedX, hand.palm.y - predictedY);
    };

    if (detected.length >= 2 && this._tracks.left && this._tracks.right) {
      const a = detected[0], b = detected[1];
      const direct = distance(a, this._tracks.left) + distance(b, this._tracks.right);
      const swapped = distance(a, this._tracks.right) + distance(b, this._tracks.left);
      if (direct <= swapped) { out.left = a; out.right = b; }
      else { out.left = b; out.right = a; }
    } else if (detected.length >= 2) {
      detected.sort((a, b) => a.palm.x - b.palm.x);
      out.right = detected[0];
      out.left = detected[detected.length - 1];
    } else {
      const hand = detected[0];
      const leftCost = distance(hand, this._tracks.left);
      const rightCost = distance(hand, this._tracks.right);
      let side;
      if (Math.min(leftCost, rightCost) < 0.32) side = leftCost <= rightCost ? "left" : "right";
      else side = hand.palm.x < 0.5 ? "right" : "left";
      out[side] = hand;
    }

    for (const side of ["left", "right"]) {
      const hand = out[side];
      if (!hand) {
        // Una pista ausente también debe caducar cuando la otra mano continúa
        // visible. Si no, su posición/velocidad queda congelada indefinidamente
        // y puede intercambiar los papeles al reaparecer la segunda mano.
        this._ageMissingTrack(side);
        continue;
      }
      const previous = this._tracks[side];
      const framesElapsed = previous ? previous.missing + 1 : 1;
      const dx = previous ? (hand.palm.x - previous.x) / framesElapsed : 0;
      const dy = previous ? (hand.palm.y - previous.y) / framesElapsed : 0;
      this._tracks[side] = {
        x: hand.palm.x,
        y: hand.palm.y,
        // Tras una ocultación, repartir el desplazamiento entre los fotogramas
        // transcurridos evita convertir la reaparición en un pico de velocidad.
        vx: previous ? dx * 0.65 + previous.vx * 0.35 : 0,
        vy: previous ? dy * 0.65 + previous.vy * 0.35 : 0,
        missing: 0,
      };
    }
  }

  _ageMissingTrack(side) {
    const track = this._tracks[side];
    if (!track) return;
    track.missing++;
    track.vx *= MISSING_VELOCITY_DECAY;
    track.vy *= MISSING_VELOCITY_DECAY;
    if (track.missing > MAX_TRACK_MISSING_FRAMES) this._tracks[side] = null;
  }

  _palmCentroid(landmarks) {
    let x = 0, y = 0;
    for (const idx of PALM_LANDMARKS) {
      x += landmarks[idx].x;
      y += landmarks[idx].y;
    }
    return { x: x / PALM_LANDMARKS.length, y: y / PALM_LANDMARKS.length };
  }
}

async function loadModelAsset(url) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      throw new Error(t("El modelo de manos no responde (HTTP {status}).", { status: response.status }));
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength < 1000000) {
      throw new Error(t("El archivo del modelo de manos está incompleto."));
    }
    return bytes;
  } catch (error) {
    if (error.name === "AbortError") {
      throw new Error(t("La descarga local del modelo de manos ha agotado el tiempo."));
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

function withTimeout(promise, timeoutMs, message) {
  let timeoutId;
  const timeout = new Promise((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error(message)), timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timeoutId));
}
