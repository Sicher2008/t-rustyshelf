import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import gettextParser from 'gettext-parser';

import { compileRuTemplates, compileRuExtraTemplates } from '../../scripts/i18n/import-legacy.mjs';
import { compileCatalog } from '../../scripts/i18n/build.mjs';

const require = createRequire(import.meta.url);
const { createFacade } = require('../../shared/i18n.js');
const core = require('../../shared/i18n-core.js');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const LEGACY = JSON.parse(fs.readFileSync(path.join(ROOT, 'shared', 'i18n-pt.json'), 'utf8'));
const RU = JSON.parse(fs.readFileSync(path.join(ROOT, 'locales', 'ru-templates.json'), 'utf8'));
const EXTRAS = JSON.parse(fs.readFileSync(path.join(ROOT, 'locales', 'ru-extra-templates.json'), 'utf8'));

const read = relative => fs.readFileSync(path.join(ROOT, relative), 'utf8');

function poEntries(lang) {
  const parsed = gettextParser.po.parse(read('locales/' + lang + '.po'));
  const out = new Map();
  for (const [ctx, table] of Object.entries(parsed.translations || {})) {
    if (!table || ctx) continue;
    for (const [msgid, entry] of Object.entries(table)) {
      if (!entry || entry.obsolete || !msgid) continue;
      out.set(msgid, entry);
    }
  }
  return out;
}

function formsOf(entry) {
  return Array.isArray(entry.msgstr) ? entry.msgstr : [entry.msgstr || ''];
}

function ruFacade() {
  const allTemplates = compileRuTemplates(RU, LEGACY.t).concat(compileRuExtraTemplates(EXTRAS));
  const catalog = compileCatalog(read('locales/ru.po'), 'ru', { legacy: allTemplates });
  const facade = createFacade(() => catalog);
  facade.init('ru');
  return facade;
}

const NEW_OWNER_EXACT = [
  ['Go to game', 'Перейти к игре'],
  ['The first {n} of {total} matches', 'Первые {n} из {total} совпадений'],
  ['Nothing called “{q}” on your shelves.', 'Ничего с названием «{q}» на ваших полках.'],
  ['Type a few letters of a title. Every shelf is searched.', 'Введите несколько букв названия. Поиск идёт по всем полкам.'],
  ['There are no games on your shelves yet.', 'На ваших полках пока нет игр.'],
  [' · Hidden: choose to unhide', ' · Скрыто: выберите, чтобы вернуть'],
  [' · {n} hidden', ' · {n} скрыто'],
  ['Close (Esc)', 'Закрыть (Esc)'],
  ['Game title', 'Название игры'],
  ['Keyboard layout', 'Раскладка клавиатуры'],
  ['Inspect the case', 'Осмотреть коробку'],
  ['Add to another shelf…', 'Добавить на другую полку…'],
  ['Add to one of My shelves', 'Добавить на одну из моих полок'],
  ['Add to My shelves', 'Добавить на мои полки'],
  ['Hide from the shelf', 'Скрыть с полки'],
  ['Rename on the shelf', 'Переименовать на полке'],
  ['Choose emulator', 'Выбрать эмулятор'],
  ['Change trailer', 'Сменить трейлер'],
  ['Time played', 'Время в игре'],
  ['Series', 'Серия'],
  ['How long to beat', 'Сколько проходить'],
  ['Critics {score}', 'Критики {score}'],
  ['Rated {rating}', 'Рейтинг {rating}'],
  ['Move earlier (←)', 'Переместить раньше (←)'],
  ['Move later (→)', 'Переместить позже (→)'],
  ['More screenshots: connect IGDB (free)', 'Больше скриншотов: подключите IGDB (бесплатно)'],
  ['Change in Art Studio', 'Изменить в Арт-студии'],
  [' {n}'.trim(), 'test'],
];
// Drop the placeholder row above; keep the real list explicit.
NEW_OWNER_EXACT.pop();
NEW_OWNER_EXACT.push(
  ['Open box', 'Открыть коробку'],
  ['One page', 'Одна страница'],
  ['Two pages', 'Две страницы'],
  ['Cover · {pages}', 'Обложка · {pages}'],
  ['Page {page} of {total}', 'Страница {page} из {total}'],
  ['Pages {from}–{to} of {total}', 'Страницы {from}–{to} из {total}'],
  ['Search every shelf', 'Поиск по всем полкам'],
  ['Find game music', 'Найти музыку игр'],
  ['Soundtracks', 'Саундтреки'],
  ['Add to…', 'Добавить…'],
  ['3D & logos', '3D и логотипы'],
  ['Favourites', 'Избранное'],
  ['+ New shelf…', '+ Новая полка…'],
  ['Sounds off', 'Звук выключен'],
  ['{name} · its own', '{name} · своя полка'],
  [' · via {name}', ' · через {name}'],
  [' · {i} of {n}', ' · {i} из {n}'],
  ['Status: {status}. Press for the next one', 'Статус: {status}. Нажмите для следующего'],
  ['Status: {status} (press for the next one)', 'Статус: {status} (нажмите для следующего)'],
  ['{word} opens one on its own page.', '{word} открывает её на отдельной странице.'],
  ['The first {n} of {total} matches', 'Первые {n} из {total} совпадений'],
);
const NEW_OWNER_PLURALS = [
  ['{n} game on your shelves', '{n} games on your shelves', ['{n} игра на ваших полках', '{n} игры на ваших полках', '{n} игр на ваших полках']],
  ['{n} game', '{n} games', ['{n} игра', '{n} игры', '{n} игр']],
  ['{n} player', '{n} players', ['{n} игрок', '{n} игрока', '{n} игроков']],
  ['1–{n} player', '1–{n} players', ['1–{n} игрок', '1–{n} игрока', '1–{n} игроков']],
  ['{n} page', '{n} pages', ['{n} страница', '{n} страницы', '{n} страниц']],
  ['{n} day ago', '{n} days ago', ['{n} день назад', '{n} дня назад', '{n} дней назад']],
];

test('remaining Russian UI entries exist in ru.po, stay empty in pt.po and render at runtime', () => {
  const ru = poEntries('ru');
  const pt = poEntries('pt');
  const facade = ruFacade();
  for (const [src, expected] of NEW_OWNER_EXACT) {
    const entry = ru.get(src);
    assert.ok(entry, 'ru.po missing ' + JSON.stringify(src));
    assert.equal(formsOf(entry)[0], expected, 'ru.po ' + JSON.stringify(src));
    const ptEntry = pt.get(src);
    assert.ok(ptEntry, 'pt.po missing parity entry for ' + JSON.stringify(src));
    assert.equal(formsOf(ptEntry)[0], '', 'pt.po must stay empty for ' + JSON.stringify(src));
    if (src.includes('{')) {
      const vars = { n: 2, total: 5, q: 'Mario', i: 1, score: 85, rating: 'E', name: 'NES', status: 'Не начата', pages: '3 страницы', page: 1, from: 1, to: 2, word: 'Enter', pct: 100, time: '1 ч', date: 'сегодня', keys: 'PgUp / PgDn' };
      const want = expected.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
      assert.equal(facade.t(src, vars), want, 'runtime t ' + JSON.stringify(src));
    } else if (/^\s|\s$/.test(src)) {
      assert.equal(facade.t(src), expected, 'runtime t ' + JSON.stringify(src));
    } else {
      assert.equal(facade.tr(src), expected, 'runtime tr ' + JSON.stringify(src));
    }
  }
  for (const [src, expected] of [
    ['Sound', 'Звук'],
    ['Players', 'Игроки'],
    ['Your copy', 'Ваш экземпляр'],
    ['Find a game', 'Найти игру'],
    ['Add to…', 'Добавить…'],
  ]) {
    assert.equal(facade.tr(src), expected, 'existing UI label ' + JSON.stringify(src));
  }
});

test('remaining Russian plural entries have three PO forms and select correctly', () => {
  const ru = poEntries('ru');
  const pt = poEntries('pt');
  const facade = ruFacade();
  for (const [src, plural, forms] of NEW_OWNER_PLURALS) {
    const entry = ru.get(src);
    assert.ok(entry, 'ru.po missing plural ' + JSON.stringify(src));
    assert.equal(entry.msgid_plural, plural, 'msgid_plural ' + src);
    assert.deepEqual(formsOf(entry), forms, 'ru plural forms ' + src);
    const ptEntry = pt.get(src);
    assert.ok(ptEntry, 'pt.po missing plural parity ' + JSON.stringify(src));
    assert.equal(ptEntry.msgid_plural, plural);
    assert.deepEqual(formsOf(ptEntry), ['', ''], 'pt plural stays empty for ' + src);
    assert.equal(facade.tn(src, plural, 1, { n: 1 }), forms[0].split('{n}').join('1'));
    assert.equal(facade.tn(src, plural, 2, { n: 2 }), forms[1].split('{n}').join('2'));
    assert.equal(facade.tn(src, plural, 5, { n: 5 }), forms[2].split('{n}').join('5'));
  }
  assert.equal(facade.tn('{n} game on your shelves', '{n} games on your shelves', 1, { n: 1 }), '1 игра на ваших полках');
  assert.equal(facade.tn('1–{n} player', '1–{n} players', 2, { n: 2 }), '1–2 игрока');
  assert.equal(facade.tn('{n} page', '{n} pages', 5, { n: 5 }), '5 страниц');
});

test('remaining UI source calls use explicit gettext calls and breadcrumbs translate', () => {
  const find = read('renderer/find.js');
  assert.ok(find.includes('__bsI18n.tn("{n} game on your shelves", "{n} games on your shelves"'));
  assert.ok(find.includes("__bsI18n.t('The first {n} of {total} matches'"));
  assert.ok(find.includes("__bsI18n.t('Nothing called “{q}” on your shelves.'"));
  assert.ok(find.includes("__bsI18n.tn('{n} game', '{n} games'"));
  const app = read('renderer/app.js');
  for (const needle of [
    'function playersText(',
    'function pagesLabel(',
    'function pagePosLabel(',
    '__bsI18n.t("{time} played"',
    '__bsI18n.t("last played {date}"',
    '__bsI18n.t("Details")',
    '__bsI18n.t("Cover · {pages}"',
    '__bsI18n.t("Box size: {pct}%"',
    '__bsI18n.t("Art match: {name}"',
    'data-no-tr',
  ]) assert.ok(app.includes(needle), 'renderer/app.js missing ' + needle);
  const settings = read('renderer/settings.js');
  assert.ok(settings.includes('L.map(part=>__bsI18n.tr(part)).join("  ›  ")'), 'crumbOf must translate segments');
  assert.ok(settings.includes('results?__bsI18n.t("Search"):sub?crumbOf(sub):__bsI18n.tr(s.g)'), 'Settings crumb must translate');
  assert.ok(settings.includes('__bsI18n.tr(s.g||"Settings")'), 'custom page crumb must translate');
  assert.ok(settings.includes('__bsI18n.t("{word} opens one on its own page."'), 'search lead must translate');
});

test('game-title DOM markers and protected template captures keep titles safe while UI labels translate', () => {
  const index = read('renderer/index.html');
  for (const id of ['dTitle', 'dLogo', 'ispSpineText', 'ispTitle', 'bsTitle', 'insTitle', 'achTitle', 'gTitle']) {
    assert.match(index, new RegExp('id="' + id + '"[^>]*data-no-tr|data-no-tr[^>]*id="' + id + '"'), id + ' must be data-no-tr');
  }
  assert.ok(read('renderer/find.js').includes("tt.setAttribute('data-no-tr', '')"), 'Find result title marker');
  assert.ok(read('renderer/app.js').includes('<div class="qm-gt" data-no-tr>'), 'quick menu title marker');
  assert.ok(read('renderer/app.js').includes('setAttribute("data-no-tr","")'), 'dynamic title marker');
  const i18n = read('renderer/i18n.js');
  assert.ok(i18n.includes('function trGroup('), 'template group translator');
  assert.ok(i18n.includes('core.formatLegacyTemplate(out, m, trGroup'), 'recursive fills must protect titles');
  assert.ok(i18n.includes('if (hit === undefined && protectedTexts.has(key)) hit = null;'), 'templates skip protected titles');
  assert.ok(i18n.includes('!protectedTexts.has(normalizeKey(text))'), 'canvas text skips protected titles');

  const catalog = compileCatalog(read('locales/ru.po'), 'ru', {
    legacy: compileRuTemplates(RU, LEGACY.t).concat(compileRuExtraTemplates(EXTRAS)),
  });
  const documentElement = {
    tagName: 'HTML', nodeType: 1, setAttribute() {}, hasAttribute() { return false; },
    getAttribute() { return null; }, addEventListener() {},
  };
  const sandbox = {
    console,
    document: { documentElement, createTreeWalker() { return { nextNode() { return null; } }; }, addEventListener() {} },
    NodeFilter: { SHOW_TEXT: 4, SHOW_ELEMENT: 1 },
    MutationObserver: class { observe() {} disconnect() {} },
    BSI18nCore: core,
    __BS_I18N: { ru: catalog },
    bsLocale: 'ru',
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(i18n, sandbox, { filename: 'renderer/i18n.js' });
  const api = sandbox.window.__bsI18n;
  api.setProtectedTexts(['Sound', 'Sleep', 'Puzzle', 'Game of the Year', 'Half-Life 2: Episode One of Two']);
  assert.equal(api.tr('Sound'), 'Звук', 'exact UI label colliding with a title still translates');
  assert.equal(api.trExact('Sound'), 'Звук');
  assert.equal(api.tr('Puzzle'), 'Головоломка');
  assert.equal(api.tr('Sleep'), 'Сон', 'Sleep UI label');
  assert.equal(api.tr('Half-Life 2: Episode One of Two'), 'Half-Life 2: Episode One of Two');
  assert.equal(api.tr('Uninstall Game of the Year'), 'Удалить Game of the Year');
  assert.equal(api.tr('Uninstall Sound'), 'Удалить Sound');
});

test('inspect Open state uses its own gettext context and follow-up detail labels translate', () => {
  const ruParsed = gettextParser.po.parse(read('locales/ru.po'));
  const ptParsed = gettextParser.po.parse(read('locales/pt.po'));
  assert.equal(ruParsed.translations['inspect-state'].Open.msgstr[0], 'Открыта');
  assert.equal(ptParsed.translations['inspect-state'].Open.msgstr[0], '');
  const facade = ruFacade();
  assert.equal(facade.tp('inspect-state', 'Open'), 'Открыта');
  assert.equal(facade.tp('case-part', 'Back'), 'Задняя');
  const ru = poEntries('ru');
  const pt = poEntries('pt');
  for (const [src, expected] of [
    ['current', 'текущая'],
    ['front', 'лицевая'],
    ['back', 'задняя'],
    ['spine', 'корешок'],
    ['{list} and {last}', '{list} и {last}'],
    ['Plays in {emulator}. Close the emulator to come back here.', 'Запускается в {emulator}. Закройте эмулятор, чтобы вернуться сюда.'],
    ['Plays in {emulator} after the boot {kind}. Close the emulator to come back here.', 'Запускается в {emulator} после загрузочного ролика ({kind}). Закройте эмулятор, чтобы вернуться сюда.'],
    ['Whether the shelf treats this Epic game as installed: as it finds it, installed (Play starts it) or not installed (Play offers to install it)', 'Считает ли полка эту игру Epic установленной: как найдёт, установленной («Играть» запускает её) или неустановленной («Играть» предложит установить).'],
    ["How this game's window is shown: its own way, borderless (no frame, over the whole screen) or windowed (the taskbar stays)", 'Как показывается окно этой игры: как у неё принято, без рамки (на весь экран) или в окне (панель задач остаётся).'],
  ]) {
    assert.equal(formsOf(ru.get(src))[0], expected, 'ru.po ' + JSON.stringify(src));
    assert.equal(formsOf(pt.get(src))[0], '', 'pt.po stays empty for ' + JSON.stringify(src));
  }
  const app = read('renderer/app.js');
  for (const needle of [
    '__bsI18n.tp("inspect-state","Open")',
    '__bsI18n.tp("case-part","Back")',
    '__bsI18n.t("{list} and {last}"',
    '__bsI18n.t("Plays in {emulator}. Close the emulator to come back here."',
  ]) assert.ok(app.includes(needle), 'renderer/app.js missing ' + needle);
});
