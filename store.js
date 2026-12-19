// IndexedDB : scores {id,title,pageCount,createdAt,lastPage,part,parts (voir parts.js)}, pages {scoreId,n,blob}, marks {scoreId,n,strokes,bands[{y1,y2,voice?}]}
let dbp;
function db() {
  return dbp ??= new Promise((resolve, reject) => {
    const r = indexedDB.open('partitions', 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      d.createObjectStore('scores', { keyPath: 'id' });
      d.createObjectStore('pages', { keyPath: ['scoreId', 'n'] });
      d.createObjectStore('marks', { keyPath: ['scoreId', 'n'] });
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

const done = r => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
const os = async (store, mode) => (await db()).transaction(store, mode).objectStore(store);

export const get = async (store, key) => done((await os(store)).get(key));
export const all = async store => done((await os(store)).getAll());
export const put = async (store, value) => done((await os(store, 'readwrite')).put(value));

export async function deleteScore(id) {
  const tx = (await db()).transaction(['scores', 'pages', 'marks'], 'readwrite');
  const range = IDBKeyRange.bound([id, 0], [id, Infinity]);
  tx.objectStore('scores').delete(id);
  tx.objectStore('pages').delete(range);
  tx.objectStore('marks').delete(range);
  return new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });
}
