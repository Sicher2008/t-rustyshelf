(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.BSI18nCore = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  var CONTEXT_SEP = '\u0004';
  var INTERPOLATE_RE = /\{(\w+)\}/g;

  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  function makePluralRules(language) {
    try {
      if (typeof Intl !== 'undefined' && typeof Intl.PluralRules === 'function') {
        return new Intl.PluralRules(language);
      }
    } catch (err) {
      // Unsupported/invalid locale: fall through to the null fallback.
    }
    return null;
  }

  function interpolate(text, vars) {
    if (typeof text !== 'string') return text;
    if (!vars || typeof vars !== 'object') return text;
    return text.replace(INTERPOLATE_RE, function (match, name) {
      if (!hasOwn(vars, name)) return match;
      var value = vars[name];
      if (value === undefined || value === null) return match;
      return String(value);
    });
  }

  function legacyPluralCount(value) {
    var text = value === undefined || value === null ? '' : String(value);
    var digits = text.replace(/[^0-9]/g, '');
    if (!digits) return 0;
    var n = Number(digits);
    return isFinite(n) ? n : 0;
  }

  // Shared formatter for the legacy t templates (renderer and main process). Two-form
  // pieces keep the old a/b suffix logic for pt/en; pieces with 3+ forms (ru) select
  // through Intl.PluralRules + the catalog pluralMap using the numeric value of group g.
  function formatLegacyTemplate(out, match, translate, pickPlural) {
    var s = '';
    for (var i = 0; i < out.length; i++) {
      var p = out[i];
      if (typeof p === 'string') {
        s += p;
        continue;
      }
      if (!p || typeof p !== 'object') continue;
      var v = match[p.g + 1];
      if (v === undefined) v = '';
      if (p.o) {
        if (p.o.length > 2) {
          var n = legacyPluralCount(v);
          var chosen = typeof pickPlural === 'function' ? pickPlural(p.o, n) : p.o[p.o.length - 1];
          if (chosen !== undefined && chosen !== null) s += chosen;
        } else {
          s += p.o[v === p.a ? 0 : v === p.b ? 1 : (v === '' || v === '1' ? 0 : 1)];
        }
      } else {
        s += translate(v);
      }
    }
    return s;
  }

  function createI18n(catalog, language) {
    var cat = catalog || {};
    var lang = language || cat.language || 'en';
    var messages = cat.messages || {};
    var pluralMap = cat.pluralMap || {};
    var rules = makePluralRules(lang);
    var sourceRules = makePluralRules('en');

    function messageKey(context, msgid) {
      if (typeof context === 'string' && context.length > 0) {
        return context + CONTEXT_SEP + msgid;
      }
      return msgid;
    }

    function lookup(context, msgid) {
      var key = messageKey(context, msgid);
      if (hasOwn(messages, key)) return messages[key];
      return undefined;
    }

    function englishPlural(msgid, msgidPlural, n) {
      if (msgidPlural === undefined || msgidPlural === null) return msgid;
      var isOne = sourceRules ? sourceRules.select(n) === 'one' : n === 1;
      return isOne ? msgid : msgidPlural;
    }

    function pickPluralForm(forms, n) {
      var category;
      if (rules) {
        category = rules.select(n);
      } else {
        category = n === 1 ? 'one' : 'other';
      }
      var index;
      if (hasOwn(pluralMap, category)) {
        index = Number(pluralMap[category]);
        if (!isFinite(index) || index < 0) index = forms.length - 1;
      } else {
        index = forms.length - 1;
      }
      if (index >= forms.length) index = forms.length - 1;
      return forms[index];
    }

    function renderPlural(context, msgid, msgidPlural, n, vars) {
      var entry = lookup(context, msgid);
      var chosen;
      if (Array.isArray(entry) && entry.length > 0) {
        chosen = pickPluralForm(entry, n);
      } else if (typeof entry === 'string') {
        chosen = entry;
      }
      if (typeof chosen !== 'string' || chosen === '') {
        chosen = englishPlural(msgid, msgidPlural, n);
      }
      return interpolate(chosen, vars);
    }

    function renderText(context, msgid, vars) {
      var entry = lookup(context, msgid);
      var text = entry;
      if (Array.isArray(entry)) text = entry[0];
      if (typeof text !== 'string' || text === '') text = msgid;
      return interpolate(text, vars);
    }

    function t(msgid, vars) {
      return renderText(null, msgid, vars);
    }

    function tp(context, msgid, vars) {
      return renderText(context, msgid, vars);
    }

    function tn(msgid, msgidPlural, n, vars) {
      return renderPlural(null, msgid, msgidPlural, n, vars);
    }

    function tnp(context, msgid, msgidPlural, n, vars) {
      return renderPlural(context, msgid, msgidPlural, n, vars);
    }

    return {
      t: t,
      tp: tp,
      tn: tn,
      tnp: tnp,
      pickPlural: pickPluralForm,
      language: lang,
    };
  }

  return { createI18n: createI18n, formatLegacyTemplate: formatLegacyTemplate };
});
