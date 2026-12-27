// The unlocked session: the decrypted data in memory, saving, undo and locking.
import * as store from './store.js';
import { deriveKey, newKdf, open, seal, WrongPasscode } from './crypto.js';
import { emptyState, migrate, validate, tidyDay, SCHEMA } from './model.js';
import { analyse } from './predict.js';
import { todayLocal } from './dates.js';
import { closeAllSheets, hideToast, toast } from './ui.js';

export const S = { state: null, key: null, kdf: null, rev: 0, undo: [], refresh: () => {}, onlock: () => {} };
export const today = () => todayLocal();
let cache = null;
/** Cycles and forecast for the current data, recalculated whenever something changes. */
export function analysis() {
  const t = today();
  if (!cache || cache.t !== t) cache = { t, a: analyse(S.state, t) };
  return cache.a;
}

// ---- saving ---------------------------------------------------------------
let dirty = false, running = null, timer = null;
let unsaved = null; // encrypted record that could not be written; never readable data

async function write() {
  const { key, kdf, rev } = S;
  const rec = await seal(key, kdf, { state: S.state });
  try { S.rev = await store.saveVault(rec, rev); unsaved = null; } catch (e) {
    if (!(e instanceof store.Conflict)) unsaved = { rec, rev };
    throw e;
  }
}
export async function flush() {
  clearTimeout(timer);
  while (running) await running.catch(() => {});
  if (!dirty || !S.state) return;
  dirty = false;
  running = write();
  try { await running; } catch (e) { dirty = true; throw e; } finally { running = null; }
  if (dirty) return flush();
}
function saveSoon(ms) {
  dirty = true;
  clearTimeout(timer);
  const go = () => flush().catch((e) => {
    if (e instanceof store.Conflict) { dirty = false; alertLock('Daybook was changed in another window, so this one was locked to avoid overwriting it.'); } else toast('Not saved yet: ' + (e?.message || 'storage problem'), { label: 'Try again', run: () => saveSoon(0) }, 20000);
  });
  if (ms) timer = setTimeout(go, ms); else go();
}
let notice = '';
function alertLock(msg) { notice = msg; lock(); }
export const takeNotice = () => { const n = notice; notice = ''; return n; };

/**
 * The single way to change data. Checks the result, saves, and remembers how to undo.
 * key: changes with the same key in a row (typing) are undone together.
 */
export function change(fn, { undo = true, key = null, wait = 0, day = null, quiet = false } = {}) {
  const before = structuredClone(S.state);
  try {
    fn(S.state);
    if (day) tidyDay(S.state, day);
    validate(S.state);
  } catch (e) { S.state = before; cache = null; toast(e.message); return false; }
  if (undo && !(key && S.undo.at(-1)?.key === key)) { S.undo.push({ key, state: before }); if (S.undo.length > 25) S.undo.shift(); }
  cache = null;
  hideToast();
  saveSoon(wait);
  if (!quiet) S.refresh();
  return true;
}
export function undoLast() {
  const u = S.undo.pop();
  if (!u) return;
  S.state = u.state; cache = null; saveSoon(0); S.refresh();
}
export function restoreTo(state) { S.state = structuredClone(state); S.undo = []; cache = null; saveSoon(0); S.refresh(); }

// ---- opening and locking --------------------------------------------------
export const hasVault = async () => !!(await store.loadVault());

export async function create(passcode, state = null) {
  const kdf = newKdf(), key = await deriveKey(passcode, kdf);
  Object.assign(S, { key, kdf, rev: 0, undo: [], state: state ?? emptyState(today()) });
  cache = null; dirty = true;
  try { await flush(); } catch (e) { S.state = S.key = null; dirty = false; unsaved = null; throw e; }
  navigator.storage?.persist?.().catch(() => {});
}

export async function unlock(passcode) {
  const main = await store.loadVault();
  const held = unsaved && (main?.rev ?? 0) === unsaved.rev ? unsaved.rec : null;
  const rec = held ?? main;
  if (!rec) throw new Error('No saved data was found on this device.');
  const key = await deriveKey(passcode, rec.kdf);
  const { state: raw } = await open(key, rec);
  const state = migrate(raw);
  if (raw.schema !== SCHEMA) await store.keepBeforeUpgrade();
  Object.assign(S, { key, kdf: rec.kdf, rev: main?.rev ?? 0, undo: [], state });
  cache = null; dirty = false;
  if (held || raw.schema !== SCHEMA) saveSoon(0);
  navigator.storage?.persist?.().catch(() => {});
}

export async function changePasscode(oldPass, newPass) {
  await flush();
  const rec = await store.loadVault();
  await open(await deriveKey(oldPass, rec.kdf), rec);
  const old = { key: S.key, kdf: S.kdf };
  const kdf = newKdf(), key = await deriveKey(newPass, kdf);
  Object.assign(S, { key, kdf }); dirty = true;
  try { await flush(); } catch (e) { Object.assign(S, old); throw e; }
  await store.dropBeforeUpgrade();
}

export async function eraseEverything() {
  clearTimeout(timer); dirty = false; unsaved = null;
  while (running) await running.catch(() => {});
  S.state = S.key = S.kdf = null; S.undo = []; cache = null;
  await store.wipe();
}

let locking = null;
/** Save first, then drop the key and all readable data from memory and from the screen. */
export function lock() {
  if (!S.state || locking) return locking;
  cover(true);
  locking = (async () => {
    try { await flush(); } catch { try { await flush(); } catch { /* kept encrypted in "unsaved" and retried at the next unlock */ } }
    closeAllSheets(); hideToast();
    S.state = S.key = S.kdf = null; S.undo = []; cache = null; dirty = false;
    S.onlock();
    if (!document.hidden) cover(false);
  })().finally(() => { locking = null; });
  return locking;
}
export const cover = (on) => document.documentElement.classList.toggle('covered', on);

// ---- when to lock ---------------------------------------------------------
// While the share sheet or file picker is open the app may count as "in the background".
// That must not interrupt an export or import, so locking is held off for up to 5 minutes.
const HOLD = 5 * 60000;
let hold = 0, hiddenAt = 0, active = Date.now();
export const holdLock = () => { hold = Date.now() + HOLD; };
export const releaseLock = () => { hold = 0; active = Date.now(); if (document.hidden) lock(); };

export function watch() {
  const hide = () => {
    if (!S.state) return;
    hiddenAt = Date.now(); cover(true);
    if (Date.now() < hold) flush().catch(() => {}); else lock();
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return hide();
    if (S.state && hiddenAt && Date.now() - hiddenAt > HOLD) return lock();
    if (!locking) cover(false);
    active = Date.now(); if (S.state) S.refresh();
  });
  addEventListener('pagehide', hide);
  addEventListener('pageshow', () => { if (!document.hidden && !locking) cover(false); });
  for (const e of ['pointerdown', 'keydown', 'input', 'scroll']) addEventListener(e, () => { active = Date.now(); }, { capture: true, passive: true });
  let day = today();
  setInterval(() => {
    if (!S.state) return;
    if (Date.now() > hold && Date.now() - active > S.state.settings.autoLock * 60000) lock();
    else if (day !== today()) { day = today(); S.refresh(); }
  }, 2000);
}
export { WrongPasscode };
