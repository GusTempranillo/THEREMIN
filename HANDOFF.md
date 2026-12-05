# Handoff — THEREMIN

## Objetivo

Continuar el desarrollo de `C:\CLAUDE\THEREMIN` (antes `THEREMIN3`), una aplicación web estática que convierte el movimiento de las manos detectadas por webcam en un theremin de dos voces mediante MediaPipe Tasks Vision y Web Audio API.

El siguiente modelo debe revisar primero el código real de `src/` y conservar la separación entre tracking, mapeo, audio, grabación y UI.

## Estado actual

**Resumen (5 de diciembre de 2026).** La base es la versión del 3 de
diciembre (`e89bdcc`; vuelta atrás en `5fec24c`), porque los cambios de sonido
y detección posteriores empeoraban el instrumento en el equipo de Gustavo. Sobre
ella se han recuperado, uno a uno y sin tocar el sonido ni la detección:
paneles plegables, lecciones guiadas (11), glissandi y lecciones a dos manos,
paneles «Manos · Notas · Sonido», notación Do/C, inglés y teclados en los
laterales (detalle más abajo). Se quitó el «Laboratorio creativo». Se probó un
timbre nuevo y se revirtió (ver «Timbre "Theremin clásico" (revertido)»). Tests:
38 pasan con `npm test`; `npm run check` sin errores.

Forma de trabajo acordada con Gustavo:

1. Un cambio cada vez: él lo prueba en local, hace git y lo sube él mismo.
   Nada de push, ramas ni producción desde el asistente.
2. Los archivos se entregan solo en `C:\CLAUDE\THEREMIN`, con finales de línea
   CRLF, como el resto del proyecto.
3. No tocar el sonido ni la detección salvo que lo pida expresamente. Si lo
   pide: como opción nueva (un timbre o una casilla), sin cambiar lo que ya
   existe, y con un test que demuestre que lo demás suena igual.
4. Respuestas en español, directas y en pasos numerados.

- Funciona localmente en `http://localhost:8000`.
- Está publicado en GitHub en `GusTempranillo/THEREMIN`, rama `main`.
- Está desplegado en Vercel; la URL inicial fue `https://theremin-web.vercel.app/`.
- Debe probarse todavía exhaustivamente en la URL HTTPS pública con webcam, MediaPipe, audio y grabación.
- No hay backend ni build: es HTML, CSS y JavaScript vanilla estático.

### Motor de sonido actualizado

- El arranque de fábrica es `Dúo` + `Mayor` + `Ciencia ficción moderna`.
  El selector conserva
  Do2–Do7 como rango Rockmore estable de cinco octavas.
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
- El rango de notas (panel `Notas`, solo Clásico) separa timbre de extensión y tacto:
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
- Entrenamiento de cents/estabilidad/vibrato.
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

### Paneles plegables (4 de diciembre de 2026)

Tras volver a la versión del 3 de diciembre (los cambios de sonido y detección
de esa conversación empeoraban el instrumento en el equipo de Gustavo), se
recuperan uno a uno solo los cambios que no tocan el sonido ni la detección.
Primero, la distribución: los ajustes son paneles plegables (`details.fold`, uno abierto a la vez) y el abierto pasa
justo debajo de la imagen. «Lecciones guiadas» y «Biblioteca» están ocultos
y se abren con los botones del pie («Laboratorio creativo» se quitó: ver abajo). `src/layout.js` calcula la altura de la
imagen (y de las tarjetas de las manos, que la igualan) para que todo quepa
sin desplazar la página en pantallas de 900 px o más; si el panel no cabe ni
con la imagen mínima (220 px), se desplaza por dentro. Al empezar todo está
plegado; un clic fuera o Escape lo pliega. Tests en `tests/layout.test.mjs`.

Lecciones guiadas (mismo día): botón «Lecciones guiadas» en el pie, que abre
la lista de 11 lecciones con las estrellas conseguidas (`theremin-web:lessons:v1`).
Al elegir una, la guía (`#coach`, `src/coach.js`) ocupa el sitio de las tarjetas
de las manos, junto al vídeo, para no tapar ninguna mano (`.stage.coaching`):
presentación con consejos y «Escuchar» → práctica nota a nota (avanza cuando se
sostiene afinada ±35 ¢ sobre la media de 1/6 s) → estrellas y consejos. En el
lienzo, línea verde de la nota objetivo en el lado de la mano derecha, flecha
amarilla desde la mano y anillo de progreso (`ui.drawLessonTarget`). **No
cambian ningún ajuste ni el sonido:** leen la frecuencia que suena con la mano
derecha y su volumen (`lessonAmplitude` en `main.js`, solo se apunta); si la
escala no tiene las notas (pentatónica, menor), la presentación lo avisa sin
cambiarla. «Escuchar» toca las notas con la voz derecha y el sonido elegido,
y mientras tanto las manos no suenan (`state.demoPlaying`). Los textos dicen
cómo callar según el modo: Dúo, juntando pulgar e índice; Clásico, bajando la
mano izquierda (`pick()` en `lessons.js`). Tests en `tests/lessons.test.mjs`.
Teclado en la guía: ← → pasan de un botón a otro (Empezar ↔ Escuchar, etc.;
el elegido lleva un borde amarillo) y Espacio lo pulsa; si el foco está en otro
control de la página, ese control sigue funcionando como siempre.

Glissandi (lecciones 9–11: «La sirena», «Portamento» y «Aterrizaje»): llevan `glide: { min, max }` y usan `GlideLesson` (`createLesson()`
elige la clase). La primera nota se busca como siempre; a cada siguiente hay
que llegar deslizando desde la anterior: sin callar más de 0,2 s, sin volver
atrás más de 60 ¢, sin pasarse de golpe más de un semitono y tardando entre
`min` y `max` s. Si falla, la guía dice por qué y pide volver a la nota de
salida (línea llena en ella, destino discontinuo); tras 3 fallos en el mismo
glissando se acepta como salga. Durante el glissando la barra muestra lo
recorrido. Estrellas: 3 sin fallos ni saltos; 2 con como mucho un fallo por
glissando. Si no caben en la tónica sin tocar el borde (Dúo, C4–C6), empiezan
en otra nota de su escala mayor. «Escuchar» desliza de verdad: `playDemo`
recibe `[{ midi, hold, slide }]` y manda pasos cada 30 ms a la voz derecha,
como haría la mano (sin tocar el motor de sonido).

Sin lecciones repetidas: se quitaron «Do, Mi, Sol» y el «Himno de la alegría»
(pasos y escalones que ya practican «Sube y baja» y «La escala») y «Ciencia
ficción» (otro glissando de octava); un test comprueba que no haya dos iguales.

Dos manos (lecciones 6 y 7, con `mode`: si el instrumento está en el otro modo,
la guía lo avisa y ofrece un botón «Cambiar a modo…», que pulsa el selector de
modo; nunca cambia solo). «Mano de volumen» (Clásico, `VolumeLesson`): la
derecha sostiene la nota (±60 ¢, medida aunque esté en silencio) y la izquierda
hace 3 «respiraciones»: desde silencio (< 0,12) por encima de 0,6 y de vuelta,
en ≥ 1 s (`SWELL`). «Dos voces» (Dúo, `DuoLesson`): acordes I–IV–V–I, una nota
por mano (`left` y `notes`, cada mano en su registro: `getBaseMidi` devuelve
`{ left, right }`); la barra solo se llena con las dos afinadas. En el lienzo,
línea azul para la izquierda y verde para la derecha. «Escuchar» toca las dos
voces a la vez o la respiración del volumen.

Sin «Laboratorio creativo» (a petición de Gustavo: no se entendía para qué
servía): se quitaron su panel, su botón del pie, sus controles (carácter X/Y,
congelar nota, grabar/reproducir/importar/exportar gestos) y sus menciones en
la documentación. En el motor quedan, sin uso, `setCreativeMorph` (a 0, su
valor por defecto; nunca se guardó) y `state.drone`/`recordGestureFrame` en la
ruta del sonido (siempre inactivos): no se tocaron para no cambiar el sonido.

Paneles reorganizados en «Manos · Notas · Sonido» (en ese orden) (antes «Sonido y notas» y
«Configuración interpretativa», que no se entendían). Sonido: timbre, sala,
altavoz; Avanzado: IR. Notas: escala, tónica, notación, afinador; rango de
notas, octavas y Avanzado (Hz) en un bloque `.classic-only`. Manos: modo con su
explicación; calibrar, suavidad del tono y rapidez del volumen en `.classic-only`.
En Dúo los `.classic-only` llevan `is-off` (gris, controles desactivados) y un
aviso `.duo-note`, porque Dúo usa registros fijos (`PITCH_RANGE`) y no aplica
rango, tiempos ni calibración. Cada panel muestra un resumen en su cabecera
(`updateContextualUi()` en `main.js`, que también rellena las explicaciones de
escala, timbre y modo). Grabar pasó a la cabecera (`#recHead`; el resultado en
el recuadro `#recResult`, con ✕) y «Restablecer ajustes» al pie, con
`confirm()`.

Notación latina/anglosajona: `setNotation()`/`noteNames()` en `src/scale.js`,
guardada en `theremin-web:notation:v1`. `noteText()` en `lessons.js` cambia las
marcas `{Do}` de los textos de las lecciones; al cambiarla se rehacen las
opciones de tónica y los textos del coach (`refreshTexts()`).

Inglés (botón 🌐 en la cabecera y en el inicio, o `?lang=en`): se recuperó el
sistema de la versión retirada, que no toca ni el sonido ni la detección.
`src/i18n.js` (`t()`, `tx()`, `num()`, `setLanguage()`, guardado en
`theremin-web:lang:v1`) y `src/i18n-en.js` (diccionario: clave = texto en
español). `translateDocument()` traduce los textos fijos del HTML y sus
atributos; el código traduce al escribir (`tr()` en `main.js`, `t()`/`tx()` en
`ui.js`). En las lecciones, `fmt()` y `noteText()` traducen la plantilla (y los
parámetros de texto: modo, mano, escala) antes de poner las notas; al cambiar
de idioma, `coach.refreshTexts()` lo repinta. Cambiar de idioma también pone la
notación habitual (C D E en inglés). `tests/i18n.test.mjs` falla si un texto
visible o un literal pasado a `t()`/`tr()`/`tx()`/`fmt()` no tiene traducción.
Documentos: `docs/manual-en.html`, `historia-en.html` y
`especificaciones-en.html`, con un enlace 🌐 al otro idioma; `docs.js` adapta
sus textos al `lang` de la página. En móvil, los botones de la cabecera ahora
bajan de fila en vez de salirse de la pantalla.

Teclados en los laterales (recuperados de la versión retirada, solo dibujo):
`src/keyboard.js` (`pianoKeys(geom)`, `midiToImageY()`) calcula las teclas con
el rango y la calibración de cada mapper (`mapperGeometry()` en `main.js`), así
que cada tecla queda a la altura a la que suena su nota. `ui.drawKeyboard()`
los pinta en el borde exterior (en Dúo, uno por mano; en Clásico, el de la
derecha) e ilumina la tecla que suena (`ui.playing`, desde `updateReadout`).
Casilla en Notas, guardada en `theremin-web:keyboards:v1` (activada por
defecto). Test: `tests/keyboard.test.mjs`.

### Timbre «Theremin clásico» (revertido, 4–5 de diciembre de 2026)

Gustavo pidió acercar el sonido al de un theremin auténtico a partir de la
investigación (`docs/investigacion/INFORME.md`; no está en la carpeta actual:
se recupera con `git show a5533db:docs/investigacion/INFORME.md`). Se añadió un
sexto timbre opcional, `classic`, sin tocar los demás. Era un pulso del 25 %
con todos sus armónicos y un paso bajo de 2 kHz sin los realces de 720/1450 Hz,
y se oscurecía al tocar suave. En la cadena completa medida en Chromium, Do4
daba H2 −3,6 dB y H3 −10,3 dB, frente a −11,2 y −26,5 del «RCA/Rockmore
clásico». **Gustavo lo oyó igual que el RCA/Rockmore clásico y pidió quitarlo**;
está revertido entero (archivos idénticos a los de antes). Si se vuelve a
tocar el sonido:

- Antes de valorar, recargar con Ctrl+F5 o en incógnito: el navegador puede
  seguir usando la copia antigua de `src/theremin-worklet.js`, que se carga
  con `audioWorklet.addModule`.
- Según la investigación, lo que más acerca al sonido real no es el timbre,
  sino dejar pasar el vibrato y el glissando de la mano. El filtro One Euro
  actual (`ONE_EURO` en `config.js`: minCutoff 1,1, beta 0,32) deja un vibrato
  de 6 Hz en un tercio (−11,5 dB) y tarda 236 ms en un semitono. Cambiarlo toca
  la respuesta de la mano (no el sintetizador). Con unos 18 fps en el equipo de
  Gustavo podría temblar más, así que, si lo pide, debe ser una casilla en
  «Manos», apagada por defecto.
- Otras ideas de la investigación, todas como opción: sala casi seca para los
  timbres históricos, graves audibles en altavoces de portátil y voz
  «heterodina».

## Estructura

```text
THEREMIN/
├── index.html, styles.css
├── README.md, HANDOFF.md, QA.md, LICENSE, package.json, vercel.json
├── docs/        manual, historia y especificaciones (+ versiones -en), docs.css, docs.js
├── scripts/     check.mjs (npm run check)
├── tests/       core, docs, i18n, keyboard, layout y lessons (.test.mjs)
└── src/
    ├── main.js              arranque, bucle por fotograma, controles
    ├── handTracking.js      MediaPipe (detección: no tocar)
    ├── mapping.js, oneEuro.js, pitchTrajectory.js   mano → tono/volumen
    ├── scale.js             escalas, «afina al parar», notación
    ├── audioEngine.js, thereminVoice.js, theremin-worklet.js   sonido (no tocar)
    ├── recorder.js, settings.js, config.js
    ├── ui.js, layout.js, keyboard.js     interfaz, paneles, teclados
    ├── lessons.js, coach.js              lecciones guiadas
    └── i18n.js, i18n-en.js               idioma
```

## Flujo de ejecución

1. El usuario pulsa `EMPEZAR`.
2. `main.js` crea `AudioEngine`, reanuda el `AudioContext`, crea voces y carga `HandTracking`.
3. `handTracking.js` carga MediaPipe, WASM y el modelo de manos desde CDN/Google Storage.
4. Se intenta GPU y se hace fallback a CPU si falla.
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
- Modo Dúo por defecto: cada mano controla su propia voz y volumen.
- Extensión inicial completa: Do1–Do7; Rockmore estable: Do2–Do7.
- Rangos: izquierda C2–C4; derecha C4–C6.
- Escalas: Libre, Cromática, Pentatónica, Mayor y menor.
- Tónica seleccionable.
- Presets RCA/Rockmore, Cabinet 1929 y Ciencia ficción moderna.
- Reverb ajustable.
- Grabación sólo del audio sintetizado, nunca de la webcam.
- Exportación WebM/Opus y conversión opcional a WAV.
- Web Share API cuando está disponible.

## Decisiones técnicas

La asignación de manos se hace por posición y no por `handedness` de MediaPipe para evitar diferencias entre cámaras y espejado. Si hay dos manos, se ordenan por `palm.x` para no perder una aunque estén en la misma mitad del encuadre.

El tono es logarítmico en octavas, se controla exclusivamente mediante Y y en
Libre nunca pasa por MIDI ni por redondeo. `AudioParam` interpola cada tramo a
frecuencia de audio. El volumen usa distancia pulgar–índice normalizada por la
escala de la mano.

Grafo de cada voz RCA:

```text
7 × PeriodicWave por registro + crossfade equal-power
→ mezcla → WaveShaper asimétrico 4x → DC blocker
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
cd C:\CLAUDE\THEREMIN
python -m http.server 8000
```

Pruebas: `npm test` y `npm run check` (no hay `npm start`).

Abrir `http://localhost:8000`. No abrir `index.html` directamente con `file://`.

## Actualizar producción

```powershell
cd C:\CLAUDE\THEREMIN
git status
git add -A
git commit -m "Describe the change"
git push origin main
```

Vercel debe desplegar automáticamente los nuevos commits de `main` si el proyecto sigue conectado al repositorio.

## Instrucción para el siguiente modelo

No rehacer el proyecto desde cero. Es la versión híbrida de THEREMIN y THEREMIN2 (la carpeta se llamó THEREMIN3), vuelta a la versión del 3 de diciembre de 2026 y con las mejoras de interfaz descritas arriba. Seguir la «Forma de trabajo acordada» de «Estado actual». Antes de modificar audio o tracking, revisar `src/audioEngine.js`, `src/thereminVoice.js`, `src/handTracking.js` y `src/main.js`, y conservar las decisiones descritas en este documento.
