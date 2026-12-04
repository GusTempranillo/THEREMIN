# Protocolo de estudio con usuarios (mejora D1)

Documento interno. Complementa el [informe](INFORME.md) (§6.5 y §9, D1). Sin este estudio, las mejoras de experiencia no se pueden demostrar: los tests comprueban que el instrumento hace lo que se diseñó, no que la gente aprenda antes ni se canse menos.

## 1. Preguntas e hipótesis

| # | Pregunta | Hipótesis | Medida principal |
|---|---|---|---|
| H1 | ¿Las guías (rejilla + estela) mejoran la afinación al practicar? | Menor error en el ataque con guías al 70 % que sin guías | Error absoluto en cents, 300–600 ms tras empezar la nota |
| H2 | ¿Se aprende algo que perdure sin guías? | La retención sin ayudas tras 3 sesiones es mejor en el grupo que las fue retirando por etapas (70 → 30 → 0 %) que en el que las tuvo siempre al 70 % | Error en la tarea T5 (sin ayudas) en la sesión 3 |
| H3 | ¿La ayuda de afinación al 50 % acelera encontrar la nota sin anular la expresión? | Menos tiempo hasta la nota; profundidad de vibrato igual que al 0 % | Tiempo hasta entrar en ±25 ¢ y quedarse 300 ms; profundidad de vibrato en T4 |
| H4 | ¿La antena virtual cansa menos que el tono vertical? | Menor carga física percibida | NASA‑TLX (demanda física), escala de Borg CR10 de hombro |
| H5 | ¿El instrumento es usable y apoya la creatividad? | SUS ≥ 68 y CSI ≥ 60 en la sesión 3 | SUS, CSI |

## 2. Diseño

- **Dentro de sujetos** para H1, H3 y H4 (cada persona prueba todas las condiciones), con orden contrabalanceado en **cuadrado latino**.
- **Entre sujetos** para H2: dos grupos asignados al azar y equilibrados por experiencia musical (retirada por etapas frente a guías fijas).
- **Tres sesiones** de 45 min en 1–2 semanas, con al menos un día entre sesiones.

### Condiciones

| Código | Guías | Ayuda de afinación | Eje del tono |
|---|---|---|---|
| A | 0 % | 0 % (Libre) | Vertical |
| B | 70 % | 0 % | Vertical |
| C | 70 % | 50 % (escala Mayor) | Vertical |
| D | 70 % | 0 % | Antena virtual (linealidad 100 %) |

## 3. Participantes

- **N = 16 principiantes** (sin experiencia con theremin), 8 por grupo para H2. Con N = 16 y diseño dentro de sujetos se detecta un efecto d ≈ 0,75 (α = 0,05, potencia 0,8). Si el piloto muestra efectos menores, ampliar a 24.
- **4 personas con experiencia** (theremin, violín o canto) como referencia, fuera del análisis de hipótesis.
- Exclusión: dolor de hombro o muñeca, o no poder estar de pie 10 min seguidos.
- Registrar: edad (por tramos), mano dominante, años de formación musical, oído (autodeclarado), gafas.

## 4. Montaje (igual en todas las sesiones)

- Webcam 720p a 30 fps o más, a la altura del pecho y a 1–1,2 m. Luz frontal ≥ 300 lux, sin ventana detrás.
- Portátil con **auriculares cerrados** (los altavoces se prueban aparte, ver §9).
- La versión exacta de la app (hash de git) y estos ajustes: Clásico, sonido **Clásico — RCA/Rockmore**, perfil **Webcam cómoda (Do3–Do6)**, calibración guiada al inicio de cada sesión, Experimental desactivado.
- De pie, con una marca en el suelo.

## 5. Tareas

| Tarea | Descripción | Duración |
|---|---|---|
| T1 Nota objetivo | 10 notas al azar de Do Mayor dentro de Do4–Do5; se oye cada nota 1 s y después hay 4 s para encontrarla y mantenerla | 1 min |
| T2 Melodía | Lección 6 («Himno de la alegría», 84 bpm) | 15 s × 2 |
| T3 Glissando | Do4 → Sol4 en 2 s y vuelta, 4 veces, guiado por la línea objetivo | 30 s |
| T4 Vibrato | Mantener Sol4 5 s con vibrato propio | 3 × 5 s |
| T5 Retención | T1 con guías al 0 % y ayuda al 0 % | 1 min |

Orden por sesión: calibración → 3 min de práctica libre → T1–T4 en las condiciones que tocan (cuadrado latino) → T5 → cuestionarios.

## 6. Medidas

- **Error de ataque:** media del valor absoluto, en cents, de la altura media de 1/6 s entre 300 y 600 ms después del inicio de cada nota.
- **Error sostenido:** igual, desde 600 ms hasta el final de la nota.
- **Tiempo hasta la nota:** desde que suena la nota de referencia hasta entrar en ±25 ¢ y quedarse 300 ms.
- **% de tiempo afinado:** la puntuación de las lecciones (±40 ¢, sin la llegada).
- **Vibrato:** frecuencia y profundidad (pico a pico / 2) por FFT de la altura en T4.
- **Glissando:** continuidad (mayor salto entre fotogramas) y desviación respecto a la línea objetivo.
- **Técnicas:** fps medios, pérdidas de mano por minuto, luminancia media (los avisos de la app ya lo calculan).
- **Cuestionarios:** SUS (usabilidad), NASA‑TLX sin ponderar (carga), CSI (apoyo a la creatividad), Borg CR10 de hombro y tres preguntas abiertas (qué ayudó, qué molestó, qué cambiarías).

## 7. Registro de datos

- Activar **Grabar** (audio WAV) y la **grabación de gestos** (JSON) en cada tarea; nombrar los archivos `P07_S2_T1_C.json`.
- El vídeo **no se graba**: la app lo procesa en el navegador y no lo guarda. Así se informa en el consentimiento.
- Analizar con los scripts de `laboratorio/` (frecuencia frente al tiempo desde el JSON de gestos, o desde el WAV con `analyze_audio.py`).

## 8. Análisis

- Modelos lineales mixtos: medida ~ condición × sesión + (1 | participante) + (1 | nota). Comparaciones planificadas: B frente a A (H1), C frente a B (H3), D frente a B (H4).
- H2: modelo con grupo × sesión sobre T5.
- Cuestionarios: Wilcoxon por pares con corrección de Holm.
- Informar tamaños de efecto con intervalos de confianza del 95 %, no solo valores p.
- **Preinscribir** hipótesis y análisis (por ejemplo, en OSF) antes del primer participante.

## 9. Medida aparte: altavoces pequeños (B5)

Con 8 personas, escucha a ciegas en un portátil (sus altavoces, volumen fijo): pares Do2/Do5 y Do3/Do5 con el modo apagado y encendido, en orden aleatorio. Pregunta: «¿cuál suena más fuerte?» y «¿se oye la nota grave?». Objetivo: con el modo encendido, la nota grave se identifica en ≥ 80 % de los ensayos.

## 10. Ética y privacidad

- Consentimiento informado por escrito; se puede abandonar en cualquier momento sin dar razones.
- Datos seudonimizados (código P01…); la tabla de correspondencia se guarda aparte y se borra al cerrar el estudio.
- Solo se conservan audio, gestos y cuestionarios; nada de vídeo.
- Pausas de 1 min entre bloques (la app ya recuerda descansar cada 12 min).
- Si el centro lo exige, pasar por su comité de ética antes de empezar.

## 11. Piloto

Dos personas antes del estudio para ajustar tiempos, la dificultad de T1 (que nadie acierte el 100 % ni el 0 %) y comprobar que los archivos se nombran y analizan bien.

## 12. Amenazas a la validez

- **Aprendizaje entre condiciones:** contrabalanceo y práctica libre inicial.
- **Hardware distinto:** mismo equipo para todos; registrar fps y luz.
- **Efecto novedad** de la antena virtual: comparar también en la sesión 3.
- **Ruido de la cámara:** la calibración mide el temblor; excluir sesiones con fps < 24 o > 2 pérdidas de mano por minuto.

## 13. Lista de material

- [ ] Portátil, webcam 720p/30 fps, auriculares cerrados, luxómetro (o app de móvil)
- [ ] Marca en el suelo y cinta métrica
- [ ] Consentimientos impresos y cuestionarios (SUS, NASA‑TLX, CSI, Borg)
- [ ] Hoja de orden de condiciones por participante (cuadrado latino)
- [ ] Carpeta de datos por participante y copia de seguridad diaria
