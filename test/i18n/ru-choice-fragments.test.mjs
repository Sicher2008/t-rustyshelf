import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import gettextParser from 'gettext-parser';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function exactEntries(file) {
  const parsed = gettextParser.po.parse(fs.readFileSync(path.join(ROOT, 'locales', file), 'utf8'));
  const out = {};
  for (const [msgid, entry] of Object.entries(parsed.translations[''] || {})) {
    if (!msgid || entry.msgid_plural) continue;
    out[msgid] = Array.isArray(entry.msgstr) ? entry.msgstr.join('') : entry.msgstr;
  }
  return out;
}

const NEEDED = [
  // Already present from Task 4, pinned here so a cleanup cannot silently drop them.
  'and the real GameCube startup', 'take the screenshot', 'save the state', 'load the state',
  '· not only magazines', '· LaunchBox index not built yet', 'in HD', '(newer)',
  'Check your internet connection and try again.', 'Guides', 'Magazines',
  'High', 'Balanced', 'Handheld', 'software rendering', 'no WebGL', 'Steam Deck graphics',
  'integrated graphics', 'dedicated graphics', 'Android handheld',
  // Fix round 1: full action messages, remaining tier/graphics pieces, archive errors and
  // the explicit setup status messages needed because the old template regexes were broken.
  "Couldn't take the screenshot", "Couldn't save the state", "Couldn't load the state",
  '(main)', '· hardcore', 'Low', 'older Intel graphics', 'Intel graphics',
  "archive.org couldn't run that search. Try other words.", 'Type what to look for.',
  'timed out', 'fetch failed', '{name} found', 'Games found · {name} not found yet',
  '{name} not found',
  // Fix round 1, stage 2: countable performance reasons and the manual-collection log pieces.
  '1 CPU core', '2 CPU cores', '3 CPU cores', '4 CPU cores',
  'replaced an incomplete manual ({pages} pages{blank})', ', {n} blank',
];

test('ru.po and pt.po carry the exact legacy choice fragments needed by the runtime', () => {
  const ru = exactEntries('ru.po');
  const pt = exactEntries('pt.po');
  for (const msgid of NEEDED) {
    assert.ok(typeof ru[msgid] === 'string' && ru[msgid].trim(), 'ru.po missing ' + JSON.stringify(msgid));
    assert.ok(typeof pt[msgid] === 'string' && pt[msgid].trim(), 'pt.po missing ' + JSON.stringify(msgid));
  }
  assert.equal(ru["Couldn't take the screenshot"], 'Не удалось сделать скриншот');
  assert.equal(ru["Couldn't save the state"], 'Не удалось сохранить состояние');
  assert.equal(ru["Couldn't load the state"], 'Не удалось загрузить состояние');
  assert.equal(ru['(main)'], '(основной)');
  assert.equal(ru['· hardcore'], '· в режиме хардкора');
  assert.equal(ru.Low, 'Низкий');
  assert.equal(ru['{name} found'], '{name} найден');
  assert.equal(ru['{name} not found'], '{name} не найден');
});

test('id 10 uses the prepositional Settings form and the status source uses explicit i18n', () => {
  const templates = JSON.parse(fs.readFileSync(path.join(ROOT, 'locales', 'ru-templates.json'), 'utf8'));
  assert.match(templates['10'], /в разделе «Настройки → Обложки и руководства → Студия обложек»\./);
  assert.doesNotMatch(templates['10'], /в Настройки →/);
  const setup = fs.readFileSync(path.join(ROOT, 'renderer', 'setup.js'), 'utf8');
  assert.ok(setup.includes('__bsI18n.t("{name} found",{name:e})'), 'emulator status must translate its prefix explicitly');
  assert.ok(setup.includes('__bsI18n.t("Games found · {name} not found yet",{name:e})'), 'found-games status must translate explicitly');
  assert.ok(setup.includes('__bsI18n.t("{name} not found",{name:e})'), 'not-found status must translate explicitly');
  assert.ok(setup.includes('__bsI18n.tn(" · {n} game folder", " · {n} game folders", n, {n})'), 'folder suffix must use the plural PO call');
});

test('performance reasons and the manual-collection log line use translatable pieces', () => {
  const perf = fs.readFileSync(path.join(ROOT, 'renderer', 'perf.js'), 'utf8');
  assert.ok(perf.includes("why.push(cores + ' CPU core' + (cores === 1 ? '' : 's'))"));
  assert.equal((perf.match(/why\.push\(cores \+ ' cores'\)/g) || []).length, 0);
  const manualcoll = fs.readFileSync(path.join(ROOT, 'main', 'manualcoll.js'), 'utf8');
  assert.ok(manualcoll.includes("require('../shared/i18n')"));
  assert.ok(manualcoll.includes("i18n.t('replaced an incomplete manual ({pages} pages{blank})'"));
  assert.ok(manualcoll.includes("i18n.t(', {n} blank', { n: old.junk })"));
  const ru = exactEntries('ru.po');
  assert.equal(ru['2 CPU cores'], '2 ядра процессора');
  assert.equal(ru[', {n} blank'], ', пустых: {n}');
});
