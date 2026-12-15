import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);
const BSKeyboards = require(path.join(ROOT, 'renderer', 'keyboards.js'));
const read = relative => fs.readFileSync(path.join(ROOT, relative), 'utf8');
const ids = language => BSKeyboards.layoutsFor(language).map(layout => layout.id);
const flatten = rows => rows.flat();

test('layoutsFor returns the own layout plus English, and English for an unknown language', () => {
  assert.deepEqual(ids('ru'), ['ru', 'en']);
  assert.deepEqual(ids('pt'), ['pt', 'en']);
  assert.deepEqual(ids('en'), ['en']);
  assert.deepEqual(ids('xx-unknown'), ['en']);
  assert.equal(BSKeyboards.layoutsFor('ru')[0], BSKeyboards.layouts.ru);
  assert.equal(BSKeyboards.layoutsFor('ru')[1], BSKeyboards.layouts.en);
  assert.equal(BSKeyboards.primary('pt'), BSKeyboards.layouts.pt);
});

test('layoutsFor uses the live interface language when no language is passed', () => {
  const previous = globalThis.__bsI18n;
  try {
    globalThis.__bsI18n = { language: 'ru', getLanguage: () => 'ru' };
    assert.deepEqual(ids(), ['ru', 'en']);
    globalThis.__bsI18n = { language: 'pt' };
    assert.deepEqual(ids(), ['pt', 'en']);
    globalThis.__bsI18n = { language: 'en' };
    assert.deepEqual(ids(), ['en']);
  } finally {
    if (previous === undefined) delete globalThis.__bsI18n;
    else globalThis.__bsI18n = previous;
  }
});

test('register adds a language layout with English fallback', () => {
  const custom = {
    id: 'tlh',
    label: 'Klingon',
    short: 'TLH',
    layers: { normal: [['a', 'b']], shift: [['A', 'B']], symbols: [['!']] },
    grid: { cols: 8, rows: [['A', 'B']] },
  };
  assert.equal(BSKeyboards.register('tlh', custom), custom);
  assert.equal(BSKeyboards.layouts.tlh, custom);
  assert.deepEqual(ids('tlh'), ['tlh', 'en']);
  assert.equal(BSKeyboards.next('tlh', 'tlh').id, 'en');
  assert.equal(BSKeyboards.next('tlh', 'en').id, 'tlh');
  assert.throws(() => BSKeyboards.register('', custom), TypeError);
  assert.throws(() => BSKeyboards.register('empty', { id: 'empty' }), TypeError);
});

test('en, pt and ru layouts have the layers, the required characters and a 8-column controller grid', () => {
  for (const language of ['en', 'pt', 'ru']) {
    const layout = BSKeyboards.layouts[language];
    assert.equal(layout.id, language, language + ': id');
    assert.ok(layout.label, language + ': label');
    assert.ok(layout.short, language + ': short label');
    for (const layerName of ['normal', 'shift', 'symbols']) {
      const layer = layout.layers[layerName];
      assert.ok(Array.isArray(layer) && layer.length > 0, language + ': ' + layerName + ' rows');
      assert.ok(layer.every(row => Array.isArray(row) && row.length > 0), language + ': ' + layerName + ' row shape');
    }
    assert.equal(layout.grid.cols, 8, language + ': grid columns');
    assert.ok(layout.grid.rows.every(row => Array.isArray(row) && row.length > 0 && row.length <= 8), language + ': grid row shape');
    for (const control of ['space', 'back', 'clear']) {
      assert.ok(flatten(layout.grid.rows).includes(control), language + ': grid has ' + control);
    }
  }

  const ru = flatten(BSKeyboards.layouts.ru.layers.normal).join('');
  for (const ch of 'йцукенгшщзхъфывапролджэячсмитьбюё') assert.ok(ru.includes(ch), 'ru normal layer missing ' + ch);
  const ruGrid = flatten(BSKeyboards.layouts.ru.grid.rows).join('');
  for (const ch of 'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ0123456789') assert.ok(ruGrid.includes(ch), 'ru grid missing ' + ch);

  const pt = flatten(BSKeyboards.layouts.pt.layers.normal).join('');
  for (const ch of 'çãõáéíóúâêôà') assert.ok(pt.includes(ch), 'pt normal layer missing ' + ch);
  const ptGrid = flatten(BSKeyboards.layouts.pt.grid.rows).join('');
  for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZÇÁÀÂÃÉÊÍÓÔÕÚ0123456789') assert.ok(ptGrid.includes(ch), 'pt grid missing ' + ch);

  const en = BSKeyboards.layouts.en;
  assert.equal(en.layers.normal[1].join(''), 'qwertyuiop');
  assert.deepEqual(en.layers.shift[1], ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P']);
  assert.ok(flatten(en.layers.symbols).includes('€'));
  assert.deepEqual(en.grid.rows, [
    ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'],
    ['I', 'J', 'K', 'L', 'M', 'N', 'O', 'P'],
    ['Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X'],
    ['Y', 'Z', '0', '1', '2', '3', '4', '5'],
    ['6', '7', '8', '9', 'space', 'space', 'back', 'clear'],
  ]);
});

test('next cycles the layouts available for a language', () => {
  assert.equal(BSKeyboards.next('ru', 'ru').id, 'en');
  assert.equal(BSKeyboards.next('ru', 'en').id, 'ru');
  assert.equal(BSKeyboards.next('pt', 'pt').id, 'en');
  assert.equal(BSKeyboards.next('pt', 'en').id, 'pt');
  assert.equal(BSKeyboards.next('en', 'en').id, 'en');
  assert.equal(BSKeyboards.next('ru', 'not-a-layout').id, 'ru');
});

test('Settings and Find read the shared keyboard data, with no duplicated Latin arrays', () => {
  const settings = read('renderer/settings.js');
  const find = read('renderer/find.js');
  const html = read('renderer/index.html');
  for (const source of [settings, find]) assert.ok(source.includes('BSKeyboards'), 'renderer must use BSKeyboards');
  assert.ok(!/const L0=\[/.test(settings), 'Settings must not keep the old Latin OSK arrays');
  assert.ok(!find.includes('const GRID =') && !find.includes('const LAST ='), 'Find must not keep the old fixed grid arrays');
  assert.ok(settings.includes('oskLayout') && settings.includes('OSK_LAYOUT_KEY'), 'Settings OSK must keep a layout switch');
  assert.ok(find.includes("k === 'layout'") && find.includes('switchLayout'), 'Find grid must keep a layout switch');
  assert.ok(html.includes('src="keyboards.js"'), 'index.html must load keyboards.js');
  assert.ok(html.indexOf('keyboards.js') < html.indexOf('find.js'), 'keyboards.js must load before find.js');
  assert.ok(html.indexOf('keyboards.js') < html.indexOf('settings.js'), 'keyboards.js must load before settings.js');
});

test('Settings type-to-search takes Unicode characters, not only Latin', () => {
  const settings = read('renderer/settings.js');
  const line = settings.split(/\r?\n/).find(text => text.includes('const typingKey='));
  assert.ok(line, 'typingKey line must exist');
  for (const token of ['\\p{L}', '\\p{N}', '\\p{M}', '\\p{P}', '/u', 'isComposing', '!e.ctrlKey', '!e.altKey', '!e.metaKey']) {
    assert.ok(line.includes(token), 'typingKey must contain ' + token);
  }
});

test('Settings search indexes English and translated label/info/options/where and shows the translation', () => {
  const settings = read('renderer/settings.js');
  assert.ok(settings.includes('__bsI18n') && settings.includes('.tr('), 'search must use the live translations');
  for (const field of ['tlabel', 'tinfo', 'twhere', 'uiOptsT']) assert.ok(settings.includes(field), 'search index field ' + field);
  assert.ok(settings.includes('searchLang'), 'the search index must be tied to the language');
  assert.ok(settings.includes('searchIdx=null'), 'a language switch must drop the cached index');
  const resultLine = settings.split(/\r?\n/).find(text => text.includes('t:"result",label:e.tlabel'));
  assert.ok(resultLine, 'results must show the translated label');
  assert.ok(resultLine.includes('where:e.twhere'), 'results must show the translated where');
  assert.ok(resultLine.includes('go:e'), 'results must keep the original row as the go target');
});
