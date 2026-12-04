// Distribución sin desplazamiento: altura de la imagen según el panel abierto.
import test from "node:test";
import assert from "node:assert/strict";
import { LAYOUT, stageHeight } from "../src/layout.js";

const base = { viewport: 730, header: 56, closedRow: 64, containerWidth: 1360, chrome: 64 };

test("stage height leaves room for the open panel and the closed row", () => {
  const { height, panelMax } = stageHeight({ ...base, panel: 290 });
  assert.equal(height, 730 - 56 - 290 - 64 - 64);
  assert.equal(panelMax, null);
  assert.ok(height + 56 + 290 + 64 + 64 <= 730, "cabe sin desplazar la página");
});

test("with no panel open the image grows up to its width or the maximum", () => {
  const { height } = stageHeight({ ...base, panel: 0, closedRow: 64 });
  assert.equal(height, 730 - 56 - 64 - 64);
  const wide = stageHeight({ ...base, viewport: 2000, panel: 0, containerWidth: 2000 });
  assert.equal(wide.height, LAYOUT.maxStage);
  const narrow = stageHeight({ ...base, viewport: 2000, panel: 0, containerWidth: 900 });
  assert.equal(narrow.height, Math.round(((900 - LAYOUT.readoutsWidth - LAYOUT.gap) * 9) / 16));
});

test("a very tall panel keeps a minimum image and scrolls inside instead", () => {
  const { height, panelMax } = stageHeight({ ...base, panel: 600 });
  assert.equal(height, LAYOUT.minStage);
  assert.equal(panelMax, 730 - 56 - LAYOUT.minStage - 64 - 64);
  assert.ok(height + 56 + panelMax + 64 + 64 <= 730);
});
