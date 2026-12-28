// The three tabs: Today, Calendar, Insights.
import { S, change, analysis, today } from './core.js';
import { h, btn, icon, iconBtn, linkRow, openSheet, chip, choices, toggle } from './ui.js';
import { addDays, daysBetween, fmtDay, fmtDayYear, fmtLong, fmtMonth, fmtRange, weekday } from './dates.js';
import { ITEMS, SEVERITY, flowLabel, isPeriodFlow, CLOTS, MUCUS, OVTEST, SEX, FACTORS, VIEWS, NOT_CONTRACEPTION, PAUSE_REASONS } from './model.js';
import { explain, median, RULES } from './predict.js';
import { openDay, openRange, openEstimates, openGap, openEnd, stillBleeding } from './log.js';
import { glyph, meter } from './icons.js';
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
  const learning = f.status === 'learning' ? `Still learning. The range gets narrower after ${RULES.minCycles} full cycles (${f.n} so far).` : f.wide ? 'A wide range, because your cycles vary.' : `Based on your last ${f.n} cycles.`;
  if (f.passed) return { big: fmtRange(f.from, f.to), small: 'That range has passed with no new period logged. Cycles can run longer than earlier ones.', range: true };
  const a1 = daysBetween(today(), f.from), b1 = daysBetween(today(), f.to);
  return { big: fmtRange(f.from, f.to), when: f.inside ? 'You are inside this range now' : `In ${a1} to ${b1} days`, small: learning, range: true };
}

/** Today's entries: icons for flow and symptoms, words for the rest. */
function loggedTiles(t) {
  const r = S.state.days[t], all = daySummary(t); if (!all.length) return null;
  const ids = Object.entries(r.s ?? {}).filter(([id]) => !S.state.settings.hidden.includes(ITEMS[id].cat)), flow = r.flow && r.flow !== 'period' ? r.flow : null;
  const rest = all.slice((r.flow ? 1 : 0) + ids.length); if (r.flow && !flow) rest.unshift(flowLabel(r.flow));
  const tile = (g, l) => h('li', { class: 'tile' }, h('span', { class: 'disc on' }, g), h('span', null, l));
  return [(flow || ids.length > 0) && h('ul', { class: 'tiles' }, flow && tile(meter(flow), flow === 'none' || flow === 'spotting' ? flowLabel(flow) : flowLabel(flow) + ' flow'), ids.map(([id, v]) => tile(glyph(id), ITEMS[id].label + (v ? `, ${SEVERITY[v].toLowerCase()}` : '')))),
    rest.length > 0 && h('ul', { class: 'tagsline' }, rest.map((x) => h('li', null, x)))];
}

/** The current cycle as a ring, clockwise from the top. It stays open at the top because nobody knows where it will end. */
function ring(a) {
  const f = a.forecast, c = a.current, on = c && a.cycleDay > 0, p = c?.period, R = 88, GAP = 0.07;
  const max = on ? Math.max(a.cycleDay, f.hi ? f.hi + c.margin + 1 : 0, 14) + 1 : 1;
  const at = (d) => (GAP / 2 + (1 - GAP) * (d / max)) * 2 * Math.PI, xy = (t) => `${(100 + R * Math.sin(t)).toFixed(2)} ${(100 - R * Math.cos(t)).toFixed(2)}`;
  const arc = (d0, d1, cls) => { const t0 = at(d0), t1 = at(Math.min(max, Math.max(d1, d0 + 0.05))); return h('path', { d: `M${xy(t0)}A${R} ${R} 0 ${t1 - t0 > Math.PI ? 1 : 0} 1 ${xy(t1)}`, class: cls }); };
  const [nx, ny] = on ? xy(at(a.cycleDay - 0.5)).split(' ') : [];
  return h('div', { class: 'ringbox' },
    h('svg', { viewBox: '0 0 200 200', 'aria-hidden': 'true' }, arc(0, max, 'r-track'),
      on && p && arc(0.35, p.length - 0.35, 'r-logged'), on && !p && [arc(0.35, Math.max(1.5, c.margin), 'r-logged'), arc(0.35, Math.max(1.5, c.margin), 'r-hollow')],
      on && f.from && arc(daysBetween(c.start, f.from), daysBetween(c.start, f.to) + 1, 'r-fc'), on && h('circle', { cx: nx, cy: ny, r: 7.5, class: 'r-now' })),
    h('div', { class: 'ringtext' }, h('span', { class: 'date' }, fmtLong(today())),
      on ? [h('strong', null, a.cycleDay), h('span', { class: 'cd' }, c.kind === 'estimate' ? 'About this cycle day' : 'Cycle day')] : h('span', { class: 'cd' }, 'No start date yet')));
}

export function renderToday() {
  const a = analysis(), t = today(), f = forecastText(a), st = S.state;
  const lastSafe = st.lastBackup ?? st.created, stale = Object.keys(st.days).length > 0 && daysBetween(lastSafe, t) >= 30 && (!st.backupSnooze || st.backupSnooze <= t);
  const care = carePrompts(st, a, t);
  return [
    h('section', { class: 'hero', 'aria-label': 'Current cycle' }, ring(a),
      a.current && a.cycleDay > 0 ? h('ul', { class: 'legend' }, h('li', null, h('span', { class: 'key ' + (a.current.period ? 'logged' : 'est') }), a.current.period ? `Period from ${fmtDay(a.current.start)}` : `Your estimate, around ${fmtDay(a.current.start)}`), h('li', null, h('span', { class: 'key now' }), 'Today'), a.forecast.from && h('li', null, h('span', { class: 'key fc' }), 'Forecast'))
        : btn('Add your last period', () => openRange())),
    a.open && h('section', { class: 'card ask' }, h('h2', null, 'Still bleeding today?'),
      h('div', { class: 'choices flow' }, [['spotting', 'Spotting'], ['light', 'Light'], ['medium', 'Medium'], ['heavy', 'Heavy']].map(([id, l]) => chip([meter(id), l], false, () => stillBleeding(a.open, id), { 'data-k': 'sb' + id }))),
      btn('No, it has ended', () => openEnd(a.open), { class: 'plain' })),
    care.map((c) => h('section', { class: 'card care' }, h('p', null, c.text), h('p', null, URGENT), btn('Hide this', () => change((s) => { s.dismissed[c.id] = true; }), { class: 'plain' }))),
    h('section', { class: 'card fcard' }, h('h2', null, h('span', { class: 'key fc', 'aria-hidden': 'true' }), 'Forecast: next period may start'), h('p', { class: f.range ? 'range' : 'range words' }, f.big), f.when && h('p', { class: 'when' }, f.when), h('p', { class: 'sub' }, f.small), btn('Why this estimate?', whySheet, { class: 'plain' })),
    a.askAbout.slice(-1).map((c) => h('section', { class: 'card' }, h('p', null, c.length === null ? `It has been ${daysBetween(c.start, t)} days since the last start. Was a period missed in the log?` : `There is a ${c.length}-day gap from ${fmtDayYear(c.start)}. Was a period missed in the log?`), btn('Answer', () => openGap(c)))),
    h('section', { class: 'card' }, h('h2', null, 'Logged today'), loggedTiles(t) ?? h('p', { class: 'sub' }, 'Nothing yet. Tap Log to add how today is going.')),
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
  const used = new Set();
  const cells = Array.from({ length: n }, (_, i) => {
    const d = addDays(month, i), r = S.state.days[d], future = d > t;
    let kind = null, tag = '';
    if (isPeriodFlow(r?.flow)) { kind = 'logged'; tag = { period: 'Period', light: 'Light', medium: 'Medium', heavy: 'Heavy' }[r.flow]; }
    else if (r?.flow === 'spotting') { kind = 'spot'; tag = 'Spot'; }
    else if (est[d]) { kind = 'est'; tag = 'Around'; }
    else if (f.from && d >= f.from && d <= f.to && d >= t) { kind = 'fc'; tag = 'Maybe'; }
    const sum = daySummary(d), other = sum.filter((x) => !r?.flow || x !== flowLabel(r.flow)).length;
    if (kind) used.add(kind); if (other > 0) used.add('dot');
    const label = [fmtLong(d), d === t && 'today', kind && NAME[kind], ...sum].filter(Boolean).join(', ') + (sum.length || future ? '' : ', nothing logged');
    return h('button', { type: 'button', class: `cell ${kind ?? ''}${kind === 'logged' && weekday(d) < 6 && i + 1 < n && isPeriodFlow(S.state.days[addDays(d, 1)]?.flow) ? ' join' : ''}${d === t ? ' today' : ''}${future ? ' future' : ''}`, 'aria-label': label, 'aria-current': d === t ? 'date' : null, 'data-k': 'c' + d, onclick: () => (future && !r ? futureInfo(d, kind) : openDay(d)) },
      h('span', { class: 'num' }, i + 1), h('span', { class: 'lab', 'aria-hidden': 'true' }, tag), h('span', { class: 'dots', 'aria-hidden': 'true' }, Array.from({ length: Math.min(3, other) }, () => h('i'))));
  });
  const go = (m) => { month = m; S.refresh(); };
  return [
    h('div', { class: 'monthnav' }, iconBtn('left', 'Previous month', () => go(prev), { 'data-k': 'pm' }), h('h2', { 'aria-live': 'polite' }, fmtMonth(month)), iconBtn('right', 'Next month', () => go(next), { 'data-k': 'nm' })),
    h('div', { class: 'grid heads', 'aria-hidden': 'true' }, ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((x) => h('span', null, x))),
    h('div', { class: 'grid', role: 'group', 'aria-label': fmtMonth(month) }, Array.from({ length: lead }, () => h('span')), cells),
    month.slice(0, 7) !== t.slice(0, 7) && btn('Back to this month', () => go(null), { class: 'plain' }),
    used.size > 0 && h('ul', { class: 'legend' }, [['logged', 'Logged period'], ['spot', 'Logged spotting'], ['est', 'Your estimate'], ['fc', 'Forecast: may start'], ['dot', 'Other entries']].filter(([k]) => used.has(k)).map(([k, l]) => h('li', null, h('span', { class: 'key ' + k }), l))),
    f.from && !f.passed && !used.has('fc') && h('button', { type: 'button', class: 'nextfc', 'data-k': 'nextfc', onclick: () => go((f.from > t ? f.from : t).slice(0, 8) + '01') }, h('span', { class: 'key fc', 'aria-hidden': 'true' }), h('span', { class: 'grow' }, h('small', null, 'Next forecast'), h('strong', null, fmtRange(f.from, f.to))), icon('right')),
    h('div', { class: 'card list' }, linkRow('Add a past period', 'For dates you are sure about', () => openRange()), linkRow('Add an estimate', 'For “around the 5th”', () => openEstimates())),
  ];
}
function futureInfo(d, kind) {
  openSheet({ title: fmtLong(d), cls: 'small', render: () => [h('p', null, kind === 'fc' ? 'This day is inside the forecast range. A period may start on any day in the range, or outside it.' : 'This day is in the future, so there is nothing to log yet.')], foot: (s) => [kind === 'fc' && btn('Why this estimate?', () => { s.close(); whySheet(); }), btn('Done', () => s.close(), { class: 'primary' })] });
}

// ---- insights -------------------------------------------------------------
let moodItem = 'any', moodAlign = 'next';
const LEFT = { estimate: 'based on your estimate', marked: 'you left it out', paused: 'overlaps a pause', gap: 'a period may be missing' };

export function cycleSheet(start) {
  const find = () => analysis().cycles.find((c) => c.start === start);
  openSheet({
    title: () => `Cycle from ${fmtDayYear(start)}`,
    render(s) {
      const c = find(); if (!c) return [h('p', null, 'This cycle changed because its dates were edited.')];
      const m = S.state.cycleMarks[start] ?? { factors: c.factors, exclude: c.leftOut === 'marked' };
      const set = (x) => { change((st) => { const v = { ...m, ...x }; for (const k of Object.keys(st.cycleMarks)) if (Math.abs(daysBetween(k, start)) <= 7 && k !== start && !analysis().cycles.some((o) => o.start === k)) delete st.cycleMarks[k]; if (v.factors.length || v.exclude) st.cycleMarks[start] = v; else delete st.cycleMarks[start]; }); s.update(); };
      return [
        h('p', null, c.kind === 'estimate' ? `Start is your estimate, ± ${c.margin} days. ` : 'Start is logged. ', c.length === null ? 'This cycle is still going.' : `It lasted ${c.approx ? 'about ' : ''}${c.length} days.`, c.period && (c.period.known ? ` Bleeding lasted ${plural(c.period.length, 'day')}.` : c.period.length === 1 ? ' Only the first day of bleeding is logged.' : ` ${c.period.length} days of bleeding are logged so far.`)),
        c.period && !c.period.known && btn('Add how long it lasted', () => { s.close(); openEnd(c.period); }),
        c.leftOut && h('p', null, `Not counted in forecasts: ${LEFT[c.leftOut]}.`),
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
      h('span', { class: `barline ${c.approx ? 'approx' : ''} ${c.length === null ? 'open' : ''}`, pos: { width: w(len(c)) }, 'aria-hidden': 'true' }, c.period && h('span', { class: 'bleed', pos: { width: `${Math.min(100, (c.period.length / len(c)) * 100)}%` } }, c.period.known && c.period.length > 1 && c.period.length / max > 0.06 ? c.period.length : null)),
      (c.leftOut || c.factors.length > 0) && h('small', null, [...c.factors.map((f) => by(FACTORS, f)), c.leftOut && `not counted: ${LEFT[c.leftOut]}`].filter(Boolean).join(' · ')));
  }));
}

const big = (v, label, note) => h('div', { class: 'bigstat' }, h('dt', null, label, note && h('small', null, note)), h('dd', null, h('strong', null, v ?? '–'), v !== null && v !== undefined && h('span', null, v === 1 ? 'day' : 'days')));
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
  const lens = a.cycles.filter((c) => c.length !== null && !c.approx).map((c) => c.length), known = a.periods.filter((p) => p.known);
  if (!Object.keys(st.days).length && !st.estimates.length) return [h('div', { class: 'empty' }, h('h2', null, 'Nothing to show yet'), h('p', null, 'This page describes what you have logged. Fill in past dates to get started sooner.'), btn('Add a past period', () => openRange(), { class: 'primary' }))];
  out.push(card('Cycles', a.cycles.length ? [
    h('dl', { class: 'discs' }, lens.length < 2 ? big(lens[0], 'Cycle length', lens.length ? '1 cycle so far' : 'After your next period') : [big(median(lens), 'Typical cycle'), big(`${Math.min(...lens)}–${Math.max(...lens)}`, 'Shortest to longest')],
      big(known.length ? median(known.map((p) => p.length)) : null, 'Typical bleeding', known.length ? null : 'Not enough logged')),
    a.usable.length < RULES.minCycles && h('p', { class: 'sub' }, `Still learning: ${plural(a.usable.length, 'full cycle')} so far. Forecasts get narrower after ${RULES.minCycles}.`), cycleBars(a),
    h('p', { class: 'hint' }, `Solid part: logged bleeding, in days.${a.cycles.some((c) => c.approx) ? ' Outline only: based on your estimate.' : ''} Tap a cycle for details.`), btn('Why this estimate?', whySheet, { class: 'plain' })] : h('p', null, 'No period start logged yet. Spotting does not start a cycle.')));
  const sc = symptomCounts(st, addDays(t, -89), t);
  out.push(card('Symptoms, last 90 days', sc.items.length ? [table(['Symptom', 'Days logged', 'Strong'], sc.items.slice(0, 12).map((i) => [i.label, i.days, i.sev ? i.strong : '–'])), h('p', { class: 'hint' }, `You made entries on ${plural(sc.outOf, 'day')}. Days without a symptom entry are unknown, not symptom-free.`)] : h('p', null, 'Nothing here yet. Tap Log on the Today tab to add how you feel.')));

  if (v.gaps) { const g = gaps(st, a, t); out.push(card('Cycle length, gaps and skin', h('dl', { class: 'stats' }, stat('Starts logged, last 12 months', g.starts), stat('Shortest to longest', g.lens.length ? `${g.shortest} to ${g.longest} days` : '–'), g.acne !== null && stat('Days with acne logged, last 12 months', g.acne)), a.askAbout.length > 0 && h('p', { class: 'sub' }, `${plural(a.askAbout.length, 'long gap')} waiting for your answer. Tap the cycle above.`))); }
  if (v.pain) {
    const p = pain(st, a, t), ds = Object.entries(p.byDay).map(([d, n]) => [+d, n]).sort((x, y) => x[0] - y[0]), mx = Math.max(1, ...ds.map((x) => x[1])), top = Math.max(1, ...ds.map((x) => x[0]));
    out.push(card('Pain by cycle day', p.rows.length ? [table(['Logged', 'During period', 'Other days', 'Strong'], p.rows.map((r) => [r.label, r.during, r.outside, r.strong])),
      ds.length > 0 && h('figure', null, h('svg', { viewBox: '0 0 320 90', class: 'chart', role: 'img', 'aria-label': 'Days with pain logged, by cycle day: ' + ds.map(([d, n]) => `day ${d}: ${n}`).join(', ') }, ds.map(([d, n]) => h('rect', { x: ((d - 1) / top) * 318, width: Math.max(1.5, 318 / top - 1.5), y: 70 - (n / mx) * 62, height: (n / mx) * 62, class: 'col' })), h('line', { x1: 0, x2: 320, y1: 70, y2: 70, class: 'axis' }), h('text', { x: 0, y: 86 }, 'Day 1'), h('text', { x: 320, y: 86, 'text-anchor': 'end' }, `Day ${top}`)), h('figcaption', { class: 'hint' }, `Number of days with any pain logged, by cycle day. Tallest bar: ${mx}.`)),
      p.sexPain !== null && h('p', null, `Pain during or after sex logged on ${plural(p.sexPain, 'day')}.`)] : h('p', null, 'No pain logged yet.')));
  }
  if (v.mood) out.push(moodCard(a));
  if (v.heavy) { const b = bleeding(st, a).slice(-6).reverse(); out.push(card('Bleeding details', b.length ? [table(['Start', 'Length', 'Changes', 'Most in a day', 'Clots', 'Leaks', 'Hourly'], b.map((r) => [fmtDay(r.start), r.known ? `${r.length} d` : `${r.length}+ d`, r.changeDays ? r.changes : '–', r.changeDays ? r.most : '–', r.clots, r.leaks, r.soak])), h('p', { class: 'hint' }, 'Clots, leaks and hourly soaking are counted in days. A dash means not logged.')] : h('p', null, 'No period logged yet.'))); }
  if (m.bbt || m.mucus || m.ov || m.sex) {
    const since = a.current?.start ?? addDays(t, -30), rows = [], list = [['mucus', MUCUS, 'Cervical mucus'], ['ov', OVTEST, 'Ovulation test'], ['sex', SEX, 'Sexual activity']];
    for (const [k, l, name] of list) if (m[k]) for (const d of Object.keys(st.days)) if (d >= since && st.days[d][k]) rows.push([d, name, by(l, st.days[d][k])]);
    rows.sort((x, y) => (x[0] < y[0] ? 1 : -1));
    out.push(card('Optional tracking, this cycle', h('p', null, h('strong', null, NOT_CONTRACEPTION)), m.bbt && bbtCard(a), rows.length ? table(['Day', 'What', 'Logged'], rows.slice(0, 30).map((r) => [fmtDay(r[0]), r[1], r[2]])) : (m.mucus || m.ov || m.sex) && h('p', null, 'No entries this cycle.')));
  }
  out.push(h('div', { class: 'card list' }, linkRow('Doctor summary', 'One page to print or share', () => S.openSummary()), linkRow('Choose views', VIEWS.some((x) => v[x.id]) ? 'Pain, mood, bleeding, gaps' : 'Optional: pain, mood, bleeding, gaps', () => S.openViews())));
  return out;
}
