import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const read = (relative) => readFile(new URL(relative, root), "utf8");
// Cada documento tiene su versión inglesa («-en»), con los mismos fragmentos.
const docs = ["manual.html", "historia.html", "especificaciones.html"];
const docsEn = docs.map((file) => file.replace(".html", "-en.html"));

function idsIn(html) {
  return new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]));
}

test("configuration exposes the three documentation entrances", async () => {
  const html = await read("index.html");
  const expected = [
    ["userManualLink", "docs/manual.html"],
    ["thereminHistoryLink", "docs/historia.html"],
    ["technicalSpecsLink", "docs/especificaciones.html"],
  ];
  for (const [id, href] of expected) {
    const element = html.match(new RegExp(`<a[^>]*id="${id}"[^>]*>`, "s"))?.[0] ?? "";
    assert.match(element, new RegExp(`href="${href.replace(".", "\\.")}"`));
    assert.match(element, /target="_blank"/);
    assert.match(element, /rel="noopener noreferrer"/);
    assert.match(element, new RegExp(`data-href-en="${href.replace(".html", "-en.html").replace(".", "\\.")}"`));
  }
});

test("documentation pages have unique ids and valid internal links", async () => {
  const pages = new Map();
  for (const file of [...docs, ...docsEn]) pages.set(file, await read(`docs/${file}`));

  for (const [file, html] of pages) {
    const english = file.endsWith("-en.html");
    assert.match(html, /data-doc-search/);
    assert.match(html, /data-reading-progress/);
    assert.match(html, english ? /href="\.\.\/index\.html\?lang=en"/ : /href="\.\.\/index\.html"/);
    assert.match(html, english ? /<html lang="en">/ : /<html lang="es">/);
    // Enlace al mismo documento en el otro idioma.
    const twin = english ? file.replace("-en.html", ".html") : file.replace(".html", "-en.html");
    assert.match(html, new RegExp(`class="docs-lang" href="${twin.replace(".", "\\.")}"`), `${file}: falta el cambio de idioma`);
    const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
    assert.equal(new Set(ids).size, ids.length, `${file} contiene IDs duplicados`);

    for (const match of html.matchAll(/\bhref="([^"]+)"/g)) {
      const href = match[1];
      if (/^(https?:|mailto:)/.test(href) || href === "../index.html" || href === "../index.html?lang=en") continue;
      const [targetFileRaw, hash] = href.split("#");
      if (targetFileRaw.endsWith(".css")) continue;
      const targetFile = targetFileRaw || file;
      assert.ok(pages.has(targetFile), `${file}: destino local inexistente ${href}`);
      if (hash) {
        assert.ok(idsIn(pages.get(targetFile)).has(hash), `${file}: fragmento inexistente ${href}`);
      }
      // Los documentos ingleses enlazan a las versiones inglesas.
      if (english && targetFileRaw && !targetFileRaw.endsWith("-en.html") && !match[0].includes("docs-lang")) {
        const tag = html.slice(Math.max(0, match.index - 40), match.index);
        assert.ok(tag.includes("docs-lang"), `${file}: enlace a la versión española ${href}`);
      }
    }
  }
  // Mismas secciones en los dos idiomas.
  for (const file of docs) {
    const es = [...idsIn(pages.get(file))].sort().join();
    const en = [...idsIn(pages.get(file.replace(".html", "-en.html")))].sort().join();
    assert.equal(en, es, `${file}: las secciones de la versión inglesa no coinciden`);
  }
});
