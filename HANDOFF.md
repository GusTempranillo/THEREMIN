# Handoff — THEREMIN3

## Objetivo

Continuar el desarrollo de `C:\CLAUDE\THEREMIN3`, una aplicación web estática que convierte el movimiento de las manos detectadas por webcam en un theremin de dos voces mediante MediaPipe Tasks Vision y Web Audio API.

El siguiente modelo debe revisar primero el código real de `src/` y conservar la separación entre tracking, mapeo, audio, grabación y UI.

## Estado actual

- Funciona localmente en `http://localhost:8000`.
- Está publicado en GitHub en `GusTempranillo/THEREMIN`, rama `main`.
- Está desplegado en Vercel; la URL inicial fue `https://theremin-web.vercel.app/`.
- Debe probarse todavía exhaustivamente en la URL HTTPS pública con webcam, MediaPipe, audio y grabación.
- No hay backend ni build: es HTML, CSS y JavaScript vanilla estático.

### Motor de sonido actualizado

- El arranque de fábrica (y «Restablecer ajustes») es la configuración para
  principiantes: `Clásico` + `Theremin cálido · recomendado` (preset
  `beginner`: voz Rockmore, cabinet, vibrato automático suave 5,6 Hz / 16 ¢,
  `oneHandVolume` 0,75 para tocar solo con la derecha; el puño calla y, si
  aparece la izquierda, manda ella) + `Primeros pasos` (Sol3–Sol5, 30/40 ms) +
  `Mayor` en Do con ayuda 50 % + reverb 0,2. Los ajustes se guardan al cambiar
  y se restauran tal cual al volver a abrir (antes reverb, escala, perfil,
  cabinet y rango volvían siempre al valor de fábrica). El selector conserva
  Do2–Do7 como rango Rockmore estable.
- `Clásico — RCA/Rockmore`: siete `PeriodicWave` (Do1–Do7) band-limited interpoladas por
  registro, saturación asimétrica, formantes suaves y pérdida progresiva de
  armónicos en agudos. No usa vibrato automático.
- `RCA + Cabinet 1929`: misma voz RCA mediante una ruta modelada de filtros,
  saturación y compresión de altavoz. Debe considerarse aproximación hasta
  sustituirla por una IR medida de un RCA 106 real.
- `Ciencia ficción moderna`: pulso redondeado brillante, vibrato automático
  retardado, hall amortiguada con pre-delay y eco con feedback filtrado.
- `Órbita prismática — experimental`: PeriodicWave de parciales discontinuos,
  quinta a 3:2, octava ligeramente ensanchada, modulación lenta de la quinta y
  eco a 243 ms. Es insólito pero conserva centro tonal y control dinámico.
- El cambio de fuente y cabinet usa crossfades mediante automatización de
  `AudioParam`; no se destruyen nodos mientras suenan.
- Libre es identidad exacta y no cuantiza; las demás escalas siguen disponibles
  también con RCA/Rockmore y aplican la atracción suave al detener la mano.
- La ausencia breve de una mano mantiene la trayectoria durante 110 ms; después
  silencia y reinicia el filtro. Esto evita saltos por dropouts de un frame.
- Un watchdog independiente silencia y reinicia ambas trayectorias si dejan de
  llegar callbacks de cámara durante 260 ms, evitando una nota bloqueada si se
  congela el vídeo, MediaPipe o el navegador suspende el flujo.
- El panel `Respuesta y calibración` (antes «Configuración interpretativa») separa timbre de extensión y tacto:
  Concierto completo (Do1–Do7, 6 oct), RCA 1929 (Si2–Fa6, ≈3,5 oct), Rockmore
  estable (Do2–Do7, 5 oct), Webcam cómoda (Do3–Do6) y personalizado. El tono
  siempre es vertical, arriba agudo; el selector de dirección se eliminó.
  También configura inercia de pitch y respuesta de volumen. La extensión dispone de
  deslizador y botones −/+ en pasos de media octava; mantiene el grave y
  recalcula el límite agudo.
- Los overrides de respuesta sólo se aplican a la voz derecha en modo Clásico;
  al volver a Dúo, ambas voces recuperan los tiempos propios del preset sonoro.
- AudioWorklet aditivo como fuente preferida, con fallback automático al motor
  nativo existente.
- `pitchTrajectory.js` transforma cada objetivo de cámara en una rampa
  exponencial audio-rate, lineal en cents y solapada con el siguiente frame.
  Usa `cancelAndHoldAtTime` y fallback continuo para WebViews antiguos.
- Los armónicos cercanos a Nyquist se desvanecen gradualmente en el Worklet;
  no aparecen/desaparecen en saltos enteros.
- RCA y Rockmore son perfiles separados; Cabinet es independiente y acepta una
  IR externa mediante `decodeAudioData`.
- Calibración robusta de cuatro poses (mediana de 340 ms y recorrido mínimo
  dependiente de octavas), preferencias v5 con migración desde v4, selector de cámara,
  detener/reiniciar con liberación de recursos y asociación temporal de manos.
- Entrenamiento de cents/estabilidad/vibrato, laboratorio XY, drone y captura
  de gestos exportable a JSON.
- Configuración incorpora tres enlaces-tarjeta a documentación estática e
  interactiva: `docs/manual.html`, `docs/historia.html` y
  `docs/especificaciones.html`. Comparten búsqueda, índice, progreso, impresión,
  navegación accesible y componentes propios; se abren en otra pestaña.
- Se corrigió el alcance del timestamp de inferencia para que los callbacks de
  tracking y su ruta de error siempre reciban una marca válida. Drone captura la
  última frecuencia aunque Entrenamiento esté desactivado.
- `npm test` cubre rangos, defaults, Libre, verticalidad, migración,
  automatización continua, calibración, cruce y enlaces internos de la biblioteca;
  `npm run check` valida `src/` y `docs/docs.js`.

## Investigación y plan de mejoras (diciembre de 2026)

- El informe interno `docs/investigacion/INFORME.md` (no se publica en la web:
  `.vercelignore` + redirección en `vercel.json`) mide el instrumento y contiene
  el **plan de mejoras en §9**. Antes de cambiar audio, tracking o escala, leer
  ese apartado y seguir sus criterios de aceptación.
- Fase 0 aplicada:
  - **A1** filtro One Euro del tono `1,0 / 40 / 3`: el vibrato manual de 6 Hz
    pasa a −5 dB (antes −11,5) y un semitono llega al 90 % en ~68 ms (antes ~236).
    Lo vigila `tests/control.test.mjs`.
  - **B6** motor de respaldo: anclas con igual RMS y crossfade lineal; rizado de
    nivel 0,06 dB (antes 8,3). Lo vigila `tests/voice.test.mjs`.
  - **B7** AudioWorklet: coeficientes por bloque + recurrencia de Chebyshev,
    5–17× más rápido con ≥ 72 dB de relación señal/error frente a la versión anterior.
  - **B9** la reverb arranca con la del sonido elegido.
  - **C1** afinador visible en cada mano (`tests/ui.test.mjs`).
- Fase 1 en curso:
  - **B1 + B2** timbre histórico: pulso con Forma (ciclo 12–50 %) + paso bajo
    de 2 polos en Hz (Brillo, 350 Hz–12 kHz), mismo modelo en Worklet y respaldo; sin formantes
    en RCA; más volumen = más brillo. En Do4: centroide 1,45, H2 −4,4 dB,
    H3 −12,5 dB (antes 1,22 / −11,2 / −26,5). Lo vigila `tests/voice.test.mjs`.
  - El Worklet se carga con `?v=` en `audioEngine.js`: cambiar esa versión cada
    vez que se modifique `theremin-worklet.js` para evitar copias en caché.
  - **A3 + C4** ayuda de afinación 0–100 % (`scale.js`, control «Ayuda»): centro
    = media de 1/6 s; al asentarse fija la nota y corrige «ayuda × error»; en
    movimiento, gravedad continua (ayuda²). Notas sostenidas con aterrizajes
    imperfectos: error 26 / 13 / 0,5 cents con 0 / 50 / 100 %. Glissando a
    2 st/s con 50 %: 5,8 cents, sin saltos. Vibrato de 6 Hz conservado al 100 %.
    Lo vigila `tests/scale.test.mjs`.
  - **C8** tono de referencia (`AudioEngine.setDrone`, control «Referencia»):
    tónica en octava 3 (+ quinta opcional), directo a la salida sin reverb; no
    se graba salvo que se marque «Incluir en la grabación». `tests/drone.test.mjs`.
  - **B4** vibrato automático humano (`src/vibrato.js`, solo Sci‑Fi): 6 Hz ±8 %,
    34 ¢ ±20 %, entra a 0,4 s, crece con el volumen, +15 % al soltar, AM ±4 %,
    y se retira si la mano ya hace vibrato. `tests/vibrato.test.mjs`.
  - Pendiente: A2 + C5 calibración que mide el temblor, C2 rejilla de notas.

### Fase 2 y 3 implementadas (noche del 3 al 4 de diciembre de 2026)

Todo verificado con `npm test` (70 tests), Chromium sin interfaz (cámara
simulada y manos sintéticas) y renders de audio reales. Nada en producción.

| Mejora | Dónde | Estado |
| --- | --- | --- |
| C2 rejilla, C3 estela 4 s, C6 zona + mano perdida | `overlay.js`, `ui.js`, `main.js` | Hecho; deslizador «Guías» |
| A2 + C5 calibración que mide el temblor | `calibration.js`, `main.js` | Hecho; guarda `positionSmoothing` |
| C10 privacidad + avisos de fps/detección/luz | `conditions.js`, `index.html` | Hecho |
| A6 curva de volumen, puño = silencio, aviso de fuente | `mapping.js`, `main.js` | Hecho |
| B5 altavoces pequeños | `thereminVoice.js` (`SMALL_SPEAKERS`) | Hecho; Do5−Do3 4–5 dB A |
| B3 voz Heterodina (Adler, forma cerrada, K = 80 Hz) | `theremin-worklet.js` | Hecho; preset `heterodyne` |
| B8 glide en log2(f) dentro del Worklet | `theremin-worklet.js`, `thereminVoice.js` | Hecho; sigue avanzando en silencio |
| A4 GPU opcional, predicción, latencia constante | `handTracking.js`, `mapping.js`, `latency.js` | Hecho; desactivado por defecto |
| A5 antena virtual (tono horizontal) | `mapping.js`, `ui.js` | Hecho; opcional, solo Clásico |
| C9 sin cámara, aria-live ≤ 1/s, 44 px, menos movimiento | `pointerInput.js`, `ui.js`, `styles.css` | Hecho |
| C7 lecciones guiadas | `lessons.js`, `coach.js` | Hecho; 8 lecciones sin metrónomo, guía sobre el vídeo |
| C11 descanso | `expression.js` | Hecho; cada 12 min de juego |
| A8 amplificador de vibrato | `expression.js` | Hecho; ×1 = apagado |
| A9 salida Web MIDI | `midiOut.js` | Hecho; pide permiso al activarla |
| D1 protocolo de estudio | `docs/investigacion/ESTUDIO_USUARIOS.md` | Documento (sin ejecutar) |
| D2 regresión acústica | `tests/acoustic.test.mjs` y resto | Hecho |

Distribución (4 de diciembre): cámara, reiniciar y detener van en la cabecera;
«Sonido, notas y guías», «Respuesta y calibración» y «Lecciones guiadas» son
paneles plegables (`details.fold`, uno abierto a la vez) y el abierto pasa
justo debajo de la imagen. `src/layout.js` calcula la altura de la imagen (y de
las tarjetas, que la igualan) para que todo quepa sin desplazar la página; si
el panel no cabe ni con la imagen mínima (220 px), se desplaza por dentro.
«Biblioteca» y «Laboratorio creativo» son paneles ocultos que se abren con los
botones del pie. Al empezar todo está plegado; un clic fuera de un panel (salvo
en diálogos, botones del pie o el aviso de descanso) o Escape lo pliega.

Lecciones (4 de diciembre, rediseño): el panel es una lista de 8 tarjetas con
las estrellas conseguidas. Al elegir una, los paneles se pliegan y la guía
(`#coach`, `src/coach.js`) aparece sobre el vídeo (en el móvil, como hoja
inferior): presentación con consejos y «Escuchar» → práctica en la que cada
nota espera a que se sostenga afinada (±35 ¢ sobre la media de 1/6 s; barra
con olvido) → estrellas y hasta tres consejos. En el lienzo, flecha amarilla
desde la mano hacia la línea objetivo y anillo verde de progreso. «Escuchar»
toca con la voz derecha (`playDemo` en `main.js`; las manos no suenan mientras
tanto). Durante una lección con escala menor o pentatónica, la ayuda usa la
mayor de la misma tónica (`tuneScale`). Progreso en
`theremin-web:lessons:v1`, aparte de los ajustes.

Glissando (4 de diciembre): con escala y ayuda < 100 %, `ScaleTuner` detecta
un deslizamiento intencionado (el centro de 1/6 s recorre más de 0,2 st en
0,4 s sin parada reciente) y aparta la ayuda del todo (30 ms); al parar vuelve
(80 ms). Antes, con Mayor al 50 % (la configuración inicial), un glissando lento
se «aparcaba» en cada nota y corría hasta 7× hasta la siguiente. Parámetros en
`SCALE_TUNE` (`glideWindow`, `glideDistance`, `calmSpeed`, `calmTime`,
`glideFade`, `glideReturn`); tests en `tests/scale.test.mjs`.

Idioma (4 de diciembre): español por defecto; botón «English» en la cabecera y
en la pantalla de inicio. `src/i18n.js` traduce con un diccionario inglés
(`src/i18n-en.js`) cuya clave es el texto español exacto: los textos fijos del
HTML (texto, `title`, `aria-label`) se traducen recorriendo el DOM y se
restauran al volver al español; los dinámicos usan `t()` (en `main.js`, `tr()`,
porque allí `t` es el tiempo del fotograma) o `tx(el, …)`, que además los
vuelve a traducir al cambiar. Al cambiar de idioma cambia la notación (C D E
en inglés). Se guarda en `theremin-web:lang:v1`; `?lang=en|es` lo fuerza.
Los documentos tienen versión `-en.html` con las mismas secciones y un botón
🌐 al otro idioma; `docs.js` adapta sus textos al `lang` de la página.
**Al añadir o cambiar un texto español hay que añadir su traducción:**
`tests/i18n.test.mjs` falla si falta alguna o si cambian sus `{parámetros}`, y
`tests/docs.test.mjs` exige las mismas secciones en ambos idiomas.

Corregido de paso: la «Referencia» y «Congelar nota» compartían `state.drone`
(activar una apagaba la otra); ahora la referencia usa `state.reference`. Las
guías de volumen de Clásico se dibujaban en el lado de la mano de tono.

Pendiente de prueba con cámara real: delegado GPU, predicción y latencia
constante (por eso van desactivados), umbral del puño con distintas manos y
el temblor medido en tres condiciones de luz (objetivo ≤ 2 ¢).

## Estructura

```text
THEREMIN3/
├── index.html
├── styles.css
├── README.md
├── HANDOFF.md
├── .gitignore
├── docs/
│   ├── manual.html
│   ├── historia.html
│   ├── especificaciones.html
│   ├── docs.css
│   └── docs.js
└── src/
    ├── main.js
    ├── handTracking.js
    ├── mapping.js
    ├── pitchTrajectory.js
    ├── oneEuro.js
    ├── scale.js
    ├── thereminVoice.js
    ├── audioEngine.js
    ├── recorder.js
    ├── ui.js
    └── config.js
```

## Flujo de ejecución

1. El usuario pulsa `EMPEZAR`.
2. `main.js` crea `AudioEngine`, reanuda el `AudioContext`, crea voces y carga `HandTracking`.
3. `handTracking.js` carga MediaPipe, WASM y el modelo de manos desde el propio sitio (`vendor/`, `assets/`).
4. El modelo se ejecuta con delegado CPU (GPU con respaldo: mejora A4 del plan).
5. La webcam se procesa mediante `requestVideoFrameCallback` si existe y, si no, con `requestAnimationFrame`.
6. Las manos mantienen roles por asociación temporal; X sólo sirve para identidad, nunca para el tono.
7. `HandMapper` aplica One Euro a posición y apertura.
8. La altura se convierte en frecuencia logarítmica y la pinza pulgar–índice en amplitud.
9. `ScaleTuner` puede atraer suavemente el tono a una escala al detenerse.
10. `ThereminVoice` programa una trayectoria exponencial continua entre frames,
    interpola el perfil espectral y aplica saturación, formantes, vibrato según
    preset y VCA.
11. `AudioEngine` suma las voces, selecciona directo/Cabinet, añade hall y eco,
    limita sólo los picos accidentales y envía audio a altavoces y grabación.

## Funciones actuales

- Modo Dúo: cada mano controla una voz independiente.
- Modo Clásico por defecto, con una sola mano (sonido Theremin cálido).
- Extensión inicial: Sol3–Sol5 (Primeros pasos); Rockmore estable: Do2–Do7.
- Rangos: izquierda C2–C4; derecha C4–C6.
- Escalas: Libre, Cromática, Pentatónica, Mayor y menor.
- Tónica seleccionable.
- Presets RCA/Rockmore, Cabinet 1929 y Ciencia ficción moderna.
- Reverb ajustable.
- Grabación sólo del audio sintetizado, nunca de la webcam.
- Exportación WebM/Opus y conversión opcional a WAV.
- Web Share API cuando está disponible.
- Interfaz y documentación en español (por defecto) o inglés.

## Decisiones técnicas

La asignación de manos se hace por posición y no por `handedness` de MediaPipe para evitar diferencias entre cámaras y espejado. Si hay dos manos, se ordenan por `palm.x` para no perder una aunque estén en la misma mitad del encuadre.

El tono es logarítmico en octavas, se controla exclusivamente mediante Y y en
Libre nunca pasa por MIDI ni por redondeo. `AudioParam` interpola cada tramo a
frecuencia de audio. El volumen usa distancia pulgar–índice normalizada por la
escala de la mano.

Grafo de cada voz RCA:

```text
AudioWorklet aditivo (respaldo: 7 × PeriodicWave con igual RMS + crossfade lineal)
→ mezcla → WaveShaper asimétrico 2x → DC blocker
→ formantes → paso bajo dependiente del registro → VCA → bus
```

Grafo global:

```text
sumBus → directo ───────────────────────────┐
       → Cabinet 1929 modelado ─────────────┤
                                            ↓
                                       effectsBus
                         ├── dry ───────────┤
                         ├── hall ──────────┤→ limiter → master
                         └── echo feedback ─┘              ├── altavoces
                                                          └── grabación
```

## Riesgos y revisiones pendientes

1. Probar en Vercel que cámara, modelo, audio y grabación funcionan con HTTPS.
2. Comprobar en consola errores de CORS, red, WASM o descarga del modelo.
3. La latencia extremo a extremo todavía no se mide objetivamente con cámara y
   loopback de audio.
4. La conversión WebM/Opus a WAV puede variar en Firefox y Safari.
5. El Cabinet 1929 es un modelo DSP; para máxima fidelidad falta una IR medida
   de un RCA Loudspeaker 106 real.
6. Do1 puede no reproducirse como fundamental en altavoces pequeños; no debe
   compensarse con subgrave artificial.

## Mejoras recomendadas

### Prioridad alta

- Probar el despliegue público en Chrome, Edge, Firefox y Safari.
- Medir latencia cámara→audio, FPS y consumo de CPU/GPU con hardware real.
- Medir o licenciar una IR de RCA 106.

### Prioridad media

- Captura de referencia acústica y comparación espectral automatizada.
- Pruebas OfflineAudioContext de barridos con jitter y dropouts simulados.

### Prioridad baja

- Presets de sonido.
- Visualizador de espectro u osciloscopio.
- Releases GitHub con tags como `v3.0.0`.

## Ejecutar localmente

```powershell
cd C:\CLAUDE\THEREMIN3
python -m http.server 8000
```

Abrir `http://localhost:8000`. No abrir `index.html` directamente con `file://`.

## Actualizar producción

```powershell
cd C:\CLAUDE\THEREMIN3
git status
git add .
git commit -m "Describe the change"
git push origin main
```

Vercel debe desplegar automáticamente los nuevos commits de `main` si el proyecto sigue conectado al repositorio.

## Instrucción para el siguiente modelo

No rehacer el proyecto desde cero. THEREMIN3 es la versión híbrida de THEREMIN y THEREMIN2. Antes de modificar audio o tracking, revisar `src/audioEngine.js`, `src/thereminVoice.js`, `src/handTracking.js` y `src/main.js`, y conservar las decisiones descritas en este documento.
