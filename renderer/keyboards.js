// (T)rustyShelf keyboard layouts: data for Settings' on-screen keyboard and the controller grid in Find.
// One layout per language (id, label, short label, the normal/shift/symbols key rows, and the 8-column grid rows
// Find draws for a controller). The English entries are the old fixed keyboards. A language's layouts are its own
// layout plus English as the fallback; register(language, layout) adds another language at runtime.
// Works in the renderer (window.BSKeyboards) and as a CommonJS module for the Node tests.
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.BSKeyboards = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // English's symbols row is shared by the other layouts (punctuation is the same on all of them).
  var EN_SYMBOLS = [
    ['!', '@', '#', '$', '%', '^', '&', '*', '(', ')'],
    ['\\', '/', ':', ';', '_', '=', '+', '{', '}', '~'],
    ['[', ']', '<', '>', '|', '?', ',', '`', "'", '"'],
    ['€', '£', '¥', '§', '°', '·', '…', '-', '.', '⌫']
  ];

  var LAYOUTS = {
    en: {
      id: 'en',
      label: 'English',
      short: 'ENG',
      layers: {
        normal: [
          ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
          ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
          ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', "'"],
          ['z', 'x', 'c', 'v', 'b', 'n', 'm', '-', '.', '⌫']
        ],
        shift: [
          ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
          ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
          ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', '"'],
          ['Z', 'X', 'C', 'V', 'B', 'N', 'M', '_', ':', '⌫']
        ],
        symbols: EN_SYMBOLS
      },
      grid: {
        cols: 8,
        rows: [
          ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'],
          ['I', 'J', 'K', 'L', 'M', 'N', 'O', 'P'],
          ['Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X'],
          ['Y', 'Z', '0', '1', '2', '3', '4', '5'],
          ['6', '7', '8', '9', 'space', 'space', 'back', 'clear']
        ]
      }
    },

    pt: {
      id: 'pt',
      label: 'Português',
      short: 'PT',
      layers: {
        normal: [
          ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
          ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
          ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', 'ç'],
          ['z', 'x', 'c', 'v', 'b', 'n', 'm', 'ã', 'õ', 'á'],
          ['é', 'í', 'ó', 'ú', 'â', 'ê', 'ô', 'à', 'ü', '⌫']
        ],
        shift: [
          ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
          ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
          ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', 'Ç'],
          ['Z', 'X', 'C', 'V', 'B', 'N', 'M', 'Ã', 'Õ', 'Á'],
          ['É', 'Í', 'Ó', 'Ú', 'Â', 'Ê', 'Ô', 'À', 'Ü', '⌫']
        ],
        symbols: EN_SYMBOLS
      },
      grid: {
        cols: 8,
        rows: [
          ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'],
          ['I', 'J', 'K', 'L', 'M', 'N', 'O', 'P'],
          ['Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X'],
          ['Y', 'Z', 'Ç', 'Á', 'À', 'Â', 'Ã', 'É'],
          ['Ê', 'Í', 'Ó', 'Ô', 'Õ', 'Ú', '0', '1'],
          ['2', '3', '4', '5', '6', '7', '8', '9'],
          ['space', 'space', 'back', 'clear']
        ]
      }
    },

    ru: {
      id: 'ru',
      label: 'Русский',
      short: 'РУС',
      layers: {
        normal: [
          ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
          ['й', 'ц', 'у', 'к', 'е', 'н', 'г', 'ш', 'щ', 'з', 'х', 'ъ'],
          ['ф', 'ы', 'в', 'а', 'п', 'р', 'о', 'л', 'д', 'ж', 'э'],
          ['я', 'ч', 'с', 'м', 'и', 'т', 'ь', 'б', 'ю', 'ё', '⌫']
        ],
        shift: [
          ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
          ['Й', 'Ц', 'У', 'К', 'Е', 'Н', 'Г', 'Ш', 'Щ', 'З', 'Х', 'Ъ'],
          ['Ф', 'Ы', 'В', 'А', 'П', 'Р', 'О', 'Л', 'Д', 'Ж', 'Э'],
          ['Я', 'Ч', 'С', 'М', 'И', 'Т', 'Ь', 'Б', 'Ю', 'Ё', '⌫']
        ],
        symbols: EN_SYMBOLS
      },
      grid: {
        cols: 8,
        rows: [
          ['А', 'Б', 'В', 'Г', 'Д', 'Е', 'Ё', 'Ж'],
          ['З', 'И', 'Й', 'К', 'Л', 'М', 'Н', 'О'],
          ['П', 'Р', 'С', 'Т', 'У', 'Ф', 'Х', 'Ц'],
          ['Ч', 'Ш', 'Щ', 'Ъ', 'Ы', 'Ь', 'Э', 'Ю'],
          ['Я', '0', '1', '2', '3', '4', '5', '6'],
          ['7', '8', '9', 'space', 'space', 'back', 'clear']
        ]
      }
    }
  };

  // The layouts currently registered, by language code.
  var layouts = {};
  Object.keys(LAYOUTS).forEach(function (code) { layouts[code] = LAYOUTS[code]; });

  function lookup(language) {
    if (typeof language !== 'string' || !language) return null;
    var key = language.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(layouts, key)) return layouts[key];
    var base = key.split('-')[0];
    if (Object.prototype.hasOwnProperty.call(layouts, base)) return layouts[base];
    return null;
  }

  // The language the interface is showing: the live i18n bridge first, then the boot locale.
  function currentLanguage() {
    var g = typeof globalThis !== 'undefined' ? globalThis : {};
    var i18n = g.__bsI18n;
    var language = '';
    if (i18n) {
      if (typeof i18n.language === 'string') language = i18n.language;
      else if (typeof i18n.getLanguage === 'function') language = i18n.getLanguage();
    }
    if (!language && typeof g.bsLocale === 'string') language = g.bsLocale;
    return language || 'en';
  }

  // The language's own layout first, English after it as the fallback. English has only itself; an unknown
  // language has only English. With no argument the current interface language is used.
  function layoutsFor(language) {
    if (language === undefined || language === null || language === '') language = currentLanguage();
    var own = lookup(language);
    var en = layouts.en || null;
    if (!own) return en ? [en] : [];
    if (own === en) return [own];
    return en ? [own, en] : [own];
  }

  // Add or replace a language's layout at runtime. The layout is {id, label, short, layers:{normal,shift,symbols},
  // grid:{cols,rows}}; a missing id becomes the language code.
  function register(language, layout) {
    if (typeof language !== 'string' || !language.trim()) throw new TypeError('BSKeyboards.register: language must be a non-empty string');
    if (!layout || typeof layout !== 'object') throw new TypeError('BSKeyboards.register: layout must be an object');
    if (!layout.layers || typeof layout.layers !== 'object') throw new TypeError('BSKeyboards.register: layout.layers is required');
    var stored = layout.id ? layout : Object.assign({ id: language.trim().toLowerCase() }, layout);
    layouts[language.trim().toLowerCase()] = stored;
    return stored;
  }

  // Cycle to the next available layout for a language (own layout -> English -> own layout). Returns a layout.
  function next(language, currentId) {
    var list = layoutsFor(language);
    if (list.length < 2) return list[0] || null;
    var i = -1;
    for (var k = 0; k < list.length; k++) if (list[k].id === currentId) { i = k; break; }
    return list[(i + 1) % list.length];
  }

  return {
    layouts: layouts,
    register: register,
    layoutsFor: layoutsFor,
    available: layoutsFor,
    primary: function (language) { return layoutsFor(language)[0] || null; },
    next: next,
    nextLayout: next,
    currentLanguage: currentLanguage
  };
});
