import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createI18n } = require('../../shared/i18n-core.js');

const ruCatalog = {
  language: 'ru',
  pluralMap: { one: 0, few: 1, many: 2, other: 2 },
  messages: {
    'Play': 'Играть',
    'Open': 'Открыть',
    'button\u0004Open': 'Открыть',
    'menu\u0004Open': 'Меню',
    '{n} game': ['{n} игра', '{n} игры', '{n} игр'],
    '{name} saved': '{name} сохранена',
    'shelf\u0004Open': ['Открыть полку {n}', 'Открыть полки {n}', 'Открыть полок {n}'],
    'Empty': '',
  },
};

const enCatalog = {
  language: 'en',
  pluralMap: { one: 0, other: 1 },
  messages: {
    '{n} apple': ['{n} apple', '{n} apples'],
  },
};

const ptCatalog = {
  language: 'pt-BR',
  pluralMap: { one: 0, many: 1, other: 1 },
  messages: {
    '{n} jogo': ['{n} jogo', '{n} jogos'],
  },
};

test('t translates from messages and falls back to msgid', () => {
  const i18n = createI18n(ruCatalog, 'ru');
  assert.equal(i18n.t('Play'), 'Играть');
  assert.equal(i18n.t('Missing'), 'Missing');
  assert.equal(i18n.t('Empty'), 'Empty');
  assert.equal(i18n.t('Play', { name: 'x' }), 'Играть');
});

test('tp uses context and does not confuse homonyms', () => {
  const i18n = createI18n(ruCatalog, 'ru');
  assert.equal(i18n.tp('button', 'Open'), 'Открыть');
  assert.equal(i18n.tp('menu', 'Open'), 'Меню');
  assert.equal(i18n.tp('button', 'Play'), 'Play');
  assert.equal(i18n.tp('missing', 'Open'), 'Open');
});

test('tn selects Russian plural forms 0/1/2', () => {
  const i18n = createI18n(ruCatalog, 'ru');
  const expected = new Map([[1, '1 игра'], [2, '2 игры'], [5, '5 игр'], [11, '11 игр'], [21, '21 игра'], [22, '22 игры'], [25, '25 игр'], [1000000, '1000000 игр']]);
  for (const [n, out] of expected) {
    assert.equal(i18n.tn('{n} game', '{n} games', n, { n }), out, 'n=' + n);
  }
  assert.equal(i18n.tn('{n} game', '{n} games', 1), '{n} игра');
  assert.equal(i18n.tn('{n} game', '{n} games', 2), '{n} игры');
  assert.equal(i18n.tn('{n} game', '{n} games', 5), '{n} игр');
});

test('tn without translation falls back to English singular/plural', () => {
  const i18n = createI18n(ruCatalog, 'ru');
  assert.equal(i18n.tn('{n} cat', '{n} cats', 1), '{n} cat');
  assert.equal(i18n.tn('{n} cat', '{n} cats', 2), '{n} cats');
  assert.equal(i18n.tn('{n} cat', '{n} cats', 21), '{n} cats');
  assert.equal(i18n.tn('{n} cat', '{n} cats', 1, { n: 1 }), '1 cat');
  assert.equal(i18n.tn('{n} cat', '{n} cats', 2, { n: 2 }), '2 cats');
});

test('interpolation supports {n} and {name}, missing vars stay intact', () => {
  const i18n = createI18n(ruCatalog, 'ru');
  assert.equal(i18n.t('{name} saved', { name: 'Game' }), 'Game сохранена');
  assert.equal(i18n.t('{name} saved'), '{name} сохранена');
  assert.equal(i18n.t('{name} saved', { other: 'x' }), '{name} сохранена');
  assert.equal(i18n.tn('{n} game', '{n} games', 2, { n: 2 }), '2 игры');
  assert.equal(i18n.tp('menu', '{name} menu', { name: 'Game' }), 'Game menu');
});

test('en uses two plural forms', () => {
  const i18n = createI18n(enCatalog, 'en');
  assert.equal(i18n.tn('{n} apple', '{n} apples', 1, { n: 1 }), '1 apple');
  assert.equal(i18n.tn('{n} apple', '{n} apples', 2, { n: 2 }), '2 apples');
  assert.equal(i18n.tn('{n} apple', '{n} apples', 1000000, { n: 1000000 }), '1000000 apples');
});

test('pt-BR uses two forms and maps many to the second form', () => {
  const i18n = createI18n(ptCatalog, 'pt-BR');
  assert.equal(i18n.tn('{n} jogo', '{n} jogos', 1, { n: 1 }), '1 jogo');
  assert.equal(i18n.tn('{n} jogo', '{n} jogos', 2, { n: 2 }), '2 jogos');
  assert.equal(i18n.tn('{n} jogo', '{n} jogos', 1000000, { n: 1000000 }), '1000000 jogos');
});

test('tnp uses context and selects plural forms', () => {
  const i18n = createI18n(ruCatalog, 'ru');
  assert.equal(i18n.tnp('shelf', 'Open', 'Opens', 1, { n: 1 }), 'Открыть полку 1');
  assert.equal(i18n.tnp('shelf', 'Open', 'Opens', 2, { n: 2 }), 'Открыть полки 2');
  assert.equal(i18n.tnp('shelf', 'Open', 'Opens', 5, { n: 5 }), 'Открыть полок 5');
  assert.equal(i18n.tnp('other', 'Open', 'Opens', 1), 'Open');
  assert.equal(i18n.tnp('other', 'Open', 'Opens', 2), 'Opens');
});

test('missing/empty catalog does not throw and exposes language', () => {
  const i18n = createI18n(null, 'en');
  assert.equal(i18n.language, 'en');
  assert.equal(i18n.t('Play'), 'Play');
  assert.equal(i18n.tp('button', 'Open'), 'Open');
  assert.equal(i18n.tn('{n} game', '{n} games', 2), '{n} games');
  assert.equal(i18n.tnp('shelf', 'Open', 'Opens', 2), 'Opens');
  const withCatalogLang = createI18n(ruCatalog);
  assert.equal(withCatalogLang.language, 'ru');
  assert.equal(withCatalogLang.t('Play'), 'Играть');
});
