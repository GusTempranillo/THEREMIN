// =============================================================================
// latency.js — latencia constante por marca de tiempo (mejora A4, opcional)
// =============================================================================
// Una latencia estable molesta menos que una mínima pero variable (informe
// interno, §6.1.1 y §6.2.7). En lugar de aplicar cada fotograma «ahora», se
// programa en «momento del fotograma + retardo fijo», con el retardo igual al
// percentil 90 de lo que tardan los fotogramas en llegar (más un margen). Los
// fotogramas más lentos que eso se aplican en cuanto llegan.
// =============================================================================

export const CONSTANT_LATENCY = {
  windowSeconds: 3,
  percentile: 0.9,
  marginSeconds: 0.004,
  minSeconds: 0.005,
  maxSeconds: 0.08,
};

// Convierte un instante de performance.now() (ms) al reloj del AudioContext
// con getOutputTimestamp(). Devuelve null si el navegador aún no lo sabe.
export function contextTimeFor(performanceMs, outputTimestamp) {
  if (!outputTimestamp || !(outputTimestamp.performanceTime > 0)) return null;
  if (!Number.isFinite(performanceMs)) return null;
  return outputTimestamp.contextTime + (performanceMs - outputTimestamp.performanceTime) / 1000;
}

export class ConstantLatency {
  constructor(options = {}) {
    this.options = { ...CONSTANT_LATENCY, ...options };
    this.reset();
  }

  reset() {
    this.samples = []; // { now, age }
    this.delay = this.options.minSeconds;
  }

  // frameTime y now en segundos del AudioContext. Devuelve el instante en el
  // que debe sonar el fotograma.
  schedule(frameTime, now) {
    if (!Number.isFinite(frameTime) || !Number.isFinite(now)) return now;
    const o = this.options;
    const age = now - frameTime;
    this.samples.push({ now, age });
    while (this.samples.length && this.samples[0].now < now - o.windowSeconds) this.samples.shift();
    const ages = this.samples.map((s) => s.age).sort((a, b) => a - b);
    const p = ages[Math.min(ages.length - 1, Math.floor(ages.length * o.percentile))];
    this.delay = Math.min(o.maxSeconds, Math.max(o.minSeconds, p + o.marginSeconds));
    return Math.max(now, frameTime + this.delay);
  }
}
