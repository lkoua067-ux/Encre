// Écran principal « étagère » : titre, pastilles (dossiers, tags), carnets en tranches,
// récents empilés, barre du bas avec le « + » rouge. Fidèle à l'app iPad.
import { $, el, icon, showMenu, onLongPress, openSheet, confirmBox, promptBox, alertBox, swatches, segmented, formBlock, readImageFile, pickFile, uid } from "./ui.js";
import { store, NOTEBOOK_COLORS, FOLDER_COLORS, COVER_STYLES, COVER_FONTS, PAPERS, PAPER_COLORS, FORMATS, SORTS, BACKGROUNDS, pageSizePoints, pageSizeLabel } from "./store.js";
import { spine, spineWidth, recentCard, coverPreview, folderShape } from "./covers.js";
import { previewCanvas, startOfDay, startOfWeek, startOfMonth, fmt } from "./paper.js";
import { importPdf, exportSheet, pdfPageSize, PdfError } from "./pdfio.js";
import { progressBox } from "./ui.js";

let section = { type: "all" };
let query = "";
let onOpen = () => {};
const sortOrder = () => localStorage.getItem("library.sortOrder") || "modified";

export function initLibrary(open) {
  onOpen = open;
  const root = $("#library");
  root.replaceChildren(
    el("div", { class: "lib-scroll" },
      el("header", { class: "lib-head" },
        el("div", { class: "lib-titles" },
          el("div", { id: "crumbs", class: "crumbs" }),
          el("h1", { id: "lib-title", class: "display huge" }),
          el("div", { class: "lib-sub" }, el("span", { id: "lib-script", class: "script tilt" }), el("span", { id: "lib-count", class: "count" }))),
        el("div", { class: "lib-tools" },
          el("label", { class: "search" }, icon("search", 18),
            el("input", { id: "search", type: "search", placeholder: "Rechercher", autocomplete: "off", oninput: (e) => { query = e.target.value; render(); } }),
            el("button", { id: "search-clear", type: "button", class: "clear", "aria-label": "Effacer la recherche", hidden: true, onclick: () => { $("#search").value = ""; query = ""; render(); } }, icon("x", 16))),
          el("button", { id: "sort-btn", type: "button", class: "round", "aria-label": "Trier", onclick: (e) => sortMenu(e.currentTarget) }, icon("sort", 19)))),
      el("div", { id: "chips", class: "chips-row" }),
      el("div", { id: "lib-main" })),
    bottomNav());
  store.onChange(() => { if (!$("#library").hidden) render(); });
  window.addEventListener("resize", () => { if (!$("#library").hidden) render(); });
  applyBackground();
  render();
}

export function showLibrary() { $("#library").hidden = false; render(); }

// ---------- Contenu selon la section ----------

const searching = () => query.trim().length > 0;
const folderId = () => (section.type === "folder" ? section.id : null);

function currentNotebooks() {
  const o = sortOrder();
  if (searching()) return store.sorted(store.search(query), o);
  switch (section.type) {
    case "all": return store.sorted(store.notebooksIn(null), o);
    case "folder": return store.sorted(store.notebooksIn(section.id), o);
    case "recents": return store.recent(40);
    case "favorites": return store.sorted(store.favorites(), o);
    case "tag": return store.sorted(store.withTag(section.tag), o);
  }
  return [];
}
function currentFolders() {
  if (searching()) return store.searchFolders(query.trim());
  if (section.type === "all") return store.foldersIn(null);
  if (section.type === "folder") return store.foldersIn(section.id);
  return [];
}

function titles() {
  if (searching()) return ["Recherche", `« ${query.trim()} »`];
  switch (section.type) {
    case "all": return ["Ma bibliothèque", "toutes mes idées !"];
    case "recents": return ["Récents", "ouverts récemment"];
    case "favorites": return ["Favoris", "mes préférés"];
    case "folder": return [store.folder(section.id)?.name || "Dossier", "rangés ici"];
    case "tag": return ["#" + section.tag, "carnets avec ce tag"];
  }
}

function select(s) {
  query = ""; $("#search").value = "";
  section = s;
  $(".lib-scroll").scrollTop = 0;
  render();
}

function render() {
  if (section.type === "folder" && !store.folder(section.id)) section = { type: "all" };
  const nbs = currentNotebooks(), folders = currentFolders();
  const [title, script] = titles();
  $("#lib-title").textContent = title;
  $("#lib-script").textContent = script;
  $("#lib-count").textContent = [`${nbs.length} carnet${nbs.length > 1 ? "s" : ""}`, folders.length ? `${folders.length} dossier${folders.length > 1 ? "s" : ""}` : null].filter(Boolean).join(" · ");
  $("#search-clear").hidden = !searching();

  // fil d'Ariane
  const crumbs = $("#crumbs");
  crumbs.replaceChildren();
  if (section.type === "folder" && !searching()) {
    const path = store.breadcrumb(section.id);
    crumbs.append(el("button", { type: "button", onclick: () => select({ type: "all" }) }, "Bibliothèque"));
    for (const f of path.slice(0, -1)) crumbs.append(icon("chevR", 12), el("button", { type: "button", onclick: () => select({ type: "folder", id: f.id }) }, f.name));
    crumbs.append(icon("chevR", 12));
  }

  renderChips(folders, nbs.length);

  // étagère et récents
  const main = $("#lib-main");
  const contentW = Math.max(innerWidth - 80, 280);
  const wide = contentW >= 960;
  const recents = section.type === "all" && !searching() ? store.recent(3) : [];
  const shelfBox = nbs.length ? shelf(nbs, wide && recents.length ? contentW - 420 : contentW) : emptyState();
  if (wide && recents.length) main.replaceChildren(el("div", { class: "lib-wide" }, shelfBox, recentStack(recents)));
  else main.replaceChildren(...(recents.length ? [recentStack(recents)] : []), shelfBox);
  updateNav();
}

function renderChips(folders, count) {
  const chips = $("#chips");
  chips.replaceChildren();
  const lead = { all: `Tous · ${store.notebooks.length}`, recents: `Récents · ${count}`, favorites: `Favoris · ${count}`, folder: `Ce dossier · ${count}`, tag: `#${section.tag} · ${count}` }[section.type];
  if (!searching()) chips.append(el("span", { class: "chip filled" }, lead));
  for (const f of folders) {
    const chip = el("button", { type: "button", class: "chip", onclick: () => select({ type: "folder", id: f.id }) },
      el("span", { class: "dot", style: { background: "#" + f.color } }), el("span", {}, f.name), el("span", { class: "n" }, String(store.itemCount(f.id))));
    onLongPress(chip, (pt) => folderMenu(f, pt));
    chips.append(chip);
  }
  if (!searching() && (section.type === "all" || section.type === "folder"))
    chips.append(el("button", { type: "button", class: "chip dashed", onclick: () => folderSheet({ parent: folderId() }) }, icon("plus", 14), section.type === "folder" ? "Sous-dossier" : "Dossier"));
  if (section.type === "all" && !searching())
    for (const t of store.allTags) chips.append(el("button", { type: "button", class: "chip", onclick: () => select({ type: "tag", tag: t }) }, "#" + t));
}

function shelf(nbs, width) {
  const rows = [];
  let cur = [], used = 16;
  for (const nb of nbs) {
    const w = spineWidth(nb) + 6;
    if (used + w > width && cur.length) { rows.push(cur); cur = []; used = 16; }
    cur.push(nb); used += w;
  }
  if (cur.length) rows.push(cur);
  return el("div", { class: "shelf", style: { width: width + "px" } }, rows.map((row) =>
    el("div", { class: "shelf-row" },
      el("div", { class: "spines" }, row.map((nb) => {
        const b = el("button", { type: "button", class: "spine-btn", "aria-label": "Ouvrir " + nb.title, onclick: () => open(nb) }, spine(nb));
        onLongPress(b, (pt) => notebookMenu(nb, pt));
        return b;
      })),
      el("div", { class: "plank" }))));
}

function recentStack(nbs) {
  const rot = [2, -6, 7], xo = [30, 0, 44];
  const items = nbs.slice(0, 3);
  const stack = el("div", { class: "recent-stack", style: { height: (items.length - 1) * 82 + 210 + "px" } });
  [...items.entries()].reverse().forEach(([i, nb]) => {
    const b = el("button", { type: "button", class: "recent-btn", "aria-label": "Ouvrir " + nb.title, onclick: () => open(nb),
      style: { transform: `translate(${xo[i]}px, ${(items.length - 1 - i) * 82}px) rotate(${rot[i]}deg)` } }, recentCard(nb, i === 0));
    onLongPress(b, (pt) => notebookMenu(nb, pt));
    stack.append(b);
  });
  return el("div", { class: "recents" }, el("div", { class: "script big" }, "ouverts récemment"), stack);
}

function emptyState() {
  const msg = searching() ? "Aucun titre de carnet ne correspond."
    : { all: "L'étagère est vide. Commence par un premier carnet.", folder: "Aucun carnet dans ce dossier pour l'instant.", recents: "Les carnets que tu ouvres apparaîtront ici.", favorites: "Appui long sur un carnet › « Ajouter aux favoris ».", tag: "Aucun carnet avec ce tag." }[section.type];
  const canCreate = !searching() && (section.type === "all" || section.type === "folder");
  return el("div", { class: "empty" },
    el("div", { class: "empty-art" },
      el("div", { class: "empty-books" },
        el("div", { style: { background: "#D7263D", width: "56px", height: "200px" } }),
        el("div", { style: { background: "#F7C948", width: "48px", height: "170px" } }),
        el("div", { style: { background: "#2F5BEA", width: "62px", height: "220px" } }),
        el("button", { type: "button", class: "empty-add", "aria-label": "Créer un carnet", disabled: !canCreate, onclick: () => newNotebookSheet() }, icon("plus", 22))),
      el("div", { class: "plank", style: { width: "280px" } })),
    el("p", {}, msg),
    canCreate ? el("button", { type: "button", class: "pill accent", onclick: () => newNotebookSheet() }, "Créer un carnet") : null);
}

async function open(nb) {
  await store.markOpened(nb);
  onOpen(nb);
}

// ---------- Importer un PDF ----------

/** Crée un carnet à partir d'un PDF : format de la 1re page, une page de carnet par page du PDF. */
async function importPdfNotebook() {
  const file = await pickFile("application/pdf,.pdf");
  if (!file) return;
  const prog = progressBox("Import du PDF…");
  try {
    const { pages } = await importPdf(file, prog.set);
    const title = file.name.replace(/\.pdf$/i, "") || "PDF";
    let h = 0; for (const ch of title) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const nb = await store.createNotebook({
      title, color: NOTEBOOK_COLORS[h % NOTEBOOK_COLORS.length], coverStyle: "label", coverFont: "condensed",
      pageSize: pdfPageSize(pages[0]), paper: "blank", paperColor: "white", folderId: folderId(),
    }, pages.map((x) => ({ id: uid(), paper: "blank", paperColor: "white", template: { kind: "pdf", image: x.image, ...(x.thumb ? { thumb: x.thumb } : {}) }, strokes: [], elements: [] })));
    prog.close();
    open(nb);
  } catch (e) {
    prog.close();
    alertBox("PDF", e instanceof PdfError ? e.message : "Ce PDF n'a pas pu être importé.");
  }
}

// ---------- Barre du bas ----------

function bottomNav() {
  const nav = el("nav", { class: "bottom-nav" },
    navBtn("books", "Bibliothèque", "lib", () => select({ type: "all" })),
    navBtn("clock", "Récents", "recents", () => select({ type: "recents" })),
    el("button", { type: "button", class: "nav-plus", "aria-label": "Créer", onclick: (e) => showMenu(e.currentTarget, [
      { label: "Nouveau carnet", icon: "book", action: () => newNotebookSheet() },
      { label: "Nouveau dossier", icon: "folder", action: () => folderSheet({ parent: folderId() }) },
      { label: "Importer un PDF", icon: "pdf", action: importPdfNotebook },
      "-",
      { label: "Sauvegarder la bibliothèque", icon: "save", action: backup },
      { label: "Restaurer une sauvegarde", icon: "restore", action: restore },
    ]) }, icon("plus", 28)),
    navBtn("heart", "Favoris", "favorites", () => select({ type: "favorites" })),
    navBtn("palette", "Fond de l'app", null, backgroundSheet));
  return nav;
}
function navBtn(ic, label, key, action) {
  return el("button", { type: "button", class: "nav-btn", "data-key": key || "", "aria-label": label, onclick: action }, icon(ic, 22));
}
function updateNav() {
  const active = ["all", "folder", "tag"].includes(section.type) ? "lib" : section.type;
  document.querySelectorAll(".nav-btn").forEach((b) => b.classList.toggle("on", b.dataset.key === active));
}

function sortMenu(anchor) {
  showMenu(anchor, SORTS.map(([k, label]) => ({ label, checked: sortOrder() === k, action: () => { localStorage.setItem("library.sortOrder", k); render(); } })), { title: "Trier par" });
}

// ---------- Menus (appui long) ----------

function notebookMenu(nb, pt) {
  showMenu(pt, [
    { label: "Ouvrir", icon: "book", action: () => open(nb) },
    { label: "Exporter en PDF", icon: "share", action: async () => exportSheet(nb, await store.loadPages(nb)) },
    { label: nb.favorite ? "Retirer des favoris" : "Ajouter aux favoris", icon: "heart", action: () => store.toggleFavorite(nb) },
    { label: "Renommer", icon: "pencil", action: async () => { const t = await promptBox("Renommer le carnet", nb.title, "Nom", "Renommer"); if (t) store.rename(nb, t); } },
    { label: "Personnaliser la couverture", icon: "palette", action: () => coverSheet(nb) },
    { label: "Tags…", icon: "tag", action: () => tagsSheet(nb) },
    { label: "Déplacer…", icon: "folder", action: () => moveSheet({ nb }) },
    { label: "Dupliquer", icon: "copy", action: () => store.duplicateNotebook(nb) },
    "-",
    { label: "Supprimer", icon: "trash", danger: true, action: async () => {
      if (await confirmBox(`Supprimer « ${nb.title} » ?`, "Le carnet et toutes ses pages seront effacés. Cette action est irréversible.", "Supprimer définitivement")) store.deleteNotebook(nb);
    } },
  ], { title: nb.title });
}

function folderMenu(f, pt) {
  showMenu(pt, [
    { label: "Ouvrir", icon: "folder", action: () => select({ type: "folder", id: f.id }) },
    { label: "Renommer / couleur", icon: "pencil", action: () => folderSheet({ folder: f }) },
    { label: "Déplacer…", icon: "chevR", action: () => moveSheet({ folder: f }) },
    "-",
    { label: "Supprimer le dossier", icon: "trash", danger: true, action: async () => {
      if (await confirmBox(`Supprimer le dossier « ${f.name} » ?`, "Son contenu (carnets et sous-dossiers) sera conservé et déplacé dans le dossier parent.", "Supprimer le dossier")) store.deleteFolder(f);
    } },
  ], { title: f.name });
}

// ---------- Couverture : champs communs ----------

function coverFields(v, refresh) {
  const photoRow = el("div", { class: "row-gap" });
  const renderPhoto = () => photoRow.replaceChildren(...[
    el("button", { type: "button", class: "soft-pill", onclick: async () => {
      const f = await pickFile("image/*"); if (!f) return;
      try { v.photo = await readImageFile(f, 1400); v.photoChanged = true; refresh(); renderPhoto(); } catch { alertBox("Photo", "Cette photo n'a pas pu être lue."); }
    } }, icon("photo", 18), v.photo ? "Changer de photo" : "Choisir une photo"),
    v.photo ? el("button", { type: "button", class: "text-btn danger", onclick: () => { v.photo = null; v.photoChanged = true; refresh(); renderPhoto(); } }, icon("x", 16), "Retirer") : null].filter(Boolean));
  renderPhoto();

  const custom = el("input", { type: "color", value: "#" + v.color, oninput: (e) => { v.color = e.target.value.slice(1).toUpperCase(); sw.update(v.color); refresh(); } });
  const sw = swatches(NOTEBOOK_COLORS, v.color, (c) => { v.color = c; custom.value = "#" + c; refresh(); });
  const styles = el("div", { class: "grid-btns" });
  const renderStyles = () => styles.replaceChildren(...COVER_STYLES.map(([k, label]) => el("button", { type: "button", class: v.coverStyle === k ? "on" : "", onclick: () => { v.coverStyle = k; renderStyles(); refresh(); } }, label)));
  renderStyles();
  const fonts = el("div", { class: "font-btns" });
  const renderFonts = () => fonts.replaceChildren(...COVER_FONTS.map(([k, label]) => el("button", { type: "button", class: v.coverFont === k ? "on" : "", "aria-label": "Police " + label, onclick: () => { v.coverFont = k; renderFonts(); refresh(); } },
    el("span", { class: "cf-" + k + " big" }, k === "condensed" ? "AA" : "Aa"), el("small", {}, label))));
  renderFonts();
  return [sw, el("label", { class: "inline-field" }, "Autre couleur", custom),
    el("div", { class: "sub-label" }, "Motif"), styles,
    el("div", { class: "sub-label" }, "Police du titre"), fonts,
    el("div", { class: "sub-label" }, "Photo de couverture"), photoRow];
}

// ---------- Nouveau carnet ----------

const PLANS = [["none", "Pages simples"], ["monthly", "Agenda mensuel"], ["weekly", "Hebdomadaire"], ["daily", "Journalier"]];
const PLAN = {
  none: { def: 1, max: 1, unit: (n) => (n > 1 ? "pages" : "page") },
  monthly: { def: 12, max: 24, unit: () => "mois", kind: "monthly" },
  weekly: { def: 52, max: 104, unit: (n) => (n > 1 ? "semaines" : "semaine"), kind: "weekly" },
  daily: { def: 31, max: 366, unit: (n) => (n > 1 ? "jours" : "jour"), kind: "daily" },
};
function planDates(plan, start, count) {
  const first = plan === "monthly" ? startOfMonth(start) : plan === "weekly" ? startOfWeek(start) : startOfDay(start);
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(first);
    if (plan === "monthly") d.setMonth(d.getMonth() + i); else d.setDate(d.getDate() + (plan === "weekly" ? 7 * i : i));
    return d;
  });
}
function planSummary(plan, start, count) {
  const ds = planDates(plan, start, count);
  const o = plan === "monthly" ? { month: "long", year: "numeric" } : { day: "numeric", month: "long", year: "numeric" };
  return `${ds.length} pages, du ${fmt(ds[0], o)} au ${fmt(ds.at(-1), o)}. Tu peux ajouter d'autres pages ensuite.`;
}

export async function newNotebookSheet() {
  const v = { title: "", color: NOTEBOOK_COLORS[0], coverStyle: "spine", coverFont: "condensed", photo: null,
    paper: "lined", paperColor: "white", format: "a4", landscape: false, cw: 180, ch: 240, plan: "none", start: new Date(), count: 1 };
  const pageSize = () => {
    const f = FORMATS.find((x) => x[0] === v.format);
    const clamp = (x) => Math.min(Math.max(+x || 0, 50), 600);
    return v.format === "custom" ? { format: "custom", w: clamp(v.cw), h: clamp(v.ch), landscape: v.landscape } : { format: v.format, w: f[2], h: f[3], landscape: v.landscape };
  };

  const left = el("div", { class: "sheet-left" });
  const refresh = () => {
    const ps = pageSize(), pt = pageSizePoints(ps);
    left.replaceChildren(
      coverPreview({ title: v.title.trim() || "Sans titre", color: v.color, coverStyle: v.coverStyle, coverFont: v.coverFont, photo: v.photo }, pt.w / pt.h, 200),
      previewCanvas(v.paper, v.paperColor, null, pt.w, pt.h, 140),
      el("div", { class: "muted small" }, pageSizeLabel(ps)));
    renderPapers();
  };

  // Contenu (agenda)
  const planBox = el("div", { class: "plan-box" });
  const renderPlan = () => {
    planBox.replaceChildren();
    if (v.plan === "none") return;
    const p = PLAN[v.plan];
    const countLabel = el("span", {}, `${v.count} ${p.unit(v.count)}`);
    const summary = el("div", { class: "muted small" }, planSummary(v.plan, v.start, v.count));
    const setCount = (n) => { v.count = Math.min(Math.max(n, 1), p.max); countLabel.textContent = `${v.count} ${p.unit(v.count)}`; summary.textContent = planSummary(v.plan, v.start, v.count); };
    const date = el("input", { type: "date", value: isoDate(v.start), onchange: (e) => { if (e.target.value) { v.start = new Date(e.target.value + "T12:00"); summary.textContent = planSummary(v.plan, v.start, v.count); } } });
    planBox.append(
      el("label", { class: "inline-field" }, "Commence le", date),
      el("div", { class: "inline-field" }, countLabel, el("div", { class: "stepper" },
        el("button", { type: "button", "aria-label": "Moins", onclick: () => setCount(v.count - 1) }, "−"),
        el("button", { type: "button", "aria-label": "Plus", onclick: () => setCount(v.count + 1) }, "+"))),
      summary);
  };

  // Papier
  const papers = el("div", { class: "paper-grid" });
  function renderPapers() {
    const a4 = pageSizePoints({ w: 210, h: 297, landscape: false });
    papers.replaceChildren(...PAPERS.map(([k, label]) => el("button", { type: "button", class: "paper-choice" + (v.paper === k ? " on" : ""), onclick: () => { v.paper = k; refresh(); } },
      previewCanvas(k, v.paperColor, null, a4.w, a4.h, 80), el("span", {}, label))));
  }

  // Format
  const customBox = el("div", { class: "row-gap" });
  const renderCustom = () => {
    customBox.replaceChildren();
    if (v.format !== "custom") return;
    const mmField = (label, key) => el("label", { class: "mm-field" }, label, el("input", { type: "number", inputmode: "decimal", value: v[key], min: 50, max: 600, oninput: (e) => { v[key] = e.target.value; refresh(); } }), "mm");
    customBox.append(mmField("Largeur", "cw"), mmField("Hauteur", "ch"), el("div", { class: "muted small" }, "Entre 50 et 600 mm."));
  };

  const title = el("input", { class: "big-input", placeholder: "Mon carnet", maxlength: 80, oninput: (e) => { v.title = e.target.value; refresh(); } });
  const body = el("div", { class: "sheet-split" }, left, el("div", { class: "sheet-form" },
    formBlock("Nom", title),
    formBlock("Couverture", ...coverFields(v, refresh)),
    formBlock("Contenu", segmented(PLANS, v.plan, (p) => { v.plan = p; v.count = PLAN[p].def; renderPlan(); }), planBox),
    formBlock("Papier", papers, segmented(PAPER_COLORS.map(([k, l]) => [k, l]), v.paperColor, (c) => { v.paperColor = c; refresh(); })),
    formBlock("Format", segmented(FORMATS.map(([k, l]) => [k, l]), v.format, (f) => { v.format = f; renderCustom(); refresh(); }), customBox,
      el("label", { class: "inline-field" }, "Orientation paysage", el("input", { type: "checkbox", class: "switch", onchange: (e) => { v.landscape = e.target.checked; refresh(); } })))));
  refresh();

  let created = null;
  const ok = await openSheet({ title: "Nouveau carnet", confirm: "Créer", wide: true, body, onConfirm: async () => {
    const kind = PLAN[v.plan].kind;
    const pages = kind ? planDates(v.plan, v.start, v.count).map((d) => ({ id: uid(), paper: "blank", paperColor: v.paperColor, template: { kind, date: d.toISOString() }, strokes: [] })) : null;
    created = await store.createNotebook({ title: v.title, color: v.color, coverStyle: v.coverStyle, coverFont: v.coverFont, photo: v.photo, pageSize: pageSize(), paper: v.paper, paperColor: v.paperColor, folderId: folderId() }, pages);
  } });
  if (ok && created) open(created);
}

const isoDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// ---------- Personnaliser la couverture ----------

async function coverSheet(nb) {
  const v = { title: nb.title, color: nb.color, coverStyle: nb.coverStyle, coverFont: nb.coverFont, photo: store.coverPhoto(nb), photoChanged: false };
  const pt = pageSizePoints(nb.pageSize);
  const left = el("div", { class: "sheet-left" });
  const refresh = () => left.replaceChildren(coverPreview({ ...v, title: v.title.trim() || nb.title }, pt.w / pt.h, 200));
  const title = el("input", { class: "big-input", value: nb.title, maxlength: 80, oninput: (e) => { v.title = e.target.value; refresh(); } });
  refresh();
  await openSheet({ title: "Couverture", confirm: "Enregistrer", wide: true,
    body: el("div", { class: "sheet-split" }, left, el("div", { class: "sheet-form" }, formBlock("Nom", title), formBlock("Couverture", ...coverFields(v, refresh)))),
    onConfirm: async () => {
      Object.assign(nb, { title: v.title.trim() || nb.title, color: v.color, coverStyle: v.coverStyle, coverFont: v.coverFont });
      if (v.photoChanged) await store.setCoverPhoto(nb, v.photo);
      await store.saveNotebook(nb);
    } });
}

// ---------- Dossier ----------

async function folderSheet({ parent = null, folder = null }) {
  const v = { name: folder?.name || "", color: folder?.color || FOLDER_COLORS[0] };
  const art = el("div", { class: "center" });
  const refresh = () => art.replaceChildren(folderShape(v.color));
  refresh();
  await openSheet({ title: folder ? "Modifier le dossier" : "Nouveau dossier", confirm: folder ? "Enregistrer" : "Créer",
    body: el("div", { class: "sheet-form" }, art,
      formBlock("Nom", el("input", { class: "big-input", value: v.name, placeholder: "Nom du dossier", maxlength: 60, oninput: (e) => (v.name = e.target.value) })),
      formBlock("Couleur", swatches(FOLDER_COLORS, v.color, (c) => { v.color = c; refresh(); }))),
    onConfirm: () => (folder ? store.updateFolder(folder, v.name, v.color) : store.createFolder(v.name, v.color, parent)) });
}

// ---------- Tags ----------

async function tagsSheet(nb) {
  const box = el("div", { class: "sheet-form" });
  const input = el("input", { class: "big-input", placeholder: "ex. cours, perso, urgent", autocapitalize: "off" });
  const add = async () => { const t = input.value.trim(); if (!t) return; await store.setTags(nb, [...nb.tags, t]); input.value = ""; render(); };
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") add(); });
  const list = el("div"), sugg = el("div");
  const render = () => {
    list.replaceChildren(...(nb.tags.length ? nb.tags.map((t) => el("div", { class: "list-row" }, el("span", {}, "#" + t),
      el("button", { type: "button", class: "text-btn danger", onclick: async () => { await store.setTags(nb, nb.tags.filter((x) => x !== t)); render(); } }, "Retirer"))) : [el("div", { class: "muted" }, "Aucun tag")]));
    const others = store.allTags.filter((t) => !nb.tags.some((x) => x.toLowerCase() === t.toLowerCase()));
    sugg.replaceChildren(...(others.length ? [el("h4", {}, "Tags existants"), el("div", { class: "row-gap wrap" }, others.map((t) =>
      el("button", { type: "button", class: "chip small", onclick: async () => { await store.setTags(nb, [...nb.tags, t]); render(); } }, icon("plus", 13), t)))] : []));
  };
  render();
  box.append(formBlock("Tags du carnet", list), formBlock("Ajouter un tag", el("div", { class: "row-gap" }, input, el("button", { type: "button", class: "pill", onclick: add }, "Ajouter"))), sugg);
  await openSheet({ title: "Tags", cancel: null, confirm: "OK", body: box });
}

// ---------- Déplacer ----------

async function moveSheet({ nb, folder }) {
  const current = nb ? nb.folderId || null : folder.parentId || null;
  let done = null;
  const row = (name, color, depth, dest) => {
    const allowed = !folder || !dest || !store.isSameOrDescendant(dest, folder.id);
    return el("button", { type: "button", class: "list-row btn", disabled: !allowed, style: { paddingLeft: 16 + depth * 20 + "px" },
      onclick: async () => { if (nb) await store.moveNotebook(nb, dest); else await store.moveFolder(folder, dest); done?.(); } },
      el("span", { class: "row-icon", style: { color } }, icon(dest ? "folder" : "books", 18)), el("span", { class: "grow" }, name), current === dest ? icon("check", 18) : null);
  };
  const body = el("div", { class: "list" }, row("Bibliothèque (racine)", "var(--ink)", 0, null),
    store.flattenedFolders().map(({ folder: f, depth }) => row(f.name, "#" + f.color, depth, f.id)));
  const p = openSheet({ title: "Déplacer vers…", confirm: null, body });
  done = () => document.querySelector("dialog.sheet .bar-btn")?.click();
  await p;
}

// ---------- Fond de l'app ----------

export function applyBackground() {
  const key = localStorage.getItem("app.background") || "offWhite";
  const b = BACKGROUNDS.find((x) => x[0] === key) || BACKGROUNDS[0];
  document.documentElement.style.setProperty("--bg", "#" + b[2]);
  document.documentElement.classList.toggle("dark", key === "night");
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", "#" + b[2]);
}

export async function backgroundSheet() {
  const grid = el("div", { class: "bg-grid" });
  const render = () => {
    const cur = localStorage.getItem("app.background") || "offWhite";
    grid.replaceChildren(...BACKGROUNDS.map(([k, label, hex]) => el("button", { type: "button", class: "bg-choice" + (cur === k ? " on" : ""), "aria-label": "Fond " + label,
      onclick: () => { localStorage.setItem("app.background", k); applyBackground(); render(); } },
      el("div", { class: "bg-swatch", style: { background: "#" + hex, color: k === "night" ? "#fff" : "#1A1A1A" } }, "Aa"), el("span", {}, label))));
  };
  render();
  await openSheet({ title: "Fond de l'app", cancel: null, confirm: "OK",
    body: el("div", { class: "sheet-form" }, el("p", { class: "muted" }, "Choisis la couleur de fond de la bibliothèque et de l'éditeur. Les pages de tes carnets ne changent pas."), grid) });
}

// ---------- Sauvegarde ----------

async function backup() {
  const data = await store.exportAll();
  const d = new Date();
  const name = `Encre-sauvegarde-${isoDate(d)}.json`;
  const file = new File([JSON.stringify(data)], name, { type: "application/json" });
  const size = file.size > 1e6 ? (file.size / 1e6).toFixed(1) + " Mo" : Math.ceil(file.size / 1e3) + " ko";
  const body = el("div", { class: "sheet-form center-text" },
    el("div", { class: "big-check" }, icon("check", 40)),
    el("h2", { class: "display" }, "Sauvegarde prête"),
    el("p", { class: "muted" }, `${name} · ${size}`),
    el("button", { type: "button", class: "pill accent", onclick: async () => {
      if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: name }); } catch {} }
      else { const a = el("a", { href: URL.createObjectURL(file), download: name }); document.body.append(a); a.click(); a.remove(); }
    } }, "Enregistrer ou envoyer"),
    el("p", { class: "muted small" }, "Choisis « Enregistrer dans Fichiers » (iCloud Drive conseillé). Pour restaurer : « + » › Restaurer une sauvegarde."));
  await openSheet({ title: "Sauvegarde", cancel: null, confirm: "Fermer", body });
}

async function restore() {
  const f = await pickFile(".json,application/json");
  if (!f) return;
  try {
    const sum = await store.importAll(JSON.parse(await f.text()));
    const parts = [];
    if (sum.notebooks) parts.push(`${sum.notebooks} carnet${sum.notebooks > 1 ? "s" : ""}`);
    if (sum.folders) parts.push(`${sum.folders} dossier${sum.folders > 1 ? "s" : ""}`);
    if (sum.fonts) parts.push(`${sum.fonts} police${sum.fonts > 1 ? "s" : ""} (visible${sum.fonts > 1 ? "s" : ""} au prochain lancement)`);
    let msg = parts.length ? "Ajouté : " + parts.join(", ") + "." : (sum.skipped ? "Tout ce que contient cette sauvegarde est déjà dans ta bibliothèque." : "La sauvegarde est vide.");
    if (parts.length && sum.skipped) msg += ` ${sum.skipped} élément(s) déjà présent(s) n'ont pas été touchés.`;
    alertBox("Restauration terminée", msg);
  } catch (e) {
    alertBox("Attention", e.message?.startsWith("Ce fichier") ? e.message : "Ce fichier n'est pas une sauvegarde Encre lisible.");
  }
}
