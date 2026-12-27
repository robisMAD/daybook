// Plain calendar dates. A date is always the text "YYYY-MM-DD" with no time and
// no time zone, so travelling or changing the phone's clock never shifts it.
const DAY = 86400000;
const RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isDate(s) {
  if (typeof s !== 'string') return false;
  const m = RE.exec(s);
  if (!m) return false;
  const y = +m[1];
  if (y < 1900 || y > 2200) return false;
  return fromNum(Date.UTC(y, +m[2] - 1, +m[3]) / DAY) === s;
}
export function toNum(s) {
  const m = RE.exec(s);
  if (!m) throw new Error('Not a calendar date: ' + s);
  return Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY;
}
export function fromNum(n) {
  return new Date(n * DAY).toISOString().slice(0, 10);
}
export const addDays = (s, n) => fromNum(toNum(s) + n);
/** Days from a to b. */
export const daysBetween = (a, b) => toNum(b) - toNum(a);
/** Today according to the phone's own clock and time zone. */
export function todayLocal(now = new Date()) {
  const p = (n, l = 2) => String(n).padStart(l, '0');
  return `${p(now.getFullYear(), 4)}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}
/** Monday = 0 ... Sunday = 6 */
export const weekday = (s) => (new Date(toNum(s) * DAY).getUTCDay() + 6) % 7;

const F = {};
function f(key, opts) {
  return (F[key] ??= new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...opts }));
}
const d = (s) => new Date(toNum(s) * DAY);
export const fmtDay = (s) => f('d', { day: 'numeric', month: 'short' }).format(d(s));
export const fmtDayYear = (s) => f('dy', { day: 'numeric', month: 'short', year: 'numeric' }).format(d(s));
export const fmtLong = (s) => f('l', { weekday: 'long', day: 'numeric', month: 'long' }).format(d(s));
export const fmtMonth = (s) => f('m', { month: 'long', year: 'numeric' }).format(d(s));
export function fmtRange(a, b) {
  if (a === b) return fmtDay(a);
  if (a.slice(0, 7) === b.slice(0, 7)) return `${+a.slice(8)}–${fmtDay(b)}`;
  if (a.slice(0, 4) === b.slice(0, 4)) return `${fmtDay(a)} – ${fmtDay(b)}`;
  return `${fmtDayYear(a)} – ${fmtDayYear(b)}`;
}
