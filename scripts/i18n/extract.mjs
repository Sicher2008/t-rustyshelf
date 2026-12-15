#!/usr/bin/env node
// Extracts gettext-style calls (t/tp/tn/tnp) from TrustyShelf JS sources into
// locales/template.pot. Only calls on the __bsI18n and i18n objects with string
// literal message arguments are recognized. Requires acorn, acorn-walk and
// gettext-parser (devDependencies). The generated POT is committed.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "acorn";
import { simple } from "acorn-walk";
import gettextParser from "gettext-parser";

const CONTEXT_SEP = "\u0004";
const RECEIVERS = new Set(["__bsI18n", "i18n"]);
const METHODS = new Set(["t", "tp", "tn", "tnp"]);
const TEMPLATE_REL_PATH = "locales/template.pot";
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

function parseSource(code, filename) {
  const options = { ecmaVersion: "latest", allowHashBang: true, locations: true };
  let firstError;
  for (const sourceType of ["script", "module"]) {
    try {
      return parse(code, { ...options, sourceType });
    } catch (err) {
      if (!firstError) firstError = err;
    }
  }
  const message = firstError && firstError.message ? firstError.message : String(firstError);
  throw new Error("i18n extract: " + filename + ": " + message);
}

function stringArgument(call, index) {
  const arg = call.arguments[index];
  if (!arg || arg.type !== "Literal" || typeof arg.value !== "string") return null;
  return arg.value;
}

function matchCall(node) {
  if (node.type !== "CallExpression") return null;
  const callee = node.callee;
  if (!callee || callee.type !== "MemberExpression" || callee.computed) return null;
  if (callee.object.type !== "Identifier" || !RECEIVERS.has(callee.object.name)) return null;
  if (callee.property.type !== "Identifier" || !METHODS.has(callee.property.name)) return null;

  const method = callee.property.name;
  const args = node.arguments;
  const result = {};

  if (method === "t") {
    if (args.length < 1) return null;
    result.msgid = stringArgument(node, 0);
  } else if (method === "tp") {
    if (args.length < 2) return null;
    result.msgctxt = stringArgument(node, 0);
    result.msgid = stringArgument(node, 1);
  } else if (method === "tn") {
    if (args.length < 3) return null;
    result.msgid = stringArgument(node, 0);
    result.msgid_plural = stringArgument(node, 1);
  } else {
    // tnp(context, msgid, msgidPlural, n[, vars])
    if (args.length < 4) return null;
    result.msgctxt = stringArgument(node, 0);
    result.msgid = stringArgument(node, 1);
    result.msgid_plural = stringArgument(node, 2);
  }

  if (typeof result.msgid !== "string" || result.msgid === "") return null;
  if (method === "tp") {
    if (typeof result.msgctxt !== "string") return null;
    if (result.msgctxt === "") result.msgctxt = undefined;
  } else if (method === "tn" || method === "tnp") {
    if (typeof result.msgid_plural !== "string" || result.msgid_plural === "") return null;
    if (method === "tnp") {
      if (typeof result.msgctxt !== "string") return null;
      if (result.msgctxt === "") result.msgctxt = undefined;
    }
  }
  return result;
}

function entryKey(entry) {
  return (entry.msgctxt || "") + CONTEXT_SEP + entry.msgid;
}

function mergeEntry(target, entry) {
  const key = entryKey(entry);
  const existing = target.get(key);
  if (!existing) {
    const stored = { msgid: entry.msgid };
    if (entry.msgctxt !== undefined) stored.msgctxt = entry.msgctxt;
    if (entry.msgid_plural !== undefined) stored.msgid_plural = entry.msgid_plural;
    stored.refs = [...entry.refs];
    target.set(key, stored);
    return;
  }
  if (entry.msgid_plural !== undefined) {
    if (existing.msgid_plural === undefined) {
      existing.msgid_plural = entry.msgid_plural;
    } else if (existing.msgid_plural !== entry.msgid_plural) {
      throw new Error(
        "i18n extract: conflicting plural forms for msgid " + JSON.stringify(entry.msgid) +
          ": " + JSON.stringify(existing.msgid_plural) + " vs " + JSON.stringify(entry.msgid_plural),
      );
    }
  }
  for (const ref of entry.refs) {
    if (!existing.refs.includes(ref)) existing.refs.push(ref);
  }
}

function describeCall(call, node, filename) {
  const entry = { msgid: call.msgid };
  if (call.msgctxt !== undefined) entry.msgctxt = call.msgctxt;
  if (call.msgid_plural !== undefined) entry.msgid_plural = call.msgid_plural;
  entry.refs = [filename + ":" + node.loc.start.line];
  return entry;
}

/**
 * Extract translatable calls from one JS source string.
 * Returns an array of unique entries: { msgid, msgctxt?, msgid_plural?, refs }.
 */
export function extractCalls(code, filename) {
  const displayName = typeof filename === "string" && filename ? filename : "<input>";
  const ast = parseSource(code, displayName);
  const entries = new Map();
  simple(ast, {
    CallExpression(node) {
      const call = matchCall(node);
      if (!call) return;
      mergeEntry(entries, describeCall(call, node, displayName));
    },
  });
  return [...entries.values()];
}

function compareStrings(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Compile extracted entries into gettext POT source text (deterministic). */
export function buildPot(rawEntries) {
  const merged = new Map();
  for (const entry of rawEntries) mergeEntry(merged, entry);

  const entries = [...merged.values()].sort((a, b) => {
    const contextA = a.msgctxt || "";
    const contextB = b.msgctxt || "";
    if (contextA !== contextB) return compareStrings(contextA, contextB);
    return compareStrings(a.msgid, b.msgid);
  });

  const translations = {};
  for (const entry of entries) {
    const table = entry.msgctxt || "";
    if (!translations[table]) translations[table] = {};
    const poEntry = {
      msgid: entry.msgid,
      msgstr: [""],
      comments: { reference: entry.refs.join(" ") },
    };
    if (entry.msgctxt) poEntry.msgctxt = entry.msgctxt;
    if (entry.msgid_plural) poEntry.msgid_plural = entry.msgid_plural;
    translations[table][entry.msgid] = poEntry;
  }

  return gettextParser.po
    .compile(
      {
        charset: "utf-8",
        headers: {
          "Content-Type": "text/plain; charset=UTF-8",
          "Content-Transfer-Encoding": "8bit",
          "Project-Id-Version": "TrustyShelf",
        },
        translations,
      },
      { foldLength: 0 },
    )
    .toString();
}

function listJsFilesRecursive(dir) {
  let dirents;
  try {
    dirents = fs.readdirSync(dir, { withFileTypes: true });
  } catch (err) {
    if (err && err.code === "ENOENT") return [];
    throw err;
  }
  const files = [];
  for (const dirent of dirents.slice().sort((a, b) => compareStrings(a.name, b.name))) {
    const full = path.join(dir, dirent.name);
    if (dirent.isDirectory()) files.push(...listJsFilesRecursive(full));
    else if (dirent.isFile() && dirent.name.endsWith(".js")) files.push(full);
  }
  return files;
}

function listDirectJsFiles(dir) {
  let dirents;
  try {
    dirents = fs.readdirSync(dir, { withFileTypes: true });
  } catch (err) {
    if (err && err.code === "ENOENT") return [];
    throw err;
  }
  return dirents
    .filter((dirent) => dirent.isFile() && dirent.name.endsWith(".js"))
    .map((dirent) => path.join(dir, dirent.name))
    .sort(compareStrings);
}

function isExcluded(relPath) {
  if (relPath.startsWith("renderer/vendor/")) return true;
  if (relPath.startsWith("renderer/companion/")) return true;
  if (/^renderer\/i18n-data-[^/]+\.js$/.test(relPath)) return true;
  return false;
}

/** List source files scanned by the extractor, relative to the project root (POSIX). */
export function collectSourceFiles(rootDir = REPO_ROOT) {
  const root = path.resolve(rootDir);
  const groups = [];
  const mainFile = path.join(root, "main.js");
  if (fs.existsSync(mainFile) && fs.statSync(mainFile).isFile()) groups.push([mainFile]);
  groups.push(listJsFilesRecursive(path.join(root, "main")));
  groups.push(listDirectJsFiles(path.join(root, "shared")));
  groups.push(listDirectJsFiles(path.join(root, "renderer")));

  const files = [];
  for (const group of groups) {
    for (const fullPath of group) {
      const relPath = path.relative(root, fullPath).split(path.sep).join("/");
      if (relPath.startsWith("../") || relPath === "..") continue;
      if (isExcluded(relPath)) continue;
      files.push(relPath);
    }
  }
  return files;
}

/** Extract all calls from the project's source files. */
export function extractProject(options = {}) {
  const root = path.resolve(options.rootDir || REPO_ROOT);
  const entries = [];
  for (const relPath of collectSourceFiles(root)) {
    const code = fs.readFileSync(path.join(root, relPath), "utf8");
    entries.push(...extractCalls(code, relPath));
  }
  return entries;
}

/** Extract the project and write locales/template.pot (override paths via options for tests). */
export function writeTemplatePot(options = {}) {
  const root = path.resolve(options.rootDir || REPO_ROOT);
  const entries = extractProject({ rootDir: root });
  const pot = buildPot(entries);
  const outPath = options.outPath
    ? path.resolve(root, options.outPath)
    : path.join(root, TEMPLATE_REL_PATH);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, pot, "utf8");
  return { outPath, pot };
}

function main() {
  try {
    const { outPath } = writeTemplatePot();
    console.log(
      "i18n: wrote " + path.relative(REPO_ROOT, outPath).split(path.sep).join("/"),
    );
  } catch (err) {
    console.error(err && err.message ? err.message : String(err));
    process.exitCode = 1;
  }
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
if (invokedPath === fileURLToPath(import.meta.url)) main();
