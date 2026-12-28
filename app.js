// Start-up, lock screen, setup and the main frame.
import { S, watch, create, unlock, lock, hasVault, eraseEverything, change, takeNotice, today, WrongPasscode } from './core.js';
import { h, icon, iconBtn, btn, choices, field, ask, toast } from './ui.js';
import { renderToday, renderCalendar, renderInsights, resetViews } from './views.js';
import { openSettings, openBackup, viewsSheet, passInput, strength, chooseBackup, describeBackup } from './settings.js';
import { openSummary } from './summary.js';
import { marginPicker } from './log.js';
import { isDate, addDays, daysBetween } from './dates.js';
import { newId, setPeriodEnd } from './model.js';
import { MIN_PASSCODE } from './crypto.js';

const root = document.getElementById('app');
const TABS = [['today', 'Today', renderToday], ['calendar', 'Calendar', renderCalendar], ['insights', 'Insights', renderInsights]];
let tab = 'today', setupStep = 0;

const theme = () => { const t = S.state?.settings.theme ?? 'auto'; if (t === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t; };

function render() {
  theme();
  if (!S.state) return;
  if (!S.state.settings.setupDone) return renderSetup();
  const k = root.contains(document.activeElement) ? document.activeElement.dataset?.k : null, old = root.querySelector('main'), top = old?.dataset.tab === tab ? old.scrollTop : 0;
  const main = h('main', { 'data-tab': tab, 'aria-label': TABS.find((t) => t[0] === tab)[1] }, TABS.find((t) => t[0] === tab)[2]());
  root.replaceChildren(
    h('header', null, h('h1', null, TABS.find((t) => t[0] === tab)[1]), iconBtn('gear', 'Settings', openSettings, { 'data-k': 'gear' })), main,
    h('nav', { 'aria-label': 'Main' }, TABS.map(([id, label]) => h('button', { type: 'button', 'aria-current': tab === id ? 'page' : null, 'data-k': 'tab' + id, onclick: () => { tab = id; render(); } }, icon(id), h('span', null, label)))));
  main.scrollTop = top;
  if (k) root.querySelector(`[data-k="${CSS.escape(k)}"]`)?.focus({ preventScroll: true });
}

const page = (...kids) => { root.replaceChildren(h('main', { class: 'page' }, kids)); };
const mark = () => h('img', { src: 'icon-192.png', alt: '', class: 'mark', width: 64, height: 64 });

// ---- lock -----------------------------------------------------------------
let wrong = 0, waitUntil = 0;
function lockScreen(msg = '') {
  resetViews(); tab = 'today'; theme(); delete document.documentElement.dataset.theme;
  let input, note, button, busy = false;
  const say = (t) => { note.textContent = t; };
  const go = async (e) => {
    e.preventDefault(); if (busy) return;
    const left = Math.ceil((waitUntil - Date.now()) / 1000); if (left > 0) return say(`Too many tries. Wait ${left} seconds.`);
    if (!input.value) return say('Enter your passcode.');
    busy = true; button.disabled = true; button.textContent = 'Opening…';
    try { await unlock(input.value); wrong = 0; input.value = ''; render(); } catch (x) {
      if (x instanceof WrongPasscode) { wrong++; if (wrong >= 5) waitUntil = Date.now() + Math.min(300, 15 * 2 ** (wrong - 5)) * 1000; say(wrong >= 5 ? `Wrong passcode. Wait ${Math.ceil((waitUntil - Date.now()) / 1000)} seconds before the next try. Nothing is ever erased.` : 'Wrong passcode. Try again.'); } else say(x.message);
      busy = false; button.disabled = false; button.textContent = 'Unlock'; input.select();
    }
  };
  page(mark(), h('h1', null, 'Daybook'), h('form', { onsubmit: go }, field('Passcode', (input = passInput('Passcode', 'pass'))), (note = h('p', { class: 'error', role: 'alert' }, msg)), (button = h('button', { type: 'submit', class: 'btn primary big' }, 'Unlock'))), btn('Forgot your passcode?', forgot, { class: 'plain' }));
  note.textContent = msg;
}
async function forgot() {
  if (!(await ask({ title: 'It cannot be recovered', body: ['Your passcode is not stored anywhere, so nobody can reset it. Keep trying as long as you like: nothing is erased.', 'You can erase the app and start again. If you have a backup file and know its passcode, you can restore it afterwards.'], ok: 'Erase and start again', danger: true, typed: 'DELETE' }))) return;
  await eraseEverything(); location.reload();
}

// ---- setup ----------------------------------------------------------------
function installFirst() {
  page(mark(), h('h1', null, 'Add this to your Home Screen first'), h('p', null, 'Safari and the Home Screen version keep separate data. Anything you enter here would not appear there.'),
    h('ol', null, h('li', null, 'Tap the Share button. On newer iPhones, tap the three dots first.'), h('li', null, 'Scroll down and tap Add to Home Screen.'), h('li', null, 'If you see “Open as Web App”, keep it on. Tap Add.'), h('li', null, 'Open Daybook from the new icon.')));
}
function createScreen() {
  let a, b, tick, note, button, busy = false;
  const go = async (e) => {
    e.preventDefault(); if (busy) return;
    const bad = a.value.length < MIN_PASSCODE ? `Use at least ${MIN_PASSCODE} characters.` : a.value !== b.value ? 'The two passcodes are different.' : !tick.checked ? 'Please confirm that you understand the passcode cannot be recovered.' : '';
    note.textContent = bad; if (bad) return;
    busy = true; button.disabled = true; button.textContent = 'Setting up…';
    try { await create(a.value); setupStep = 0; render(); } catch (x) { busy = false; button.disabled = false; button.textContent = 'Create passcode'; note.textContent = 'Setup did not finish: ' + x.message; }
  };
  page(mark(), h('h1', null, 'Create a passcode'), h('p', null, 'It encrypts everything you enter. It is never stored, so if you forget it, your data cannot be recovered by anyone.'),
    h('form', { onsubmit: go }, field('Passcode', (a = passInput('Passcode', 'n1', { oninput: () => { a.parentNode.querySelector('small').textContent = strength(a.value); } })), 'At least 6 characters. Four random words are better.'), field('Passcode again', (b = passInput('Passcode again', 'n2'))),
      h('label', { class: 'row' }, (tick = h('input', { type: 'checkbox', class: 'tick' })), h('span', { class: 'grow' }, 'I understand it cannot be recovered')), (note = h('p', { class: 'error', role: 'alert' })), (button = h('button', { type: 'submit', class: 'btn primary big' }, 'Create passcode'))),
    btn('Restore from a backup instead', () => chooseBackup(async (r, pass) => {
      if (!(await ask({ title: 'Restore this backup?', body: [...describeBackup(r), 'The passcode you just entered becomes your passcode on this iPhone.'], ok: 'Restore' }))) return;
      try { r.state.settings.setupDone = true; r.state.lastBackup = r.exportedOn ?? r.state.lastBackup; await create(pass, r.state); render(); toast('Backup restored.'); } catch (x) { toast('Restore did not finish: ' + x.message); }
    }), { class: 'plain' }));
}
const blank = () => ({ date: '', rough: false, margin: 4, days: null });
let last = blank();
function renderSetup() {
  const next = () => { setupStep++; if (setupStep > 1) { change((s) => { s.settings.setupDone = true; }, { undo: false }); S.undo = []; } else render(); };
  if (setupStep === 0) {
    const err = h('p', { class: 'error', role: 'alert' }), extra = h('div', { class: 'stack' });
    // Only this part is redrawn, so an open date picker is never closed by it.
    const draw = () => {
      const ok = isDate(last.date) && last.date <= today(), n = ok ? daysBetween(last.date, today()) + 1 : 0;
      const list = Array.from({ length: Math.min(9, n) }, (_, i) => ({ id: i + 1, label: `${i + 1} day${i ? 's' : ''}` }));
      if (n <= 14) list.push({ id: 'going', label: 'Still going' });
      if (last.days !== null && !list.some((x) => x.id === last.days)) last.days = null;
      extra.replaceChildren(...(last.rough ? [h('div', { class: 'field' }, 'How sure are you?', marginPicker(last.margin, (v) => { last.margin = v; draw(); }))] : ok ? [h('div', { class: 'field' }, 'How long did it last? (optional)', choices('How long did it last?', list, last.days, (v) => { last.days = v; draw(); }))] : []));
    };
    page(h('p', { class: 'step' }, '1 of 2'), h('h1', null, 'When did your last period start?'), field('First day', h('input', { type: 'date', max: today(), value: last.date, oninput: (e) => { last.date = e.target.value; draw(); } })),
      h('label', { class: 'row' }, h('input', { type: 'checkbox', class: 'tick', checked: last.rough, onchange: (e) => { last.rough = e.target.checked; draw(); } }), h('span', { class: 'grow' }, 'I only know roughly')), extra, err,
      btn('Continue', () => {
        if (!isDate(last.date) || last.date > today()) { err.textContent = 'Choose a date that is not in the future, or skip.'; return; }
        const { date, rough, margin, days } = last; last = blank();
        change((s) => {
          if (rough) return void s.estimates.push({ id: newId(), date, margin });
          const n = days === 'going' ? daysBetween(date, today()) + 1 : days ?? 1, list = Array.from({ length: n }, (_, i) => addDays(date, i));
          if (days && days !== 'going') setPeriodEnd(s, list); else for (const d of list) s.days[d] = { flow: 'period' };
        }, { undo: false, quiet: true }); next();
      }, { class: 'primary big' }), btn('I don’t remember', next, { class: 'big' }), btn('Skip', next, { class: 'plain' }));
    draw();
  } else {
    page(h('p', { class: 'step' }, '2 of 2'), h('h1', null, 'Three things to know'), h('ul', { class: 'plainlist' }, h('li', null, 'Everything stays on this iPhone. Leaving the app locks it.'), h('li', null, 'Removing the Home Screen icon or clearing website data can delete everything. Save a backup to Files now and then.'), h('li', null, 'Forecasts are ranges based on your past dates. They are not medical advice and not contraception.')),
      btn('Start', next, { class: 'primary big' }), btn('Skip', next, { class: 'plain' }));
  }
}

// ---- offline support and updates ------------------------------------------
async function offline() {
  if (!('serviceWorker' in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
    const had = !!navigator.serviceWorker.controller;
    const ready = () => { if (reg.waiting && navigator.serviceWorker.controller) S.updateReady = true; };
    ready();
    reg.addEventListener('updatefound', () => reg.installing?.addEventListener('statechange', () => { ready(); if (S.updateReady && S.state && !document.querySelector('dialog')) toast('An update is ready. Install it in Settings.'); }));
    let going = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && going) location.reload(); });
    S.applyUpdate = async () => { going = true; await lock(); reg.waiting ? reg.waiting.postMessage('activate') : location.reload(); };
    document.addEventListener('visibilitychange', () => { if (!document.hidden && navigator.onLine) reg.update().catch(() => {}); });
  } catch { /* the app still works online; About shows the offline status */ }
}

// ---- start ----------------------------------------------------------------
S.refresh = render; S.openBackup = openBackup; S.openSummary = openSummary; S.openViews = viewsSheet;
S.onlock = () => lockScreen(takeNotice());
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
watch(); offline();
try {
  if (!globalThis.crypto?.subtle || !globalThis.indexedDB) page(h('h1', null, 'This cannot run here'), h('p', null, 'Open the app from its https:// address in Safari on a current version of iOS.'));
  else if (await hasVault()) lockScreen(); else if (ios && !standalone) installFirst(); else createScreen();
} catch (e) { page(h('h1', null, 'Storage is not available'), h('p', null, 'Close the app fully and open it again. If you are in a Private tab, use a normal one. Your data has not been changed.'), h('p', { class: 'hint' }, e.message), btn('Try again', () => location.reload())); }
