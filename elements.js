// Textes et images posés sur une page (outil « Texte et images »).
// Toucher la page = nouveau texte ; toucher un objet = le sélectionner (cadre rouge) ; glisser = déplacer ;
// poignée rouge = redimensionner ; toucher un texte sélectionné = le modifier.
// Écrire au Pencil dans un texte ouvert le transforme en texte tapé (fonction « Griffonner » de l'iPad).
import { S, V, prefs, page, record, snapshot, hooks } from "./edstate.js";
import { el, uid } from "./ui.js";
import { applyStyle, LINE } from "./fonts.js";
import { loadImage } from "./assets.js";

let layer, measurer;
const nodes = new Map();
let editing = null; // { id, ta, before, draft }

export function initElements(l) {
  layer = l;
  measurer = el("div", { class: "el-text el-measure", "aria-hidden": "true" });
}

export const isEditableTarget = (t) => !!t?.closest?.("textarea, input");
const list = () => (page().elements ||= []);
const find = (id) => list().find((e) => e.id === id);

export function setInteractive(on) {
  layer.classList.toggle("interactive", on);
  if (!on) { endEditing(true); if (S.sel?.kind === "el") select(null); }
}

/** Reconstruit les objets de la page affichée (changement de page, annuler). */
export function rebuild() {
  if (editing) { editing.ta.remove(); editing = null; }
  if (S.sel?.kind === "el" && !find(S.sel.id)) S.sel = null;
  nodes.clear();
  layer.replaceChildren(measurer);
  layer.style.width = S.W + "px"; layer.style.height = S.H + "px";
  for (const e of list()) layer.append(makeNode(e));
  refreshSel();
}

function makeNode(e) {
  const n = el("div", { class: "el el-" + e.type, "data-id": e.id });
  if (e.type === "image") {
    const img = el("img", { alt: "", draggable: "false" });
    loadImage(e.img).then((i) => { if (i) img.src = i.src; });
    n.append(img);
  } else n.append(el("div", { class: "el-text" }));
  n.append(el("div", { class: "el-handle" }));
  nodes.set(e.id, n);
  place(e);
  return n;
}

function place(e) {
  const n = nodes.get(e.id);
  if (!n) return;
  Object.assign(n.style, { left: e.x + "px", top: e.y + "px", width: e.w + "px", height: e.h + "px" });
  if (e.type === "text") {
    const t = n.querySelector(".el-text");
    if (t.textContent !== e.text) t.textContent = e.text;
    applyStyle(t, e.style);
    n.style.setProperty("--lh", e.style.size * LINE + "px");
    if (editing?.id === e.id) applyStyle(editing.ta, e.style);
  }
}

/** Hauteur du texte pour sa largeur. */
function contentHeight(e, w = e.w) {
  applyStyle(measurer, e.style);
  measurer.style.width = w + "px";
  measurer.textContent = (e.text || "") + "​";
  return Math.max(measurer.offsetHeight, Math.ceil(e.style.size * LINE));
}
function fit(e) { e.h = Math.max(contentHeight(e), e.minH || 0); place(e); }

function select(id) {
  S.sel = id ? { kind: "el", id } : null;
  refreshSel();
}
function refreshSel() {
  for (const [id, n] of nodes) n.classList.toggle("sel", S.sel?.kind === "el" && S.sel.id === id);
  hooks.renderSelectionBar();
}
export function clearSel() { endEditing(true); if (S.sel?.kind === "el") select(null); }
export const selected = () => (S.sel?.kind === "el" ? find(S.sel.id) : null);

// ---------- Gestes ----------

/** Pointeur posé sur un objet : renvoie le geste, ou null (page vide). */
export function down(e, P) {
  const node = e.target.closest?.(".el");
  if (!node || !layer.contains(node)) return null;
  const id = node.dataset.id, obj = find(id);
  if (!obj) return null;
  const isSel = S.sel?.kind === "el" && S.sel.id === id;

  if (e.target.closest(".el-handle") && isSel) {
    const before = editing?.id === id ? null : snapshot(page());
    const f0 = { x: obj.x, y: obj.y, w: obj.w, h: obj.h };
    let changed = false;
    return {
      move(ev, p) {
        const q = [(p[0] - V.tx) / V.k, (p[1] - V.ty) / V.k];
        changed = true;
        if (obj.type === "image") {
          const w = Math.max(q[0] - f0.x, 30);
          obj.w = w; obj.h = w * f0.h / Math.max(f0.w, 1);
        } else {
          if (editing?.id === id) obj.text = editing.ta.value;
          const w = Math.max(q[0] - f0.x, 60), content = contentHeight(obj, w), h = Math.max(q[1] - f0.y, content);
          obj.w = w; obj.h = h; obj.minH = h > content + 1 ? h : null;
        }
        place(obj);
      },
      up() { if (changed && before) record(page(), before); },
    };
  }

  // Texte en cours d'écriture : le Pencil écrit, il ne déplace pas le cadre.
  if (editing?.id === id) return { move() {}, up() {} };
  if (editing) endEditing(true);
  select(id);
  const before = snapshot(page()), x0 = obj.x, y0 = obj.y;
  let moved = false;
  return {
    move(ev, p) {
      const q = [(p[0] - V.tx) / V.k, (p[1] - V.ty) / V.k];
      if (!moved && Math.hypot(q[0] - P[0], q[1] - P[1]) * V.k < 6) return;
      moved = true;
      obj.x = Math.min(Math.max(x0 + q[0] - P[0], -obj.w + 30), S.W - 30);
      obj.y = Math.min(Math.max(y0 + q[1] - P[1], -obj.h + 30), S.H - 30);
      place(obj);
    },
    up(ev, p, cancelled) {
      if (moved) { if (!cancelled) record(page(), before); return; }
      if (!cancelled && isSel && obj.type === "text" && editing?.id !== id) beginEditing(id);
    },
  };
}

/** Toucher la page vide : ferme le texte ou la sélection, sinon crée un texte à cet endroit. */
export function tapEmpty(P) {
  if (editing) {
    // Un point ou un accent écrit juste à côté du cadre ne ferme pas le texte.
    const e = find(editing.id), m = 80 / V.k, n = nodes.get(editing.id);
    const h = Math.max(e?.h || 0, (n?.offsetHeight || 0));
    if (e && P[0] > e.x - m && P[0] < e.x + e.w + m && P[1] > e.y - m && P[1] < e.y + h + m) return;
  }
  if (editing || S.sel?.kind === "el") { clearSel(); return; }
  createText(P);
}

/** Toucher bref au doigt : choisir un objet, ouvrir un texte choisi, ou tout désélectionner. Jamais déplacer ni créer. */
export function fingerTap(target, P) {
  const node = target?.closest?.(".el");
  const id = node && layer.contains(node) ? node.dataset.id : null, obj = id && find(id);
  if (!obj) { if (editing || S.sel?.kind === "el") clearSel(); return; }
  if (editing?.id === id) return;
  const isSel = S.sel?.kind === "el" && S.sel.id === id;
  if (editing) endEditing(true);
  if (isSel && obj.type === "text") beginEditing(id); else select(id);
}

function createText(P) {
  const style = { ...prefs.text };
  const margin = 24, minW = 160;
  const x = Math.min(Math.max(P[0], margin), Math.max(S.W - margin - minW, margin));
  const w = Math.max(S.W - margin - x, minW);
  const h = Math.ceil(style.size * LINE);
  const y = Math.min(Math.max(P[1] - h / 2, 0), Math.max(S.H - h, 0));
  const before = snapshot(page());
  const e = { id: uid(), type: "text", x, y, w, h, text: "", style, minH: null };
  list().push(e);
  layer.append(makeNode(e));
  select(e.id);
  beginEditing(e.id, before, true);
}

function beginEditing(id, before = snapshot(page()), draft = false) {
  const e = find(id), n = nodes.get(id);
  if (!e || !n) return;
  const ta = el("textarea", { class: "el-edit", spellcheck: "true", autocapitalize: "sentences", "aria-label": "Texte" });
  applyStyle(ta, e.style);
  ta.value = e.text;
  ta.addEventListener("input", () => { e.text = ta.value; fit(e); });
  ta.addEventListener("keydown", (ev) => { if (ev.key === "Escape") { ev.preventDefault(); clearSel(); } });
  n.classList.add("editing");
  n.append(ta);
  editing = { id, ta, before, draft };
  select(id);
  ta.focus({ preventScroll: true });
  const end = ta.value.length; ta.setSelectionRange(end, end);
}

/** Termine la saisie. Un texte resté vide est retiré. */
export function endEditing(commit = true) {
  if (!editing) return;
  const { id, ta, before, draft } = editing;
  editing = null;
  const e = find(id), n = nodes.get(id);
  ta.remove(); n?.classList.remove("editing");
  if (!e) return;
  e.text = ta.value;
  if (!e.text.trim()) {
    page().elements = list().filter((x) => x.id !== id);
    n?.remove(); nodes.delete(id);
    if (S.sel?.kind === "el" && S.sel.id === id) S.sel = null;
    if (!draft && commit) record(page(), before);
    refreshSel();
    return;
  }
  fit(e);
  if (commit && JSON.stringify(before.e) !== JSON.stringify(page().elements)) record(page(), before);
  refreshSel();
}

export const isEditing = () => !!editing;

// ---------- Commandes ----------

/** Style choisi dans la barre : appliqué au texte sélectionné. */
export function applyTextStyle(style) {
  const e = selected();
  if (!e || e.type !== "text") return;
  if (editing?.id === e.id) { e.style = { ...style }; fit(e); return; }
  const before = snapshot(page());
  e.style = { ...style }; fit(e);
  record(page(), before);
}

export function editSelection() { const e = selected(); if (e?.type === "text") beginEditing(e.id); }

export function deleteSelection() {
  const e = selected(); if (!e) return;
  if (editing?.id === e.id) { editing.ta.remove(); nodes.get(e.id)?.classList.remove("editing"); const b = editing.before; editing = null; removeWith(e, b); return; }
  removeWith(e, snapshot(page()));
}
function removeWith(e, before) {
  page().elements = list().filter((x) => x.id !== e.id);
  nodes.get(e.id)?.remove(); nodes.delete(e.id);
  S.sel = null; refreshSel();
  record(page(), before);
}

export function duplicateSelection() {
  endEditing(true);
  const e = selected(); if (!e) return;
  const before = snapshot(page());
  const copy = { ...structuredClone(e), id: uid(), x: e.x + 24, y: e.y + 24 };
  list().push(copy);
  layer.append(makeNode(copy));
  select(copy.id);
  record(page(), before);
}

export function bringToFront() {
  endEditing(true);
  const e = selected(); if (!e) return;
  const l = list(), i = l.indexOf(e);
  if (i === l.length - 1) return;
  const before = snapshot(page());
  l.splice(i, 1); l.push(e);
  layer.append(nodes.get(e.id));
  record(page(), before);
}

/** Pose une image au centre de la zone visible, puis la sélectionne. */
export function insertImage(imgId, pw, ph, center) {
  endEditing(true);
  const aspect = ph / Math.max(pw, 1);
  let w = Math.min(S.W * 0.5, pw), h = w * aspect;
  if (h > S.H * 0.6) { h = S.H * 0.6; w = h / Math.max(aspect, 0.01); }
  const x = Math.min(Math.max(center[0] - w / 2, 0), Math.max(S.W - w, 0));
  const y = Math.min(Math.max(center[1] - h / 2, 0), Math.max(S.H - h, 0));
  const before = snapshot(page());
  const e = { id: uid(), type: "image", x, y, w, h, img: imgId };
  list().push(e);
  layer.append(makeNode(e));
  select(e.id);
  record(page(), before);
}
