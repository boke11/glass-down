// One record in IndexedDB holds everything.
let opening;
const open = () => (opening ??= new Promise((ok, fail) => {
  const r = indexedDB.open('glass-down', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => { r.result.onclose = () => { opening = null; }; ok(r.result); };
  r.onerror = () => { opening = null; fail(r.error); };
}));
export async function load() {
  const db = await open();
  return new Promise((ok, fail) => {
    const r = db.transaction('kv').objectStore('kv').get('state');
    r.onsuccess = () => ok(r.result ?? null);
    r.onerror = () => fail(r.error);
  });
}
export async function save(state) {
  const copy = structuredClone(state);
  const db = await open();
  return new Promise((ok, fail) => {
    const t = db.transaction('kv', 'readwrite', { durability: 'strict' });
    t.objectStore('kv').put(copy, 'state');
    t.oncomplete = () => ok();
    t.onerror = t.onabort = () => fail(t.error);
  });
}
