import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import { compileRuTemplates, compileRuExtraTemplates, parseLegacyTemplate } from '../../scripts/i18n/import-legacy.mjs';
import { buildCatalogs, compileCatalog } from '../../scripts/i18n/build.mjs';
import { buildWorklist, serializeWorklist } from '../../scripts/i18n/ru-template-worklist.mjs';

const require = createRequire(import.meta.url);
const { createI18n, formatLegacyTemplate } = require('../../shared/i18n-core.js');
const { createFacade } = require('../../shared/i18n.js');
const core = require('../../shared/i18n-core.js');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const REAL_LEGACY = JSON.parse(fs.readFileSync(path.join(ROOT, 'shared', 'i18n-pt.json'), 'utf8'));

const HEADER = 'msgid ""\nmsgstr ""\n"Content-Type: text/plain; charset=UTF-8\\n"\n\n';
const po = body => HEADER + body;

const RU_RX = '([\\d.,]+) game(s|)';
const RU_PT_TEMPLATE = [RU_RX, [{ g: 0 }, ' ', { g: 1, a: '', b: 's', o: ['jogo', 'jogos'] }], 'game', 2];
const RU_TEMPLATE = '<0> [[<0>|игра|игры|игр]]';
const RU_OUT = [{ g: 0 }, ' ', { g: 0, o: ['игра', 'игры', 'игр'] }];
const PT_RX = '([\\d.,]+) game(s|)\\.';
const PT_PT_TEMPLATE = [PT_RX, [{ g: 0 }, ' ', { g: 1, a: '', b: 's', o: ['jogo', 'jogos'] }, '.'], 'game', 2];
const RU_GUIDES_TEMPLATE = [
  'Saved to your Guides folder: (.*)',
  ['Сохранено в папке «Руководства»: ', { g: 0 }],
  'Guides folder',
  1,
];
const PT_GUIDES_TEMPLATE = [
  'Saved to your Guides folder: (.*)',
  ['Salvo na sua pasta Guias: ', { g: 0 }],
  'Guides folder',
  1,
];

const RU_PLURAL_MAP = { one: 0, few: 1, many: 2, other: 2 };
const PT_PLURAL_MAP = { one: 0, many: 1, other: 1 };

function compiledRuFixture() {
  return compileRuTemplates({ 0: RU_TEMPLATE }, [RU_PT_TEMPLATE]);
}

test('ru template compiler turns <g> and [[<g>|...]] into legacy out pieces', () => {
  const compiled = compiledRuFixture();
  assert.equal(compiled.length, 1);
  assert.equal(compiled[0][0], RU_RX);
  assert.equal(compiled[0][2], 'game');
  assert.deepEqual(compiled[0][1], RU_OUT);
  assert.deepEqual(parseLegacyTemplate('Hello <1>!', 0, 2), ['Hello ', { g: 1 }, '!']);
});

test('ru template compiler rejects bad ids, groups, syntax and plural forms with the id', () => {
  const bad = [
    { 0: '' },
    { 0: 'no < here' },
    { 0: '<2>' },
    { 0: '[[<0>|один|два]]' },
    { 0: '[[<0>|один||три]]' },
    { 0: '[[<0>|один|два|три' },
    { 0: '[[<0>|один|два|три]]]]' },
    { 0: 'bad <x>' },
    { 1: '<0>' },
    { '01': '<0>' },
  ];
  for (const entries of bad) {
    assert.throws(
      () => compileRuTemplates(entries, [RU_PT_TEMPLATE]),
      err => {
        assert.match(err.message, /ru-templates/);
        assert.match(err.message, /template/);
        return true;
      },
      JSON.stringify(entries),
    );
  }
  assert.throws(() => compileRuTemplates([], [RU_PT_TEMPLATE]), /ru-templates/);
  assert.throws(() => compileRuTemplates({}, null), /ru-templates/);
});

test('ru template compiler rejects suffix-group plurals and dropped required groups', () => {
  assert.throws(
    () => compileRuTemplates({ 0: '[[<1>|игры|игр|игр]] <0>' }, [RU_PT_TEMPLATE]),
    err => {
      assert.match(err.message, /template 0/);
      assert.match(err.message, /suffix choice group/);
      assert.match(err.message, /<1>/);
      return true;
    },
  );
  assert.throws(
    () => compileRuTemplates({ 0: 'игр' }, [RU_PT_TEMPLATE]),
    err => {
      assert.match(err.message, /template 0/);
      assert.match(err.message, /drops group <0>/);
      return true;
    },
  );
  assert.throws(
    () => compileRuTemplates({ 0: '<1>' }, [RU_PT_TEMPLATE]),
    /drops group <0>/,
  );
  // The brief's example repeats group 0: one plain substitution and one plural selector.
  const duplicated = compileRuTemplates({ 0: RU_TEMPLATE }, [RU_PT_TEMPLATE]);
  assert.deepEqual(duplicated[0][1], RU_OUT);
});

test('ru legacy plural picks 1/2/5/11/21/22/25 through Intl.PluralRules', () => {
  const compiled = compiledRuFixture();
  const catalog = compileCatalog(po('msgid "Play"\nmsgstr "Играть"\n'), 'ru', { legacy: compiled });
  const i18n = createI18n(catalog, 'ru');
  const re = new RegExp('^' + compiled[0][0] + '$');
  const fill = text => {
    const match = re.exec(text);
    assert.ok(match, text);
    return formatLegacyTemplate(compiled[0][1], match, value => value, (forms, n) => i18n.pickPlural(forms, n));
  };
  const expected = new Map([
    [1, '1 игра'],
    [2, '2 игры'],
    [5, '5 игр'],
    [11, '11 игр'],
    [21, '21 игра'],
    [22, '22 игры'],
    [25, '25 игр'],
  ]);
  for (const [n, text] of expected) {
    assert.equal(fill(n + ' games'), text, 'n=' + n);
  }
});

test('pt two-form legacy suffix pieces keep the old behavior', () => {
  const ptTemplate = [PT_PT_TEMPLATE];
  const catalog = compileCatalog(po('msgid "Play"\nmsgstr "Jogar"\n'), 'pt', { legacy: ptTemplate });
  const i18n = createI18n(catalog, 'pt');
  const re = new RegExp('^' + ptTemplate[0][0] + '$');
  const fill = text => {
    const match = re.exec(text);
    assert.ok(match, text);
    return formatLegacyTemplate(ptTemplate[0][1], match, value => value, (forms, n) => i18n.pickPlural(forms, n));
  };
  assert.equal(fill('1 game.'), '1 jogo.');
  assert.equal(fill('3 games.'), '3 jogos.');
  // The old a/b suffix path does not depend on Intl for two-form pieces.
  assert.equal(fill('1000000 games.'), '1000000 jogos.');
});

test('main-process facade tr applies ru legacy plurals and follows setLanguage', () => {
  const compiled = compiledRuFixture();
  const catalog = compileCatalog(po('msgid "Play"\nmsgstr "Играть"\n'), 'ru', { legacy: compiled });
  const facade = createFacade(language => (language === 'ru' ? catalog : null));
  facade.init('ru');
  assert.equal(facade.tr('1 games'), '1 игра');
  assert.equal(facade.tr('5 games'), '5 игр');
  assert.equal(facade.tr('21 games'), '21 игра');
  assert.equal(facade.tr('22 games'), '22 игры');
  facade.setLanguage('en');
  assert.equal(facade.tr('5 games'), '5 games');
  facade.setLanguage('ru');
  assert.equal(facade.tr('25 games'), '25 игр');
});

function loadRenderer(language, catalogs, options = {}) {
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
  if (options.core !== false) sandbox.window.BSI18nCore = core;
  sandbox.window.__BS_I18N = catalogs;
  sandbox.window.bsLocale = language;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'renderer', 'i18n.js'), 'utf8'), sandbox, {
    filename: 'renderer/i18n.js',
  });
  return sandbox.window.__bsI18n;
}

test('renderer ru uses full-string legacy templates only while pt keeps templates and pieces', () => {
  const compiled = compiledRuFixture();
  const ruCatalog = {
    language: 'ru',
    htmlLang: 'ru',
    pluralMap: RU_PLURAL_MAP,
    messages: {
      '{n} change': ['{n} изменение', '{n} изменения', '{n} изменений'],
    },
    d: {
      Play: 'Играть',
      Letter: 'Буква',
      'Game of the Year': 'Игра года',
    },
    t: compiled.concat([RU_GUIDES_TEMPLATE]),
  };
  const ptCatalog = {
    language: 'pt-BR',
    htmlLang: 'pt-BR',
    pluralMap: PT_PLURAL_MAP,
    messages: {},
    d: { Play: 'Jogar' },
    t: [PT_PT_TEMPLATE, PT_GUIDES_TEMPLATE],
  };
  const api = loadRenderer('ru', { ru: ruCatalog, pt: ptCatalog });
  assert.equal(api.language, 'ru');
  assert.equal(api.tr('Play'), 'Играть');
  assert.equal(api.tr('Letter'), 'Буква');
  assert.equal(api.tr('Game of the Year'), 'Игра года');
  // ru full-string legacy templates work again.
  assert.equal(api.tr('1 games'), '1 игра');
  assert.equal(api.tr('5 games'), '5 игр');
  assert.equal(api.tr('Saved to your Guides folder: Mario'), 'Сохранено в папке «Руководства»: Mario');
  // ru partial pieces and fragments stay off; trExact stays exact-only.
  assert.equal(api.trExact('1 games'), '1 games');
  assert.equal(api.tr('There are 1 games here'), 'There are 1 games here');
  assert.equal(api.tr('Note: Saved to your Guides folder: Mario'), 'Note: Saved to your Guides folder: Mario');
  assert.equal(api.tr('Bonus Game of the Year'), 'Bonus Game of the Year');
  // gettext runtime API still works for the migrated calls.
  assert.equal(api.tn('{n} change', '{n} changes', 1, { n: 1 }), '1 изменение');
  assert.equal(api.tn('{n} change', '{n} changes', 2, { n: 2 }), '2 изменения');
  assert.equal(api.tn('{n} change', '{n} changes', 5, { n: 5 }), '5 изменений');
  assert.equal(api.setLanguage('pt'), 'pt');
  assert.equal(api.language, 'pt');
  assert.equal(api.tr('Play'), 'Jogar');
  assert.equal(api.tr('1 game.'), '1 jogo.');
  assert.equal(api.tr('3 games.'), '3 jogos.');
  // pt keeps the old partial pieces layer.
  assert.equal(api.tr('Note: Saved to your Guides folder: Mario'), 'Note: Salvo na sua pasta Guias: Mario');
  assert.equal(api.setLanguage('ru'), 'ru');
  assert.equal(api.tr('1 games'), '1 игра');
  assert.equal(api.tr('There are 1 games here'), 'There are 1 games here');
  assert.equal(api.tr('Game of the Year'), 'Игра года');
});

test('renderer ru full-string templates work without shared core and still skip partial pieces', () => {
  const compiled = compiledRuFixture();
  const catalog = {
    language: 'ru',
    htmlLang: 'ru',
    pluralMap: RU_PLURAL_MAP,
    messages: {},
    d: { Play: 'Играть' },
    t: compiled,
  };
  const api = loadRenderer('ru', { ru: catalog }, { core: false });
  assert.equal(api.tr('Play'), 'Играть');
  assert.equal(api.tr('1 games'), '1 игра');
  assert.equal(api.tr('5 games'), '5 игр');
  assert.equal(api.tr('There are 1 games here'), 'There are 1 games here');
});

test('ru extra full-string templates translate in the renderer and keep captured protected titles unchanged', () => {
  const extras = compileRuExtraTemplates([
    { id: 792, en: '<0> of <1>', ru: '<0> из <1>' },
    { id: 900, en: 'Uninstall <0>', ru: 'Удалить <0>' },
  ]);
  const catalog = {
    language: 'ru',
    htmlLang: 'ru',
    pluralMap: RU_PLURAL_MAP,
    messages: {},
    d: { Play: 'Играть' },
    t: extras,
  };
  const api = loadRenderer('ru', { ru: catalog });
  api.setProtectedTexts(['Game of the Year', 'Half-Life 2: Episode One of Two']);
  assert.equal(api.tr('2 of 2'), '2 из 2');
  assert.equal(api.tr('Uninstall Mario'), 'Удалить Mario');
  assert.equal(api.tr('Uninstall Game of the Year'), 'Удалить Game of the Year');
  assert.equal(api.tr('Game of the Year'), 'Game of the Year');
  assert.equal(api.tr('Half-Life 2: Episode One of Two'), 'Half-Life 2: Episode One of Two');
  assert.equal(api.tr('Uninstall Half-Life 2: Episode One of Two'), 'Удалить Half-Life 2: Episode One of Two');
});

test('buildCatalogs attaches ru t from locales/ru-templates.json to JSON and renderer', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-i18n-ru-templates-'));
  try {
    fs.mkdirSync(path.join(root, 'locales'), { recursive: true });
    fs.mkdirSync(path.join(root, 'shared'), { recursive: true });
    fs.writeFileSync(path.join(root, 'locales', 'pt.po'), po('msgid "Play"\nmsgstr "Jogar"\n'), 'utf8');
    fs.writeFileSync(path.join(root, 'locales', 'ru.po'), po('msgid "Play"\nmsgstr "Играть"\n'), 'utf8');
    const legacy = { d: { Play: 'Jogar' }, t: [RU_PT_TEMPLATE] };
    fs.writeFileSync(path.join(root, 'shared', 'i18n-pt.json'), JSON.stringify(legacy), 'utf8');
    fs.writeFileSync(
      path.join(root, 'locales', 'ru-templates.json'),
      JSON.stringify({ 0: RU_TEMPLATE }),
      'utf8',
    );

    const built = buildCatalogs({ rootDir: root });
    assert.deepEqual(built.map(item => item.lang), ['pt', 'ru']);

    const ptJson = JSON.parse(fs.readFileSync(path.join(root, 'shared', 'i18n-data', 'pt.json'), 'utf8'));
    assert.deepEqual(ptJson.t, legacy.t);

    const ruJson = JSON.parse(fs.readFileSync(path.join(root, 'shared', 'i18n-data', 'ru.json'), 'utf8'));
    assert.equal(ruJson.t.length, 1);
    assert.equal(ruJson.t[0][0], RU_RX);
    assert.equal(ruJson.t[0][2], 'game');
    assert.deepEqual(ruJson.t[0][1], RU_OUT);
    assert.equal(ruJson.messages.Play, 'Играть');

    const sandbox = { window: {} };
    vm.runInNewContext(fs.readFileSync(path.join(root, 'renderer', 'i18n-data-ru.js'), 'utf8'), sandbox);
    assert.deepEqual(JSON.parse(JSON.stringify(sandbox.window.__BS_I18N.ru.t)), ruJson.t);

    // An empty file is valid and leaves ru without legacy templates.
    fs.writeFileSync(path.join(root, 'locales', 'ru-templates.json'), '{}\n', 'utf8');
    buildCatalogs({ rootDir: root });
    const emptyRu = JSON.parse(fs.readFileSync(path.join(root, 'shared', 'i18n-data', 'ru.json'), 'utf8'));
    assert.deepEqual(emptyRu.t, []);

    // A bad id must fail the build with the file and template id in the message.
    fs.writeFileSync(path.join(root, 'locales', 'ru-templates.json'), JSON.stringify({ 7: '<0>' }), 'utf8');
    assert.throws(
      () => buildCatalogs({ rootDir: root }),
      err => {
        assert.match(err.message, /ru-templates\.json/);
        assert.match(err.message, /template 7/);
        return true;
      },
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('ru template worklist is deterministic and covers every active pt legacy template', () => {
  const first = buildWorklist({ rootDir: ROOT });
  const second = buildWorklist({ rootDir: ROOT });
  assert.equal(serializeWorklist(first), serializeWorklist(second));
  assert.equal(first.count, REAL_LEGACY.t.length);
  assert.equal(first.templates.length, REAL_LEGACY.t.length);
  assert.equal(first.fallbackTemplates, 0);
  first.templates.forEach((entry, index) => {
    assert.equal(entry.id, index);
    assert.equal(entry.enSource, 'keys+tr');
    assert.equal(typeof entry.en, 'string');
    assert.ok(entry.en.length > 0);
    assert.ok(entry.en.includes('<'));
    assert.equal(typeof entry.pt, 'string');
    assert.ok(Array.isArray(entry.groups));
    assert.ok(Array.isArray(entry.plurals));
  });
  assert.ok(first.templates.some(entry => entry.plurals.length > 0));
  assert.ok(first.templates.some(entry => entry.groups.some(group => group.kind === 'count')));

  const pluralPieces = [];
  for (const entry of first.templates) {
    for (const plural of entry.plurals) pluralPieces.push({ entry, plural });
  }
  assert.equal(pluralPieces.length, 87);
  let withCount = 0;
  for (const { entry, plural } of pluralPieces) {
    assert.equal(typeof plural.g, 'number');
    assert.equal(plural.suffixGroup, plural.g, 'id ' + entry.id);
    assert.equal(typeof plural.usable, 'boolean');
    const suffixGroup = entry.groups.find(group => group.g === plural.suffixGroup);
    assert.ok(suffixGroup, 'id ' + entry.id + ' suffix group is missing');
    assert.equal(suffixGroup.pluralSuffix, true, 'id ' + entry.id);
    if (plural.countGroup === null) {
      assert.equal(plural.usable, false, 'id ' + entry.id);
      assert.equal(entry.id, 120);
      continue;
    }
    withCount += 1;
    assert.equal(plural.usable, true, 'id ' + entry.id);
    assert.notEqual(plural.countGroup, plural.suffixGroup, 'id ' + entry.id);
    const countGroup = entry.groups.find(group => group.g === plural.countGroup);
    assert.ok(countGroup, 'id ' + entry.id + ' count group ' + plural.countGroup + ' is missing');
    assert.equal(countGroup.pluralCount, true, 'id ' + entry.id);
  }
  assert.equal(withCount, 86);
  // Examples from the review: id 10 counts on group 0, suffix on group 1;
  // id 22 (nc) is a text expression but still the numeric count group; id 120
  // is a Guides/Magazines choice with no numeric group at all.
  assert.equal(first.templates[10].plurals[0].countGroup, 0);
  assert.equal(first.templates[10].plurals[0].suffixGroup, 1);
  assert.equal(first.templates[22].plurals[0].countGroup, 0);
  assert.equal(first.templates[120].plurals[0].countGroup, null);
  assert.equal(first.templates[120].plurals[0].usable, false);
});
