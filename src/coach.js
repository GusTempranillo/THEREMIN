// =============================================================================
// coach.js — la guía de las lecciones, junto a la imagen de la cámara
// =============================================================================
// Flujo: elegir lección (lista del panel) → presentación con consejos y
// «Escuchar» → práctica guiada nota a nota → estrellas y consejos → repetir o
// siguiente. Mientras dura la lección, la guía ocupa el sitio de las tarjetas
// de las manos (así no tapa ninguna mano y funciona con los paneles plegados). La lógica (cuándo avanza una nota, qué decir) está en lessons.js.
// No cambia ningún ajuste: si la escala elegida no tiene las notas de la
// lección, lo avisa en la presentación.
// =============================================================================

import {
  GENERAL_TIPS, LESSONS, LESSON_SCALES, coachMessage, createLesson, fmt, glideSeconds, lessonAdvice,
  lessonById, midiName, noteText, pick,
} from "./lessons.js";
import { t } from "./i18n.js";

const TIP_SECONDS = 9;
const byId = (id) => document.getElementById(id);
const starsText = (n) => "★".repeat(n) + "☆".repeat(3 - n);

export class LessonCoach {
  // getBaseMidi(lesson): MIDI de la tónica de la lección en el rango actual.
  // getContext(): { mode, scale, scaleLabel } del instrumento.
  // playNotes(score, onNote): Promise; toca la demostración. score = [{ midi,
  // hold, slide }]: slide > 0 = llegar a esa nota deslizando en slide s.
  // stopNotes(): corta la demostración. onOpen(): al abrir la guía.
  // setMode(mode): cambia a Dúo o Clásico (solo si lo pide quien toca).
  // loadProgress()/saveProgress(p): { [id]: mejores estrellas }.
  constructor({ getBaseMidi, getContext, playNotes, stopNotes, onOpen, setMode, loadProgress, saveProgress } = {}) {
    this.setMode = setMode ?? null;
    this.getBaseMidi = getBaseMidi;
    this.getContext = getContext ?? (() => ({ mode: "duo", scale: "free" }));
    this.playNotes = playNotes;
    this.stopNotes = stopNotes ?? (() => {});
    this.onOpen = onOpen ?? (() => {});
    this.saveProgress = saveProgress ?? (() => {});
    this.progress = loadProgress?.() ?? {};
    this.phase = "closed"; // closed | intro | live | done
    this.listening = false;
    this.def = null;
    this.lesson = null;
    this.snap = null;
    this.demoMidi = null;
    this.tipIndex = 0;
    this.tipClock = 0;
    this._keys = {};
    this.selected = null; // botón elegido con el teclado (← → y Espacio)
    this.el = {
      root: byId("coach"),
      title: byId("coachTitle"),
      label: byId("coachLabel"),
      step: byId("coachStep"),
      close: byId("coachCloseBtn"),
      intro: byId("coachIntro"),
      goal: byId("coachGoal"),
      tips: byId("coachTips"),
      start: byId("coachStartBtn"),
      mode: byId("coachModeBtn"),
      listen: byId("coachListenBtn"),
      live: byId("coachLive"),
      note: byId("coachNote"),
      next: byId("coachNext"),
      msg: byId("coachMsg"),
      hold: byId("coachHoldBar"),
      dots: byId("coachDots"),
      tip: byId("coachTip"),
      listenNote: byId("coachListenNoteBtn"),
      skip: byId("coachSkipBtn"),
      done: byId("coachDone"),
      stars: byId("coachStars"),
      summary: byId("coachSummary"),
      advice: byId("coachAdvice"),
      retry: byId("coachRetryBtn"),
      nextLesson: byId("coachNextBtn"),
      list: byId("lessonList"),
    };
  }

  get running() { return this.phase === "live"; }
  get active() { return this.phase !== "closed"; }

  // Nota objetivo para dibujar sobre el vídeo (o null).
  // En «Dos voces» lleva además left: { midi, next, status } para la izquierda.
  get target() {
    if (this.listening && this.demoMidi != null) {
      const left = this.demoLeft != null ? { midi: this.demoLeft, status: "demo", hold: 0 } : null;
      return { midi: this.demoMidi, status: "demo", hold: 0, left };
    }
    if (this.phase === "intro" && this.lesson) {
      const left = this.lesson.leftTargets ? { midi: this.lesson.leftTargets[0], status: null, hold: 0 } : null;
      return { midi: this.lesson.targets[0], status: null, hold: 0, left };
    }
    if (this.phase !== "live" || !this.lesson || this.lesson.done) return null;
    if (this.def.kind === "duo") {
      const snap = this.snap ?? {};
      return {
        midi: this.lesson.target, next: this.lesson.next, status: snap.rightStatus ?? null, hold: snap.hold ?? 0,
        left: { midi: this.lesson.leftTarget, next: this.lesson.leftNext, status: snap.leftStatus ?? null, hold: snap.hold ?? 0 },
      };
    }
    if (this.def.kind === "volume") {
      return { midi: this.lesson.target, status: this.snap?.rightStatus ?? null, hold: this.snap?.hold ?? 0 };
    }
    // En los glissandi, tras un fallo se vuelve a la nota de salida: esa es la
    // línea llena y el destino queda discontinuo.
    const display = this.lesson.displayTarget ?? this.lesson.target;
    return {
      midi: display,
      next: display !== this.lesson.target ? this.lesson.target : this.lesson.next,
      status: this.snap?.status ?? null,
      hold: this.snap?.hold ?? 0,
    };
  }

  // Lo que toca «Escuchar»: la lección entera (con sus glissandi)…
  _lessonScore() {
    const lesson = this.lesson;
    if (!lesson) return [];
    const glide = this.def.glide;
    if (this.def.kind === "volume") return [{ midi: lesson.targets[0], swell: 2, hold: 0.3 }];
    return lesson.targets.map((midi, i) => {
      const left = lesson.leftTargets?.[i];
      if (left != null) return { midi, left, hold: 1 };
      return glide && i > 0 ? { midi, slide: glideSeconds(glide), hold: 0.6 } : { midi, hold: 0.55 };
    });
  }

  // …o solo la nota (o el glissando) que toca ahora.
  _noteScore() {
    const lesson = this.lesson;
    if (!lesson || lesson.done) return [];
    if (this.def.glide && lesson.index > 0) {
      return [{ midi: lesson.from, hold: 0.5 }, { midi: lesson.target, slide: glideSeconds(this.def.glide), hold: 0.9 }];
    }
    if (this.def.kind === "volume") return [{ midi: lesson.target, swell: 2, hold: 0.3 }];
    if (lesson.leftTargets) return [{ midi: lesson.target, left: lesson.leftTarget, hold: 1.5 }];
    return [{ midi: lesson.target, hold: 1.2 }];
  }

  attach() {
    const e = this.el;
    if (!e.root) return;
    // Un clic en la guía no debe plegar ni desplegar paneles.
    e.root.addEventListener("pointerdown", (ev) => ev.stopPropagation());
    // Teclado: ← → pasan de un botón a otro y Espacio pulsa el elegido.
    e.root.addEventListener("focusin", (ev) => {
      const button = ev.target.closest?.(".coach-actions button");
      if (button) this._select(button, false);
    });
    document.addEventListener("keydown", (ev) => this._onKey(ev));
    e.close.addEventListener("click", () => this.close());
    e.start.addEventListener("click", () => this.start());
    e.mode?.addEventListener("click", () => {
      if (!this.def?.mode || !this.setMode) return;
      this.setMode(this.def.mode);
      this.open(this.def.id); // con el rango del nuevo modo
    });
    e.listen.addEventListener("click", () => this.listen(this._lessonScore()));
    e.listenNote.addEventListener("click", () => this.listen(this._noteScore()));
    e.skip.addEventListener("click", () => {
      if (!this.lesson || this.phase !== "live") return;
      this.lesson.skip();
      this.snap = this.lesson.snapshot({ status: "silent" });
      if (this.lesson.done) this._finish();
      else this._renderLive(true);
    });
    e.retry.addEventListener("click", () => this.open(this.def.id, { skipIntro: true }));
    e.nextLesson.addEventListener("click", () => {
      const next = LESSONS[LESSONS.indexOf(this.def) + 1];
      if (next) this.open(next.id);
    });
    e.list?.addEventListener("click", (ev) => {
      const card = ev.target.closest("[data-lesson]");
      if (card) this.open(card.dataset.lesson);
    });
    this.renderList();
  }

  // Lista de lecciones del panel, con las estrellas conseguidas.
  renderList() {
    const list = this.el.list;
    if (!list) return;
    list.replaceChildren(...LESSONS.map((def, i) => {
      const li = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "lesson-card";
      button.dataset.lesson = def.id;
      const best = this.progress[def.id] ?? 0;
      button.innerHTML = `<span class="lesson-card__n">${i + 1}</span>`
        + `<span class="lesson-card__body"><span class="lesson-card__title"></span>`
        + `<span class="lesson-card__goal"></span></span>`
        + `<span class="lesson-card__stars${best ? "" : " none"}">${starsText(best)}</span>`;
      button.querySelector(".lesson-card__stars").setAttribute("aria-label", fmt("{n} de 3 estrellas", { n: best }));
      button.querySelector(".lesson-card__title").textContent = noteText(def.title);
      button.querySelector(".lesson-card__goal").textContent = noteText(def.goal);
      li.append(button);
      return li;
    }));
  }

  // Abre una lección: presentación con consejos (o directamente a tocar).
  open(id, { skipIntro = false } = {}) {
    const def = lessonById(id);
    if (!def || !this.el.root) return;
    this._stopListening();
    this.def = def;
    this.lesson = createLesson(def, this.getBaseMidi(def));
    this.snap = null;
    this.tipIndex = 0;
    this.tipClock = 0;
    this._keys = {};
    this.lastResult = null;
    this._renderHeader();
    this.el.root.classList.remove("hidden");
    // Mientras dura la lección, la guía ocupa el sitio de las tarjetas de las manos.
    this.el.root.closest(".stage")?.classList.add("coaching");
    this.onOpen();
    if (skipIntro) this.start();
    else this._show("intro");
  }

  // Título, número de lección, objetivo y consejos (según el modo). Si la
  // escala elegida no tiene todas las notas, lo avisa sin cambiarla.
  _renderHeader() {
    const def = this.def, e = this.el;
    if (!def) return;
    const ctx = this.getContext();
    e.title.textContent = noteText(def.title);
    e.step.textContent = fmt("Lección {n} de {total}", { n: LESSONS.indexOf(def) + 1, total: LESSONS.length });
    e.goal.textContent = noteText(def.goal);
    const tips = def.tips.map((tip) => noteText(pick(tip, ctx.mode)));
    // Lecciones de dos manos: cada una es para un modo; si no es el actual, se
    // ofrece cambiarlo (con un botón: nunca se cambia solo).
    const wrongMode = Boolean(def.mode && ctx.mode !== def.mode);
    const modeName = def.mode === "classic" ? "Clásico" : "Dúo";
    if (wrongMode) tips.unshift(fmt("⚠ Esta lección es para el modo {mode}.", { mode: modeName }));
    if (e.mode) {
      e.mode.hidden = !wrongMode;
      e.mode.textContent = fmt("Cambiar a modo {mode}", { mode: modeName });
    }
    e.start.hidden = wrongMode;
    if (ctx.scale && !LESSON_SCALES.includes(ctx.scale)) {
      tips.unshift(fmt("⚠ Con la escala {scale} algunas notas de la lección no suenan: para practicar, elige Libre, Cromática o Mayor en «Notas».", { scale: ctx.scaleLabel ?? ctx.scale }));
    }
    e.tips.replaceChildren(...tips.map((tip) => {
      const li = document.createElement("li");
      li.textContent = tip;
      if (tip.startsWith("⚠")) li.className = "coach-warning";
      return li;
    }));
  }

  // Al cambiar la notación o el idioma: lista, cabecera y lo que se esté mostrando.
  refreshTexts() {
    this.renderList();
    if (!this.active) return;
    this._renderHeader();
    this._keys = {};
    this.tipClock = TIP_SECONDS; // el consejo, también en el idioma nuevo
    if (this.phase === "live") this._renderLive(false);
    else if (this.phase === "done" && this.lastResult) this._renderDone(this.lastResult);
  }

  start() {
    if (!this.def) return;
    this._stopListening();
    if (this.phase !== "intro" || !this.lesson || this.lesson.time > 0) {
      this.lesson = createLesson(this.def, this.getBaseMidi(this.def));
    }
    this.snap = this.lesson.snapshot({ status: "silent" });
    this.onOpen();
    this._show("live");
    this._renderDots();
    this._renderLive(true);
  }

  close() {
    this._stopListening();
    this.phase = "closed";
    this.lesson = null;
    this.snap = null;
    this.el.root?.classList.add("hidden");
    this.el.root?.closest(".stage")?.classList.remove("coaching");
  }

  // «Escuchar»: la voz toca las notas y la línea verde las sigue.
  async listen(score) {
    if (!score.length || !this.playNotes || this.listening) return;
    this.listening = true;
    this.el.root.classList.add("listening");
    this._setText("msg", "🔊 Escucha…");
    try {
      await this.playNotes(score, (midi, left) => { this.demoMidi = midi; this.demoLeft = left ?? null; });
    } finally {
      this.listening = false;
      this.demoMidi = null;
      this.demoLeft = null;
      this.el.root?.classList.remove("listening");
      this._keys.msg = null;
    }
  }

  _stopListening() {
    if (this.listening) this.stopNotes();
    this.listening = false;
    this.demoMidi = null;
    this.el.root?.classList.remove("listening");
  }

  // Cada fotograma mientras se toca. input: { freq, amplitude, present }.
  update(dt, input = {}) {
    if (this.phase !== "live" || this.listening || !this.lesson) return;
    const mode = this.getContext().mode;
    if (this.def.mode && mode !== this.def.mode) {
      this._setText("msg", fmt("Esta lección es para el modo {mode}: cámbialo en «Manos».", {
        mode: this.def.mode === "classic" ? "Clásico" : "Dúo",
      }), "far");
      return;
    }
    const snap = this.lesson.update(dt, input);
    this.snap = snap;
    this.tipClock += dt;
    if (snap.done) {
      this._finish();
      return;
    }
    this._renderLive(snap.advanced);
  }

  _show(phase) {
    this.phase = phase;
    this.el.intro.hidden = phase !== "intro";
    this.el.live.hidden = phase !== "live";
    this.el.done.hidden = phase !== "done";
    this.el.root.dataset.phase = phase;
    // Botón elegido al entrar en cada parte: Empezar, Escuchar nota o Siguiente.
    const first = { intro: this.el.start, live: this.el.listenNote, done: this.el.nextLesson }[phase];
    this._select(first && !first.hidden ? first : this._buttons()[0]);
  }

  // Botones de la parte visible de la guía (en su orden en pantalla).
  _buttons() {
    const part = { intro: this.el.intro, live: this.el.live, done: this.el.done }[this.phase];
    return part ? [...part.querySelectorAll(".coach-actions button")].filter((b) => !b.hidden) : [];
  }

  _select(button, focus = true) {
    if (!button) return;
    this.selected?.classList.remove("selected");
    this.selected = button;
    button.classList.add("selected");
    if (focus) button.focus({ preventScroll: true });
  }

  // ← → eligen botón; Espacio lo pulsa. Solo con la guía abierta, sin un
  // diálogo abierto y sin que el foco esté en otro control de la página (un
  // campo, un desplegable u otro botón: esos siguen funcionando como siempre).
  _onKey(ev) {
    if (!this.active || this.el.root.classList.contains("hidden")) return;
    if (ev.altKey || ev.ctrlKey || ev.metaKey || document.querySelector("dialog[open]")) return;
    const target = ev.target instanceof Element ? ev.target : null;
    if (target && !this.el.root.contains(target)
      && target.closest("button, a, summary, input, select, textarea, [contenteditable]")) return;
    const buttons = this._buttons();
    if (!buttons.length) return;
    if (ev.key === "ArrowLeft" || ev.key === "ArrowRight") {
      ev.preventDefault();
      const index = Math.max(0, buttons.indexOf(this.selected));
      const step = ev.key === "ArrowRight" ? 1 : -1;
      this._select(buttons[(index + step + buttons.length) % buttons.length]);
    } else if (ev.key === " " || ev.key === "Spacebar") {
      const button = buttons.includes(this.selected) ? this.selected : buttons[0];
      ev.preventDefault();
      if (ev.repeat) return;
      this._select(button);
      button.click();
    }
  }

  _setText(key, text, cls = null) {
    const el = this.el[key];
    const k = `${text}|${cls}`;
    if (!el || this._keys[key] === k) return;
    this._keys[key] = k;
    el.textContent = noteText(text); // traducido (y con la notación elegida)
    if (cls != null) el.dataset.tone = cls;
  }

  _renderDots() {
    const dots = this.el.dots;
    dots.replaceChildren(...this.lesson.targets.map(() => document.createElement("li")));
  }

  _renderLive(advanced = false) {
    const lesson = this.lesson, snap = this.snap;
    if (!lesson || !snap) return;
    const mode = this.getContext().mode;
    // Glissandi: «Desliza hasta» la nota, o «Vuelve a» la de salida tras un fallo.
    const display = lesson.displayTarget ?? lesson.target;
    let label = !this.def.glide || lesson.index === 0 || snap.phase === "hold" ? "Busca"
      : (display !== lesson.target ? "Vuelve a" : "Desliza hasta");
    let note = midiName(display);
    let next = lesson.next != null ? fmt("después: {note}", { note: midiName(lesson.next) }) : "¡última nota!";
    if (this.def.kind === "duo") {
      // Izquierda + derecha.
      note = `${midiName(lesson.leftTarget)} + ${midiName(lesson.target)}`;
      next = lesson.next != null
        ? fmt("después: {left} + {right}", { left: midiName(lesson.leftNext), right: midiName(lesson.next) }) : "¡último acorde!";
    } else if (this.def.kind === "volume") {
      label = "Sostén";
      next = fmt("respiración {n} de {total}", { n: lesson.index + 1, total: lesson.targets.length });
    }
    this._setText("label", label);
    this._setText("note", note);
    this._setText("next", next);
    const msg = coachMessage(snap, { mode });
    if (!this.listening) this._setText("msg", msg.text, msg.tone);
    // La barra: lo sostenido o, durante un glissando, lo recorrido.
    const hold = Math.round((snap.phase === "sliding" ? snap.progress ?? 0 : snap.hold) * 100);
    if (this._keys.hold !== hold) {
      this._keys.hold = hold;
      this.el.hold.style.width = `${hold}%`;
    }
    if (advanced) {
      [...this.el.dots.children].forEach((li, i) => {
        const n = lesson.notes[i];
        li.className = i < lesson.index ? (n.skipped ? "skipped" : "ok") : (i === lesson.index ? "current" : "");
      });
      this.el.note.classList.remove("pop");
      void this.el.note.offsetWidth; // reinicia la animación
      if (lesson.index > 0) this.el.note.classList.add("pop");
      this.tipClock = TIP_SECONDS; // consejo nuevo con cada nota
    }
    // Consejos: pista si cuesta; si no, alterna los de la lección y generales.
    if (snap.struggling) {
      this._setText("tip", "💡 Pista: pulsa «Escuchar nota» y sigue la flecha amarilla junto a tu mano.");
    } else if (this.tipClock >= TIP_SECONDS) {
      this.tipClock = 0;
      const pool = [...(this.def.liveTips ?? []), ...GENERAL_TIPS];
      this._setText("tip", `💡 ${noteText(pick(pool[this.tipIndex++ % pool.length], mode))}`);
    }
  }

  _finish() {
    const result = this.lesson.result();
    const best = Math.max(this.progress[this.def.id] ?? 0, result.stars);
    this.progress = { ...this.progress, [this.def.id]: best };
    this.saveProgress(this.progress);
    this.renderList();
    this.lastResult = result;
    this._renderDone(result);
    this._show("done");
  }

  _renderDone(result) {
    const e = this.el;
    e.stars.textContent = starsText(result.stars);
    e.stars.setAttribute("aria-label", fmt("{n} de 3 estrellas", { n: result.stars }));
    const total = this.lesson.targets.length;
    e.summary.textContent = `${t(["", "¡Conseguido!", "¡Muy bien!", "¡Perfecto!"][result.stars])} `
      + fmt("{played} de {total} notas en {s} s.", {
        played: total - result.skipped, total, s: Math.round(result.seconds),
      });
    e.advice.replaceChildren(...lessonAdvice(this.def, result, this.getContext().mode).map((text) => {
      const li = document.createElement("li");
      li.textContent = noteText(text);
      return li;
    }));
    const next = LESSONS[LESSONS.indexOf(this.def) + 1];
    e.nextLesson.hidden = !next;
    if (next) e.nextLesson.textContent = fmt("Siguiente: {title} ▶", { title: noteText(next.title) });
  }
}
