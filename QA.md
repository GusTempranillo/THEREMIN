# QA de producción — Theremin Web 3

## Matriz mínima

| Plataforma | Navegador | Cámara | Audio | Tracking | Grabación | WAV | Reinicio |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Windows | Chrome | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ |
| Windows | Edge | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ |
| Windows | Firefox | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ |
| macOS | Safari | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ |
| iPhone/iPad | Safari | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ |
| Android | Chrome | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ |

## Recorrido

1. Abrir la URL HTTPS en una ventana privada y conceder cámara.
2. Verificar GPU o fallback CPU sin errores visibles.
3. Confirmar el arranque: Dúo, Libre, Clásico — RCA/Rockmore, Cabinet desactivado,
   perfil Webcam cómoda (Do3–Do6) y reverb según el sonido (RCA ≈ 0).
4. Mover la derecha lentamente de abajo arriba en Libre: no deben oírse notas,
   mesetas, escalones ni cambios tímbricos discretos a 30 o 60 FPS.
5. Mover la mano horizontalmente a altura constante: el tono no debe cambiar.
   Con la mano quieta, el afinador no debe bailar más de ±2 ¢; un vibrato
   pequeño de muñeca/antebrazo debe oírse claramente.
6. Calibrar cuatro poses y comprobar que persisten tras recargar; para seis
   octavas debe rechazarse un recorrido vertical excesivamente corto.
7. Cruzar las manos varias veces sin intercambio de roles y tapar una mano
   durante un solo frame: no debe producir un salto ni un clic.
   Pausar o bloquear la pista de vídeo más de 260 ms: el sonido debe apagarse y
   reanudarse sin salto cuando vuelvan los fotogramas.
8. Probar RCA, Rockmore, Cabinet, Sci‑Fi y Órbita prismática.
9. Cambiar entre 1, 3,5, 5, 6 y 7 octavas; comprobar extremos y continuidad.
10. Probar Cromática, Pentatónica, Mayor y menor con el sonido Rockmore y la
    Ayuda a 0, 50 y 100 %: con 50 % un glissando lento no debe sonar a escalera
    y el vibrato debe mantenerse; al parar, la nota se coloca en su sitio en
    ~0,1–0,2 s (50 % corrige la mitad del error; 100 %, todo).
10b. Ciencia ficción: el vibrato entra a ~0,4 s de cada nota, no suena
    mecánico y desaparece si haces vibrato con la mano.
10c. Referencia: Tónica y Tónica + quinta deben sonar suaves y cambiar con la
    Tónica; Apagada se desvanece. Grabar 5 s con y sin «Incluir en la grabación»:
    la referencia solo debe oírse en la primera. Libre (o 0 %) debe volver inmediatamente al tono exacto.
11. Activar entrenamiento, XY, drone y reproducción de gestos.
12. Cambiar de cámara; detener y reiniciar tres veces.
13. Grabar 30 s, reproducir WebM, generar WAV y compartir en móvil.
14. Mantener una sesión de 10 min observando temperatura, CPU y deriva.
15. Abrir desde Configuración los tres documentos; deben aparecer en pestañas
    nuevas sin detener la cámara ni el audio de la app.
16. En cada documento probar buscador (también sin tildes), índice, atrás/adelante,
    enlaces entre documentos, copia de ancla, imprimir/PDF y volver a la app.
17. En Historia filtrar las cinco épocas; en Especificaciones mover los
    laboratorios de rango/latencia; en Manual cambiar las tres rutas de práctica.
18. Repetir la biblioteca a 320, 375, 768, 1024 y 1440 px, zoom 200 %, teclado,
    reducción de movimiento y JavaScript desactivado. Solo las tablas pueden
    tener scroll horizontal contenido.

## Métricas objetivo

- Sin excepciones en consola.
- Sin clics al cambiar de preset/cabinet.
- Barrido Libre estrictamente monótono y sin sample-and-hold perceptible.
- Tracking estable ≥ 24 FPS en móvil medio y ≥ 30 FPS en escritorio.
- Latencia `baseLatency + outputLatency` registrada; objetivo cableado < 50 ms.
- Sin streams de cámara activos después de Detener.
- Sin 404 en `docs/*.html`, `docs.css` o `docs.js`; todos los fragmentos internos
  deben resolver y el contenido esencial debe seguir legible sin JavaScript.
