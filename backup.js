// Backup files and CSV. No screen code in here.
import { checkSealed, deriveKey, open, seal } from './crypto.js';
import { migrate, validate, ITEMS, SEVERITY, flowLabel, CLOTS, MUCUS, OVTEST, SEX, MODULES, CATEGORIES } from './model.js';

const KIND = 'daybook-backup';
const MAX = 30 * 1024 * 1024;

export async function makeBackup(key, kdf, state, today) {
  validate(state);
  return JSON.stringify({ kind: KIND, ...(await seal(key, kdf, { exportedOn: today, state })) });
}

/** Checks everything and returns the contents. Never touches stored data. */
export async function readBackup(text, passcode) {
  if (text.length > MAX) throw new Error('This file is too large to be a Daybook backup.');
  let r;
  try { r = JSON.parse(text); } catch { throw new Error('This file is not a Daybook backup, or it is incomplete.'); }
  if (r?.kind !== KIND) throw new Error('This file is not a Daybook backup.');
  checkSealed(r);
  const inner = await open(await deriveKey(passcode, r.kdf), r);
  const state = validate(migrate(inner.state));
  return { state, exportedOn: inner.exportedOn ?? null };
}

const label = (list, id) => list.find((x) => x.id === id)?.label ?? '';
/** Quotes a cell, and stops spreadsheet apps from running text as a formula. */
export function csvCell(v) {
  let s = v === undefined || v === null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r;]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s;
}

export function makeCsv(state) {
  const cats = CATEGORIES.filter((c) => !state.settings.hidden.includes(c.id));
  const items = cats.flatMap((c) => c.items);
  const on = MODULES.filter((m) => state.settings.modules[m.id]).map((m) => m.id);
  const tag = (id) => state.tags.find((t) => t.id === id)?.name ?? '';
  const mod = {
    bbt: [['Temperature', (r) => r.bbt?.v], ['Temperature unit', (r) => r.bbt?.u]],
    mucus: [['Cervical mucus', (r) => label(MUCUS, r.mucus)]],
    ov: [['Ovulation test', (r) => label(OVTEST, r.ov)]],
    sex: [['Sexual activity', (r) => label(SEX, r.sex)], ['Pain during or after sex', (r) => (r.sexPain ? 'Yes' : '')]],
  };
  const extra = on.flatMap((m) => mod[m]);
  const head = ['Date', 'State', 'Plus or minus days', 'Flow', ...items.map((i) => i.label), 'Product changes', 'Clots', 'Leaks', 'Soaked hourly', 'Tags', 'Note', ...extra.map((e) => e[0])];
  const rows = Object.keys(state.days).sort().map((d) => {
    const r = state.days[d];
    return [d, 'Logged', '', r.flow ? flowLabel(r.flow) : '',
      ...items.map((i) => (r.s && i.id in r.s ? (SEVERITY[r.s[i.id]] || 'Logged') : '')),
      r.changes, label(CLOTS, r.clots), r.leaks ? 'Yes' : '', r.soak ? 'Yes' : '', (r.tags ?? []).map(tag).join(' | '), r.note, ...extra.map((e) => e[1](r))];
  });
  for (const e of state.estimates) rows.push([e.date, 'User estimate of period start', e.margin]);
  rows.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return '\uFEFF' + [head, ...rows].map((r) => Array.from({ length: head.length }, (_, i) => csvCell(r[i])).join(',')).join('\r\n') + '\r\n';
}
