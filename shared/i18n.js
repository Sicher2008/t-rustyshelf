// ((T)rustyShelf) main-process gettext facade (M1): loads the compiled catalog
// (shared/i18n-data/<lang>.json; English is the source text) and translates the
// main process through shared/i18n-core.js. tr() keeps the legacy DOM-style
// string lookup over the catalog's exact map (d) and old templates (t) for the
// system dialogs and any string still coming from the old dictionary.
'use strict';
const path = require('path');
const { createI18n, formatLegacyTemplate } = require('./i18n-core.js');

const LANGUAGES = ['en', 'pt', 'ru'];

function normalizeLanguage(language) {
  return LANGUAGES.includes(language) ? language : 'en';
}

function loadDefaultCatalog(language) {
  if (language === 'en') return null;
  try {
    return require(path.join(__dirname, 'i18n-data', language + '.json'));
  } catch (err) {
    return null;
  }
}

function createFacade(loadCatalog) {
  const load = typeof loadCatalog === 'function' ? loadCatalog : loadDefaultCatalog;
  let language = 'en';
  let engine = createI18n(null, 'en');
  let exact = new Map();
  let templates = [];

  function fill(out, m) {
    return formatLegacyTemplate(out, m, tr, (forms, n) =>
      engine && typeof engine.pickPlural === 'function' ? engine.pickPlural(forms, n) : forms[forms.length - 1]);
  }

  function tr(text) {
    if (typeof text !== 'string' || !text) return text;
    const lines = text.split('\n');
    if (lines.length > 1) return lines.map(tr).join('\n');
    const key = text.replace(/\s+/g, ' ').trim();
    if (!key) return text;
    let hit = exact.get(key);
    if (hit === undefined) {
      for (const t of templates) {
        if (key.includes(t.lit)) {
          const m = t.re.exec(key);
          if (m) { hit = fill(t.out, m); break; }
        }
      }
    }
    return hit === undefined ? text : hit;
  }

  function setLanguage(next) {
    language = normalizeLanguage(next);
    let catalog = null;
    try { catalog = load(language); } catch (err) { catalog = null; }
    engine = createI18n(catalog || null, language);
    const d = catalog && catalog.d && typeof catalog.d === 'object' ? catalog.d : null;
    exact = new Map(d ? Object.entries(d) : []);
    const t = catalog && Array.isArray(catalog.t) ? catalog.t : [];
    templates = [];
    for (const entry of t) {
      if (!Array.isArray(entry) || typeof entry[0] !== 'string' || !Array.isArray(entry[1])) continue;
      templates.push({
        re: new RegExp('^' + entry[0] + '$'),
        out: entry[1],
        lit: typeof entry[2] === 'string' ? entry[2] : '',
      });
    }
    return language;
  }

  return {
    init: setLanguage,
    setLanguage,
    t(msgid, vars) { return engine.t(msgid, vars); },
    tp(ctx, msgid, vars) { return engine.tp(ctx, msgid, vars); },
    tn(msgid, msgidPlural, n, vars) { return engine.tn(msgid, msgidPlural, n, vars); },
    tnp(ctx, msgid, msgidPlural, n, vars) { return engine.tnp(ctx, msgid, msgidPlural, n, vars); },
    tr,
    getLanguage() { return language; },
  };
}

const facade = createFacade(loadDefaultCatalog);
facade.createFacade = createFacade;

module.exports = facade;
