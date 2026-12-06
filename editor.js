// Éditeur : pages qui défilent, écriture au Pencil (le doigt fait défiler), surligneur, gomme, annuler.
import { db } from "./db.js";
import { $, el, uid } from "./ui.js";
import { PAGE_W, PAGE_H, drawPage, drawPen, drawHighlighter, hits } from "./ink.js";
import { touchNotebook } from "./library.js";

const PEN_COLORS = ["1C1C1E", "2F5BEA", "E5484D", "2E9E5B", "F2A93B", "8E4EC6"];
const HL_COLORS = ["FFE066", "A8E6A1", "FFB3D1", "9FD3FF"];
const SIZES = { pen: [1.4, 2.4, 4], hl: [10, 16, 24] };

const state = {
  nb: null,
  views: [],            // { page, div, canvas }
  tool: "pen",
  color: { pen: PEN_COLORS[0], hl: HL_COLORS[0] },
  size: { pen: 1, hl: 1 },
  finger: false,
  scale: 1,
  undo: [], redo: [],
  dirty: new Set(),
  changed: false,
  onClose: null,
};
let saveTimer = null;
let observer = null;
let active = null;      // geste en cours

export function initEditor(onClose) {
  state.onClose = onClose;
  $("#back").addEventListener("click", close);
  $("#undo").addEventListener("click", undo);
  $("#redo").addEventListener("click", redo);
  $("#add-page").addEventListener("click", addPage);
  $("#finger").addEventListener("click", () => {
    state.finger = !state.finger;
    $("#finger").setAttribute("aria-pressed", state.finger);
    $("#finger").textContent = "Écrire au doigt : " + (state.finger ? "oui" : "non");
    $("#pages").classList.toggle("finger", state.finger);
  });
  for (const b of document.querySelectorAll(".tool")) b.addEventListener("click", () => setTool(b.dataset.tool));

  const pages = $("#pages");
  // Le Pencil ne fait jamais défiler la page ; pendant qu'il écrit, la paume non plus.
  pages.addEventListener("touchstart", (e) => {
    if ([...e.touches].some((t) => t.touchType === "stylus")) e.preventDefault();
  }, { passive: false });
  pages.addEventListener("touchmove", (e) => { if (active) e.preventDefault(); }, { passive: false });
  pages.addEventListener("pointerdown", down);
  pages.addEventListener("pointermove", move);
  pages.addEventListener("pointerup", up);
  pages.addEventListener("pointercancel", up);
  window.addEventListener("resize", () => { if (state.nb) layout(); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) flush(); });
  window.addEventListener("pagehide", flush);
  renderTools();
}

export async function openEditor(nb) {
  state.nb = nb;
  state.undo = []; state.redo = []; state.changed = false;
  $("#ed-title").textContent = nb.title || "Sans titre";
  const pages = await Promise.all(nb.pageIds.map((id) => db.get("pages", id)));
  state.views = pages.map((p, i) => p ?? { id: nb.pageIds[i], strokes: [] }).map(makeView);
  $("#library").hidden = true;
  $("#editor").hidden = false;
  $("#pages").replaceChildren(...state.views.map((v) => v.div));
  $("#pages").scrollTop = 0;
  observer?.disconnect();
  observer = new IntersectionObserver(onVisible, { root: $("#pages"), rootMargin: "900px 0px" });
  layout();
  state.views.forEach((v) => observer.observe(v.div));
  updateUndo();
}

async function close() {
  await flush();
  observer?.disconnect();
  state.views.forEach(dropCanvas);
  $("#pages").replaceChildren();
  $("#editor").hidden = true;
  $("#library").hidden = false;
  if (state.changed) await touchNotebook(state.nb);
  state.nb = null;
  state.onClose?.();
}

// ---------- Pages et toiles ----------

function makeView(page, i) {
  const div = el("div", { class: "page" }, el("span", { class: "num" }, String(i + 1)));
  const view = { page, div, canvas: null };
  div._view = view;
  return view;
}

function layout() {
  const avail = $("#pages").clientWidth - 32;
  const w = Math.max(280, Math.min(avail, 900));
  state.scale = w / PAGE_W;
  for (const v of state.views) {
    v.div.style.width = w + "px";
    v.div.style.height = PAGE_H * state.scale + "px";
    if (v.canvas) { dropCanvas(v); ensureCanvas(v); }
  }
}

function onVisible(entries) {
  for (const e of entries) {
    const v = e.target._view;
    if (e.isIntersecting) ensureCanvas(v); else dropCanvas(v);
  }
}

function makeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const c = document.createElement("canvas");
  c.width = Math.round(PAGE_W * state.scale * dpr);
  c.height = Math.round(PAGE_H * state.scale * dpr);
  const ctx = c.getContext("2d");
  ctx.setTransform(c.width / PAGE_W, 0, 0, c.height / PAGE_H, 0, 0);
  return [c, ctx];
}

function ensureCanvas(v) {
  if (v.canvas) return;
  const [c, ctx] = makeCanvas();
  v.canvas = c; v.ctx = ctx;
  v.div.prepend(c);
  repaint(v);
}

function dropCanvas(v) {
  if (!v.canvas) return;
  v.canvas.width = v.canvas.height = 0; // libère la mémoire tout de suite (Safari)
  v.canvas.remove();
  v.canvas = v.ctx = null;
}

function repaint(v) {
  if (v.ctx) drawPage(v.ctx, v.page, state.nb.paper);
}

async function addPage() {
  const page = { id: uid(), strokes: [] };
  await db.put("pages", page);
  state.nb.pageIds.push(page.id);
  state.changed = true;
  await touchNotebook(state.nb);
  const v = makeView(page, state.views.length);
  state.views.push(v);
  $("#pages").append(v.div);
  layout();
  observer.observe(v.div);
  v.div.scrollIntoView({ behavior: "smooth", block: "start" });
}

// ---------- Outils ----------

function setTool(t) {
  state.tool = t;
  for (const b of document.querySelectorAll(".tool")) b.classList.toggle("on", b.dataset.tool === t);
  renderTools();
}

function renderTools() {
  const t = state.tool;
  $("#colors").hidden = $("#sizes").hidden = t === "eraser";
  if (t === "eraser") return;
  const colors = t === "hl" ? HL_COLORS : PEN_COLORS;
  $("#colors").replaceChildren(...colors.map((c) => el("button", {
    type: "button", class: c === state.color[t] ? "on" : "", "aria-label": "Couleur " + c,
    onclick: () => { state.color[t] = c; renderTools(); },
  }, el("span", { class: "dot", style: { background: "#" + c } }))));
  $("#sizes").replaceChildren(...SIZES[t].map((_, i) => {
    const d = [6, 10, 15][i];
    return el("button", {
      type: "button", class: i === state.size[t] ? "on" : "", "aria-label": "Épaisseur " + (i + 1),
      onclick: () => { state.size[t] = i; renderTools(); },
    }, el("span", { class: "size", style: { width: d + "px", height: d + "px" } }));
  }));
}

// ---------- Écriture ----------

function canDraw(e) {
  if (e.pointerType === "pen") return true;
  if (e.pointerType === "mouse") return e.button === 0;
  return state.finger;
}

function pagePoint(v, e) {
  const r = v.div.getBoundingClientRect();
  return [(e.clientX - r.left) / state.scale, (e.clientY - r.top) / state.scale];
}

function down(e) {
  if (active || !canDraw(e)) return;
  const div = e.target.closest(".page");
  if (!div) return;
  const v = div._view;
  ensureCanvas(v);
  e.preventDefault();
  try { div.setPointerCapture(e.pointerId); } catch {}
  if (state.tool === "eraser") {
    active = { id: e.pointerId, v, erase: true, removed: [] };
    erase(e);
    return;
  }
  const t = state.tool;
  const stroke = { t, c: "#" + state.color[t], w: SIZES[t][state.size[t]], p: [] };
  const [overlay, octx] = makeCanvas();
  div.append(overlay);
  active = { id: e.pointerId, v, stroke, overlay, octx, drawn: 0 };
  addPoints(e);
}

function move(e) {
  if (!active || e.pointerId !== active.id) return;
  e.preventDefault();
  if (active.erase) erase(e); else addPoints(e);
}

function addPoints(e, a = active) {
  const p = a.stroke.p;
  const list = e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e];
  for (const ev of list) {
    const [x, y] = pagePoint(a.v, ev);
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
  if (a.erase) {
    if (a.removed.length) push({ v: a.v, removed: a.removed });
    return;
  }
  if (e.type === "pointerup") addPoints(e, a);
  a.overlay.width = a.overlay.height = 0;
  a.overlay.remove();
  if (!a.stroke.p.length) return;
  a.v.page.strokes.push(a.stroke);
  if (a.stroke.t === "hl") repaint(a.v); else if (a.v.ctx) drawPen(a.v.ctx, a.stroke);
  push({ v: a.v, add: a.stroke });
}

function erase(e) {
  const a = active;
  const list = e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e];
  let any = false;
  for (const ev of list) {
    const [x, y] = pagePoint(a.v, ev);
    const strokes = a.v.page.strokes;
    for (let i = strokes.length - 1; i >= 0; i--) {
      if (hits(strokes[i], x, y, 8)) { a.removed.push({ s: strokes[i], i }); strokes.splice(i, 1); any = true; }
    }
  }
  if (any) { repaint(a.v); markDirty(a.v); }
}

// ---------- Annuler / rétablir ----------

function push(op) {
  state.undo.push(op);
  if (state.undo.length > 200) state.undo.shift();
  state.redo = [];
  markDirty(op.v);
  updateUndo();
}

function apply(op, reverse) {
  const strokes = op.v.page.strokes;
  if (op.add) {
    if (reverse) { const i = strokes.lastIndexOf(op.add); if (i >= 0) strokes.splice(i, 1); }
    else strokes.push(op.add);
  } else if (reverse) {
    // remettre dans l'ordre inverse de la suppression, chacun à sa place
    for (let k = op.removed.length - 1; k >= 0; k--) strokes.splice(op.removed[k].i, 0, op.removed[k].s);
  } else {
    for (const r of op.removed) { const i = strokes.indexOf(r.s); if (i >= 0) strokes.splice(i, 1); }
  }
  repaint(op.v);
  markDirty(op.v);
}

function undo() { const op = state.undo.pop(); if (!op) return; apply(op, true); state.redo.push(op); updateUndo(); }
function redo() { const op = state.redo.pop(); if (!op) return; apply(op, false); state.undo.push(op); updateUndo(); }
function updateUndo() { $("#undo").disabled = !state.undo.length; $("#redo").disabled = !state.redo.length; }

// ---------- Enregistrement automatique ----------

function markDirty(v) {
  state.dirty.add(v.page);
  state.changed = true;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 600);
}

async function flush() {
  clearTimeout(saveTimer);
  if (!state.dirty.size) return;
  const pages = [...state.dirty];
  state.dirty.clear();
  await db.putMany("pages", pages);
}
