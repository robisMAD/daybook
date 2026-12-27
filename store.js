// The only file that touches IndexedDB. It stores one encrypted record and nothing readable.
const NAME = 'daybook', VERSION = 1, STORE = 'vault', MAIN = 'main', BEFORE = 'before-upgrade';

function openDb() {
  return new Promise((res, rej) => {
    const q = indexedDB.open(NAME, VERSION);
    q.onupgradeneeded = (e) => {
      // Add future steps as "if (e.oldVersion < 2) ...". Never delete a store here.
      if (e.oldVersion < 1) q.result.createObjectStore(STORE);
    };
    q.onsuccess = () => { q.result.onversionchange = () => q.result.close(); res(q.result); };
    q.onerror = () => rej(q.error);
    q.onblocked = () => rej(new Error('Another copy of the app is open. Close it and try again.'));
  });
}

// iOS sometimes drops the database connection while the app is in the background,
// so each operation opens its own and one failure is retried.
async function run(mode, work) {
  for (let attempt = 0; ; attempt++) {
    let db;
    try {
      db = await openDb();
      return await new Promise((res, rej) => {
        const tx = db.transaction(STORE, mode, { durability: 'strict' });
        let out;
        work(tx.objectStore(STORE), (v) => { out = v; }, (e) => { tx.abort(); rej(e); });
        tx.oncomplete = () => res(out);
        tx.onerror = tx.onabort = () => rej(tx.error ?? new Error('Storage was interrupted.'));
      });
    } catch (e) {
      if (e instanceof Conflict || attempt >= 1) throw e;
      await new Promise((r) => setTimeout(r, 60));
    } finally { db?.close(); }
  }
}

export class Conflict extends Error {}

export const loadVault = () => run('readonly', (s, set) => { const q = s.get(MAIN); q.onsuccess = () => set(q.result ?? null); });

/** Refuses to overwrite if another window saved since we last loaded. */
export const saveVault = (rec, expectedRev) => run('readwrite', (s, set, fail) => {
  const q = s.get(MAIN);
  q.onsuccess = () => {
    const rev = q.result?.rev ?? 0;
    if (q.result && q.result.iv === rec.iv) return set(rev); // a retry of a save that had in fact finished
    if (rev !== expectedRev) return fail(new Conflict('Daybook was changed in another window.'));
    s.put({ ...rec, rev: rev + 1 }, MAIN);
    set(rev + 1);
  };
});
/** Keeps the encrypted record exactly as it was before a data upgrade. */
export const keepBeforeUpgrade = () => run('readwrite', (s) => { const q = s.get(MAIN); q.onsuccess = () => { if (q.result) s.put(q.result, BEFORE); }; });
export const dropBeforeUpgrade = () => run('readwrite', (s) => { s.delete(BEFORE); });

export function wipe() {
  return run('readwrite', (s) => { s.clear(); }).then(() => new Promise((res) => {
    const q = indexedDB.deleteDatabase(NAME);
    q.onsuccess = q.onerror = q.onblocked = () => res();
  }));
}
