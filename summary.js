// The one-page doctor summary: a readable preview, and a PDF drawn on the phone.
import { S, today } from './core.js';
import { h, openSheet, btn, field, toggle, toast } from './ui.js';
import { addDays, isDate, fmtDayYear } from './dates.js';
import { doctorSummary } from './insights.js';
import { exportSheet } from './files.js';

const W = 1240, H = 1754, M = 90; // A4 at 150 dpi
const FONT = '-apple-system, system-ui, "Helvetica Neue", Arial, sans-serif';

/** Draws the sections and returns how tall they were at this scale. */
function draw(g, d, k) {
  const font = (px, w = 400) => { g.font = `${w} ${px * k}px ${FONT}`; };
  const fit = (t, w) => { t = String(t); if (g.measureText(t).width <= w) return t; while (t.length > 1 && g.measureText(t + '…').width > w) t = t.slice(0, -1); return t + '…'; };
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.textBaseline = 'alphabetic';
  let y = M + 30 * k; g.fillStyle = '#111';
  font(40, 700); g.fillText(d.title, M, y); y += 40 * k;
  font(25); g.fillStyle = '#444'; g.fillText(d.sub, M, y); y += 24 * k;
  for (const s of d.sections) {
    y += 42 * k; g.fillStyle = '#111'; font(26, 700); g.fillText(s.title, M, y); y += 12 * k;
    g.fillStyle = '#888'; g.fillRect(M, y, W - 2 * M, 1.5); y += 2;
    const n = (s.head ?? s.rows[0]).length, at = n === 2 ? [0, 0.48] : n === 3 ? [0, 0.52, 0.76] : [0, 0.28, 0.46, 0.6], full = W - 2 * M;
    const line = (r, bold) => { y += 31 * k; r.forEach((c, i) => { font(22, bold ? 600 : 400); g.fillStyle = bold ? '#444' : '#111'; g.fillText(fit(c, full * ((at[i + 1] ?? 1) - at[i]) - 12), M + full * at[i], y); }); };
    if (s.head) line(s.head, true);
    s.rows.forEach((r) => line(r));
  }
  y += 50 * k; font(19); g.fillStyle = '#444';
  let cur = ''; for (const w of d.foot.split(' ')) { if (g.measureText(cur + w).width > W - 2 * M) { g.fillText(cur, M, y); y += 27 * k; cur = ''; } cur += w + ' '; }
  g.fillText(cur, M, y);
  return y;
}

export async function summaryPdf(d) {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  let k = 1.1; while (draw(g, d, k) > H - 60 && k > 0.5) k -= 0.04;
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92)), jpg = new Uint8Array(await blob.arrayBuffer());
  c.width = c.height = 0;
  const enc = new TextEncoder(), parts = [], off = []; let pos = 0;
  const put = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); pos += b.length; };
  const obj = (n, x) => { off[n] = pos; put(`${n} 0 obj\n`); put(x); };
  const draws = 'q 595 0 0 842 0 0 cm /I Do Q';
  put('%PDF-1.4\n');
  obj(1, '<</Type/Catalog/Pages 2 0 R/Lang(en)>>\nendobj\n'); obj(2, '<</Type/Pages/Kids[3 0 R]/Count 1>>\nendobj\n');
  obj(3, '<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</XObject<</I 4 0 R>>>>/Contents 5 0 R>>\nendobj\n');
  obj(4, `<</Type/XObject/Subtype/Image/Width ${W}/Height ${H}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpg.length}>>\nstream\n`); put(jpg); put('\nendstream\nendobj\n');
  obj(5, `<</Length ${draws.length}>>\nstream\n${draws}\nendstream\nendobj\n`);
  const x = pos; put('xref\n0 6\n0000000000 65535 f \n' + off.slice(1).map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n${x}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}

export function openSummary() {
  let to = today(), from = addDays(to, -182), tags = false, modules = false;
  const make = () => doctorSummary(S.state, from, to, today(), { tags, modules });
  openSheet({
    title: 'Doctor summary', cls: 'tall',
    render(s) {
      const ok = isDate(from) && isDate(to) && from <= to, d = ok && make(), any = Object.values(S.state.settings.modules).some(Boolean);
      return [h('div', { class: 'two' }, field('From', h('input', { type: 'date', value: from, max: to, 'data-k': 'f', onchange: (e) => { from = e.target.value; s.update(); } })), field('To', h('input', { type: 'date', value: to, max: today(), 'data-k': 't', onchange: (e) => { to = e.target.value; s.update(); } }))),
        S.state.tags.length > 0 && toggle('Include my tags', tags, (v) => { tags = v; s.update(); }), any && toggle('Include optional tracking', modules, (v) => { modules = v; s.update(); }),
        h('p', { class: 'hint' }, 'Notes are never included.'),
        ok ? h('article', { class: 'paper', tabindex: 0, 'aria-label': 'Summary preview' }, h('h3', null, d.title), h('p', null, d.sub), d.sections.map((x) => [h('h4', null, x.title), h('table', null, x.head && h('thead', null, h('tr', null, x.head.map((c) => h('th', { scope: 'col' }, c)))), h('tbody', null, x.rows.map((r) => h('tr', null, r.map((c) => h('td', null, c))))))]), h('p', { class: 'hint' }, d.foot)) : h('p', { class: 'error', role: 'alert' }, 'The first date must be before the last date.')];
    },
    foot: () => [btn('Print or share PDF', async () => {
      if (!isDate(from) || !isDate(to) || from > to) return;
      try {
        const file = new File([await summaryPdf(make())], `summary-${to}.pdf`, { type: 'application/pdf' });
        exportSheet({ title: 'Print or share', file, share: 'Print or share…', intro: [`One page covering ${fmtDayYear(from)} to ${fmtDayYear(to)}. In the share sheet, choose Print, or save it to Files.`, 'This PDF is not encrypted. Anyone who has the file can read it.'] });
      } catch (e) { toast('The PDF could not be made: ' + e.message); }
    }, { class: 'primary grow' })],
  });
}
