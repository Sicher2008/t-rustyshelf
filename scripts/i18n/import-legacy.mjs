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

/** Count the capturing groups in a legacy template regex (compile.py only emits plain groups). */
export function countRegexGroups(rx) {
  if (typeof rx !== 'string') {
    throw new Error('i18n templates: regex must be a string');
  }
  let count = 0;
  let inClass = false;
  for (let i = 0; i < rx.length; i++) {
    const ch = rx[i];
    if (ch === '\\') {
      i += 1;
      continue;
    }
    if (inClass) {
      if (ch === ']') inClass = false;
      continue;
    }
    if (ch === '[') {
      inClass = true;
      continue;
    }
    if (ch !== '(') continue;
    if (rx[i + 1] !== '?') {
      count += 1;
      continue;
    }
    // (?<name>...) is capturing; (?:...), (?=...), (?!...), (?<=...), (?<!...) are not.
    if (rx[i + 2] === '<' && rx[i + 3] !== '=' && rx[i + 3] !== '!') count += 1;
  }
  return count;
}

function templateError(id, detail, label = 'ru-templates') {
  return new Error(label + ' template ' + id + ': ' + detail);
}

/**
 * Parse one Russian legacy template (locales/ru-templates.json value) into legacy out pieces.
 * Tokens: <g> is a 0-based regex capture group; [[<g>|form1|form2|form3|...]] is a plural
 * selected by the numeric value of group g. Everything else is literal text.
 */
export function parseLegacyTemplate(template, id, groupCount, label = 'ru-templates') {
  if (typeof template !== 'string') {
    throw templateError(id, 'translation must be a string', label);
  }
  if (!Number.isInteger(groupCount) || groupCount < 0) {
    throw templateError(id, 'template regex has an invalid group count', label);
  }
  const out = [];
  const pushLiteral = (text) => {
    if (!text) return;
    if (typeof out[out.length - 1] === 'string') out[out.length - 1] += text;
    else out.push(text);
  };
  let i = 0;
  while (i < template.length) {
    const ch = template[i];
    if (ch === '<') {
      const match = /^<(\d+)>/.exec(template.slice(i));
      if (!match) {
        throw templateError(id, 'unexpected "<" at position ' + i + ' (expected <g>)', label);
      }
      const g = Number(match[1]);
      if (g >= groupCount) {
        throw templateError(id, 'group <' + g + '> is out of range (template has ' + groupCount + ' group(s))', label);
      }
      out.push({ g });
      i += match[0].length;
      continue;
    }
    if (ch === '[' && template[i + 1] === '[') {
      const close = template.indexOf(']]', i + 2);
      if (close === -1) {
        throw templateError(id, 'unclosed "[[" at position ' + i, label);
      }
      const body = template.slice(i + 2, close);
      const match = /^<(\d+)>\|([\s\S]*)$/.exec(body);
      if (!match) {
        throw templateError(id, 'plural at position ' + i + ' must look like [[<g>|form1|form2|form3]]', label);
      }
      const g = Number(match[1]);
      if (g >= groupCount) {
        throw templateError(id, 'group <' + g + '> is out of range (template has ' + groupCount + ' group(s))', label);
      }
      const forms = match[2].split('|');
      if (forms.length < 3) {
        throw templateError(id, 'plural for group <' + g + '> needs at least 3 forms, got ' + forms.length, label);
      }
      forms.forEach((form, index) => {
        if (form.trim() === '') {
          throw templateError(id, 'plural form ' + (index + 1) + ' for group <' + g + '> is empty', label);
        }
      });
      out.push({ g, o: forms });
      i = close + 2;
      continue;
    }
    if (ch === ']' && template[i + 1] === ']') {
      throw templateError(id, 'unexpected "]]" at position ' + i, label);
    }
    pushLiteral(ch);
    i += 1;
  }
  return out;
}

/**
 * Compile locales/ru-templates.json (id -> Russian template) against the old pt template list.
 * Returns legacy t entries for ru in pt template order, reusing rx/lit from shared/i18n-pt.json.
 */
export function compileRuTemplates(entries, ptTemplates) {
  if (!entries || typeof entries !== 'object' || Array.isArray(entries)) {
    throw new Error('ru-templates: expected a JSON object mapping template id to Russian text');
  }
  if (!Array.isArray(ptTemplates)) {
    throw new Error('ru-templates: legacy pt templates are missing');
  }
  const ids = Object.keys(entries).sort((a, b) => Number(a) - Number(b));
  const compiled = [];
  for (const key of ids) {
    if (!/^\d+$/.test(key) || String(Number(key)) !== key) {
      throw new Error('ru-templates template ' + JSON.stringify(key) + ': id must be a non-negative integer');
    }
    const id = Number(key);
    if (id >= ptTemplates.length) {
      throw new Error(
        'ru-templates template ' + id + ': id out of range 0..' + Math.max(0, ptTemplates.length - 1),
      );
    }
    const value = entries[key];
    if (typeof value !== 'string' || value.trim() === '') {
      throw templateError(id, 'translation must be a non-empty string');
    }
    const pt = ptTemplates[id];
    if (!Array.isArray(pt) || typeof pt[0] !== 'string' || typeof pt[2] !== 'string') {
      throw templateError(id, 'legacy pt template is malformed');
    }
    const pieces = parseLegacyTemplate(value, id, countRegexGroups(pt[0]));
    const suffixGroups = new Set();
    const requiredGroups = new Set();
    for (const piece of Array.isArray(pt[1]) ? pt[1] : []) {
      if (!piece || typeof piece !== 'object') continue;
      if (Array.isArray(piece.o)) suffixGroups.add(piece.g);
      else if (Number.isInteger(piece.g)) requiredGroups.add(piece.g);
    }
    const usedGroups = new Set();
    for (const piece of pieces) {
      if (!piece || typeof piece !== 'object') continue;
      if (Array.isArray(piece.o) && suffixGroups.has(piece.g)) {
        throw templateError(
          id,
          'plural token [[<' + piece.g + '>|...]] uses group <' + piece.g +
            '>, which is a two-form suffix choice group in the old pt template; ' +
            'use the numeric count group instead',
        );
      }
      usedGroups.add(piece.g);
    }
    for (const group of [...requiredGroups].sort((left, right) => left - right)) {
      if (!usedGroups.has(group)) {
        throw templateError(id, 'translation drops group <' + group + '> used by the old pt template');
      }
    }
    const entry = pt.slice();
    entry[1] = pieces;
    compiled.push(entry);
  }
  return compiled;
}

const EXTRA_TEMPLATE_LABEL = 'ru-extra-templates';

function extraTemplateError(id, detail) {
  return new Error(EXTRA_TEMPLATE_LABEL + ' template ' + id + ': ' + detail);
}

function escapeRegexLiteral(text) {
  return text.replace(/[.*+?^$\{\}()|[\]\\]/g, '\\$&');
}

/**
 * Compile locales/ru-extra-templates.json into legacy t entries.
 * Each entry is {id, en, ru}: en is the English template with <0>, <1>, ... placeholders;
 * ru uses the same <g> tokens and [[<g>|form1|form2|...]] plurals. The regex is derived
 * from en: placeholders become (.*?) groups, other characters are escaped, and the result
 * is anchored with ^...$. The literal prefilter is the longest non-empty literal segment
 * of en (stripped). The build appends these entries after the 631 old ru templates, so
 * they never shadow an old match.
 */
export function compileRuExtraTemplates(entries) {
  if (!Array.isArray(entries)) {
    throw new Error('ru-extra-templates: expected a JSON array of {id, en, ru} objects');
  }
  const seen = new Set();
  const compiled = [];
  for (let index = 0; index < entries.length; index++) {
    const entry = entries[index];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error('ru-extra-templates entry ' + index + ': must be an object');
    }
    const id = entry.id;
    if (!Number.isInteger(id) || id < 0) {
      throw new Error('ru-extra-templates entry ' + index + ': id must be a non-negative integer');
    }
    if (seen.has(id)) throw extraTemplateError(id, 'duplicate id');
    seen.add(id);
    if (typeof entry.en !== 'string' || entry.en.trim() === '') {
      throw extraTemplateError(id, 'en must be a non-empty string');
    }
    if (typeof entry.ru !== 'string' || entry.ru.trim() === '') {
      throw extraTemplateError(id, 'ru must be a non-empty string');
    }

    let pattern = '';
    let groupCount = 0;
    let last = 0;
    const literals = [];
    const tokenRe = /<(\d+)>/g;
    let match;
    while ((match = tokenRe.exec(entry.en))) {
      const literal = entry.en.slice(last, match.index);
      if (literal.includes('<')) {
        throw extraTemplateError(id, 'unexpected "<" in English template (expected <g> placeholder)');
      }
      pattern += escapeRegexLiteral(literal) + '(.*?)';
      literals.push(literal);
      const group = Number(match[1]);
      if (group !== groupCount) {
        throw extraTemplateError(
          id,
          'placeholder <' + group + '> is out of order (expected <' + groupCount + '>)',
        );
      }
      groupCount += 1;
      last = match.index + match[0].length;
    }
    const tail = entry.en.slice(last);
    if (tail.includes('<')) {
      throw extraTemplateError(id, 'unexpected "<" in English template (expected <g> placeholder)');
    }
    pattern += escapeRegexLiteral(tail);
    literals.push(tail);
    if (groupCount === 0) {
      throw extraTemplateError(id, 'English template has no <g> placeholder');
    }

    const pieces = parseLegacyTemplate(entry.ru, id, groupCount, EXTRA_TEMPLATE_LABEL);
    const literal = literals
      .map((text) => text.trim())
      .filter((text) => text.length > 0)
      .sort((left, right) => right.length - left.length)[0];
    if (!literal) {
      throw extraTemplateError(id, 'English template has no literal segment for matching');
    }
    const rx = '^' + pattern + '$';
    try {
      new RegExp(rx);
    } catch (err) {
      throw extraTemplateError(
        id,
        'English template does not compile to a regex: ' + (err && err.message ? err.message : String(err)),
      );
    }
    compiled.push([rx, pieces, literal]);
  }
  return compiled;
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
