// What gets stored, how it is checked, and how older versions are upgraded.
import { isDate } from './dates.js';

export const SCHEMA = 1;

export const FLOWS = [
  { id: 'none', label: 'None' },
  { id: 'spotting', label: 'Spotting' },
  { id: 'light', label: 'Light' },
  { id: 'medium', label: 'Medium' },
  { id: 'heavy', label: 'Heavy' },
];
// 'period' = a period day added without a flow level (for example when filling in past dates).
export const PERIOD_FLOWS = ['period', 'light', 'medium', 'heavy'];
export const flowLabel = (f) => (f === 'period' ? 'Period (level not noted)' : f === 'none' ? 'No bleeding' : FLOWS.find((x) => x.id === f)?.label ?? f);
export const isPeriodFlow = (f) => PERIOD_FLOWS.includes(f);

export const SEVERITY = ['', 'Mild', 'Moderate', 'Strong'];

const sev = (id, label) => ({ id, label, sev: true });
const one = (id, label) => ({ id, label });
export const CATEGORIES = [
  { id: 'cramps', label: 'Cramps and pain', items: [sev('cramps', 'Cramps'), sev('pelvic', 'Pelvic pain'), sev('back', 'Back pain')] },
  { id: 'headache', label: 'Headache / migraine', items: [sev('headache', 'Headache'), sev('migraine', 'Migraine')] },
  { id: 'bloating', label: 'Bloating', items: [sev('bloating', 'Bloating')] },
  { id: 'acne', label: 'Acne', items: [sev('acne', 'Acne')] },
  { id: 'mood', label: 'Mood', items: [one('calm', 'Calm'), one('good', 'Good'), sev('low', 'Low mood'), sev('irritable', 'Irritable'), sev('anxious', 'Anxious'), sev('swings', 'Mood swings')] },
  { id: 'energy', label: 'Energy', single: true, items: [one('energy_low', 'Low energy'), one('energy_ok', 'Usual energy'), one('energy_high', 'High energy')] },
  { id: 'sleep', label: 'Sleep', single: true, items: [one('sleep_poor', 'Poor sleep'), one('sleep_ok', 'OK sleep'), one('sleep_good', 'Good sleep')] },
  { id: 'digestion', label: 'Digestion', items: [sev('nausea', 'Nausea'), sev('constipation', 'Constipation'), sev('diarrhoea', 'Diarrhoea'), sev('bowelpain', 'Painful bowel movement')] },
];
export const ITEMS = Object.fromEntries(CATEGORIES.flatMap((c) => c.items.map((i) => [i.id, { ...i, cat: c.id, single: !!c.single }])));

export const CLOTS = [{ id: 'none', label: 'No clots' }, { id: 'small', label: 'Small clots' }, { id: 'large', label: 'Large clots' }];

export const MODULES = [
  { id: 'bbt', label: 'Basal body temperature' },
  { id: 'mucus', label: 'Cervical mucus' },
  { id: 'ov', label: 'Ovulation tests' },
  { id: 'sex', label: 'Sexual activity' },
];
export const MUCUS = [{ id: 'dry', label: 'Dry' }, { id: 'sticky', label: 'Sticky' }, { id: 'creamy', label: 'Creamy' }, { id: 'watery', label: 'Watery' }, { id: 'eggwhite', label: 'Clear, stretchy' }];
export const OVTEST = [{ id: 'neg', label: 'Negative' }, { id: 'pos', label: 'Positive' }, { id: 'unclear', label: 'Unclear' }];
export const SEX = [{ id: 'yes', label: 'Yes' }, { id: 'protected', label: 'With protection' }, { id: 'unprotected', label: 'Without protection' }, { id: 'solo', label: 'Solo' }];
export const NOT_CONTRACEPTION = 'This is not contraception. It cannot confirm ovulation or tell you when pregnancy is possible.';

export const VIEWS = [
  { id: 'gaps', label: 'Cycle length, gaps and skin', about: 'Relevant if you are discussing PCOS with a clinician.' },
  { id: 'pain', label: 'Pain by cycle day', about: 'Relevant if you are discussing endometriosis or period pain with a clinician.' },
  { id: 'mood', label: 'Mood by day', about: 'Relevant if you are discussing PMDD or premenstrual changes with a clinician.' },
  { id: 'heavy', label: 'Bleeding details', about: 'Relevant if you are discussing heavy bleeding with a clinician.' },
];

export const FACTORS = [
  { id: 'stress', label: 'Stress' }, { id: 'illness', label: 'Illness' }, { id: 'medication', label: 'Medication' },
  { id: 'contraception', label: 'Hormonal contraception' }, { id: 'postpartum', label: 'Postpartum' }, { id: 'perimenopause', label: 'Perimenopause' },
];
export const PAUSE_REASONS = [
  { id: 'none', label: 'No reason given' }, { id: 'pregnancy', label: 'Pregnancy' }, { id: 'postpartum', label: 'Postpartum' },
  { id: 'contraception', label: 'Hormonal contraception' }, { id: 'other', label: 'Something else' },
];

export function emptyState(today) {
  return {
    schema: SCHEMA,
    created: today,
    days: {},
    estimates: [],
    cycleMarks: {},
    gapAnswers: {},
    pauses: [],
    tags: [],
    dismissed: {},
    lastBackup: null,
    backupSnooze: null,
    settings: {
      setupDone: false,
      hidden: [],
      favorites: ['cramps', 'headache', 'bloating', 'low'],
      modules: { bbt: false, mucus: false, ov: false, sex: false },
      views: { gaps: false, pain: false, mood: false, heavy: false },
      autoLock: 2,
      theme: 'auto',
      tempUnit: 'C',
    },
  };
}

export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');

/** Remove a day record that no longer holds anything. */
export function tidyDay(state, date) {
  const r = state.days[date];
  if (!r) return;
  if (r.last && !isPeriodFlow(r.flow)) delete r.last;
  if (r.s && !Object.keys(r.s).length) delete r.s;
  if (r.tags && !r.tags.length) delete r.tags;
  for (const k of Object.keys(r)) if (r[k] === undefined || r[k] === null || r[k] === '' || r[k] === false) delete r[k];
  if (!Object.keys(r).length) delete state.days[date];
}

/** Mark every day in a range as a period day. Days that already have a flow level keep it. */
export function addPeriodRange(state, from, to, dates) {
  const kept = [], changed = [];
  for (const d of dates) {
    const r = (state.days[d] ??= {});
    if (isPeriodFlow(r.flow)) kept.push(d);
    else { if (r.flow) changed.push(d); r.flow = 'period'; }
  }
  return { kept, changed };
}

/** The user says a period ended on a given day. Empty days before it become period days; days already logged keep what they say. */
export function setPeriodEnd(state, dates) {
  dates.forEach((d, i) => {
    const r = (state.days[d] ??= {}), end = i === dates.length - 1;
    if (!r.flow || (end && !isPeriodFlow(r.flow))) r.flow = 'period';
    if (end) r.last = true; else delete r.last;
  });
}

/** Fill in only what is not logged yet. Notes, bleeding details and optional modules are not copied. */
export function copyDay(state, from, to) {
  const src = state.days[from];
  if (!src) return false;
  const dst = (state.days[to] ??= {});
  if (src.flow && !dst.flow) dst.flow = src.flow;
  for (const [id, v] of Object.entries(src.s ?? {})) {
    dst.s ??= {};
    if (id in dst.s) continue;
    const it = ITEMS[id];
    if (it?.single && Object.keys(dst.s).some((o) => ITEMS[o]?.cat === it.cat)) continue;
    dst.s[id] = v;
  }
  if (src.tags) dst.tags = [...new Set([...(dst.tags ?? []), ...src.tags])];
  tidyDay(state, to);
  return true;
}

// ---- upgrades -------------------------------------------------------------
// Each step turns version N into N+1. Steps may add or reshape, never drop, entries.
export const MIGRATIONS = {};

export function migrate(raw, steps = MIGRATIONS, target = SCHEMA) {
  if (!raw || typeof raw !== 'object' || !Number.isInteger(raw.schema)) throw new Error('This does not look like Daybook data.');
  if (raw.schema > target) throw new Error('This data was saved by a newer version of the app. Update the app first.');
  let s = structuredClone(raw);
  while (s.schema < target) {
    const step = steps[s.schema];
    if (!step) throw new Error('No upgrade path from data version ' + s.schema);
    const before = Object.keys(s.days ?? {}).length, v = s.schema;
    s = step(s);
    s.schema = v + 1;
    if (Object.keys(s.days ?? {}).length < before) throw new Error('Upgrade stopped: it would have lost entries.');
  }
  return s;
}

// ---- validation -----------------------------------------------------------
const bad = (what) => { throw new Error('The data is damaged or not valid (' + what + ').'); };
const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
const isStr = (s, max) => typeof s === 'string' && s.length <= max;
const inList = (list, v) => list.some((x) => x.id === v);

/** Throws if anything is malformed. Returns the same object if it is fine. */
export function validate(s) {
  if (!isObj(s) || s.schema !== SCHEMA) bad('version');
  if (!isDate(s.created)) bad('created');
  if (!isObj(s.days)) bad('days');
  for (const [d, r] of Object.entries(s.days)) {
    if (!isDate(d) || !isObj(r)) bad('day ' + d.slice(0, 12));
    if (r.flow !== undefined && r.flow !== 'period' && !inList(FLOWS, r.flow)) bad('flow');
    if (r.s !== undefined) {
      if (!isObj(r.s)) bad('symptoms');
      for (const [k, v] of Object.entries(r.s)) if (!Object.hasOwn(ITEMS, k) || !Number.isInteger(v) || v < 0 || v > 3) bad('symptom');
    }
    if (r.tags !== undefined && (!Array.isArray(r.tags) || !r.tags.every((t) => isStr(t, 40)))) bad('tags');
    if (r.note !== undefined && !isStr(r.note, 20000)) bad('note');
    if (r.changes !== undefined && (!Number.isInteger(r.changes) || r.changes < 0 || r.changes > 99)) bad('product changes');
    if (r.clots !== undefined && !inList(CLOTS, r.clots)) bad('clots');
    for (const k of ['leaks', 'soak', 'sexPain', 'last']) if (r[k] !== undefined && typeof r[k] !== 'boolean') bad(k);
    if (r.bbt !== undefined && (!isObj(r.bbt) || !Number.isFinite(r.bbt.v) || !['C', 'F'].includes(r.bbt.u))) bad('temperature');
    if (r.mucus !== undefined && !inList(MUCUS, r.mucus)) bad('mucus');
    if (r.ov !== undefined && !inList(OVTEST, r.ov)) bad('ovulation test');
    if (r.sex !== undefined && !inList(SEX, r.sex)) bad('sexual activity');
  }
  if (!Array.isArray(s.estimates)) bad('estimates');
  for (const e of s.estimates) if (!isObj(e) || !isStr(e.id, 40) || !isDate(e.date) || !Number.isInteger(e.margin) || e.margin < 0 || e.margin > 31) bad('estimate');
  if (!isObj(s.cycleMarks)) bad('cycle marks');
  for (const [d, m] of Object.entries(s.cycleMarks)) if (!isDate(d) || !isObj(m) || !Array.isArray(m.factors) || !m.factors.every((x) => inList(FACTORS, x)) || typeof m.exclude !== 'boolean') bad('cycle mark');
  if (!isObj(s.gapAnswers)) bad('gap answers');
  for (const [d, a] of Object.entries(s.gapAnswers)) if (!isDate(d) || !['real', 'missed', 'unsure'].includes(a)) bad('gap answer');
  if (!Array.isArray(s.pauses)) bad('pauses');
  for (const p of s.pauses) if (!isObj(p) || !isDate(p.from) || (p.to !== null && !isDate(p.to)) || !inList(PAUSE_REASONS, p.reason) || typeof p.exclude !== 'boolean') bad('pause');
  if (!Array.isArray(s.tags)) bad('tag list');
  for (const t of s.tags) if (!isObj(t) || !isStr(t.id, 40) || !isStr(t.name, 60)) bad('tag');
  if (!isObj(s.dismissed)) bad('dismissed');
  for (const k of ['lastBackup', 'backupSnooze']) if (s[k] !== null && !isDate(s[k])) bad(k);
  const t = s.settings;
  if (!isObj(t) || !Array.isArray(t.hidden) || !Array.isArray(t.favorites) || !isObj(t.modules) || !isObj(t.views)) bad('settings');
  if (![1, 2, 5, 10].includes(t.autoLock) || !['auto', 'light', 'dark'].includes(t.theme) || !['C', 'F'].includes(t.tempUnit)) bad('settings');
  return s;
}
