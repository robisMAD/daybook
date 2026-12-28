// Adding and editing entries: the day sheet, past periods, estimates and gap questions.
import { S, change, analysis, today, undoLast, restoreTo } from './core.js';
import { h, openSheet, btn, iconBtn, chip, choices, field, toast, ask, dateInput } from './ui.js';
import { addDays, fmtLong, fmtDay, fmtDayYear, isDate, daysBetween } from './dates.js';
import { FLOWS, CATEGORIES, ITEMS, SEVERITY, CLOTS, MUCUS, OVTEST, SEX, NOT_CONTRACEPTION, copyDay, addPeriodRange, setPeriodEnd, isPeriodFlow, newId } from './model.js';
import { URGENT } from './insights.js';
import { glyph, meter } from './icons.js';

export const visibleCats = () => CATEGORIES.filter((c) => !S.state.settings.hidden.includes(c.id));

const flowList = (cur) => [...FLOWS, ...(cur === 'period' ? [{ id: 'period', label: 'Level not noted' }] : [])].map((f) => ({ ...f, mark: f.id !== 'period' && meter(f.id) }));

export function openDay(start = today()) {
  let date = start, openItem = null, details = false, addingTag = false, more = false;
  const opened = structuredClone(S.state), base = S.undo.length;
  let changed = false;
  const rec = () => S.state.days[date] ?? {};
  const edit = (fn, opts = {}) => { if (change((s) => fn((s.days[date] ??= {})), { day: date, ...opts })) changed = true; if (!opts.quiet) sheet.update(); };
  const set = (k, v, opts) => edit((r) => { r[k] = v ?? undefined; }, opts);
  const go = (d) => { if (!isDate(d) || (d > today() && !S.state.days[d])) return; date = d; openItem = null; addingTag = false; sheet.update(); };

  const tapItem = (group, id) => {
    const it = ITEMS[id], key = group + ':' + id;
    edit((r) => {
      r.s ??= {};
      if (!(id in r.s)) {
        if (it.single) for (const o of Object.keys(r.s)) if (ITEMS[o].cat === it.cat) delete r.s[o];
        r.s[id] = 0; openItem = it.sev ? key : null;
      } else if (it.sev) openItem = openItem === key ? null : key;
      else { delete r.s[id]; openItem = null; }
    });
  };
  const items = (group, ids, label) => {
    const s = rec().s ?? {}, active = openItem?.startsWith(group + ':') ? openItem.slice(group.length + 1) : null;
    return [h('div', { class: 'tiles', role: 'group', 'aria-label': label }, ids.map((id) => {
      const it = ITEMS[id], on = id in s;
      return h('button', { type: 'button', class: 'tile', 'aria-pressed': String(on), 'aria-expanded': it.sev && on ? String(active === id) : null, 'data-k': group + ':' + id, onclick: () => tapItem(group, id) },
        h('span', { class: 'disc' }, glyph(id)), h('span', null, it.label), on && s[id] ? h('span', { class: 'sev' }, SEVERITY[s[id]]) : null);
    })),
    active && active in s && h('div', { class: 'sevrow', role: 'group', 'aria-label': ITEMS[active].label + ' severity, optional' },
      [1, 2, 3].map((n) => chip(SEVERITY[n], s[active] === n, () => { edit((r) => { r.s[active] = r.s[active] === n ? 0 : n; }); }, { 'data-k': 'sev' + n })),
      btn('Remove', () => { const k = openItem; openItem = null; edit((r) => { delete r.s[active]; }); sheet.el.querySelector(`[data-k="${CSS.escape(k)}"]`)?.focus(); }, { class: 'plain' }))];
  };

  const bleedingBox = (r) => {
    if (!(isPeriodFlow(r.flow) || r.flow === 'spotting' || r.changes !== undefined || r.clots || r.leaks || r.soak)) return null;
    const some = [r.changes !== undefined && `${r.changes} changes`, r.clots && CLOTS.find((c) => c.id === r.clots).label.toLowerCase(), r.leaks && 'leaks', r.soak && 'soaked hourly'].filter(Boolean).join(', ');
    return h('div', { class: 'more' },
      h('button', { type: 'button', class: 'row', 'aria-expanded': String(details), 'data-k': 'details', onclick: () => { details = !details; sheet.update(); } }, h('span', { class: 'grow' }, 'Bleeding details', h('small', null, some || 'Optional')), h('span', { class: 'plus', 'aria-hidden': 'true' }, details ? '–' : '+')),
      details && h('div', { class: 'stack' },
        h('div', { class: 'row flat' }, h('span', { class: 'grow' }, 'Product changes', h('small', null, 'Pads, tampons, cup or underwear')),
          h('div', { class: 'stepper' }, h('button', { type: 'button', 'aria-label': 'One fewer', 'data-k': 'less', onclick: () => set('changes', r.changes > 0 ? r.changes - 1 : null) }, '–'),
            h('output', { 'aria-live': 'polite', 'aria-label': r.changes === undefined ? 'Not logged' : `${r.changes} changes` }, r.changes ?? '·'),
            h('button', { type: 'button', 'aria-label': 'One more', 'data-k': 'more', onclick: () => set('changes', Math.min(99, (r.changes ?? 0) + 1)) }, '+'))),
        choices('Clots', CLOTS, r.clots, (v) => set('clots', v)),
        h('small', { class: 'hint' }, 'Large means about the size of a 2 euro coin (2.5 cm) or bigger.'),
        h('div', { class: 'choices' }, chip('Leaks', r.leaks, () => set('leaks', !r.leaks), { 'data-k': 'leaks' }), chip('Soaked a pad or tampon hourly', r.soak, () => set('soak', !r.soak), { 'data-k': 'soak' }))),
      (r.soak || (details && r.flow === 'heavy')) && h('div', { class: 'card care' }, r.soak && h('p', null, 'If soaking a pad or tampon every hour goes on for several hours, contact a clinician.'), h('p', null, URGENT)));
  };

  const modules = (r) => {
    const m = S.state.settings.modules, out = [];
    if (!(m.bbt || m.mucus || m.ov || m.sex)) return null;
    if (m.bbt) {
      const u = r.bbt?.u ?? S.state.settings.tempUnit, range = u === 'C' ? [34, 42] : [93, 108];
      out.push(h('h3', null, 'Basal body temperature'), h('div', { class: 'inline' }, h('input', {
        type: 'text', inputmode: 'decimal', 'aria-label': `Temperature in °${u}`, 'data-k': 'bbt', value: r.bbt?.v ?? '', autocomplete: 'off', placeholder: u === 'C' ? '36.50' : '97.70',
        // Valid values are kept while typing, so closing the app mid-entry loses nothing.
        oninput: (e) => { const v = Number(e.target.value.trim().replace(',', '.')); if (v >= range[0] && v <= range[1]) set('bbt', { v, u }, { key: 'bbt' + date, wait: 250, quiet: true }); },
        onchange: (e) => {
          const t = e.target.value.trim().replace(',', '.');
          // No redraw here: this runs while the next button is being tapped, and redrawing would swallow that tap.
          if (!t) return set('bbt', null, { quiet: true });
          const v = Number(t);
          if (!Number.isFinite(v) || v < range[0] || v > range[1]) { e.target.setAttribute('aria-invalid', 'true'); return toast(`Enter a temperature between ${range[0]} and ${range[1]} °${u}.`); }
          e.target.removeAttribute('aria-invalid');
          set('bbt', { v, u }, { key: 'bbt' + date, quiet: true });
        },
      }), h('span', null, '°' + u)));
    }
    if (m.mucus) out.push(h('h3', null, 'Cervical mucus'), choices('Cervical mucus', MUCUS, r.mucus, (v) => set('mucus', v)));
    if (m.ov) out.push(h('h3', null, 'Ovulation test'), choices('Ovulation test', OVTEST, r.ov, (v) => set('ov', v)));
    if (m.sex) out.push(h('h3', null, 'Sexual activity'), choices('Sexual activity', SEX, r.sex, (v) => set('sex', v)), h('div', { class: 'choices' }, chip('Pain during or after', r.sexPain, () => set('sexPain', !r.sexPain), { 'data-k': 'sexPain' })));
    out.push(h('p', { class: 'hint' }, NOT_CONTRACEPTION));
    return out;
  };

  const addTag = (input) => {
    const name = input.value.trim().slice(0, 40); if (!name) return;
    addingTag = false;
    const old = S.state.tags.find((t) => t.name.toLowerCase() === name.toLowerCase());
    if (change((s) => {
      let id = old?.id; if (id) delete s.tags.find((t) => t.id === id).off; else { id = newId(); s.tags.push({ id, name }); }
      const r = (s.days[date] ??= {}); r.tags = [...new Set([...(r.tags ?? []), id])];
    })) changed = true;
    sheet.update();
  };

  const sheet = openSheet({
    title: () => (date === today() ? 'Today' : date === addDays(today(), -1) ? 'Yesterday' : fmtLong(date)),
    cls: 'tall',
    render() {
      const r = rec(), cats = visibleCats();
      let favs = S.state.settings.favorites.filter((id) => ITEMS[id] && cats.some((c) => c.id === ITEMS[id].cat));
      // One-of-three rows (energy, sleep) stay whole. Everything else appears once: in Favorites or under More.
      const single = (id) => ITEMS[id].single, up = cats.filter((c) => c.single && favs.some((id) => ITEMS[id].cat === c.id));
      favs = favs.filter((id) => !single(id));
      const left = cats.filter((c) => !up.includes(c)).map((c) => ({ id: c.id, label: c.label, ids: c.items.map((i) => i.id).filter((id) => !favs.includes(id)) })).filter((g) => g.ids.length);
      // Categories with a single button share one row instead of taking a heading each.
      const lone = left.filter((g) => ['bloating', 'acne'].includes(g.id)), rest = left.filter((g) => !lone.includes(g));
      if (lone.length) rest.splice(Math.min(1, rest.length), 0, { id: 'body', label: lone.length > 1 ? 'Bloating and skin' : lone[0].id === 'acne' ? 'Skin' : 'Bloating', ids: lone.flatMap((g) => g.ids) });
      const logged = rest.flatMap((g) => g.ids).filter((id) => id in (r.s ?? {})).map((id) => ITEMS[id].label), openRest = more || (!favs.length && !up.length);
      const tags = S.state.tags.filter((t) => !t.off || r.tags?.includes(t.id));
      const next = addDays(date, 1);
      return [
        h('div', { class: 'daynav' }, iconBtn('left', 'Previous day', () => go(addDays(date, -1)), { 'data-k': 'prev' }),
          dateInput(date, (v) => { if (v > today()) { toast('Future days cannot be logged.'); sheet.update(); } else go(v); }, { 'aria-label': 'Date being edited', max: today(), 'data-k': 'date' }),
          iconBtn('right', 'Next day', () => go(next), { 'data-k': 'next', disabled: next > today() && !S.state.days[next] })),
        !S.state.settings.hidden.includes('flow') && [h('h3', { class: 'first' }, 'Flow'), choices('Flow', flowList(r.flow), r.flow, (v) => set('flow', v), { cls: 'flow' }), isPeriodFlow(r.flow) && h('div', { class: 'choices' }, chip('Last day of this period', r.last, () => set('last', !r.last), { 'data-k': 'last' })), bleedingBox(r)],
        favs.length > 0 && [h('h3', null, 'Favorites'), items('fav', favs, 'Favorites')],
        up.map((c) => [h('h3', null, c.label), items(c.id, c.items.map((i) => i.id), c.label)]),
        rest.length > 0 && h('div', { class: 'more' },
          h('button', { type: 'button', class: 'row', 'aria-expanded': String(openRest), 'data-k': 'moresym', onclick: () => { more = !openRest; sheet.update(); } }, h('span', { class: 'grow' }, 'More symptoms', h('small', null, logged.length ? 'Logged: ' + logged.join(', ') : rest.map((g) => g.label).join(', '))), h('span', { class: 'plus', 'aria-hidden': 'true' }, openRest ? '–' : '+')),
          openRest && h('div', { class: 'stack' }, rest.map((g) => [h('h3', null, g.label), items(g.id, g.ids, g.label)]))),
        h('h3', null, 'Tags'), h('div', { class: 'choices', role: 'group', 'aria-label': 'Tags' }, tags.map((t) => chip(t.name, r.tags?.includes(t.id), () => edit((x) => { x.tags = x.tags?.includes(t.id) ? x.tags.filter((i) => i !== t.id) : [...(x.tags ?? []), t.id]; }), { 'data-k': 'tag:' + t.id })),
          !addingTag && btn('+ New tag', () => { addingTag = true; sheet.update(); sheet.el.querySelector('[data-k=newtag]').focus(); }, { class: 'plain', 'data-k': 'addtag' })),
        addingTag && h('form', { class: 'inline', onsubmit: (e) => { e.preventDefault(); addTag(e.target.elements[0]); } }, h('input', { type: 'text', 'aria-label': 'New tag name', maxlength: 40, 'data-k': 'newtag', autocomplete: 'off' }), h('button', { class: 'btn primary', type: 'submit' }, 'Add')),
        h('h3', null, 'Note'), h('textarea', { rows: 3, 'aria-label': 'Note', maxlength: 20000, 'data-k': 'note', autocomplete: 'off', oninput: (e) => set('note', e.target.value, { key: 'note' + date, wait: 250, quiet: true }), value: r.note ?? '' }),
        modules(r),
        h('p', { class: 'hint' }, 'Saves by itself. Anything you leave blank is “not logged”, not “no symptom”.'),
      ];
    },
    foot(s) {
      const from = addDays(date, -1), can = !!S.state.days[from];
      return [btn('Undo', () => { undoLast(); openItem = null; s.update(); }, { disabled: S.undo.length <= base, 'data-k': 'undo' }),
        btn(date === today() ? 'Same as yesterday' : 'Same as day before', () => { if (change((st) => copyDay(st, from, date))) changed = true; s.update(); }, { disabled: !can, class: 'grow', 'data-k': 'same' }),
        btn('Done', () => s.close(), { class: 'primary' })];
    },
    onclose() {
      if (!S.state) return;
      S.refresh();
      if (changed) toast('Saved', { label: 'Undo', run: () => { restoreTo(opened); toast('Changes undone.'); } });
    },
  });
  // The note is typed without redrawing, so enable Undo as soon as there is something to undo.
  sheet.el.addEventListener('input', () => { const u = sheet.el.querySelector('[data-k=undo]'); if (u) u.disabled = S.undo.length <= base; });
  return sheet;
}

/** Asks how long a period lasted. Nothing is filled in until a day is chosen. */
export function openEnd(p, title = 'What was the last day?') {
  const max = Math.max(1, Math.min(14, daysBetween(p.start, today()) + 1)), first = p.length;
  openSheet({
    title, cls: 'small',
    render: (s) => [h('p', null, `This period started on ${fmtDay(p.start)}. Empty days up to the last one will be logged as period days. You can edit any of them later.`),
      h('div', { class: 'choices days', role: 'group', 'aria-label': 'Last day' }, Array.from({ length: Math.max(0, max - first + 1) }, (_, i) => first + i).map((n) => { const d = addDays(p.start, n - 1); return chip([h('strong', null, fmtDay(d)), h('small', null, `${n} day${n === 1 ? '' : 's'}`)], false, () => { const before = structuredClone(S.state); if (!change((st) => setPeriodEnd(st, Array.from({ length: n }, (_, k) => addDays(p.start, k))))) return; s.close(); toast(`Saved: ${n} day${n === 1 ? '' : 's'}.`, { label: 'Undo', run: () => restoreTo(before) }); }); }))],
    foot: (s) => [btn('Not sure', () => s.close())],
  });
}

/** One tap from Today while a period may still be going. */
export async function stillBleeding(p, flow) {
  const t = today(), gap = Array.from({ length: Math.max(0, daysBetween(p.end, t) - 1) }, (_, i) => addDays(p.end, i + 1)).filter((d) => !S.state.days[d]?.flow);
  const fill = gap.length > 0 && isPeriodFlow(flow) && await ask({ title: 'And the days in between?', body: `Nothing is logged for ${gap.length === 1 ? fmtDay(gap[0]) : `${fmtDay(gap[0])} to ${fmtDay(gap.at(-1))}`}. Was there bleeding then too?`, ok: 'Yes, log them', cancel: 'Leave empty' });
  if (!S.state) return;
  const before = structuredClone(S.state);
  if (change((s) => { for (const d of fill ? gap : []) (s.days[d] ??= {}).flow = 'period'; (s.days[t] ??= {}).flow = flow; })) toast('Logged for today', { label: 'Undo', run: () => restoreTo(before) });
}

/** Fill in a past period in one go. */
export function openRange(near = null) {
  let from = near ?? '', to = '', err = '';
  openSheet({
    title: 'Add a past period',
    render: () => [h('p', null, 'Use this for dates you are sure about. Days that already have a flow level keep it.'),
      field('First day', h('input', { type: 'date', max: today(), value: from, oninput: (e) => { from = e.target.value; } })),
      field('Last day', h('input', { type: 'date', max: today(), value: to, oninput: (e) => { to = e.target.value; } }), 'Leave empty to add only the first day.'),
      err && h('p', { class: 'error', role: 'alert' }, err)],
    foot: (s) => [btn('Cancel', () => s.close()), btn('Add as logged', async () => {
      const end = to || from; err = '';
      if (!isDate(from)) err = 'Choose the first day.';
      else if (end < from) err = 'The last day is before the first day.';
      else if (end > today()) err = 'Future days cannot be logged.';
      const n = err ? 0 : daysBetween(from, end) + 1;
      if (!err && n > 60) err = 'That is more than 60 days. Please check the dates.';
      if (err) return s.update();
      if (n > 14 && !(await ask({ title: `Add ${n} days?`, body: `This logs bleeding on every day from ${fmtDayYear(from)} to ${fmtDayYear(end)}.`, ok: 'Add' }))) return;
      let res; const before = structuredClone(S.state);
      if (!change((st) => { const ds = Array.from({ length: n }, (_, i) => addDays(from, i)); res = addPeriodRange(st, from, end, ds); if (to && to < today()) setPeriodEnd(st, ds); })) return;
      s.close();
      const bits = [res.kept.length && `${res.kept.length} already logged and kept`, res.changed.length && `${res.changed.length} changed from spotting or none`].filter(Boolean).join(', ');
      toast(`Added${bits ? ` (${bits})` : ''}.`, { label: 'Undo', run: () => restoreTo(before) });
    }, { class: 'primary' })],
  });
}

const MARGINS = [{ id: 2, label: '± 2 days' }, { id: 4, label: '± 4 days' }, { id: 7, label: '± a week' }];
export const marginPicker = (value, on) => choices('How sure are you?', MARGINS, value, on, { allowClear: false });

export function openEstimates(near = null) {
  let date = near ?? '', margin = 4, err = '';
  openSheet({
    title: 'Your estimates',
    render(s) {
      const covered = analysis().covered;
      return [h('p', null, 'For a period you remember only roughly. It is shown with an outline, and stays separate from logged days.'),
        field('It started around', h('input', { type: 'date', max: today(), value: date, oninput: (e) => { date = e.target.value; } })),
        h('div', { class: 'field' }, 'How sure are you?', marginPicker(margin, (v) => { margin = v; s.update(); })),
        err && h('p', { class: 'error', role: 'alert' }, err),
        btn('Add estimate', async () => {
          err = !isDate(date) ? 'Choose a date.' : date > today() ? 'An estimate is for the past. Choose an earlier date.' : '';
          if (err) return s.update();
          const close = S.state.estimates.find((e) => Math.abs(daysBetween(e.date, date)) <= 7);
          if (close && !(await ask({ title: 'Replace the nearby estimate?', body: `You already have an estimate around ${fmtDayYear(close.date)}.`, ok: 'Replace' }))) return;
          const before = structuredClone(S.state);
          if (!change((st) => { st.estimates = st.estimates.filter((e) => e.id !== close?.id); st.estimates.push({ id: newId(), date, margin }); })) return;
          date = ''; s.update(); toast('Estimate added.', { label: 'Undo', run: () => { restoreTo(before); s.update(); } });
        }, { class: 'primary big' }),
        S.state.estimates.length > 0 && h('h3', null, 'Saved estimates'),
        [...S.state.estimates].sort((a, b) => (a.date < b.date ? 1 : -1)).map((e) => h('div', { class: 'row' }, h('span', { class: 'grow' }, `Around ${fmtDayYear(e.date)}, ± ${e.margin} days`, covered.includes(e.id) && h('small', null, 'Not used: a logged period or another estimate covers it')),
          btn('Delete', () => { const before = structuredClone(S.state); change((st) => { st.estimates = st.estimates.filter((x) => x.id !== e.id); }); s.update(); toast('Estimate deleted.', { label: 'Undo', run: () => { restoreTo(before); s.update(); } }); }, { class: 'plain', 'aria-label': `Delete estimate around ${fmtDayYear(e.date)}` })))];
    },
  });
}

/** Asks. Never fills anything in by itself. */
export function openGap(c) {
  const len = c.length ?? daysBetween(c.start, today());
  const answer = (v, s) => { change((st) => { st.gapAnswers[c.start] = v; }); s.close(); };
  openSheet({
    title: 'Was a period missed in the log?',
    render: (s) => [h('p', null, c.length === null ? `It has been ${len} days since the start on ${fmtDayYear(c.start)}.` : `There are ${len} days between ${fmtDayYear(c.start)} and ${fmtDayYear(c.nextStart)}.`),
      h('p', null, 'That is longer than your other cycles, or simply long. It may be right. The app only wants to know how to count it.'),
      h('div', { class: 'stack' },
        btn('Yes, add the dates', () => { answer('missed', s); openRange(); }, { class: 'big' }),
        btn('Yes, but I only know roughly', () => { answer('missed', s); openEstimates(); }, { class: 'big' }),
        btn('No, this gap is real', () => { answer('real', s); toast('Counted as one cycle.'); }, { class: 'big' }),
        btn('Not sure', () => { answer('unsure', s); toast('Left out of forecasts. You can change this in Insights.'); }, { class: 'big' }))],
  });
}
