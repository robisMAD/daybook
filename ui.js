// Small building blocks. All text goes in as text, never as HTML.
const NS = 'http://www.w3.org/2000/svg';
const SVG = new Set(['svg', 'path', 'circle', 'rect', 'line', 'polyline', 'g', 'text']);

export function h(tag, props, ...kids) {
  const el = SVG.has(tag) ? document.createElementNS(NS, tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'pos') for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) if (c !== undefined && c !== null && c !== false && c !== '') el.append(c instanceof Node ? c : String(c));
  return el;
}

const P = {
  gear: 'M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4Zm8.4-1.9.1-1.3-.1-1.3 2-1.6-2-3.4-2.4 1a8 8 0 0 0-2.2-1.3L15.4 3H8.6l-.4 2.4A8 8 0 0 0 6 6.700l-2.400-1-2 3.400 2 1.600-.1 1.300.1 1.300-2 1.600 2 3.400 2.400-1a8 8 0 0 0 2.200 1.300l.4 2.400h6.800l.4-2.400a8 8 0 0 0 2.200-1.300l2.400 1 2-3.400Z',
  today: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5.200l3.400 2', calendar: 'M4 6.500h16v13.500H4ZM4 10.500h16M8.500 4v4M15.500 4v4', insights: 'M5 20v-7M12 20V5M19 20v-11',
  close: 'M6 6l12 12M18 6L6 18', left: 'M14.500 5.500 8 12l6.500 6.500', right: 'M9.500 5.500 16 12l-6.500 6.500', dot: 'M12 8.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7Z',
};
export const icon = (n) => h('svg', { viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true' }, h('path', { d: P[n] }));

export const btn = (label, onclick, props = {}) => h('button', { type: 'button', onclick, ...props, class: 'btn ' + (props.class ?? '') }, label);
export const iconBtn = (name, label, onclick, props = {}) => h('button', { type: 'button', 'aria-label': label, onclick, ...props, class: 'iconbtn ' + (props.class ?? '') }, icon(name));

/** One toggle chip. */
export const chip = (label, on, onclick, props = {}) => h('button', { type: 'button', 'aria-pressed': on ? 'true' : 'false', onclick, ...props, class: 'chip ' + (props.class ?? '') }, label);
/** Choose one of a few. Choosing the active one again clears it when allowClear is set. */
export function choices(label, list, value, onpick, { k = label, allowClear = true, cls = '' } = {}) {
  return h('div', { class: 'choices ' + cls, role: 'group', 'aria-label': label }, list.map((o) => chip(o.mark ? [o.mark, o.label] : o.label, value === o.id, () => onpick(allowClear && value === o.id ? null : o.id), { 'data-k': `${k}:${o.id}` })));
}
export const toggle = (label, on, onchange, note, k = label) => h('label', { class: 'row' }, h('span', { class: 'grow' }, label, note && h('small', null, note)),
  h('input', { type: 'checkbox', role: 'switch', class: 'switch', checked: on, 'data-k': 'sw:' + k, onchange: (e) => onchange(e.target.checked) }));
export const linkRow = (label, note, onclick, props = {}) => h('button', { type: 'button', onclick, ...props, class: 'row ' + (props.class ?? '') }, h('span', { class: 'grow' }, label, note && h('small', null, note)), icon('right'));

// ---- sheets ---------------------------------------------------------------
const stack = [];
export function openSheet({ title, render, foot, onclose, cls = '' }) {
  const id = 'sheet-' + Math.random().toString(36).slice(2);
  const head = h('h2', { id, tabindex: '-1' }), body = h('div', { class: 'sheet-body' }), foote = h('div', { class: 'sheet-foot' });
  const dlg = h('dialog', { class: 'sheet ' + cls, 'aria-labelledby': id },
    h('div', { class: 'sheet-head' }, head, iconBtn('close', 'Close', () => api.close())), body, foote);
  const api = {
    el: dlg,
    update() {
      const top = body.scrollTop, k = dlg.contains(document.activeElement) ? document.activeElement.dataset?.k : null;
      head.textContent = typeof title === 'function' ? title() : title;
      body.replaceChildren(...[render(api)].flat(Infinity).filter(Boolean));
      const f = foot?.(api); foote.hidden = !f; foote.replaceChildren(...[f].flat(Infinity).filter(Boolean));
      body.scrollTop = top;
      if (k) dlg.querySelector(`[data-k="${CSS.escape(k)}"]`)?.focus({ preventScroll: true });
    },
    close(value) { if (dlg.open) { api.value = value; dlg.close(); finish(); } },
    toTop() { body.scrollTop = 0; head.focus({ preventScroll: true }); },
  };
  dlg.addEventListener('click', (e) => { if (e.target === dlg) api.close(); });
  // Runs straight away, not when the browser gets round to its "close" event, so that a
  // message shown right after closing is not attached to a sheet that is about to disappear.
  let done = false;
  const finish = () => { if (done) return; done = true; const i = stack.indexOf(api); if (i >= 0) stack.splice(i, 1); dlg.remove(); onclose?.(api.value); };
  dlg.addEventListener('close', finish);
  document.body.append(dlg);
  api.update();
  stack.push(api);
  dlg.showModal();
  head.focus({ preventScroll: true });
  return api;
}
export const closeAllSheets = () => { for (const s of [...stack].reverse()) s.close(); };
export const topSheet = () => stack.at(-1) ?? null;

export function ask({ title, body, ok, cancel = 'Cancel', danger, typed }) {
  return new Promise((res) => {
    let input;
    openSheet({
      title, cls: 'small',
      render: () => [[body].flat().map((t) => (t instanceof Node ? t : h('p', null, t))), typed && h('label', { class: 'field' }, `Type ${typed} to confirm`, (input = h('input', { type: 'text', autocapitalize: 'characters', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false' })))],
      foot: (s) => [btn(cancel, () => s.close(false)), btn(ok, () => { if (typed && input.value.trim().toUpperCase() !== typed) { input.setAttribute('aria-invalid', 'true'); input.focus(); return; } s.close(true); }, { class: danger ? 'danger' : 'primary' })],
      onclose: (v) => res(v === true),
    });
  });
}

let toastEl, toastTimer;
export function toast(text, action, ms = 6000) {
  hideToast();
  toastEl = h('div', { class: 'toast', role: 'status' }, h('span', { class: 'grow' }, text), action && h('button', { type: 'button', onclick: () => { hideToast(); action.run(); } }, action.label));
  (topSheet()?.el ?? document.body).append(toastEl);
  toastTimer = setTimeout(hideToast, ms);
}
export function hideToast() { clearTimeout(toastTimer); toastEl?.remove(); toastEl = null; }

/** iPhones report a change on every turn of the date wheel, so there we wait until the picker is closed. */
const wheel = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export function dateInput(value, onpick, props = {}) {
  let last = value ?? '';
  return h('input', { type: 'date', value: last, ...props, [wheel ? 'onblur' : 'onchange']: (e) => { if (e.target.value !== last) { last = e.target.value; onpick(last); } } });
}

export const field = (label, input, note) => h('label', { class: 'field' }, label, input, note && h('small', null, note));
