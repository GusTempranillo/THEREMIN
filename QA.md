# QA de producción — Theremin Web 3

## Matriz mínima

Usar una copia de la matriz para `http://localhost:8000` y otra para el despliegue HTTPS. Anotar
la URL, la versión, el navegador y el dispositivo de cada prueba. Para probar en local, ejecutar
`python -m http.server 8000` desde la raíz del proyecto.

| Plataforma | Navegador | Cámara | Audio | Tracking | Grabación | WAV | Reinicio |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Windows | Chrome | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ |
| Windows | Edge | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ |
| Windows | Firefox | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ |
| macOS | Safari | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ |
| iPhone/iPad | Safari | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ |
| Android | Chrome | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ |

## Recorrido

1. Abrir la URL de prueba en una ventana privada sin preferencias del sitio. Pulsar **EMPEZAR**
   y conceder acceso a la cámara.
2. Con **Aceleración GPU (experimental)** desactivada, comprobar que el seguimiento arranca en
   CPU. Detener, activar la casilla y repetir. La cabecera debe mostrar **GPU** si está disponible
   o **CPU (respaldo)** si falla. Comparar FPS en el mismo dispositivo y con la misma luz.
   Comprobar el audio y la grabación con ambos motores.
3. Confirmar el arranque de fábrica en la banda bajo el vídeo: **Dúo**, **Libre**, **Ciencia
   ficción**, **5,3 octavas por mano** y **Reverb 5/10**. El altavoz 1929 arranca desactivado.
   En Dúo, la mano izquierda parte de Do2 y la derecha de Do4. Abrir los dedos que forman la
   pinza para dar volumen y juntarlos para silenciar cada voz.
4. En Dúo y Libre, mover una mano de abajo arriba y comprobar que el tono sube de forma continua. Después moverla en horizontal a la misma altura y comprobar que el tono se mantiene.
5. En Clásico y Libre, mover la derecha hacia el borde derecho dentro del 75 % derecho de la imagen. El tono debe subir suavemente. Cambiar solo su altura debe conservar el tono. Subir y bajar la izquierda debe cambiar el volumen.
6. En **Clásico → Avanzado → Rango de notas**, elegir **Concierto** (seis octavas). Al calibrar,
   comprobar que se rechaza un recorrido horizontal demasiado corto. Después completar las cuatro
   poses con un recorrido válido y comprobar que la calibración se conserva al recargar.
7. Cruzar las manos varias veces sin intercambio de roles y tapar una mano
   durante un solo frame: no debe producir un salto ni un clic.
   Al interrumpir la llegada de fotogramas durante al menos 400 ms, ambas voces deben
   silenciarse. Al recuperar el vídeo, comprobar que vuelven a responder sin un salto audible.
8. Probar los cuatro timbres del selector. Cambiar a **RCA clásico** y a **Rockmore de
   concierto** debe activar Clásico. Cambiar a **Ciencia ficción** y a **Órbita prismática**
   debe activar Dúo. Rockmore usa el timbre de la muestra A con reverb inicial en 0 y altavoz
   de época desactivado. Si se dispone de una IR, probar su carga desde Avanzado.
   Con Órbita prismática, pulsar **Clásico** y comprobar que el timbre pasa a **RCA clásico**.
   Con Rockmore de concierto, pulsar **Dúo** y comprobar que pasa a **Ciencia ficción**.
   Pulsar el modo activo y comprobar que se conserva su timbre compatible.
9. Probar el deslizador **Octavas** en Dúo y Clásico, con los extremos **1** y **5,3** y un paso
   intermedio de **0,1**. Confirmar que el grave se mantiene al mover el deslizador y que se
   extiende el recorrido de ambas manos en Dúo. Comprobar por separado que el perfil Concierto
   sigue ofreciendo Do1–Do7 en Clásico.
10. Probar Cromática, Pentatónica, Mayor y menor con Rockmore. Al volver a Libre, comprobar que
    desaparece la atracción a las notas. Cambiar la escala, las octavas y la reverb, y recargar
    la página. Deben volver a Libre, 5,3 octavas y 5/10, con el altavoz desactivado. Confirmar
    que el modo, el timbre, la tónica y la calibración guardados se conservan.
11. Tocar y comprobar que el afinador aparece automáticamente en cada tarjeta que da tono (las
    dos en Dúo y la derecha en Clásico). Después abrir una lección desde **Lecciones guiadas**
    en el pie.
12. Si hay varias cámaras, cambiar de dispositivo y comprobar que se recupera el seguimiento.
    Repetir tres veces el ciclo **Detener → EMPEZAR**. En **Reiniciar sesión**, elegir
    **Cancelar** para comprobar que se reinicia la sesión con los ajustes actuales. Probar
    **Aceptar** por separado para verificar el restablecimiento.
13. Grabar 30 s con **Grabar** y detener la toma con el mismo botón. Comprobar que el
    reproductor contiene la mezcla sintetizada y que **Descargar WAV** guarda un archivo
    reproducible si el navegador puede convertir la grabación. Si falta la descarga, anotar el
    navegador y comprobar si la toma se puede reproducir.
14. Mantener una sesión de 10 min observando temperatura, CPU y deriva.
15. Abrir desde Biblioteca los tres documentos; deben aparecer en pestañas
    nuevas sin detener la cámara ni el audio de la app.
16. En cada documento probar buscador (también sin tildes), índice, atrás/adelante,
    enlaces entre documentos, copia de ancla, imprimir/PDF y volver a la app.
17. En Historia, filtrar las cinco épocas. En Especificaciones, probar los laboratorios de rango
    y latencia. En el Manual en español, cambiar entre las tres rutas de práctica y comprobar
    que las instrucciones de arranque, controles y grabación coinciden con la app.
18. Repetir la biblioteca a 320, 375, 768, 1024 y 1440 px, zoom 200 %, teclado,
    reducción de movimiento y JavaScript desactivado. Solo las tablas pueden
    tener scroll horizontal contenido.
19. Activar **Teclado** en la banda de configuración. En Dúo debe verse uno por mano y en
    Clásico, uno arriba alineado con el campo de tono. Comprobar que se ilumina la tecla que suena y que su posición
    coincide con la línea de la lección. Desactivar **Teclado** y recargar para comprobar que la
    elección se conserva.
20. Pulsar 🌐 English en el inicio y en la cabecera: toda la página, los avisos,
    las lecciones (presentación, práctica y resultado) y la calibración deben
    salir en inglés, con notas C D E; 🌐 Español lo devuelve todo. Recargar
    debe conservar el idioma. La Biblioteca debe abrir `docs/*-en.html`, y cada
    documento debe enlazar a su versión en el otro idioma.

## Métricas objetivo

- Sin excepciones en consola.
- Sin clics al cambiar de preset/cabinet.
- Barrido Libre estrictamente monótono y sin sample-and-hold perceptible.
- Tracking estable ≥ 24 FPS en móvil medio y ≥ 30 FPS en escritorio.
- Latencia `baseLatency + outputLatency` registrada; objetivo cableado < 50 ms.
- Sin streams de cámara activos después de Detener.
- Sin 404 en `docs/*.html`, `docs.css` o `docs.js`; todos los fragmentos internos
  deben resolver y el contenido esencial debe seguir legible sin JavaScript.
