#!/usr/bin/env node
// Imports the legacy Portuguese dictionary (shared/i18n-pt.json) into gettext PO:
//   locales/pt.po - every exact pair from legacy d
//   locales/ru.po - the same msgids with empty msgstr (English fallback)
// The legacy t templates are transitional pt-only data for scripts/i18n/build.mjs
// and are intentionally not written to the PO files.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import gettextParser from "gettext-parser";

import { LANGUAGES } from "./languages.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

const PLURAL_FORMS = {
  pt: "nplurals=2; plural=(n > 1);",
  ru: "nplurals=3; plural=(n%10==1 && n%100!=11 ? 0 : n%10>=2 && n%10<=4 && (n%100<10 || n%100>=20) ? 1 : 2);",
};

function hasOwn(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

/** Split a legacy dictionary into exact message pairs and template entries. */
export function importLegacy(legacyJson) {
  if (!legacyJson || typeof legacyJson !== "object" || Array.isArray(legacyJson)) {
    throw new Error("i18n import: legacy catalog must be an object");
  }
  const d = legacyJson.d === undefined ? {} : legacyJson.d;
  if (!d || typeof d !== "object" || Array.isArray(d)) {
    throw new Error("i18n import: legacy d must be an object");
  }
  const templates = legacyJson.t === undefined ? [] : legacyJson.t;
  if (!Array.isArray(templates)) {
    throw new Error("i18n import: legacy t must be an array");
  }
  const messages = {};
  for (const [msgid, msgstr] of Object.entries(d)) {
    if (typeof msgstr !== "string") {
      throw new Error("i18n import: legacy d[" + JSON.stringify(msgid) + "] must be a string");
    }
    if (msgid === "") {
      throw new Error("i18n import: legacy d contains an empty msgid");
    }
    messages[msgid] = msgstr;
  }
  return { messages, templates: templates.slice() };
}

function compilePo(lang, messages) {
  if (typeof lang !== "string" || !hasOwn(LANGUAGES, lang) || !hasOwn(PLURAL_FORMS, lang)) {
    throw new Error("i18n import: unsupported language " + JSON.stringify(String(lang)));
  }
  const translations = { "": {} };
  for (const [msgid, msgstr] of Object.entries(messages)) {
    translations[""][msgid] = { msgid, msgstr: [msgstr] };
  }
  const table = {
    charset: "utf-8",
    headers: {
      "Content-Type": "text/plain; charset=UTF-8",
      "Content-Transfer-Encoding": "8bit",
      "Language": lang,
      "Plural-Forms": PLURAL_FORMS[lang],
    },
    translations,
  };
  const compiled = gettextParser.po.compile(table).toString();
  const headerEnd = compiled.indexOf("\n\n");
  if (headerEnd === -1) {
    throw new Error("i18n import: compiled PO has no header block");
  }
  // gettext-parser lowercases the charset; keep the conventional UTF-8 spelling.
  const header = compiled.slice(0, headerEnd).replace("charset=utf-8", "charset=UTF-8");
  return header + compiled.slice(headerEnd);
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

/**
 * Read shared/i18n-pt.json and write locales/pt.po and locales/ru.po.
 * Options allow tests to use a temporary root; both files are written atomically.
 */
export function writeLegacyCatalogs(options = {}) {
  const rootDir = path.resolve(options.rootDir || REPO_ROOT);
  const localesDir = options.localesDir
    ? path.resolve(rootDir, options.localesDir)
    : path.join(rootDir, "locales");
  const legacyPath = options.legacyPath
    ? path.resolve(rootDir, options.legacyPath)
    : path.join(rootDir, "shared", "i18n-pt.json");

  const legacyJson = JSON.parse(fs.readFileSync(legacyPath, "utf8"));
  const { messages, templates } = importLegacy(legacyJson);
  const ruMessages = {};
  for (const msgid of Object.keys(messages)) ruMessages[msgid] = "";

  const ptPo = compilePo("pt", messages);
  const ruPo = compilePo("ru", ruMessages);
  const ptPath = path.join(localesDir, "pt.po");
  const ruPath = path.join(localesDir, "ru.po");
  writeFileAtomic(ptPath, ptPo);
  writeFileAtomic(ruPath, ruPo);
  return { messages, templates, ptPath, ruPath };
}

function main() {
  try {
    const result = writeLegacyCatalogs();
    console.log(
      "i18n: imported " + Object.keys(result.messages).length +
        " legacy pt entries -> locales/pt.po, locales/ru.po (" +
        result.templates.length + " templates kept in build input only)",
    );
  } catch (err) {
    console.error(err && err.message ? err.message : String(err));
    process.exitCode = 1;
  }
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
if (invokedPath === fileURLToPath(import.meta.url)) main();
