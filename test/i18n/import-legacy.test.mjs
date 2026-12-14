import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import gettextParser from 'gettext-parser';

import { importLegacy, writeLegacyCatalogs } from '../../scripts/i18n/import-legacy.mjs';
import { compileCatalog, buildCatalogs } from '../../scripts/i18n/build.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const LEGACY_PATH = path.join(REPO_ROOT, 'shared', 'i18n-pt.json');
const REAL_LEGACY = JSON.parse(fs.readFileSync(LEGACY_PATH, 'utf8'));
const PT_PO_PATH = path.join(REPO_ROOT, 'locales', 'pt.po');
const RU_PO_PATH = path.join(REPO_ROOT, 'locales', 'ru.po');

const RU_PLURAL_FORMS =
  'nplurals=3; plural=(n%10==1 && n%100!=11 ? 0 : n%10>=2 && n%10<=4 && (n%100<10 || n%100>=20) ? 1 : 2);';

// Task 7 pilot: these legacy msgids are translated in ru.po; all other legacy strings stay empty.
const RU_PILOT_MSGIDS = new Set([
  'Close',
  'Close (B / Esc)',
  'Language',
  'The language the screen and the system windows (open, save, errors) are shown in. The screen reloads to switch.',
  'Find a game (/)',
  'Find a game',
  'Type a title',
  '{n} setting found',
  'INSTRUCTION BOOKLET',
  'About this game',
  'No description yet. Download box art and info in Settings to fill this page.',
  'Details',
  'Developer',
  'Publisher',
  'Released',
  'Genre',
  'Players',
  'Rating',
  'Community score',
  'Region',
  'System',
  'Read manual',
  'Read booklet',
  'Read the booklet',
  'Read the manual',
  'Booklet made by (T)rustyShelf \u00b7 not an original manual',
  '(T)rustyShelf edition \u00b7 not an original manual',
  'This game shipped without a printed manual; its controls and guide are inside the game.',
  'Choose a folder for your box art and manuals',
  'Back up (T)rustyShelf settings',
  'Art library folder',
  'Back up settings',
]);

function entryText(entry) {
  if (!entry) return undefined;
  if (Array.isArray(entry.msgstr)) return entry.msgstr.join('');
  return typeof entry.msgstr === 'string' ? entry.msgstr : '';
}

function parsePo(filePath) {
  return gettextParser.po.parse(fs.readFileSync(filePath, 'utf8'));
}

function poEntries(parsed) {
  const out = {};
  for (const [msgid, entry] of Object.entries(parsed.translations[''] || {})) {
    if (!msgid) continue;
    out[msgid] = entryText(entry);
  }
  return out;
}

function assertLegacyPairsPresent(entries, label) {
  for (const [msgid, msgstr] of Object.entries(REAL_LEGACY.d)) {
    assert.equal(entries[msgid], msgstr, label + ': msgid ' + msgid);
  }
}

test('importLegacy returns exact pairs and templates from a fixture', () => {
  const result = importLegacy({ d: { Play: 'Jogar' }, t: [['.*']] });
  assert.deepEqual(result.messages, { Play: 'Jogar' });
  assert.deepEqual(result.templates, [['.*']]);
});

test('importLegacy reads 2567 exact pairs and 631 templates from shared/i18n-pt.json', () => {
  const result = importLegacy(REAL_LEGACY);
  assert.equal(Object.keys(result.messages).length, 2567);
  assert.equal(result.templates.length, 631);
  assert.deepEqual(result.messages, REAL_LEGACY.d);
  assert.deepEqual(result.templates, REAL_LEGACY.t);
});

test('locales/pt.po keeps all legacy exact pairs with the required headers', () => {
  const raw = fs.readFileSync(PT_PO_PATH, 'utf8');
  const parsed = parsePo(PT_PO_PATH);
  assert.equal(parsed.headers['Content-Type'], 'text/plain; charset=UTF-8');
  assert.equal(parsed.headers.Language, 'pt');
  assert.equal(parsed.headers['Plural-Forms'], 'nplurals=2; plural=(n > 1);');
  assert.match(raw, /"Content-Type: text\/plain; charset=UTF-8\\n"/);
  const entries = poEntries(parsed);
  assert.equal(Object.keys(REAL_LEGACY.d).length, 2567);
  assertLegacyPairsPresent(entries, 'pt.po');
  // Task 7 pilot adds new pt strings on top of the 2567 legacy exact pairs.
  assert.ok(entries['Language'], 'pilot msgid Language should be present in pt.po');
});

test('locales/ru.po mirrors pt msgids, keeps non-pilot legacy msgstr empty, ru plural header', () => {
  const ruParsed = parsePo(RU_PO_PATH);
  const ptParsed = parsePo(PT_PO_PATH);
  assert.equal(ruParsed.headers['Content-Type'], 'text/plain; charset=UTF-8');
  assert.equal(ruParsed.headers.Language, 'ru');
  assert.equal(ruParsed.headers['Plural-Forms'], RU_PLURAL_FORMS);
  const ptIds = Object.keys(poEntries(ptParsed)).sort();
  const ruEntries = poEntries(ruParsed);
  assert.deepEqual(Object.keys(ruEntries).sort(), ptIds);
  for (const msgid of Object.keys(REAL_LEGACY.d)) {
    assert.ok(Object.prototype.hasOwnProperty.call(ruEntries, msgid), 'missing legacy msgid ' + msgid);
  }
  for (const msgid of ptIds) {
    if (RU_PILOT_MSGIDS.has(msgid)) {
      assert.notEqual(ruEntries[msgid], '', 'pilot msgid must be translated in ru.po: ' + msgid);
    } else {
      assert.equal(ruEntries[msgid], '', 'non-pilot msgid must stay empty in ru.po: ' + msgid);
    }
  }
});

test('writeLegacyCatalogs regenerates deterministic legacy PO content', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-i18n-import-'));
  try {
    fs.mkdirSync(path.join(root, 'shared'), { recursive: true });
    fs.copyFileSync(LEGACY_PATH, path.join(root, 'shared', 'i18n-pt.json'));
    const result = writeLegacyCatalogs({ rootDir: root });
    assert.equal(result.messages.Play, REAL_LEGACY.d.Play);
    const generatedPt = poEntries(gettextParser.po.parse(fs.readFileSync(path.join(root, 'locales', 'pt.po'), 'utf8')));
    assert.deepEqual(generatedPt, REAL_LEGACY.d);
    const generatedRu = poEntries(gettextParser.po.parse(fs.readFileSync(path.join(root, 'locales', 'ru.po'), 'utf8')));
    assert.deepEqual(Object.keys(generatedRu).sort(), Object.keys(REAL_LEGACY.d).sort());
    for (const [msgid, msgstr] of Object.entries(generatedRu)) assert.equal(msgstr, '', 'generated ru ' + msgid);
    // The committed catalogs keep that legacy content and add the Task 7 pilot on top.
    assertLegacyPairsPresent(poEntries(parsePo(PT_PO_PATH)), 'committed pt.po');
    const committedRu = poEntries(parsePo(RU_PO_PATH));
    for (const msgid of Object.keys(REAL_LEGACY.d)) {
      assert.ok(Object.prototype.hasOwnProperty.call(committedRu, msgid), 'committed ru.po missing ' + msgid);
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('compileCatalog pt legacy option keeps old d and 631 templates and adds pilot; ru has t [] and pilot d', () => {
  const ptCatalog = compileCatalog(fs.readFileSync(PT_PO_PATH, 'utf8'), 'pt', { legacy: REAL_LEGACY });
  assertLegacyPairsPresent(ptCatalog.d, 'compiled pt.d');
  assert.ok(Object.keys(ptCatalog.d).length > Object.keys(REAL_LEGACY.d).length);
  assert.equal(ptCatalog.d.Language, 'Idioma');
  assert.equal(ptCatalog.d['Find a game'], 'Procurar um jogo');
  assert.equal(ptCatalog.t.length, 631);
  assert.deepEqual(ptCatalog.t, REAL_LEGACY.t);

  const ruCatalog = compileCatalog(fs.readFileSync(RU_PO_PATH, 'utf8'), 'ru');
  assert.deepEqual(ruCatalog.t, []);
  assert.equal(ruCatalog.d.Language, 'Язык');
  assert.equal(ruCatalog.d.Close, 'Закрыть');
  assert.equal(Object.prototype.hasOwnProperty.call(ruCatalog.d, 'Home'), false);
  assert.deepEqual(ruCatalog.messages['{n} setting found'].length, 3);
  assert.equal(ruCatalog.messages['nav\u0004Back'], 'Назад');
  assert.equal(ruCatalog.messages['case-part\u0004Back'], 'Задняя');
});

test('buildCatalogs writes pt legacy d/t plus pilot and ru pilot d/t []', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-i18n-legacy-'));
  try {
    fs.mkdirSync(path.join(root, 'locales'), { recursive: true });
    fs.mkdirSync(path.join(root, 'shared'), { recursive: true });
    fs.copyFileSync(PT_PO_PATH, path.join(root, 'locales', 'pt.po'));
    fs.copyFileSync(RU_PO_PATH, path.join(root, 'locales', 'ru.po'));
    fs.copyFileSync(LEGACY_PATH, path.join(root, 'shared', 'i18n-pt.json'));

    assert.deepEqual(buildCatalogs({ rootDir: root }).map((b) => b.lang), ['pt', 'ru']);

    const ptJson = JSON.parse(fs.readFileSync(path.join(root, 'shared', 'i18n-data', 'pt.json'), 'utf8'));
    assertLegacyPairsPresent(ptJson.d, 'pt.json d');
    assert.equal(ptJson.d.Language, 'Idioma');
    assert.equal(ptJson.t.length, 631);
    assert.deepEqual(ptJson.t, REAL_LEGACY.t);

    const sandbox = { window: {} };
    vm.runInNewContext(fs.readFileSync(path.join(root, 'renderer', 'i18n-data-pt.js'), 'utf8'), sandbox);
    const ptRenderer = sandbox.window.__BS_I18N.pt;
    assert.equal(ptRenderer.all, ptRenderer);
    assertLegacyPairsPresent(JSON.parse(JSON.stringify(ptRenderer.d)), 'pt renderer d');
    assert.equal(ptRenderer.d.Language, 'Idioma');
    assert.equal(ptRenderer.t.length, 631);
    assert.deepEqual(JSON.parse(JSON.stringify(ptRenderer.t)), REAL_LEGACY.t);
    assert.equal(ptRenderer.all.t.length, 631);

    const ruJson = JSON.parse(fs.readFileSync(path.join(root, 'shared', 'i18n-data', 'ru.json'), 'utf8'));
    assert.deepEqual(ruJson.t, []);
    assert.equal(ruJson.d.Language, 'Язык');
    assert.equal(ruJson.d.Close, 'Закрыть');
    assert.equal(Object.prototype.hasOwnProperty.call(ruJson.d, 'Home'), false);
    vm.runInNewContext(fs.readFileSync(path.join(root, 'renderer', 'i18n-data-ru.js'), 'utf8'), sandbox);
    assert.deepEqual(JSON.parse(JSON.stringify(sandbox.window.__BS_I18N.ru.t)), []);
    assert.equal(sandbox.window.__BS_I18N.ru.d.Language, 'Язык');
    assert.equal(sandbox.window.__BS_I18N.ru.all, sandbox.window.__BS_I18N.ru);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
