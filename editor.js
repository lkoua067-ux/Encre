// Éditeur d'un carnet, fidèle à l'app iPad : barre du haut (retour, pages, annuler, rétablir, main, « … » rouge),
// miniatures à gauche, capsule d'outils en haut, navigation des pages en bas avec le « + » rouge.
import { $, el, icon, showMenu, onLongPress, openSheet, confirmBox, segmented, formBlock, uid } from "./ui.js";
import { store, PAPERS, PAPER_COLORS, pageSizePoints } from "./store.js";
import { drawPage, drawPen, drawHighlighter, hits } from "./ink.js";
import { previewCanvas, TEMPLATES, DATED } from "./paper.js";
import { backgroundSheet } from "./library.js";

const TOOLS = [
  { id: "pen", label: "Stylo", icon: "pen", min: 1, max: 24, def: 3 },
  { id: "fountain", label: "Stylo plume", icon: "fountain", min: 1, max: 24, def: 4 },
  { id: "fine", label: "Stylo fin", icon: "fine", min: 0.5, max: 8, def: 1.5 },
  { id: "hl", label: "Surligneur", icon: "highlighter", min: 6, max: 40, def: 16 },
  { id: "eraser", label: "Gomme", icon: "eraser", min: 4, max: 60, def: 20 },
];
const INK_PALETTE = ["000000", "1C1C1E", "4A4A4F", "8E8E93", "FFFFFF", "795548", "0D47A1", "2F5BEA", "1E88E5", "00A3BF", "004D40", "2E9E5B",
  "7CB342", "F2C14E", "F2A93B", "FF6F00", "F26B4B", "E5484D", "B71C1C", "D81B60", "F49AC1", "8E4EC6", "5E35B1", "A1887F"];
const DEFAULT_FAVS = ["1C1C1E", "2F5BEA", "E5484D", "2E9E5B", "F2A93B", "8E4EC6"];
const HL_COLORS = ["FFE066", "A8E6A1", "FFB3D1", "9FD3FF", "FFC48C", "D7B8FF"];

const saved = JSON.parse(localStorage.getItem("editor.prefs") || "{}");
const prefs = {
  tool: saved.tool || "pen",
  widths: { ...Object.fromEntries(TOOLS.map((t) => [t.id, t.def])), ...(saved.widths || {}) },
  ink: saved.ink || "1C1C1E", hl: saved.hl || "FFE066",
  favorites: saved.favorites || DEFAULT_FAVS,
  pixelEraser: !!saved.pixelEraser,
  showPages: saved.showPages !== false,
};
const savePrefs = () => localStorage.setItem("editor.prefs", JSON.stringify(prefs));

const S = { nb: null, pages: [], index: 0, W: 794, H: 1123, scale: 1, undo: [], redo: [], dirty: new Set(), finger: false, onClose: null, thumbs: new Map() };
let saveTimer = null, active = null, view = null; // view = { div, canvas, ctx }

const page = () => S.pages[S.index];
const tool = () => TOOLS.find((t) => t.id === prefs.tool);

export function initEditor(onClose) {
  S.onClose = onClose;
  const root = $("#editor");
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
    el("div", { class: "ed-body" },
      el("aside", { id: "strip", class: "strip" }),
      el("div", { class: "ed-stage" },
        el("div", { id: "canvas-scroll", class: "canvas-scroll" }),
        el("div", { id: "capsule", class: "capsule" }),
        el("div", { class: "page-nav" },
          el("button", { type: "button", id: "prev", class: "pn-btn", "aria-label": "Page précédente", onclick: () => goTo(S.index - 1) }, icon("chevL", 18)),
          el("span", { id: "pn-count", class: "pn-count" }),
          el("button", { type: "button", id: "next", class: "pn-btn", "aria-label": "Page suivante", onclick: () => goTo(S.index + 1) }, icon("chevR", 18)),
          el("button", { type: "button", class: "pn-plus", "aria-label": "Ajouter une page après celle-ci", onclick: () => gallery(S.index) }, icon("plus", 20))))));

  const scroll = $("#canvas-scroll");
  // Le Pencil ne fait jamais défiler ; pendant qu'il écrit, la paume non plus. Le doigt fait défiler.
  scroll.addEventListener("touchstart", (e) => { if ([...e.touches].some((t) => t.touchType === "stylus")) e.preventDefault(); }, { passive: false });
  scroll.addEventListener("touchmove", (e) => { if (active) e.preventDefault(); }, { passive: false });
  scroll.addEventListener("pointerdown", down);
  scroll.addEventListener("pointermove", move);
  scroll.addEventListener("pointerup", up);
  scroll.addEventListener("pointercancel", up);
  window.addEventListener("resize", () => { if (S.nb) layoutPage(); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) flush(); });
  window.addEventListener("pagehide", flush);
}

function roundBtn(ic, label, action, id) {
  return el("button", { type: "button", class: "round", id: id ? "b-" + id : null, "aria-label": label, onclick: action }, icon(ic, 20));
}

export async function openEditor(nb, startPage = 0) {
  S.nb = nb;
  S.pages = await store.loadPages(nb);
  S.index = Math.min(Math.max(startPage, 0), S.pages.length - 1);
  S.undo = []; S.redo = []; S.thumbs.clear();
  const pt = pageSizePoints(nb.pageSize);
  S.W = pt.w; S.H = pt.h;
  $("#ed-title").textContent = nb.title;
  $("#library").hidden = true;
  $("#editor").hidden = false;
  $("#strip").hidden = !prefs.showPages;
  $("#b-toggle-pages").classList.toggle("on", prefs.showPages);
  $("#b-finger").classList.toggle("on", S.finger);
  renderCapsule();
  renderStrip();
  showPage();
}

async function close() {
  await flush();
  $("#canvas-scroll").replaceChildren();
  view = null;
  $("#editor").hidden = true;
  S.nb = null;
  S.onClose?.();
}

// ---------- Page affichée ----------

function showPage() {
  const scroll = $("#canvas-scroll");
  const div = el("div", { class: "page" });
  scroll.replaceChildren(div);
  view = { div, canvas: null, ctx: null };
  layoutPage();
  scroll.scrollTop = 0;
  updateChrome();
}

function layoutPage() {
  if (!view) return;
  const scroll = $("#canvas-scroll");
  const avail = scroll.clientWidth - 48;
  const w = Math.max(260, Math.min(avail, 1100));
  S.scale = w / S.W;
  view.div.style.width = w + "px";
  view.div.style.height = S.H * S.scale + "px";
  if (view.canvas) { view.canvas.width = view.canvas.height = 0; view.canvas.remove(); }
  [view.canvas, view.ctx] = makeCanvas();
  view.div.prepend(view.canvas);
  repaint();
}

function makeCanvas() {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const c = document.createElement("canvas");
  c.width = Math.round(S.W * S.scale * dpr);
  c.height = Math.round(S.H * S.scale * dpr);
  const ctx = c.getContext("2d");
  ctx.setTransform(c.width / S.W, 0, 0, c.height / S.H, 0, 0);
  return [c, ctx];
}

function repaint() { if (view?.ctx) drawPage(view.ctx, page(), S.W, S.H, S.scale); }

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
    const ctx = c.getContext("2d"); ctx.scale(s * dpr, s * dpr);
    drawPage(ctx, p, S.W, S.H, s);
    S.thumbs.set(p.id, c);
  }
  return S.thumbs.get(p.id);
}

function renderStrip() {
  if (!prefs.showPages) return;
  const strip = $("#strip");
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

function refreshThumb(p) { S.thumbs.delete(p.id); clearTimeout(refreshThumb.t); refreshThumb.t = setTimeout(renderStrip, 400); }

function togglePages() {
  prefs.showPages = !prefs.showPages; savePrefs();
  $("#strip").hidden = !prefs.showPages;
  $("#b-toggle-pages").classList.toggle("on", prefs.showPages);
  renderStrip(); layoutPage();
}
function toggleFinger() {
  S.finger = !S.finger;
  $("#b-finger").classList.toggle("on", S.finger);
  $("#canvas-scroll").classList.toggle("finger", S.finger);
}

// ---------- Capsule d'outils ----------

function renderCapsule() {
  const t = tool();
  const cap = $("#capsule");
  const sep = () => el("span", { class: "cap-sep" });
  const parts = TOOLS.map((x) => el("button", { type: "button", class: "cap-tool" + (x.id === t.id ? " on" : ""), "aria-label": x.label,
    onclick: () => { prefs.tool = x.id; savePrefs(); renderCapsule(); } }, icon(x.icon, 20)));
  parts.push(sep());
  if (t.id === "eraser") {
    parts.push(el("div", { class: "cap-seg" }, segmented([[false, "Trait entier"], [true, "Pixel"]], prefs.pixelEraser, (v) => { prefs.pixelEraser = v; savePrefs(); renderCapsule(); })));
  } else {
    const isHl = t.id === "hl", cur = isHl ? prefs.hl : prefs.ink;
    for (const c of isHl ? HL_COLORS : prefs.favorites) {
      const b = el("button", { type: "button", class: "cap-color" + (c.toUpperCase() === cur.toUpperCase() ? " on" : ""), "aria-label": "Couleur " + c,
        onclick: () => { setColor(c); } }, el("span", { style: { background: "#" + c } }));
      if (!isHl) onLongPress(b, (pt) => showMenu(pt, [{ label: "Retirer des favoris", danger: true, action: () => { prefs.favorites = prefs.favorites.filter((x) => x !== c); savePrefs(); renderCapsule(); } }]));
      parts.push(b);
    }
    parts.push(el("button", { type: "button", class: "cap-tool", "aria-label": "Plus de couleurs", onclick: (e) => palette(e.currentTarget) }, icon("palette", 20)));
    parts.push(sep());
  }
  if (!(t.id === "eraser" && !prefs.pixelEraser)) {
    const w = prefs.widths[t.id], d = 4 + 18 * (w - t.min) / (t.max - t.min);
    parts.push(el("button", { type: "button", class: "cap-width", "aria-label": "Épaisseur", onclick: (e) => widthPopover(e.currentTarget) },
      el("span", { style: { width: d + "px", height: d + "px" } })));
  }
  cap.replaceChildren(...parts);
}

function setColor(c) {
  if (prefs.tool === "hl") prefs.hl = c; else prefs.ink = c;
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
  const cur = () => (isHl ? prefs.hl : prefs.ink);
  const box = el("div", { class: "palette" });
  const render = () => {
    const fav = prefs.favorites.includes(cur().toUpperCase()) || prefs.favorites.includes(cur());
    box.replaceChildren(...[
      el("h4", {}, isHl ? "Couleur du surligneur" : "Couleur de l'encre"),
      el("div", { class: "swatches", style: { "--s": "30px" } }, (isHl ? HL_COLORS : INK_PALETTE).map((c) =>
        el("button", { type: "button", class: "swatch" + (c.toUpperCase() === cur().toUpperCase() ? " on" : ""), style: { background: "#" + c }, "aria-label": "Couleur " + c, onclick: () => { setColor(c); render(); } }))),
      el("label", { class: "inline-field" }, "Couleur personnalisée", el("input", { type: "color", value: "#" + cur(), oninput: (e) => { setColor(e.target.value.slice(1).toUpperCase()); } , onchange: render })),
      isHl ? null : el("div", { class: "fav-row" },
        el("span", { class: "swatch", style: { background: "#" + cur(), "--s": "24px" } }),
        el("span", { class: "grow" }, fav ? "Déjà dans les favoris" : "Couleur actuelle"),
        el("button", { type: "button", class: "text-btn", onclick: () => {
          const c = cur().toUpperCase();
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
  popover(anchor, el("div", { class: "width-pop" }, el("div", { class: "row-gap" }, el("span", { class: "grow" }, "Épaisseur"), val), range));
}

// ---------- Écriture ----------

function canDraw(e) {
  if (e.pointerType === "pen") return true;
  if (e.pointerType === "mouse") return e.button === 0;
  return S.finger;
}
function pagePoint(e) {
  const r = view.div.getBoundingClientRect();
  return [(e.clientX - r.left) / S.scale, (e.clientY - r.top) / S.scale];
}

function down(e) {
  if (active || !view || !canDraw(e) || !e.target.closest(".page")) return;
  e.preventDefault();
  try { view.div.setPointerCapture(e.pointerId); } catch {}
  const p = page();
  if (prefs.tool === "eraser") {
    active = { id: e.pointerId, erase: true, before: p.strokes.slice(), changed: false };
    erase(e);
    return;
  }
  const t = prefs.tool;
  const stroke = { t, c: "#" + (t === "hl" ? prefs.hl : prefs.ink), w: prefs.widths[t], p: [] };
  const [overlay, octx] = makeCanvas();
  view.div.append(overlay);
  active = { id: e.pointerId, stroke, overlay, octx, drawn: 0 };
  addPoints(e, active);
}

function move(e) {
  if (!active || e.pointerId !== active.id) return;
  e.preventDefault();
  if (active.erase) erase(e); else addPoints(e, active);
}

function addPoints(e, a) {
  const p = a.stroke.p;
  const list = e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e];
  for (const ev of list) {
    const [x, y] = pagePoint(ev);
    const pr = ev.pointerType === "pen" ? (ev.pressure || 0.5) : 0.5;
    const n = p.length;
    if (n && Math.hypot(p[n - 3] - x, p[n - 2] - y) < 0.7) continue;
    p.push(Math.round(x * 10) / 10, Math.round(y * 10) / 10, Math.round(pr * 100) / 100);
  }
  const count = p.length / 3;
  if (a.stroke.t === "hl") {
    a.octx.save(); a.octx.setTransform(1, 0, 0, 1, 0, 0); a.octx.clearRect(0, 0, a.overlay.width, a.overlay.height); a.octx.restore();
    drawHighlighter(a.octx, a.stroke);
  } else if (count > a.drawn) {
    drawPen(a.octx, a.stroke, Math.max(0, a.drawn - 1));
    a.drawn = count;
  }
}

function up(e) {
  if (!active || e.pointerId !== active.id) return;
  const a = active;
  active = null;
  const p = page();
  if (a.erase) {
    if (a.changed) record(p, a.before, p.strokes.slice());
    return;
  }
  if (e.type === "pointerup") addPoints(e, a);
  a.overlay.width = a.overlay.height = 0;
  a.overlay.remove();
  if (!a.stroke.p.length) return;
  const before = p.strokes.slice();
  p.strokes.push(a.stroke);
  if (a.stroke.t === "hl") repaint(); else drawPen(view.ctx, a.stroke);
  record(p, before, p.strokes.slice());
}

function erase(e) {
  const p = page(), a = active;
  const list = e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e];
  let any = false;
  for (const ev of list) {
    const [x, y] = pagePoint(ev);
    if (prefs.pixelEraser) {
      const r = prefs.widths.eraser / 2;
      const out = [];
      for (const s of p.strokes) {
        if (!hits(s, x, y, r)) { out.push(s); continue; }
        any = true;
        // coupe le trait : les points sous la gomme disparaissent
        let piece = [];
        const pts = s.p, rr = r + s.w / 2;
        for (let i = 0; i < pts.length; i += 3) {
          if (Math.hypot(pts[i] - x, pts[i + 1] - y) < rr) { if (piece.length > 3) out.push({ ...s, p: piece }); piece = []; }
          else piece.push(pts[i], pts[i + 1], pts[i + 2]);
        }
        if (piece.length > 3) out.push({ ...s, p: piece });
      }
      if (any) p.strokes = out;
    } else {
      const keep = p.strokes.filter((s) => !hits(s, x, y, 8));
      if (keep.length !== p.strokes.length) { p.strokes = keep; any = true; }
    }
  }
  if (any) { a.changed = true; repaint(); }
}

// ---------- Annuler / rétablir ----------

function record(p, before, after) {
  S.undo.push({ p, before, after });
  if (S.undo.length > 200) S.undo.shift();
  S.redo = [];
  markDirty(p);
}
function applyState(p, strokes) {
  p.strokes = strokes.slice();
  const i = S.pages.indexOf(p);
  if (i >= 0 && i !== S.index) { S.index = i; showPage(); } else repaint();
  markDirty(p);
}
function undo() { const op = S.undo.pop(); if (!op) return; applyState(op.p, op.before); S.redo.push(op); updateChrome(); }
function redo() { const op = S.redo.pop(); if (!op) return; applyState(op.p, op.after); S.undo.push(op); updateChrome(); }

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
  return { id: uid(), paper: ref.template ? S.nb.paper : ref.paper, paperColor: ref.paperColor, template: null, strokes: [] };
}

async function insertPages(newPages, after) {
  await flush();
  S.pages.splice(after + 1, 0, ...newPages);
  await store.savePages(newPages);
  await store.setPageOrder(S.nb, S.pages.map((p) => p.id));
  S.index = after + 1;
  renderStrip(); showPage();
}

async function duplicatePage(i) {
  const src = S.pages[i];
  await insertPages([{ ...structuredClone(src), id: uid() }], i);
}

async function deletePage(i) {
  if (S.pages.length <= 1) return;
  if (!(await confirmBox("Supprimer cette page ?", "Son contenu sera définitivement effacé.", "Supprimer la page"))) return;
  await flush();
  const [gone] = S.pages.splice(i, 1);
  S.undo = S.undo.filter((op) => op.p !== gone); S.redo = S.redo.filter((op) => op.p !== gone);
  await store.removePages([gone.id]);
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
    { label: "Fond de l'app…", icon: "palette", action: backgroundSheet },
    "-",
    { label: "Supprimer la page", icon: "trash", danger: true, disabled: S.pages.length <= 1, action: () => deletePage(S.index) },
  ]);
}

async function paperSheet() {
  const p = page();
  const grid = el("div", { class: "paper-grid" });
  const render = () => grid.replaceChildren(...PAPERS.map(([k, label]) => el("button", { type: "button", class: "paper-choice" + (p.paper === k && !p.template ? " on" : ""),
    onclick: () => { p.paper = k; p.template = null; repaint(); markDirty(p); render(); } }, previewCanvas(k, p.paperColor, null, S.W, S.H, 80), el("span", {}, label))));
  render();
  const body = el("div", { class: "sheet-form" },
    formBlock("Type de papier", grid),
    formBlock("Couleur du papier", segmented(PAPER_COLORS.map(([k, l]) => [k, l]), p.paperColor, (c) => { p.paperColor = c; repaint(); markDirty(p); render(); })),
    el("button", { type: "button", class: "pill", onclick: () => {
      for (const q of S.pages) if (q !== p) { q.paper = p.paper; q.paperColor = p.paperColor; if (!p.template) q.template = null; markDirty(q); }
    } }, "Appliquer ce papier à toutes les pages"),
    p.template ? el("button", { type: "button", class: "pill danger-outline", onclick: (e) => { p.template = null; p.paper = S.nb.paper; repaint(); markDirty(p); e.currentTarget.remove(); render(); } }, "Retirer le template de la page") : null);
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
  const sections = el("div");
  const render = () => sections.replaceChildren(
    formBlock("Page simple", el("div", { class: "tpl-grid" }, tplBtn(previewCanvas(simplePage(after).paper, cur.paperColor, null, S.W, S.H, 110), "Même papier", () => pick([simplePage(after)])))),
    ...TEMPLATES.map(({ cat, items }) => formBlock(cat, el("div", { class: "tpl-grid" }, items.map(([kind, label]) => {
      const tpl = { kind, date: DATED.has(kind) ? date.toISOString() : null };
      return tplBtn(previewCanvas("blank", cur.paperColor, tpl, S.W, S.H, 110), label,
        () => pick([{ id: uid(), paper: "blank", paperColor: cur.paperColor, template: tpl, strokes: [] }]));
    })))));
  const dateInput = el("input", { type: "date", value: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`,
    onchange: (e) => { if (e.target.value) { date = new Date(e.target.value + "T12:00"); render(); } } });
  render();
  const p = openSheet({ title: "Ajouter une page", confirm: null, wide: true,
    body: el("div", { class: "sheet-form" }, el("label", { class: "inline-field" }, "Date des planners", dateInput), sections) });
  done = () => document.querySelector("dialog.sheet .bar-btn")?.click();
  await p;
}
function tplBtn(canvas, label, action) {
  return el("button", { type: "button", class: "tpl", onclick: action }, canvas, el("span", {}, label));
}
