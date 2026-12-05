// =============================================================================
// i18n.js — idioma de la interfaz: español (por defecto) o inglés
// =============================================================================
// Los textos se escriben en español en el HTML y en el código; el diccionario
// de i18n-en.js los traduce. Así el español sigue siendo la fuente y el inglés
// no puede «perder» un texto: si falta una traducción se ve el original (y un
// test lo detecta).
//  - t(texto, {param}) devuelve el texto en el idioma activo; {param} se
//    sustituye después de traducir.
//  - tx(elemento, texto, {param}) además lo recuerda y lo vuelve a traducir
//    al cambiar de idioma (estados, botones, avisos…).
//  - translateDocument() traduce los textos fijos del HTML y sus title,
//    aria-label y placeholder; al volver al español restaura los originales.
// El idioma se guarda aparte de los ajustes: «Restablecer ajustes» no lo toca.
// =============================================================================

import { EN } from "./i18n-en.js?v=2";

const STORAGE_KEY = "theremin-web:lang:v1";
export const LANGUAGES = ["es", "en"];
const ATTRS = ["title", "aria-label", "placeholder", "alt"];

let lang = "es";
const listeners = new Set();
const bound = new Map();            // elemento → { key, params }
const textMemo = new WeakMap();     // nodo de texto → { base, applied }
const attrMemo = new WeakMap();     // elemento → { atributo: { base, applied } }

const normalize = (s) => String(s ?? "").replace(/\s+/g, " ").trim();

function interpolate(text, params) {
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (m, name) => (name in params ? String(params[name]) : m));
}

// Traducción del texto base (español) al idioma activo.
export function t(text, params) {
  const key = String(text ?? "");
  const out = lang === "en" ? (EN[key] ?? EN[normalize(key)] ?? key) : key;
  return interpolate(out, params);
}

// ¿Hay traducción inglesa para este texto? (para los tests)
export function hasTranslation(text) {
  const has = (k) => Object.prototype.hasOwnProperty.call(EN, k);
  return has(String(text)) || has(normalize(text));
}

// Escribe un texto traducido en un elemento y lo vuelve a traducir al cambiar
// de idioma. Con texto vacío o null, lo borra y deja de seguirlo.
export function tx(el, text, params) {
  if (!el) return;
  if (text == null || text === "") {
    bound.delete(el);
    el.textContent = "";
    return;
  }
  bound.set(el, { text, params });
  el.textContent = t(text, params);
}

// Número con la coma decimal en español y el punto en inglés.
export function num(value, digits = 1) {
  const s = Number(value).toFixed(digits);
  return lang === "es" ? s.replace(".", ",") : s;
}

export function getLanguage() {
  return lang;
}

export function onLanguageChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// Idioma inicial: ?lang=en|es en la dirección (y se guarda), el guardado o
// español. changed = distinto del que había (para ajustar la notación).
export function initLanguage() {
  let previous = "es", initial = "es";
  try {
    const fromUrl = new URLSearchParams(window.location.search).get("lang");
    const saved = localStorage.getItem(STORAGE_KEY);
    if (LANGUAGES.includes(saved)) previous = saved;
    initial = LANGUAGES.includes(fromUrl) ? fromUrl : previous;
    if (initial !== previous) localStorage.setItem(STORAGE_KEY, initial);
  } catch (_) { /* almacenamiento o URL no disponibles */ }
  lang = initial;
  applyDocumentLanguage();
  return { lang, changed: lang !== previous };
}

export function setLanguage(next) {
  if (!LANGUAGES.includes(next)) return lang;
  lang = next;
  try { localStorage.setItem(STORAGE_KEY, lang); } catch (_) { /* sin almacenamiento */ }
  applyDocumentLanguage();
  for (const [el, { text, params }] of bound) {
    if (el.isConnected) el.textContent = t(text, params);
    else bound.delete(el);
  }
  for (const fn of listeners) fn(lang);
  return lang;
}

function applyDocumentLanguage() {
  if (typeof document === "undefined") return;
  document.documentElement.lang = lang;
  translateDocument(document.body);
}

// Traduce (o restaura) los textos fijos del documento. Recuerda el original
// de cada nodo; si el código cambió el texto desde la última vez, el texto
// nuevo pasa a ser el original.
export function translateDocument(root = document.body) {
  if (!root) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (!parent || parent.closest("script, style, [data-i18n-skip]")) continue;
    const memo = textMemo.get(node);
    const base = memo && node.nodeValue === memo.applied ? memo.base : node.nodeValue;
    const key = normalize(base);
    if (!key) continue;
    let out = base;
    if (lang === "en" && EN[key] != null) {
      const lead = base.match(/^\s*/)[0], trail = base.match(/\s*$/)[0];
      out = lead + EN[key] + trail;
    }
    if (out !== node.nodeValue) node.nodeValue = out;
    textMemo.set(node, { base, applied: out });
  }
  const selector = ATTRS.map((a) => `[${a}]`).join(",");
  for (const el of root.querySelectorAll(selector)) {
    if (el.closest("[data-i18n-skip]")) continue;
    const memo = attrMemo.get(el) ?? {};
    for (const attr of ATTRS) {
      const current = el.getAttribute(attr);
      if (current == null) continue;
      const prev = memo[attr];
      const base = prev && current === prev.applied ? prev.base : current;
      const out = lang === "en" ? (EN[normalize(base)] ?? base) : base;
      if (out !== current) el.setAttribute(attr, out);
      memo[attr] = { base, applied: out };
    }
    attrMemo.set(el, memo);
  }
  // Enlaces con versión inglesa (documentos de la Biblioteca).
  for (const el of root.querySelectorAll("[data-href-en]")) {
    if (!el.dataset.hrefEs) el.dataset.hrefEs = el.getAttribute("href");
    el.setAttribute("href", lang === "en" ? el.dataset.hrefEn : el.dataset.hrefEs);
  }
}
