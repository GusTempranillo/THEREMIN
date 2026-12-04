// =============================================================================
// midiOut.js — salida Web MIDI opcional (mejora A9)
// =============================================================================
// Convierte el theremin en controlador de otros instrumentos: nota MIDI más
// cercana + pitch bend continuo (rango ±12 semitonos, fijado por RPN 0) y
// volumen como CC 11 (expresión). Si la nota se aleja más del rango de
// bend, se vuelve a atacar en legato. Todo es local: Web MIDI no envía nada
// fuera del equipo.
// =============================================================================

export const MIDI_OUT = { channel: 0, bendRange: 12, noteOnAmplitude: 0.04, noteOffAmplitude: 0.02 };

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Mensajes de configuración: RPN 0 (sensibilidad de pitch bend) = bendRange.
export function midiSetupMessages(channel = MIDI_OUT.channel, bendRange = MIDI_OUT.bendRange) {
  const cc = 0xb0 | channel;
  return [[cc, 101, 0], [cc, 100, 0], [cc, 6, bendRange], [cc, 38, 0], [cc, 101, 127], [cc, 100, 127]];
}

// Estado puro: { note, bend, expression }. Devuelve { state, messages }.
export function midiStep(prev, midiFloat, amplitude, opts = MIDI_OUT) {
  const state = { note: prev?.note ?? null, bend: prev?.bend ?? 8192, expression: prev?.expression ?? -1 };
  const messages = [];
  const ch = opts.channel;
  const sounding = Number.isFinite(midiFloat)
    && amplitude >= (state.note == null ? opts.noteOnAmplitude : opts.noteOffAmplitude);
  if (!sounding) {
    if (state.note != null) messages.push([0x80 | ch, state.note, 0]);
    state.note = null;
    return { state, messages };
  }
  const expression = clamp(Math.round(amplitude * 127), 0, 127);
  if (expression !== state.expression) {
    messages.push([0xb0 | ch, 11, expression]);
    state.expression = expression;
  }
  let note = state.note;
  if (note == null || Math.abs(midiFloat - note) > opts.bendRange - 0.5) {
    const next = clamp(Math.round(midiFloat), 0, 127);
    // Legato: la nueva entra antes de soltar la anterior.
    const bend = clamp(Math.round(8192 + ((midiFloat - next) / opts.bendRange) * 8192), 0, 16383);
    messages.push([0xe0 | ch, bend & 0x7f, bend >> 7]);
    messages.push([0x90 | ch, next, 100]);
    if (note != null) messages.push([0x80 | ch, note, 0]);
    state.note = next;
    state.bend = bend;
    return { state, messages };
  }
  const bend = clamp(Math.round(8192 + ((midiFloat - note) / opts.bendRange) * 8192), 0, 16383);
  if (bend !== state.bend) {
    messages.push([0xe0 | ch, bend & 0x7f, bend >> 7]);
    state.bend = bend;
  }
  return { state, messages };
}

export class MidiOutput {
  constructor() {
    this.access = null;
    this.port = null;
    this.state = null;
  }

  static supported() { return typeof navigator !== "undefined" && "requestMIDIAccess" in navigator; }

  // Pide permiso (el navegador lo pregunta) y devuelve la lista de salidas.
  async open() {
    this.access = await navigator.requestMIDIAccess({ sysex: false });
    return [...this.access.outputs.values()].map((o) => ({ id: o.id, name: o.name }));
  }

  select(id) {
    this.panic();
    this.port = id ? this.access?.outputs.get(id) ?? null : null;
    this.state = null;
    if (this.port) for (const m of midiSetupMessages()) this.port.send(m);
  }

  send(midiFloat, amplitude) {
    if (!this.port) return;
    const { state, messages } = midiStep(this.state, midiFloat, amplitude);
    this.state = state;
    for (const m of messages) this.port.send(m);
  }

  panic() {
    if (this.port && this.state?.note != null) this.port.send([0x80 | MIDI_OUT.channel, this.state.note, 0]);
    if (this.port) this.port.send([0xb0 | MIDI_OUT.channel, 123, 0]); // todas las notas fuera
    this.state = null;
  }

  close() {
    this.panic();
    this.port = null;
  }
}
