import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

import gettextParser from 'gettext-parser';
import { compileCatalog } from '../../scripts/i18n/build.mjs';

const require = createRequire(import.meta.url);
const { createI18n } = require('../../shared/i18n-core.js');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const LANG = 'ru';
const PILOT_MSGIDS = [
  'Language',
  'The language the screen and the system windows (open, save, errors) are shown in. The screen reloads to switch.',
  'Find a game (/)',
  'Find a game',
  'Close (B / Esc)',
  'Close',
  'Type a title',
];
const PLURAL_MSGID = '{n} setting found';
const PLURAL_MSGID_PLURAL = '{n} settings found';
const BACK_CONTEXTS = ['nav', 'case-part'];

const readPo = lang => fs.readFileSync(path.join(ROOT, 'locales', lang + '.po'), 'utf8');
const parse = lang => gettextParser.po.parse(readPo(lang));
const entryFor = (po, context, msgid) => (po.translations[context] || {})[msgid];
const formsOf = entry => (Array.isArray(entry.msgstr) ? entry.msgstr : [entry.msgstr]);

test('pilot msgids have non-empty translations in pt.po and ru.po', () => {
  for (const lang of ['pt', 'ru']) {
    const po = parse(lang);
    for (const msgid of PILOT_MSGIDS) {
      const entry = entryFor(po, '', msgid);
      assert.ok(entry, lang + ': missing msgid ' + JSON.stringify(msgid));
      const forms = formsOf(entry);
      assert.equal(forms.length, 1, lang + ': expected one msgstr for ' + JSON.stringify(msgid));
      assert.ok(
        typeof forms[0] === 'string' && forms[0].trim().length > 0,
        lang + ': empty translation for ' + JSON.stringify(msgid),
      );
    }
    for (const context of BACK_CONTEXTS) {
      const entry = entryFor(po, context, 'Back');
      assert.ok(entry, lang + ': missing Back in context ' + context);
      const forms = formsOf(entry);
      assert.ok(
        typeof forms[0] === 'string' && forms[0].trim().length > 0,
        lang + ': empty Back translation in context ' + context,
      );
    }
  }
});

test('pilot Back contexts stay distinct and Russian values are exact', () => {
  const ru = parse('ru');
  const nav = formsOf(entryFor(ru, 'nav', 'Back'))[0];
  const casePart = formsOf(entryFor(ru, 'case-part', 'Back'))[0];
  assert.equal(nav, 'Назад');
  assert.equal(casePart, 'Задняя');
  assert.notEqual(nav, casePart);

  const pt = parse('pt');
  const ptNav = formsOf(entryFor(pt, 'nav', 'Back'))[0];
  const ptCasePart = formsOf(entryFor(pt, 'case-part', 'Back'))[0];
  assert.equal(ptNav, 'Voltar');
  assert.equal(ptCasePart, 'Contracapa');
  assert.notEqual(ptNav, ptCasePart);
});

test('pilot plural has 3 Russian forms and 2 Portuguese forms with {n}', () => {
  const expected = {
    ru: ['Найдена {n} настройка', 'Найдено {n} настройки', 'Найдено {n} настроек'],
    pt: 2,
  };
  for (const lang of ['ru', 'pt']) {
    const entry = entryFor(parse(lang), '', PLURAL_MSGID);
    assert.ok(entry, lang + ': missing plural msgid ' + JSON.stringify(PLURAL_MSGID));
    assert.equal(entry.msgid, PLURAL_MSGID, lang + ': wrong plural msgid');
    assert.equal(entry.msgid_plural, PLURAL_MSGID_PLURAL, lang + ': wrong msgid_plural');
    const forms = formsOf(entry);
    assert.equal(forms.length, lang === 'ru' ? 3 : expected.pt, lang + ': wrong plural form count');
    for (const form of forms) {
      assert.ok(typeof form === 'string' && form.trim().length > 0, lang + ': empty plural form');
      assert.equal((form.match(/\{n\}/g) || []).length, 1, lang + ': plural form must keep {n}: ' + form);
    }
    if (lang === 'ru') assert.deepEqual(forms, expected.ru);
    if (lang === 'pt') assert.notEqual(forms[0], forms[1]);
  }
});

test('compileCatalog compiles both pilot catalogs and the runtime picks the right plural forms', () => {
  const expected = {
    ru: {
      language: 'Язык',
      plural: {
        1: 'Найдена 1 настройка',
        2: 'Найдено 2 настройки',
        5: 'Найдено 5 настроек',
        11: 'Найдено 11 настроек',
        21: 'Найдена 21 настройка',
        22: 'Найдено 22 настройки',
        25: 'Найдено 25 настроек',
        1000000: 'Найдено 1000000 настроек',
      },
      nav: 'Назад',
      casePart: 'Задняя',
      forms: 3,
    },
    pt: {
      language: 'Idioma',
      plural: {
        1: '1 configuração encontrada',
        2: '2 configurações encontradas',
        5: '5 configurações encontradas',
        1000000: '1000000 configurações encontradas',
      },
      nav: 'Voltar',
      casePart: 'Contracapa',
      forms: 2,
    },
  };

  for (const lang of ['pt', 'ru']) {
    let catalog;
    assert.doesNotThrow(() => {
      catalog = compileCatalog(readPo(lang), lang);
    }, lang + ': compileCatalog must accept the pilot catalog');
    assert.ok(catalog, lang + ': compileCatalog returned nothing');
    assert.equal(catalog.messages[PLURAL_MSGID].length, expected[lang].forms, lang + ': compiled plural form count');
    assert.ok(catalog.d['Language'], lang + ': Language missing from exact dictionary');
    assert.ok(catalog.messages['nav\u0004Back'], lang + ': nav Back missing from messages');
    assert.ok(catalog.messages['case-part\u0004Back'], lang + ': case-part Back missing from messages');

    const i18n = createI18n(catalog, lang);
    assert.equal(i18n.t('Language'), expected[lang].language, lang + ': Language');
    assert.equal(i18n.tp('nav', 'Back'), expected[lang].nav, lang + ': nav Back');
    assert.equal(i18n.tp('case-part', 'Back'), expected[lang].casePart, lang + ': case-part Back');
    for (const [n, text] of Object.entries(expected[lang].plural)) {
      const count = Number(n);
      assert.equal(
        i18n.tn(PLURAL_MSGID, PLURAL_MSGID_PLURAL, count, { n: count }),
        text,
        lang + ': plural for n=' + n,
      );
    }
  }
});

const BOOKLET_AND_DIALOG_MSGIDS = [
  'INSTRUCTION BOOKLET',
  'About this game',
  'No description yet. Download box art and info in Settings to fill this page.',
  'Details',
  'Developer',
  'Publisher',
  'Released',
  'Genre',
  'Players',
  'Rating',
  'Community score',
  'Region',
  'System',
  'Read manual',
  'Read booklet',
  'Read the booklet',
  'Read the manual',
  'Booklet made by (T)rustyShelf \u00b7 not an original manual',
  '(T)rustyShelf edition \u00b7 not an original manual',
  'This game shipped without a printed manual; its controls and guide are inside the game.',
  'Choose a folder for your box art and manuals',
  'Back up (T)rustyShelf settings',
  'Art library folder',
  'Back up settings',
];

test('booklet canvas, manual controls and native dialog titles are translated in pt.po and ru.po', () => {
  const exact = {
    ru: {
      'About this game': 'Об этой игре',
      'Details': 'Подробности',
      'Read manual': 'Читать руководство',
      'Choose a folder for your box art and manuals': 'Выберите папку для обложек и руководств',
      'Back up (T)rustyShelf settings': 'Резервная копия настроек (T)rustyShelf',
    },
    pt: {
      'About this game': 'Sobre este jogo',
      'Details': 'Detalhes',
      'Read manual': 'Ler o manual',
      'Choose a folder for your box art and manuals': 'Escolha uma pasta para as suas capas e manuais',
      'Back up (T)rustyShelf settings': 'Fazer backup das configurações do (T)rustyShelf',
    },
  };
  for (const lang of ['pt', 'ru']) {
    const po = parse(lang);
    let catalog;
    assert.doesNotThrow(() => { catalog = compileCatalog(readPo(lang), lang); });
    for (const msgid of BOOKLET_AND_DIALOG_MSGIDS) {
      const entry = entryFor(po, '', msgid);
      assert.ok(entry, lang + ': missing msgid ' + JSON.stringify(msgid));
      const forms = formsOf(entry);
      assert.ok(
        typeof forms[0] === 'string' && forms[0].trim().length > 0,
        lang + ': empty translation for ' + JSON.stringify(msgid),
      );
      assert.ok(
        typeof catalog.d[msgid] === 'string' && catalog.d[msgid].trim().length > 0,
        lang + ': compiled catalog missing exact entry ' + JSON.stringify(msgid),
      );
    }
    const i18n = createI18n(catalog, lang);
    for (const [msgid, text] of Object.entries(exact[lang])) {
      assert.equal(i18n.t(msgid), text, lang + ': ' + msgid);
    }
  }
});
