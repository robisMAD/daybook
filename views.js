// The three tabs: Today, Calendar, Insights.
import { S, change, analysis, today } from './core.js';
import { h, btn, iconBtn, linkRow, openSheet, chip, choices, toggle } from './ui.js';
import { addDays, daysBetween, fmtDay, fmtDayYear, fmtLong, fmtMonth, fmtRange, weekday } from './dates.js';
import { ITEMS, SEVERITY, flowLabel, isPeriodFlow, CLOTS, MUCUS, OVTEST, SEX, FACTORS, VIEWS, NOT_CONTRACEPTION, PAUSE_REASONS } from './model.js';
import { explain, median, RULES } from './predict.js';
import { openDay, openRange, openEstimates, openGap } from './log.js';
import { symptomCounts, bleeding, pain, gaps, moodGrid, carePrompts, URGENT } from './insights.js';

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const by = (list, id) => list.find((x) => x.id === id)?.label;

export function whySheet() {
  openSheet({ title: 'Why this estimate?', render: () => [h('ul', { class: 'plainlist' }, explain(analysis().forecast, fmtDayYear).map((t) => h('li', null, t)))] });
}

/** Short readable list of what is logged on a day. */
function daySummary(date) {
  const r = S.state.days[date], hid = S.state.settings.hidden, m = S.state.settings.modules; if (!r) return [];
  const out = [];
  if (r.flow) out.push(flowLabel(r.flow));
  for (const [id, v] of Object.entries(r.s ?? {})) if (!hid.includes(ITEMS[id].cat)) out.push(ITEMS[id].label + (v ? `, ${SEVERITY[v].toLowerCase()}` : ''));
  if (r.changes !== undefined) out.push(plural(r.changes, 'product change'));
  if (r.clots) out.push(by(CLOTS, r.clots)); if (r.leaks) out.push('Leaks'); if (r.soak) out.push('Soaked hourly');
  for (const t of r.tags ?? []) out.push(S.state.tags.find((x) => x.id === t)?.name ?? 'Tag');
  if (m.bbt && r.bbt) out.push(`${r.bbt.v} °${r.bbt.u}`); if (m.mucus && r.mucus) out.push('Mucus: ' + by(MUCUS, r.mucus).toLowerCase());
  if (m.ov && r.ov) out.push('Ovulation test: ' + by(OVTEST, r.ov).toLowerCase()); if (m.sex && r.sex) out.push('Sexual activity: ' + by(SEX, r.sex).toLowerCase());
  if (r.note) out.push('Note');
  return out;
}

function forecastText(a) {
  const f = a.forecast;
  if (f.status === 'paused') return { big: 'Paused', small: `Since ${fmtDay(a.pause.from)}${a.pause.reason !== 'none' ? ` · ${by(PAUSE_REASONS, a.pause.reason)}` : ''}. Logging works as usual.` };
  if (f.status === 'no-start') return { big: 'Nothing to count from yet', small: 'Log or estimate a period start to begin.' };
  if (f.status === 'gap') return { big: 'Waiting for a missing period', small: 'Add it, or a rough estimate, to continue.' };
  if (!f.from) return { big: 'Still learning', small: 'A range appears after the first completed cycle.' };
  const learning = f.status === 'learning' ? `Still learning: ${plural(f.n, 'completed cycle')} so far, so this is very broad.` : f.wide ? 'A wide range, because your cycles vary.' : `From your last ${f.n} usable cycles.`;
  if (f.passed) return { big: fmtRange(f.from, f.to), small: 'That range has passed with no new period logged. Cycles can run longer than earlier ones.', range: true };
  return { big: fmtRange(f.from, f.to), small: learning, range: true };
}

function ruler(a) {
  const f = a.forecast, c = a.current; if (!c || a.cycleDay < 1) return null;
  const max = Math.max(a.cycleDay, f.hi ? f.hi + c.margin + 1 : 0, 14) + 1, pct = (d) => `${(d / max) * 100}%`;
  const p = c.period;
  return h('div', { class: 'ruler', 'aria-hidden': 'true' },
    h('div', { class: 'track' },
      p && h('span', { class: 'seg logged', pos: { left: 0, width: pct(p.length) } }),
      !p && h('span', { class: 'seg est', pos: { left: 0, width: pct(Math.max(1, c.margin)) } }),
      f.from && h('span', { class: 'seg fc', pos: { left: pct(daysBetween(c.start, f.from)), width: pct(daysBetween(f.from, f.to) + 1) } }),
      h('span', { class: 'now', pos: { left: pct(a.cycleDay - 0.5) } })),
    h('div', { class: 'ends' }, h('span', null, (p ? '' : '~') + fmtDay(c.start)), h('span', null, f.to ? fmtDay(f.to) : '')));
}

export function renderToday() {
  const a = analysis(), t = today(), f = forecastText(a), log = daySummary(t), st = S.state;
  const lastSafe = st.lastBackup ?? st.created, stale = Object.keys(st.days).length > 0 && daysBetween(lastSafe, t) >= 30 && (!st.backupSnooze || st.backupSnooze <= t);
  const care = carePrompts(st, a, t);
  return [
    h('p', { class: 'date' }, fmtLong(t)),
    h('section', { class: 'hero', 'aria-label': 'Current cycle' },
      a.current && a.cycleDay > 0
        ? h('p', { class: 'dayno' }, a.current.kind === 'estimate' ? 'About day ' : 'Day ', h('strong', null, a.cycleDay))
        : h('p', { class: 'dayno quiet' }, 'No start date yet'),
      a.current && h('p', { class: 'sub' }, a.current.kind === 'estimate' ? `Counted from your estimate, around ${fmtDay(a.current.start)}` : `Counted from ${fmtDay(a.current.start)}`),
      ruler(a)),
    care.map((c) => h('section', { class: 'card care' }, h('p', null, c.text), h('p', null, URGENT), btn('Hide this', () => change((s) => { s.dismissed[c.id] = true; }), { class: 'plain' }))),
    h('section', { class: 'card fcard' }, h('h2', null, h('span', { class: 'key fc', 'aria-hidden': 'true' }), 'Forecast: next period may start'), h('p', { class: f.range ? 'range' : 'range words' }, f.big), h('p', { class: 'sub' }, f.small), btn('Why this estimate?', whySheet, { class: 'plain' })),
    a.askAbout.slice(-1).map((c) => h('section', { class: 'card' }, h('p', null, c.length === null ? `It has been ${daysBetween(c.start, t)} days since the last start. Was a period missed in the log?` : `There is a ${c.length}-day gap from ${fmtDayYear(c.start)}. Was a period missed in the log?`), btn('Answer', () => openGap(c)))),
    h('section', { class: 'card' }, h('h2', null, h('span', { class: 'key logged', 'aria-hidden': 'true' }), 'Logged today'), log.length ? h('ul', { class: 'tagsline' }, log.map((x) => h('li', null, x))) : h('p', { class: 'sub' }, 'Nothing logged yet.')),
    stale && h('section', { class: 'card' }, h('p', null, st.lastBackup ? `Your last backup was ${daysBetween(st.lastBackup, t)} days ago.` : 'You have no backup yet. If this app is removed, the data goes with it.'), h('div', { class: 'inline' }, btn('Back up', () => S.openBackup()), btn('In a week', () => change((s) => { s.backupSnooze = addDays(t, 7); }), { class: 'plain' }))),
    h('div', { class: 'logbar' }, btn('Log', () => openDay(), { class: 'primary log', 'aria-label': 'Log today' })),
  ];
}

// ---- calendar -------------------------------------------------------------
let month = null;
export const resetViews = () => { month = null; moodItem = 'any'; moodAlign = 'next'; };
const NAME = { logged: 'period, logged', spot: 'spotting, logged', est: 'your estimate of a period start', fc: 'forecast: period may start' };

export function renderCalendar() {
  const a = analysis(), t = today(), f = a.forecast; month ??= t.slice(0, 8) + '01';
  const est = {}; for (const e of S.state.estimates) if (!a.covered.includes(e.id)) for (let i = -e.margin; i <= e.margin; i++) est[addDays(e.date, i)] = i === 0 ? 2 : 1;
  const lead = weekday(month), next = (addDays(month, 31)).slice(0, 8) + '01', prev = addDays(month, -1).slice(0, 8) + '01', n = daysBetween(month, next);
  const cells = Array.from({ length: n }, (_, i) => {
    const d = addDays(month, i), r = S.state.days[d], future = d > t;
    let kind = null, tag = '';
    if (isPeriodFlow(r?.flow)) { kind = 'logged'; tag = { period: 'Per', light: 'Light', medium: 'Med', heavy: 'Heavy' }[r.flow]; }
    else if (r?.flow === 'spotting') { kind = 'spot'; tag = 'Spot'; }
    else if (est[d]) { kind = 'est'; tag = 'Est'; }
    else if (f.from && d >= f.from && d <= f.to && d >= t) { kind = 'fc'; tag = 'Fcst'; }
    const sum = daySummary(d), other = sum.filter((x) => !r?.flow || x !== flowLabel(r.flow)).length;
    const label = [fmtLong(d), d === t && 'today', kind && NAME[kind], ...sum].filter(Boolean).join(', ') + (sum.length || future ? '' : ', nothing logged');
    return h('button', { type: 'button', class: `cell ${kind ?? ''}${d === t ? ' today' : ''}${future ? ' future' : ''}`, 'aria-label': label, 'aria-current': d === t ? 'date' : null, 'data-k': 'c' + d, onclick: () => (future && !r ? futureInfo(d, kind) : openDay(d)) },
      h('span', { class: 'num' }, i + 1), h('span', { class: 'lab', 'aria-hidden': 'true' }, tag), other > 0 && h('span', { class: 'more-dot', 'aria-hidden': 'true' }));
  });
  const go = (m) => { month = m; S.refresh(); };
  return [
    h('div', { class: 'monthnav' }, iconBtn('left', 'Previous month', () => go(prev), { 'data-k': 'pm' }), h('h2', { 'aria-live': 'polite' }, fmtMonth(month)), iconBtn('right', 'Next month', () => go(next), { 'data-k': 'nm' })),
    h('div', { class: 'grid heads', 'aria-hidden': 'true' }, ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((x) => h('span', null, x))),
    h('div', { class: 'grid', role: 'group', 'aria-label': fmtMonth(month) }, Array.from({ length: lead }, () => h('span')), cells),
    month.slice(0, 7) !== t.slice(0, 7) && btn('Back to this month', () => go(null), { class: 'plain' }),
    h('ul', { class: 'legend' }, h('li', null, h('span', { class: 'key logged' }), 'Logged period'), h('li', null, h('span', { class: 'key spot' }), 'Logged spotting'), h('li', null, h('span', { class: 'key est' }), 'Your estimate'), h('li', null, h('span', { class: 'key fc' }), 'Forecast'), h('li', null, h('span', { class: 'key dot' }), 'Other entries')),
    h('div', { class: 'card list' }, linkRow('Add a past period', 'For dates you are sure about', () => openRange()), linkRow('Add an estimate', 'For “around the 5th”', () => openEstimates())),
  ];
}
function futureInfo(d, kind) {
  openSheet({ title: fmtLong(d), cls: 'small', render: () => [h('p', null, kind === 'fc' ? 'This day is inside the forecast range. A period may start on any day in the range, or outside it.' : 'This day is in the future, so there is nothing to log yet.')], foot: (s) => [kind === 'fc' && btn('Why this estimate?', () => { s.close(); whySheet(); }), btn('Done', () => s.close(), { class: 'primary' })] });
}

// ---- insights -------------------------------------------------------------
let moodItem = 'any', moodAlign = 'next';
const LEFT = { estimate: 'uses an estimate', marked: 'left out by you', paused: 'overlaps a pause', gap: 'possible missed period' };

export function cycleSheet(start) {
  const find = () => analysis().cycles.find((c) => c.start === start);
  openSheet({
    title: () => `Cycle from ${fmtDayYear(start)}`,
    render(s) {
      const c = find(); if (!c) return [h('p', null, 'This cycle changed because its dates were edited.')];
      const m = S.state.cycleMarks[start] ?? { factors: c.factors, exclude: c.leftOut === 'marked' };
      const set = (x) => { change((st) => { const v = { ...m, ...x }; for (const k of Object.keys(st.cycleMarks)) if (Math.abs(daysBetween(k, start)) <= 7 && k !== start && !analysis().cycles.some((o) => o.start === k)) delete st.cycleMarks[k]; if (v.factors.length || v.exclude) st.cycleMarks[start] = v; else delete st.cycleMarks[start]; }); s.update(); };
      return [
        h('p', null, c.kind === 'estimate' ? `Start is your estimate, ± ${c.margin} days. ` : 'Start is logged. ', c.length === null ? 'This cycle is still going.' : `It lasted ${c.approx ? 'about ' : ''}${c.length} days.`, c.period && ` Bleeding was logged across ${plural(c.period.length, 'day')}.`),
        c.leftOut && h('p', null, `Not used in forecasts: ${LEFT[c.leftOut]}.`),
        h('h3', null, 'Affected by'), h('div', { class: 'choices', role: 'group', 'aria-label': 'Affected by' }, FACTORS.map((x) => chip(x.label, m.factors.includes(x.id), () => set({ factors: m.factors.includes(x.id) ? m.factors.filter((i) => i !== x.id) : [...m.factors, x.id] }), { 'data-k': x.id }))),
        toggle('Leave out of forecasts', m.exclude, (v) => set({ exclude: v }), 'Your entries stay. Only the calculation changes.'),
        c.longGap && btn(c.gapAnswer ? 'Change your answer about the gap' : 'Was a period missed?', () => { s.close(); openGap(c); }),
        h('p', { class: 'hint' }, 'If this was not a period, open the days and change their flow to Spotting or None.'),
        btn('Open the first day', () => { s.close(); openDay(start); }),
      ];
    },
  });
}

function cycleBars(a) {
  const list = a.cycles.slice(-12).reverse(), t = today(), len = (c) => Math.max(1, c.length ?? daysBetween(c.start, t) + 1), max = Math.max(...list.map(len));
  return h('div', { class: 'bars' }, list.map((c) => {
    const w = (n) => `${(n / max) * 100}%`, state = c.length === null ? `day ${len(c)}, ongoing` : `${c.approx ? 'about ' : ''}${c.length} days`;
    return h('button', { type: 'button', class: 'bar', 'data-k': 'cy' + c.start, onclick: () => cycleSheet(c.start) },
      h('span', { class: 'barhead' }, h('span', null, (c.kind === 'estimate' ? '~' : '') + fmtDayYear(c.start)), h('span', null, state)),
      h('span', { class: `barline ${c.approx ? 'approx' : ''} ${c.length === null ? 'open' : ''}`, pos: { width: w(len(c)) }, 'aria-hidden': 'true' }, c.period && h('span', { class: 'bleed', pos: { width: `${Math.min(100, (c.period.length / len(c)) * 100)}%` } })),
      (c.leftOut || c.factors.length > 0) && h('small', null, [...c.factors.map((f) => by(FACTORS, f)), c.leftOut && `not used: ${LEFT[c.leftOut]}`].filter(Boolean).join(' · ')));
  }));
}

const stat = (k, v) => h('div', { class: 'stat' }, h('dt', null, k), h('dd', null, v));
const table = (head, rows) => h('div', { class: 'scroll', tabindex: 0, role: 'region', 'aria-label': 'Table: ' + head.join(', ') }, h('table', null, h('thead', null, h('tr', null, head.map((x) => h('th', { scope: 'col' }, x)))), h('tbody', null, rows.map((r) => h('tr', null, r.map((x, i) => (i ? h('td', null, x) : h('th', { scope: 'row' }, x))))))));
const card = (title, ...kids) => h('section', { class: 'card' }, h('h2', null, title), kids);

function moodCard(a) {
  const g = moodGrid(S.state, a, moodItem, today(), moodAlign), opts = [{ id: 'any', label: 'Any of these' }, ...['low', 'irritable', 'anxious', 'swings'].map((id) => ({ id, label: ITEMS[id].label }))];
  const ctl = [choices('Mood', opts, moodItem, (v) => { moodItem = v; S.refresh(); }, { allowClear: false, k: 'mi' }), choices('Line up by', [{ id: 'next', label: 'Days before next period' }, { id: 'start', label: 'Day of cycle' }], moodAlign, (v) => { moodAlign = v; S.refresh(); }, { allowClear: false, k: 'ma' })];
  let body;
  if (!g.enough) body = h('p', null, `This view needs mood logged in at least 2 ${moodAlign === 'next' ? 'completed ' : ''}cycles. Logged so far: ${g.rows.length}.`);
  else {
    let lo = Math.min(...g.rows.map((r) => r.cells[0].day)); const hi = Math.max(...g.rows.map((r) => r.cells.at(-1).day)); if (moodAlign === 'next') lo = Math.max(lo, -45);
    const cols = Array.from({ length: Math.min(hi, lo + 119) - lo + 1 }, (_, i) => lo + i);
    body = [h('div', { class: 'scroll', tabindex: 0, role: 'region', 'aria-label': 'Mood by day, scrolls sideways' }, h('table', { class: 'moodgrid' }, h('caption', { class: 'visually-hidden' }, 'Mood by day for each cycle'), h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Start'), cols.map((c) => h('th', { scope: 'col' }, c)))),
      h('tbody', null, g.rows.map((r) => { const m = new Map(r.cells.map((c) => [c.day, c])); return h('tr', null, h('th', { scope: 'row' }, fmtDay(r.start)), cols.map((d) => { const c = m.get(d); if (!c) return h('td', { class: 'none' }); return h('td', { class: `${c.v !== null ? 'm' + c.v : ''}${c.bleed ? ' bleed' : ''}`, 'aria-label': `${fmtDay(c.date)}: ${c.v !== null ? SEVERITY[c.v] || 'logged, no severity' : c.other ? 'other mood logged' : 'not logged'}${c.bleed ? ', period' : ''}` }, c.v !== null ? c.v || '✓' : c.other ? '○' : '·'); })); })))),
    h('p', { class: 'hint' }, '1 mild, 2 moderate, 3 strong, ✓ logged without severity, ○ only other moods logged, · not logged. Underlined days are logged period days.')];
  }
  const out = card('Mood by day', ctl, body);
  // Counting back from the next period: start at the end, where the days before it are.
  if (moodAlign === 'next') queueMicrotask(() => { const s = out.querySelector('.scroll'); if (s) s.scrollLeft = s.scrollWidth; });
  return out;
}

function bbtCard(a) {
  const c = a.current; if (!c) return null;
  const u = S.state.settings.tempUnit, conv = (b) => (b.u === u ? b.v : u === 'C' ? ((b.v - 32) * 5) / 9 : (b.v * 9) / 5 + 32);
  const pts = Object.keys(S.state.days).filter((d) => d >= c.start && S.state.days[d].bbt).sort().map((d) => ({ d, x: daysBetween(c.start, d) + 1, y: conv(S.state.days[d].bbt) }));
  if (pts.length < 2) return h('p', null, `Temperature: ${plural(pts.length, 'reading')} this cycle. The line appears from 2 readings.`);
  const ys = pts.map((p) => p.y), lo = Math.min(...ys) - 0.1, hi = Math.max(...ys) + 0.1, mx = Math.max(14, pts.at(-1).x), X = (x) => 38 + ((x - 1) / (mx - 1)) * 270, Y = (y) => 12 + ((hi - y) / (hi - lo)) * 100;
  return h('figure', null, h('svg', { viewBox: '0 0 320 140', class: 'chart', role: 'img', 'aria-label': `Temperature this cycle, ${plural(pts.length, 'reading')}, from ${Math.min(...ys).toFixed(2)} to ${Math.max(...ys).toFixed(2)} °${u}` },
    [hi, lo].map((y) => h('text', { x: 0, y: Y(y) + 4 }, y.toFixed(1))), h('line', { x1: 38, x2: 308, y1: 118, y2: 118, class: 'axis' }), h('text', { x: 38, y: 134 }, 'Day 1'), h('text', { x: 308, y: 134, 'text-anchor': 'end' }, `Day ${mx}`),
    pts.slice(1).map((p, i) => p.x - pts[i].x === 1 && h('line', { x1: X(pts[i].x), y1: Y(pts[i].y), x2: X(p.x), y2: Y(p.y), class: 'line' })), pts.map((p) => h('circle', { cx: X(p.x), cy: Y(p.y), r: 3, class: 'pt' }))),
  h('figcaption', { class: 'hint' }, `Temperature in °${u}. Gaps are days with no reading.`));
}

export function renderInsights() {
  const a = analysis(), st = S.state, t = today(), v = st.settings.views, m = st.settings.modules, out = [];
  const lens = a.cycles.filter((c) => c.length !== null && !c.approx).map((c) => c.length);
  if (!Object.keys(st.days).length && !st.estimates.length) return [h('div', { class: 'empty' }, h('h2', null, 'Nothing to show yet'), h('p', null, 'This page describes what you have logged. Fill in past dates to get started sooner.'), btn('Add a past period', () => openRange(), { class: 'primary' }))];
  out.push(card('Cycles', a.cycles.length ? [
    h('dl', { class: 'stats' }, stat('Middle length', lens.length ? `${median(lens)} days` : '–'), stat('Shortest to longest', lens.length ? (lens.length > 1 ? `${Math.min(...lens)} to ${Math.max(...lens)}` : `${lens[0]} only`) : '–'), stat('Middle bleeding length', a.periods.length ? plural(median(a.periods.map((p) => p.length)), 'day') : '–')),
    a.usable.length < RULES.minCycles && h('p', { class: 'sub' }, `Still learning: ${plural(a.usable.length, 'usable completed cycle')} so far.`), cycleBars(a),
    h('p', { class: 'hint' }, 'Solid part: logged bleeding. Dashed outline: uses an estimate. Tap a cycle to mark what affected it or leave it out.'), btn('Why this estimate?', whySheet, { class: 'plain' })] : h('p', null, 'No period start logged yet. Spotting does not start a cycle.')));
  const sc = symptomCounts(st, addDays(t, -89), t);
  out.push(card('Symptoms, last 90 days', sc.items.length ? [table(['Symptom', 'Days logged', 'Strong'], sc.items.slice(0, 12).map((i) => [i.label, i.days, i.sev ? i.strong : '–'])), h('p', { class: 'hint' }, `You made entries on ${plural(sc.outOf, 'day')}. Days without a symptom entry are unknown, not symptom-free.`)] : h('p', null, 'No symptoms logged in this period.')));

  if (v.gaps) { const g = gaps(st, a, t); out.push(card('Cycle length, gaps and skin', h('dl', { class: 'stats' }, stat('Starts logged, last 12 months', g.starts), stat('Shortest to longest', g.lens.length ? `${g.shortest} to ${g.longest} days` : '–'), g.acne !== null && stat('Days with acne logged, last 12 months', g.acne)), a.askAbout.length > 0 && h('p', { class: 'sub' }, `${plural(a.askAbout.length, 'long gap')} waiting for your answer. Tap the cycle above.`))); }
  if (v.pain) {
    const p = pain(st, a, t), ds = Object.entries(p.byDay).map(([d, n]) => [+d, n]).sort((x, y) => x[0] - y[0]), mx = Math.max(1, ...ds.map((x) => x[1])), top = Math.max(1, ...ds.map((x) => x[0]));
    out.push(card('Pain by cycle day', p.rows.length ? [table(['Logged', 'During period', 'Other days', 'Strong'], p.rows.map((r) => [r.label, r.during, r.outside, r.strong])),
      ds.length > 0 && h('figure', null, h('svg', { viewBox: '0 0 320 90', class: 'chart', role: 'img', 'aria-label': 'Days with pain logged, by cycle day: ' + ds.map(([d, n]) => `day ${d}: ${n}`).join(', ') }, ds.map(([d, n]) => h('rect', { x: ((d - 1) / top) * 318, width: Math.max(1.5, 318 / top - 1.5), y: 70 - (n / mx) * 62, height: (n / mx) * 62, class: 'col' })), h('line', { x1: 0, x2: 320, y1: 70, y2: 70, class: 'axis' }), h('text', { x: 0, y: 86 }, 'Day 1'), h('text', { x: 320, y: 86, 'text-anchor': 'end' }, `Day ${top}`)), h('figcaption', { class: 'hint' }, `Number of days with any pain logged, by cycle day. Tallest bar: ${mx}.`)),
      p.sexPain !== null && h('p', null, `Pain during or after sex logged on ${plural(p.sexPain, 'day')}.`)] : h('p', null, 'No pain logged yet.')));
  }
  if (v.mood) out.push(moodCard(a));
  if (v.heavy) { const b = bleeding(st, a).slice(-6).reverse(); out.push(card('Bleeding details', b.length ? [table(['Start', 'Length', 'Changes', 'Most in a day', 'Clots', 'Leaks', 'Hourly'], b.map((r) => [fmtDay(r.start), `${r.length} d`, r.changeDays ? r.changes : '–', r.changeDays ? r.most : '–', r.clots, r.leaks, r.soak])), h('p', { class: 'hint' }, 'Clots, leaks and hourly soaking are counted in days. A dash means not logged.')] : h('p', null, 'No period logged yet.'))); }
  if (m.bbt || m.mucus || m.ov || m.sex) {
    const since = a.current?.start ?? addDays(t, -30), rows = [], list = [['mucus', MUCUS, 'Cervical mucus'], ['ov', OVTEST, 'Ovulation test'], ['sex', SEX, 'Sexual activity']];
    for (const [k, l, name] of list) if (m[k]) for (const d of Object.keys(st.days)) if (d >= since && st.days[d][k]) rows.push([d, name, by(l, st.days[d][k])]);
    rows.sort((x, y) => (x[0] < y[0] ? 1 : -1));
    out.push(card('Optional tracking, this cycle', h('p', null, h('strong', null, NOT_CONTRACEPTION)), m.bbt && bbtCard(a), rows.length ? table(['Day', 'What', 'Logged'], rows.slice(0, 30).map((r) => [fmtDay(r[0]), r[1], r[2]])) : (m.mucus || m.ov || m.sex) && h('p', null, 'No entries this cycle.')));
  }
  out.push(h('div', { class: 'card list' }, linkRow('Doctor summary', 'One page to print or share', () => S.openSummary()), linkRow('Choose views', VIEWS.some((x) => v[x.id]) ? 'Pain, mood, bleeding, gaps' : 'Optional: pain, mood, bleeding, gaps', () => S.openViews())));
  return out;
}
