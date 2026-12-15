import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

import { compileRuTemplates, countRegexGroups, parseLegacyTemplate } from '../../scripts/i18n/import-legacy.mjs';
import { buildCatalogs, compileCatalog } from '../../scripts/i18n/build.mjs';
import { buildWorklist } from '../../scripts/i18n/ru-template-worklist.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const LEGACY = JSON.parse(fs.readFileSync(path.join(ROOT, 'shared', 'i18n-pt.json'), 'utf8'));
const RU = JSON.parse(fs.readFileSync(path.join(ROOT, 'locales', 'ru-templates.json'), 'utf8'));

// The old pt template did not inflect these, so the worklist labels their groups
// "text"; their source expressions are numeric counts/points/pages in the renderer.
const NUMERIC_TEXT_EXPRESSIONS = new Set([
  'pvFound',
  'min',
  'kept',
  'ss.reduce((a,n)=>a+m.seasons[n].length,0)',
  'PDF_CUT',
  'S.coverUndoCount()',
  'allShelves.filter(s=>s.kind!=="home").length',
  'r.checked||0',
  'cut.max',
  'Number(st.points).toLocaleString()',
  'Math.round(ms / 6e4)',
  'pr.points.toLocaleString()',
  'days',
  'st.pages',
  'i.players',
  'RA.profile.points.toLocaleString()',
  'man',
]);

test('locales/ru-templates.json translates every one of the 631 legacy template ids', () => {
  assert.ok(RU && typeof RU === 'object' && !Array.isArray(RU));
  assert.equal(LEGACY.t.length, 631);
  assert.equal(Object.keys(RU).length, 631);
  for (let id = 0; id < LEGACY.t.length; id++) {
    const value = RU[String(id)];
    assert.equal(typeof value, 'string', 'template ' + id + ' must be a string');
    assert.ok(value.trim().length > 0, 'template ' + id + ' is empty');
    assert.doesNotThrow(
      () => parseLegacyTemplate(value, id, countRegexGroups(LEGACY.t[id][0])),
      'template ' + id,
    );
  }
});

test('Russian plural tokens have three forms and select numeric count groups', () => {
  const worklist = buildWorklist({ rootDir: ROOT });
  assert.equal(worklist.templates.length, 631);
  let pluralTokens = 0;
  let usablePluralsCovered = 0;
  for (const entry of worklist.templates) {
    const id = entry.id;
    const pieces = parseLegacyTemplate(
      RU[String(id)],
      id,
      countRegexGroups(LEGACY.t[id][0]),
    );
    const suffixGroups = new Set(
      entry.groups.filter(group => group.pluralSuffix).map(group => group.g),
    );
    const selectors = new Set();
    for (const piece of pieces) {
      if (!piece || !Array.isArray(piece.o)) continue;
      pluralTokens += 1;
      selectors.add(piece.g);
      assert.equal(piece.o.length, 3, 'id ' + id + ' group ' + piece.g + ' must have 3 forms');
      for (const form of piece.o) {
        assert.equal(typeof form, 'string', 'id ' + id + ' group ' + piece.g);
        assert.ok(form.trim().length > 0, 'id ' + id + ' group ' + piece.g + ' has an empty form');
      }
      assert.ok(
        !suffixGroups.has(piece.g),
        'id ' + id + ' must not pluralize suffix choice group ' + piece.g,
      );
      const group = entry.groups.find(item => item.g === piece.g);
      assert.ok(group, 'id ' + id + ' group ' + piece.g + ' is missing from the worklist');
      assert.notEqual(group.kind, 'choice', 'id ' + id + ' group ' + piece.g + ' is a choice group');
      const isUsableCount = entry.plurals.some(
        plural => plural.usable && plural.countGroup === piece.g,
      );
      const isNumeric =
        isUsableCount ||
        group.kind === 'count' ||
        group.pluralCount === true ||
        NUMERIC_TEXT_EXPRESSIONS.has(group.expr);
      assert.ok(
        isNumeric,
        'id ' + id + ' group ' + piece.g + ' is not a numeric count group: ' + group.expr,
      );
    }
    for (const plural of entry.plurals) {
      if (!plural.usable) continue;
      assert.ok(
        selectors.has(plural.countGroup),
        'id ' + id + ' has no Russian plural token for count group ' + plural.countGroup,
      );
      usablePluralsCovered += 1;
    }
  }
  assert.ok(pluralTokens >= 86, 'expected Russian plural tokens for the legacy plurals');
  assert.equal(usablePluralsCovered, 86);
});

test('the 631 Russian templates compile against the old pt regex/literals', () => {
  const compiled = compileRuTemplates(RU, LEGACY.t);
  assert.equal(compiled.length, 631);
  for (let id = 0; id < compiled.length; id++) {
    assert.equal(compiled[id][0], LEGACY.t[id][0], 'id ' + id + ' regex');
    assert.equal(compiled[id][2], LEGACY.t[id][2], 'id ' + id + ' literal');
  }
  // id 273 keeps the optional " · N game folders" suffix capture (group 1).
  assert.ok(compiled[273][1].some(piece => piece && piece.g === 1));
  const catalog = compileCatalog(
    fs.readFileSync(path.join(ROOT, 'locales', 'ru.po'), 'utf8'),
    'ru',
    { legacy: compiled },
  );
  assert.equal(catalog.t.length, 631);
  assert.equal(catalog.htmlLang, 'ru');
});

test('buildCatalogs succeeds with the full Russian template files and leaves pt templates unchanged', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-i18n-ru-full-'));
  try {
    fs.mkdirSync(path.join(root, 'locales'), { recursive: true });
    fs.mkdirSync(path.join(root, 'shared'), { recursive: true });
    for (const file of [
      'locales/ru.po',
      'locales/pt.po',
      'locales/ru-templates.json',
      'locales/ru-extra-templates.json',
      'shared/i18n-pt.json',
    ]) {
      fs.copyFileSync(path.join(ROOT, file), path.join(root, file));
    }
    const built = buildCatalogs({ rootDir: root });
    assert.deepEqual(built.map(item => item.lang), ['pt', 'ru']);

    const ptJson = JSON.parse(
      fs.readFileSync(path.join(root, 'shared', 'i18n-data', 'pt.json'), 'utf8'),
    );
    assert.equal(ptJson.t.length, 631);
    assert.deepEqual(ptJson.t, LEGACY.t);

    const ruJson = JSON.parse(
      fs.readFileSync(path.join(root, 'shared', 'i18n-data', 'ru.json'), 'utf8'),
    );
    assert.equal(ruJson.t.length, 705);
    const id10 = ruJson.t[10][1].find(piece => piece && Array.isArray(piece.o));
    assert.ok(id10, 'id 10 plural piece is missing');
    assert.equal(id10.g, 0);
    assert.equal(id10.o.length, 3);
    assert.ok(ruJson.t[273][1].some(piece => piece && piece.g === 1));

    const sandbox = { window: {} };
    vm.runInNewContext(
      fs.readFileSync(path.join(root, 'renderer', 'i18n-data-ru.js'), 'utf8'),
      sandbox,
    );
    assert.equal(sandbox.window.__BS_I18N.ru.t.length, 705);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
