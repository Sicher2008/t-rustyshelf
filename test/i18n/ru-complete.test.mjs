import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import gettextParser from 'gettext-parser';

import { compileCatalog } from '../../scripts/i18n/build.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const RU_PO = path.join(ROOT, 'locales', 'ru.po');
const PT_PO = path.join(ROOT, 'locales', 'pt.po');
const LEGACY = JSON.parse(fs.readFileSync(path.join(ROOT, 'shared', 'i18n-pt.json'), 'utf8'));

const RU_PLURAL_FORMS =
  'nplurals=3; plural=(n%10==1 && n%100!=11 ? 0 : n%10>=2 && n%10<=4 && (n%100<10 || n%100>=20) ? 1 : 2);';
// Snapshot counts: 2567 legacy exact strings + 10 Task 4 strings + 15 fixed choice/status strings + 6 dynamic pieces +
// 729 Settings exact entries (Task 5b) + 53 mixed-string fix entries (Task 5b fix round 1) + 4 hold-exit strings +
// 6 new plural entries + follow-up exact/context entries = 3506 entries.
const ENTRY_COUNT = 3506;
const LEGACY_EXACT_COUNT = 2567;
const PLURAL_COUNT = 9;
const CONTEXT_COUNT = 3;
const CONTEXT_SEP = '\u0004';
const PLACEHOLDER_RE = /\{[A-Za-z0-9_]+\}|\$\d+|%\d*[sd]|<\/?[A-Za-z][^>]*>/g;

function readPo(filePath) {
  return fs.readFileSync(filePath, 'utf8');
}

function parsePo(filePath) {
  return gettextParser.po.parse(readPo(filePath));
}

function formsOf(entry) {
  return Array.isArray(entry.msgstr) ? entry.msgstr : [entry.msgstr];
}

function entriesOf(parsed) {
  const result = [];
  for (const [tableContext, table] of Object.entries(parsed.translations || {})) {
    if (!table) continue;
    for (const [tableMsgid, entry] of Object.entries(table)) {
      if (!entry || entry.obsolete) continue;
      const msgid = typeof entry.msgid === 'string' ? entry.msgid : tableMsgid;
      if (!msgid) continue; // PO header
      const msgctxt =
        typeof entry.msgctxt === 'string' && entry.msgctxt.length > 0
          ? entry.msgctxt
          : tableContext || '';
      result.push({
        msgid,
        msgctxt,
        key: msgctxt ? msgctxt + CONTEXT_SEP + msgid : msgid,
        entry,
      });
    }
  }
  return result;
}

function placeholdersOf(text) {
  return (String(text).match(PLACEHOLDER_RE) || []).sort();
}

function label(item) {
  return (item.msgctxt ? '[' + item.msgctxt + '] ' : '') + JSON.stringify(item.msgid);
}

test('ru.po has the same entries as pt.po and keeps the expected counts', () => {
  const ruEntries = entriesOf(parsePo(RU_PO));
  const ptEntries = entriesOf(parsePo(PT_PO));
  assert.equal(ruEntries.length, ENTRY_COUNT);
  assert.equal(ptEntries.length, ENTRY_COUNT);
  assert.deepEqual(ruEntries.map((item) => item.key).sort(), ptEntries.map((item) => item.key).sort());
  assert.equal(ruEntries.filter((item) => typeof item.entry.msgid_plural === 'string').length, PLURAL_COUNT);
  assert.equal(ruEntries.filter((item) => item.msgctxt).length, CONTEXT_COUNT);
  assert.equal(Object.keys(LEGACY.d).length, LEGACY_EXACT_COUNT);
  const ruKeys = new Set(ruEntries.map((item) => item.key));
  for (const msgid of Object.keys(LEGACY.d)) {
    assert.ok(ruKeys.has(msgid), 'legacy exact msgid missing from ru.po: ' + JSON.stringify(msgid));
  }
});

test('ru.po keeps the Russian header and three plural forms', () => {
  const raw = readPo(RU_PO);
  const parsed = parsePo(RU_PO);
  assert.equal(parsed.headers['Content-Type'], 'text/plain; charset=UTF-8');
  assert.equal(parsed.headers['Content-Transfer-Encoding'], '8bit');
  assert.equal(parsed.headers.Language, 'ru');
  assert.equal(parsed.headers['Plural-Forms'], RU_PLURAL_FORMS);
  assert.match(raw, /"Content-Type: text\/plain; charset=UTF-8\\n"/);
  assert.match(raw, /"Language: ru\\n"/);

  const plurals = entriesOf(parsed).filter((item) => typeof item.entry.msgid_plural === 'string');
  assert.equal(plurals.length, 9);
  const expectedPlurals = new Map([
    ['{n} setting found', '{n} settings found'],
    ['{n} change', '{n} changes'],
    [' · {n} game folder', ' · {n} game folders'],
    ['{n} game on your shelves', '{n} games on your shelves'],
    ['{n} game', '{n} games'],
    ['{n} player', '{n} players'],
    ['1–{n} player', '1–{n} players'],
    ['{n} page', '{n} pages'],
    ['{n} day ago', '{n} days ago'],
  ]);
  for (const item of plurals) {
    const entry = item.entry;
    assert.equal(expectedPlurals.get(entry.msgid), entry.msgid_plural, 'plural msgid ' + entry.msgid);
    const forms = formsOf(entry);
    assert.equal(forms.length, 3, 'three plural forms for ' + entry.msgid);
    for (const form of forms) {
      assert.equal(placeholdersOf(form).join(','), '{n}', 'placeholder for ' + entry.msgid);
    }
  }
  const byMsgid = new Map(plurals.map((item) => [item.entry.msgid, formsOf(item.entry)]));
  assert.deepEqual(byMsgid.get('{n} setting found'), [
    'Найдена {n} настройка',
    'Найдено {n} настройки',
    'Найдено {n} настроек',
  ]);
  assert.deepEqual(byMsgid.get('{n} change'), [
    '{n} изменение',
    '{n} изменения',
    '{n} изменений',
  ]);
  assert.deepEqual(byMsgid.get(' · {n} game folder'), [
    ' · {n} папка с играми',
    ' · {n} папки с играми',
    ' · {n} папок с играми',
  ]);
  assert.deepEqual(byMsgid.get('{n} game on your shelves'), [
    '{n} игра на ваших полках',
    '{n} игры на ваших полках',
    '{n} игр на ваших полках',
  ]);
  assert.deepEqual(byMsgid.get('{n} game'), ['{n} игра', '{n} игры', '{n} игр']);
  assert.deepEqual(byMsgid.get('{n} player'), ['{n} игрок', '{n} игрока', '{n} игроков']);
  assert.deepEqual(byMsgid.get('1–{n} player'), ['1–{n} игрок', '1–{n} игрока', '1–{n} игроков']);
  assert.deepEqual(byMsgid.get('{n} page'), ['{n} страница', '{n} страницы', '{n} страниц']);
  assert.deepEqual(byMsgid.get('{n} day ago'), ['{n} день назад', '{n} дня назад', '{n} дней назад']);
});

test('every ru.po entry has a non-empty Russian msgstr', () => {
  const entries = entriesOf(parsePo(RU_PO));
  for (const item of entries) {
    const forms = formsOf(item.entry);
    if (typeof item.entry.msgid_plural === 'string') {
      assert.equal(forms.length, 3, 'expected 3 plural forms for ' + label(item));
      for (const [index, form] of forms.entries()) {
        assert.ok(
          typeof form === 'string' && form.trim().length > 0,
          'empty plural form ' + index + ' for ' + label(item),
        );
      }
    } else {
      assert.equal(forms.length, 1, 'expected one msgstr for ' + label(item));
      assert.ok(
        typeof forms[0] === 'string' && forms[0].trim().length > 0,
        'empty msgstr for ' + label(item),
      );
    }
  }
});

test('compileCatalog accepts ru.po and preserves placeholders for every entry', () => {
  const entries = entriesOf(parsePo(RU_PO));
  let catalog;
  assert.doesNotThrow(() => {
    catalog = compileCatalog(readPo(RU_PO), 'ru');
  });
  assert.ok(catalog);
  assert.equal(Object.keys(catalog.messages).length, ENTRY_COUNT);

  for (const item of entries) {
    assert.ok(
      Object.prototype.hasOwnProperty.call(catalog.messages, item.key),
      'compiled messages missing ' + label(item),
    );
    if (typeof item.entry.msgid_plural === 'string') {
      assert.deepEqual(
        placeholdersOf(item.entry.msgid_plural),
        placeholdersOf(item.msgid),
        'msgid_plural placeholders differ from msgid for ' + label(item),
      );
    }
    const expected = placeholdersOf(item.msgid);
    for (const form of formsOf(item.entry)) {
      assert.deepEqual(
        placeholdersOf(form),
        expected,
        'placeholders changed for ' + label(item),
      );
    }
  }

  const exactEntries = entries.filter(
    (item) => !item.msgctxt && typeof item.entry.msgid_plural !== 'string',
  );
  assert.equal(Object.keys(catalog.d).length, exactEntries.length);
  for (const item of exactEntries) {
    assert.equal(
      catalog.d[item.msgid],
      formsOf(item.entry)[0],
      'compiled exact dictionary differs for ' + label(item),
    );
  }
});
