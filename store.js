// Bibliothèque : carnets, dossiers, tags, favoris, pages. Même logique que l'app iPad.
import { db } from "./db.js";
import { uid } from "./ui.js";
import { copyPageAssets, deleteAssets, pageAssetIds, blobToDataURL, dataURLToBlob } from "./assets.js";

export const NOTEBOOK_COLORS = ["F26B4B", "F7C948", "9BD27A", "8DB8F0", "C9B6F2", "F49AC1", "2B2B2E", "E9DFC8", "3E7C6B", "2F5BEA"];
export const FOLDER_COLORS = ["F7C948", "8DB8F0", "F26B4B", "9BD27A", "C9B6F2", "F49AC1", "F2A93B", "6E6A64"];
export const COVER_STYLES = [["solid", "Uni"], ["spine", "Reliure"], ["stripes", "Rayures"], ["dots", "Pois"], ["grid", "Carreaux"], ["duo", "Bicolore"], ["label", "Étiquette"]];
export const COVER_FONTS = [["condensed", "Condensée"], ["rounded", "Arrondie"], ["serif", "Classique"], ["script", "Manuscrite"]];
export const PAPERS = [["blank", "Vierge"], ["lined", "Ligné"], ["grid", "Quadrillé"], ["dotted", "Pointillé"], ["cornell", "Cornell"], ["millimeter", "Millimétré"]];
export const PAPER_COLORS = [["white", "Blanc", "FFFFFF"], ["cream", "Crème", "F7F0E1"], ["gray", "Gris", "ECECEC"], ["dark", "Nuit", "232326"]];
export const FORMATS = [["a4", "A4", 210, 297], ["a5", "A5", 148, 210], ["letter", "Letter", 215.9, 279.4], ["custom", "Personnalisé", 180, 240]];
export const SORTS = [["modified", "Dernière modification"], ["created", "Date de création"], ["title", "Nom"]];
export const BACKGROUNDS = [
  ["offWhite", "Blanc cassé", "F6F3EE"], ["cream", "Crème", "F2EADB"], ["pink", "Rose", "F4C7D4"], ["butter", "Jaune doux", "F8E7A8"],
  ["sky", "Bleu ciel", "CFE2F5"], ["sage", "Sauge", "D6E7CF"], ["lilac", "Lilas", "E4DBF5"], ["pearl", "Gris perle", "E7E7EA"], ["night", "Nuit", "121214"],
];
export const MM = 96 / 25.4;

export function pageSizePoints(ps) {
  const w = ps.w * MM, h = ps.h * MM;
  return ps.landscape ? { w: h, h: w } : { w, h };
}
export function pageSizeLabel(ps) {
  const f = FORMATS.find((x) => x[0] === ps.format);
  const base = ps.format === "custom" ? `${Math.round(ps.w)} × ${Math.round(ps.h)} mm` : f[1];
  return ps.landscape ? base + " paysage" : base;
}
export const paperHex = (c) => (PAPER_COLORS.find((x) => x[0] === c) || PAPER_COLORS[0])[2];

const norm = (s) => (s || "").normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("fr");

class Store {
  notebooks = [];
  folders = [];
  images = new Map();
  listeners = new Set();

  async load() {
    const [nbs, folders, images] = await Promise.all([db.all("notebooks"), db.all("folders"), db.all("images")]);
    this.notebooks = nbs.map(migrateNotebook);
    this.folders = folders;
    for (const i of images) this.images.set(i.id, i.data);
  }

  onChange(fn) { this.listeners.add(fn); }
  changed() { this.listeners.forEach((f) => f()); }

  // ----- lecture -----
  notebook(id) { return this.notebooks.find((n) => n.id === id); }
  folder(id) { return this.folders.find((f) => f.id === id); }
  notebooksIn(folderId) { return this.notebooks.filter((n) => (n.folderId || null) === (folderId || null)); }
  foldersIn(parentId) { return this.folders.filter((f) => (f.parentId || null) === (parentId || null)).sort((a, b) => a.name.localeCompare(b.name, "fr")); }
  recent(limit) { return this.notebooks.filter((n) => n.openedAt).sort((a, b) => b.openedAt - a.openedAt).slice(0, limit); }
  favorites() { return this.notebooks.filter((n) => n.favorite); }
  withTag(t) { return this.notebooks.filter((n) => n.tags.some((x) => x.toLowerCase() === t.toLowerCase())); }
  get allTags() {
    const seen = new Map();
    for (const n of this.notebooks) for (const t of n.tags) if (!seen.has(t.toLowerCase())) seen.set(t.toLowerCase(), t);
    return [...seen.values()].sort((a, b) => a.localeCompare(b, "fr"));
  }
  search(q) {
    const words = norm(q).split(/\s+/).filter(Boolean);
    return this.notebooks.filter((n) => {
      const hay = norm([n.title, ...n.tags, this.folder(n.folderId)?.name].join(" "));
      return words.every((w) => hay.includes(w));
    });
  }
  searchFolders(q) { const w = norm(q); return this.folders.filter((f) => norm(f.name).includes(w)); }
  itemCount(folderId) { return this.notebooksIn(folderId).length + this.foldersIn(folderId).length; }
  breadcrumb(id) {
    const path = [];
    let f = this.folder(id);
    while (f) { path.unshift(f); f = this.folder(f.parentId); }
    return path;
  }
  isSameOrDescendant(id, ancestor) {
    let f = this.folder(id);
    while (f) { if (f.id === ancestor) return true; f = this.folder(f.parentId); }
    return false;
  }
  flattenedFolders(parent = null, depth = 0, out = []) {
    for (const f of this.foldersIn(parent)) { out.push({ folder: f, depth }); this.flattenedFolders(f.id, depth + 1, out); }
    return out;
  }
  coverPhoto(nb) { return nb.photoId ? this.images.get(nb.photoId) : null; }

  sorted(list, order) {
    const l = [...list];
    if (order === "title") l.sort((a, b) => a.title.localeCompare(b.title, "fr"));
    else if (order === "created") l.sort((a, b) => b.created - a.created);
    else l.sort((a, b) => b.modified - a.modified);
    return l;
  }

  // ----- carnets -----
  async saveNotebook(nb, touch = true) {
    if (touch) nb.modified = Date.now();
    await db.put("notebooks", nb);
    this.changed();
  }

  async createNotebook(o, pages) {
    const list = pages?.length ? pages : [{ id: uid(), paper: o.paper, paperColor: o.paperColor, template: null, strokes: [] }];
    const nb = {
      id: uid(), title: o.title.trim() || "Sans titre", color: o.color, coverStyle: o.coverStyle, coverFont: o.coverFont,
      photoId: null, pageSize: o.pageSize, paper: o.paper, paperColor: o.paperColor, folderId: o.folderId || null,
      tags: [], favorite: false, created: Date.now(), modified: Date.now(), openedAt: null, pageIds: list.map((p) => p.id),
    };
    if (o.photo) nb.photoId = await this.putImage(o.photo);
    await db.putMany("pages", list);
    await db.put("notebooks", nb);
    this.notebooks.push(nb);
    this.changed();
    return nb;
  }

  async putImage(data) {
    const id = uid();
    await db.put("images", { id, data });
    this.images.set(id, data);
    return id;
  }

  async setCoverPhoto(nb, data) {
    if (nb.photoId) { await db.deleteMany("images", [nb.photoId]); this.images.delete(nb.photoId); nb.photoId = null; }
    if (data) nb.photoId = await this.putImage(data);
  }

  async markOpened(nb) { nb.openedAt = Date.now(); await this.saveNotebook(nb, false); }
  async toggleFavorite(nb) { nb.favorite = !nb.favorite; await this.saveNotebook(nb, false); }
  async rename(nb, t) { if (t?.trim()) { nb.title = t.trim(); await this.saveNotebook(nb); } }
  async setTags(nb, tags) {
    const out = [];
    for (const t of tags.map((x) => x.trim().replace(/^#/, "")).filter(Boolean)) if (!out.some((o) => o.toLowerCase() === t.toLowerCase())) out.push(t);
    nb.tags = out; await this.saveNotebook(nb, false);
  }
  async moveNotebook(nb, folderId) { nb.folderId = folderId || null; await this.saveNotebook(nb, false); }

  async duplicateNotebook(nb) {
    const pages = await this.loadPages(nb);
    const copies = [];
    for (const p of pages) copies.push(await copyPageAssets({ ...structuredClone(p), id: uid() }));
    const copy = { ...structuredClone(nb), id: uid(), title: nb.title + " (copie)", pageIds: copies.map((p) => p.id), created: Date.now(), modified: Date.now(), openedAt: null, favorite: false };
    if (nb.photoId) copy.photoId = await this.putImage(this.images.get(nb.photoId));
    await db.putMany("pages", copies);
    await db.put("notebooks", copy);
    this.notebooks.push(copy);
    this.changed();
  }

  async deleteNotebook(nb) {
    const pages = await this.loadPages(nb);
    await deleteAssets(pages.flatMap(pageAssetIds));
    await db.deleteMany("pages", nb.pageIds);
    if (nb.photoId) { await db.deleteMany("images", [nb.photoId]); this.images.delete(nb.photoId); }
    await db.deleteMany("notebooks", [nb.id]);
    this.notebooks = this.notebooks.filter((n) => n.id !== nb.id);
    this.changed();
  }

  // ----- dossiers -----
  async createFolder(name, color, parentId) {
    const f = { id: uid(), name: name.trim() || "Nouveau dossier", color, parentId: parentId || null, created: Date.now() };
    await db.put("folders", f); this.folders.push(f); this.changed();
  }
  async updateFolder(f, name, color) { f.name = name.trim() || f.name; f.color = color; await db.put("folders", f); this.changed(); }
  async moveFolder(f, parentId) {
    if (parentId && this.isSameOrDescendant(parentId, f.id)) return;
    f.parentId = parentId || null; await db.put("folders", f); this.changed();
  }
  /** Supprime le dossier ; son contenu remonte d'un niveau. */
  async deleteFolder(f) {
    for (const n of this.notebooksIn(f.id)) { n.folderId = f.parentId || null; await db.put("notebooks", n); }
    for (const c of this.foldersIn(f.id)) { c.parentId = f.parentId || null; await db.put("folders", c); }
    await db.deleteMany("folders", [f.id]);
    this.folders = this.folders.filter((x) => x.id !== f.id);
    this.changed();
  }

  // ----- pages -----
  async loadPages(nb) {
    const pages = await Promise.all(nb.pageIds.map((id) => db.get("pages", id)));
    return pages.map((p, i) => migratePage(p ?? { id: nb.pageIds[i] }, nb));
  }
  async savePages(pages) { await db.putMany("pages", pages); }
  async setPageOrder(nb, pageIds) { nb.pageIds = pageIds; await this.saveNotebook(nb); }
  async removePages(ids) { await db.deleteMany("pages", ids); }

  // ----- sauvegarde complète -----
  async exportAll() {
    const [notebooks, pages, folders, images, assetRows, fontRows] = await Promise.all(["notebooks", "pages", "folders", "images", "assets", "fonts"].map((s) => db.all(s)));
    const assets = [];
    for (const a of assetRows) assets.push({ id: a.id, kind: a.kind, data: await blobToDataURL(a.blob) });
    const fonts = [];
    for (const f of fontRows) fonts.push({ id: f.id, family: f.family, name: f.name, data: await blobToDataURL(new Blob([f.data])) });
    return { app: "encre", version: 2, date: new Date().toISOString(), notebooks, pages, folders, images, assets, fonts };
  }

  /** Ajoute ce qui manque ; rien d'existant n'est modifié ni supprimé. */
  async importAll(data) {
    if (data?.app !== "encre") throw new Error("Ce fichier n'est pas une sauvegarde Encre.");
    const sum = { notebooks: 0, folders: 0, skipped: 0 };
    const haveF = new Set(this.folders.map((f) => f.id));
    const newFolders = data.folders.filter((f) => { if (haveF.has(f.id)) { sum.skipped++; return false; } return true; });
    const haveN = new Set(this.notebooks.map((n) => n.id));
    const newNbs = data.notebooks.filter((n) => { if (haveN.has(n.id)) { sum.skipped++; return false; } return true; });
    const pageIds = new Set(newNbs.flatMap((n) => n.pageIds));
    const imgIds = new Set(newNbs.map((n) => n.photoId).filter(Boolean));
    await db.putMany("folders", newFolders);
    await db.putMany("pages", data.pages.filter((p) => pageIds.has(p.id)));
    const imgs = data.images.filter((i) => imgIds.has(i.id));
    await db.putMany("images", imgs);
    const newPages = data.pages.filter((p) => pageIds.has(p.id));
    const assetIds = new Set(newPages.flatMap(pageAssetIds));
    const haveA = new Set((await db.all("assets")).map((a) => a.id));
    for (const a of data.assets || []) {
      if (!assetIds.has(a.id) || haveA.has(a.id)) continue;
      await db.put("assets", { id: a.id, kind: a.kind, blob: await dataURLToBlob(a.data) });
    }
    const haveFonts = await db.all("fonts");
    for (const f of data.fonts || []) {
      if (haveFonts.some((x) => x.id === f.id || x.name === f.name)) continue;
      await db.put("fonts", { id: f.id, family: f.family, name: f.name, data: await (await dataURLToBlob(f.data)).arrayBuffer() });
      sum.fonts = (sum.fonts || 0) + 1;
    }
    await db.putMany("notebooks", newNbs);
    this.folders.push(...newFolders);
    this.notebooks.push(...newNbs.map(migrateNotebook));
    for (const i of imgs) this.images.set(i.id, i.data);
    sum.notebooks = newNbs.length; sum.folders = newFolders.length;
    this.changed();
    return sum;
  }
}

// Carnets créés par la toute première version web : on complète les champs manquants.
function migrateNotebook(n) {
  const styleMap = { plain: "solid" };
  return {
    coverStyle: styleMap[n.style] || n.style || "spine", coverFont: "condensed", photoId: null,
    pageSize: { format: "a4", w: 210, h: 297, landscape: false }, paperColor: "white", folderId: null,
    tags: [], favorite: false, openedAt: null, created: Date.now(), modified: Date.now(),
    ...n,
    paper: n.paper === "dots" ? "dotted" : (n.paper || "lined"),
  };
}
function migratePage(p, nb) {
  return { paper: nb.paper, paperColor: nb.paperColor, template: null, strokes: [], elements: [], ...p, paper: (p.paper === "dots" ? "dotted" : p.paper) || nb.paper };
}

export const store = new Store();
