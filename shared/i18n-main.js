// Based on Boxshelf by sassiestrhihno (https://github.com/sassiestrhihno/boxshelf-source, GPL-3.0). Written by Thanks2111
// (https://github.com/Thanks2111) in their Boxshelf fork (branch portugues): the Brazilian Portuguese interface. Brought into
// (T)rustyShelf as a language you choose (Settings → Display → Language; the system windows follow it, set from main.js), English by default.
// ((T)rustyShelf) the system windows (file dialogs, questions, errors) follow the chosen language (pt/ru) through the
// main-process gettext facade (shared/i18n.js); English is the source text.
'use strict';
const i18n = require('./i18n');
const tr = i18n.tr;

function opts(o) {
  if (!o || typeof o !== 'object') return o;
  const c = { ...o };
  for (const k of ['title', 'message', 'detail', 'buttonLabel', 'checkboxLabel', 'nameFieldLabel']) if (typeof c[k] === 'string') c[k] = tr(c[k]);
  if (Array.isArray(c.buttons)) c.buttons = c.buttons.map(tr);
  if (Array.isArray(c.filters)) c.filters = c.filters.map(f => (f && typeof f.name === 'string' ? { ...f, name: tr(f.name) } : f));
  return c;
}
// ((T)rustyShelf) installed once; translates only while a language other than English is active (main.js setActive)
let active = false, installed = false;
function setActive(on) { active = !!on; }
function install(electron) {
  if (installed) return; installed = true;
  const d = electron.dialog;
  for (const f of ['showOpenDialog', 'showOpenDialogSync', 'showSaveDialog', 'showSaveDialogSync', 'showMessageBox', 'showMessageBoxSync']) {
    const orig = d[f];
    if (typeof orig !== 'function') continue;
    d[f] = function (...a) { if (!active) return orig.apply(d, a); const i = a.findIndex(x => x && typeof x === 'object' && !x.webContents && !x.id); if (i >= 0) a[i] = opts(a[i]); return orig.apply(d, a); };
  }
  const err = d.showErrorBox;
  if (typeof err === 'function') d.showErrorBox = (t, c) => active ? err.call(d, tr(t), tr(c)) : err.call(d, t, c);
}
module.exports = { tr, install, setActive };
