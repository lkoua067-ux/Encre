// Fichiers d'un carnet : pages PDF importées, fonds importés, images posées sur les pages.
// Rangés à part (IndexedDB « assets ») et chargés seulement quand une page en a besoin.
import { db } from "./db.js";
import { uid } from "./ui.js";

const ready = new Map();   // id -> HTMLImageElement décodée
const pending = new Map(); // id -> Promise
const LIMIT = 8;           // images en grand gardées en mémoire (page affichée et voisines)
const pinned = new Map();  // images prêtées le temps d'un dessin (miniatures, export)

export async function putAsset(blob, kind = "image") {
  const id = uid();
  await db.put("assets", { id, kind, blob });
  return id;
}

export async function getBlob(id) { return (await db.get("assets", id))?.blob || null; }

/** Image déjà prête (pour dessiner tout de suite), ou null. */
export function imageNow(id) { return id ? ready.get(id) || pinned.get(id) || null : null; }

/**
 * Prête les images `ids` le temps de `fn`, une page à la fois, sans les garder en mémoire :
 * un PDF de plusieurs centaines de pages ne sature pas l'iPad.
 */
let queue = Promise.resolve();
export function withImages(ids, fn) {
  const run = queue.then(async () => {
    const urls = [];
    try {
      for (const id of new Set(ids.filter(Boolean))) {
        if (ready.has(id)) continue;
        const blob = await getBlob(id);
        if (!blob) continue;
        const img = new Image(), url = URL.createObjectURL(blob);
        urls.push(url); img.src = url;
        try { await img.decode(); pinned.set(id, img); } catch {}
      }
      return await fn();
    } finally {
      for (const id of ids) pinned.delete(id);
      for (const u of urls) URL.revokeObjectURL(u);
    }
  });
  queue = run.catch(() => {});
  return run;
}

export function loadImage(id) {
  if (!id) return Promise.resolve(null);
  if (ready.has(id)) { const img = ready.get(id); ready.delete(id); ready.set(id, img); return Promise.resolve(img); }
  if (!pending.has(id)) {
    pending.set(id, (async () => {
      try {
        const blob = await getBlob(id);
        if (!blob) return null;
        const img = new Image();
        img.src = URL.createObjectURL(blob);
        await img.decode();
        ready.set(id, img);
        while (ready.size > LIMIT) {
          const [old, oimg] = ready.entries().next().value;
          URL.revokeObjectURL(oimg.src); ready.delete(old);
        }
        return img;
      } catch { return null; } finally { pending.delete(id); }
    })());
  }
  return pending.get(id);
}

/** Tous les fichiers utilisés par une page. */
export function pageAssetIds(p) {
  const ids = [];
  if (p?.template?.image) ids.push(p.template.image);
  if (p?.template?.thumb) ids.push(p.template.thumb);
  for (const e of p?.elements || []) if (e.img) ids.push(e.img);
  return ids;
}

/** Images en grand d'une page (pas sa miniature). */
export function preloadPage(p) { return Promise.all(pageAssetIds(p).filter((id) => id !== p?.template?.thumb).map(loadImage)); }

/** Copie les fichiers d'une page (dupliquer) : la copie a ses propres fichiers. */
export async function copyPageAssets(p) {
  const map = new Map();
  for (const id of pageAssetIds(p)) {
    if (map.has(id)) continue;
    const rec = await db.get("assets", id);
    if (!rec) continue;
    map.set(id, await putAsset(rec.blob, rec.kind));
  }
  if (p.template?.image && map.has(p.template.image)) p.template.image = map.get(p.template.image);
  if (p.template?.thumb && map.has(p.template.thumb)) p.template.thumb = map.get(p.template.thumb);
  for (const e of p.elements || []) if (e.img && map.has(e.img)) e.img = map.get(e.img);
  return p;
}

export async function deleteAssets(ids) {
  if (!ids.length) return;
  for (const id of ids) { const img = ready.get(id); if (img) { URL.revokeObjectURL(img.src); ready.delete(id); } }
  await db.deleteMany("assets", ids);
}

export async function blobToDataURL(blob) {
  return new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = reject; r.readAsDataURL(blob); });
}
export async function dataURLToBlob(url) { return (await fetch(url)).blob(); }

/** Image (fichier ou photo) réduite à `maxSide` pixels, en JPEG (ou PNG si elle a de la transparence). */
export async function imageFileToBlob(file, maxSide = 2048) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const r = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * r)), h = Math.max(1, Math.round(img.naturalHeight * r));
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    c.getContext("2d").drawImage(img, 0, 0, w, h);
    const png = /png|gif|webp/i.test(file.type);
    const blob = await new Promise((res) => c.toBlob(res, png ? "image/png" : "image/jpeg", 0.85));
    c.width = c.height = 0;
    if (!blob) throw new Error("image");
    return { blob, w, h };
  } finally { URL.revokeObjectURL(url); }
}
