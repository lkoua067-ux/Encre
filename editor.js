// Éditeur d'un carnet, fidèle à l'app iPad : barre du haut (retour, pages, annuler, rétablir, main, « … » rouge),
// miniatures à gauche, capsule d'outils en haut, barre de sélection, navigation des pages en bas avec le « + » rouge.
import { $, el, icon, showMenu, onLongPress, openSheet, confirmBox, segmented, formBlock, uid, pickFile, alertBox, progressBox } from "./ui.js";
import { store, PAPERS, PAPER_COLORS, pageSizePoints } from "./store.js";
import { drawPage } from "./ink.js";
import { previewCanvas, TEMPLATES, DATED } from "./paper.js";
import { backgroundSheet } from "./library.js";
import { S, prefs, savePrefs, hooks, page, tool, TOOLS, SHAPES } from "./edstate.js";
import { initCanvas, resetView, requestRender, fitWidth, visibleCenter, clearSelection, deleteStrokeSelection, duplicateStrokeSelection, afterUndo } from "./canvas.js";
import * as EL from "./elements.js";
import { TEXT_FONTS, SIZE_MIN, SIZE_MAX, fontLib, fontLabel, fontFamily, fontManagerSheet } from "./fonts.js";
import { preloadPage, copyPageAssets, deleteAssets, pageAssetIds, putAsset, imageFileToBlob, withImages } from "./assets.js";
import { importPdf, exportSheet, PdfError } from "./pdfio.js";

const INK_PALETTE = ["000000", "1C1C1E", "4A4A4F", "8E8E93", "FFFFFF", "795548", "0D47A1", "2F5BEA", "1E88E5", "00A3BF", "004D40", "2E9E5B",
  "7CB342", "F2C14E", "F2A93B", "FF6F00", "F26B4B", "E5484D", "B71C1C", "D81B60", "F49AC1", "8E4EC6", "5E35B1", "A1887F"];
const HL_COLORS = ["FFE066", "A8E6A1", "FFB3D1", "9FD3FF", "FFC48C", "D7B8FF"];

let saveTimer = null, onCloseCb = null;

export function initEditor(onClose) {
  onCloseCb = onClose;
  const root = $("#editor");
  const stage = el("div", { class: "ed-stage" },
    el("div", { id: "capsule-wrap", class: "capsule-wrap" }, el("div", { id: "capsule", class: "capsule" }), el("div", { id: "selbar", class: "selbar", hidden: true })),
    el("div", { class: "page-nav" },
      el("button", { type: "button", id: "prev", class: "pn-btn", "aria-label": "Page précédente", onclick: () => goTo(S.index - 1) }, icon("chevL", 18)),
      el("span", { id: "pn-count", class: "pn-count" }),
      el("button", { type: "button", id: "next", class: "pn-btn", "aria-label": "Page suivante", onclick: () => goTo(S.index + 1) }, icon("chevR", 18)),
      el("button", { type: "button", class: "pn-plus", "aria-label": "Ajouter une page après celle-ci", onclick: () => gallery(S.index) }, icon("plus", 20))));
  root.replaceChildren(
    el("header", { class: "ed-top" },
      roundBtn("chevL", "Bibliothèque", close),
      roundBtn("sidebar", "Afficher les pages", togglePages, "toggle-pages"),
      el("div", { class: "ed-titles" }, el("div", { id: "ed-title", class: "display" }), el("div", { id: "ed-page", class: "script" })),
      el("div", { class: "grow" }),
      roundBtn("undo", "Annuler", undo, "undo"),
      roundBtn("redo", "Rétablir", redo, "redo"),
      roundBtn("hand", "Écrire avec le doigt", toggleFinger, "finger"),
      el("button", { type: "button", class: "round red", "aria-label": "Options de la page", onclick: (e) => pageMenu(e.currentTarget) }, icon("dots", 22))),
    el("div", { class: "ed-body" }, el("aside", { id: "strip", class: "strip" }), stage));
  initCanvas(stage);
  Object.assign(hooks, { markDirty, updateChrome, renderSelectionBar, renderCapsule });
  document.addEventListener("visibilitychange", () => { if (document.hidden) flush(); });
  window.addEventListener("pagehide", flush);
  document.addEventListener("keydown", (e) => {
    if ($("#editor").hidden || EL.isEditing() || e.target.closest?.("input, textarea, dialog")) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    if ((e.key === "Backspace" || e.key === "Delete") && S.sel) { e.preventDefault(); deleteSel(); }
  });
}

function roundBtn(ic, label, action, id) {
  return el("button", { type: "button", class: "round", id: id ? "b-" + id : null, "aria-label": label, onclick: action }, icon(ic, 20));
}

export async function openEditor(nb, startPage = 0) {
  S.nb = nb;
  S.pages = await store.loadPages(nb);
  S.index = Math.min(Math.max(startPage, 0), S.pages.length - 1);
  S.undo = []; S.redo = []; S.thumbs.clear(); S.sel = null;
  const pt = pageSizePoints(nb.pageSize);
  S.W = pt.w; S.H = pt.h;
  $("#ed-title").textContent = nb.title;
  $("#library").hidden = true;
  $("#editor").hidden = false;
  $("#strip").hidden = !prefs.showPages;
  $("#b-toggle-pages").classList.toggle("on", prefs.showPages);
  $("#b-finger").classList.toggle("on", S.finger);
  EL.setInteractive(prefs.tool === "text");
  renderCapsule();
  renderStrip();
  fitWidth();
  showPage();
}

async function close() {
  EL.endEditing(true);
  clearSelection();
  await flush();
  $("#editor").hidden = true;
  S.nb = null;
  onCloseCb?.();
}

// ---------- Page affichée ----------

function showPage() {
  EL.endEditing(true);
  resetView();
  updateChrome();
  const p = page();
  preloadPage(p).then(() => { if (page() === p) { requestRender(false); EL.rebuild(); } });
  // pages voisines prêtes à l'avance
  for (const q of [S.pages[S.index + 1], S.pages[S.index - 1]]) if (q) preloadPage(q);
}
hooks.showPage = showPage;

function updateChrome() {
  const n = S.pages.length;
  $("#ed-page").textContent = `page ${S.index + 1} sur ${n}`;
  $("#pn-count").textContent = `${S.index + 1} / ${n}`;
  $("#prev").disabled = S.index <= 0;
  $("#next").disabled = S.index >= n - 1;
  $("#b-undo").disabled = !S.undo.length;
  $("#b-redo").disabled = !S.redo.length;
  document.querySelectorAll(".thumb").forEach((t, i) => t.classList.toggle("on", i === S.index));
  document.querySelector(".thumb.on")?.scrollIntoView({ block: "nearest" });
}

function goTo(i) {
  if (i < 0 || i >= S.pages.length || i === S.index) return;
  EL.endEditing(true);
  clearSelection();
  flush();
  S.index = i;
  showPage();
}

// ---------- Miniatures ----------

function thumb(p) {
  if (!S.thumbs.has(p.id)) {
    const w = 108, s = w / S.W, dpr = Math.min(devicePixelRatio || 1, 2);
    const c = document.createElement("canvas");
    c.width = Math.round(w * dpr); c.height = Math.round(S.H * s * dpr);
    c.style.width = w + "px"; c.style.height = S.H * s + "px";
    // Avec sa petite image si c'est une page PDF (bien plus léger que la page en grand).
    const t = p.template, small = t?.thumb ? { ...p, template: { ...t, image: t.thumb } } : p;
    const draw = () => { const ctx = c.getContext("2d"); ctx.setTransform(s * dpr, 0, 0, s * dpr, 0, 0); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, S.W, S.H); drawPage(ctx, small, S.W, S.H, s); };
    draw();
    // Les images ne sont chargées que quand la miniature devient visible, une à la fois.
    const ids = pageAssetIds(small).filter((id) => !(t?.thumb && id === t.image));
    if (ids.length) c._load = () => { c._load = null; return withImages(ids, draw); };
    S.thumbs.set(p.id, c);
  }
  return S.thumbs.get(p.id);
}

let thumbObserver = null;
function renderStrip() {
  if (!prefs.showPages) return;
  const strip = $("#strip");
  thumbObserver?.disconnect();
  thumbObserver = new IntersectionObserver((entries) => {
    for (const en of entries) if (en.isIntersecting) { const c = en.target.querySelector("canvas"); thumbObserver.unobserve(en.target); c?._load?.(); }
  }, { root: strip, rootMargin: "400px 0px" });
  queueMicrotask(() => strip.querySelectorAll(".thumb").forEach((b) => thumbObserver.observe(b)));
  strip.replaceChildren(...S.pages.map((p, i) => {
    const b = el("button", { type: "button", class: "thumb" + (i === S.index ? " on" : ""), "aria-label": "Page " + (i + 1), onclick: () => goTo(i) },
      thumb(p), el("span", {}, String(i + 1)));
    onLongPress(b, (pt) => showMenu(pt, [
      { label: "Insérer une page simple après", icon: "page", action: () => insertPages([simplePage(i)], i) },
      { label: "Insérer un template après…", icon: "layers", action: () => gallery(i) },
      { label: "Dupliquer", icon: "copy", action: () => duplicatePage(i) },
      { label: "Supprimer", icon: "trash", danger: true, disabled: S.pages.length <= 1, action: () => deletePage(i) },
    ], { title: "Page " + (i + 1) }));
    return b;
  }), el("button", { type: "button", class: "thumb-add", "aria-label": "Ajouter une page à la fin", style: { aspectRatio: `${S.W} / ${S.H}` }, onclick: () => gallery(S.pages.length - 1) }, icon("plus", 22)));
}

function refreshThumb(p) { S.thumbs.delete(p.id); clearTimeout(refreshThumb.t); refreshThumb.t = setTimeout(renderStrip, 500); }

function togglePages() {
  prefs.showPages = !prefs.showPages; savePrefs();
  $("#strip").hidden = !prefs.showPages;
  $("#b-toggle-pages").classList.toggle("on", prefs.showPages);
  renderStrip();
}
function toggleFinger() {
  S.finger = !S.finger;
  $("#b-finger").classList.toggle("on", S.finger);
}

// ---------- Capsule d'outils ----------

function setTool(id) {
  if (id === prefs.tool) return;
  const was = prefs.tool;
  prefs.tool = id; savePrefs();
  if (was === "text") EL.setInteractive(false);
  if (id === "text") EL.setInteractive(true);
  if ((was === "lasso" || was === "transform") && S.sel?.kind === "strokes") clearSelection();
  renderCapsule();
}

const sep = () => el("span", { class: "cap-sep" });
const capBtn = (ic, label, action, on = false) => el("button", { type: "button", class: "cap-tool" + (on ? " on" : ""), "aria-label": label, title: label, onclick: action }, icon(ic, 19));

function currentColor() {
  if (prefs.tool === "hl") return prefs.hl;
  if (prefs.tool === "text") return prefs.text.color;
  return prefs.ink;
}

function renderCapsule() {
  const t = tool();
  const parts = TOOLS.map((x) => capBtn(x.icon, x.label, () => setTool(x.id), x.id === t.id));
  parts.push(sep());
  if (t.id === "shape") {
    parts.push(el("div", { class: "cap-group" }, SHAPES.map(([k, label, ic]) =>
      el("button", { type: "button", class: "cap-shape" + (prefs.shape === k ? " on" : ""), "aria-label": label, title: label, onclick: () => { prefs.shape = k; savePrefs(); renderCapsule(); } }, icon(ic, 17)))));
    parts.push(sep());
  }
  if (t.id === "text") parts.push(...textControls());
  if (t.color || t.id === "text") {
    const isHl = t.id === "hl", cur = currentColor();
    for (const c of isHl ? HL_COLORS : prefs.favorites) {
      const b = el("button", { type: "button", class: "cap-color" + (c.toUpperCase() === cur.toUpperCase() ? " on" : ""), "aria-label": "Couleur " + c, onclick: () => setColor(c) },
        el("span", { style: { background: "#" + c } }));
      if (!isHl) onLongPress(b, (pt) => showMenu(pt, [{ label: "Retirer des favoris", danger: true, action: () => { prefs.favorites = prefs.favorites.filter((x) => x !== c); savePrefs(); renderCapsule(); } }]));
      parts.push(b);
    }
    parts.push(capBtn("palette", "Plus de couleurs", (e) => palette(e.currentTarget)));
    parts.push(sep());
  }
  if (t.id === "eraser") {
    parts.push(el("div", { class: "cap-seg" }, segmented([[false, "Trait entier"], [true, "Pixel"]], prefs.pixelEraser, (v) => { prefs.pixelEraser = v; savePrefs(); renderCapsule(); })));
  }
  if (t.id === "lasso") parts.push(el("span", { class: "cap-hint" }, "Entoure des traits, puis glisse-les ou tire la poignée rouge"));
  if (t.id === "transform") parts.push(el("span", { class: "cap-hint" }, "Encadre des traits, glisse-les ou tire la poignée rouge · 2 doigts pour défiler"));
  if (t.def && !(t.id === "eraser" && !prefs.pixelEraser)) {
    const w = prefs.widths[t.id], d = 4 + 18 * (w - t.min) / (t.max - t.min);
    parts.push(el("button", { type: "button", class: "cap-width", "aria-label": "Épaisseur", onclick: (e) => widthPopover(e.currentTarget) },
      el("span", { style: { width: d + "px", height: d + "px" } })));
  }
  $("#capsule").replaceChildren(...parts);
}

function textControls() {
  const st = prefs.text;
  const aa = el("button", { type: "button", class: "cap-aa", "aria-label": "Police : " + fontLabel(st), title: "Police : " + fontLabel(st), onclick: (e) => fontMenu(e.currentTarget) },
    el("span", { style: { fontFamily: fontFamily(st), fontWeight: st.bold ? "700" : "400" } }, "Aa"));
  return [
    aa,
    el("button", { type: "button", class: "cap-mini", "aria-label": "Texte plus petit", disabled: st.size <= SIZE_MIN, onclick: () => setTextStyle({ ...prefs.text, size: Math.max(SIZE_MIN, prefs.text.size - 2) }) }, icon("minus", 16)),
    el("span", { class: "cap-size" }, String(st.size)),
    el("button", { type: "button", class: "cap-mini", "aria-label": "Texte plus grand", disabled: st.size >= SIZE_MAX, onclick: () => setTextStyle({ ...prefs.text, size: Math.min(SIZE_MAX, prefs.text.size + 2) }) }, icon("plus", 16)),
    el("button", { type: "button", class: "cap-shape" + (st.bold ? " on" : ""), "aria-label": "Gras", onclick: () => setTextStyle({ ...prefs.text, bold: !prefs.text.bold }) }, icon("bold", 16)),
    sep(),
    capBtn("photo", "Insérer une photo", () => insertImageFromFile("image/*")),
    capBtn("folder", "Insérer une image depuis Fichiers", () => insertImageFromFile("image/*,.heic,.png,.jpg,.jpeg")),
    sep(),
  ];
}

function fontMenu(anchor) {
  const st = prefs.text;
  showMenu(anchor, [
    ...TEXT_FONTS.map(([k, label]) => ({ label, checked: !st.custom && st.font === k, action: () => setTextStyle({ ...prefs.text, font: k, custom: null }) })),
    ...(fontLib.list.length ? ["-", ...fontLib.list.map((f) => ({ label: f.name, checked: st.custom === f.family, action: () => setTextStyle({ ...prefs.text, custom: f.family }) }))] : []),
    "-",
    { label: "Ajouter / gérer mes polices…", icon: "font", action: () => fontManagerSheet((f) => setTextStyle({ ...prefs.text, custom: f.family })).then(renderCapsule) },
  ], { title: "Polices" });
}

function setTextStyle(s) {
  prefs.text = s; savePrefs();
  EL.applyTextStyle(s);
  renderCapsule();
}

async function insertImageFromFile(accept) {
  const file = await pickFile(accept);
  if (!file) return;
  try {
    const { blob, w, h } = await imageFileToBlob(file, 2048);
    const id = await putAsset(blob, "image");
    await preloadPage({ elements: [{ img: id }] });
    EL.insertImage(id, w, h, visibleCenter());
  } catch { alertBox("Image", "Cette image n'a pas pu être lue."); }
}

function setColor(c) {
  if (prefs.tool === "hl") prefs.hl = c;
  else if (prefs.tool === "text") { setTextStyle({ ...prefs.text, color: c }); return; }
  else prefs.ink = c;
  savePrefs(); renderCapsule();
}

function popover(anchor, content) {
  const back = el("div", { class: "menu-backdrop", onpointerdown: (e) => { if (e.target === back) back.remove(); } });
  const box = el("div", { class: "popover" }, content);
  back.append(box); document.body.append(back);
  const r = anchor.getBoundingClientRect();
  box.style.left = Math.min(Math.max(8, r.left + r.width / 2 - box.offsetWidth / 2), innerWidth - box.offsetWidth - 8) + "px";
  box.style.top = r.bottom + 10 + "px";
  return () => back.remove();
}

function palette(anchor) {
  const isHl = prefs.tool === "hl";
  const box = el("div", { class: "palette" });
  const render = () => {
    const cur = currentColor();
    const fav = prefs.favorites.some((x) => x.toUpperCase() === cur.toUpperCase());
    box.replaceChildren(...[
      el("h4", {}, isHl ? "Couleur du surligneur" : prefs.tool === "text" ? "Couleur du texte" : "Couleur de l'encre"),
      el("div", { class: "swatches", style: { "--s": "30px" } }, (isHl ? HL_COLORS : INK_PALETTE).map((c) =>
        el("button", { type: "button", class: "swatch" + (c.toUpperCase() === cur.toUpperCase() ? " on" : ""), style: { background: "#" + c }, "aria-label": "Couleur " + c, onclick: () => { setColor(c); render(); } }))),
      el("label", { class: "inline-field" }, "Couleur personnalisée", el("input", { type: "color", value: "#" + cur, oninput: (e) => setColor(e.target.value.slice(1).toUpperCase()), onchange: render })),
      isHl ? null : el("div", { class: "fav-row" },
        el("span", { class: "swatch", style: { background: "#" + cur, "--s": "24px" } }),
        el("span", { class: "grow" }, fav ? "Déjà dans les favoris" : "Couleur actuelle"),
        el("button", { type: "button", class: "text-btn", onclick: () => {
          const c = cur.toUpperCase();
          if (fav) prefs.favorites = prefs.favorites.filter((x) => x.toUpperCase() !== c);
          else { prefs.favorites.push(c); if (prefs.favorites.length > 10) prefs.favorites.shift(); }
          savePrefs(); renderCapsule(); render();
        } }, fav ? "Retirer" : "Ajouter aux favoris")),
      isHl ? null : el("p", { class: "muted small" }, "Favoris : 10 au maximum. Appui long sur une pastille de la barre pour la retirer.")].filter(Boolean));
  };
  render();
  popover(anchor, box);
}

function widthPopover(anchor) {
  const t = tool();
  const val = el("strong", {}, String(prefs.widths[t.id]));
  const range = el("input", { type: "range", min: t.min, max: t.max, step: t.max <= 8 ? 0.5 : 1, value: prefs.widths[t.id],
    oninput: (e) => { prefs.widths[t.id] = +e.target.value; val.textContent = e.target.value; savePrefs(); renderCapsule(); } });
  popover(anchor, el("div", { class: "width-pop" }, el("div", { class: "row-gap" }, el("span", { class: "grow" }, "Épaisseur · " + t.label), val), range));
}

// ---------- Barre de sélection ----------

function renderSelectionBar() {
  const bar = $("#selbar");
  if (!bar) return;
  const sel = S.sel;
  if (!sel) { bar.hidden = true; bar.replaceChildren(); return; }
  const obj = sel.kind === "el" ? EL.selected() : null;
  if (sel.kind === "el" && !obj) { bar.hidden = true; return; }
  if (obj?.type === "text" && JSON.stringify(obj.style) !== JSON.stringify(prefs.text)) { prefs.text = { ...obj.style }; savePrefs(); if (prefs.tool === "text") renderCapsule(); }
  const n = sel.kind === "strokes" ? sel.idx.length : 0;
  const title = obj ? (obj.type === "text" ? "Texte" : "Image") : n === 1 ? "1 trait" : n + " traits";
  const act = (ic, label, run, cls = "") => el("button", { type: "button", class: "sel-btn " + cls, "aria-label": label, title: label, onclick: run }, icon(ic, 18));
  bar.replaceChildren(...[
    el("span", { class: "sel-title" }, title),
    obj?.type === "text" ? act("pencil", "Modifier le texte", () => EL.editSelection()) : null,
    act("copy", "Dupliquer", () => (obj ? EL.duplicateSelection() : duplicateStrokeSelection())),
    obj ? act("front", "Mettre au premier plan", () => EL.bringToFront()) : null,
    act("trash", "Supprimer", deleteSel, "danger"),
    act("check", "Terminer la sélection", () => clearSelection())].filter(Boolean));
  bar.hidden = false;
}

function deleteSel() { if (S.sel?.kind === "el") EL.deleteSelection(); else deleteStrokeSelection(); }

// ---------- Annuler / rétablir ----------

function applyState(op, st) {
  const p = op.p;
  p.strokes = st.s.slice();
  p.elements = structuredClone(st.e);
  const i = S.pages.indexOf(p);
  if (i >= 0 && i !== S.index) { S.index = i; showPage(); } else afterUndo();
  markDirty(p);
}
function undo() { EL.endEditing(true); const op = S.undo.pop(); if (!op) return; applyState(op, op.before); S.redo.push(op); updateChrome(); }
function redo() { EL.endEditing(true); const op = S.redo.pop(); if (!op) return; applyState(op, op.after); S.undo.push(op); updateChrome(); }

// ---------- Enregistrement ----------

function markDirty(p) {
  S.dirty.add(p);
  refreshThumb(p);
  updateChrome();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 600);
}
async function flush() {
  clearTimeout(saveTimer);
  if (!S.dirty.size || !S.nb) return;
  const pages = [...S.dirty];
  S.dirty.clear();
  await store.savePages(pages);
  await store.saveNotebook(S.nb);
}

// ---------- Pages : ajouter, dupliquer, supprimer, réorganiser ----------

function simplePage(i) {
  const ref = S.pages[i] || S.pages[0];
  return { id: uid(), paper: ref.template ? S.nb.paper : ref.paper, paperColor: ref.paperColor, template: null, strokes: [], elements: [] };
}

async function insertPages(newPages, after) {
  EL.endEditing(true); clearSelection();
  await flush();
  S.pages.splice(after + 1, 0, ...newPages);
  await store.savePages(newPages);
  await store.setPageOrder(S.nb, S.pages.map((p) => p.id));
  S.index = after + 1;
  renderStrip(); showPage();
}

async function duplicatePage(i) {
  await flush();
  const copy = await copyPageAssets({ ...structuredClone(S.pages[i]), id: uid() });
  await insertPages([copy], i);
}

async function deletePage(i) {
  if (S.pages.length <= 1) return;
  if (!(await confirmBox("Supprimer cette page ?", "Son contenu sera définitivement effacé.", "Supprimer la page"))) return;
  EL.endEditing(false); clearSelection();
  await flush();
  const [gone] = S.pages.splice(i, 1);
  S.undo = S.undo.filter((op) => op.p !== gone); S.redo = S.redo.filter((op) => op.p !== gone);
  const assets = new Set(pageAssetIds(gone));
  for (const op of [...S.undo, ...S.redo]) for (const st of [op.before, op.after]) for (const e of st.e) assets.delete(e.img);
  await store.removePages([gone.id]);
  await deleteAssets([...assets]);
  await store.setPageOrder(S.nb, S.pages.map((p) => p.id));
  S.index = Math.min(S.index, S.pages.length - 1);
  renderStrip(); showPage();
}

function pageMenu(anchor) {
  showMenu(anchor, [
    { label: "Ajouter une page…", icon: "plus", action: () => gallery(S.index) },
    { label: "Dupliquer la page", icon: "copy", action: () => duplicatePage(S.index) },
    { label: "Papier de la page…", icon: "page", action: paperSheet },
    { label: "Réorganiser les pages", icon: "sort", action: reorderSheet },
    { label: "Ajuster à la largeur", icon: "fit", action: fitWidth },
    { label: "Exporter le carnet en PDF…", icon: "share", action: async () => { EL.endEditing(true); await flush(); exportSheet(S.nb, S.pages); } },
    { label: "Fond de l'app…", icon: "palette", action: backgroundSheet },
    "-",
    { label: "Supprimer la page", icon: "trash", danger: true, disabled: S.pages.length <= 1, action: () => deletePage(S.index) },
  ]);
}

async function paperSheet() {
  const p = page();
  const grid = el("div", { class: "paper-grid" });
  const changed = () => { requestRender(false); markDirty(p); render(); };
  const render = () => grid.replaceChildren(...PAPERS.map(([k, label]) => el("button", { type: "button", class: "paper-choice" + (p.paper === k && !p.template ? " on" : ""),
    onclick: () => { p.paper = k; p.template = null; changed(); } }, previewCanvas(k, p.paperColor, null, S.W, S.H, 80), el("span", {}, label))));
  render();
  const body = el("div", { class: "sheet-form" },
    formBlock("Type de papier", grid),
    formBlock("Couleur du papier", segmented(PAPER_COLORS.map(([k, l]) => [k, l]), p.paperColor, (c) => { p.paperColor = c; changed(); })),
    el("button", { type: "button", class: "pill", onclick: () => {
      for (const q of S.pages) if (q !== p) { q.paper = p.paper; q.paperColor = p.paperColor; if (!p.template && !["pdf", "image"].includes(q.template?.kind)) q.template = null; markDirty(q); }
    } }, "Appliquer ce papier à toutes les pages"),
    p.template ? el("button", { type: "button", class: "pill danger-outline", onclick: (e) => { p.template = null; p.paper = S.nb.paper; changed(); e.currentTarget.remove(); } }, "Retirer le template de la page") : null);
  await openSheet({ title: "Papier de la page", cancel: null, confirm: "OK", body });
}

async function reorderSheet() {
  const list = el("div", { class: "list" });
  const render = () => list.replaceChildren(...S.pages.map((p, i) => el("div", { class: "list-row" },
    thumbSmall(p), el("span", { class: "grow" }, "Page " + (i + 1)),
    el("button", { type: "button", class: "round small", "aria-label": "Monter", disabled: i === 0, onclick: () => { swap(i, i - 1); render(); } }, icon("chevL", 16)),
    el("button", { type: "button", class: "round small", "aria-label": "Descendre", disabled: i === S.pages.length - 1, onclick: () => { swap(i, i + 1); render(); } }, icon("chevR", 16)))));
  const swap = (a, b) => { const cur = page(); [S.pages[a], S.pages[b]] = [S.pages[b], S.pages[a]]; S.index = S.pages.indexOf(cur); };
  render();
  await openSheet({ title: "Réorganiser les pages", cancel: null, confirm: "OK", body: list });
  await store.setPageOrder(S.nb, S.pages.map((p) => p.id));
  renderStrip(); updateChrome();
}
function thumbSmall(p) { const c = thumb(p).cloneNode(); c.getContext("2d").drawImage(thumb(p), 0, 0); c.style.height = "70px"; c.style.width = "auto"; return c; }

// ---------- Galerie « Ajouter une page » ----------

async function gallery(after) {
  let date = new Date();
  let done;
  const cur = S.pages[after] || page();
  const pick = async (pages) => { done?.(); await insertPages(pages, after); };
  const importFile = async (accept) => {
    const file = await pickFile(accept);
    if (!file) return;
    const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
    if (isPdf) {
      const prog = progressBox("Import du PDF…");
      try {
        const { pages } = await importPdf(file, prog.set);
        prog.close();
        await pick(pages.map((x) => ({ id: uid(), paper: "blank", paperColor: "white", template: { kind: "pdf", image: x.image, ...(x.thumb ? { thumb: x.thumb } : {}) }, strokes: [], elements: [] })));
      } catch (e) { prog.close(); alertBox("PDF", e instanceof PdfError ? e.message : "Ce PDF n'a pas pu être importé."); }
      return;
    }
    try {
      const { blob } = await imageFileToBlob(file, 2600);
      const id = await putAsset(blob, "image");
      await pick([{ id: uid(), paper: "blank", paperColor: cur.paperColor, template: { kind: "image", image: id }, strokes: [], elements: [] }]);
    } catch { alertBox("Image", "Cette image n'a pas pu être lue."); }
  };
  const sections = el("div", { class: "sheet-form" });
  const render = () => sections.replaceChildren(
    formBlock("Page simple", el("div", { class: "tpl-grid" }, tplBtn(previewCanvas(simplePage(after).paper, cur.paperColor, null, S.W, S.H, 110), "Même papier", () => pick([simplePage(after)])))),
    ...TEMPLATES.map(({ cat, items }) => formBlock(cat, el("div", { class: "tpl-grid" }, items.map(([kind, label]) => {
      const tpl = { kind, date: DATED.has(kind) ? date.toISOString() : null };
      return tplBtn(previewCanvas("blank", cur.paperColor, tpl, S.W, S.H, 110), label,
        () => pick([{ id: uid(), paper: "blank", paperColor: cur.paperColor, template: tpl, strokes: [], elements: [] }]));
    })))),
    formBlock("Importer",
      el("div", { class: "row-gap wrap" },
        el("button", { type: "button", class: "import-btn", onclick: () => importFile("image/*") }, icon("photo", 22), el("span", {}, "Depuis Photos")),
        el("button", { type: "button", class: "import-btn", onclick: () => importFile("application/pdf,.pdf,image/*") }, icon("pdf", 22), el("span", {}, "PDF ou image (Fichiers)"))),
      el("p", { class: "muted small" }, "Un PDF ajoute toutes ses pages après celle-ci : tu peux écrire dessus. Une image devient le fond d'une nouvelle page.")));
  const dateInput = el("input", { type: "date", value: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`,
    onchange: (e) => { if (e.target.value) { date = new Date(e.target.value + "T12:00"); render(); } } });
  render();
  const p = openSheet({ title: "Ajouter une page", cancel: "Annuler", confirm: null, wide: true,
    body: el("div", { class: "sheet-form" }, el("label", { class: "inline-field" }, "Date des planners", dateInput), sections) });
  done = () => document.querySelector("dialog.sheet[open] .bar-btn")?.click();
  await p;
}
function tplBtn(canvas, label, action) {
  return el("button", { type: "button", class: "tpl", onclick: action }, canvas, el("span", {}, label));
}
