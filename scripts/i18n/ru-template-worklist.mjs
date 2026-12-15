#!/usr/bin/env node
// Builds the deterministic Russian translation worklist for the legacy pt templates.
// English source text is recovered by replaying the old compile sources
// (scripts/i18n/keys.json + scripts/i18n/tr/*.txt) and matching them to the
// templates stored in shared/i18n-pt.json (t). The pt dictionary is never modified.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const WORKLIST_RELATIVE_PATH = "locales/ru-templates.worklist.json";

const PH_SOURCE = "\\$\\{((?:[^{}\\x60]|\\{(?:[^{}]|\\{[^{}]*\\})*\\}|\\x60(?:[^\\x60\\\\]|\\\\.)*\\x60)*)\\}";
const NUMERIC_EXPR_RE = new RegExp(
  "^(?:[a-zA-Z_$][\\w$]*(\\.[\\w$]+)*\\.length|[a-z]\\d?|[a-z]\\+1|[\\w.]+\\s*[-+]\\s*[\\w.]+|\\w+\\.(count|total|done|pct|n|got|added|left|points|checked|moved|shrunk|skipped|failed))$",
);
const PY_SPECIAL_RE = /[()\[\]{}?*+\-|^$\\.&~# \t\n\r\v\f]/g;

function readLegacySources(rootDir) {
  const keysPath = path.join(rootDir, "scripts", "i18n", "keys.json");
  const trDir = path.join(rootDir, "scripts", "i18n", "tr");
  const keys = JSON.parse(fs.readFileSync(keysPath, "utf8"));
  if (!Array.isArray(keys)) {
    throw new Error("ru-template-worklist: scripts/i18n/keys.json must be an array");
  }
  const tr = new Map();
  const files = fs.readdirSync(trDir).filter((name) => name.endsWith(".txt")).sort();
  for (const file of files) {
    const lines = fs.readFileSync(path.join(trDir, file), "utf8").split(/\r?\n/);
    for (const line of lines) {
      if (!line.trim()) continue;
      if (line.startsWith("=")) {
        const rest = line.slice(1);
        const bar = rest.indexOf("|");
        const en = bar < 0 ? rest : rest.slice(0, bar);
        const pt = bar < 0 ? "" : rest.slice(bar + 1);
        keys.push(en);
        tr.set(keys.length - 1, pt);
        continue;
      }
      const bar = line.indexOf("|");
      if (bar < 0) {
        throw new Error("ru-template-worklist: scripts/i18n/tr/" + file + ": missing | in " + JSON.stringify(line));
      }
      const index = Number(line.slice(0, bar));
      if (!Number.isInteger(index) || index < 0) {
        throw new Error("ru-template-worklist: scripts/i18n/tr/" + file + ": bad key index " + JSON.stringify(line.slice(0, bar)));
      }
      tr.set(index, line.slice(bar + 1));
    }
  }
  return { keys, tr };
}

function splitEnglish(text) {
  const parts = [];
  const exprs = [];
  const tokenRe = new RegExp(PH_SOURCE + "|\\{\\}", "g");
  let pos = 0;
  let match;
  while ((match = tokenRe.exec(text))) {
    parts.push(text.slice(pos, match.index));
    exprs.push(match[0] === "{}" ? null : match[1]);
    pos = match.index + match[0].length;
  }
  parts.push(text.slice(pos));
  return { parts, exprs };
}

function ternary(expr) {
  const match = /^([\s\S]*?)\?\s*(["'])([\s\S]*?)\2\s*:\s*(["'])([\s\S]*?)\4\s*$/.exec(expr.trim());
  if (!match) return null;
  const cond = match[1];
  return {
    cond,
    a: match[3],
    b: match[5],
    pluralFirst: /(>\s*1|!==?\s*1)/.test(cond),
  };
}

function pythonEscape(text) {
  return text.replace(PY_SPECIAL_RE, (ch) => "\\" + ch);
}

function normalizeSpace(text) {
  return text.split(/\s+/).filter(Boolean).join(" ");
}

/** Replay compile.py enough to pair each legacy pt template with its English source. */
function compileEnglishTemplates(sources) {
  const { keys, tr } = sources;
  const exact = new Map();
  const records = [];
  const errors = [];
  const ptTokenRe = new RegExp(
    "\\[\\[\\$\\{(.*?)\\}\\|([^|\\]]*)\\|([^\\]]*)\\]\\]|" + PH_SOURCE + "|\\{\\}",
    "g",
  );
  for (const [index, pt] of tr) {
    const en = keys[index];
    if (en === undefined) {
      errors.push([index, "key index out of range"]);
      continue;
    }
    if (pt === en) continue;
    const { parts, exprs } = splitEnglish(en);
    if (exprs.length === 0) {
      exact.set(normalizeSpace(en), pt.includes("[[") ? pt : normalizeSpace(pt));
      continue;
    }
    let rx = "";
    for (let j = 0; j < parts.length; j++) {
      rx += pythonEscape(parts[j]).replace(/\\ /g, " ");
      if (j >= exprs.length) continue;
      const expr = exprs[j];
      const choice = expr ? ternary(expr) : null;
      if (choice) {
        const options = [...new Set([choice.a, choice.b])]
          .sort((left, right) => right.length - left.length)
          .map(pythonEscape)
          .join("|");
        rx += "(" + options + ")";
      } else if (expr && NUMERIC_EXPR_RE.test(expr.trim())) {
        rx += "([\\d.,]+)";
      } else {
        rx += "(.*?)";
      }
    }
    const out = [];
    let pos = 0;
    let positional = 0;
    let ok = true;
    ptTokenRe.lastIndex = 0;
    let match;
    while ((match = ptTokenRe.exec(pt))) {
      if (match.index > pos) out.push(pt.slice(pos, match.index));
      if (match[0].startsWith("[[")) {
        const expr = match[1];
        const group = exprs.indexOf(expr);
        if (group < 0) {
          errors.push([index, "plural expression not in English source", expr]);
          ok = false;
          break;
        }
        const choice = ternary(expr);
        let a = choice ? choice.a : "";
        let b = choice ? choice.b : "";
        let first = match[2];
        let second = match[3];
        if (choice && choice.pluralFirst) {
          const swap = first;
          first = second;
          second = swap;
        }
        out.push({ g: group, a, b, o: [first, second] });
      } else if (match[0] === "{}") {
        const slots = exprs.map((expr, k) => (expr === null ? k : -1)).filter((k) => k >= 0);
        if (positional >= slots.length) {
          errors.push([index, "too many {}"]);
          ok = false;
          break;
        }
        out.push({ g: slots[positional] });
        positional += 1;
      } else {
        const expr = match[4];
        const group = exprs.indexOf(expr);
        if (group < 0) {
          errors.push([index, "expression not in English source", expr.slice(0, 60)]);
          ok = false;
          break;
        }
        out.push({ g: group });
      }
      pos = match.index + match[0].length;
    }
    if (!ok) continue;
    if (pos < pt.length) out.push(pt.slice(pos));
    const lits = parts
      .filter((part) => part.trim())
      .sort((left, right) => right.length - left.length);
    if (lits.length === 0 || lits[0].trim().length < 3) continue;
    if (records.some((record) => record.rx === rx)) continue;
    records.push({
      rx,
      out,
      lit: lits[0].trim(),
      exprCount: exprs.length,
      en,
      parts,
      exprs,
      trIndex: index,
    });
  }
  records.sort(
    (left, right) =>
      right.rx.replace(/\(\.\*\?\)/g, "").length - left.rx.replace(/\(\.\*\?\)/g, "").length,
  );
  return { exactCount: exact.size, records, errors };
}

function englishTemplate(record) {
  let text = "";
  for (let j = 0; j < record.parts.length; j++) {
    text += record.parts[j];
    if (j < record.exprs.length) text += "<" + j + ">";
  }
  return text;
}

function tokenizedPt(out) {
  let text = "";
  for (const piece of out) {
    if (typeof piece === "string") {
      text += piece;
    } else if (piece && piece.o) {
      text += "[[<" + piece.g + ">|" + piece.o.join("|") + "]]";
    } else if (piece && typeof piece === "object") {
      text += "<" + piece.g + ">";
    }
  }
  return text;
}

function groupNotes(record) {
  const notes = [];
  for (let j = 0; j < record.exprs.length; j++) {
    const expr = record.exprs[j];
    if (expr === null) {
      notes.push({ g: j, kind: "slot", expr: "{}" });
      continue;
    }
    const choice = ternary(expr);
    if (choice) {
      notes.push({ g: j, kind: "choice", expr, a: choice.a, b: choice.b });
    } else if (NUMERIC_EXPR_RE.test(expr.trim())) {
      notes.push({ g: j, kind: "count", expr });
    } else {
      notes.push({ g: j, kind: "text", expr });
    }
  }
  return notes;
}

function numericOperands(condition) {
  const out = [];
  const re = /([A-Za-z0-9_$.()\[\]|&+\- ]+?)\s*(===|!==|==|!=|>=|<=|>|<)\s*1(?!\d)/g;
  let match;
  while ((match = re.exec(condition))) {
    const operand = match[1].trim();
    if (!operand) continue;
    out.push(operand);
    for (const part of operand.split(/&&|\|\|/).map(part => part.trim()).filter(Boolean)) {
      if (part !== operand) out.push(part);
    }
  }
  return out;
}

// The old pt out uses the ternary's own capture group as the suffix choice group.
// The number to pluralize is a different group (the operand captured by the
// template); find it so [[<g>|...]] points at the count, not at the suffix.
function countGroupFor(record, suffixGroup) {
  const expr = record.exprs[suffixGroup];
  if (expr === null || expr === undefined) return null;
  const choice = ternary(expr);
  if (!choice) return null;
  const operands = numericOperands(choice.cond);
  for (const operand of operands) {
    const exact = record.exprs.findIndex(value =>
      value !== null && value !== undefined && value.trim() === operand);
    if (exact >= 0) return exact;
  }
  for (const operand of operands) {
    const contained = record.exprs.findIndex(value =>
      value !== null && value !== undefined &&
      ternary(value) === null &&
      (value.includes(operand) || operand.includes(value)));
    if (contained >= 0) return contained;
  }
  return null;
}

function pluralNotes(record) {
  const seen = new Set();
  const notes = [];
  const exprs = Array.isArray(record.exprs) ? record.exprs : [];
  for (const piece of record.out) {
    if (!piece || typeof piece !== "object" || !piece.o) continue;
    const key = piece.g + "\u0000" + piece.a + "\u0000" + piece.b + "\u0000" + piece.o.join("\u0000");
    if (seen.has(key)) continue;
    seen.add(key);
    const countGroup = exprs.length > 0 ? countGroupFor({ exprs }, piece.g) : null;
    notes.push({
      g: piece.g,
      suffixGroup: piece.g,
      countGroup,
      usable: countGroup !== null,
      a: piece.a,
      b: piece.b,
      pt: piece.o,
    });
  }
  return notes;
}

export function buildWorklist(options = {}) {
  const rootDir = path.resolve(options.rootDir || REPO_ROOT);
  const ptPath = path.join(rootDir, "shared", "i18n-pt.json");
  const ptJson = JSON.parse(fs.readFileSync(ptPath, "utf8"));
  const ptTemplates = ptJson && Array.isArray(ptJson.t) ? ptJson.t : null;
  if (!ptTemplates) {
    throw new Error("ru-template-worklist: shared/i18n-pt.json has no t array");
  }
  const replay = compileEnglishTemplates(readLegacySources(rootDir));
  const byRx = new Map(replay.records.map((record) => [record.rx, record]));
  let recovered = 0;
  let fallback = 0;
  const templates = ptTemplates.map((pt, id) => {
    if (!Array.isArray(pt) || typeof pt[0] !== "string" || !Array.isArray(pt[1])) {
      throw new Error("ru-template-worklist: shared/i18n-pt.json t[" + id + "] is malformed");
    }
    const record =
      replay.records[id] && replay.records[id].rx === pt[0] ? replay.records[id] : byRx.get(pt[0]);
    const ptText = tokenizedPt(pt[1]);
    if (!record) {
      fallback += 1;
      return {
        id,
        en: ptText,
        enSource: "pt-fallback",
        pt: ptText,
        groups: [],
        plurals: pluralNotes({ out: pt[1], exprs: [] }),
      };
    }
    recovered += 1;
    const plurals = pluralNotes(record);
    const suffixGroups = new Set(plurals.map(item => item.suffixGroup));
    const countGroups = new Set(
      plurals.map(item => item.countGroup).filter(group => group !== null),
    );
    const groups = groupNotes(record).map(group => {
      if (suffixGroups.has(group.g)) group.pluralSuffix = true;
      if (countGroups.has(group.g)) group.pluralCount = true;
      return group;
    });
    return {
      id,
      en: englishTemplate(record),
      enSource: "keys+tr",
      pt: ptText,
      groups,
      plurals,
    };
  });
  return {
    format: 1,
    generator: "scripts/i18n/ru-template-worklist.mjs",
    source: "shared/i18n-pt.json (t) + scripts/i18n/keys.json + scripts/i18n/tr/*.txt",
    note:
      "English text uses <g> for legacy regex capture group g (0-based). " +
      "A Russian translation in locales/ru-templates.json uses the same tokens plus " +
      "[[<g>|form1|form2|form3+]]. For a plural use plurals[].countGroup, never plurals[].g " +
      "(that is the old pt suffix choice group and the compiler rejects it). " +
      "If countGroup is null the choice is not count-based: do not use a plural token. " +
      "Every meaningful plain <g> from the old pt template must still appear at least once " +
      "(duplicates are allowed). pt is the existing tokenized Portuguese translation.",
    count: templates.length,
    recoveredFromOldSources: recovered,
    fallbackTemplates: fallback,
    templates,
  };
}

export function serializeWorklist(worklist) {
  return JSON.stringify(worklist, null, 2) + "\n";
}

function main() {
  try {
    const worklist = buildWorklist();
    const outPath = path.join(REPO_ROOT, WORKLIST_RELATIVE_PATH);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, serializeWorklist(worklist), "utf8");
    console.log(
      "i18n: wrote " + WORKLIST_RELATIVE_PATH + " (" + worklist.count + " templates, " +
        worklist.recoveredFromOldSources + " recovered, " + worklist.fallbackTemplates + " fallback)",
    );
  } catch (err) {
    console.error(err && err.message ? err.message : String(err));
    process.exitCode = 1;
  }
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
if (invokedPath === fileURLToPath(import.meta.url)) main();
