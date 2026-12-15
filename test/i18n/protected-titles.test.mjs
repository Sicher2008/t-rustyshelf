import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import gettextParser from 'gettext-parser';
import { compileRuTemplates, compileRuExtraTemplates } from '../../scripts/i18n/import-legacy.mjs';

const require = createRequire(import.meta.url);
const core = require('../../shared/i18n-core.js');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const RU_PLURAL_MAP = { one: 0, few: 1, many: 2, other: 2 };
const PT_PLURAL_MAP = { one: 0, many: 1, other: 1 };
const RU_PT_TEMPLATE = [
  '([\\d.,]+) game(s|)',
  [{ g: 0 }, ' ', { g: 1, a: '', b: 's', o: ['jogo', 'jogos'] }],
  'game',
  2,
];
const PT_TEMPLATE = [
  '([\\d.,]+) game(s|)\\.',
  [{ g: 0 }, ' ', { g: 1, a: '', b: 's', o: ['jogo', 'jogos'] }, '.'],
  'game',
  2,
];

function loadRenderer(language, catalogs) {
  const documentElement = {
    tagName: 'HTML',
    nodeType: 1,
    setAttribute() {},
    hasAttribute() { return false; },
    getAttribute() { return null; },
    addEventListener() {},
  };
  const sandbox = {
    console,
    document: {
      documentElement,
      createTreeWalker() { return { nextNode() { return null; } }; },
      addEventListener() {},
    },
    NodeFilter: { SHOW_TEXT: 4, SHOW_ELEMENT: 1 },
    MutationObserver: class { observe() {} disconnect() {} },
  };
  sandbox.window = sandbox;
  sandbox.window.BSI18nCore = core;
  sandbox.window.__BS_I18N = catalogs;
  sandbox.window.bsLocale = language;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'renderer', 'i18n.js'), 'utf8'), sandbox, {
    filename: 'renderer/i18n.js',
  });
  return sandbox.window.__bsI18n;
}

function poEntries(file) {
  const parsed = gettextParser.po.parse(fs.readFileSync(path.join(ROOT, 'locales', file), 'utf8'));
  const out = new Map();
  for (const [tableContext, table] of Object.entries(parsed.translations || {})) {
    if (!table) continue;
    for (const [tableMsgid, entry] of Object.entries(table)) {
      if (!entry || entry.obsolete) continue;
      const msgid = typeof entry.msgid === 'string' ? entry.msgid : tableMsgid;
      if (!msgid) continue;
      const msgctxt = typeof entry.msgctxt === 'string' && entry.msgctxt.length > 0
        ? entry.msgctxt
        : (tableContext || '');
      if (msgctxt) continue;
      out.set(msgid, entry);
    }
  }
  return out;
}

function exactValue(entry) {
  return entry ? formsOf(entry).join('') : undefined;
}

function formsOf(entry) {
  return Array.isArray(entry.msgstr) ? entry.msgstr : [entry.msgstr || ''];
}

test('renderer ru uses full-string templates only, protected titles stay untouched in every language, pt templates still work', () => {
  const compiled = compileRuTemplates({ 0: '<0> [[<0>|игра|игры|игр]]' }, [RU_PT_TEMPLATE]);
  const ruCatalog = {
    language: 'ru',
    htmlLang: 'ru',
    pluralMap: RU_PLURAL_MAP,
    messages: {
      '{n} change': ['{n} изменение', '{n} изменения', '{n} изменений'],
      'Hello {name}': 'Привет, {name}',
    },
    d: {
      Play: 'Играть',
      Letter: 'Буква',
      Puzzle: 'Головоломка',
      'Game of the Year': 'Игра года',
    },
    t: compiled,
  };
  const ptCatalog = {
    language: 'pt-BR',
    htmlLang: 'pt-BR',
    pluralMap: PT_PLURAL_MAP,
    messages: {},
    d: { Play: 'Jogar', Letter: 'Letra', Puzzle: 'Quebra-cabeça' },
    t: [PT_TEMPLATE],
  };
  const api = loadRenderer('ru', { ru: ruCatalog, pt: ptCatalog });
  assert.equal(api.language, 'ru');
  assert.equal(api.tr('Play'), 'Играть');
  assert.equal(api.tr('Letter'), 'Буква');
  assert.equal(api.tr('Game of the Year'), 'Игра года');
  assert.equal(api.tr('1 games'), '1 игра');
  assert.equal(api.tr('5 games'), '5 игр');
  assert.equal(api.tr('There are 1 games here'), 'There are 1 games here');
  assert.equal(api.tr('Bonus Game of the Year'), 'Bonus Game of the Year');
  assert.equal(api.trExact('Play'), 'Играть');
  assert.equal(api.trExact('1 games'), '1 games');
  assert.equal(api.t('Hello {name}', { name: 'Мир' }), 'Привет, Мир');
  assert.equal(api.tn('{n} change', '{n} changes', 1, { n: 1 }), '1 изменение');
  assert.equal(api.tn('{n} change', '{n} changes', 2, { n: 2 }), '2 изменения');
  assert.equal(api.tn('{n} change', '{n} changes', 5, { n: 5 }), '5 изменений');

  api.setProtectedTexts(['Puzzle', 'Game of the Year', 'Half-Life 2: Episode One of Two', '  Super   Mario   Odyssey  ', 42, '']);
  // Exact PO labels still translate (UI labels such as Sound/Puzzle); title elements are data-no-tr in the DOM.
  assert.equal(api.tr('Puzzle'), 'Головоломка');
  assert.equal(api.trExact('Puzzle'), 'Головоломка');
  assert.equal(api.tr('Game of the Year'), 'Игра года');
  // No exact entry: templates never rewrite a protected title.
  assert.equal(api.tr('Half-Life 2: Episode One of Two'), 'Half-Life 2: Episode One of Two');
  assert.equal(api.tr('Super Mario Odyssey'), 'Super Mario Odyssey');
  assert.equal(api.tr('Super  Mario   Odyssey'), 'Super  Mario   Odyssey');
  assert.equal(api.tr('Letter'), 'Буква');
  api.addProtectedTitles(['Letter']);
  assert.equal(api.tr('Letter'), 'Буква');
  assert.equal(api.trExact('Letter'), 'Буква');

  api.setProtectedTexts(['Puzzle']);
  assert.equal(api.tr('Letter'), 'Буква');
  api.setProtectedTexts(['Letter', 'Puzzle']);

  assert.equal(api.setLanguage('pt'), 'pt');
  assert.equal(api.tr('Letter'), 'Letra');
  assert.equal(api.tr('Puzzle'), 'Quebra-cabeça');
  assert.equal(api.tr('Half-Life 2: Episode One of Two'), 'Half-Life 2: Episode One of Two');
  assert.equal(api.tr('Play'), 'Jogar');
  assert.equal(api.tr('1 game.'), '1 jogo.');
  assert.equal(api.tr('3 games.'), '3 jogos.');
  assert.equal(api.setLanguage('en'), 'en');
  assert.equal(api.tr('Letter'), 'Letter');
  assert.equal(api.tr('Half-Life 2: Episode One of Two'), 'Half-Life 2: Episode One of Two');
  assert.equal(api.setLanguage('ru'), 'ru');
  assert.equal(api.tr('Letter'), 'Буква');
  assert.equal(api.tr('Puzzle'), 'Головоломка');
  assert.equal(api.tr('Half-Life 2: Episode One of Two'), 'Half-Life 2: Episode One of Two');
  assert.equal(api.tr('Play'), 'Играть');
});

test('protected titles stay out of templates and template captures while exact UI labels translate', () => {
  const titles = [
    'Puzzle', 'Letter', 'Shuffle', 'Favorite', 'Favorited', '♥ Favorite', '♥ favorite',
    'Super Mario Odyssey', 'The Legend of Zelda: Breath of the Wild', 'Game of the Year',
    '1 games', '5 games', 'Half-Life 2: Episode One of Two', '  Padded   Title  ',
  ];
  const compiled = compileRuTemplates({ 0: '<0> [[<0>|игра|игры|игр]]' }, [RU_PT_TEMPLATE]).concat(
    compileRuExtraTemplates([
      { id: 792, en: '<0> of <1>', ru: '<0> из <1>' },
      { id: 900, en: 'Uninstall <0>', ru: 'Удалить <0>' },
    ]),
  );
  const exactUI = {
    Puzzle: 'Головоломка',
    Letter: 'Буква',
    Shuffle: 'Случайная',
    Favorite: 'В избранное',
    Favorited: 'В избранном',
    '♥ Favorite': '♥ В избранное',
    '♥ favorite': '♥ в избранное',
    'Game of the Year': 'Игра года',
    'Super Mario Odyssey': 'Супер Марио Одиссея',
    '1 games': '1 игра',
  };
  const ruCatalog = {
    language: 'ru',
    htmlLang: 'ru',
    pluralMap: RU_PLURAL_MAP,
    messages: {},
    d: exactUI,
    t: compiled,
  };
  const ptCatalog = {
    language: 'pt-BR',
    htmlLang: 'pt-BR',
    pluralMap: PT_PLURAL_MAP,
    messages: {},
    d: { Puzzle: 'Quebra-cabeça', Letter: 'Letra', 'Game of the Year': 'Jogo do Ano' },
    t: [PT_TEMPLATE],
  };
  const api = loadRenderer('ru', { ru: ruCatalog, pt: ptCatalog });
  // The generic extra template would rewrite a title containing " of " if it were not protected.
  assert.equal(api.tr('Alpha of Beta'), 'Alpha из Beta');
  api.setProtectedTexts(titles);
  // Titles that collide with an exact UI label translate as UI text; their DOM nodes are data-no-tr instead.
  assert.equal(api.tr('Puzzle'), 'Головоломка');
  assert.equal(api.tr('Game of the Year'), 'Игра года');
  // Titles with no exact entry never go through templates (whole or recursive capture).
  assert.equal(api.tr('1 games'), '1 игра');
  assert.equal(api.tr('Super Mario Odyssey'), 'Супер Марио Одиссея');
  for (const title of [
    'The Legend of Zelda: Breath of the Wild',
    'Half-Life 2: Episode One of Two', '5 games', '  Padded   Title  ',
  ]) {
    assert.equal(api.tr(title), title, 'ru template changed protected title ' + JSON.stringify(title));
    assert.equal(api.trExact(title), title, 'ru trExact changed protected title ' + JSON.stringify(title));
  }
  // A wrapper template may translate its own text but a captured protected title stays untouched.
  assert.equal(api.tr('Uninstall Game of the Year'), 'Удалить Game of the Year');
  assert.equal(api.tr('Uninstall Puzzle'), 'Удалить Puzzle');
  assert.equal(api.tr('Uninstall Half-Life 2: Episode One of Two'), 'Удалить Half-Life 2: Episode One of Two');
  assert.equal(api.tr('Uninstall Alpha'), 'Удалить Alpha');
  api.setLanguage('pt');
  for (const title of ['Super Mario Odyssey', 'Half-Life 2: Episode One of Two', '  Padded   Title  ']) {
    assert.equal(api.tr(title), title, 'pt changed protected title ' + JSON.stringify(title));
  }
  assert.equal(api.tr('Puzzle'), 'Quebra-cabeça');
  assert.equal(api.tr('1 game.'), '1 jogo.');
  assert.equal(api.tr('3 games.'), '3 jogos.');
  api.setLanguage('en');
  api.setLanguage('ru');
  for (const title of ['Half-Life 2: Episode One of Two', '  Padded   Title  ']) {
    assert.equal(api.tr(title), title, 'ru after live switch changed protected title ' + JSON.stringify(title));
  }
  assert.equal(api.tr('Super Mario Odyssey'), 'Супер Марио Одиссея');
  assert.equal(api.tr('Puzzle'), 'Головоломка');
});

test('ru/pt PO follow-up corrections, plural entries, source migrations and app title guard are in place', () => {
  const ru = poEntries('ru.po');
  const pt = poEntries('pt.po');
  const ruExact = [
    ['Letter', 'Буква'],
    ['Shuffle', 'Случайная'],
    ['♥ Favorite', '♥ В избранное'],
    ['♥ favorite', '♥ в избранное'],
    ['Favorited', 'В избранном'],
    ['Favorite', 'В избранное'],
    ['Hold for 3 seconds to exit…', 'Удерживайте 3 секунды, чтобы выйти…'],
    ['Let go to stay', 'Отпустите, чтобы остаться'],
    ['See you soon', 'До скорой встречи'],
    ['Hold for 3 seconds to exit (T)rustyShelf', 'Удерживайте 3 секунды, чтобы выйти из (T)rustyShelf'],
  ];
  for (const [msgid, expected] of ruExact) {
    assert.equal(exactValue(ru.get(msgid)), expected, 'ru.po ' + JSON.stringify(msgid));
  }
  for (const msgid of [
    'Hold for 3 seconds to exit…',
    'Let go to stay',
    'See you soon',
    'Hold for 3 seconds to exit (T)rustyShelf',
  ]) {
    assert.ok(pt.has(msgid), 'pt.po must keep parity for ' + JSON.stringify(msgid));
    assert.equal(exactValue(pt.get(msgid)), '', 'pt.po stays empty for ' + JSON.stringify(msgid));
  }

  const ruChange = ru.get('{n} change');
  assert.equal(ruChange.msgid_plural, '{n} changes');
  assert.deepEqual(formsOf(ruChange), ['{n} изменение', '{n} изменения', '{n} изменений']);
  const ruFolder = ru.get(' · {n} game folder');
  assert.equal(ruFolder.msgid_plural, ' · {n} game folders');
  assert.deepEqual(formsOf(ruFolder), [' · {n} папка с играми', ' · {n} папки с играми', ' · {n} папок с играми']);
  const ptChange = pt.get('{n} change');
  assert.equal(ptChange.msgid_plural, '{n} changes');
  assert.equal(formsOf(ptChange).length, 2);
  assert.ok(formsOf(ptChange).every((form) => form === ''));
  const ptFolder = pt.get(' · {n} game folder');
  assert.equal(ptFolder.msgid_plural, ' · {n} game folders');
  assert.deepEqual(formsOf(ptFolder), [' · {n} pasta de jogos', ' · {n} pastas de jogos']);

  const settings = fs.readFileSync(path.join(ROOT, 'renderer', 'settings.js'), 'utf8');
  assert.ok(settings.includes('__bsI18n.tn("{n} change", "{n} changes", n, {n})'));
  const setup = fs.readFileSync(path.join(ROOT, 'renderer', 'setup.js'), 'utf8');
  assert.ok(setup.includes('__bsI18n.tn(" · {n} game folder", " · {n} game folders", n, {n})'));
  const app = fs.readFileSync(path.join(ROOT, 'renderer', 'app.js'), 'utf8');
  assert.ok(app.includes('function protectLibraryTitles(lib)'));
  assert.ok(app.includes('setProtectedTexts(libraryTitles(lib))'));
  assert.ok(app.includes('protectLibraryTitles(fresh)'));
  assert.ok(app.includes('protectLibraryTitles(lib)'));
  assert.ok(
    app.indexOf('protectLibraryTitles(fresh)') < app.indexOf('shelves=prepare(fresh)'),
    'title guard must be set before shelves are prepared/rendered',
  );
  const i18n = fs.readFileSync(path.join(ROOT, 'renderer', 'i18n.js'), 'utf8');
  for (const name of ['setProtectedTexts', 'addProtectedTitles', 'trExact', "fullOnly = LANG === 'ru'"]) {
    assert.ok(i18n.includes(name), 'renderer/i18n.js must expose/use ' + name);
  }
});
