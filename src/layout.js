// =============================================================================
// layout.js — paneles plegables y todo a la vista sin desplazar la página
// =============================================================================
// Solo cambia la distribución de la página: no toca el sonido ni la detección.
// - «Sonido y notas» y «Configuración interpretativa» se pliegan. Solo hay uno
//   abierto a la vez y el abierto pasa justo debajo de la imagen; los cerrados
//   quedan en una fila debajo.
// - «Lecciones guiadas», «Biblioteca» y «Laboratorio creativo» están ocultos y
//   se abren desde los botones del pie; al plegarse vuelven a ocultarse.
// - Al empezar, todo está plegado. Un clic fuera de los paneles (o Escape)
//   pliega el que esté abierto.
// - En pantallas anchas, la altura de la imagen (y de las tarjetas de las
//   manos, que la igualan) se calcula para que cabecera + imagen + panel
//   abierto + fila de paneles cerrados + pie quepan en la ventana. Si el panel
//   es tan alto que la imagen quedaría por debajo del mínimo, el panel se
//   desplaza por dentro en lugar de la página.
// =============================================================================

export const LAYOUT = {
  wideQuery: "(min-width: 900px)",
  minStage: 220,     // px: por debajo, el panel abierto se desplaza por dentro
  maxStage: 760,     // px
  readoutsWidth: 280,
  gap: 14,
};

// Altura de la imagen para que todo quepa. Función pura (testeable).
export function stageHeight({ viewport, header, panel, closedRow, containerWidth, chrome = 0 }) {
  const byWidth = ((containerWidth - LAYOUT.readoutsWidth - LAYOUT.gap) * 9) / 16;
  const byHeight = viewport - header - panel - closedRow - chrome;
  const max = Math.min(LAYOUT.maxStage, byWidth);
  const height = Math.max(LAYOUT.minStage, Math.min(max, byHeight));
  // Si ni con la imagen mínima cabe el panel, se limita el panel.
  const panelMax = byHeight < LAYOUT.minStage ? viewport - header - LAYOUT.minStage - closedRow - chrome : null;
  return { height: Math.round(height), panelMax: panelMax == null ? null : Math.max(160, Math.round(panelMax)) };
}

export class PanelLayout {
  // extras: bloques que a veces se ven entre la imagen y los paneles (p. ej. el
  // panel de entrenamiento); su altura también se descuenta.
  constructor({ app, header, stage, panels, footer, extras = [] } = {}) {
    this.app = app;
    this.header = header;
    this.stage = stage;
    this.panels = panels;
    this.footer = footer;
    this.extras = extras.filter(Boolean);
    this.folds = [...panels.querySelectorAll(":scope > details.fold")];
    // Botones del pie que abren los paneles ocultos (aria-controls = id).
    this.openers = [...(footer?.querySelectorAll("button[aria-controls]") ?? [])];
    this.media = window.matchMedia(LAYOUT.wideQuery);
    this._raf = 0;
  }

  attach() {
    this.closeAll();
    for (const fold of this.folds) {
      fold.addEventListener("toggle", () => {
        if (fold.open) {
          for (const other of this.folds) if (other !== fold) other.open = false;
        } else if (fold.classList.contains("extra")) {
          fold.hidden = true;
        }
        this._arrange();
        this._syncOpeners();
        this.fit();
        if (fold.open) fold.querySelector("summary")?.scrollIntoView?.({ block: "nearest" });
      });
    }
    for (const button of this.openers) {
      button.addEventListener("click", () => {
        const fold = this.folds.find((f) => f.id === button.getAttribute("aria-controls"));
        if (!fold) return;
        if (fold.open) { fold.open = false; return; }
        fold.hidden = false;
        fold.open = true;
      });
    }
    // Clic fuera de cualquier panel: se pliega el abierto. Se ignoran los
    // diálogos (calibración), los botones del pie y la guía de las lecciones.
    document.addEventListener("pointerdown", (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest("details.fold, dialog, .footer-links, .coach")) return;
      this.closeAll();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !document.querySelector("dialog[open]")) this.closeAll();
    });
    this.observer = new ResizeObserver(() => this.fit());
    for (const el of [this.header, this.footer, ...this.extras, ...this.folds].filter(Boolean)) this.observer.observe(el);
    window.addEventListener("resize", () => this.fit());
    this.media.addEventListener?.("change", () => this.fit());
    this.fit();
  }

  // Pliega todo (al empezar la sesión y con un clic fuera).
  closeAll() {
    let changed = false;
    for (const fold of this.folds) {
      if (fold.open) { fold.open = false; changed = true; }
      if (fold.classList.contains("extra") && !fold.hidden) { fold.hidden = true; changed = true; }
    }
    if (changed) {
      this._arrange();
      this._syncOpeners();
      this.fit();
    }
  }

  _syncOpeners() {
    for (const button of this.openers) {
      const fold = this.folds.find((f) => f.id === button.getAttribute("aria-controls"));
      const open = Boolean(fold?.open);
      button.setAttribute("aria-expanded", String(open));
      button.classList.toggle("active", open);
    }
  }

  // El panel abierto va primero (justo debajo de la imagen); los cerrados,
  // en su orden original. Se mueve el DOM para que el orden de tabulación
  // coincida con el visual.
  _arrange() {
    const ordered = [...this.folds].sort((a, b) => {
      if (a.open !== b.open) return a.open ? -1 : 1;
      return Number(a.dataset.fold) - Number(b.dataset.fold);
    });
    ordered.forEach((fold) => this.panels.appendChild(fold));
  }

  // Programa el ajuste en el siguiente fotograma (agrupa avisos seguidos).
  fit() {
    cancelAnimationFrame(this._raf);
    this._raf = requestAnimationFrame(() => this._fitNow());
  }

  _fitNow() {
    const style = this.app.style;
    if (this.app.classList.contains("hidden") || !this.media.matches) {
      style.removeProperty("--stage-h");
      style.removeProperty("--panel-max-h");
      return;
    }
    const open = this.folds.find((f) => f.open);
    // Medir el panel sin el límite anterior (para no arrastrarlo).
    style.removeProperty("--panel-max-h");
    const closed = this.folds.filter((f) => !f.open && !f.hidden);
    const closedRow = closed.length ? Math.max(...closed.map((f) => f.getBoundingClientRect().height)) + LAYOUT.gap : 0;
    const appStyle = getComputedStyle(this.app);
    // El pie (con los botones de Biblioteca y Laboratorio) también debe verse.
    const footer = this.footer
      ? this.footer.getBoundingClientRect().height + parseFloat(getComputedStyle(this.footer).marginTop || 0) : 0;
    const extras = this.extras.reduce((sum, el) => {
      const h = el.getBoundingClientRect().height;
      return h > 0 ? sum + h + parseFloat(getComputedStyle(el).marginTop || 0) : sum;
    }, 0);
    const chrome = parseFloat(appStyle.paddingTop) + 12 // márgenes entre bloques + respiro inferior
      + (open ? LAYOUT.gap : 0) + LAYOUT.gap + footer + extras;
    const { height, panelMax } = stageHeight({
      viewport: window.innerHeight,
      header: this.header.getBoundingClientRect().height + parseFloat(getComputedStyle(this.header).marginBottom || 0),
      panel: open ? open.getBoundingClientRect().height : 0,
      closedRow,
      containerWidth: this.stage.getBoundingClientRect().width,
      chrome,
    });
    style.setProperty("--stage-h", `${height}px`);
    if (panelMax != null) style.setProperty("--panel-max-h", `${panelMax}px`);
  }
}
