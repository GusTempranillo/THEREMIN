# Theremin Web: análisis acústico y de control, estado del arte y plan de mejoras

**Autor del instrumento:** Gustavo Pérez Tempranillo · **Informe:** 3 de diciembre de 2026 · **Código analizado:** rama `main`, commit `e89bdcc` («Webcam comoda y sin Cabinet por defecto»).

**Índice:** 0. Resumen ejecutivo · 1. Alcance y método · 2. Cómo funciona nuestro theremin · 3. Resultados de laboratorio · 4. Cómo suenan los theremines físicos · 5. Theremines digitales y de código abierto · 6. Literatura científica · 7. Interfaz, aprendizaje y accesibilidad · 8. Comparativa · 9. Plan exhaustivo de mejoras · 10. Aportaciones · 11. Limitaciones · 12. Fuentes · Apéndice A. Cómo repetir las medidas

## 0. Resumen ejecutivo

**Qué se ha hecho.** Se ha medido el theremin ejecutando su propio código fuera del navegador (filtros, mapeo, escala y el AudioWorklet de síntesis), se ha medido el temblor real del modelo de manos de MediaPipe con el mismo archivo que usa la web, y se ha revisado el estado del arte en cuatro frentes: theremines físicos, theremines digitales y de código abierto (17 repositorios leídos), literatura científica (≈50 referencias) e interfaz y aprendizaje.

**Los 6 hallazgos principales**

1. **El filtro de suavizado se come la expresión.** Un vibrato de la mano a 6 Hz sale atenuado −11,5 dB (se oye un tercio) y un salto de semitono tarda 236 ms en llegar al 90 %. Es un problema de ajuste: con otros tres números (`1,0 / 40 / 3`) el vibrato pasa con −5 dB, el salto baja a 68 ms y el temblor en reposo **no empeora** (0,32 frente a 0,48 cents con el ruido real medido de MediaPipe).
2. **La latencia total estimada hoy (≈320–340 ms) supera los 240 ms** a partir de los cuales la literatura mide una caída clara de la precisión al tocar instrumentos sin contacto. Con el filtro reajustado baja a ≈150–175 ms, y con GPU, 60 fps y un Worker a ≈105–130 ms.
3. **«Afina al parar» es una idea original, pero convierte en escalera cualquier glissando más lento de ~9 semitonos/s** (con 3 octavas en pantalla) y corrige en 17–33 ms, tan rápido que se oye como un salto de nota.
4. **El audio está muy bien construido** (aliasing por debajo de −60 dB, AudioWorklet, cambios de perfil por fundido sin destruir nodos), mejor que cualquier theremin web revisado, **pero el timbre es demasiado senoidal**: en Do4 el segundo armónico está 8 dB por debajo de un modelo de RCA y desde Do5 la voz es casi un seno.
5. **En altavoces de portátil los graves casi desaparecen** porque el espectro grave es casi solo fundamental; y el motor de respaldo tiene un bache de volumen de +3,8 dB entre registros por un error de fundido.
6. **El sintetizador puede ser 10–21 veces más barato en CPU** sin diferencia audible (prototipo probado, ≥ 74 dB de relación señal/error).

**Lo que más importa para que «suene a theremin».** Los expertos coinciden en que el carácter del theremin está en la **articulación** (vibrato, portamento, notas que se funden) más que en el timbre. Hoy el instrumento atenúa justo eso. Por eso la primera mejora es la más barata: cambiar tres números del filtro.

**Plan en una tabla** (detalle en §9):

| Fase | Duración | Contenido |
|---|---|---|
| 0 | 1–2 días | Filtro, motor de respaldo, optimización del Worklet, reverb coherente, afinador visible, documentación |
| 1 | 1–2 semanas | Ayuda de afinación 0–100 % que respeta el vibrato, timbre más rico y dinámico, vibrato humano, calibración que mide al intérprete, rejilla de notas |
| 2 | 2–4 semanas | Latencia de visión (GPU, Worker, latencia constante), voz «Heterodina» por arrastre de osciladores, modo altavoces pequeños, modo antena virtual, accesibilidad |
| 3 | Continuo | Lecciones, drone de referencia, amplificador de vibrato, MIDI, estudio con usuarios y tests de regresión acústica |

## 1. Alcance y método

1. **Código.** Lectura completa de `src/` (13 módulos), `index.html`, README, HANDOFF, QA y tests.
2. **Laboratorio** (`laboratorio/`, reproducible con Node 22 y Python 3):
   - Ruta de control: se importan **sin modificar** `mapping.js`, `oneEuro.js`, `scale.js` y `pitchTrajectory.js`, y se les pasan manos virtuales con movimientos controlados (senos, saltos, glissandi, ruido).
   - Síntesis: se ejecuta el **AudioWorklet real** simulando su entorno (`sampleRate`, `registerProcessor`), y a su salida se le aplica la cadena de `thereminVoice.js` con las fórmulas de la especificación Web Audio (Q en dB para paso bajo/alto, `WaveShaper` con interpolación lineal y sobremuestreo 2× aproximado).
   - Visión: el mismo modelo `hand_landmarker.task` (verificado idéntico por SHA‑256 al de `assets/`) sobre fotos de manos inmóviles de las pruebas oficiales de MediaPipe, con ruido de sensor por fotograma.
   - CPU: bancos de pruebas en Node (motor V8, el de Chrome).
3. **Estado del arte.** Cuatro investigaciones en paralelo con fuentes primarias siempre que fue posible (patentes, manuales técnicos de Moog, artículos de JASA, NIME, ICMC, CHI, DAFx) y lectura del código de 17 repositorios de GitHub.
4. **Limitaciones** (detalle en §11): no se ha escuchado ni grabado nada con cámara real, no hay espectros publicados de theremines físicos con los que comparar y la latencia de cámara es una estimación de literatura.

## 2. Cómo funciona nuestro theremin

Una analogía útil: el instrumento es una **cadena de cinco eslabones**, y el sonido final solo puede ser tan bueno como el eslabón más débil.

```text
Cámara → MediaPipe (21 puntos por mano) → Mapeo + filtro One Euro → Escala («afina al parar») → Voz (AudioWorklet) → Mezcla y efectos → Altavoz
```

| Eslabón | Archivo | Qué hace | Parámetros clave actuales |
|---|---|---|---|
| 1. Visión | `handTracking.js` | HandLandmarker de MediaPipe 0.10.35, modo VIDEO, 2 manos, **delegado CPU**, vídeo pedido a 1280×720 y hasta 60 fps; procesa con `requestVideoFrameCallback`. Asigna izquierda/derecha por continuidad de posición, no por la lateralidad de MediaPipe. | Confianzas 0,5; hasta 12 fotogramas de memoria de una mano perdida |
| 2. Mapeo | `mapping.js`, `oneEuro.js` | Tono = altura del **centroide de la palma** (puntos 0, 5, 9, 13, 17), mapeo **logarítmico** (octavas iguales = recorridos iguales). Volumen = pinza pulgar–índice dividida por el tamaño de la mano (Dúo) o altura de la mano izquierda (Clásico). | One Euro tono: `minCutoff 1,8 · beta 0,32 · dCutoff 1,2`; volumen: `1,5 · 0,01 · 1,0`; curva de volumen v^1,3 |
| 3. Escala | `scale.js` | Si la mano va lenta, atrae el tono a la nota de la escala más cercana; si va rápida, lo deja libre. Interpola en el exponente. | `velFull 0,25`, `velFree 1,6` (en alturas normalizadas por segundo), constante 45 ms |
| 4. Voz | `theremin-worklet.js`, `thereminVoice.js`, `pitchTrajectory.js` | Fuente aditiva en AudioWorklet (respaldo: 7 `PeriodicWave` por registro). Después: saturación asimétrica (2×), filtro anti‑DC 18 Hz, dos formantes (720 y 1450 Hz), paso bajo que baja con la altura, VCA. Entre fotogramas, una rampa une cada objetivo con el siguiente. | Rampa mínima = 1,15 × intervalo de fotograma; vibrato automático solo en Ciencia ficción (5,8 Hz, ±34 cents, entra a los 0,45 s) |
| 5. Mezcla | `audioEngine.js` | Ruta directa o «Cabinet 1929» (filtros + saturación + compresor), sala por convolución sintética de 1,6 s, eco, limitador a −1 dBFS, grabación solo de audio. | Reverb al arrancar 0,5 (sobrescribe el 0,04 del preset RCA) |

Modos: **Dúo** (cada mano es una voz: izquierda Do2–Do4, derecha Do4–Do6, volumen por pinza) y **Clásico** (una voz: mano derecha = tono en vertical, mano izquierda = volumen por altura, con calibración de cuatro posturas).

Diferencia de fondo con un theremin real: en el físico el tono depende de la **distancia horizontal** de la mano a una antena vertical y el volumen de la **altura** sobre un aro. Aquí el tono es **vertical** porque la webcam mide mal la profundidad. Es una decisión razonable, pero cambia la ergonomía (ver apartado 7).

## 3. Resultados de laboratorio

Todas las cifras de esta sección salen de ejecutar el **código real** del proyecto. Los scripts están en `laboratorio/` y se pueden repetir (ver Apéndice A).

### 3.1 El filtro de suavizado se come el vibrato y retrasa los saltos

**Qué se midió.** Se pasó por el `HandMapper` real una mano virtual que oscila ±1 % de la altura del encuadre (≈ ±36 cents en el perfil por defecto de 3 octavas) a distintas frecuencias, a 30 y 60 fps.

![Ganancia del filtro One Euro frente a la frecuencia del movimiento](img/fig1_vibrato_filtro.png)

| Frecuencia del gesto | Ganancia actual | Retardo actual | Ganancia propuesta | Retardo propuesto |
|---|---|---|---|---|
| 1 Hz (frase lenta) | −1,5 dB | 76 ms | −0,8 dB | 50 ms |
| 4 Hz | −8,6 dB | 32 ms | −3,1 dB | 21 ms |
| **6 Hz (vibrato típico)** | **−11,5 dB** | 19 ms | **−5,0 dB** | 14 ms |
| 8 Hz | −13,4 dB | 12 ms | −6,4 dB | 9 ms |

Traducción musical: un thereminista que hace un vibrato de ±36 cents con la mano **oye solo ±10 cents**. Es como cantar con una mano tapándote la boca: el gesto está, pero no llega.

**Respuesta a un salto de nota** (mano que cambia de posición de golpe; incluye la rampa de audio):

| Salto | Filtro actual, 30 fps | Actual, 60 fps | Propuesto, 30 fps | Propuesto, 60 fps |
|---|---|---|---|---|
| Semitono, tiempo al 90 % | **236 ms** | 219 ms | **68 ms** | 45 ms |
| Octava, tiempo al 90 % | 203 ms | 185 ms | 30 ms | 19 ms |

La causa es un ajuste, no el algoritmo: con `beta = 0,32` y la posición medida en fracciones de pantalla, la velocidad de la mano casi nunca abre el filtro, así que el One Euro se comporta como un paso bajo fijo de ~1,8 Hz.

### 3.2 Temblor real de MediaPipe (medido con el mismo modelo)

Para no depender de suposiciones, se ejecutó el **mismo modelo** que usa la web (`hand_landmarker.task`, idéntico byte a byte al de `assets/`, comprobado por SHA‑256) sobre cuatro fotos de manos inmóviles de las pruebas oficiales de MediaPipe, colocadas dentro de un encuadre de 1280×720 y con ruido de sensor distinto en cada fotograma (240 fotogramas, modo VIDEO).

| Ruido de sensor (σ, 8 bits) | Temblor del centroide de palma | En píxeles a 720p | Temblor de la razón de pinza |
|---|---|---|---|
| 2 (buena luz) | 0,09–0,21 ‰ de la altura | 0,07–0,15 px | 0,002–0,008 |
| 6 (interior normal) | 0,22–0,36 ‰ | 0,16–0,26 px | 0,005–0,016 |
| 12 (poca luz) | 0,38–0,58 ‰ | 0,27–0,42 px | 0,009–0,022 (un puño dejó de detectarse) |

Esto es el **suelo de ruido del detector**: el temblor fisiológico de la mano, la compresión y la autoexposición de una webcam real lo aumentan. Por eso el plan incluye medirlo en cada usuario durante la calibración.

Con estos niveles reales, la configuración propuesta (`minCutoff 1,0 · beta 40 · dCutoff 3`) **no empeora el temblor** en nota sostenida: 0,32 frente a 0,48 cents (σ = 0,3 ‰) y 0,74 frente a 0,80 cents (σ = 0,6 ‰), muy por debajo del umbral de discriminación de altura. Solo con un ruido 3 veces mayor que el medido (σ = 1,5 ‰) sube de 2,1 a 2,3 cents.

### 3.3 «Afina al parar» se comporta como cuantización dura en los glissandi lentos

El umbral de «mano quieta» está en alturas por segundo, no en semitonos por segundo. Con 3 octavas en pantalla, cualquier glissando más lento de **~9 semitonos/s** queda totalmente pegado a las notas (con 6 octavas, por debajo de ~18 st/s).

![Glissando lento convertido en escalera](img/fig3_glissando_escala.png)

| Velocidad del glissando | Atracción media (0 libre – 1 pegado) | Desviación media respecto al gesto |
|---|---|---|
| 1–8 st/s (3 oct) | 1,00 | 24–25 cents (escalera completa) |
| 12 st/s | 0,94 | 23 cents |
| 24 st/s | 0,70 | 19 cents |
| 36 st/s | 0,50 | 13 cents |

Cuando la mano se detiene a 40 cents de una nota, la corrige en 33 ms (30 fps) o 17 ms (60 fps): la parte de «afinar al parar» funciona bien. El problema es que la misma regla también actúa durante los deslizamientos lentos, que son precisamente los más expresivos del theremin.

### 3.4 Timbre: bien construido, pero demasiado senoidal en medios y agudos

Se ejecutó el AudioWorklet real y se le aplicó la cadena de nodos de `thereminVoice.js` con la semántica de la especificación Web Audio (Q en dB para paso bajo y paso alto, `WaveShaper` con interpolación lineal y sobremuestreo 2×).

![Perfil armónico de la voz RCA](img/fig2_espectro_rca.png)

| Perfil | Nota | Centroide (en armónicos) | H2 | H3 | Distorsión armónica total |
|---|---|---|---|---|---|
| RCA | Do2 (65 Hz) | 1,45 | −5,6 dB | −17,1 dB | 59 % |
| RCA | Do4 (262 Hz) | 1,22 | −11,2 dB | −26,5 dB | 34 % |
| RCA | Do5 (523 Hz) | 1,07 | −16,7 dB | −24,1 dB | 19 % |
| RCA | Do6 (1047 Hz) | 1,01 | −23,3 dB | −29,6 dB | 8 % |
| Rockmore (+ cabinet) | Do4 | 1,10 | −13,7 dB | −32,5 dB | 24 % |
| Ciencia ficción | Do4 | 1,45 | −6,3 dB | −21,1 dB | 56 % |

Lecturas:
1. **Calidad técnica alta.** La energía fuera de los armónicos (aliasing) queda por debajo de −60 dB en todo el registro. El desvanecimiento suave de armónicos cerca de Nyquist cumple lo que promete.
2. **Predominan los armónicos pares** (impares ≈ 8 dB por debajo de los pares), que es lo que produce la saturación asimétrica.
3. **De Do5 hacia arriba la voz RCA es casi un seno** (centroide ≤ 1,07). El cambio de timbre con el volumen es mínimo (centroide 1,22 → 1,16 en Do4 al bajar al 30 %).
4. La ecualización fija añade como máximo +2,6 dB (RCA, entre 870 y 1250 Hz según la nota) o +6 dB (Rockmore con cabinet, hacia 870 Hz).

### 3.5 Sonoridad por registro: los graves desaparecen en altavoces pequeños

El nivel eléctrico (RMS) es muy uniforme: varía solo 2,4 dB de Do1 a Do7 en RCA. Pero como el grave es casi todo fundamental, su **sonoridad aproximada (ponderación A)** cae unos 26 dB entre Do7 y Do1, y en un portátil, cuyo altavoz apenas reproduce por debajo de ~150 Hz, Do2 y su segundo armónico prácticamente no suenan. Es como hablar en una habitación con la puerta cerrada: el mensaje existe pero no cruza.

### 3.6 Motor de respaldo: un «bache» de volumen entre registros

Cuando el navegador no carga el AudioWorklet, la voz RCA mezcla dos `PeriodicWave` vecinas con un **fundido de potencia constante** (cos/sen). Ese fundido está pensado para señales independientes; aquí las dos ondas van en fase, así que en el punto medio se suman en amplitud: **+3,8 dB** entre Do4 y Do5 (máximo hacia Sol4) y un rizado total de **8,3 dB** en todo el registro. Con un fundido lineal bajaría a 5,5 dB, y el resto se corrige normalizando cada ancla por su fundamental en vez de por su pico. Además, el timbre del respaldo y el del Worklet no son iguales (fórmulas distintas y, en Ciencia ficción, una saturación 4× que el Worklet no tiene).

### 3.7 Coste de CPU y un prototipo 10–21 veces más rápido

Medido en Node (motor V8, el mismo de Chrome) sobre un núcleo de servidor:

| Perfil | Tiempo por bloque de 128 muestras | % del presupuesto en tiempo real |
|---|---|---|
| RCA / Rockmore | 120–150 µs | ≈ 5 % por voz |
| Ciencia ficción | 160–240 µs | ≈ 7,5 % por voz |

En Dúo hay dos voces, durante un cambio de perfil se calculan dos perfiles a la vez y el morph creativo añade un tercero; en un móvil modesto (3–5 veces más lento) eso puede acercarse a los cortes de audio. El cuello de botella es recalcular `Math.pow`, `Math.exp` y un seno por armónico **en cada muestra**.

Prototipo probado (`laboratorio/optimized_worklet_proto.mjs`): calcular los coeficientes una vez por bloque y obtener `sin(nθ)` con la recurrencia de Chebyshev. Resultado: **10–21 veces más rápido**, con una diferencia frente al original de **≥ 74 dB de relación señal/error** (inaudible) en notas fijas, barridos y vibrato.

### 3.8 Hallazgos de la revisión de código

| # | Hallazgo | Impacto |
|---|---|---|
| 1 | `handTracking.js` usa siempre `delegate: "CPU"`; README, HANDOFF y `agents.md` dicen que hay respaldo GPU→CPU. | Más latencia de inferencia y documentación incorrecta. |
| 2 | La inferencia (`detectForVideo`) corre en el hilo principal a 1280×720. | Cualquier tarea de interfaz compite con la visión y añade jitter temporal. |
| 3 | El README dice que se arranca en «Ciencia ficción + Mayor»; el código arranca en RCA + Libre + Webcam cómoda. HANDOFF habla de saturación 4× y el código usa 2×. | Documentación desalineada. |
| 4 | La reverb arranca siempre en 0,5 aunque el preset RCA declare 0,04 («el theremin no incorporaba reverb»). | El sonido «histórico» suena con mucha sala por defecto. |
| 5 | En el Worklet el tono se suaviza con `setTargetAtTime` sobre Hz (exponencial en Hz, no lineal en cents como dice la documentación). | Diferencia pequeña, solo visible en saltos grandes. |
| 6 | El vibrato automático es un seno perfecto, sin variación de velocidad ni de profundidad. | Suena mecánico (ver apartado 6). |
| 7 | Los umbrales de la escala se expresan en alturas/s y cambian de significado con el rango. | Ver 3.3. |
| 8 | En Clásico, si se pierde la mano de volumen, RCA/Rockmore se silencian (bien), pero el resto de perfiles pasan a usar la pinza derecha sin aviso visual. | Cambio de control invisible para el usuario. |

## 4. Cómo suenan los theremines físicos

Etiquetas: **[M]** dato medido o técnico; **[O]** opinión de experto o usuario; **[C]** cálculo propio.

### 4.1 Por qué suenan así

1. **Heterodinaje.** Dos osciladores de radiofrecuencia (≈173 kHz en el RCA, ≈285 kHz en el Etherwave, 320 kHz en el Claravox) se mezclan y la diferencia es la nota audible. Desplazar el oscilador un 1 % basta para todo el registro del RCA [M] ([thereminvox, RCA](https://thereminvox.com/stories/tech/the-rca-theremin-2-the-pitch-control-system/); [Moog, Etherwave](https://www.mikrocontroller.net/attachment/161695/HotRodEtherwav.pdf); [manual Claravox](https://analoguehaven.com/moog-music/claravox-centennial-theremin/manual.pdf)).
2. **Campo de tono no lineal.** La capacidad mano‑antena crece al acercarse, así que las octavas se comprimen junto a la varilla. Una bobina de 40–50 mH en serie linealiza las 2–4,5 octavas centrales; un Etherwave bien ajustado da unos 8–9 cm por octava [M/O] ([Wikipedia](https://en.wikipedia.org/wiki/Theremin); [Theremin World](https://dp6mvjp51jcws.cloudfront.net/Forums/T/27550/is-the-theremin-supposed-to-be-linear-etherwave)). Un modelo empírico medido en un Etherwave es una ley de potencia de la distancia ([patente US8718823](https://patents.google.com/patent/US8718823)).
3. **Rango.** RCA: 3,5 octavas con techo hacia 1 400 Hz; Claravox: 5 octavas en modo tradicional; en general hasta 6, rara vez más de 5 en uso [M] ([Service Notes RCA](https://thereminvox.com/stories/tech/rca-theremin-service-notes/4/); [Physics Today](https://physicstoday.aip.org/news/playing-with-electromagnetic-waves-the-science-of-the-theremin)). Nuestros perfiles coinciden con estas cifras.

### 4.2 Forma de onda y espectro

1. **No es un seno.** Desde la patente de Termen se buscaba riqueza armónica «tipo voz» ([US1661058](https://patents.google.com/patent/US1661058A/en)).
2. **Etherwave [M]:** el VCA deforma la onda a propósito, de un seno sesgado a una onda casi rectangular; WAVEFORM varía el ciclo de trabajo del pulso entre algo menos del 30 % y algo más del 60 %, y BRIGHTNESS alarga o acorta el flanco de subida. Unos condensadores recortan agudos para un equilibrio «tipo violonchelo» ([documento técnico de Moog](https://www.mikrocontroller.net/attachment/161695/HotRodEtherwav.pdf); [Sound On Sound](https://www.soundonsound.com/reviews/moog-etherwave)).
3. **RCA:** sin control de timbre; lo dan los transformadores de audio (recortan agudos), un condensador de tono y la corriente de rejilla de las válvulas (añade armónicos). No se ha encontrado ningún filtro formante en el RCA [M] ([theremin.us](https://theremin.us/RCA/rca_theremin.html)). En foros se aproxima como un pulso del ~25 % con un paso bajo cerca de 2 kHz [O] ([Theremin World](https://dp6mvjp51jcws.cloudfront.net/Forums/T/34111/rca-style-sound-approximation-waveshaper)).
4. **Claravox:** paso bajo de 12 dB/octava que **se abre al subir la nota** [M].
5. **Con la altura:** cuanto más grave, menos senoidal y más «zumbón» [O] ([SOS técnica](https://www.soundonsound.com/techniques/reproducing-theremin-sounds-using-synthesizer)).
6. **Con el volumen:** no hay datos medidos. Hay críticas a instrumentos cuyo timbre apenas cambia con altura y volumen [O].
7. **No existe ninguna tabla publicada de amplitudes armónicas** de un RCA o un Etherwave que se haya podido localizar. Es un hueco real en la literatura.

**Comparación cuantitativa [C].** Al no haber espectros publicados, se construyeron tres modelos a partir de esas descripciones técnicas y se compararon con nuestra voz RCA medida (`laboratorio/ref_models.py`):

| Nota | Nuestra RCA: centroide / H2 / H3 | Modelo RCA (pulso 25 % + paso bajo 2 kHz) | Etherwave brillante (30 %) | Etherwave oscuro (60 %, paso bajo 1,5 kHz) |
|---|---|---|---|---|
| Do2 | 1,45 / −5,6 / −17,1 dB | 2,14 / −3,0 / −9,6 | 2,24 / −4,6 / −17,9 | 1,83 / −10,2 / −13,8 |
| Do4 | 1,22 / −11,2 / −26,5 | 1,58 / −3,4 / −10,6 | 1,89 / −4,7 / −18,0 | 1,41 / −10,6 / −14,6 |
| Do5 | 1,07 / −16,7 / −24,1 | 1,37 / −4,5 / −13,1 | 1,64 / −4,8 / −18,5 | 1,23 / −11,4 / −16,4 |
| Do6 | 1,01 / −23,3 / −29,6 | 1,19 / −7,3 / −18,2 | 1,43 / −5,4 / −19,7 | 1,12 / −13,2 / −19,3 |

Conclusión: **nuestra voz es más oscura y más senoidal que cualquiera de los tres modelos**, incluido el Etherwave en su ajuste más oscuro. La diferencia crece hacia el agudo: en Do5 el segundo armónico está 12 dB por debajo del modelo RCA y el tercero 11 dB por debajo. Analogía: es como un violonchelo tocado siempre con sordina.

### 4.3 Volumen, expresión y latencia

1. **Volumen (Etherwave) [M]:** silencio con la mano a 5–7,5 cm del aro y atenuación clara a ~20 cm; el mando de volumen ajusta la respuesta a la mano, no el máximo ([manual Etherwave](https://r2.gear4music.com/media/8/85856/download_85856.pdf)).
2. **Articulación:** Rockmore pidió un volumen más sensible para tocar staccato; cada nota hay que «cortarla» con la mano izquierda para no arrastrar un glissando ([Wikipedia, Rockmore](https://en.wikipedia.org/wiki/Clara_Rockmore); [NewMusicUSA](https://newmusicusa.org/?p=274185)).
3. **Vibrato [M]:** en un estudio que comparó cinco instrumentos, el theremin tuvo el vibrato medio más rápido, **≈7 Hz**, y muy estable ([Desain et al.](https://mcg.uva.nl/mcg-2023/papers/dhat-2/dhat-2.pdf); [Timmers & Desain](https://www.mcg.uva.nl/mmm-2003/papers/mmm-35/mmm-35.html)). Su extensión no se ha medido en theremin; los cantantes van de 0,6 a 2 semitonos. Suele entrar con ~0,5 s de retraso y hacerse con todo el antebrazo [O] ([Pringle](https://thereminvox.com/stories/people/his-other-voices-an-interview-with-peter-pringle/2/)).
4. **Portamento:** continuo y no lineal (la mano acelera y frena); un sintetizador lo imita con algo menos de 1 s por octava [O].
5. **Latencia:** en el analógico la nota cambia en unos pocos ciclos de audio (≈0,3–8 ms) [C]. Con un theremin, el retardo mínimo detectado por los intérpretes fue **≈30 ms** (10 y 20 ms no se notaron) ([Mäki‑Patola & Hämäläinen, ICMC 2004](https://users.aalto.fi/~hamalap5/publications/icmcarticlefinal10.pdf)); los errores de afinación apenas suben hasta 120 ms y crecen con claridad a 240 ms ([DAFx 2004](https://dafx.de/paper-archive/2004/P_011.PDF)).
6. **Qué hace que algo «suene a theremin»:** no hay estudios de percepción. Los expertos señalan sobre todo la **articulación** (deslizamientos, vibrato rico, notas unidas) más que el timbre; un crítico conectó un Etherwave a un sintetizador y casi todo seguía sonando a theremin ([SOS](https://www.soundonsound.com/reviews/moog-etherwave)). **Esto tiene una consecuencia directa para nosotros: el vibrato y el glissando de la mano valen más que cualquier mejora de timbre**, y hoy el filtro los atenúa.

## 5. Theremines digitales y de código abierto

### 5.1 Hardware digital

| Instrumento | Cómo genera el sonido | Ideas relevantes |
|---|---|---|
| **Moog Theremini** | Motor digital basado en Animoog (32 patches de wavetable) sobre sensado heterodino | Corrección de afinación **continua** de 0 a 100 %, 22 escalas, afinador en pantalla; en valores altos elimina el vibrato ([SOS](https://www.soundonsound.com/reviews/moog-theremini?amp); [Synthtopia](https://synthtopia.com/?p=54536)) |
| **Moog Claravox Centennial** | Modo tradicional analógico (waveshaper con *Brightness* = pendiente de flancos y *Wave* = asimetría) y modo moderno digital (2 osciladores, 8 wavetables con barrido) | Cuantización 0–100 % con «gravedad» hacia la nota; **curvas de respuesta** de tono y volumen configurables ([manual](https://analoguehaven.com/moog-music/claravox-centennial-theremin/manual.pdf)) |
| **Open.Theremin (GaudiLabs)** | DDS a 31,25 kHz, 8 wavetables de 1024 puntos sin interpolar | Análisis por DFT de sus tablas: senos ligeramente distorsionados, H2 entre −7 y −28 dB, ricos en pares ([GitHub](https://github.com/GaudiLabs/OpenThereminV4)) |

### 5.2 Proyectos de software analizados (código leído, no ejecutado)

| Proyecto | Seguimiento | Síntesis | Afinación | Lo mejor |
|---|---|---|---|---|
| [barafael/theremin](https://github.com/barafael/theremin) | MediaPipe en ONNX | Seno → tanh asimétrico → anti‑DC → paso bajo → reverb | Libre / 50 % / 100 % | Glide **muestra a muestra en dominio logarítmico**; timbre más rico en graves y más brillante con volumen |
| [TimMikeladze/termenvox](https://github.com/TimMikeladze/termenvox) | MediaPipe + One Euro (1,6 / 0,02) | 2 osciladores, sub, ruido de aliento, drive 2×, chorus, eco, sala | «Grid pull» continuo, 18 escalas, 6 temperamentos | Afinador en cents, drone de referencia, **MIDI** (pitch bend + CC11), vibrato que sigue al volumen |
| [gurov/theremin](https://github.com/gurov/theremin) | MediaPipe / giroscopio | Ondas «warm» y «reed», paso bajo que sigue la nota | Semitono | **Compensación de sonoridad y excitador psicoacústico de graves** para móviles |
| [plule/theremotion](https://github.com/plule/theremotion) | Leap Motion, «antena virtual» | Sierra antialias → filtro Moog que sigue la nota | **Smoothstep iterado** (0–5 pasos) | Cuantización suave muy musical |
| [Ekmand/gesture-synth](https://github.com/Ekmand/gesture-synth) | MediaPipe | Seno → paso bajo 1200 Hz | No | Sencillo |
| [JonathanSContreras/ether](https://github.com/JonathanSContreras/ether) | MediaPipe + Tone.js | Efectos con **volumen al final** de la cadena | Siempre | Puño = silencio |
| [mdn/violent-theremin](https://github.com/mdn/violent-theremin), [lukephills/Theremin](https://github.com/lukephills/Theremin) | Ratón | 1 oscilador, mapeo **lineal** | No | Ejemplos didácticos |

Ningún theremin web revisado usa AudioWorklet, ninguno simula el heterodinaje (acoplamiento cerca del batido cero) y **ninguno añade variación aleatoria al vibrato**. Ninguno combina «afinar al parar» con cuantización gradual. Nuestro proyecto ya está por delante en arquitectura de audio; los huecos están en articulación, ayudas y timbre.

### 5.3 Software comercial y apps

1. **Doodle de Clara Rockmore (Google, 2016):** el oscilador simple se mejoró con deslizamiento suave, vibrato escalado y filtros «envejecidos», más lecciones guiadas ([Google Doodles](https://doodles.google/doodle/clara-rockmores-105th-birthday/)).
2. **Aether Hands (iOS):** cámara, snap a escala o glissando libre, canciones con notas que caen ([App Store](https://apps.apple.com/app/id1551476064)).
3. **Theremin I/O:** más de 50 escalas, MIDI en red y modos de vídeo de alta velocidad para bajar latencia ([App Store](https://apps.apple.com/us/app/id669456913)).
4. **Plugins** (Stagecraft, TerVoxSyn, Soundiron Theremin+): portamento, filtro «vocal», muestras reales; ninguno documenta qué theremin modelan.

## 6. Lo que dice la literatura científica

Etiquetas: **[resumen]** solo se pudo leer el resumen; **[inferencia]** deducción o cálculo propio.

### 6.1 Latencia

1. **Pauta general:** 10 ms de latencia y menos de 1 ms de variación para un control «íntimo» ([Wessel & Wright 2002](https://doi.org/10.1162/014892602320582945)). Una variación de ±3 ms empeoró la calidad percibida tanto como doblar la latencia ([Jack et al. 2018](https://doi.org/10.1525/mp.2018.36.1.109)) [resumen].
2. **Instrumentos sin contacto, que es nuestro caso:** con un theremin real y 16 sujetos, 10–20 ms añadidos no se distinguieron del azar y el umbral estuvo en ≈30 ms; en un pasaje lento con vibrato ni siquiera 100 ms se notaron ([Mäki‑Patola & Hämäläinen, ICMC 2004](https://users.aalto.fi/~hamalap5/publications/icmcarticlefinal10.pdf)). En su segundo estudio, el error con metrónomo apenas varió hasta 120 ms y empeoró claramente a 240 ms; el tiempo para encontrar una nota crece unas 5 veces la latencia añadida ([DAFx 2004](https://dafx.de/paper-archive/2004/P_011.PDF)).
3. **Piezas de nuestra cadena:**
   - Cámara: el muestreo añade de 0 a un periodo de fotograma; una cámara industrial midió 50 ms de cámara a pantalla a 25 Hz y ≈33 ms a 50 Hz ([Bachhuber & Steinbach 2016](https://doi.org/10.1109/ICIP.2016.7532735)).
   - Inferencia: 17 ms en CPU y 12 ms en GPU en un Pixel 6 ([guía de MediaPipe](https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker)); en navegador WebAssembly suele ser más lento que nativo.
   - Audio en navegador: 14–19 ms de ida y vuelta con ajustes de baja latencia frente a 55–67 ms por defecto en un equipo ([Kaufman 2021](https://jefftkaufman.substack.com/p/browser-audio-latency)).
   - No existe ninguna medición publicada de extremo a extremo de una cadena webcam → MediaPipe → Web Audio.

**Presupuesto estimado de latencia gesto→sonido (salto de semitono, tiempo al 90 %)** [inferencia, combinando §3.1 con estas cifras]:

| Eslabón | Hoy (30 fps, CPU) | Tras A1 (30 fps) | Tras A1 + A4 (60 fps, GPU) |
|---|---|---|---|
| Cámara (exposición, espera media, entrega) | ≈50 ms | ≈50 ms | ≈33 ms |
| Inferencia MediaPipe | ≈17 ms | ≈17 ms | ≈12 ms |
| Filtro + rampa de audio (medido) | 236 ms | 68 ms | 45 ms |
| Salida de audio | ≈15–40 ms | ≈15–40 ms | ≈15–40 ms |
| **Total** | **≈320–340 ms** | **≈150–175 ms** | **≈105–130 ms** |

Hoy estamos por encima de los 240 ms en los que la precisión cae con claridad. Solo con reajustar el filtro (A1) se baja a la zona en la que la precisión apenas empeora; con A4 se roza el objetivo de ~120 ms.

### 6.2 Seguimiento de manos y filtrado

1. **MediaPipe Hands:** la coordenada z es relativa a la muñeca y se aprendió solo de imágenes sintéticas; error medio del 10–13 % del tamaño de la palma ([Zhang et al. 2020](https://arxiv.org/abs/2006.10214)). Evaluaciones independientes consideran la profundidad poco fiable ([Maggioni et al. 2025](https://doi.org/10.3390/s25041079)). **Para estimar distancia, mejor el tamaño aparente de la mano:** redujo el error mediano de 28,5 cm a menos de 1,75 cm a menos de 75 cm ([Reimer et al. 2023](https://doi.org/10.3389/frvir.2023.1169313)).
2. **30 frente a 60 fps:** la precisión 2D de MediaPipe no cambió ([Wagh et al. 2024](https://doi.org/10.2196/56682)); lo que se gana a 60 fps es latencia.
3. **Filtro 1€:** corte = corte mínimo + β·velocidad. Su autor recomienda empezar con β = 0, bajar el corte mínimo hasta quitar el temblor en reposo y subir β (multiplicando por 10) hasta quitar el retardo en movimientos rápidos ([Casiez et al. 2012](https://doi.org/10.1145/2207676.2208639); [guía](https://gery.casiez.net/1euro/)). **Nuestro β = 0,32 se quedó a medio camino de ese procedimiento;** el barrido de §3.1 lo completa y llega a β = 40 para nuestras unidades.
4. El movimiento voluntario de la mano llega a 5–10 Hz ([Skogstad et al. 2013](https://nime.org/proc/nime2013_skogstad/)): **el vibrato vive en la misma banda que el ruido que se quiere quitar**, por eso hay que dejar que la velocidad abra el filtro.
5. **Autocalibración del filtro:** «Pitch Pipe» ajustó los parámetros en 45 s frente a 200 s a mano con el mismo rendimiento ([Taranta et al. 2019](https://doi.org/10.20380/GI2019.27)). Respalda la mejora A2.
6. **Predicción:** el suavizado exponencial doble predice tan bien como Kalman y es mucho más barato, pero se pasa de largo en las frenadas ([LaViola 2003](https://doi.org/10.1145/769953.769976)); limitar la predicción a un fotograma.
7. **Latencia constante:** reprogramar cada muestra con un retardo fijo según su marca de tiempo elimina casi todo el jitter causado por frecuencias de entrada y salida distintas ([Antoine et al. 2020](https://doi.org/10.1145/3379337.3415833)) [resumen].

### 6.3 Mapeo y ayudas de afinación

1. Los mapeos acoplados y movidos por la energía del gesto son los únicos que mejoran con la práctica ([Hunt & Kirk 2000](https://www-media.idmil.org/media/Trends_Ircam/DOS/P.HunKir.pdf)); cambiar solo el mapeo cambia cómo se vive el instrumento ([Hunt, Wanderley & Paradis 2003](https://doi.org/10.1076/jnmr.32.4.429.18853)).
2. **Corrección adaptativa (la referencia clave para A3):** curvar el mapeo alrededor de la nota más cercana al empezar cada nota, sin romper la continuidad, para que sigan siendo posibles vibrato y portamento (sus autores lo plantean como propiedad del diseño; no lo midieron). Con 7 sujetos, el error en el ataque pasó de −13,5 a −0,6 cents y su dispersión de 26,7 a 4,6 cents ([Perrotin & d'Alessandro 2013](https://groupeaa.lisn.upsaclay.fr/_media/membres:cda:nime13-oc.pdf)).
3. Theremini: incluso con corrección, tocar es «más fácil, pero no fácil» ([SOS 2015](https://www.soundonsound.com/reviews/moog-theremini)).

### 6.4 Percepción

1. **Diferencia mínima de altura perceptible:** ≈3 cents en las mejores condiciones ([Kunchur 2023](https://doi.org/10.1016/j.apacoust.2023.109507)); 5–9 cents en vocales sintéticas. Nuestro temblor en reposo (0,3–0,8 cents) está muy por debajo.
2. **Vibrato humano:** 6,0 Hz de media con ±8 % de variación y una aceleración de ~15 % al final de la nota ([Prame 1994](https://doi.org/10.1121/1.410141)); extensión media ±71 cents en cantantes (±34 a ±123) ([Prame 1997](https://doi.org/10.1121/1.419735)); violín 5,9 Hz y ±15 cents ([Mellody & Wakefield 2000](https://doi.org/10.1121/1.428326)). Quitar la modulación de **amplitud** que acompaña al vibrato cambia mucho la calidad percibida (mismo estudio) [resumen]. La thereminista estudiada empieza cada nota suave y sin vibrato y hace crecer a la vez volumen y vibrato ([Timmers & Desain 2000](https://www.mcg.uva.nl/mmm-2003/papers/mmm-35/mmm-35.html)).
3. **Tono percibido con vibrato:** la media de los extremos ([Shonle & Horan 1980](https://doi.org/10.1121/1.383733)). Por eso la ayuda de afinación debe actuar sobre el **centro** del tono, no sobre cada oscilación.
4. **Portamento:** un cambio de tono necesita al menos ~20 ms para percibirse como deslizamiento, y subir 1,5 semitonos en 50 ms ya no suena a portamento ([Schubert & Wolfe 2013](https://newt.phys.unsw.edu.au/jw/reprints/portamento.pdf)). **Nuestro «afina al parar» corrige en 17–33 ms (§3.3): se oye como un salto de nota, no como una corrección suave.**
5. **No hay estudios perceptivos del timbre del theremin** ni mediciones de afinación de thereministas profesionales. Son huecos reales de la literatura.

### 6.5 Cómo evaluar un instrumento digital

1. Tareas fijas: notas aisladas, glissandi y frases, con criterios de aprendizaje, exploración y control ([Wanderley & Orio 2002](https://doi.org/10.1162/014892602320582981)).
2. Métricas ya probadas: error en cents en el ataque y en la nota sostenida (Perrotin & d'Alessandro), tiempo hasta encontrar la nota (Mäki‑Patola & Hämäläinen).
3. Cuestionarios: SUS (usabilidad), NASA‑TLX (carga) y CSI (apoyo a la creatividad) ([Cherry & Latulipe 2014](https://doi.org/10.1145/2617588)).
4. La guía visual en realidad mixta redujo el error durante el entrenamiento pero fue la que menos mejoró después ([Johnson et al. 2020](https://doi.org/10.1007/s10055-019-00388-8)). Confirma que las ayudas deben retirarse.

## 7. Interfaz, aprendizaje y accesibilidad

### 7.1 Cómo aprende un thereminista

1. **Postura:** de pie, a un brazo de la antena, hombros relajados, **codos a la altura de la cintura** ([manual Theremini](https://www.bax-shop.nl/downloads/products/9000-0009-1320/moog_theremini_manual_5_30.pdf)).
2. **Digitación aérea:** Rockmore cambiaba de nota moviendo nudillos sin desplazar el brazo; Carolina Eyck sistematizó 8 posiciones de dedos ([Eyck](https://carolinaeyck.com/method)).
3. **Progresión de ejercicios (Moog):** tararear y encontrar la nota → glissando entre tres notas → saltos sin deslizar → ataques de volumen y staccato → coordinar ambas manos → vibrato con antebrazo.
4. **Intervalos:** primero octavas, luego quintas y terceras, mejor sobre un drone [O].
5. **Errores típicos:** tensión y fatiga del brazo, abusar de la muñeca, querer usar todo el rango desde el principio [O].
6. **Tiempo de aprendizaje:** no hay cifras fiables; un diario de 3 años concluye que la fama de imposible está exagerada si hay buenas estrategias ([Xiao, DIS'24](https://ualresearchonline.arts.ac.uk/id/eprint/22804/1/dis24-XioaXiao-compress%C3%A9.pdf)). Con corrección de afinación, un crítico tocó melodías reconocibles en días ([SOS](https://www.soundonsound.com/reviews/moog-theremini?amp)).

### 7.2 Ayudas que funcionan (y sus trampas)

1. **Afinador de nota + aguja de cents** (Theremini): considerado «inestimable» por los críticos.
2. **Ayuda de afinación graduable 0–100 %** en vez de sí/no (Theremini, Claravox).
3. **Calibración guiada con cuenta atrás** y rango corto al empezar (Moog recomienda 3–4 octavas: menos notas, más fácil).
4. **Línea de tono sobre guías de nota** tipo karaoke ([patente US7271329](https://www.google.ca/patents/US7271329); [Singing Carrots](https://singingcarrots.com/docs/singing-carrots-pitch-training)).
5. **Trampa 1 — dependencia visual:** en VRMin, las guías mejoraron la precisión durante la práctica, pero sin guía se recordaban mejor las notas ([NIME 2017](https://homes.create.aau.dk/dano/nime17/papers/0029/paper0029.pdf)). Las ayudas deben poder **retirarse por etapas**.
6. **Trampa 2 — castigar el vibrato:** una puntuación estricta penaliza el vibrato y el glissando y deja incluso a expertos en torno al 20 % ([ICMC|SMC 2014](https://speech.di.uoa.gr/ICMC-SMC-2014/images/VOL_2/1693.pdf)).

### 7.3 Ergonomía y cámara

1. **Fatiga («brazo de gorila»):** el brazo doblado a media altura gasta menos; el mejor plano está entre hombro y cintura; evitar gestos de barrido ([Consumed Endurance, CHI 2014](https://www.lri.fr/~anab/teaching/evaluation/papers/consumed-endurance.pdf); [Meta](https://developers.meta.com/horizon/design/hands-best-practices/)). **Nuestro tono vertical obliga a subir la mano por encima del hombro para los agudos**, justo la zona más cansada.
2. **Mano perdida:** mostrar siempre dónde está la mano; un proyecto web eligió mantener la nota 400 ms si la mano se pierde junto al borde y 1 s en el centro ([Air Theremin](https://theremin.bizibah.com/); [Ultraleap](https://docs.ultraleap.com/TouchFree/touchless-interfaces/ui-components.html)).
3. **Luz:** con poca luz la webcam baja a ~15 fps y emborrona la mano.
4. **Privacidad:** explicar antes del permiso que todo se procesa en local ([Smashing Magazine](https://www.smashingmagazine.com/2022/10/motion-controls-browser)).

### 7.4 Accesibilidad

1. **WCAG 2.5.4** pide que lo que se hace con gestos ante la cámara se pueda hacer también con controles convencionales ([W3C](https://www.w3.org/WAI/WCAG22/Understanding/motion-actuation)). Un modo ratón/táctil/teclado resuelve esto y además sirve cuando falla la cámara.
2. Objetivos táctiles ≥ 24×24 px (mejor 44×44), contraste 3:1 en controles, nunca solo color, estados anunciados con `aria-live`, respeto de `prefers-reduced-motion`.
3. **Instrumentos inclusivos de referencia:** AUMI (seguimiento de cara o de cualquier parte del cuerpo, sensibilidad configurable) y EyeHarp (se toca con la mirada) ([AUMI](https://apps.apple.com/us/app/id647002265); [EyeHarp](https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2016.00906/full)).

## 8. Comparativa: nuestro theremin frente a las referencias

Leyenda: ✅ a la altura o por delante · ⚠️ mejorable · ❌ por debajo.

| Dimensión | Referencia (física, digital o literatura) | Theremin Web hoy | Valoración |
|---|---|---|---|
| Rango | RCA 3,5 oct; Claravox 5; hasta 6 (§4.1) | Perfiles de 3, 3,5, 5 y 6 octavas, calibrables | ✅ |
| Mapeo de tono | Ley de potencia, linealizada en el centro (§4.1) | Logarítmico puro (octavas iguales) | ✅ más fácil que el físico; ⚠️ falta modo «antena» |
| Calidad DSP (aliasing, clics) | — | Aliasing < −60 dB; crossfades sin clics | ✅ mejor que los web revisados |
| Arquitectura de audio | Ningún theremin web revisado usa AudioWorklet (§5.2) | AudioWorklet con respaldo | ✅ ventaja diferencial |
| Riqueza armónica en medios/agudos | Pulso 25–60 % filtrado; centroide 1,4–1,9 en Do4 (§4.2) | Centroide 1,22 en Do4, ≈1,0 desde Do5 | ❌ demasiado senoidal |
| Timbre según registro | Graves «zumbones», agudos puros | Sí, por tablas, pero exagerado hacia el seno | ⚠️ |
| Timbre según volumen | Esperado por críticos; sin datos medidos | Casi nulo (1,22 → 1,16) | ⚠️ |
| Formantes | El RCA no tenía filtros formantes (§4.2) | Dos picos fijos a 720 y 1450 Hz | ⚠️ inventado; mejor un paso bajo que siga a la nota (Claravox) |
| Vibrato de la mano | ≈7 Hz en theremin (§4.3) | Atenuado −11,5 dB a 6 Hz | ❌ |
| Vibrato automático | Humano: varía en velocidad y profundidad | Seno perfecto 5,8 Hz | ⚠️ mecánico |
| Latencia gesto→sonido | Analógico: ≈0,3–8 ms; umbral perceptible ≈30 ms; dificultad clara a 240 ms (§4.3, §6.1) | ≈320–340 ms al 90 % en un semitono (filtro 236 ms + cámara + inferencia + audio) | ❌ el filtro domina |
| Ayuda de afinación | Theremini/Claravox: continua 0–100 % (§5.1) | Escalas con «afina al parar», pero escalera bajo ~9 st/s | ⚠️ idea única, ajuste mejorable |
| Afinador en pantalla | Theremini, termenvox, barafael | Solo en el panel de entrenamiento (cifras) | ⚠️ |
| Guías de nota | Rejilla sobre vídeo (barafael), línea de tono (karaoke) | Solo 4 líneas de calibración en Clásico | ⚠️ |
| Ergonomía | Codos a la cintura; evitar brazo alto (§7.3) | Agudos = mano por encima del hombro | ⚠️ |
| Sonoridad en altavoces pequeños | Compensación y excitador de graves (gurov) | Graves casi inaudibles en portátil | ❌ |
| Accesibilidad sin cámara | WCAG 2.5.4 pide alternativa | No hay modo ratón/táctil | ❌ |
| Grabación, gestos, documentación | Pocos proyectos los tienen | Audio + JSON de gestos + 3 documentos | ✅ |
| Coste de CPU | — | ≈5–7,5 % por voz en servidor | ⚠️ optimizable 10–21× |

**Resumen en una frase:** la «fontanería» de audio es mejor que la de cualquier theremin web revisado, pero el instrumento **filtra justo lo que hace sonar a theremin** (vibrato y portamento de la mano) y su timbre es más pobre que el de los físicos.

## 9. Plan exhaustivo de mejoras

Cada mejora indica: **qué**, **por qué** (evidencia), **cómo** (a nivel de código), **cómo comprobarlo** (criterio medible) y **esfuerzo** (S = horas, M = 1–3 días, L = 1–2 semanas).

### Fase 0 — Victorias rápidas (1–2 días)

1. **A1. Reajustar el filtro One Euro del tono.**
   - Por qué: §3.1–3.2. Hoy atenúa el vibrato −11,5 dB y tarda 236 ms en un semitono.
   - Cómo: en `config.js`, `ONE_EURO.position = { minCutoff: 1.0, beta: 40, dCutoff: 3 }`.
   - Comprobar: test nuevo `tests/control.test.mjs` (basado en `laboratorio/filt3.mjs`): ganancia a 6 Hz ≥ −6 dB, semitono al 90 % ≤ 70 ms a 30 fps, temblor ≤ 1 cent con σ = 0,6 ‰.
   - Esfuerzo: S.
2. **B6. Arreglar el motor de respaldo.**
   - Por qué: §3.6, bache de +3,8 dB y rizado de 8,3 dB.
   - Cómo: en `_updateRcaWeights`, fundido lineal (`1 − mix`, `mix`) en vez de cos/sen; normalizar cada `PeriodicWave` por la amplitud de su fundamental o su RMS (`disableNormalization: true` y escala propia).
   - Comprobar: rizado de nivel ≤ 1 dB en un barrido Do1–Do7 (`laboratorio/analyze_level.py`).
   - Esfuerzo: S.
3. **B7. Optimizar el AudioWorklet.**
   - Por qué: §3.7, 10–21× más rápido con error inaudible.
   - Cómo: portar `laboratorio/optimized_worklet_proto.mjs`: coeficientes por bloque de 128 muestras + recurrencia de Chebyshev.
   - Comprobar: SNR ≥ 70 dB frente a la versión actual en los tres casos del prototipo; tiempo por bloque ÷10.
   - Esfuerzo: S.
4. **B9. Reverb por defecto coherente.**
   - Por qué: §3.8 #4. RCA declara 0,04 pero arranca en 0,5.
   - Cómo: al arrancar, usar `preset.reverb` salvo que el usuario haya movido el deslizador (guardar un indicador `reverbUserSet`).
   - Esfuerzo: S.
5. **C1. Afinador siempre visible.**
   - Por qué: §7.2; es la ayuda mejor valorada de la Theremini.
   - Cómo: en la tarjeta de cada mano, nota + aguja de cents con texto («♭ −12 ¢»), no solo color. Reutilizar `freqToMidi`.
   - Esfuerzo: S.
6. **C12. Corregir la documentación.**
   - Por qué: §3.8 #1 y #3.
   - Cómo: alinear README, HANDOFF y `agents.md` con el código (arranque real, delegado CPU, saturación 2×), o implementar A4.
   - Esfuerzo: S.

### Fase 1 — Sonido y control expresivo (1–2 semanas)

7. **A3 + C4. «Ayuda de afinación» continua de 0 a 100 %.**
   - Por qué: §3.3 (escalera por debajo de ~9 st/s) y §5.1 (Theremini, Claravox).
   - Cómo, en `scale.js`:
     1. Umbrales en **semitonos/s** (calcular la velocidad sobre `log2(f)·12`), no en alturas/s, para que no dependan del rango.
     2. Añadir **tiempo de permanencia**: atraer solo tras ~120 ms con velocidad < 1,5 st/s.
     3. Fuerza máxima = deslizador 0–100 % (0 = Libre exacto, 100 = cuantización total).
     4. Curva de «gravedad» suave (smoothstep iterado de Theremotion) en vez de mezcla lineal.
     5. Corregir solo el **centro lento** del tono (paso bajo ~3 Hz de la altura) y sumar después la banda de 4–8 Hz sin tocar, para que el vibrato sobreviva a la corrección (§6.3.2 y §6.4.3, Perrotin & d'Alessandro).
     6. Tiempo de corrección ajustable de 60 a 150 ms: por debajo de ~50 ms la corrección se oye como un salto de nota (§6.4.4).
   - Comprobar: con 50 % y glissando a 2 st/s, desviación media ≤ 8 cents respecto al gesto; con 100 % y mano quieta a 40 cents, error < 5 cents en 60–150 ms; con 100 % y vibrato de ±30 cents a 6 Hz, el vibrato sale con ≥ 80 % de su amplitud; con 0 %, salida idéntica a Libre (test ya existente).
   - Esfuerzo: M.
8. **B1. Timbre más rico y fiel en medios y agudos.**
   - Por qué: §4.2, nuestros H2 y H3 quedan entre 3 y 16 dB por debajo del modelo RCA, más cuanto más aguda es la nota.
   - Cómo, en `theremin-worklet.js`:
     1. Sustituir la caída `1 − octave/5.4` por una más suave, para que Do5–Do6 conserven armónicos.
     2. Dos controles tipo Etherwave: **Forma** (ciclo del pulso 25–60 %) y **Brillo** (pendiente del flanco, como paso bajo de 1 polo dentro del Worklet).
     3. Quitar los dos formantes fijos del perfil RCA (el RCA no los tenía) y poner un **paso bajo de 2 polos que siga a la nota** (Claravox).
   - Comprobar (Do4, volumen 1): centroide 1,4–1,9; H2 entre −3 y −11 dB; H3 entre −10 y −18 dB; aliasing < −60 dB (`laboratorio/analyze_audio.py`). Escucha ciega frente a la versión actual.
   - Esfuerzo: M.
9. **B2. El timbre responde al volumen.**
   - Por qué: §4.2.6 y críticas a instrumentos «planos».
   - Cómo: que `timbreAmplitude` mueva también el Brillo, no solo `richness`.
   - Comprobar: diferencia de centroide en Do4 entre volumen 0,3 y 1 ≥ 0,25 armónicos (hoy 0,06).
   - Esfuerzo: S.
10. **B4. Vibrato automático humano.**
    - Por qué: §4.3 (theremin ≈7 Hz) y §5.2 (nadie lo humaniza).
    - Cómo (parámetros de §6.4.2): LFO de 5,5–7 Hz con variación lenta de ±8 % en velocidad y ±20 % en profundidad; extensión ±30–70 cents; entrada a 0,3–0,5 s creciendo con el volumen; una pequeña **modulación de amplitud** sincronizada; aceleración de ~15 % al soltar la nota. **Bajarlo automáticamente** si se detecta vibrato real de la mano (energía 4–8 Hz en la altura filtrada), para no duplicarlo.
    - Comprobar: análisis del LFO grabado (velocidad media, desviación, extensión) dentro de esos rangos; escucha comparada.
    - Esfuerzo: S.
11. **A2 + C5. Calibración guiada que mide al intérprete.**
    - Por qué: §3.2 (el temblor real depende de cámara y luz) y §7.2 (calibración de la Theremini).
    - Cómo: cuenta atrás por paso, imagen de postura y **2 s con la mano quieta** para medir el temblor real (σ de la palma y de la pinza). Con esa σ, ajustar `minCutoff` (más ruido → más suavizado en reposo) y avisar si la luz es insuficiente.
    - Comprobar: tras calibrar, temblor en nota sostenida ≤ 2 cents en tres condiciones de luz.
    - Esfuerzo: M.
12. **C2. Rejilla de notas sobre el vídeo.**
    - Por qué: §5.2 (barafael) y §7.2.
    - Cómo: líneas horizontales con el nombre de cada nota de la escala activa (en Libre, solo las Do o las notas de la tónica), atenuables con un deslizador para poder **retirar la ayuda** por etapas (§7.2, trampa 1).
    - Esfuerzo: S–M.
13. **C6. Estado de «mano perdida» y zona de juego visible.**
    - Por qué: §7.3.2.
    - Cómo: contorno de la zona calibrada; si la mano sale por un borde, fundido rápido (intención del músico); si desaparece en el centro, mantener hasta 300–400 ms con fundido suave (fallo del detector).
    - Esfuerzo: S.
14. **C10. Aviso de privacidad y de condiciones.**
    - Cómo: texto antes del permiso de cámara («todo se procesa en tu equipo»), y avisos si los fps caen por debajo de 24 o la detección se vuelve intermitente.
    - Esfuerzo: S.

### Fase 2 — Latencia, autenticidad y sonoridad (2–4 semanas)

15. **A4. Recortar la latencia de visión.**
    - Por qué: §4.3, umbral perceptible ≈30 ms; la visión es ahora el eslabón más lento.
    - Cómo:
      1. Delegado **GPU con tiempo límite** y vuelta a CPU (lo que ya promete la documentación).
      2. Mover la inferencia a un **Web Worker** (`ImageBitmap` transferible) para que la interfaz no la frene.
      3. Pedir 60 fps de forma explícita y medir los reales.
      4. Opcional: **predicción** de como máximo un fotograma (suavizado exponencial doble, con límite para no pasarse en las frenadas; §6.2.6).
      5. **Latencia constante:** programar cada objetivo en `marca de tiempo del fotograma + retardo fijo` (convertida a tiempo del `AudioContext` con `getOutputTimestamp`), en lugar de «ahora». Una latencia estable molesta menos que una mínima pero variable (§6.1.1, §6.2.7).
      6. **Autotest de latencia de cámara:** la pantalla parpadea y la propia webcam, apuntando al monitor o a un espejo, detecta el parpadeo; se mide pantalla→cámara→software.
    - Comprobar: latencia total (cámara + software + audio) registrada en el panel; objetivo < 120 ms al 90 % en escritorio.
    - Esfuerzo: L.
16. **B8. Glide logarítmico dentro del Worklet.**
    - Por qué: §3.8 #5 y §5.2 (barafael).
    - Cómo: enviar al Worklet el objetivo y la duración; interpolar `log2(f)` muestra a muestra. Facilita también la predicción de A4.
    - Esfuerzo: M.
17. **B3. Nueva voz «Heterodina» basada en arrastre de osciladores (propuesta original).**
    - Por qué: ningún theremin web simula el acoplamiento de los osciladores (§5.2), y es la explicación física del grave «zumbón» (§4.2).
    - Cómo: integrar en el Worklet la ecuación de Adler `dφ/dt = ω − K·sin φ`, con `ω = √(ω_objetivo² + K²)` para mantener la afinación, y pasar `cos φ` por la forma de onda de B1. Prototipo: `laboratorio/adler_model.py`.
    - Resultado del prototipo (K = 50 Hz): afinación correcta; H2 de −9 dB en Do2 a −20 dB en Do5 sin tablas por registro. Por sí solo es demasiado puro en medios, por eso va **combinado con B1**. Extra opcional: con `ω ≤ K` aparece el «enganche» (silencio) del theremin real en el extremo grave.
    - Comprobar: escucha comparada con grabaciones de Etherwave y RCA, y métricas de §3.4.
    - Esfuerzo: M.
18. **B5. Modo «altavoces pequeños».**
    - Por qué: §3.5 y gurov (§5.2).
    - Cómo: para fundamentales < 150 Hz, añadir armónicos (excitador psicoacústico: el oído reconstruye el fundamental ausente) y una compensación suave de sonoridad por registro.
    - Comprobar: diferencia de nivel ponderado A entre Do3 y Do5 ≤ 6 dB (hoy 9,4 dB).
    - Esfuerzo: M.
19. **A5. Modo «Antena virtual» (tono horizontal, como el físico).**
    - Por qué: autenticidad (§4.1) y ergonomía: con el tono en horizontal los codos pueden quedarse a la cintura (§7.3).
    - Cómo: dibujar una varilla vertical en pantalla; tono = distancia horizontal de la palma a la varilla, con curva de potencia linealizada en el centro (opción «linealidad» 0–100 %). Mantener el modo vertical por defecto. Si se quiere usar la distancia a la cámara, estimarla con el **tamaño aparente de la mano**, no con la z de MediaPipe (§6.2.1).
    - Esfuerzo: M.
20. **A6. Volumen más fiel y articulación rápida.**
    - Cómo: curva de respuesta del volumen configurable (amplia ↔ corta, como Claravox), gesto **puño = silencio inmediato** para staccato, y en Clásico un indicador visible cuando el volumen pasa a la pinza derecha (§3.8 #8).
    - Esfuerzo: S–M.
21. **C3. Línea de tono de los últimos 4 s** sobre la rejilla, con colores y forma para afinado/desafinado.
    - Esfuerzo: M.
22. **C9. Accesibilidad.**
    - Cómo: modo ratón/táctil/teclado (WCAG 2.5.4), nota anunciada por `aria-live` como máximo una vez por segundo, controles ≥ 44 px, contraste 3:1, `prefers-reduced-motion`.
    - Esfuerzo: M.

### Fase 3 — Aprendizaje e investigación (continuo)

23. **C7. Lecciones guiadas** con la progresión de Moog (§7.1) y modo «seguir melodía» puntuado por % del tiempo dentro de la tolerancia, midiendo sobre la altura media de cada ciclo de vibrato para **no castigar el vibrato** (§7.2, trampa 2).
24. **C8. Drone de referencia** (tónica o quinta) para practicar intervalos, distinto de «Congelar nota».
25. **C11. Recordatorio de postura y descanso** cada 10–15 min, sin retos de reflejos.
26. **A8. «Amplificador de vibrato» (idea experimental).** Detectar la oscilación de la mano en 4–8 Hz y escalar solo esa banda (×1–×3), para que un movimiento pequeño y cómodo dé un vibrato amplio. Reduce la fatiga sin perder la expresión del intérprete.
27. **A9. Salida MIDI** (pitch bend continuo + CC de volumen) para usarlo como controlador de otros instrumentos (termenvox lo hace).
28. **D1. Estudio con usuarios** antes y después de las fases 0–2 (§6.5): tareas fijas (nota objetivo, melodía con metrónomo, glissando, vibrato); métricas de error en cents en ataque y sostenido, tiempo hasta encontrar la nota, % de tiempo afinado; cuestionarios SUS, NASA‑TLX y CSI; y repetición tras varias sesiones para medir lo que se retiene sin ayudas. Sin esto, las mejoras de experiencia no se pueden demostrar.
29. **D2. Pruebas de regresión acústica.** Convertir los scripts de `laboratorio/` en tests de `npm test` para que ningún cambio vuelva a apagar el vibrato o el timbre sin que salte una alarma.

### Orden recomendado (impacto ÷ esfuerzo)

| Prioridad | Mejora | Impacto esperado |
|---|---|---|
| 1 | A1 filtro | Vibrato +6,5 dB, saltos 3,5× más rápidos, con una línea de código |
| 2 | A3/C4 ayuda de afinación | Glissandi lentos de vuelta, ayuda graduable |
| 3 | B1 + B2 timbre | Sonido más cercano a un theremin real |
| 4 | C1 + C2 afinador y rejilla | Aprender a afinar mucho antes |
| 5 | B7 optimización | Margen de CPU para todo lo demás |
| 6 | A4 latencia de visión | Del rango «difícil» al «aceptable» |
| 7 | B5 altavoces pequeños | Graves audibles en portátiles y móviles |
| 8 | B3 voz heterodina | Rasgo diferencial único |

### 9.1 Estado de implementación (4 de diciembre de 2026)

Todo lo que se puede comprobar sin una persona delante está implementado y cubierto por tests (`npm test`: 70 tests) y por pruebas en Chromium sin interfaz con cámara simulada y manos sintéticas. Las funciones que dependen del hardware real van **desactivadas por defecto** hasta probarlas con cámara.

| ID | Estado | Resultado medido o comprobación |
|---|---|---|
| A1 | Hecho | Vibrato de 6 Hz a −5 dB (antes −11,5 dB); salto de semitono al 90 % en ≤ 70 ms |
| A2 + C5 | Hecho | 2 s de quietud → σ → suavizado con ≤ 2 ¢ previstos; σ inyectada 0,0008, medida 0,0007. **Pendiente:** confirmar ≤ 2 ¢ en tres condiciones de luz reales |
| A3 / C4 | Hecho | Nota sostenida: error 26/13/0,5 ¢ con ayuda 0/50/100 %; glissando 2 st/s con 50 %: 5,8 ¢ |
| A4 | Hecho, opcional | GPU con 6 s de límite y vuelta a CPU; predicción ≤ 1 fotograma (llega antes sin pasarse más de un paso); latencia constante p90 + 4 ms. Web Worker no implementado. **Pendiente:** medir con cámara real |
| A5 | Hecho, opcional | Antena virtual en Clásico; linealidad 0–100 %; semitonos exactos con teclado en ambos ejes |
| A6 | Hecho | Curva del volumen v^(2…0,5); puño (MediaPipe real: 0,80–0,85 frente a ≥ 1,8 abierta); aviso de volumen por pinza |
| A8 | Hecho, opcional | Banda de 6 Hz ×2,5 medida ×2,1–2,7; glissando lento sin deriva (< 5 ¢) |
| A9 | Hecho, opcional | Nota + bend ±12 (RPN 0) + CC 11; legato fuera del bend; nota fuera al callar |
| B1 + B2 | Hecho | Do4: centroide y H2/H3 dentro de los objetivos; Brillo/Forma audibles |
| B3 | Hecho | Solución cerrada de Adler (error frente a RK4: 4·10⁻¹³); afinación exacta; K = 80 Hz: centroide (armónicos) en Do2 2,07 frente a 1,85 del RCA; en Do4/Do5 1,52/1,32 frente a 1,60/1,39 (algo más puro); sin aliasing (< −60 dB) |
| B4 | Hecho | Vibrato humano 6 Hz ±8 %, 34 ¢ ±20 %, entrada a 0,4 s |
| B5 | Hecho | Do5 − Do3 ponderado A: RCA 8,1 → 3,7 dB; Rockmore 9,4 → 4,8; Sci‑Fi 8,8 → 4,0 (objetivo ≤ 6). A través de un altavoz de portátil simulado (paso alto 200 Hz): Do5 − Do2 de 11,6 a 4,0 dB |
| B7 | Hecho | Worklet 5–21× más rápido |
| B8 | Hecho | Glide en log2(f): subida y bajada de octava simétricas (95 % en 65/66 ms; antes 58/73 ms); sigue avanzando en silencio |
| C1 | Hecho | Afinador con aguja, cents y símbolo |
| C2, C3, C6 | Hecho | Rejilla, estela de 4 s juzgada sobre la media de 1/6 s, zona de juego; mano perdida: centro 233 ms → 0,92 del volumen; pérdida larga → silencio a 380 ms |
| C7 | Hecho | 7 lecciones; con vibrato de ±35 ¢ la puntuación es ≥ 90 %; 60 ¢ desafinado → ≤ 5 % |
| C8 | Hecho | Referencia de tónica (+ quinta), opcional en la grabación |
| C9 | Hecho | Ratón, táctil y teclado; aria-live ≤ 1/s; controles ≥ 44 px; `prefers-reduced-motion` |
| C10 | Hecho | Aviso de privacidad antes del permiso; avisos de fps < 24, detección intermitente y poca luz con histéresis |
| C11 | Hecho | Recordatorio cada 12 min de juego |
| D1 | Documentado | Protocolo en [ESTUDIO_USUARIOS.md](ESTUDIO_USUARIOS.md); requiere participantes |
| D2 | Hecho | Tests de regresión: vibrato, saltos, ruido en reposo, espectro RCA, aliasing de todas las voces, nivel entre presets y coste del Worklet |

Hallazgos durante la implementación: la «Referencia» y «Congelar nota» compartían estado (corregido); las guías de volumen de Clásico se dibujaban en el lado equivocado (corregido); el glide en log2(f) dejaba la frecuencia quieta mientras la voz estaba en silencio, lo que habría producido un barrido al volver a sonar (corregido y con test); y con un `beta` alto del One Euro, bajar solo `minCutoff` reduce poco el ruido cuando el temblor supera ~0,0015 de la altura de imagen: por encima, la calibración avisa en vez de apagar el vibrato.

## 10. Aportaciones de este trabajo

Con honestidad: esto no es un descubrimiento científico de primer orden, pero sí aporta conocimiento **nuevo, verificable y reutilizable** por cualquiera que construya instrumentos con webcam:

1. **Primera caracterización cuantitativa (que se haya encontrado) de cómo el filtro 1€ atenúa el vibrato de la mano** en un instrumento por cámara, con su función de transferencia a 30 y 60 fps y un ajuste alternativo que mejora vibrato y latencia sin aumentar el temblor.
2. **Medida del suelo de ruido del HandLandmarker de MediaPipe** para el centroide de la palma (0,09–0,58 ‰ de la altura del encuadre según la luz), un dato que la literatura solo da de forma cualitativa.
3. **Demostración de que una atracción a escala activada por velocidad equivale a cuantización dura por debajo de su umbral**, y de que su velocidad de corrección (17–33 ms) cae por debajo del umbral de portamento perceptible.
4. **Comparación espectral entre una voz de theremin digital y modelos de referencia** construidos a partir de la documentación técnica de Moog y RCA, que deja a la vista un hueco de la literatura: no hay espectros publicados de theremines físicos.
5. **Propuesta de síntesis por arrastre de osciladores (ecuación de Adler)** como modelo físico barato del timbre heterodino, con prototipo afinado.
6. **Laboratorio abierto**: todos los scripts para repetir y ampliar las medidas.

Si se quisiera publicar (por ejemplo, en NIME), faltaría el estudio con usuarios de la mejora D1 y medir espectros de un Etherwave real con la misma metodología.

## 11. Limitaciones

1. **Sin cámara ni oídos reales.** Todo se ha medido por software; falta validar con webcam, distintos navegadores y escucha.
2. **Ruido de MediaPipe:** fotos fijas con ruido sintético. Es el suelo del detector; el temblor fisiológico de la mano, la compresión y la autoexposición lo aumentan.
3. **Sobremuestreo del WaveShaper:** aproximado con `resample_poly`; cada navegador usa sus propios filtros.
4. **Modelos de referencia del timbre:** construidos a partir de descripciones técnicas, no de espectros medidos (no existen publicados).
5. **CPU:** medida en un núcleo de servidor; en móviles el coste relativo será mayor.
6. **Literatura:** algunos artículos solo pudieron leerse en su resumen; están marcados **[resumen]**.
7. **Latencia de cámara y audio:** valores de literatura; el autotest de A4 la mediría en cada equipo.

## 12. Fuentes

Las fuentes están enlazadas en el punto exacto del texto donde se usan. Las principales, agrupadas:

**Theremines físicos:** [Physics Today](https://physicstoday.aip.org/news/playing-with-electromagnetic-waves-the-science-of-the-theremin) · [Wikipedia: Theremin](https://en.wikipedia.org/wiki/Theremin) · [Patente US1661058](https://patents.google.com/patent/US1661058A/en) · [RCA Service Notes](https://thereminvox.com/stories/tech/rca-theremin-service-notes/4/) · [RCA pitch control](https://thereminvox.com/stories/tech/the-rca-theremin-2-the-pitch-control-system/) · [theremin.us RCA](https://theremin.us/RCA/rca_theremin.html) · [Moog Etherwave, documento técnico](https://www.mikrocontroller.net/attachment/161695/HotRodEtherwav.pdf) · [Manual Etherwave](https://r2.gear4music.com/media/8/85856/download_85856.pdf) · [Manual Claravox](https://analoguehaven.com/moog-music/claravox-centennial-theremin/manual.pdf) · [SOS Etherwave](https://www.soundonsound.com/reviews/moog-etherwave) · [SOS: imitar el theremin](https://www.soundonsound.com/techniques/reproducing-theremin-sounds-using-synthesizer) · [Patente US8718823](https://patents.google.com/patent/US8718823) · [Pringle](https://thereminvox.com/stories/people/his-other-voices-an-interview-with-peter-pringle/2/)

**Digitales y código abierto:** [SOS Theremini](https://www.soundonsound.com/reviews/moog-theremini?amp) · [Synthtopia Theremini](https://synthtopia.com/?p=54536) · [OpenThereminV4](https://github.com/GaudiLabs/OpenThereminV4) · [barafael/theremin](https://github.com/barafael/theremin) · [termenvox](https://github.com/TimMikeladze/termenvox) · [gurov/theremin](https://github.com/gurov/theremin) · [theremotion](https://github.com/plule/theremotion) · [gesture-synth](https://github.com/Ekmand/gesture-synth) · [ether](https://github.com/JonathanSContreras/ether) · [Doodle Rockmore](https://doodles.google/doodle/clara-rockmores-105th-birthday/)

**Ciencia:** [Wessel & Wright 2002](https://doi.org/10.1162/014892602320582945) · [Jack et al. 2018](https://doi.org/10.1525/mp.2018.36.1.109) · [Mäki‑Patola & Hämäläinen, ICMC 2004](https://users.aalto.fi/~hamalap5/publications/icmcarticlefinal10.pdf) · [Mäki‑Patola & Hämäläinen, DAFx 2004](https://dafx.de/paper-archive/2004/P_011.PDF) · [Zhang et al. 2020, MediaPipe Hands](https://arxiv.org/abs/2006.10214) · [Casiez et al. 2012, filtro 1€](https://doi.org/10.1145/2207676.2208639) · [Skogstad et al. 2013](https://nime.org/proc/nime2013_skogstad/) · [Taranta et al. 2019](https://doi.org/10.20380/GI2019.27) · [LaViola 2003](https://doi.org/10.1145/769953.769976) · [Antoine et al. 2020](https://doi.org/10.1145/3379337.3415833) · [Reimer et al. 2023](https://doi.org/10.3389/frvir.2023.1169313) · [Perrotin & d'Alessandro 2013](https://groupeaa.lisn.upsaclay.fr/_media/membres:cda:nime13-oc.pdf) · [Hunt & Kirk 2000](https://www-media.idmil.org/media/Trends_Ircam/DOS/P.HunKir.pdf) · [Prame 1994](https://doi.org/10.1121/1.410141) · [Prame 1997](https://doi.org/10.1121/1.419735) · [Mellody & Wakefield 2000](https://doi.org/10.1121/1.428326) · [Timmers & Desain](https://www.mcg.uva.nl/mmm-2003/papers/mmm-35/mmm-35.html) · [Shonle & Horan 1980](https://doi.org/10.1121/1.383733) · [Schubert & Wolfe 2013](https://newt.phys.unsw.edu.au/jw/reprints/portamento.pdf) · [Kunchur 2023](https://doi.org/10.1016/j.apacoust.2023.109507) · [Wanderley & Orio 2002](https://doi.org/10.1162/014892602320582981) · [Johnson et al. 2020](https://doi.org/10.1007/s10055-019-00388-8) · [Bachhuber & Steinbach 2016](https://doi.org/10.1109/ICIP.2016.7532735) · [Wagh et al. 2024](https://doi.org/10.2196/56682)

**Interfaz y aprendizaje:** [Manual Theremini](https://www.bax-shop.nl/downloads/products/9000-0009-1320/moog_theremini_manual_5_30.pdf) · [Carolina Eyck](https://carolinaeyck.com/method) · [Xiao & Fdili Alaoui, DIS'24](https://ualresearchonline.arts.ac.uk/id/eprint/22804/1/dis24-XioaXiao-compress%C3%A9.pdf) · [VRMin, NIME 2017](https://homes.create.aau.dk/dano/nime17/papers/0029/paper0029.pdf) · [ICMC|SMC 2014](https://speech.di.uoa.gr/ICMC-SMC-2014/images/VOL_2/1693.pdf) · [Consumed Endurance, CHI 2014](https://www.lri.fr/~anab/teaching/evaluation/papers/consumed-endurance.pdf) · [Meta, buenas prácticas de manos](https://developers.meta.com/horizon/design/hands-best-practices/) · [WCAG 2.5.4](https://www.w3.org/WAI/WCAG22/Understanding/motion-actuation) · [AUMI](https://apps.apple.com/us/app/id647002265) · [EyeHarp](https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2016.00906/full)

## Apéndice A. Cómo repetir las medidas

Requisitos: Node 22 y Python 3 con `numpy`, `scipy` y `matplotlib` (y `mediapipe` + `Pillow` solo para las medidas de visión). Los scripts importan el código real desde `../../../src/`, así que deben ejecutarse **desde esta carpeta dentro del repositorio**:

```bash
cd docs/investigacion/laboratorio
mkdir -p out
node control_lab.mjs            # §3.1, §3.3: vibrato, jitter, saltos, escala, volumen
node control_lab2.mjs           # §3.3 glissando acotado y barrido de parámetros del filtro
node filt3.mjs                  # §3.2: filtro actual vs propuestas con el ruido medido
node step2.mjs                  # §3.1: respuesta a saltos incluida la rampa de audio
node vib_curves.mjs             # figura 1
node render_worklet.mjs         # renderiza el AudioWorklet real + banco de CPU (§3.7)
python3 analyze_audio.py        # §3.4: espectros y ecualización
python3 analyze_level.py        # §3.5–3.6: sonoridad por registro y motor de respaldo
python3 ref_models.py           # §4.2: modelos de referencia RCA/Etherwave
node optimized_worklet_proto.mjs  # §3.7: prototipo optimizado (precisión y velocidad)
python3 adler_model.py          # mejora B3: voz por arrastre de osciladores
python3 figures.py              # regenera las figuras de img/
# Visión (necesita una carpeta con hand_landmarker.task y fotos de manos):
python3 -I mp_jitter2.py <carpeta_datos>
```

Los resultados numéricos obtenidos para este informe están en `laboratorio/resultados/` (JSON), para comparar con una nueva ejecución.

Las fotos de prueba y el modelo están en el almacenamiento público de MediaPipe (`storage.googleapis.com/mediapipe-assets/thumb_up.jpg`, `pointing_up.jpg`, `victory.jpg`, `fist.jpg`); el modelo es el mismo que `assets/hand_landmarker.task`.
