import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import gettextParser from 'gettext-parser';
import { compileCatalog } from '../../scripts/i18n/build.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const NEW_DESCRIPTION =
  'The language the screen and the system windows (open, save, errors) are shown in. Changes apply immediately.';
const OLD_DESCRIPTION =
  'The language the screen and the system windows (open, save, errors) are shown in. The screen reloads to switch.';

const read = relative => fs.readFileSync(path.join(ROOT, relative), 'utf8');
const parse = lang => gettextParser.po.parse(read('locales/' + lang + '.po'));
const entryFor = (po, msgid) => (po.translations[''] || {})[msgid];
const formOf = entry => (Array.isArray(entry.msgstr) ? entry.msgstr[0] : entry.msgstr);

test('language description is the live-switch wording with pt and ru translations', () => {
  const expected = {
    pt: 'O idioma em que a tela e as janelas do sistema (abrir, salvar, erros) aparecem. As alterações são aplicadas imediatamente.',
    ru: 'Язык, на котором отображаются экран и системные окна (открытие, сохранение, ошибки). Изменения применяются сразу.',
  };
  for (const lang of ['pt', 'ru']) {
    const po = parse(lang);
    assert.equal(entryFor(po, OLD_DESCRIPTION), undefined, lang + ': old reload description must be gone');
    const entry = entryFor(po, NEW_DESCRIPTION);
    assert.ok(entry, lang + ': missing live-switch description');
    assert.equal(formOf(entry), expected[lang], lang + ': live-switch description translation');

    const catalog = compileCatalog(read('locales/' + lang + '.po'), lang);
    assert.equal(catalog.d[NEW_DESCRIPTION], expected[lang], lang + ': compiled description');
    assert.equal(catalog.d[OLD_DESCRIPTION], undefined, lang + ': compiled old description');
  }
});

test('Settings Language row applies the language live and keeps the search cache fresh', () => {
  const lines = read('renderer/settings.js').split(/\r?\n/);
  const row = lines.find(line => line.includes('C("Language","ui.language"'));
  assert.ok(row, 'Language row must exist');
  assert.ok(row.includes(NEW_DESCRIPTION), 'Language row must describe immediate application');
  assert.ok(!row.includes('location.reload'), 'Language row must not reload the window');
  assert.ok(row.includes('await save()'), 'Language row must save the config before switching');
  assert.ok(row.includes('__bsI18n.setLanguage(v)'), 'Language row must switch the renderer language');
  assert.ok(row.includes('searchIdx=null'), 'Language row must reset the search index');
  assert.ok(row.includes('if(results)runSearch()'), 'Language row must rebuild visible search results');
  assert.ok(row.includes('render()'), 'Language row must redraw Settings');
});

test('renderer i18n bridge exposes the stable live-language API', () => {
  const source = read('renderer/i18n.js');
  for (const name of ['setLanguage', 'getLanguage', 'tr', 'language', 'lang']) {
    assert.ok(source.includes(name), 'renderer/i18n.js must mention ' + name);
  }
  assert.ok(source.includes('window.__bsI18n = api'), 'window.__bsI18n must be one stable object');
  assert.ok(/Object\.defineProperty\(api, 'language'/.test(source), 'language must follow the current engine');
  assert.ok(source.includes('new WeakMap()'), 'source tracking must use WeakMaps');
  assert.ok(source.includes('if (bridgeStarted) return;'), 'observer and wrappers must be installed once');
});
