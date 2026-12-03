# Instrucciones de agentes

Las instrucciones completas para trabajar en este proyecto están en
[`agents.md`](agents.md). También debe leerse [`HANDOFF.md`](HANDOFF.md) antes
de modificar código.

Resumen obligatorio:

- revisar el código real antes de cambiarlo;
- conservar la separación tracking → mapeo → audio → UI;
- mantener el delegado de MediaPipe estable (hoy CPU; GPU con respaldo es la
  mejora A4 del plan), timestamps crecientes y automatización Web Audio;
- antes de tocar audio, tracking o escala, leer el plan de mejoras en
  `docs/investigacion/INFORME.md` §9 y ejecutar `npm test`;
- no subir secretos, `.claude/`, grabaciones ni configuraciones privadas;
- ejecutar `node --check` sobre los módulos antes de entregar;
- probar cámara, audio, tracking y grabación en `localhost` y HTTPS;
- no usar `git push --force` salvo petición explícita.
