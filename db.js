// Stockage local (IndexedDB) : carnets, dossiers, pages, images, fichiers (PDF, photos), polices. Rien ne quitte l'iPad.
const DB_NAME = "encre";
const STORES = ["notebooks", "pages", "folders", "images", "assets", "fonts"];
let dbp;

function open() {
  dbp ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 3);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const s of STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

function run(store, mode, fn) {
  return open().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const result = fn(tx);
    tx.oncomplete = () => resolve(result?.result ?? result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  }));
}

export const db = {
  all: (store) => run(store, "readonly", (tx) => tx.objectStore(store).getAll()),
  get: (store, id) => run(store, "readonly", (tx) => tx.objectStore(store).get(id)),
  put: (store, value) => run(store, "readwrite", (tx) => { tx.objectStore(store).put(value); }),
  putMany: (store, values) => run(store, "readwrite", (tx) => { const s = tx.objectStore(store); values.forEach((v) => s.put(v)); }),
  deleteMany: (store, ids) => run(store, "readwrite", (tx) => { const s = tx.objectStore(store); ids.forEach((id) => s.delete(id)); }),
};

// Demande à Safari de ne pas effacer les données pour faire de la place.
export async function askPersistence() {
  try { if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist(); } catch {}
}
