# Instrucciones de agentes

Las instrucciones completas para trabajar en este proyecto están en
[`agents.md`](agents.md). También debe leerse [`HANDOFF.md`](HANDOFF.md) antes
de modificar código.

Resumen obligatorio:

- revisar el código real antes de cambiarlo;
- conservar la separación tracking → mapeo → audio → UI;
- mantener el delegado de MediaPipe estable (CPU por defecto; GPU opcional con
  respaldo a CPU), timestamps crecientes y automatización Web Audio;
- al cambiar `theremin-worklet.js`, subir la versión `?v=` en `audioEngine.js`;
- las ayudas visuales y de afinación deben poder retirarse (§7.2 del informe);
- antes de tocar audio, tracking o escala, leer el plan de mejoras en
  `docs/investigacion/INFORME.md` §9 y ejecutar `npm test`;
- no subir secretos, `.claude/`, grabaciones ni configuraciones privadas;
- ejecutar `node --check` sobre los módulos antes de entregar;
- probar cámara, audio, tracking y grabación en `localhost` y HTTPS;
- no usar `git push --force` salvo petición explícita.
