// Based on Boxshelf by sassiestrhihno (https://github.com/sassiestrhihno/boxshelf-source, GPL-3.0). Written by Thanks2111
// (https://github.com/Thanks2111) in their Boxshelf fork (branch portugues): the Brazilian Portuguese interface. Brought into
// (T)rustyShelf as a language you choose (Settings → Display → Language), English by default.
// ((T)rustyShelf) gettext bridge: the language comes from main (window.bsLocale = en/pt/ru, set by preload.js through
// sync IPC), the compiled catalog from window.__BS_I18N[lang] (scripts/i18n/build.mjs from locales/*.po). Runtime calls
// (t/tp/tn/tnp) go through shared/i18n-core.js; the DOM scanner below is the transitional bridge for static markup and
// the legacy pt templates (catalog.d = exact dictionary, catalog.t = templates). English and empty catalogs do not scan
// the DOM; they only expose the runtime API with English fallback.
(function () {
  'use strict';
  if (window.__bsI18n) return;

  var LANG = typeof window.bsLocale === 'string' && window.bsLocale ? window.bsLocale : 'en';
  var DATA = window.__BS_I18N && window.__BS_I18N[LANG] ? window.__BS_I18N[LANG] : null;
  var core = window.BSI18nCore;
  var isPt = LANG === 'pt';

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
  var engine;
  if (core && typeof core.createI18n === 'function') {
    engine = core.createI18n(DATA, LANG);
  } else {
    // The core script is always loaded first in index.html; keep a safe English fallback anyway.
    engine = {
      t: function (msgid, vars) { return fallbackInterpolate(msgid, vars); },
      tp: function (context, msgid, vars) { return fallbackInterpolate(msgid, vars); },
      tn: function (msgid, msgidPlural, n, vars) { return fallbackPlural(msgid, msgidPlural, n, vars); },
      tnp: function (context, msgid, msgidPlural, n, vars) { return fallbackPlural(msgid, msgidPlural, n, vars); },
      language: LANG
    };
  }

  var exact = new Map();
  var lower = new Map();
  var done = new Set();
  var tpls = [];
  var frags = [];

  // Only non-English catalogs with entries translate the DOM: d covers static strings, t covers the
  // legacy pt templates with dynamic parts. ru gets d from locales/ru.po once it is translated.
  if (LANG !== 'en' && DATA) {
    var d = DATA.d && typeof DATA.d === 'object' ? DATA.d : {};
    Object.keys(d).forEach(function (k) { exact.set(k, d[k]); });
    exact.forEach(function (v, k) { var l = k.toLowerCase(); if (!lower.has(l)) lower.set(l, v); });
    exact.forEach(function (v) { done.add(v); });
    if (Array.isArray(DATA.t)) {
      DATA.t.forEach(function (t) {
        if (!Array.isArray(t) || typeof t[0] !== 'string' || !Array.isArray(t[1])) return;
        var lit = typeof t[2] === 'string' ? t[2] : '';
        tpls.push({ full: new RegExp('^' + t[0] + '$'), fullI: new RegExp('^' + t[0] + '$', 'i'), litL: lit.toLowerCase(), part: new RegExp(t[0], 'g'), out: t[1], lit: lit });
      });
    }
    // Fixed pieces of two words or more, for strings assembled from several fragments.
    exact.forEach(function (v, k) { if (k.length >= 8 && /\s/.test(k) && /[A-Za-z]{3}/.test(k)) frags.push([k, v]); });
    frags.sort(function (a, b) { return b[0].length - a[0].length; });
  }
  var hasDictionary = exact.size > 0 || tpls.length > 0;

  function fill(out, m) {
    var s = '';
    for (var i = 0; i < out.length; i++) {
      var p = out[i];
      if (typeof p === 'string') { s += p; continue; }
      var v = m[p.g + 1];
      if (v === undefined) v = '';
      if (p.o) {
        var one = v === p.a ? 0 : v === p.b ? 1 : (v === '' || v === '1' ? 0 : 1);
        s += p.o[one];
      } else s += tr(v);
    }
    return s;
  }

  var memo = new Map();
  function tr(text) {
    if (!text || typeof text !== 'string' || !hasDictionary) return text;
    var key = text.replace(/\s+/g, ' ').trim();
    if (!key || !/[A-Za-z]/.test(key) || done.has(key)) return text;
    var hit = memo.get(key);
    if (hit === undefined) {
      hit = exact.get(key);
      if (hit === undefined) {
        for (var i = 0; i < tpls.length; i++) {
          var t = tpls[i];
          if (key.indexOf(t.lit) < 0) continue;
          var m = t.full.exec(key);
          if (m) { hit = fill(t.out, m); break; }
        }
      }
      if (hit === undefined && key === key.toUpperCase() && /[A-Z]{3}/.test(key)) hit = caps(key);
      if (hit === undefined) hit = pieces(key);
      if (memo.size > 20000) memo.clear();
      memo.set(key, hit);
      if (hit !== null) done.add(hit);
    }
    if (hit === null) return text;
    var lead = /^\s*/.exec(text)[0], tail = /\s*$/.exec(text)[0];
    return lead + hit + tail;
  }
  // All-uppercase text (covers and signs): look up case-insensitively and return it uppercase.
  function caps(key) {
    var l = key.toLowerCase(), v = lower.get(l);
    if (v !== undefined) return v.toUpperCase();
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

  function startDomBridge() {
    var ATTRS = ['title', 'placeholder', 'aria-label', 'alt', 'data-tip', 'data-label'];
    var SKIP = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, CODE: 1, PRE: 1 };
    function skipEl(el) {
      for (var e = el; e && e.nodeType === 1; e = e.parentNode) {
        if (SKIP[e.tagName] || e.isContentEditable || (e.hasAttribute && e.hasAttribute('data-no-tr'))) return true;
      }
      return false;
    }
    function doText(n) {
      var v = n.nodeValue;
      if (!v || v.length > 4000 || !/[A-Za-z]{2}/.test(v)) return;
      var p = n.parentNode;
      if (!p || skipEl(p)) return;
      var t = tr(v);
      if (t !== v) n.nodeValue = t;
    }
    function doAttrs(el) {
      for (var i = 0; i < ATTRS.length; i++) {
        var a = el.getAttribute(ATTRS[i]);
        if (a && /[A-Za-z]{2}/.test(a)) { var t = tr(a); if (t !== a) el.setAttribute(ATTRS[i], t); }
      }
      if (el.tagName === 'INPUT' && (el.type === 'button' || el.type === 'submit') && el.value) {
        var tv = tr(el.value); if (tv !== el.value) el.value = tv;
      }
    }
    function walk(root) {
      if (!root) return;
      if (root.nodeType === 3) { doText(root); return; }
      if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
      if (root.nodeType === 1) { if (skipEl(root)) return; doAttrs(root); }
      var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
      var n;
      while ((n = w.nextNode())) {
        if (n.nodeType === 3) doText(n);
        else if (SKIP[n.tagName]) continue;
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
    function start() {
      if (!document.documentElement) return;
      walk(document.documentElement);
      obs.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS.concat(['value']) });
      if (document.title) document.title = tr(document.title);
    }
    if (document.documentElement) start(); else document.addEventListener('DOMContentLoaded', start);

    // Texts drawn on canvas (museum, manuals and boxes built by the app).
    try {
      var C = CanvasRenderingContext2D.prototype;
      ['fillText', 'strokeText', 'measureText'].forEach(function (f) {
        var orig = C[f];
        C[f] = function (text) { if (typeof text === 'string') arguments[0] = tr(text); return orig.apply(this, arguments); };
      });
      if (window.OffscreenCanvasRenderingContext2D) {
        var O = OffscreenCanvasRenderingContext2D.prototype;
        ['fillText', 'strokeText', 'measureText'].forEach(function (f) {
          var orig = O[f];
          O[f] = function (text) { if (typeof text === 'string') arguments[0] = tr(text); return orig.apply(this, arguments); };
        });
      }
    } catch (e) { /* no canvas */ }
    try {
      ['alert', 'confirm', 'prompt'].forEach(function (f) {
        var orig = window[f];
        if (typeof orig === 'function') window[f] = function (msg) { if (typeof msg === 'string') arguments[0] = tr(msg); return orig.apply(window, arguments); };
      });
    } catch (e) { /* no dialogs */ }
  }

  var htmlLang = (DATA && DATA.htmlLang) || (LANG === 'en' ? 'en' : LANG);
  if (document.documentElement) document.documentElement.setAttribute('lang', htmlLang);

  if (LANG !== 'en' && hasDictionary) startDomBridge();

  engine.tr = tr;
  engine.lang = htmlLang;
  window.__bsI18n = engine;
})();
