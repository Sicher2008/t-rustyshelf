import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import gettextParser from 'gettext-parser';

import { compileRuTemplates, compileRuExtraTemplates } from '../../scripts/i18n/import-legacy.mjs';
import { compileCatalog } from '../../scripts/i18n/build.mjs';

const require = createRequire(import.meta.url);
const { createFacade } = require('../../shared/i18n.js');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const LEGACY = JSON.parse(fs.readFileSync(path.join(ROOT, 'shared', 'i18n-pt.json'), 'utf8'));
const RU = JSON.parse(fs.readFileSync(path.join(ROOT, 'locales', 'ru-templates.json'), 'utf8'));
const EXTRAS = JSON.parse(fs.readFileSync(path.join(ROOT, 'locales', 'ru-extra-templates.json'), 'utf8'));

const NEW_EXACT = [
  {
    "src": "Needs attention",
    "ru": "Требуется внимание"
  },
  {
    "src": "Console box art",
    "ru": "Обложка консоли"
  },
  {
    "src": "Box color per console",
    "ru": "Цвет коробки по консолям"
  },
  {
    "src": "Show the tour",
    "ru": "Показать тур"
  },
  {
    "src": "Show game sizes",
    "ru": "Показать размеры игр"
  },
  {
    "src": "Show games that aren't on this device",
    "ru": "Показать игры, которых нет на этом устройстве"
  },
  {
    "src": "Sound per console",
    "ru": "Звук по консолям"
  },
  {
    "src": "Previews by console",
    "ru": "Превью по консолям"
  },
  {
    "src": "Find emulators in a folder",
    "ru": "Найти эмуляторы в папке"
  },
  {
    "src": "Remove an emulator",
    "ru": "Удалить эмулятор"
  },
  {
    "src": "Remove game",
    "ru": "Удалить игру"
  },
  {
    "src": "Your settings",
    "ru": "Ваши настройки"
  },
  {
    "src": "Standalone games",
    "ru": "Автономные игры"
  },
  {
    "src": "Delete this shelf",
    "ru": "Удалить эту полку"
  },
  {
    "src": "Show what I'm playing on Discord",
    "ru": "Показывать, во что я играю, в Discord"
  },
  {
    "src": "Save the current look",
    "ru": "Сохранить текущий вид"
  },
  {
    "src": "Set up all",
    "ru": "Настроить всё"
  },
  {
    "src": "Get box art",
    "ru": "Получить обложки"
  },
  {
    "src": "Download what's still missing: covers, backs, spines and discs. It keeps going while you look at other pages.",
    "ru": "Скачать то, чего ещё нет: обложки, задние обложки, корешки и диски. Загрузка продолжится, пока вы просматриваете другие страницы."
  },
  {
    "src": "Get all missing art",
    "ru": "Скачать все недостающие обложки"
  },
  {
    "src": "Get legendary",
    "ru": "Получить Legendary"
  },
  {
    "src": "Other PC games",
    "ru": "Другие игры для ПК"
  },
  {
    "src": "Scan a folder of games",
    "ru": "Сканировать папку с играми"
  },
  {
    "src": "Show installed HoYoPlay games",
    "ru": "Показывать установленные игры HoYoPlay"
  },
  {
    "src": "Show Quiver Launcher's games",
    "ru": "Показывать игры Quiver Launcher"
  },
  {
    "src": "Show Epic Games",
    "ru": "Показывать Epic Games"
  },
  {
    "src": "Decomps, recomps, ports, any program",
    "ru": "Декомпиляции, рекомпиляции, порты и любые программы"
  },
  {
    "src": "Found games to tick, or one program",
    "ru": "Найденные игры для выбора или одна программа"
  },
  {
    "src": "Playnite, decomps, ports → Custom games",
    "ru": "Playnite, декомпиляции, порты → Свои игры"
  },
  {
    "src": "every console's games with that genre, on one shelf",
    "ru": "игры всех консолей этого жанра на одной полке"
  },
  {
    "src": "The games you played last, newest first. It shows after Home.",
    "ru": "Игры, в которые вы играли последними, сначала новые. Показывается после «Главной»."
  },
  {
    "src": "The games you played longest, most first. It shows after Home.",
    "ru": "Игры, в которые вы играли дольше всего, сначала самые долгие. Показывается после «Главной»."
  },
  {
    "src": "Every game whose Status is Playing. It shows after Home.",
    "ru": "Все игры со статусом «Играю». Показывается после «Главной»."
  },
  {
    "src": "Every game whose Status is Finished. It shows after Home.",
    "ru": "Все игры со статусом «Готово». Показывается после «Главной»."
  },
  {
    "src": "Games you haven't started yet, A to Z. It shows after Home.",
    "ru": "Игры, которые вы ещё не запускали, по алфавиту. Показывается после «Главной»."
  },
  {
    "src": "A shelf for each genre with 4 games or more. It shows after Home.",
    "ru": "Полка для каждого жанра с 4 играми и более. Показывается после «Главной»."
  },
  {
    "src": "Paste the id here",
    "ru": "Вставьте ID сюда"
  },
  {
    "src": "Find covers in Art Studio, console by console",
    "ru": "Найти обложки в «Арт-студии», по консолям"
  },
  {
    "src": "Its sign-in or key needs another look",
    "ru": "Нужно проверить вход или ключ"
  },
  {
    "src": "1. Open Twitch's developer console",
    "ru": "1. Откройте консоль разработчика Twitch"
  },
  {
    "src": "Appearance",
    "ru": "Внешний вид"
  },
  {
    "src": "Get your free key",
    "ru": "Получить бесплатный ключ"
  },
  {
    "src": "Linux games",
    "ru": "Игры для Linux"
  },
  {
    "src": "Retro TV look",
    "ru": "Вид ретро-ТВ"
  },
  {
    "src": "Search PC games",
    "ru": "Поиск игр для ПК"
  },
  {
    "src": "Search games",
    "ru": "Поиск игр"
  },
  {
    "src": "Your progress in TrustyShelf (optional)",
    "ru": "Ваш прогресс в TrustyShelf (необязательно)"
  },
  {
    "src": "Show removed emulators ({n})",
    "ru": "Показать удалённые эмуляторы ({n})"
  },
  {
    "src": "{n} found · Proton runs through umu-run",
    "ru": "Найдено: {n} · Proton запускается через umu-run"
  },
  {
    "src": "{n} found · umu-run not found: Proton runs on its own",
    "ru": "Найдено: {n} · umu-run не найден: Proton запускается самостоятельно"
  },
  {
    "src": "Opens the shelf when you sign in to your desktop (on a Steam Deck: Desktop Mode; in Game Mode start it from your Library).",
    "ru": "Открывает полку при входе в систему (на Steam Deck: в режиме рабочего стола; в игровом режиме запускайте её из библиотеки)."
  },
  {
    "src": "RetroArch, Dolphin, DuckStation, PCSX2 and PPSSPP",
    "ru": "RetroArch, Dolphin, DuckStation, PCSX2 и PPSSPP"
  },
  {
    "src": "Nothing hidden",
    "ru": "Ничего не скрыто"
  }
];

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
      out.set(msgid, Array.isArray(entry.msgstr) ? entry.msgstr.join('') : (entry.msgstr || ''));
    }
  }
  return out;
}

function ruFacade() {
  const allTemplates = compileRuTemplates(RU, LEGACY.t).concat(compileRuExtraTemplates(EXTRAS));
  const catalog = compileCatalog(
    fs.readFileSync(path.join(ROOT, 'locales', 'ru.po'), 'utf8'),
    'ru',
    { legacy: allTemplates },
  );
  const facade = createFacade(() => catalog);
  facade.init('ru');
  return facade;
}

test('fix-round exact entries exist in ru.po, stay empty in pt.po and render in ru', () => {
  assert.ok(NEW_EXACT.length > 0);
  const ru = poEntries('ru.po');
  const pt = poEntries('pt.po');
  const facade = ruFacade();
  for (const { src, ru: expected } of NEW_EXACT) {
    assert.equal(ru.get(src), expected, 'ru.po ' + JSON.stringify(src));
    assert.equal(pt.get(src), '', 'pt.po must stay empty for ' + JSON.stringify(src));
    if (src.includes('{n}')) {
      const got = facade.t(src, { n: 2 });
      assert.equal(got, expected.split('{n}').join('2'), 'runtime ' + src);
    } else {
      assert.equal(facade.tr(src), expected, 'runtime ' + src);
    }
  }
});

test('fix-round extra templates translate composed Settings strings at runtime', () => {
  const facade = ruFacade();
  const expected = [
    ['NES has no emulator', 'У NES нет эмулятора'],
    ['NES has no games folder', 'У NES нет папки с играми'],
    ['1 game has no cover', '1 игра без обложки'],
    ['2 games have no cover', '2 игры без обложки'],
    ['5 games have no cover', '5 игр без обложки'],
    ['NES: Dolphin needs a BIOS', 'NES: Dolphin нужен BIOS'],
    ['NES: its emulator needs a BIOS', 'NES: его эмулятору нужен BIOS'],
    ["1 emulator isn't set up for your controller", '1 эмулятор не настроен для вашего контроллера'],
    ["2 emulators aren't set up for your controller", '2 эмулятора не настроены для вашего контроллера'],
    ['Dolphin: achievements pop-ups are off', 'Dolphin: достижения открываются, но всплывающие окна отключены'],
    ["Dolphin: achievements won't unlock", 'Dolphin: достижения не открываются'],
    ["2 emulators aren't ready for achievements", '2 эмулятора не готовы к достижениям'],
    ['129 of 129', '129 из 129'],
    ['8 changes', '8 изменений'],
    ['1 changes', '1 изменение'],
    ['3 found to tick', 'Найдено для выбора: 3'],
    ['1 console with their own', '1 консоль со своим звуком'],
    ['2 consoles with their own', '2 консоли со своим звуком'],
    ['1 not set up yet', 'Не настроено: 1'],
    ['2 of 2 set up', 'Настроено: 2 из 2'],
    ['Move up Mario', 'Переместить выше Mario'],
    ['Uninstall Mario', 'Удалить Mario'],
    ['Update Look 1', 'Обновить Look 1'],
    ['Spectrum · Enter to choose a theme', 'Спектр · Enter — выбрать тему'],
    ['Spectrum · A to choose a theme', 'Спектр · A — выбрать тему'],
    ["Spectrum · Enter or Esc when you're done", 'Спектр · Enter или Esc — готово'],
    ["Spectrum · A or B when you're done", 'Спектр · A или B — готово'],
    ['— 1600×900 (main)', '— 1600×900 (основной)'],
  ];
  for (const [src, want] of expected) {
    assert.equal(facade.tr(src), want, src);
  }
});

test('old partial templates no longer leak into Settings labels', () => {
  const facade = ruFacade();
  const expected = [
    ['Needs attention', 'Требуется внимание'],
    ['Sound per console', 'Звук по консолям'],
    ['Console box art', 'Обложка консоли'],
    ['Previews by console', 'Превью по консолям'],
    ['Your settings', 'Ваши настройки'],
    ['Set up all', 'Настроить всё'],
    ['Get box art', 'Получить обложки'],
    ['Get all missing art', 'Скачать все недостающие обложки'],
    ['Show the tour', 'Показать тур'],
    ['Show game sizes', 'Показать размеры игр'],
    ['Find emulators in a folder', 'Найти эмуляторы в папке'],
    ['Show installed HoYoPlay games', 'Показывать установленные игры HoYoPlay'],
    ['Show Quiver Launcher\'s games', 'Показывать игры Quiver Launcher'],
    ['Scan a folder of games', 'Сканировать папку с играми'],
    ['Other PC games', 'Другие игры для ПК'],
    ['Box color per console', 'Цвет коробки по консолям'],
    ['Delete this shelf', 'Удалить эту полку'],
    ['Standalone games', 'Автономные игры'],
    ['Remove an emulator', 'Удалить эмулятор'],
    ['Remove game', 'Удалить игру'],
    ['Save the current look', 'Сохранить текущий вид'],
    ["Show what I'm playing on Discord", 'Показывать, во что я играю, в Discord'],
    ["Show games that aren't on this device", 'Показать игры, которых нет на этом устройстве'],
  ];
  for (const [src, want] of expected) {
    assert.equal(facade.tr(src), want, src);
  }
});

test('Settings source uses explicit translation for composed summaries and counts', () => {
  const source = fs.readFileSync(path.join(ROOT, 'renderer', 'settings.js'), 'utf8');
  assert.ok(source.includes('map(r=>uiTxt(r.label||""))'), 'More options summary must translate row labels');
  assert.ok(!source.includes('map(r=>r.label||"").filter(Boolean).slice(0,4)'), 'raw English summary labels remain');
  assert.ok(source.includes('__bsI18n.t("Show removed emulators ({n})",{n:hiddenN})'), 'removed-emulators label must be explicit t');
  assert.ok(source.includes('__bsI18n.t("{n} found · Proton runs through umu-run",{n:L.runners.length})'));
  assert.ok(source.includes('__bsI18n.t("{n} found · umu-run not found: Proton runs on its own",{n:L.runners.length})'));
  assert.ok(source.includes('__bsI18n.tn("{n} change", "{n} changes", n, {n})'));
});
