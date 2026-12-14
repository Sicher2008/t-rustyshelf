import test from 'node:test';
import assert from 'node:assert/strict';
import gettextParser from 'gettext-parser';

import { extractCalls, buildPot } from '../../scripts/i18n/extract.mjs';

const fixture = [
  'function render(n) {',
  '  const a = __bsI18n.t("Play");',
  '  const b = __bsI18n.tp("button", "Open");',
  '  const c = __bsI18n.tn("{n} game", "{n} games", n, { n });',
  '  const d = i18n.t("Save");',
  '  const dynamic = __bsI18n.t(someVar);',
  '  const other = other.t("X");',
  '}',
].join('\n');

test('extractCalls extracts t/tp/tn calls with string literals and line refs', () => {
  assert.deepEqual(extractCalls(fixture, 'fixture.js'), [
    { msgid: 'Play', refs: ['fixture.js:2'] },
    { msgid: 'Open', msgctxt: 'button', refs: ['fixture.js:3'] },
    { msgid: '{n} game', msgid_plural: '{n} games', refs: ['fixture.js:4'] },
    { msgid: 'Save', refs: ['fixture.js:5'] },
  ]);
});

test('extractCalls supports tnp and i18n methods and merges references', () => {
  const code = [
    '__bsI18n.tnp("shelf", "Open", "Opens", count, { n: count });',
    'i18n.tp("menu", "Open");',
    'i18n.tn("item", "items", 2);',
    '__bsI18n.t("Play");',
    'i18n.t("Play");',
  ].join('\n');
  assert.deepEqual(extractCalls(code, 'main/demo.js'), [
    { msgid: 'Open', msgctxt: 'shelf', msgid_plural: 'Opens', refs: ['main/demo.js:1'] },
    { msgid: 'Open', msgctxt: 'menu', refs: ['main/demo.js:2'] },
    { msgid: 'item', msgid_plural: 'items', refs: ['main/demo.js:3'] },
    { msgid: 'Play', refs: ['main/demo.js:4', 'main/demo.js:5'] },
  ]);
});

test('extractCalls ignores non-literal arguments, other receivers and unknown methods', () => {
  const code = [
    '__bsI18n.t(someVar);',
    '__bsI18n.t("a" + "b");',
    '__bsI18n.tp(context, "Open");',
    '__bsI18n.tn("{n} game", otherVar, n);',
    '__bsI18n.tnp("ctx", "a", "b");',
    '__bsI18n.tr("Not a method");',
    'other.t("X");',
    'window.__bsI18n.t("Nested");',
    '__bsI18n["t"]("Computed");',
    '__bsI18n.t(`Template`);',
    '__bsI18n.t("");',
    '// __bsI18n.t("In comment");',
    'const s = "__bsI18n.t(\\"In string\\")";',
  ].join('\n');
  assert.deepEqual(extractCalls(code, 'fixture.js'), []);
});

test('buildPot writes gettext entries with contexts, plurals and references', () => {
  const entries = [
    { msgid: 'Play', refs: ['main.js:2'] },
    { msgid: 'Open', msgctxt: 'button', refs: ['renderer/app.js:4'] },
    {
      msgid: '{n} game',
      msgid_plural: '{n} games',
      refs: ['renderer/app.js:5', 'renderer/settings.js:9'],
    },
  ];
  const parsed = gettextParser.po.parse(buildPot(entries));
  const plain = parsed.translations[''];
  assert.equal(plain.Play.msgid, 'Play');
  assert.deepEqual(plain.Play.msgstr, ['']);
  assert.equal(plain.Play.comments.reference, 'main.js:2');
  assert.equal(plain['{n} game'].msgid_plural, '{n} games');
  assert.equal(plain['{n} game'].comments.reference, 'renderer/app.js:5 renderer/settings.js:9');
  assert.equal(parsed.translations.button.Open.msgctxt, 'button');
  assert.equal(parsed.translations.button.Open.comments.reference, 'renderer/app.js:4');
  assert.match(parsed.headers['Content-Type'], /charset=utf-8/i);
});
