// Idioma: todo texto visible en español tiene su traducción inglesa (con los
// mismos {parámetros}), t() traduce e interpola y el español es la fuente.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { EN } from "../src/i18n-en.js";
import { hasTranslation, num, t } from "../src/i18n.js";
import { GENERAL_TIPS, LESSONS } from "../src/lessons.js";
import { PERFORMANCE_PRESETS, SOUND_PRESETS } from "../src/config.js";
import { REST_TEXT } from "../src/expression.js";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8").replace(/\r\n/g, "\n");
const normalize = (s) => s.replace(/\s+/g, " ").trim();

// Textos que no se traducen: nombres propios, unidades y mensajes internos
// (consola o errores que nunca llegan a la pantalla).
const NEUTRAL = new Set([
  "Theremin", "Web", "Hz", "— Hz", "Vol", "Reverb", "Do Re Mi", "C D E", "10 ms", "18 ms", "×1,0", "6,0 oct",
  "RCA + Cabinet 1929", "Cabinet 1929", "English", "Español", "Cambiar a español", "Switch to English",
  "AudioWorklet no disponible; usando osciladores nativos.", "GPU sin respuesta",
  "Delegado GPU no disponible; se usa CPU.", "No se pudo generar WAV:",
  "El rango de tono debe cumplir 0 < mínimo < máximo.", "MediaRecorder no soportado",
  "600 11px system-ui, sans-serif", "700 9px system-ui, sans-serif",
]);

// Textos y atributos visibles del HTML (sin scripts ni botones de idioma).
function htmlStrings() {
  let html = read("index.html");
  html = html.slice(html.indexOf("<body>"));
  html = html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<!--[\s\S]*?-->/g, "");
  html = html.replace(/<(\w+)[^>]*data-i18n-skip[^>]*>[\s\S]*?<\/\1>/g, "");
  const out = [];
  for (const m of html.matchAll(/\s(?:title|aria-label|placeholder|alt)="([^"]*)"/g)) out.push(normalize(m[1]));
  for (const piece of html.split(/<[^>]+>/)) out.push(normalize(piece.replace(/&amp;/g, "&")));
  return out.filter((s) => /[A-Za-zÁ-úñ]/.test(s));
}

// Literales de texto de src/*.js que parecen frases (sin comentarios).
function jsStrings(source) {
  const out = [];
  let i = 0;
  while (i < source.length) {
    const c = source[i];
    if (c === "/" && source[i + 1] === "/") { i = source.indexOf("\n", i); if (i < 0) break; continue; }
    if (c === "/" && source[i + 1] === "*") { i = source.indexOf("*/", i) + 2; continue; }
    if (c === "\"" || c === "'" || c === "`") {
      let j = i + 1, s = "";
      while (j < source.length && source[j] !== c) {
        if (source[j] === "\\") { s += source[j + 1] === "n" ? "\n" : source[j + 1]; j += 2; } else s += source[j++];
      }
      if (!s.includes("${") && /[A-Za-zÁ-úñ]{2,}/.test(s)
        && (/[áéíóúñÁÉÍÓÚÑ¿¡«»…]/.test(s) || /[A-Za-z] +[A-Za-z]/.test(s))) out.push(s);
      i = j + 1;
      continue;
    }
    i++;
  }
  return out;
}

test("every visible Spanish text has an English translation", () => {
  const sources = new Map();
  for (const s of htmlStrings()) sources.set(s, "index.html");
  for (const file of readdirSync(new URL("src/", root))) {
    if (!file.endsWith(".js") || file === "i18n-en.js") continue;
    for (const s of jsStrings(read(`src/${file}`))) if (!s.startsWith("<")) sources.set(s, file);
  }
  // Textos de datos que se traducen al mostrarse.
  for (const l of LESSONS) for (const s of [l.title, l.goal, ...l.tips, ...(l.liveTips ?? [])]) sources.set(s, "lessons");
  for (const s of GENERAL_TIPS) sources.set(s, "lessons");
  for (const p of Object.values(PERFORMANCE_PRESETS)) { sources.set(p.label, "config"); sources.set(p.description, "config"); }
  for (const p of Object.values(SOUND_PRESETS)) { sources.set(p.label, "config"); sources.set(p.description, "config"); }
  sources.set(REST_TEXT, "expression");
  const missing = [...sources].filter(([s]) => !NEUTRAL.has(s) && !hasTranslation(s));
  assert.deepEqual(missing, [], "textos sin traducción");
  // Palabras sueltas que se pintan en el vídeo o en estados breves.
  for (const s of ["grave", "agudo", "silencio", "fuerte", "quieta 2 s", "activa", "Grabar", "Detener", "Cerrar",
    "Cancelar", "Silencio", "Nota {name}", "suave {n}", "rápida {n}", "{n} de 3 estrellas", "¡Conseguido!",
    "¡Muy bien!", "¡Perfecto!", "Siguiente: {title} ▶", "Do, Mi, Sol", "Estrellita", "Vibrato"]) {
    assert.ok(hasTranslation(s), `falta «${s}»`);
  }
});

test("translations keep the same {parameters} and are not left in Spanish", () => {
  for (const [es, en] of Object.entries(EN)) {
    const params = (s) => (s.match(/\{\w+\}/g) ?? []).sort().join();
    assert.equal(params(en), params(es), `parámetros de «${es}»`);
    assert.ok(en.trim(), `vacía: «${es}»`);
    assert.doesNotMatch(en, /[ñ¿¡]|ción\b/, `parece español: «${en}»`);
  }
});

test("t() returns Spanish by default, interpolates and formats numbers", () => {
  assert.equal(t("Detener"), "Detener");
  assert.equal(t("Cámara {n}", { n: 2 }), "Cámara 2");
  assert.equal(t("texto sin traducción"), "texto sin traducción");
  assert.equal(num(3.25, 1), "3,3");
});
