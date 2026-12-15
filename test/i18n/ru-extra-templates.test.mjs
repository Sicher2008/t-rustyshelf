import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import { compileRuTemplates, compileRuExtraTemplates } from '../../scripts/i18n/import-legacy.mjs';
import { buildCatalogs, compileCatalog } from '../../scripts/i18n/build.mjs';

const require = createRequire(import.meta.url);
const { createFacade } = require('../../shared/i18n.js');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const LEGACY = JSON.parse(fs.readFileSync(path.join(ROOT, 'shared', 'i18n-pt.json'), 'utf8'));
const RU = JSON.parse(fs.readFileSync(path.join(ROOT, 'locales', 'ru-templates.json'), 'utf8'));
const EXTRAS = JSON.parse(fs.readFileSync(path.join(ROOT, 'locales', 'ru-extra-templates.json'), 'utf8'));

const HEADER = 'msgid ""\nmsgstr ""\n"Content-Type: text/plain; charset=UTF-8\\n"\n\n';
const po = body => HEADER + body;

function sampleEnglish(en) {
  return en.replace(/<(\d+)>/g, (_, group) => 'X' + (Number(group) + 1));
}

function allRuTemplates() {
  return compileRuTemplates(RU, LEGACY.t).concat(compileRuExtraTemplates(EXTRAS));
}

test('locales/ru-extra-templates.json has 100 entries and all compile', () => {
  assert.ok(Array.isArray(EXTRAS));
  assert.equal(EXTRAS.length, 100);
  const seen = new Set();
  for (const entry of EXTRAS) {
    assert.ok(Number.isInteger(entry.id) && entry.id >= 0, 'id ' + JSON.stringify(entry.id));
    assert.equal(typeof entry.en, 'string', 'en ' + entry.id);
    assert.ok(entry.en.trim(), 'empty en ' + entry.id);
    assert.equal(typeof entry.ru, 'string', 'ru ' + entry.id);
    assert.ok(entry.ru.trim(), 'empty ru ' + entry.id);
    assert.ok(!seen.has(entry.id), 'duplicate extra id ' + entry.id);
    seen.add(entry.id);
  }
  const compiled = compileRuExtraTemplates(EXTRAS);
  assert.equal(compiled.length, 100);
  for (const [index, entry] of compiled.entries()) {
    assert.equal(entry.length, 3, 'extra ' + index);
    assert.equal(typeof entry[0], 'string');
    assert.ok(entry[0].startsWith('^') && entry[0].endsWith('$'), 'extra ' + index + ' must be anchored');
    assert.ok(Array.isArray(entry[1]));
    assert.ok(typeof entry[2] === 'string' && entry[2].length > 0, 'extra ' + index + ' literal');
  }
});

test('extra regexes match rendered English strings with substituted placeholders', () => {
  const compiled = compileRuExtraTemplates(EXTRAS);
  for (const [index, extra] of EXTRAS.entries()) {
    const en = sampleEnglish(extra.en);
    const re = new RegExp(compiled[index][0]);
    const match = re.exec(en);
    assert.ok(match, 'extra ' + extra.id + ' regex must match ' + JSON.stringify(en));
    const groups = [...extra.en.matchAll(/<(\d+)>/g)].length;
    assert.equal(match.length - 1, groups, 'extra ' + extra.id + ' group count');
    assert.equal(match[0], en, 'extra ' + extra.id + ' must match the whole string');
    assert.ok(en.includes(compiled[index][2]), 'extra ' + extra.id + ' literal prefilter');
  }
  const byId = id => EXTRAS.find(entry => entry.id === id);
  assert.equal(byId(27).en, 'Added "<0>" to the sound list');
  assert.equal(new RegExp(compiled[EXTRAS.findIndex(entry => entry.id === 27)][0]).exec('Added "Chime" to the sound list')[1], 'Chime');
  assert.equal(byId(249).en, 'After <0> min');
  assert.equal(new RegExp(compiled[EXTRAS.findIndex(entry => entry.id === 249)][0]).test('After 10 min'), true);
  assert.equal(byId(609).en, 'About <0> · <1> files');
  assert.equal(new RegExp(compiled[EXTRAS.findIndex(entry => entry.id === 609)][0]).exec('About 10 · 2 files')[2], '2');
});

test('extra plural tokens select Russian forms through the runtime tr()', () => {
  const catalog = compileCatalog(po('msgid "Play"\nmsgstr "Играть"\n'), 'ru', {
    legacy: allRuTemplates(),
  });
  const facade = createFacade(() => catalog);
  facade.init('ru');
  const forms = new Map([
    [1, 'консоль'],
    [2, 'консоли'],
    [5, 'консолей'],
    [11, 'консолей'],
    [21, 'консоль'],
    [22, 'консоли'],
    [25, 'консолей'],
  ]);
  for (const [n, word] of forms) {
    const en = 'Stopped part way · ' + n + ' console' + (n === 1 ? '' : 's') + ' to finish';
    assert.equal(
      facade.tr(en),
      'Остановлено на полпути · осталось ' + n + ' ' + word,
      en,
    );
  }
  assert.equal(facade.tr('About 10 · 1 files'), 'Около 10 · 1 файл');
  assert.equal(facade.tr('About 10 · 2 files'), 'Около 10 · 2 файла');
  assert.equal(facade.tr('About 10 · 5 files'), 'Около 10 · 5 файлов');
  assert.equal(
    facade.tr('Updated 2025-01-01: 2 new or changed files (3 GB), 4 already there'),
    'Обновлено 2025-01-01: 2 новых или изменённых файла (3 GB), 4 уже на месте',
  );
});

test('the 631 legacy Russian templates stay first and unchanged', () => {
  const legacy = compileRuTemplates(RU, LEGACY.t);
  const all = allRuTemplates();
  assert.equal(LEGACY.t.length, 631);
  assert.equal(legacy.length, 631);
  assert.equal(all.length, 731);
  for (let id = 0; id < 631; id++) {
    assert.equal(legacy[id][0], LEGACY.t[id][0], 'legacy id ' + id + ' regex');
    assert.equal(legacy[id][2], LEGACY.t[id][2], 'legacy id ' + id + ' literal');
    assert.deepEqual(all[id], legacy[id], 'legacy id ' + id + ' must stay first');
  }
  assert.deepEqual(all.slice(631), compileRuExtraTemplates(EXTRAS));
});

test('build writes ru t=731 with 100 extras and leaves pt t=631 unchanged', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-i18n-ru-extra-'));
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
    assert.equal(ruJson.t.length, 731);
    const all = allRuTemplates();
    assert.deepEqual(ruJson.t, all);
    assert.equal(all.slice(0, 631).length, 631);
    assert.equal(all.slice(631).length, 100);

    const sandbox = { window: {} };
    vm.runInNewContext(
      fs.readFileSync(path.join(root, 'renderer', 'i18n-data-ru.js'), 'utf8'),
      sandbox,
    );
    assert.equal(sandbox.window.__BS_I18N.ru.t.length, 731);
    vm.runInNewContext(
      fs.readFileSync(path.join(root, 'renderer', 'i18n-data-pt.js'), 'utf8'),
      sandbox,
    );
    assert.equal(sandbox.window.__BS_I18N.pt.t.length, 631);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('buildCatalogs fails with the extra file and id for a bad extra template', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-i18n-ru-extra-bad-'));
  try {
    fs.mkdirSync(path.join(root, 'locales'), { recursive: true });
    fs.mkdirSync(path.join(root, 'shared'), { recursive: true });
    fs.writeFileSync(path.join(root, 'locales', 'pt.po'), po('msgid "Play"\nmsgstr "Jogar"\n'), 'utf8');
    fs.writeFileSync(path.join(root, 'locales', 'ru.po'), po('msgid "Play"\nmsgstr "Играть"\n'), 'utf8');
    fs.writeFileSync(path.join(root, 'locales', 'ru-templates.json'), '{}\n', 'utf8');
    fs.writeFileSync(
      path.join(root, 'locales', 'ru-extra-templates.json'),
      JSON.stringify([{ id: 7, en: 'x <0>', ru: 'x <2>' }]),
      'utf8',
    );
    fs.writeFileSync(path.join(root, 'shared', 'i18n-pt.json'), JSON.stringify({ d: {}, t: [] }), 'utf8');
    assert.throws(
      () => buildCatalogs({ rootDir: root }),
      err => {
        assert.match(err.message, /ru-extra-templates\.json/);
        assert.match(err.message, /ru-extra-templates template 7/);
        assert.match(err.message, /group <2> is out of range/);
        return true;
      },
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('extra compiler rejects bad entries naming the extra id', () => {
  const bad = [
    { entry: { id: 7, en: '<1>', ru: '<1>' }, re: /placeholder <1> is out of order/ },
    { entry: { id: 7, en: 'x', ru: 'x' }, re: /no <g> placeholder/ },
    { entry: { id: 7, en: 'x <x>', ru: 'x' }, re: /unexpected "<"/ },
    { entry: { id: 7, en: 'x <0>', ru: 'x <2>' }, re: /group <2> is out of range/ },
    { entry: { id: 7, en: 'x <0>', ru: 'x [[<0>|один|два]]' }, re: /needs at least 3 forms/ },
    { entry: { id: 7, en: 'x <0>', ru: 'x [[<0>|один||три]]' }, re: /plural form 2 .* is empty/ },
    { entry: { id: 7, en: 'x <0>', ru: 'x [[<0>|один|два|три' }, re: /unclosed "\[\["/ },
    { entry: { id: 7, en: 'x <0>', ru: '' }, re: /ru must be a non-empty string/ },
    { entry: { id: 7, en: '', ru: 'x <0>' }, re: /en must be a non-empty string/ },
    { entry: { id: 7, en: '<0>', ru: '<0>' }, re: /no literal segment/ },
  ];
  for (const { entry, re } of bad) {
    assert.throws(
      () => compileRuExtraTemplates([entry]),
      err => {
        assert.match(err.message, /ru-extra-templates/);
        assert.match(err.message, /template 7/);
        assert.match(err.message, re);
        return true;
      },
      JSON.stringify(entry),
    );
  }
  assert.throws(
    () => compileRuExtraTemplates([{ id: 7, en: 'a <0>', ru: 'a <0>' }, { id: 7, en: 'b <0>', ru: 'b <0>' }]),
    /template 7: duplicate id/,
  );
  assert.throws(
    () => compileRuExtraTemplates({ id: 7 }),
    /expected a JSON array/,
  );
  assert.throws(
    () => compileRuExtraTemplates([{ id: '7', en: 'a <0>', ru: 'a <0>' }]),
    /entry 0: id must be/,
  );
});
