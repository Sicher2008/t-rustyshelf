import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';

import { compileCatalog, buildCatalogs } from '../../scripts/i18n/build.mjs';
import { LANGUAGES } from '../../scripts/i18n/languages.mjs';

const require = createRequire(import.meta.url);
const { createI18n } = require('../../shared/i18n-core.js');

const HEADER = 'msgid ""\nmsgstr ""\n"Content-Type: text/plain; charset=UTF-8\\n"\n\n';

function po(body) {
  return HEADER + body;
}

function assertThrowsWithMsgid(fn, msgid, pattern) {
  assert.throws(fn, (err) => {
    assert.ok(err instanceof Error, 'expected an Error');
    assert.ok(err.message.includes(msgid), 'error should include msgid: ' + err.message);
    if (pattern) assert.match(err.message, pattern);
    return true;
  });
}

test('LANGUAGES exposes exact locale/htmlLang/pluralMap values', () => {
  assert.deepEqual(LANGUAGES, {
    en: { locale: 'en', htmlLang: 'en', pluralMap: { one: 0, other: 1 } },
    pt: { locale: 'pt-BR', htmlLang: 'pt-BR', pluralMap: { one: 0, many: 1, other: 1 } },
    ru: { locale: 'ru', htmlLang: 'ru', pluralMap: { one: 0, few: 1, many: 2, other: 2 } },
  });
});

test('compileCatalog compiles a simple pair into messages and exact d', () => {
  const catalog = compileCatalog(po('msgid "Play"\nmsgstr "Jogar"\n'), 'pt');
  assert.equal(catalog.language, 'pt');
  assert.equal(catalog.htmlLang, 'pt-BR');
  assert.deepEqual(catalog.pluralMap, { one: 0, many: 1, other: 1 });
  assert.deepEqual(catalog.messages, { Play: 'Jogar' });
  assert.deepEqual(catalog.d, { Play: 'Jogar' });
  assert.equal(Object.prototype.hasOwnProperty.call(catalog, 'all'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(catalog.messages, ''), false);
});

test('compileCatalog keeps msgctxt entries under context keys and out of exact d', () => {
  const catalog = compileCatalog(po([
    'msgctxt "button"',
    'msgid "Open"',
    'msgstr "Abrir"',
    '',
    'msgctxt "menu"',
    'msgid "Open"',
    'msgstr "Menu"',
    '',
    'msgid "Open"',
    'msgstr "Aberto"',
    '',
  ].join('\n')), 'pt');

  assert.equal(catalog.messages['button\u0004Open'], 'Abrir');
  assert.equal(catalog.messages['menu\u0004Open'], 'Menu');
  assert.equal(catalog.messages['Open'], 'Aberto');
  assert.deepEqual(catalog.d, { Open: 'Aberto' });
  assert.deepEqual(Object.keys(catalog.messages).sort(), ['Open', 'button\u0004Open', 'menu\u0004Open'].sort());
});

test('compileCatalog compiles plural forms for pt into an array and keeps them out of exact d', () => {
  const catalog = compileCatalog(po([
    'msgid "{n} game"',
    'msgid_plural "{n} games"',
    'msgstr[0] "{n} jogo"',
    'msgstr[1] "{n} jogos"',
    '',
  ].join('\n')), 'pt');

  assert.deepEqual(catalog.messages['{n} game'], ['{n} jogo', '{n} jogos']);
  assert.equal(catalog.messages['{n} games'], undefined);
  assert.deepEqual(catalog.d, {});
});

test('compileCatalog ru plural integrates with the runtime core (one/few/many)', () => {
  const catalog = compileCatalog(po([
    'msgid "{n} game"',
    'msgid_plural "{n} games"',
    'msgstr[0] "{n} игра"',
    'msgstr[1] "{n} игры"',
    'msgstr[2] "{n} игр"',
    '',
  ].join('\n')), 'ru');

  assert.equal(catalog.htmlLang, 'ru');
  assert.deepEqual(catalog.pluralMap, { one: 0, few: 1, many: 2, other: 2 });
  assert.deepEqual(catalog.messages['{n} game'], ['{n} игра', '{n} игры', '{n} игр']);

  const i18n = createI18n(catalog, 'ru');
  const expected = new Map([
    [1, '1 игра'],
    [2, '2 игры'],
    [5, '5 игр'],
    [21, '21 игра'],
    [22, '22 игры'],
    [25, '25 игр'],
    [1000000, '1000000 игр'],
  ]);
  for (const [n, out] of expected) {
    assert.equal(i18n.tn('{n} game', '{n} games', n, { n }), out, 'n=' + n);
  }
});

test('compileCatalog en uses two plural forms', () => {
  const catalog = compileCatalog(po([
    'msgid "{n} apple"',
    'msgid_plural "{n} apples"',
    'msgstr[0] "{n} apple"',
    'msgstr[1] "{n} apples"',
    '',
  ].join('\n')), 'en');

  assert.equal(catalog.htmlLang, 'en');
  assert.deepEqual(catalog.pluralMap, { one: 0, other: 1 });
  assert.deepEqual(catalog.messages['{n} apple'], ['{n} apple', '{n} apples']);
});

test('compileCatalog preserves {n} and {name} placeholders', () => {
  const catalog = compileCatalog(po([
    'msgid "Hello {name}"',
    'msgstr "Olá {name}"',
    '',
    'msgid "{n} of {total} games"',
    'msgstr "{n} de {total} jogos"',
    '',
  ].join('\n')), 'pt');

  assert.equal(catalog.messages['Hello {name}'], 'Olá {name}');
  assert.equal(catalog.messages['{n} of {total} games'], '{n} de {total} jogos');
});

test('compileCatalog skips empty singular and plural msgstr entries', () => {
  const catalog = compileCatalog(po([
    'msgid "Shown"',
    'msgstr "Mostrado"',
    '',
    'msgid "Empty"',
    'msgstr ""',
    '',
    'msgid "Empty plural"',
    'msgid_plural "Empty plurals"',
    'msgstr[0] ""',
    'msgstr[1] ""',
    '',
  ].join('\n')), 'pt');

  assert.deepEqual(catalog.messages, { Shown: 'Mostrado' });
  assert.deepEqual(catalog.d, { Shown: 'Mostrado' });
});

test('compileCatalog skips obsolete entries', () => {
  const catalog = compileCatalog(po([
    'msgid "Current"',
    'msgstr "Atual"',
    '',
    '#~ msgid "Old"',
    '#~ msgstr "Antigo"',
    '',
  ].join('\n')), 'pt');

  assert.deepEqual(catalog.messages, { Current: 'Atual' });
});

test('compileCatalog rejects a msgstr that lost a placeholder and includes the msgid', () => {
  assertThrowsWithMsgid(
    () => compileCatalog(po('msgid "Hello {name}"\nmsgstr "Olá"\n'), 'pt'),
    'Hello {name}',
    /\{name\}/,
  );
});

test('compileCatalog rejects extra placeholders in a msgstr and includes the msgid', () => {
  assertThrowsWithMsgid(
    () => compileCatalog(po('msgid "Hello"\nmsgstr "Olá {name}"\n'), 'pt'),
    'Hello',
    /\{name\}/,
  );
});

test('compileCatalog rejects a plural form that lost a placeholder and includes the msgid', () => {
  assertThrowsWithMsgid(
    () => compileCatalog(po([
      'msgid "{n} cat"',
      'msgid_plural "{n} cats"',
      'msgstr[0] "gato"',
      'msgstr[1] "{n} gatos"',
      '',
    ].join('\n')), 'pt'),
    '{n} cat',
    /\{n\}/,
  );
});

test('compileCatalog rejects wrong plural form counts for ru (needs 3) and pt (needs 2)', () => {
  const ruTwoForms = po([
    'msgid "{n} game"',
    'msgid_plural "{n} games"',
    'msgstr[0] "{n} игра"',
    'msgstr[1] "{n} игры"',
    '',
  ].join('\n'));
  assertThrowsWithMsgid(() => compileCatalog(ruTwoForms, 'ru'), '{n} game', /\b3\b/);

  const ptThreeForms = po([
    'msgid "{n} game"',
    'msgid_plural "{n} games"',
    'msgstr[0] "{n} jogo"',
    'msgstr[1] "{n} jogos"',
    'msgstr[2] "{n} jogos"',
    '',
  ].join('\n'));
  assertThrowsWithMsgid(() => compileCatalog(ptThreeForms, 'pt'), '{n} game', /\b2\b/);
});

test('compileCatalog rejects unknown languages', () => {
  assert.throws(() => compileCatalog(po('msgid "Play"\nmsgstr "Jouer"\n'), 'fr'), /unsupported language "fr"/i);
});

test('buildCatalogs writes JSON and renderer JS catalogs into a temp root', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-i18n-build-'));
  try {
    fs.mkdirSync(path.join(root, 'locales'), { recursive: true });
    fs.writeFileSync(path.join(root, 'locales', 'pt.po'), po('msgid "Play"\nmsgstr "Jogar"\n'), 'utf8');
    fs.writeFileSync(path.join(root, 'locales', 'ru.po'), po([
      'msgid "{n} game"',
      'msgid_plural "{n} games"',
      'msgstr[0] "{n} игра"',
      'msgstr[1] "{n} игры"',
      'msgstr[2] "{n} игр"',
      '',
    ].join('\n')), 'utf8');

    const built = buildCatalogs({ rootDir: root });
    assert.deepEqual(built.map((b) => b.lang), ['pt', 'ru']);

    const jsonPath = path.join(root, 'shared', 'i18n-data', 'pt.json');
    const jsPath = path.join(root, 'renderer', 'i18n-data-pt.js');
    assert.ok(fs.existsSync(jsonPath));
    assert.ok(fs.existsSync(jsPath));

    const catalog = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    assert.equal(catalog.language, 'pt');
    assert.equal(catalog.htmlLang, 'pt-BR');
    assert.deepEqual(catalog.messages, { Play: 'Jogar' });
    assert.deepEqual(catalog.d, { Play: 'Jogar' });
    assert.equal(Object.prototype.hasOwnProperty.call(catalog, 'all'), false);

    const sandbox = { window: {} };
    vm.runInNewContext(fs.readFileSync(jsPath, 'utf8'), sandbox);
    const rendererCatalog = sandbox.window.__BS_I18N.pt;
    assert.equal(rendererCatalog.language, 'pt');
    assert.equal(rendererCatalog.htmlLang, 'pt-BR');
    assert.deepEqual(JSON.parse(JSON.stringify(rendererCatalog.messages)), catalog.messages);
    assert.deepEqual(JSON.parse(JSON.stringify(rendererCatalog.d)), catalog.d);
    assert.equal(rendererCatalog.all, rendererCatalog);
    assert.equal(rendererCatalog.all.d, rendererCatalog.d);

    const ruJs = fs.readFileSync(path.join(root, 'renderer', 'i18n-data-ru.js'), 'utf8');
    vm.runInNewContext(ruJs, sandbox);
    assert.deepEqual(Object.keys(sandbox.window.__BS_I18N), ['pt', 'ru']);
    assert.deepEqual(
      JSON.parse(JSON.stringify(sandbox.window.__BS_I18N.ru.messages['{n} game'])),
      ['{n} игра', '{n} игры', '{n} игр'],
    );
    assert.equal(sandbox.window.__BS_I18N.ru.all, sandbox.window.__BS_I18N.ru);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('buildCatalogs is a silent no-op when the locales directory is absent', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-i18n-empty-'));
  try {
    assert.deepEqual(buildCatalogs({ rootDir: root }), []);
    assert.equal(fs.existsSync(path.join(root, 'shared')), false);
    assert.equal(fs.existsSync(path.join(root, 'renderer')), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('buildCatalogs writes nothing when any catalog fails validation', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-i18n-bad-'));
  try {
    fs.mkdirSync(path.join(root, 'locales'), { recursive: true });
    fs.writeFileSync(path.join(root, 'locales', 'pt.po'), po('msgid "Play"\nmsgstr "Jogar"\n'), 'utf8');
    fs.writeFileSync(path.join(root, 'locales', 'ru.po'), po('msgid "Hello {name}"\nmsgstr "Привет"\n'), 'utf8');

    assertThrowsWithMsgid(() => buildCatalogs({ rootDir: root }), 'Hello {name}', /\{name\}/);
    assert.equal(fs.existsSync(path.join(root, 'shared', 'i18n-data')), false);
    assert.equal(fs.existsSync(path.join(root, 'renderer', 'i18n-data-pt.js')), false);
    assert.equal(fs.existsSync(path.join(root, 'renderer', 'i18n-data-ru.js')), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('buildCatalogs rejects a .po file for an unsupported language', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-i18n-lang-'));
  try {
    fs.mkdirSync(path.join(root, 'locales'), { recursive: true });
    fs.writeFileSync(path.join(root, 'locales', 'fr.po'), po('msgid "Play"\nmsgstr "Jouer"\n'), 'utf8');
    assert.throws(() => buildCatalogs({ rootDir: root }), (err) => {
      assert.match(err.message, /fr\.po/);
      assert.match(err.message, /unsupported language "fr"/i);
      return true;
    });
    assert.equal(fs.existsSync(path.join(root, 'shared')), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
