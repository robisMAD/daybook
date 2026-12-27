// Settings, backup and restore, passcode, tracking options, pause, delete.
import { S, change, today, changePasscode, eraseEverything, restoreTo, flush, lock } from './core.js';
import { h, openSheet, btn, linkRow, chip, choices, toggle, field, ask, toast, closeAllSheets } from './ui.js';
import { fmtDayYear, daysBetween } from './dates.js';
import { CATEGORIES, MODULES, VIEWS, NOT_CONTRACEPTION, PAUSE_REASONS } from './model.js';
import { MIN_PASSCODE, WrongPasscode } from './crypto.js';
import { makeBackup, readBackup, makeCsv } from './backup.js';
import { exportSheet, pickFile, textFile } from './files.js';
import { VERSION } from './version.js';

export const passInput = (label, k, extra = {}) => h('input', { type: 'password', 'aria-label': label, 'data-k': k, autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', ...extra });
const set = (fn) => change((s) => fn(s.settings), { undo: false });
const LOSS = 'Removing the Home Screen icon, or clearing website data in iPhone settings, can delete everything in this app. A backup file in Files is the only way back.';

// ---- backup ---------------------------------------------------------------
export async function openBackup() {
  try {
    await flush();
    const file = textFile(`daybook-backup-${today()}.json`, await makeBackup(S.key, S.kdf, S.state, today()), 'application/json');
    exportSheet({ title: 'Back up', file, intro: ['This file is encrypted with your current passcode. In the share sheet, choose “Save to Files”.', 'Keep the passcode you have now: this file only opens with it, even if you change your passcode later.'], ondone: () => change((s) => { s.lastBackup = today(); s.backupSnooze = null; }, { undo: false }) });
  } catch (e) { toast('The backup could not be made: ' + e.message); }
}

/** Reads and checks a backup. Nothing stored changes until onready is called and confirmed. */
export async function chooseBackup(onready) {
  const f = await pickFile(); if (!f) return;
  let text; try { if (f.size > 30e6) throw new Error('This file is too large to be a Daybook backup.'); text = await f.text(); } catch (e) { return toast('The file could not be read. ' + e.message); }
  let err = '', busy = false, input;
  const go = async (s) => {
    if (busy) return; const pass = input.value; busy = true; err = ''; const b = s.el.querySelector('.primary'); b.disabled = true; b.textContent = 'Checking…';
    try { const r = await readBackup(text, pass); s.close(); onready(r, pass); } catch (e) { busy = false; err = e instanceof WrongPasscode ? 'That passcode does not open this file, or the file is damaged. Nothing was changed.' : e.message + ' Nothing was changed.'; s.update(); input.focus(); }
  };
  openSheet({ title: 'Open backup', render: (s) => [h('p', { class: 'mono' }, f.name), h('form', { onsubmit: (e) => { e.preventDefault(); go(s); } }, field('Passcode from when the backup was made', (input = passInput('Backup passcode', 'bp'))), h('button', { type: 'submit', class: 'visually-hidden', tabindex: '-1' }, 'Open')), err && h('p', { class: 'error', role: 'alert' }, err)], foot: (s) => [btn('Cancel', () => s.close()), btn('Check file', () => go(s), { class: 'primary' })] });
}
export function describeBackup(r) {
  const d = Object.keys(r.state.days).sort();
  return [`This backup is complete and readable. ${r.exportedOn ? `Made on ${fmtDayYear(r.exportedOn)}. ` : ''}`, d.length ? `${d.length} days with entries, from ${fmtDayYear(d[0])} to ${fmtDayYear(d.at(-1))}, and ${r.state.estimates.length} estimates.` : `No logged days, ${r.state.estimates.length} estimates.`];
}
function restore() {
  chooseBackup(async (r) => {
    const now = Object.keys(S.state.days).length;
    if (!(await ask({ title: 'Replace current data?', body: [...describeBackup(r), `It would replace the ${now} days on this iPhone now. To only check the file, choose Cancel.`], ok: 'Replace', danger: true }))) return;
    if (!S.state) return;
    const before = structuredClone(S.state);
    restoreTo({ ...r.state, lastBackup: r.exportedOn ?? r.state.lastBackup });
    try { await flush(); } catch { return; }
    closeAllSheets(); toast('Backup restored. Your current passcode stays the same.', { label: 'Undo', run: () => restoreTo(before) }, 15000);
  });
}
function backupSheet() {
  openSheet({ title: 'Backup and restore', render: (s) => [
    h('p', null, S.state.lastBackup ? `Last backup: ${fmtDayYear(S.state.lastBackup)} (${daysBetween(S.state.lastBackup, today())} days ago).` : 'No backup yet.'), h('p', { class: 'card care' }, LOSS),
    h('div', { class: 'card list' }, linkRow('Back up now', 'Encrypted file, saved to Files', () => { s.close(); openBackup(); }), linkRow('Restore or check a backup', 'The file is checked before anything changes', restore)),
    h('h3', null, 'Readable export'), h('div', { class: 'card list' }, linkRow('Export as CSV', 'Not encrypted. Opens in a spreadsheet', csv))] });
}
async function csv() {
  if (!(await ask({ title: 'Export without encryption?', body: ['Anyone who gets this file can read all your entries, including notes. If you save it to iCloud Drive, it is also stored there.', 'Categories and modules you have hidden are left out. A CSV cannot be restored into the app.'], ok: 'Continue' }))) return;
  exportSheet({ title: 'Readable export', file: textFile(`daybook-${today()}.csv`, makeCsv(S.state), 'text/csv'), intro: ['This file is not encrypted.'] });
}

// ---- passcode -------------------------------------------------------------
export function strength(p) {
  if (p.length < MIN_PASSCODE) return `At least ${MIN_PASSCODE} characters.`;
  if (/^\d+$/.test(p) && p.length < 10) return 'Accepted, but short number codes can be guessed by a computer if someone gets your backup file. A few words are much stronger.';
  if (p.length < 12) return 'Good. 12 or more characters, such as four random words, is better.';
  return 'Strong length.';
}
function passcodeSheet() {
  let a, b, c, err = '', busy = false;
  const go = async (s) => {
    if (busy) return;
    if (b.value.length < MIN_PASSCODE) err = `Use at least ${MIN_PASSCODE} characters.`; else if (b.value !== c.value) err = 'The two new passcodes are different.'; else err = '';
    if (err) return s.update();
    busy = true;
    try { await changePasscode(a.value, b.value); s.close(); toast('Passcode changed. Make a new backup: older files still need the old passcode.', null, 10000); } catch (e) { busy = false; err = e instanceof WrongPasscode ? 'The current passcode is not right.' : e.message; s.update(); }
  };
  openSheet({ title: 'Change passcode', render: () => [h('p', null, 'It cannot be recovered if you forget it. Nobody can reset it for you.'), field('Current passcode', (a = passInput('Current passcode', 'p0'))), field('New passcode', (b = passInput('New passcode', 'p1', { oninput: (e) => { e.target.parentNode.querySelector('small').textContent = strength(e.target.value); } })), strength('')), field('New passcode again', (c = passInput('New passcode again', 'p2'))), err && h('p', { class: 'error', role: 'alert' }, err)],
    foot: (s) => [btn('Cancel', () => s.close()), btn('Change', () => go(s), { class: 'primary' })] });
}

// ---- tracking -------------------------------------------------------------
export function viewsSheet() {
  openSheet({ title: 'Views in Insights', render: (s) => [h('p', null, 'These only rearrange what you logged. They do not diagnose, score or suggest anything.'), h('div', { class: 'card list' }, VIEWS.map((v) => toggle(v.label, S.state.settings.views[v.id], (on) => { set((t) => { t.views[v.id] = on; }); s.update(); }, v.about)))] });
}
function trackingSheet() {
  openSheet({ title: 'What to track', render: (s) => { const t = S.state.settings; return [
    h('h3', { class: 'first' }, 'Categories'), h('p', { class: 'hint' }, 'Hiding a category keeps what you logged in it.'),
    h('div', { class: 'card list' }, [{ id: 'flow', label: 'Flow', note: 'Forecasts are based on this' }, ...CATEGORIES].map((c) => toggle(c.label, !t.hidden.includes(c.id), (on) => { set((x) => { x.hidden = on ? x.hidden.filter((i) => i !== c.id) : [...x.hidden, c.id]; }); s.update(); }, c.note))),
    h('h3', null, 'Favorites'), h('p', { class: 'hint' }, 'Shown first when you log.'),
    h('div', { class: 'choices' }, CATEGORIES.filter((c) => !t.hidden.includes(c.id)).flatMap((c) => c.items).map((i) => chip(i.label, t.favorites.includes(i.id), () => { set((x) => { x.favorites = x.favorites.includes(i.id) ? x.favorites.filter((f) => f !== i.id) : [...x.favorites, i.id]; }); s.update(); }, { 'data-k': 'f' + i.id }))),
    h('h3', null, 'Optional modules'), h('p', { class: 'card care' }, NOT_CONTRACEPTION), h('p', { class: 'hint' }, 'Turning one off hides its entries. It does not delete them.'),
    h('div', { class: 'card list' }, MODULES.map((m) => toggle(m.label, t.modules[m.id], (on) => { set((x) => { x.modules[m.id] = on; }); s.update(); }))),
    t.modules.bbt && [h('h3', null, 'Temperature unit'), choices('Temperature unit', [{ id: 'C', label: '°C' }, { id: 'F', label: '°F' }], t.tempUnit, (v) => { set((x) => { x.tempUnit = v; }); s.update(); }, { allowClear: false })],
    S.state.tags.length > 0 && [h('h3', null, 'Tags'), h('div', { class: 'card list' }, S.state.tags.map((g) => h('div', { class: 'row' }, h('input', { type: 'text', class: 'grow', 'aria-label': 'Tag name', maxlength: 40, value: g.name, onchange: (e) => { const v = e.target.value.trim(); if (v) change((x) => { x.tags.find((q) => q.id === g.id).name = v; }, { undo: false }); else e.target.value = g.name; } }), btn(g.off ? 'Show' : 'Hide', () => { change((x) => { const q = x.tags.find((y) => y.id === g.id); if (q.off) delete q.off; else q.off = true; }, { undo: false }); s.update(); }, { class: 'plain', 'aria-label': (g.off ? 'Show tag ' : 'Hide tag ') + g.name }))))],
  ]; } });
}
function pauseSheet() {
  let reason = 'none';
  openSheet({ title: 'Pause forecasts', render(s) {
    const p = S.state.pauses.find((x) => x.to === null);
    const end = (exclude) => { const t = today(); change((st) => { const q = st.pauses.find((x) => x.to === null); q.to = t < q.from ? q.from : t; q.exclude = exclude; }); s.close(); toast('Forecasts are on again.'); };
    return p ? [h('p', null, `Paused since ${fmtDayYear(p.from)}${p.reason !== 'none' ? `, ${PAUSE_REASONS.find((r) => r.id === p.reason).label.toLowerCase()}` : ''}. You can keep logging as usual.`), h('div', { class: 'stack' }, btn('Resume, leave out this time', () => end(true), { class: 'primary big' }), btn('Resume, count these cycles too', () => end(false), { class: 'big' })), h('p', { class: 'hint' }, 'Leaving it out means cycles that overlap the pause are not used in forecasts.')]
      : [h('p', null, 'Hides forecasts and gap questions until you resume. Nothing is deleted. A reason is optional and stays on this iPhone.'), choices('Reason', PAUSE_REASONS, reason, (v) => { reason = v; s.update(); }, { allowClear: false }), btn('Pause', () => { const t = today(); change((st) => { st.pauses.push({ from: t, to: null, reason, exclude: true }); }); s.close(); toast('Forecasts paused.'); }, { class: 'primary big' })];
  } });
}

async function del() {
  if (!(await ask({ title: 'Delete all data?', body: ['This erases every entry, estimate, setting and the passcode from this iPhone. It cannot be undone.', 'Backup files you saved in Files are not touched. Delete those yourself if you want them gone.'], ok: 'Delete everything', danger: true, typed: 'DELETE' }))) return;
  await eraseEverything(); location.reload();
}

async function aboutSheet() {
  const kept = await navigator.storage?.persisted?.().catch(() => false), use = await navigator.storage?.estimate?.().catch(() => null);
  const ready = !!navigator.serviceWorker?.controller, home = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  openSheet({ title: 'About and status', render: () => [
    h('dl', { class: 'stats one' }, [['Version', VERSION], ['Works offline', ready ? 'Yes, ready for airplane mode' : 'Not yet. Open the app once more while online'], ['Opened from', home ? 'Home Screen' : 'A browser tab. Enter data only in the Home Screen version'], ['Protected storage', kept ? 'Granted by iOS' : 'Not granted. iOS may clear data if space runs very low'], ['Space used', use?.usage ? `${(use.usage / 1e6).toFixed(1)} MB` : 'Unknown']].map(([k, v]) => h('div', { class: 'stat' }, h('dt', null, k), h('dd', null, v)))),
    h('p', null, 'Everything stays on this iPhone, encrypted with your passcode. The app sends nothing anywhere.'),
    h('p', null, 'Forecasts are arithmetic on your past dates. They are not medical advice, not a diagnosis and not contraception.'), h('p', { class: 'card care' }, LOSS)] });
}

export function openSettings() {
  openSheet({ title: 'Settings', cls: 'tall', render: (s) => { const t = S.state.settings, p = S.state.pauses.find((x) => x.to === null); return [
    S.updateReady && h('div', { class: 'card' }, h('p', null, 'An update is ready. Your entries are kept.'), btn('Update now', () => S.applyUpdate(), { class: 'primary' })),
    h('div', { class: 'card list' }, linkRow('Backup and restore', S.state.lastBackup ? `Last backup ${fmtDayYear(S.state.lastBackup)}` : 'No backup yet', backupSheet)),
    h('div', { class: 'card list' }, linkRow('What to track', 'Categories, favorites, modules, tags', trackingSheet), linkRow('Views in Insights', 'Pain, mood, bleeding, gaps', viewsSheet), linkRow(p ? 'Forecasts are paused' : 'Pause forecasts', p ? 'Tap to resume' : 'For pregnancy or any other reason', pauseSheet)),
    h('h3', null, 'Lock after no activity for'), choices('Lock after', [1, 2, 5, 10].map((n) => ({ id: n, label: `${n} min` })), t.autoLock, (v) => { set((x) => { x.autoLock = v; }); s.update(); }, { allowClear: false }), h('p', { class: 'hint' }, 'It always locks when you leave the app.'),
    h('h3', null, 'Appearance'), choices('Appearance', [{ id: 'auto', label: 'Same as iPhone' }, { id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' }], t.theme, (v) => { set((x) => { x.theme = v; }); s.update(); }, { allowClear: false }),
    h('div', { class: 'card list spaced' }, linkRow('Change passcode', null, passcodeSheet), linkRow('Lock now', null, () => lock()), linkRow('About and status', `Version ${VERSION}`, aboutSheet)),
    h('div', { class: 'card list' }, linkRow('Delete all data', null, del, { class: 'dangertext' })),
  ]; } });
}
