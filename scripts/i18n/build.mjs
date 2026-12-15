#!/usr/bin/env node
// Compiles gettext PO catalogs into data for both processes:
//   shared/i18n-data/<lang>.json    - main process JSON catalog
//   renderer/i18n-data-<lang>.js    - renderer script attached to window.__BS_I18N
// Source of truth: locales/<lang>.po. Generated outputs are not committed.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import gettextParser from "gettext-parser";

import { LANGUAGES } from "./languages.mjs";
import { compileRuTemplates, compileRuExtraTemplates } from "./import-legacy.mjs";

const CONTEXT_SEP = "\u0004";
const PLACEHOLDER_RE = /\{(\w+)\}/g;
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

function hasOwn(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function placeholderNames(text) {
  const names = new Set();
  if (typeof text !== "string") return names;
  for (const match of text.matchAll(PLACEHOLDER_RE)) names.add(match[1]);
  return names;
}

function formatPlaceholders(names) {
  if (names.size === 0) return "(none)";
  return [...names].sort().map((name) => "{" + name + "}").join(", ");
}

function describeEntry(msgid, msgctxt) {
  const context = msgctxt ? "msgctxt " + JSON.stringify(msgctxt) + " " : "";
  return context + "msgid " + JSON.stringify(msgid);
}

function validationError(msgid, msgctxt, detail) {
  return new Error("i18n build: " + describeEntry(msgid, msgctxt) + ": " + detail);
}

function validatePlaceholders(sourceMsgid, translation, msgid, msgctxt, lang, isPluralForm) {
  const expected = placeholderNames(sourceMsgid);
  const actual = placeholderNames(translation);
  const missing = [...expected].filter((name) => !actual.has(name));
  const extra = [...actual].filter((name) => !expected.has(name));
  if (missing.length === 0 && extra.length === 0) return;

  const parts = [];
  if (missing.length) parts.push("missing " + formatPlaceholders(new Set(missing)));
  if (extra.length) parts.push("unknown " + formatPlaceholders(new Set(extra)));
  throw validationError(
    msgid,
    msgctxt,
    "msgstr " + JSON.stringify(translation) + " for language " + lang +
      (isPluralForm ? " (plural form)" : "") + " has " + parts.join("; ") +
      "; expected placeholders " + formatPlaceholders(expected),
  );
}

function pluralFormCount(language) {
  const indices = Object.values(language.pluralMap).map(Number);
  return Math.max(...indices) + 1;
}

function legacyTemplatesFor(legacy, lang) {
  if (legacy === undefined || legacy === null) return [];
  const templates = Array.isArray(legacy) ? legacy : legacy.t;
  if (templates === undefined || templates === null) return [];
  if (!Array.isArray(templates)) {
    throw new Error("i18n build: legacy templates must be an array");
  }
  if (templates.length > 0 && lang !== "pt" && lang !== "ru") {
    throw new Error(
      'i18n build: legacy templates are only supported for languages "pt" and "ru", not "' + lang + '"',
    );
  }
  return templates.slice();
}

/** Compile PO source text for one language into a catalog object. */
export function compileCatalog(poText, lang, options = {}) {
  if (typeof lang !== "string" || !hasOwn(LANGUAGES, lang)) {
    throw new Error('i18n build: unsupported language ' + JSON.stringify(String(lang)));
  }
  const language = LANGUAGES[lang];
  const parsed = gettextParser.po.parse(poText);
  const translations = (parsed && parsed.translations) || {};
  const messages = {};
  const d = {};

  for (const [tableContext, entries] of Object.entries(translations)) {
    if (!entries || typeof entries !== "object") continue;
    for (const [tableMsgid, entry] of Object.entries(entries)) {
      if (!entry || typeof entry !== "object") continue;
      if (entry.obsolete) continue;
      const msgid = typeof entry.msgid === "string" ? entry.msgid : tableMsgid;
      if (!msgid) continue; // header entry (empty msgid)

      const msgctxt =
        typeof entry.msgctxt === "string" && entry.msgctxt.length > 0
          ? entry.msgctxt
          : tableContext || "";
      const hasContext = msgctxt.length > 0;
      const key = hasContext ? msgctxt + CONTEXT_SEP + msgid : msgid;
      const isPlural = typeof entry.msgid_plural === "string";
      const forms = Array.isArray(entry.msgstr)
        ? entry.msgstr.map((form) => (typeof form === "string" ? form : ""))
        : [typeof entry.msgstr === "string" ? entry.msgstr : ""];

      if (isPlural) {
        const expectedForms = pluralFormCount(language);
        if (forms.length !== expectedForms) {
          throw validationError(
            msgid,
            msgctxt,
            "expected " + expectedForms + " plural form(s) for language " + lang + ", got " + forms.length,
          );
        }
        if (forms.every((form) => form === "")) continue; // untranslated plural: English fallback

        const source = placeholderNames(msgid);
        const pluralSource = placeholderNames(entry.msgid_plural);
        const sameSource =
          source.size === pluralSource.size && [...source].every((name) => pluralSource.has(name));
        if (!sameSource) {
          throw validationError(
            msgid,
            msgctxt,
            "msgid_plural " + JSON.stringify(entry.msgid_plural) +
              " has different placeholders (" + formatPlaceholders(pluralSource) + ") than msgid (" +
              formatPlaceholders(source) + ")",
          );
        }
        for (const form of forms) {
          if (form === "") continue; // empty form falls back to English at runtime
          validatePlaceholders(msgid, form, msgid, msgctxt, lang, true);
        }
        messages[key] = forms;
        continue;
      }

      if (forms.length > 1) {
        throw validationError(
          msgid,
          msgctxt,
          "expected 1 msgstr form for language " + lang + " (no msgid_plural), got " + forms.length,
        );
      }
      const text = forms[0] || "";
      if (text === "") continue; // empty msgstr: English fallback
      validatePlaceholders(msgid, text, msgid, msgctxt, lang, false);
      messages[key] = text;
      if (!hasContext) d[msgid] = text; // exact dictionary for the DOM bridge
    }
  }

  return {
    language: lang,
    htmlLang: language.htmlLang,
    pluralMap: { ...language.pluralMap },
    messages,
    d,
    t: legacyTemplatesFor(options && options.legacy, lang),
  };
}

function rendererCatalogSource(lang, catalog) {
  const json = JSON.stringify(catalog);
  return [
    "// Generated by scripts/i18n/build.mjs from locales/" + lang + ".po. Do not edit by hand.",
    "window.__BS_I18N = window.__BS_I18N || {};",
    "window.__BS_I18N[" + JSON.stringify(lang) + "] = (function (catalog) {",
    "  catalog.all = catalog;",
    "  return catalog;",
    "})(" + json + ");",
    "",
  ].join("\n");
}

let tmpCounter = 0;
function writeFileAtomic(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = filePath + "." + process.pid + "." + Date.now() + "." + tmpCounter++ + ".tmp";
  try {
    fs.writeFileSync(tmpPath, content, "utf8");
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    try {
      fs.unlinkSync(tmpPath);
    } catch (cleanupErr) {
      // Ignore cleanup errors; keep the original failure.
    }
    throw err;
  }
}

function readLegacyData(rootDir) {
  const legacyPath = path.join(rootDir, "shared", "i18n-pt.json");
  let raw;
  try {
    raw = fs.readFileSync(legacyPath, "utf8");
  } catch (err) {
    if (err && err.code === "ENOENT") return undefined;
    throw err;
  }
  try {
    return JSON.parse(raw);
  } catch (err) {
    throw new Error(
      "i18n build: shared/i18n-pt.json: invalid JSON: " + (err && err.message ? err.message : String(err)),
    );
  }
}

function readJsonFromLocales(rootDir, localesDir, fileName, fallback) {
  const filePath = path.join(localesDir, fileName);
  const relPath = path.relative(rootDir, filePath).split(path.sep).join("/");
  let raw;
  try {
    raw = fs.readFileSync(filePath, "utf8");
  } catch (err) {
    if (err && err.code === "ENOENT") return fallback;
    throw err;
  }
  try {
    return JSON.parse(raw);
  } catch (err) {
    throw new Error(
      relPath + ": invalid JSON: " + (err && err.message ? err.message : String(err)),
    );
  }
}

function readRuTemplateData(rootDir, localesDir) {
  return readJsonFromLocales(rootDir, localesDir, "ru-templates.json", {});
}

function readRuExtraTemplateData(rootDir, localesDir) {
  return readJsonFromLocales(rootDir, localesDir, "ru-extra-templates.json", []);
}

/**
 * Compile every locales/*.po file for a project root. All catalogs are validated
 * before any output is written. Options allow tests to use a temporary root.
 */
export function buildCatalogs(options = {}) {
  const rootDir = path.resolve(options.rootDir || REPO_ROOT);
  const localesDir = options.localesDir
    ? path.resolve(rootDir, options.localesDir)
    : path.join(rootDir, "locales");
  const jsonDir = options.jsonDir
    ? path.resolve(rootDir, options.jsonDir)
    : path.join(rootDir, "shared", "i18n-data");
  const rendererDir = options.rendererDir
    ? path.resolve(rootDir, options.rendererDir)
    : path.join(rootDir, "renderer");

  let fileNames;
  try {
    fileNames = fs.readdirSync(localesDir).filter((name) => name.endsWith(".po")).sort();
  } catch (err) {
    if (err && err.code === "ENOENT") return [];
    throw err;
  }
  if (fileNames.length === 0) return [];

  const pending = [];
  const legacyPt = readLegacyData(rootDir);
  let ruTemplateEntries;
  let ruExtraEntries;
  for (const fileName of fileNames) {
    const lang = fileName.slice(0, -".po".length);
    if (!hasOwn(LANGUAGES, lang)) {
      throw new Error('i18n build: locales/' + fileName + ': unsupported language "' + lang + '"');
    }
    const poPath = path.join(localesDir, fileName);
    const relPath = path.relative(rootDir, poPath).split(path.sep).join("/");
    const poText = fs.readFileSync(poPath, "utf8");
    let catalog;
    try {
      let legacy;
      if (lang === "pt") {
        // Transitional: pt catalogs carry the old renderer/i18n.js templates (t) until M3.
        legacy = legacyPt;
      } else if (lang === "ru") {
        // Russian dynamic strings: locales/ru-templates.json compiled onto the old pt rx/lit,
        // followed by locales/ru-extra-templates.json (new Settings templates).
        if (ruTemplateEntries === undefined) {
          ruTemplateEntries = readRuTemplateData(rootDir, localesDir);
        }
        if (ruExtraEntries === undefined) {
          ruExtraEntries = readRuExtraTemplateData(rootDir, localesDir);
        }
        const ptTemplates =
          legacyPt && Array.isArray(legacyPt.t) ? legacyPt.t : [];
        const templateRelPath = path
          .relative(rootDir, path.join(localesDir, "ru-templates.json"))
          .split(path.sep)
          .join("/");
        const extraRelPath = path
          .relative(rootDir, path.join(localesDir, "ru-extra-templates.json"))
          .split(path.sep)
          .join("/");
        let legacyRu;
        try {
          legacyRu = compileRuTemplates(ruTemplateEntries, ptTemplates);
        } catch (err) {
          const detail = err && err.message ? err.message.replace(/^i18n build:\s*/, "") : String(err);
          throw new Error(templateRelPath + ": " + detail);
        }
        let extraRu;
        try {
          extraRu = compileRuExtraTemplates(ruExtraEntries);
        } catch (err) {
          const detail = err && err.message ? err.message.replace(/^i18n build:\s*/, "") : String(err);
          throw new Error(extraRelPath + ": " + detail);
        }
        legacy = legacyRu.concat(extraRu);
      }
      catalog = compileCatalog(poText, lang, { legacy });
    } catch (err) {
      const detail = err && err.message ? err.message.replace(/^i18n build:\s*/, "") : String(err);
      throw new Error("i18n build: " + relPath + ": " + detail);
    }
    pending.push({
      lang,
      catalog,
      jsonPath: path.join(jsonDir, lang + ".json"),
      rendererPath: path.join(rendererDir, "i18n-data-" + lang + ".js"),
    });
  }

  for (const item of pending) {
    writeFileAtomic(item.jsonPath, JSON.stringify(item.catalog, null, 2) + "\n");
    writeFileAtomic(item.rendererPath, rendererCatalogSource(item.lang, item.catalog));
  }
  return pending;
}

function main() {
  try {
    const built = buildCatalogs();
    if (built.length === 0) {
      console.error("i18n: no .po files found in locales/, nothing to build");
      return;
    }
    for (const item of built) {
      console.log(
        "i18n: built " + item.lang + " -> " +
          path.relative(REPO_ROOT, item.jsonPath).split(path.sep).join("/") + ", " +
          path.relative(REPO_ROOT, item.rendererPath).split(path.sep).join("/"),
      );
    }
  } catch (err) {
    console.error(err && err.message ? err.message : String(err));
    process.exitCode = 1;
  }
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
if (invokedPath === fileURLToPath(import.meta.url)) main();
