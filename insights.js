// Summaries of what was logged. Descriptive only: no scores, no risk, no conditions.
import { addDays, daysBetween, toNum, fromNum, fmtDayYear, fmtDay } from './dates.js';
import { ITEMS, isPeriodFlow, FACTORS, MODULES } from './model.js';
import { analyse, median } from './predict.js';

export const inRange = (state, from, to) => Object.keys(state.days).filter((d) => d >= from && d <= to).sort();
const visible = (state, id) => ITEMS[id] && !state.settings.hidden.includes(ITEMS[id].cat);

/** How often each symptom was logged. "outOf" counts days with any entry, not all days. */
export function symptomCounts(state, from, to) {
  const ds = inRange(state, from, to), by = {};
  for (const d of ds) for (const [id, v] of Object.entries(state.days[d].s ?? {})) {
    if (!visible(state, id)) continue;
    const e = (by[id] ??= { id, label: ITEMS[id].label, days: 0, strong: 0, sev: !!ITEMS[id].sev });
    e.days++; if (v === 3) e.strong++;
  }
  return { outOf: ds.length, items: Object.values(by).sort((a, b) => b.days - a.days || a.label.localeCompare(b.label)) };
}

/** Everything logged about bleeding, one row per logged period. */
export function bleeding(state, an) {
  return an.periods.map((p) => {
    const ds = inRange(state, p.start, p.end), r = { start: p.start, end: p.end, length: p.length, known: p.known, changes: 0, changeDays: 0, most: 0, clots: 0, large: 0, leaks: 0, soak: 0, heavy: 0 };
    for (const d of ds) {
      const x = state.days[d];
      if (x.changes) { r.changes += x.changes; r.changeDays++; r.most = Math.max(r.most, x.changes); }
      if (x.clots === 'small' || x.clots === 'large') r.clots++;
      if (x.clots === 'large') r.large++;
      if (x.leaks) r.leaks++; if (x.soak) r.soak++; if (x.flow === 'heavy') r.heavy++;
    }
    return r;
  });
}

const PAIN = ['cramps', 'pelvic', 'back', 'bowelpain'];
export function pain(state, an, today) {
  const seen = PAIN.filter((id) => visible(state, id)), rows = seen.map((id) => ({ id, label: ITEMS[id].label, during: 0, outside: 0, strong: 0 }));
  const byDay = {}; // cycle day -> number of days with any pain logged
  for (const d of Object.keys(state.days)) {
    const r = state.days[d], bleedingDay = an.periods.some((p) => d >= p.start && d <= p.end);
    let any = false;
    rows.forEach((row) => { const v = r.s?.[row.id]; if (v === undefined) return; any = true; bleedingDay ? row.during++ : row.outside++; if (v === 3) row.strong++; });
    if (any) { const c = an.cycles.findLast((c) => c.start <= d); if (c) { const n = daysBetween(c.start, d) + 1; byDay[n] = (byDay[n] ?? 0) + 1; } }
  }
  const sexPain = state.settings.modules.sex ? Object.values(state.days).filter((r) => r.sexPain).length : null;
  return { rows: rows.filter((r) => r.during + r.outside), byDay, sexPain };
}

export function gaps(state, an, today) {
  const yearAgo = addDays(today, -365), recent = an.cycles.filter((c) => c.start > yearAgo && c.kind === 'logged');
  const lens = an.cycles.filter((c) => c.length !== null && !c.approx).map((c) => c.length);
  const acne = Object.keys(state.days).filter((d) => d > yearAgo && state.days[d].s?.acne !== undefined).length;
  return { starts: recent.length, lens, longest: lens.length ? Math.max(...lens) : null, shortest: lens.length ? Math.min(...lens) : null, acne: visible(state, 'acne') ? acne : null };
}

/** Mood by day. align 'start' counts from day 1; 'next' counts back from the following period. */
export function moodGrid(state, an, item, today, align = 'start') {
  const ids = item === 'any' ? ['low', 'irritable', 'anxious', 'swings'] : [item];
  const rows = [];
  for (const c of an.cycles) {
    const last = c.end ?? today; if (last < c.start) continue;
    if (align === 'next' && c.length === null) continue;
    const cells = []; let logged = 0;
    for (let n = toNum(c.start); n <= toNum(last); n++) {
      const d = fromNum(n), s = state.days[d]?.s ?? {};
      const vals = ids.filter((i) => i in s).map((i) => s[i]);
      const otherMood = Object.keys(s).some((i) => ITEMS[i]?.cat === 'mood');
      if (vals.length) logged++;
      cells.push({ date: d, day: align === 'next' ? n - toNum(c.nextStart) : n - toNum(c.start) + 1, v: vals.length ? Math.max(...vals) : null, other: !vals.length && otherMood, bleed: isPeriodFlow(state.days[d]?.flow) });
    }
    if (logged || cells.some((x) => x.other)) rows.push({ start: c.start, cells });
  }
  return { rows: rows.slice(-6), enough: rows.length >= 2 };
}

/** Calm prompts to talk to a clinician. Based only on bleeding length and the "soaked hourly" entry. */
export function carePrompts(state, an, today) {
  const out = [], p = an.periods.at(-1);
  if (p && p.length > 7 && daysBetween(p.end, today) <= 21) out.push({ id: 'long-' + p.start, kind: 'long', text: `You logged ${p.length} days of bleeding from ${fmtDay(p.start)}. Bleeding for more than 7 days is worth mentioning to a clinician.` });
  const soaked = Object.keys(state.days).filter((d) => state.days[d].soak && Math.abs(daysBetween(d, today)) <= 7).sort().at(-1);
  if (soaked) out.push({ id: 'soak-' + soaked, kind: 'soak', text: `You logged soaking a pad or tampon hourly on ${fmtDay(soaked)}. If that goes on for several hours, contact a clinician.` });
  return out.filter((x) => !state.dismissed[x.id]);
}
export const URGENT = 'Get urgent care now if heavy bleeding comes with fainting, chest pain or trouble breathing, or if pregnancy is possible. The emergency number in the EU is 112.';

/** The doctor summary as plain sections, sized to always fit one page. */
export function doctorSummary(state, from, to, today, opts = {}) {
  const an = analyse(state, today), inside = (d) => d >= from && d <= to;
  const cyc = an.cycles.filter((c) => inside(c.start));
  const full = cyc.filter((c) => c.length !== null && !c.approx && inside(c.nextStart));
  const lens = full.map((c) => c.length), ps = bleeding(state, an).filter((p) => inside(p.start));
  const known = ps.filter((p) => p.known);
  const sections = [], days = inRange(state, from, to);
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  sections.push({ title: 'Overview', rows: [
    ['Days with any entry', `${days.length} of ${daysBetween(from, to) + 1}`],
    ['Period starts logged', String(cyc.filter((c) => c.kind === 'logged').length)],
    ['Period starts estimated by the user', String(cyc.filter((c) => c.kind === 'estimate').length)],
    ['Cycle length (logged start to logged start)', lens.length ? `${lens.length === 1 ? lens[0] + ' days (1 cycle)' : `median ${median(lens)}, range ${Math.min(...lens)}–${Math.max(...lens)} days (${lens.length} cycles)`}` : 'No completed cycle in this range'],
    ['Bleeding length', known.length ? `median ${median(known.map((p) => p.length))}, longest ${Math.max(...known.map((p) => p.length))} days` : ps.length ? 'Start dates only' : 'None logged'],
    ['Spotting', plural(days.filter((d) => state.days[d].flow === 'spotting').length, 'day')],
  ] });
  const MAXC = 10, shown = cyc.slice(-MAXC);
  if (shown.length) {
    const rows = shown.map((c) => {
      const b = ps.find((p) => p.start === c.start), notes = c.factors.map((f) => FACTORS.find((x) => x.id === f).label.toLowerCase());
      if (b?.heavy) notes.unshift(plural(b.heavy, 'heavy day'));
      if (b?.soak) notes.unshift('soaked hourly');
      return [(c.kind === 'estimate' ? `~${fmtDayYear(c.start)} (estimate)` : fmtDayYear(c.start)), c.length === null ? 'ongoing' : `${c.approx ? '~' : ''}${c.length} days`, b ? (b.known ? plural(b.length, 'day') : b.logged === 1 || b.length === 1 ? 'start only' : `${b.length}+ days`) : '–', notes.join(', ') || '–'];
    });
    sections.push({ title: cyc.length > MAXC ? `Cycles (latest ${MAXC} of ${cyc.length})` : 'Cycles', head: ['Start', 'Cycle length', 'Bleeding', 'Logged alongside'], rows });
  }
  const sum = (k) => ps.reduce((a, p) => a + p[k], 0);
  if (sum('changes') || sum('clots') || sum('leaks') || sum('soak')) sections.push({ title: 'Bleeding details', rows: [
    ['Most product changes in one day', sum('changes') ? String(Math.max(...ps.map((p) => p.most))) : 'Not logged'],
    ['Days with clots (of these, large)', `${sum('clots')} (${sum('large')})`], ['Days with leaks', String(sum('leaks'))], ['Days soaking a product hourly', String(sum('soak'))]] });
  const sc = symptomCounts(state, from, to).items;
  if (sc.length) sections.push({ title: sc.length > 10 ? 'Symptoms (10 most often logged)' : 'Symptoms', head: ['Symptom', 'Days logged', 'Marked strong'], rows: sc.slice(0, 10).map((i) => [i.label, String(i.days), i.sev ? String(i.strong) : '–']) });
  if (opts.tags) {
    const n = {}; for (const d of days) for (const t of state.days[d].tags ?? []) n[t] = (n[t] ?? 0) + 1;
    const rows = Object.entries(n).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([t, k]) => [state.tags.find((x) => x.id === t)?.name ?? 'Removed tag', plural(k, 'day')]);
    if (rows.length) sections.push({ title: 'Own tags', rows });
  }
  if (opts.modules) {
    const rows = MODULES.filter((m) => state.settings.modules[m.id]).map((m) => [m.label, `${plural(days.filter((d) => state.days[d][m.id] !== undefined).length, 'day')} logged${m.id === 'ov' ? `, ${days.filter((d) => state.days[d].ov === 'pos').length} positive` : ''}`]);
    if (rows.length) sections.push({ title: 'Optional tracking', rows });
  }
  return { title: 'Menstrual cycle summary', sub: `${fmtDayYear(from)} – ${fmtDayYear(to)}`, sections,
    foot: 'Self-recorded in a personal tracker and not medically validated. Days or symptoms that were not logged are unknown, not absent.' + (sections.some((x) => x.title === 'Optional tracking') ? ' Fertility entries are not contraception and do not confirm ovulation.' : '') };
}
