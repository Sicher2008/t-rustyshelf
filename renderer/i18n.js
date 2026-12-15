// Based on Boxshelf by sassiestrhihno (https://github.com/sassiestrhihno/boxshelf-source, GPL-3.0). Written by Thanks2111
// (https://github.com/Thanks2111) in their Boxshelf fork (branch portugues): the Brazilian Portuguese interface. Brought into
// (T)rustyShelf as a language you choose (Settings → Display → Language), English by default.
// ((T)rustyShelf) gettext bridge: the language comes from main (window.bsLocale = en/pt/ru, set by preload.js through
// sync IPC), the compiled catalog from window.__BS_I18N[lang] (scripts/i18n/build.mjs from locales/*.po). Runtime calls
// (t/tp/tn/tnp/tr) go through shared/i18n-core.js and the current catalog; window.__bsI18n.setLanguage(lang) switches
// the language live (no reload), rebuilding the catalog and re-translating/restoring the DOM from tracked source text.
// The DOM scanner is the transitional bridge for static markup and the legacy templates (catalog.d = exact
// dictionary, catalog.t = full-string templates; pt also uses partial pieces/fragments, ru does not). English has
// no catalog: translation is a no-op, but the observer/wrappers and
// the API stay installed so switching to another language and back restores every tracked node.
(function () {
  'use strict';
  if (window.__bsI18n) return;

  var KNOWN = { en: true, pt: true, ru: true };
  var core = window.BSI18nCore;

  function normalize(lang) {
    return typeof lang === 'string' && KNOWN[lang] ? lang : 'en';
  }
  function fallbackInterpolate(text, vars) {
    if (typeof text !== 'string' || !vars) return text;
    return text.replace(/\{(\w+)\}/g, function (match, name) {
      if (!Object.prototype.hasOwnProperty.call(vars, name)) return match;
      var value = vars[name];
      if (value === undefined || value === null) return match;
      return String(value);
    });
  }
  function fallbackPlural(msgid, msgidPlural, n, vars) {
    if (msgidPlural === undefined || msgidPlural === null) return fallbackInterpolate(msgid, vars);
    return fallbackInterpolate(n === 1 ? msgid : msgidPlural, vars);
  }
  function fallbackPickPlural(lang, pluralMap, forms, n) {
    if (!forms || !forms.length) return '';
    var map = pluralMap && typeof pluralMap === 'object' ? pluralMap :
      (lang === 'ru' ? { one: 0, few: 1, many: 2, other: 2 } :
        (lang === 'pt' ? { one: 0, many: 1, other: 1 } : { one: 0, other: 1 }));
    var category = 'other';
    try {
      if (typeof Intl !== 'undefined' && typeof Intl.PluralRules === 'function') {
        category = new Intl.PluralRules(lang === 'pt' ? 'pt-BR' : lang).select(n);
      }
    } catch (e) { /* keep other */ }
    var index = Object.prototype.hasOwnProperty.call(map, category) ? Number(map[category]) : forms.length - 1;
    if (!isFinite(index) || index < 0 || index >= forms.length) index = forms.length - 1;
    return forms[index];
  }
  function fallbackEngine(lang, pluralMap) {
    return {
      t: function (msgid, vars) { return fallbackInterpolate(msgid, vars); },
      tp: function (context, msgid, vars) { return fallbackInterpolate(msgid, vars); },
      tn: function (msgid, msgidPlural, n, vars) { return fallbackPlural(msgid, msgidPlural, n, vars); },
      tnp: function (context, msgid, msgidPlural, n, vars) { return fallbackPlural(msgid, msgidPlural, n, vars); },
      pickPlural: function (forms, n) { return fallbackPickPlural(lang, pluralMap, forms, n); },
      language: lang
    };
  }

  var LANG = normalize(window.bsLocale);
  var engine = fallbackEngine(LANG);
  var exact = new Map();
  var lower = new Map();
  var done = new Set();
  var tpls = [];
  var frags = [];
  var memo = new Map();
  var exactMemo = new Map();
  var protectedTexts = new Set();
  var hasDictionary = false;
  var isPt = false;
  var fullOnly = false;
  var htmlLang = LANG === 'en' ? 'en' : LANG;

  // Source tracking: the app always writes English source strings (or already-translated strings from t() for the
  // current language, which are left as they are). For every text node, translated attribute and button input value
  // we remember the original source and the last output we wrote. When the app replaces the value with something
  // else, that becomes the new source; when the language changes, the source is translated again or restored (en).
  var textSrc = new WeakMap();
  var textOut = new WeakMap();
  var attrSrc = new WeakMap();
  var inputSrc = new WeakMap();
  var inputOut = new WeakMap();
  var bridgeStarted = false;

  function rebuild(next) {
    LANG = next;
    var data = LANG === 'en' ? null : (window.__BS_I18N && window.__BS_I18N[LANG] ? window.__BS_I18N[LANG] : null);
    if (core && typeof core.createI18n === 'function') engine = core.createI18n(data, LANG);
    else engine = fallbackEngine(LANG, data && data.pluralMap);
    exact = new Map();
    lower = new Map();
    done = new Set();
    tpls = [];
    frags = [];
    memo = new Map();
    exactMemo = new Map();
    isPt = LANG === 'pt';
    fullOnly = LANG === 'ru';
    if (LANG !== 'en' && data) {
      var d = data.d && typeof data.d === 'object' ? data.d : {};
      Object.keys(d).forEach(function (k) { exact.set(k, d[k]); });
      exact.forEach(function (v, k) { var l = k.toLowerCase(); if (!lower.has(l)) lower.set(l, v); });
      exact.forEach(function (v) { done.add(v); });
      // Full-string legacy templates are active for pt and ru. ru (fullOnly) skips the
      // partial piece/fragment layer below so it cannot rewrite library titles or substrings.
      if (Array.isArray(data.t)) {
        data.t.forEach(function (t) {
          if (!Array.isArray(t) || typeof t[0] !== 'string' || !Array.isArray(t[1])) return;
          var lit = typeof t[2] === 'string' ? t[2] : '';
          tpls.push({ full: new RegExp('^' + t[0] + '$'), fullI: new RegExp('^' + t[0] + '$', 'i'), litL: lit.toLowerCase(), part: fullOnly ? null : new RegExp(t[0], 'g'), out: t[1], lit: lit });
        });
      }
      // Fixed pieces of two words or more, for strings assembled from several fragments (pt only).
      if (!fullOnly) {
        exact.forEach(function (v, k) { if (k.length >= 8 && /\s/.test(k) && /[A-Za-z]{3}/.test(k)) frags.push([k, v]); });
        frags.sort(function (a, b) { return b[0].length - a[0].length; });
      }
    }
    hasDictionary = exact.size > 0 || tpls.length > 0;
    htmlLang = (data && data.htmlLang) || (LANG === 'en' ? 'en' : LANG);
    if (document.documentElement) document.documentElement.setAttribute('lang', htmlLang);
  }

  function fill(out, m) {
    if (core && typeof core.formatLegacyTemplate === 'function') {
      return core.formatLegacyTemplate(out, m, trGroup, function (forms, n) {
        return engine && typeof engine.pickPlural === 'function' ? engine.pickPlural(forms, n) : forms[forms.length - 1];
      });
    }
    // Same legacy pieces when shared/i18n-core.js is unavailable (the app always loads it first).
    var s = '';
    for (var i = 0; i < out.length; i++) {
      var p = out[i];
      if (typeof p === 'string') { s += p; continue; }
      var v = m[p.g + 1];
      if (v === undefined) v = '';
      if (p.o) {
        if (p.o.length > 2) {
          var digits = String(v).replace(/[^0-9]/g, '');
          var n = digits ? Number(digits) : 0;
          var picked = engine && typeof engine.pickPlural === 'function' ? engine.pickPlural(p.o, n) : p.o[p.o.length - 1];
          if (picked !== undefined && picked !== null) s += picked;
        } else {
          var one = v === p.a ? 0 : v === p.b ? 1 : (v === '' || v === '1' ? 0 : 1);
          s += p.o[one];
        }
      } else s += trGroup(v);
    }
    return s;
  }

  function normalizeKey(text) {
    return text.replace(/\s+/g, ' ').trim();
  }
  function normalizeProtected(value) {
    return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  }
  function addProtectedTitles(list) {
    if (!Array.isArray(list)) return;
    for (var i = 0; i < list.length; i++) {
      var key = normalizeProtected(list[i]);
      if (key) protectedTexts.add(key);
    }
  }
  function setProtectedTexts(list) {
    protectedTexts = new Set();
    addProtectedTitles(list);
  }

  // Exact PO lookup only (no legacy templates, pieces or fragments). Exposed as trExact.
  function trExact(text) {
    if (!text || typeof text !== 'string' || !hasDictionary) return text;
    var key = normalizeKey(text);
    if (!key || !/[A-Za-z]/.test(key)) return text;
    if (done.has(key)) return text;
    var hit = exactMemo.get(key);
    if (hit === undefined) {
      hit = exact.get(key);
      if (hit === undefined && key === key.toUpperCase() && /[A-Z]{3}/.test(key)) hit = caps(key, true);
      if (hit === undefined) hit = null;
      if (exactMemo.size > 20000) exactMemo.clear();
      exactMemo.set(key, hit);
      if (hit !== null) done.add(hit);
    }
    if (hit === null) return text;
    var lead = /^\s*/.exec(text)[0], tail = /\s*$/.exec(text)[0];
    return lead + hit + tail;
  }

  // Translates a captured template group: game titles stay untouched even when a legacy
  // template's wildcard captures one (exact PO lookups for UI labels are handled in tr()).
  function trGroup(text) {
    if (!text || typeof text !== 'string' || !hasDictionary) return text;
    var key = normalizeKey(text);
    if (!key || !/[A-Za-z]/.test(key) || protectedTexts.has(key)) return text;
    return tr(text);
  }

  function tr(text) {
    if (!text || typeof text !== 'string' || !hasDictionary) return text;
    var key = normalizeKey(text);
    if (!key || !/[A-Za-z]/.test(key) || done.has(key)) return text;
    var hit = memo.get(key);
    if (hit === undefined) {
      hit = exact.get(key);
      if (hit === undefined && protectedTexts.has(key)) hit = null;
      if (hit === undefined) {
        var best = null, bestLen = -1;
        for (var i = 0; i < tpls.length; i++) {
          var t = tpls[i];
          if (key.indexOf(t.lit) < 0) continue;
          var m = t.full.exec(key);
          if (!m) continue;
          if (!fullOnly) { hit = fill(t.out, m); break; }
          // ru: prefer the most specific full-string match (longest literal prefilter) so a
          // generic template like "<0> of <1>" cannot preempt a wrapper template and split a
          // protected title across captured groups.
          if (t.lit.length > bestLen) { best = { out: t.out, m: m }; bestLen = t.lit.length; }
        }
        if (hit === undefined && best) hit = fill(best.out, best.m);
      }
      if (hit === undefined && key === key.toUpperCase() && /[A-Z]{3}/.test(key)) hit = caps(key);
      // ru translates full strings only: no partial template/global or fragment replacement.
      if (hit === undefined && !fullOnly) hit = pieces(key);
      if (hit === undefined) hit = null;
      if (memo.size > 20000) memo.clear();
      memo.set(key, hit);
      if (hit !== null) done.add(hit);
    }
    if (hit === null) return text;
    var lead = /^\s*/.exec(text)[0], tail = /\s*$/.exec(text)[0];
    return lead + hit + tail;
  }
  // All-uppercase text (covers and signs): look up case-insensitively and return it uppercase.
  function caps(key, exactCaps) {
    var l = key.toLowerCase(), v = lower.get(l);
    if (v !== undefined) return v.toUpperCase();
    if (exactCaps) return undefined;
    for (var i = 0; i < tpls.length; i++) {
      var t = tpls[i];
      if (l.indexOf(t.litL) < 0) continue;
      var m = t.fullI.exec(key);
      if (m) return fill(t.out, m).toUpperCase();
    }
    return undefined;
  }
  // Text assembled from several pieces: replace the known fragments inside it.
  function pieces(key) {
    var s = key, changed = false;
    for (var i = 0; i < tpls.length; i++) {
      var t = tpls[i];
      if (s.indexOf(t.lit) < 0 || t.lit.length < 6) continue;
      t.part.lastIndex = 0;
      var n = s.replace(t.part, function () { changed = true; return fill(t.out, arguments); });
      s = n;
    }
    if (isPt) {
      var g = s.replace(/(\d[\d.,]*) of (\d[\d.,]*)/g, '$1 de $2');
      if (g !== s) { s = g; changed = true; }
    }
    for (var j = 0; j < frags.length; j++) {
      if (s.indexOf(frags[j][0]) >= 0) { s = s.split(frags[j][0]).join(frags[j][1]); changed = true; }
    }
    return changed ? s : null;
  }

  function startBridge() {
    if (bridgeStarted) return;
    bridgeStarted = true;

    var ATTRS = ['title', 'placeholder', 'aria-label', 'alt', 'data-tip', 'data-label'];
    var SKIP = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, CODE: 1, PRE: 1 };
    function skipEl(el) {
      for (var e = el; e && e.nodeType === 1; e = e.parentNode) {
        if (SKIP[e.tagName] || e.isContentEditable || (e.hasAttribute && e.hasAttribute('data-no-tr'))) return true;
      }
      return false;
    }
    function trackable(v) {
      return typeof v === 'string' && v.length > 0 && v.length <= 4000 && /[A-Za-z]{2}/.test(v);
    }
    function doText(n) {
      var v = n.nodeValue;
      var p = n.parentNode;
      if (!p || skipEl(p)) return;
      var src = textSrc.get(n), last = textOut.get(n);
      if (src !== undefined) {
        if (v !== last) src = v; // the app wrote a new string after our last output
      } else {
        if (!trackable(v)) return;
        src = v;
      }
      var out = tr(src);
      textSrc.set(n, src);
      textOut.set(n, out);
      if (out !== v) n.nodeValue = out;
    }
    function applyAttr(el, name) {
      var cur = el.getAttribute(name);
      var state = attrSrc.get(el);
      var entry = state && state[name];
      var src;
      if (entry) {
        if (cur === entry.out) src = entry.src;
        else src = cur; // the app changed (or removed) the attribute
      } else {
        if (!trackable(cur)) return;
        src = cur;
      }
      if (src === null || src === undefined) {
        if (entry) delete state[name];
        return;
      }
      var out = tr(src);
      if (!state) { state = {}; attrSrc.set(el, state); }
      state[name] = { src: src, out: out };
      if (out !== cur) el.setAttribute(name, out);
    }
    function applyInput(el) {
      if (el.tagName !== 'INPUT' || (el.type !== 'button' && el.type !== 'submit')) return;
      var cur = el.value;
      var src = inputSrc.get(el), last = inputOut.get(el);
      if (src !== undefined) {
        if (cur !== last) src = cur;
      } else {
        if (!trackable(cur)) return;
        src = cur;
      }
      var out = tr(src);
      inputSrc.set(el, src);
      inputOut.set(el, out);
      if (out !== cur) el.value = out;
    }
    function doAttrs(el) {
      for (var i = 0; i < ATTRS.length; i++) {
        if (el.hasAttribute(ATTRS[i])) applyAttr(el, ATTRS[i]);
        else {
          var state = attrSrc.get(el);
          if (state && state[ATTRS[i]]) applyAttr(el, ATTRS[i]);
        }
      }
      applyInput(el);
    }
    function walk(root) {
      if (!root) return;
      if (root.nodeType === 3) { doText(root); return; }
      if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
      if (root.nodeType === 1) {
        if (skipEl(root)) return;
        doAttrs(root);
      }
      var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
      var n;
      while ((n = w.nextNode())) {
        if (n.nodeType === 3) doText(n);
        else if (skipEl(n)) continue;
        else doAttrs(n);
      }
    }

    var obs = new MutationObserver(function (list) {
      for (var i = 0; i < list.length; i++) {
        var r = list[i];
        if (r.type === 'characterData') doText(r.target);
        else if (r.type === 'attributes') { if (r.target.nodeType === 1 && !skipEl(r.target)) doAttrs(r.target); }
        else for (var j = 0; j < r.addedNodes.length; j++) walk(r.addedNodes[j]);
      }
    });
    function startObserving() {
      if (!document.documentElement) return;
      obs.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS.concat(['value']) });
    }
    function initialScan() {
      startObserving();
      // English needs no translation, so its nodes are left untracked until a language switch walks them. The
      // observer above still tracks anything the app writes while English is active.
      if (LANG !== 'en' && hasDictionary && document.documentElement) walk(document.documentElement);
    }
    if (document.documentElement) initialScan();
    else document.addEventListener('DOMContentLoaded', initialScan);

    // Texts drawn on canvas (museum, manuals and boxes built by the app). The wrappers translate with the current
    // engine on every draw, so after a language switch the next redraw uses the new language.
    try {
      var C = CanvasRenderingContext2D.prototype;
      ['fillText', 'strokeText', 'measureText'].forEach(function (f) {
        var orig = C[f];
        C[f] = function (text) { if (typeof text === 'string' && !protectedTexts.has(normalizeKey(text))) arguments[0] = tr(text); return orig.apply(this, arguments); };
      });
      if (window.OffscreenCanvasRenderingContext2D) {
        var O = OffscreenCanvasRenderingContext2D.prototype;
        ['fillText', 'strokeText', 'measureText'].forEach(function (f) {
          var orig = O[f];
          O[f] = function (text) { if (typeof text === 'string' && !protectedTexts.has(normalizeKey(text))) arguments[0] = tr(text); return orig.apply(this, arguments); };
        });
      }
    } catch (e) { /* no canvas */ }
    try {
      ['alert', 'confirm', 'prompt'].forEach(function (f) {
        var orig = window[f];
        if (typeof orig === 'function') window[f] = function (msg) { if (typeof msg === 'string') arguments[0] = tr(msg); return orig.apply(window, arguments); };
      });
    } catch (e) { /* no dialogs */ }

    walkAll = walk;
  }

  var walkAll = null;
  function setLanguage(lang) {
    var next = normalize(lang);
    rebuild(next);
    startBridge();
    if (walkAll && document.documentElement) walkAll(document.documentElement);
    return LANG;
  }

  rebuild(LANG);
  startBridge();

  // One stable object: the methods look up the current engine and dictionary every time.
  var api = {
    setLanguage: setLanguage,
    getLanguage: function () { return LANG; },
    t: function () { return engine.t.apply(engine, arguments); },
    tp: function () { return engine.tp.apply(engine, arguments); },
    tn: function () { return engine.tn.apply(engine, arguments); },
    tnp: function () { return engine.tnp.apply(engine, arguments); },
    tr: function (text) { return tr(text); },
    trExact: function (text) { return trExact(text); },
    setProtectedTexts: setProtectedTexts,
    addProtectedTitles: addProtectedTitles
  };
  Object.defineProperty(api, 'language', { get: function () { return LANG; }, enumerable: true });
  Object.defineProperty(api, 'lang', { get: function () { return htmlLang; }, enumerable: true });
  window.__bsI18n = api;
})();
