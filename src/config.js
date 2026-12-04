// =============================================================================
// config.js — Constantes ajustables centralizadas (el "tacto" del instrumento)
// =============================================================================
// Todo lo que conviene afinar a oído vive aquí. Los demás módulos importan de
// este archivo, de modo que no hay valores mágicos dispersos por el código.
// Los valores marcados como "validado" son el punto de partida recomendado en
// la especificación del proyecto.
// =============================================================================

// --- Versión de MediaPipe Tasks Vision (FIJADA, nunca @latest en producción) ---
export const MEDIAPIPE_VERSION = "0.10.35";
export const WASM_BASE_URL =
  new URL("../vendor/mediapipe/wasm", import.meta.url).href;
export const HAND_MODEL_URL =
  new URL("../assets/hand_landmarker.task", import.meta.url).href;

// --- Filtro One Euro (suavizado de entrada: jitter vs latencia) --------------
// minCutoff bajo => más suavizado en reposo (mata el temblor al sostener nota).
// beta alto => deja pasar mejor el movimiento rápido (menos latencia al moverse).
// La posición se mide en fracciones de pantalla: beta debe ser alto para que la
// velocidad de la mano abra el filtro. Con 1,8/0,32/1,2 el vibrato de 6 Hz salía
// a −11,5 dB y un semitono tardaba ~236 ms; con 1,0/40/3 sale a −5 dB y ~68 ms,
// sin más temblor en reposo (docs/investigacion/INFORME.md §3.1–3.2, mejora A1).
export const ONE_EURO = {
  position: { minCutoff: 1.0, beta: 40, dCutoff: 3 }, // posición Y (tono)
  aperture: { minCutoff: 1.5, beta: 0.010, dCutoff: 1.0 }, // apertura (volumen)
};

// --- Rangos de tono (Dúo: 2 octavas por mano; Clásico: rango configurable) ---
// freq = fBase * 2^(yNorm * octavas), con yNorm in [0,1] (abajo=0, arriba=1).
export const PITCH_RANGE = {
  // Modo Dúo:
  right: { fBase: 261.63, octaves: 2 }, // C4 → C6 (mano derecha real = aguda)
  left:  { fBase: 65.41,  octaves: 2 }, // C2 → C4 (mano izquierda real = grave)
  // Modo Clásico: extensión completa medida en el RCA modificado de Rockmore.
  classic: { fBase: 32.70319566, octaves: 6 }, // C1 → C7
};

// --- Extensión y respuesta del modo Clásico --------------------------------
// RCA documentó unas 3,5 octavas y un límite superior próximo a 1400 Hz. El
// límite inferior de 123,47 Hz se deriva de esa extensión (aprox. Si2–Fa6).
// El instrumento personal de Clara Rockmore ofrecía cinco octavas de concierto.
// El examen del ejemplar restaurado midió unas seis (algo menos de C1 a algo más
// de C7), aunque sus extremos eran menos estables; conservamos ambos perfiles.
export const PERFORMANCE_PRESETS = {
  // Configuración inicial para quien nunca ha tocado: dos octavas centradas en
  // la imagen (Do4 y Do5 quedan a un cuarto de cada borde), algo más de inercia
  // para que el temblor de la mano no se oiga y un volumen que entra suave.
  beginner: {
    label: "Primeros pasos · Sol3–Sol5 (2 oct)",
    minHz: 196.0,
    maxHz: 783.99,
    pitchGlideMs: 30,
    volumeResponseMs: 40,
    description: "Dos octavas centradas en la imagen y una respuesta tranquila: lo más fácil para empezar.",
  },
  concertFull: {
    label: "Concierto completo · Do1–Do7 (6 oct)",
    minHz: 32.70319566,
    maxHz: 2093.004522,
    pitchGlideMs: 10,
    volumeResponseMs: 18,
    description: "Extensión completa medida en el RCA de Clara Rockmore restaurado; arriba es agudo y abajo es grave.",
  },
  rca1929: {
    label: "RCA 1929 · Si2–Fa6 (≈3,5 oct)",
    minHz: 123.47,
    maxHz: 1396.91,
    pitchGlideMs: 14,
    volumeResponseMs: 55,
    description: "Extensión del RCA de serie documentada, adaptada al recorrido vertical de la cámara.",
  },
  rockmore: {
    label: "Rockmore estable · Do2–Do7 (5 oct)",
    minHz: 65.41,
    maxHz: 2093.0,
    pitchGlideMs: 10,
    volumeResponseMs: 18,
    description: "Cinco octavas de concierto estables y articulación rápida para legato, vibrato manual y staccato.",
  },
  comfortable: {
    label: "Webcam cómoda · Do3–Do6 (3 oct)",
    minHz: 130.81,
    maxHz: 1046.5,
    pitchGlideMs: 24,
    volumeResponseMs: 35,
    description: "Menor sensibilidad espacial y control vertical, más fácil con cámaras ruidosas.",
  },
  custom: {
    label: "Personalizado",
    minHz: 32.70319566,
    maxHz: 2093.004522,
    pitchGlideMs: 10,
    volumeResponseMs: 18,
    description: "Extensión e inercia definidas por el intérprete; el tono siempre se controla en vertical.",
  },
};

export const DEFAULT_PERFORMANCE_PRESET = "beginner";

// --- Mapeo de volumen (pinza pulgar–índice) ----------------------------------
export const VOLUME = {
  // Distancia pinza normalizada por escala invariante al tamaño de la mano
  // (distancia muñeca 0 ↔ MCP medio 9). Estos límites mapean a [0,1].
  closedRatio: 0.18, // <= esto => volumen 0 (pinza cerrada)
  openRatio:   1.05, // >= esto => volumen 1 (pinza muy abierta)
  curve: 1.3,        // curva perceptual v^1.3 (más control en volúmenes bajos)
};

// --- Ayuda de afinación (0–100 %) --------------------------------------------
// Al asentarse la mano se fija la nota objetivo y se corrige «ayuda × error» del
// CENTRO del tono; el vibrato se suma después sin tocar. En movimiento solo hay
// una gravedad continua (ayuda²), sin escaleras salvo con 100 % (informe
// interno, mejora A3). Velocidades en semitonos/s, independientes del rango.
export const SCALE_TUNE = {
  centerWindow: 1 / 6,   // s: media móvil del centro (anula un vibrato de 6 Hz)
  settleSpeed: 1.5,      // st/s: por debajo, el centro empieza a asentarse
  releaseSpeed: 4,       // st/s: por encima, una nota asentada se suelta
  dwell: 0.05,           // s asentado antes de empezar a corregir
  hysteresis: 0.12,      // st más allá del punto medio para cambiar de nota
  correctionTime: 0.08,  // s que tarda en entrar la corrección (≥ 50 ms: no suena a salto)
  releaseTime: 0.05,     // s que tarda en soltarse en un movimiento rápido
  slowReleaseTime: 0.25, // s para soltarse en un glissando lento (sin saltos)
  minRampWidth: 0.05,    // con ayuda 100 % en movimiento, rampa entre notas
  defaultStrength: 0.6,  // ayuda por defecto al elegir una escala
  // Glissando intencionado: si el centro avanza más de glideDistance st en los
  // últimos glideWindow s (≥ 0,5 st/s si es lento; un gesto rápido se detecta
  // en pocos fotogramas), la ayuda se retira del todo y el deslizamiento queda
  // como en Libre (salvo con 100 %, que cuantiza). El vibrato oscila sin
  // avanzar: el resto que deja en el centro no llega a 0,14 st. Al pararse
  // (centro casi quieto, < calmSpeed st/s durante calmTime s) la ayuda vuelve.
  glideWindow: 0.4,      // s
  glideDistance: 0.2,    // st
  calmSpeed: 0.3,        // st/s
  calmTime: 0.1,         // s
  glideFade: 0.03,       // s: constante con la que la ayuda se aparta…
  glideReturn: 0.08,     // s: …y con la que vuelve (sin saltos al aterrizar)
};

// --- Perfiles de sonido -----------------------------------------------------
// El cabinet es una etapa de salida: "cabinet1929" reutiliza la voz RCA y
// añade la coloración del amplificador, altavoz y caja históricos modelados.
// Voces que imitan el theremin físico: usan Forma/Brillo, la ley de volumen
// en dB del RCA y exigen la mano de volumen en Clásico.
export const HISTORICAL_PROFILES = ["rca", "rockmore", "heterodyne"];
export const isHistoricalProfile = (profile) => HISTORICAL_PROFILES.includes(profile);

export const SOUND_PRESETS = {
  // Sonido por defecto: voz Rockmore cálida, altavoz de época, una sala
  // discreta y un vibrato humano suave (se retira si la mano ya hace vibrato).
  // Con «oneHandVolume», en Clásico basta la mano derecha: suena a ese volumen
  // y el puño la calla; si aparece la mano izquierda, ella manda en el volumen.
  beginner: {
    label: "Theremin cálido · recomendado",
    description: "Voz Rockmore cálida con altavoz de época, vibrato suave y sala discreta. Se toca con una sola mano: el puño calla.",
    voiceProfile: "rockmore",
    timbre: { shape: 0.4, brightness: 0.42 },
    cabinet: true,
    automaticVibrato: true,
    vibratoRateHz: 5.6,
    vibratoDepthCents: 16,
    vibratoOnsetDelay: 0.35,
    vibratoOnsetTimeConstant: 0.3,
    glideTimeConstant: 0.02,
    gainTimeConstant: 0.03,
    gainAttackTimeConstant: 0.035,
    gainReleaseTimeConstant: 0.06,
    reverb: 0.2,
    preDelay: 0.017,
    delay: 0,
    oneHandVolume: 0.75,
  },
  rca: {
    label: "Clásico — RCA/Rockmore",
    description: "Pulso tipo RCA: grave rico, medio vocal y agudo más puro; Brillo y Forma ajustables.",
    voiceProfile: "rca",
    // Forma (ciclo del pulso) y Brillo (paso bajo en Hz), de 0 a 1. Valores
    // ajustados contra el modelo RCA del informe interno (mejora B1).
    timbre: { shape: 0.37, brightness: 0.55 },
    cabinet: false,
    automaticVibrato: false,
    glideTimeConstant: 0.012,
    gainTimeConstant: 0.018,
    reverb: 0.04,
    delay: 0,
  },
  rockmore: {
    label: "Theremin clásico de concierto — Rockmore",
    description: "Voz Rockmore vocal y cálida, altavoz de época y sala de concierto discreta.",
    voiceProfile: "rockmore",
    timbre: { shape: 0.4, brightness: 0.45 },
    cabinet: true,
    automaticVibrato: false,
    glideTimeConstant: 0.010,
    gainTimeConstant: 0.018,
    gainAttackTimeConstant: 0.012,
    gainReleaseTimeConstant: 0.024,
    reverb: 0.12,
    preDelay: 0.017,
    delay: 0,
  },
  cabinet1929: {
    label: "RCA + Cabinet 1929",
    description: "Voz RCA a través de amplificador, altavoz y caja modelados.",
    voiceProfile: "rca",
    timbre: { shape: 0.37, brightness: 0.55 },
    cabinet: true,
    automaticVibrato: false,
    glideTimeConstant: 0.012,
    gainTimeConstant: 0.022,
    reverb: 0.10,
    delay: 0,
  },
  heterodyne: {
    label: "Heterodina — osciladores acoplados",
    description: "Modelo físico del batido de dos osciladores acoplados (ecuación de Adler): graves zumbones y agudos puros; Brillo y Forma ajustables.",
    voiceProfile: "heterodyne",
    timbre: { shape: 0.42, brightness: 0.5 },
    cabinet: false,
    automaticVibrato: false,
    glideTimeConstant: 0.012,
    gainTimeConstant: 0.018,
    reverb: 0.06,
    delay: 0,
  },
  scifi: {
    label: "Ciencia ficción moderna",
    description: "Pulso brillante, vibrato retardado, hall y eco espacial.",
    voiceProfile: "scifi",
    cabinet: false,
    // Vibrato humano (src/vibrato.js): valores base; varían ±8 % / ±20 %,
    // crecen con el volumen y se retiran si la mano ya hace vibrato.
    automaticVibrato: true,
    vibratoRateHz: 6.0,
    vibratoDepthCents: 34,
    vibratoOnsetDelay: 0.4,
    vibratoOnsetTimeConstant: 0.24,
    glideTimeConstant: 0.065,
    gainTimeConstant: 0.045,
    reverb: 0.34,
    delay: 0.16,
  },
  experimental: {
    label: "Órbita prismática — experimental",
    description: "Voz hueca con quinta, octava flotante, movimiento tímbrico lento y eco musical.",
    voiceProfile: "experimental",
    cabinet: false,
    automaticVibrato: false,
    glideTimeConstant: 0.036,
    gainTimeConstant: 0.03,
    reverb: 0.30,
    delay: 0.13,
    preDelay: 0.021,
    echoTime: 0.243,
    echoFeedback: 0.27,
  },
};

export const DEFAULT_SOUND_PRESET = "beginner";

// --- Notas (español) y constantes de afinación -------------------------------
export const NOTE_NAMES_ES = [
  "Do", "Do#", "Re", "Re#", "Mi", "Fa", "Fa#", "Sol", "Sol#", "La", "La#", "Si",
];
export const A4_FREQ = 440;     // referencia de afinación
export const A4_MIDI = 69;      // nota MIDI de La4
