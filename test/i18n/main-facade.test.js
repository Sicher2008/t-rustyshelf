'use strict';
// Task 5: main-process gettext facade (shared/i18n.js) and the config language normalisation it serves.
const test = require('node:test');
const assert = require('node:assert/strict');

const { createFacade, init, setLanguage, t, getLanguage } = require('../../shared/i18n.js');
const config = require('../../main/config.js');

const catalogs = {
  ru: {
    language: 'ru',
    htmlLang: 'ru',
    pluralMap: { one: 0, few: 1, many: 2, other: 2 },
    messages: {
      'Play': 'Играть',
      '{n} game': ['{n} игра', '{n} игры', '{n} игр'],
    },
    d: {},
    t: [],
  },
  pt: {
    language: 'pt-BR',
    htmlLang: 'pt-BR',
    pluralMap: { one: 0, many: 1, other: 1 },
    messages: {
      'Play': 'Jogar',
      '{n} jogo': ['{n} jogo', '{n} jogos'],
    },
    d: { 'Home': 'Início', 'Open': 'Abrir' },
    t: [
      ['Hello (.*)', ['Olá ', { g: 0 }], 'Hello'],
      ['Box art is ready for ([\\d.,]+) game(s|)\\.', ['As capas estão prontas para ', { g: 0 }, ' ', { g: 1, a: '', b: 's', o: ['jogo', 'jogos'] }, '.'], 'Box art is ready for'],
    ],
  },
};

const seen = [];
const loadCatalog = lang => { seen.push(lang); return lang === 'en' ? null : (catalogs[lang] || null); };

test('facade translates ru, then follows setLanguage to en and pt', () => {
  const f = createFacade(loadCatalog);
  f.init('ru');
  assert.equal(f.getLanguage(), 'ru');
  assert.equal(f.t('Play'), 'Играть');
  assert.equal(f.tn('{n} game', '{n} games', 5, { n: 5 }), '5 игр');

  f.setLanguage('en');
  assert.equal(f.getLanguage(), 'en');
  assert.equal(f.t('Play'), 'Play');

  f.setLanguage('pt');
  assert.equal(f.getLanguage(), 'pt');
  assert.equal(f.t('Play'), 'Jogar');
  assert.equal(f.tn('{n} jogo', '{n} jogos', 1000000, { n: 1000000 }), '1000000 jogos');
});

test('facade falls back to en for unknown languages and never throws', () => {
  const f = createFacade(loadCatalog);
  assert.doesNotThrow(() => f.init('fr'));
  assert.equal(f.getLanguage(), 'en');
  assert.equal(f.t('Play'), 'Play');
  assert.equal(f.tr('Hello world'), 'Hello world');
  assert.doesNotThrow(() => f.setLanguage(undefined));
  assert.equal(f.getLanguage(), 'en');
});

test('tr translates exact d entries and legacy t templates for pt', () => {
  const f = createFacade(loadCatalog);
  f.init('pt');
  assert.equal(f.tr('Home'), 'Início');
  assert.equal(f.tr('  Home  '), 'Início');
  assert.equal(f.tr('Hello world'), 'Olá world');
  assert.equal(f.tr('Box art is ready for 1 game.'), 'As capas estão prontas para 1 jogo.');
  assert.equal(f.tr('Box art is ready for 3 games.'), 'As capas estão prontas para 3 jogos.');
});

test('tr returns missing, empty and non-string values unchanged', () => {
  const f = createFacade(loadCatalog);
  f.init('pt');
  assert.equal(f.tr('Not in the catalog'), 'Not in the catalog');
  assert.equal(f.tr(''), '');
  assert.equal(f.tr(null), null);
  assert.equal(f.tr(undefined), undefined);
  f.init('ru');
  assert.equal(f.tr('Home'), 'Home');
  f.setLanguage('en');
  assert.equal(f.tr('Home'), 'Home');
});

test('facade with a missing catalog still serves msgids', () => {
  const f = createFacade(() => null);
  f.init('pt');
  assert.equal(f.getLanguage(), 'pt');
  assert.equal(f.t('Play'), 'Play');
  assert.equal(f.tr('Home'), 'Home');
});

test('default facade exports the documented API and starts in English', () => {
  for (const fn of ['init', 'setLanguage', 't', 'tp', 'tn', 'tnp', 'tr', 'getLanguage']) {
    assert.equal(typeof require('../../shared/i18n.js')[fn], 'function', fn);
  }
  init('en');
  assert.equal(getLanguage(), 'en');
  assert.equal(t('Play'), 'Play');
  setLanguage('en');
  assert.equal(getLanguage(), 'en');
});

test('config.normalize keeps en/pt/ru and turns anything else into en', () => {
  assert.equal(config.normalize({ ui: { language: 'en' } }).ui.language, 'en');
  assert.equal(config.normalize({ ui: { language: 'pt' } }).ui.language, 'pt');
  assert.equal(config.normalize({ ui: { language: 'ru' } }).ui.language, 'ru');
  assert.equal(config.normalize({ ui: { language: 'fr' } }).ui.language, 'en');
  assert.equal(config.normalize({ ui: { language: '' } }).ui.language, 'en');
  assert.equal(config.normalize({ ui: { language: 'pt-BR' } }).ui.language, 'en');
});
