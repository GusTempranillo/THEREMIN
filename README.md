# Theremin Web 3 🎵 — visión por computador + Web Audio

Un **theremin virtual** que se toca con las manos en el aire. La webcam detecta
ambas manos en tiempo real (MediaPipe Tasks Vision); la **posición vertical** de
cada mano controla el **tono** y la **apertura de la pinza pulgar–índice**
controla el **volumen**. El sonido se sintetiza con la **Web Audio API** nativa,
buscando un timbre cálido y expresivo cercano a un theremin analógico.

- 🎥 **Vídeo 100% on-device.** Nunca se sube nada a ningún servidor.
- 🎚️ **Tono logarítmico continuo**: cada frame de cámara se interpola a
  frecuencia de audio, sin sample-and-hold ni peldaños en escala Libre.
- 🎯 **Ayuda de afinación graduable (0–100 %):** con una escala elegida, al
  detener la mano el centro del tono se desliza hacia la nota más cercana; el
  vibrato se conserva y los glissandi nunca se vuelven escalera: si te deslizas
  a propósito, la ayuda se aparta del todo y suena como en Libre. 100 % equivale
  a tocar solo notas de la escala.
- 🎼 **Tono de referencia** opcional (tónica o tónica + quinta) para afinar de
  oído; se puede incluir o no en la grabación.
- 🔊 **Cinco perfiles DSP:** RCA, Rockmore de concierto, RCA con Cabinet 1929,
  Ciencia ficción moderna y Órbita prismática.
- 🎙️ **Grabación SOLO audio** (WebM/Opus + descarga opcional en WAV).
- 🌌 **Hall amortiguada, eco y limitador de último recurso** con headroom.
- 🌑 Interfaz minimalista en modo oscuro.
- 🎛️ **Calibración por intérprete**, cámaras intercambiables y preferencias
  persistentes exclusivamente en `localStorage`.
- 🧪 **Entrenamiento y laboratorio creativo:** cents, estabilidad, vibrato,
  morph XY, drone y grabación/reproducción de gestos.
- 📚 **Biblioteca interactiva integrada:** manual de usuario, historia documentada
  y especificación técnica con buscador, índices internos, cronología, laboratorios
  y enlaces a fuentes.
- 🌐 **Español e inglés:** todo en español por defecto; el botón **English** de la
  cabecera (y de la pantalla de inicio) pasa toda la web al inglés —aplicación,
  guía de lecciones, avisos, rótulos del vídeo y los tres documentos— y
  **Español** la devuelve. La elección se recuerda; `?lang=en` abre en inglés.

## Cómo funciona (controles)

| Acción | Efecto |
| --- | --- |
| Dúo: subir / bajar una mano | Cambia el **tono** (arriba = agudo) |
| Clásico: subir / bajar la mano derecha | Recorre el **tono continuo** (arriba = agudo) |
| Abrir / cerrar pinza pulgar–índice | Cambia el **volumen** |
| Mano **derecha** | Rango **agudo** (C4–C6) |
| Mano **izquierda** | Rango **grave** (C2–C4) |

- **Configuración inicial para principiantes** (también la de «Restablecer
  ajustes»): Clásico con una sola mano, sonido «Theremin cálido», dos octavas
  (Sol3–Sol5), Do mayor con ayuda de afinación al 50 % y las notas sobre el
  vídeo. Todo lo que se cambia se guarda en el navegador y se mantiene al
  volver a abrir la web.
- **Modo Dúo**: cada mano es una voz independiente (tono + volumen).
- **Modo Clásico** (por defecto): una sola voz. Mano derecha = tono vertical;
  mano izquierda = volumen según su altura (con «Theremin cálido» basta la
  derecha: suena a volumen cómodo y el puño la calla). Arriba siempre es agudo y abajo
  grave; opcionalmente, la **antena virtual** pone el tono en horizontal
  (distancia a una varilla dibujada junto al borde, como el theremin físico).
- **Puño = silencio**: cerrar el puño de la mano de volumen corta el sonido al
  instante (staccato). Se puede desactivar.
- **Sin cámara**: «Tocar sin cámara» permite tocar con ratón, pantalla táctil o
  teclado (↑/↓ semitono, Mayús + ↑/↓ octava, Espacio para sonar).
- **Escala**: Libre · Cromática · Pentatónica · **Mayor** (por defecto) · menor,
  con **tónica** seleccionable (Do por defecto).
- **Sonido**:
  - **Theremin cálido · recomendado** (por defecto): voz Rockmore con altavoz
    de época, sala discreta y vibrato humano suave que se retira si la mano ya
    hace vibrato; se toca con una sola mano.
  - **Ciencia ficción moderna**: pulso brillante, vibrato retardado,
    hall y eco espacial.
  - **Theremin clásico de concierto — Rockmore**: perfil vocal,
    cabinet de época, vibrato exclusivamente manual y sala discreta sin eco.
  - **Clásico — RCA/Rockmore**: banco de ondas interpoladas por registro;
    pulso tipo RCA con grave rico, medio vocal y agudo más puro; controles
    **Brillo** y **Forma** como en un Etherwave.
    No añade vibrato automático.
  - **Heterodina — osciladores acoplados:** modelo físico del batido de dos
    osciladores débilmente acoplados (ecuación de Adler, solución cerrada):
    graves «zumbones» y agudos casi puros, con Brillo y Forma.
  - **RCA + Cabinet 1929:** la misma voz mediante un modelo de amplificador,
    altavoz electrodinámico y caja. Es una aproximación DSP hasta disponer de
    una respuesta al impulso medida de un RCA 106 real.
  - **Órbita prismática:** perfil experimental con espectro hueco, quinta y
    octava flotantes, modulación tímbrica lenta y eco musical. Permanece
    afinable y sensible a la dinámica de las manos.

### Respuesta y calibración (perfiles de ejecución)

El modo Clásico ofrece perfiles de ejecución independientes del timbre:

- **Primeros pasos** (por defecto): Sol3–Sol5, dos octavas con Do4 y Do5 lejos
  de los bordes de la imagen, 30 ms de inercia y 40 ms de volumen.
- **Concierto completo:** Do1–Do7, seis octavas medidas en el RCA
  modificado de Clara Rockmore después de su restauración. Incluye los extremos
  medibles; Do2–Do7 sigue siendo el tramo de concierto más estable.
- **RCA 1929:** Si2–Fa6, aproximadamente 3,5 octavas, 14 ms de inercia de tono
  y 55 ms de respuesta de volumen. El límite
  superior sigue la especificación RCA de aproximadamente 1400 Hz; el inferior
  se deriva de la extensión documentada.
- **Rockmore estable:** Do2–Do7, cinco octavas utilizables, 10 ms de inercia y
  18 ms de volumen para permitir articulación rápida.
- **Webcam cómoda:** Do3–Do6, tres octavas y más suavizado.
- **Personalizado:** frecuencias mínima/máxima y tiempos de respuesta
  configurables. La extensión puede aumentarse o reducirse en pasos
  de media octava mediante deslizador o botones −/+; el límite superior se
  recalcula conservando la frecuencia mínima. El panel muestra notas, octavas
  reales y valida el rango.

La interpolación que une fotogramas no se puede desactivar: garantiza la
continuidad. El control **Inercia** sólo añade portamento expresivo por encima
del mínimo adaptativo necesario para cubrir la cadencia real de la cámara.

Do1 (32,7 Hz) puede no reproducirse como fundamental en altavoces de portátil o
móvil. El modo **Altavoces pequeños** (Configuración) añade armónicos a las
fundamentales por debajo de ~150 Hz (el oído reconstruye la fundamental) y
atenúa con suavidad medios y agudos: la diferencia de sonoridad ponderada A
entre Do3 y Do5 baja de 8–9 dB a 4–5 dB.

### Ayudas para aprender (retirables)

- **Afinador** en cada tarjeta (nota, aguja y cents con símbolo ✓/♭/♯).
- **Ayuda de afinación** 0–100 % con escala (corrige el centro de la nota sin
  tocar el vibrato).
- **Guías** sobre el vídeo (deslizador 0–100 %): rejilla con el nombre de las
  notas de la escala (en Libre, solo la tónica), zona de juego calibrada y
  **estela del tono** de los últimos 4 s: verde y gruesa si está afinada,
  ámbar si está cerca, roja y fina si no. Se juzga la media de un ciclo de
  vibrato, así que el vibrato no se pinta como error. Dos selectores eligen
  las líneas (notas de la escala, solo los Do, todas o ninguna) y sus rótulos
  (nombres de nota o un teclado de piano alineado con las notas).
- **Notación** (interruptor junto a la tónica): **Do Re Mi** o **C D E** en
  toda la app: tarjetas, afinador, tónica, perfiles, lecciones y vídeo.
- **Mano perdida**: si la mano sale por un borde, fundido rápido; si el
  detector la pierde en el centro, la nota se mantiene hasta ~380 ms con
  fundido suave. Un círculo marca dónde se vio por última vez.
- **Lecciones guiadas** (progresión de Moog, 8): tu primera nota, sube y baja,
  Do-Mi-Sol, la escala de Do, saltos limpios, «Estrellita», «Himno de la
  alegría» y vibrato. La guía aparece sobre el vídeo: qué nota buscar, una
  flecha junto a la mano (subir o bajar), un anillo que se llena al sostenerla
  afinada (±35 ¢) y consejos. Sin metrónomo: cada nota espera. «Escuchar» toca
  la melodía; al final, de una a tres estrellas y consejos concretos. Las
  estrellas se guardan aparte y «Restablecer ajustes» no las borra.
- **Recordatorio de descanso** cada 12 min de juego (no de sesión).
- **Referencia**: tónica (y quinta) de fondo para afinar de oído; opcionalmente
  se incluye en la grabación.
Los extremos medibles del instrumento real podían derivar, por eso el panel
mantiene también el perfil Rockmore estable de cinco octavas.

## Probar en local

La webcam requiere un **contexto seguro**. `localhost` cuenta como seguro, así
que basta con servir la carpeta por HTTP:

```bash
# Recomendado — Node (sin dependencias; envía las cabeceras de caché de Vercel)
npm run serve

# Alternativa — Python 3
python -m http.server 8000
```

> Con `python -m http.server`, el navegador puede seguir usando módulos antiguos
> después de actualizar los archivos y la app no arranca (los botones no
> responden). Recarga con **Ctrl+Mayús+R** o usa `npm run serve`.

Luego abre **http://localhost:8000**, pulsa **EMPEZAR** y concede el permiso de
cámara. Verás el vídeo espejado con el overlay de landmarks y oirás las voces.

> ⚠️ Abrir el `index.html` con doble clic (`file://`) **no** funciona: los módulos
> ES y `getUserMedia` necesitan servirse por `http://localhost` o `https://`.

## Documentación interactiva

El botón **Biblioteca** del pie abre tres accesos que se abren en una
pestaña nueva para no interrumpir la sesión de cámara/audio:

- [`docs/manual.html`](docs/manual.html): preparación, controles, calibración,
  técnica, práctica, experimentación, grabación y diagnóstico.
- [`docs/historia.html`](docs/historia.html): cronología filtrable desde Termen y
  RCA hasta la era digital y el salto conceptual a Theremin Web, con fuentes.
- [`docs/especificaciones.html`](docs/especificaciones.html): arquitectura,
  tracking, ecuaciones, DSP, registros, equivalencias, efectos, privacidad,
  fallbacks y límites conocidos.

Cada documento tiene su versión inglesa (`docs/manual-en.html`,
`docs/historia-en.html`, `docs/especificaciones-en.html`), enlazada desde el botón
🌐 de su cabecera; la Biblioteca abre la del idioma activo.

Las tres páginas funcionan sin JavaScript para lectura y enlaces. `docs.js`
añade búsqueda local, progreso, navegación activa, filtros, pestañas y pequeños
laboratorios. No cargan fuentes, imágenes ni scripts de terceros.

## Stack

- **HTML5 + CSS3 + JavaScript Vanilla** con módulos ES. Sin frameworks, sin
  bundler, sin paso de build.
- **Visión:** [`@mediapipe/tasks-vision`](https://www.npmjs.com/package/@mediapipe/tasks-vision)
  `0.10.35` (clase `HandLandmarker`), servido desde el propio sitio
  (`vendor/mediapipe/`) con la versión fijada. El modelo `hand_landmarker.task`
  (float16) está en `assets/`.
- **Audio:** Web Audio API nativa; el grafo DSP se construye a mano (sin Tone.js).
- **Sin `node_modules`** para desplegar: todo se sirve como archivos estáticos.

### Estructura

```
/
├── index.html
├── styles.css
├── README.md
├── docs/
│   ├── manual.html            (+ manual-en.html)
│   ├── historia.html          (+ historia-en.html)
│   ├── especificaciones.html  (+ especificaciones-en.html)
│   ├── docs.css
│   └── docs.js
└── src/
    ├── config.js        # constantes ajustables (el "tacto" del instrumento)
    ├── main.js          # orquesta todo
    ├── handTracking.js  # HandLandmarker + bucle de detección
    ├── oneEuro.js       # filtro One Euro (suavizado de entrada)
    ├── mapping.js       # landmarks → frecuencia (log) y volumen (pinza)
    ├── pitchTrajectory.js # rampas audio-rate entre frames de cámara
    ├── scale.js         # escalas + ayuda de afinación graduable
    ├── thereminVoice.js # wavetables por registro, vibrato y VCA
    ├── theremin-worklet.js # fuente aditiva AudioWorklet band-limited
    ├── audioEngine.js   # mezcla, Cabinet 1929, hall, eco y salida
    ├── settings.js      # preferencias y calibración local
    ├── recorder.js      # grabación de audio + export WAV
    ├── i18n.js          # idioma de la interfaz (t(), cambio en vivo)
    ├── i18n-en.js       # diccionario inglés (clave = texto español)
    └── ui.js            # overlay, lecturas, barras, controles
```

## Qué aporta THEREMIN3

THEREMIN3 combina la interfaz y las funciones musicales de THEREMIN2 con el
motor DSP y la robustez de tracking de la primera versión:

- MediaPipe en CPU, la ruta más compatible (GPU con respaldo, planificado);
- timestamps monotónicos y detección sincronizada con frames de vídeo;
- interpolación exponencial por `AudioParam`, lineal en octavas/cents, que
  cubre adaptativamente el intervalo de cada frame;
- asignación por posición en pantalla, independiente de la interpretación de
  handedness de cada cámara;
- siete wavetables RCA/Rockmore (Do1–Do7) con la misma energía y crossfade lineal por registro;
- fuente Sci-Fi band-limited y saturación asimétrica sobremuestreada;
- Cabinet 1929 modelado como etapa de salida independiente;
- carga opcional de una IR de cabinet medida por el usuario;
- vibrato en cents, filtros formantes, hall, eco y limitador de seguridad;
- modo Dúo, modo Clásico, escalas, afinación suave y grabación sólo de audio.

## Calibración y sesión

La calibración guiada muestra un pictograma por paso y da 3 s de cuenta
atrás. Primero mide **2 s con la mano quieta**: con ese temblor (cámara, luz y
pulso juntos) elige el suavizado que deja la nota sostenida en ≤ 2 ¢ con el
menor retardo, y avisa si falta luz, si la mano se pierde o si la cámara va a
menos de 24 fps. Durante la sesión aparecen avisos de pocos fps, detección
intermitente o poca luz.

El asistente captura durante 340 ms y usa la mediana de cada pose: grave/agudo
con la mano derecha y silencio/forte con la izquierda. Para rangos amplios
exige un recorrido vertical suficiente, evitando comprimir seis octavas en unos
pocos píxeles. Los límites espaciales se guardan localmente. La cabecera permite
cambiar de cámara, detener y reiniciar liberando stream, landmarker,
osciladores, grabador y `AudioContext`. La asociación temporal de palmas reduce
el intercambio de roles cuando las manos se cruzan.

## Herramientas creativas y pedagógicas

- Afinador siempre visible en cada mano: nota, aguja y desviación en cents (♭/♯/✓).
- Entrenamiento: desviación en cents, estabilidad y frecuencia de vibrato.
- Laboratorio XY: morph continuo hacia Órbita prismática y apertura de espacio.
- Drone: congela la frecuencia conservando la articulación de volumen.
- Gestos: captura pitch/volumen/preset a 30 Hz, reproduce y exporta JSON.
- Cabinet: toggle independiente y carga de archivos IR de audio.

## Opciones experimentales y MIDI

En Configuración → Experimental (todas desactivadas por defecto):

- **Detección por GPU**: prueba el delegado GPU con 6 s de límite y vuelve a
  CPU si no responde (se aplica al reiniciar la sesión).
- **Predicción de 1 fotograma**: adelanta el tono según la velocidad de la
  mano, nunca más que el último paso y nada al frenar.
- **Latencia constante**: cada fotograma suena en su marca de tiempo + un
  retardo fijo (p90 de llegada): algo más de latencia media, sin altibajos.
- **Amplificar vibrato ×1–×3**: escala solo la oscilación de 4–8 Hz de la mano.

**Salida MIDI** (panel «Sonido, notas y guías», columna «Grabar y MIDI»): nota más cercana + pitch bend ±12 semitonos +
expresión (CC 11) hacia cualquier sintetizador o DAW; el navegador pide permiso.

## Verificación

```bash
npm run check
npm test
```

El `AudioWorklet` es la ruta preferida; si el navegador no puede cargarlo, el
motor vuelve automáticamente al banco de `OscillatorNode`.

La configuración local de Claude está excluida mediante `.gitignore` y no debe
subirse al repositorio.

Los valores de síntesis y de "tacto" (vibrato, glide, umbrales de la escala,
parámetros del One Euro, etc.) están centralizados en
[`src/config.js`](src/config.js) para afinarlos a oído sin tocar la lógica.

## Desplegar en Vercel

La app es **100% estática** y ya incluye `vercel.json`. HTTPS es obligatorio
para `getUserMedia` y Vercel lo proporciona automáticamente.

1. Sube este repositorio a GitHub.
2. Conecta el repositorio en Vercel con **Framework preset: Other/None** y sin
   comando de build.
3. Cada `git push origin main` desplegará automáticamente
   `https://theremin-web.vercel.app/` si la integración sigue activa.

> No hay paso de build ni variables de entorno. Cualquier hosting de estáticos con
> HTTPS (GitHub Pages, Netlify, Vercel) sirve igual.

## Referencias históricas

- [RCA Theremin Service Notes (1929)](https://www.rcatheremin.com/servicenotes.php)
- [Biografía oficial de Clara Rockmore](https://nadiareisenberg-clararockmore.org/clara-rockmore-biography/)
- [Informe técnico del RCA de Clara Rockmore](https://www.rcatheremin.com/documents/Clara_RCA_Report.pdf)
- [Formas de onda y evolución tímbrica del RCA](https://www.rcatheremin.com/tone.php)

## Privacidad

🔒 **El vídeo se procesa en tu dispositivo y nunca se sube a ningún servidor.**
La detección de manos corre localmente en el navegador (WASM). La grabación
captura **únicamente el audio sintetizado**: nunca se graba ni la webcam ni el
vídeo.

## Compatibilidad

- Navegadores modernos con WebGL/WASM y Web Audio (Chrome, Edge, Firefox,
  Safari recientes). MediaPipe se ejecuta en CPU.
- La grabación usa `MediaRecorder`; si el navegador no soporta un códec de audio
  adecuado, el botón de grabar se desactiva con un mensaje.
- En móvil, si el navegador soporta la **Web Share API** para archivos, aparece
  un botón **Compartir** junto a la descarga.

## Autor

Creado por **Gustavo Pérez Tempranillo**.
