// Prediction rules. No screen code in here. Everything is calculated from the
// stored data each time and nothing calculated is ever written back.
import { toNum, fromNum, addDays, daysBetween } from './dates.js';
import { isPeriodFlow } from './model.js';

export const RULES = {
  mergeGap: 4,        // up to 4 days without period flow still count as the same period
  recent: 8,          // use at most the 8 most recent usable cycles
  minCycles: 3,       // below this: "Still learning"
  coveredBy: 3,       // a logged start within margin + 3 days replaces an estimate in calculations
  sameEstimate: 7,    // two estimates this close are treated as the same start
};

export const median = (a) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
export const quantile = (a, q) => {
  const s = [...a].sort((x, y) => x - y), p = (s.length - 1) * q, i = Math.floor(p);
  return s[i] + (p - i) * ((s[i + 1] ?? s[i]) - s[i]);
};

/** Groups logged period days. Spotting is never counted. */
export function periods(days) {
  const out = [];
  for (const n of Object.keys(days).filter((d) => isPeriodFlow(days[d].flow)).map(toNum).sort((a, b) => a - b)) {
    const last = out.at(-1);
    if (last && n - last.endN - 1 <= RULES.mergeGap) { last.endN = n; last.logged++; }
    else out.push({ startN: n, endN: n, logged: 1 });
  }
  return out.map((p) => ({ start: fromNum(p.startN), end: fromNum(p.endN), logged: p.logged, length: p.endN - p.startN + 1, closed: !!days[fromNum(p.endN)].last }));
}

/** Logged starts plus any user estimates that a logged period does not already cover. */
export function findStarts(state) {
  const ps = periods(state.days);
  const starts = ps.map((p) => ({ date: p.start, kind: 'logged', margin: 0, period: p }));
  const covered = [];
  for (const e of [...state.estimates].sort((a, b) => toNum(a.date) - toNum(b.date))) {
    const reach = e.margin + RULES.coveredBy;
    const hit = ps.find((p) => Math.abs(daysBetween(e.date, p.start)) <= reach || (e.date >= p.start && e.date <= p.end))
      || starts.find((s) => s.kind === 'estimate' && Math.abs(daysBetween(e.date, s.date)) <= RULES.sameEstimate);
    if (hit) covered.push(e.id);
    else starts.push({ date: e.date, kind: 'estimate', margin: e.margin, id: e.id });
  }
  starts.sort((a, b) => toNum(a.date) - toNum(b.date));
  return { starts, covered, periods: ps };
}

const isLong = (len, others) => (others.length >= RULES.minCycles
  ? len > Math.max(median(others) * 1.6, median(others) + 14)
  : len > 60);

export function analyse(state, today) {
  const { starts, covered, periods: ps } = findStarts(state);
  // A single logged day usually means only the start was entered, so its length is not known.
  for (const p of ps) p.known = p.closed || (p.logged > 1 && daysBetween(p.end, today) > RULES.mergeGap);
  const marks = {}, answers = {};
  // Give each mark to its single nearest cycle only.
  const attach = (map, into) => {
    for (const k of Object.keys(map)) {
      let best = null;
      for (const s of starts) { const d = Math.abs(daysBetween(k, s.date)); if (d <= 7 && (!best || d < best.d)) best = { s, d }; }
      if (best && !(best.s.date in into && best.d > 0)) into[best.s.date] = map[k];
    }
  };
  attach(state.cycleMarks, marks);
  attach(state.gapAnswers, answers);

  const cycles = starts.map((s, i) => {
    const next = starts[i + 1];
    const c = {
      start: s.date, kind: s.kind, margin: s.margin, period: s.period ?? null,
      nextStart: next?.date ?? null,
      end: next ? addDays(next.date, -1) : null,
      length: next ? daysBetween(s.date, next.date) : null,
      approx: s.kind === 'estimate' || next?.kind === 'estimate',
      factors: marks[s.date]?.factors ?? [], gapAnswer: answers[s.date] ?? null, leftOut: null, longGap: false,
    };
    const last = c.end ?? today;
    const paused = state.pauses.some((p) => p.exclude && p.from <= last && (p.to ?? today) >= c.start);
    if (c.length !== null) {
      if (c.approx) c.leftOut = 'estimate';
      else if (marks[s.date]?.exclude) c.leftOut = 'marked';
      else if (paused) c.leftOut = 'paused';
    }
    return c;
  });

  // An answer about a gap only matters while the gap is still there. Once the missing
  // period is added, the shorter cycle counts normally again.
  const pool = cycles.filter((c) => c.length !== null && !c.leftOut);
  for (const c of cycles) {
    c.longGap = isLong(c.length ?? daysBetween(c.start, today), pool.filter((o) => o !== c).map((o) => o.length));
    if (!c.longGap) c.gapAnswer = null;
    else if (c.length !== null && !c.leftOut && (c.gapAnswer === 'missed' || c.gapAnswer === 'unsure')) c.leftOut = 'gap';
  }
  const usable = cycles.filter((c) => c.length !== null && !c.leftOut);
  const pause = state.pauses.find((p) => p.to === null) ?? null;
  // Ask only about gaps with no answer that are still counted (or still running).
  const askAbout = pause ? [] : cycles.filter((c) => c.longGap && !c.gapAnswer && !c.leftOut);
  const current = cycles.at(-1) ?? null;
  const cycleDay = current ? daysBetween(current.start, today) + 1 : null;
  // The latest period, if it may still be going and today is not logged yet.
  const lp = ps.at(-1), since = lp ? daysBetween(lp.end, today) : 0;
  const open = lp && !lp.closed && since >= 1 && since <= RULES.mergeGap + 1 && !state.days[today]?.flow && !(current && current.start > lp.start) ? lp : null;
  return { open, cycles, periods: ps, covered, usable, askAbout, pause, current, cycleDay, forecast: forecast({ cycles, usable, current, pause }, today) };
}

/** How many days either side of the median, for 3 or more cycles. */
export function halfWidth(lens) {
  const med = median(lens);
  const mad = median(lens.map((l) => Math.abs(l - med))) * 1.4826;
  const tails = (quantile(lens, 0.9) - quantile(lens, 0.1)) / 2.56;
  return Math.max(2, Math.ceil(Math.max(mad, tails) * 1.3 * (1 + 3 / lens.length)) + 1);
}

function forecast({ cycles, usable, current, pause }, today) {
  const lens = usable.slice(-RULES.recent).map((c) => c.length);
  const base = { n: lens.length, lens, from: null, to: null, median: median(lens), leftOut: cycles.filter((c) => c.leftOut) };
  if (pause) return { ...base, status: 'paused' };
  if (!current) return { ...base, status: 'no-start' };
  if (current.gapAnswer === 'missed' || current.gapAnswer === 'unsure') return { ...base, status: 'gap' };
  if (!lens.length) return { ...base, status: 'learning' };

  let lo, hi;
  const lowest = Math.min(...lens), highest = Math.max(...lens);
  if (lens.length < RULES.minCycles) {
    // Deliberately broad: at least 10 days, or a third of the length, either side.
    lo = Math.floor(lowest - Math.max(10, lowest * 0.33));
    hi = Math.ceil(highest + Math.max(10, highest * 0.33));
  } else {
    const med = median(lens), half = halfWidth(lens);
    lo = Math.floor(med - half);
    hi = Math.ceil(med + half);
    // Very uneven cycles: do not go far below the shortest cycle ever logged.
    lo = Math.max(lo, lowest - 3);
  }
  lo = Math.max(lo, RULES.mergeGap + 2);
  const from = addDays(current.start, lo - current.margin), to = addDays(current.start, hi + current.margin);
  return {
    ...base, status: lens.length < RULES.minCycles ? 'learning' : 'ok', from, to, lo, hi,
    shortest: lowest, longest: highest, anchor: current.start, anchorKind: current.kind, margin: current.margin,
    wide: hi - lo > 21, passed: today > to, inside: today >= from && today <= to,
  };
}

const days = (n) => `${n} day${n === 1 ? '' : 's'}`;
const WHY = { estimate: 'start or end on a date you estimated', marked: 'you chose to leave out', paused: 'overlap a pause', gap: 'may contain a missed period' };

/** Plain-language explanation, one sentence per item. fmt turns a date into readable text. */
export function explain(fc, fmt) {
  const out = [];
  if (fc.status === 'paused') return ['Forecasts are paused, so nothing is being calculated. Your entries are unchanged.'];
  if (fc.status === 'no-start') return ['There is no period start logged or estimated yet, so there is nothing to count from.'];
  if (fc.status === 'gap') return ['You said a period may be missing from the log, so the app does not know where the current cycle began.', 'Add the missing period, or a rough estimate of when it started, and forecasts will continue.'];
  if (!fc.n) {
    out.push('Still learning. A completed cycle runs from one logged period start to the next, and there are none to use yet.');
    out.push('The app does not assume a 28-day cycle, so it shows no forecast until it has your own data.');
  } else {
    out.push(`Counting from ${fmt(fc.anchor)}, the ${fc.anchorKind === 'estimate' ? 'start you estimated' : 'last period start you logged'}.`);
    out.push(fc.n === 1 ? `It uses 1 completed cycle of ${days(fc.lens[0])}.` : `It uses your last ${fc.n} cycles: ${fc.lens.join(', ')} days. The middle value is ${days(fc.median)}.`);
    if (fc.n < RULES.minCycles) out.push(`Still learning. With fewer than ${RULES.minCycles} completed cycles the range is kept very broad on purpose.`);
    else out.push(fc.wide ? 'Those lengths vary a lot, so the range is wide. A narrower one would be misleading.' : 'The range gets wider when your cycle lengths vary more, or when there are fewer of them.');
    if (fc.anchorKind === 'estimate') out.push(`Because the start is an estimate, ${days(fc.margin)} were added on each side.`);
  }
  if (fc.leftOut.length) {
    const by = {};
    for (const c of fc.leftOut) by[c.leftOut] = (by[c.leftOut] ?? 0) + 1;
    for (const [k, n] of Object.entries(by)) out.push(`${n} cycle${n === 1 ? '' : 's'} not used: ${n === 1 ? WHY[k].replace(/^start or end/, 'starts or ends').replace(/^overlap/, 'overlaps') : WHY[k]}.`);
  }
  out.push('This is arithmetic on past dates, not a medical prediction. The next period can start outside the range.');
  return out;
}
