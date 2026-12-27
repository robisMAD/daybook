// Getting files out (share sheet, then download as a fallback) and in (file picker).
import { holdLock, releaseLock } from './core.js';
import { h, openSheet, btn, toast, topSheet } from './ui.js';

function download(file) {
  const url = URL.createObjectURL(file), a = h('a', { href: url, download: file.name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/** The file is prepared first, so the share sheet opens directly from the tap as iOS requires. */
export function exportSheet({ title, intro, file, ondone, share = 'Save or share…' }) {
  let asked = false;
  const finish = (s) => { ondone?.(); s.close(); toast('Exported.'); };
  openSheet({
    title,
    render: (s) => [intro.map((t) => (t instanceof Node ? t : h('p', null, t))), h('p', { class: 'mono' }, file.name),
      h('div', { class: 'stack' },
        navigator.canShare?.({ files: [file] }) && btn(share, async () => {
          holdLock();
          try { await navigator.share({ files: [file] }); finish(s); } catch (e) { if (e.name !== 'AbortError') toast('The share sheet did not open. Use “Download instead”.'); } finally { releaseLock(); }
        }, { class: 'primary big' }),
        btn('Download instead', () => { holdLock(); download(file); asked = true; s.update(); setTimeout(releaseLock, 3000); }, { class: 'big' }),
        asked && h('div', { class: 'card' }, h('p', null, 'Check that the file is really in Files or Downloads.'), btn('Yes, it was saved', () => finish(s), { class: 'primary' })))],
  });
}

/** Resolves with the chosen file, or null if nothing was chosen. */
export function pickFile() {
  return new Promise((res) => {
    const input = h('input', { type: 'file', class: 'visually-hidden', 'aria-hidden': 'true', tabindex: '-1' });
    const done = (f) => { input.remove(); releaseLock(); res(f); };
    input.addEventListener('change', () => done(input.files[0] ?? null));
    input.addEventListener('cancel', () => done(null));
    (topSheet()?.el ?? document.body).append(input);
    holdLock(); input.click();
  });
}
export const textFile = (name, text, type) => new File([text], name, { type });
