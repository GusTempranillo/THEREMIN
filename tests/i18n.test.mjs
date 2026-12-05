// Idioma: todo texto visible en español tiene su traducción inglesa (con los
// mismos {parámetros}), t() traduce e interpola y el español es la fuente.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { EN } from "../src/i18n-en.js";
import { hasTranslation, num, setLanguage, t } from "../src/i18n.js";
import { GENERAL_TIPS, LESSONS, fmt, noteText } from "../src/lessons.js";
import { PERFORMANCE_PRESETS } from "../src/config.js";
import { SCALE_LABELS, setNotation } from "../src/scale.js";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8").replace(/\r\n/g, "\n");
const normalize = (s) => s.replace(/\s+/g, " ").trim();

// Textos que no se traducen: nombres propios, unidades y mensajes internos
// (consola o errores que nunca llegan a la pantalla).
const NEUTRAL = new Set([
  "Theremin", "Web", "Hz", "— Hz", "Vol", "Do Re Mi", "C D E", "Do", "C", "10 ms", "18 ms", "3,0 oct",
  "English", "Español", "Cambiar a español", "Switch to English",
  "AudioWorklet no disponible; usando osciladores nativos.", "No se pudo generar WAV:",
  "El rango de tono debe cumplir 0 < mínimo < máximo.", "MediaRecorder no soportado",
  "600 15px system-ui, sans-serif", "700 8.5px system-ui, sans-serif",
]);
// Nombres internos de los perfiles (no se muestran: el desplegable usa sus propios textos).
const CONFIG_FILES = new Set(["config.js"]);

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

const both = (text) => (text && typeof text === "object" ? [text.duo, text.classic] : [text]);

test("every visible Spanish text has an English translation", () => {
  const sources = new Map();
  for (const s of htmlStrings()) sources.set(s, "index.html");
  // Solo el código que pinta la página (no el motor de sonido ni la detección).
  const skip = new Set(["i18n-en.js", "theremin-worklet.js", "thereminVoice.js", "audioEngine.js", "handTracking.js",
    "mapping.js", "oneEuro.js", "pitchTrajectory.js", "recorder.js", "settings.js"]);
  for (const file of readdirSync(new URL("src/", root))) {
    if (!file.endsWith(".js") || skip.has(file) || CONFIG_FILES.has(file)) continue;
    for (const s of jsStrings(read(`src/${file}`))) if (!s.startsWith("<") && !s.startsWith(".")) sources.set(s, file);
  }
  // Textos de datos que se traducen al mostrarse.
  for (const l of LESSONS) {
    for (const s of [l.title, l.goal, ...(l.tips ?? []), ...(l.liveTips ?? [])].flatMap(both)) sources.set(s, `lección ${l.id}`);
  }
  for (const s of GENERAL_TIPS.flatMap(both)) sources.set(s, "lessons");
  for (const p of Object.values(PERFORMANCE_PRESETS)) sources.set(p.description, "config");
  for (const s of Object.values(SCALE_LABELS)) sources.set(s, "scale");
  // Errores de la carga del modelo de manos que se muestran al empezar.
  for (const s of jsStrings(read("src/handTracking.js"))) sources.set(s.replace(/\$\{[^}]*\}/g, ""), "handTracking");
  sources.delete("El modelo de manos no responde (HTTP ).");
  const missing = [...sources].filter(([s]) => !NEUTRAL.has(s) && !hasTranslation(s));
  assert.deepEqual(missing, [], "textos sin traducción");
  // Palabras sueltas y plantillas que se pintan en pantalla.
  for (const s of ["activa", "Grabar", "Detener", "Busca", "Izquierda", "Derecha", "estabilidad —", "vibrato —",
    "Cámara {n}", "El modelo de manos no responde (HTTP {status}).", "sala {n}", "altavoz 1929",
    "FPS {fps} · {backend} · latencia {ms}", "Grabación lista · {d}", "control de volumen",
    "No se detecta la mano derecha.", "No se detecta la mano izquierda."]) {
    assert.ok(hasTranslation(s), `falta «${s}»`);
  }
});

// Lo que el código pasa a t()/tr()/tx()/fmt() con un texto fijo también debe
// estar traducido (aunque sea una palabra suelta o una plantilla sin frase).
test("every literal passed to t(), tr(), tx() or fmt() has a translation", () => {
  const missing = [];
  for (const file of readdirSync(new URL("src/", root))) {
    if (!file.endsWith(".js") || file.startsWith("i18n")) continue;
    const src = read(`src/${file}`);
    const calls = /\b(?:t|tr|fmt)\(\s*"((?:[^"\\]|\\.)*)"|\btx\([^,]+,\s*"((?:[^"\\]|\\.)*)"/g;
    for (const m of src.matchAll(calls)) {
      const s = JSON.parse(`"${m[1] ?? m[2]}"`);
      if (s && /[A-Za-zÁ-úñ]/.test(s) && !NEUTRAL.has(s) && !hasTranslation(s)) missing.push(`${file}: ${s}`);
    }
  }
  assert.deepEqual(missing, []);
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

test("lesson texts follow the language and the notation", () => {
  try {
    setLanguage("en");
    setNotation("english");
    assert.equal(noteText("La escala de {Do}"), "The C scale");
    assert.equal(fmt("Lección {n} de {total}", { n: 2, total: 11 }), "Lesson 2 of 11");
    assert.equal(fmt("Esta lección es para el modo {mode}: cámbialo en «Manos».", { mode: "Clásico" }),
      "This lesson is for Classic mode: change it in “Hands”.");
    assert.equal(num(3.25, 1), "3.3");
  } finally {
    setLanguage("es");
    setNotation("latin");
  }
  assert.equal(noteText("La escala de {Do}"), "La escala de Do");
});
