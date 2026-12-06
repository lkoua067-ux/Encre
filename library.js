// Bibliothèque : liste des carnets, création, couverture, duplication, suppression.
import { db } from "./db.js";
import { $, el, ask, uid } from "./ui.js";
import { PAPERS } from "./ink.js";

export const COLORS = ["D7263D", "1A1A1A", "2F5BEA", "2E9E5B", "F2A93B", "8E4EC6", "E86A92", "0F8B8D", "8C5A3C", "6B7A8F"];
const STYLES = [
  { id: "plain", name: "Uni" },
  { id: "spine", name: "Reliure" },
  { id: "stripes", name: "Rayures" },
  { id: "dots", name: "Pois" },
  { id: "label", name: "Étiquette" },
];

let notebooks = [];
let onOpen = () => {};

export async function initLibrary(open) {
  onOpen = open;
  notebooks = await db.all("notebooks");
  $("#new-btn").addEventListener("click", createNotebook);
  $("#search").addEventListener("input", render);
  render();
}

export function notebookById(id) { return notebooks.find((n) => n.id === id); }

export async function touchNotebook(nb) {
  nb.modified = Date.now();
  await db.put("notebooks", nb);
  render();
}

// ---------- Affichage ----------

export function cover(nb, big = false) {
  const b = el("div", { class: `book s-${nb.style}${big ? " big" : ""}`, style: { backgroundColor: "#" + nb.color } },
    el("span", { class: "t" }, nb.title || "Sans titre"));
  return b;
}

function render() {
  const q = $("#search").value.trim().toLocaleLowerCase("fr");
  const norm = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("fr");
  const list = notebooks
    .filter((n) => !q || norm(n.title || "sans titre").includes(norm(q)))
    .sort((a, b) => b.modified - a.modified);
  const shelf = $("#shelf");
  shelf.replaceChildren(...list.map(slot));
  $("#empty").hidden = notebooks.length > 0;
  $("#no-result").hidden = !(notebooks.length > 0 && list.length === 0);
}

function slot(nb) {
  const s = el("div", { class: "slot", role: "button", "aria-label": nb.title || "Sans titre" },
    cover(nb),
    el("div", { class: "info" }, `${nb.pageIds.length} page${nb.pageIds.length > 1 ? "s" : ""} · ${dateLabel(nb.modified)}`));
  // toucher = ouvrir ; appui long (ou clic droit) = actions
  let timer = null, start = null, long = false;
  s.addEventListener("pointerdown", (e) => {
    long = false; start = [e.clientX, e.clientY];
    timer = setTimeout(() => { long = true; actions(nb); }, 520);
  });
  s.addEventListener("pointermove", (e) => {
    if (start && Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 10) { clearTimeout(timer); start = null; }
  });
  s.addEventListener("pointerup", () => {
    clearTimeout(timer);
    if (start && !long) onOpen(nb);
    start = null;
  });
  s.addEventListener("pointercancel", () => { clearTimeout(timer); start = null; });
  s.addEventListener("contextmenu", (e) => { e.preventDefault(); clearTimeout(timer); start = null; if (!long) actions(nb); });
  return s;
}

function dateLabel(t) {
  const d = new Date(t), now = new Date();
  if (d.toDateString() === now.toDateString()) return "aujourd'hui";
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}

// ---------- Création et couverture ----------

async function coverDialog(initial, isNew) {
  const dlg = $("#dlg-new");
  const v = { ...initial };
  $("#dlg-new-title").textContent = isNew ? "Nouveau carnet" : "Couverture";
  $("#nb-ok").textContent = isNew ? "Créer" : "Enregistrer";
  $("#paper-field").hidden = !isNew;
  const title = $("#nb-title");
  title.value = v.title;

  const refresh = () => {
    v.title = title.value.trim();
    $("#cover-preview").replaceWith(Object.assign(cover(v, true), { id: "cover-preview" }));
    choice("#nb-colors", COLORS, v.color, (c) => { v.color = c; refresh(); },
      (c) => el("button", { type: "button", "aria-label": "Couleur " + c, style: { background: "#" + c } }));
    choice("#nb-styles", STYLES.map((s) => s.id), v.style, (s) => { v.style = s; refresh(); },
      (s) => el("button", { type: "button" }, STYLES.find((x) => x.id === s).name));
    choice("#nb-papers", PAPERS.map((p) => p.id), v.paper, (p) => { v.paper = p; refresh(); },
      (p) => el("button", { type: "button" }, PAPERS.find((x) => x.id === p).name));
  };
  title.oninput = () => { v.title = title.value.trim(); $("#cover-preview").replaceWith(Object.assign(cover(v, true), { id: "cover-preview" })); };
  refresh();
  const r = await ask(dlg);
  if (r !== "ok") return null;
  v.title = title.value.trim() || "Sans titre";
  return v;
}

function choice(sel, values, current, pick, make) {
  $(sel).replaceChildren(...values.map((val) => {
    const b = make(val);
    if (val === current) b.classList.add("on");
    b.addEventListener("click", () => pick(val));
    return b;
  }));
}

async function createNotebook() {
  const v = await coverDialog({ title: "", color: COLORS[notebooks.length % COLORS.length], style: "spine", paper: "lined" }, true);
  if (!v) return;
  const page = { id: uid(), strokes: [] };
  const nb = { id: uid(), title: v.title, color: v.color, style: v.style, paper: v.paper, pageIds: [page.id], created: Date.now(), modified: Date.now() };
  await db.put("pages", page);
  await db.put("notebooks", nb);
  notebooks.push(nb);
  render();
  onOpen(nb);
}

// ---------- Actions (appui long) ----------

async function actions(nb) {
  $("#act-title").textContent = nb.title || "Sans titre";
  const r = await ask($("#dlg-actions"));
  if (r === "cover") {
    const v = await coverDialog({ title: nb.title, color: nb.color, style: nb.style, paper: nb.paper }, false);
    if (v) { Object.assign(nb, { title: v.title, color: v.color, style: v.style }); await touchNotebook(nb); }
  } else if (r === "duplicate") {
    const pages = await Promise.all(nb.pageIds.map((id) => db.get("pages", id)));
    const copies = pages.filter(Boolean).map((p) => ({ id: uid(), strokes: p.strokes }));
    const copy = { ...nb, id: uid(), title: nb.title + " (copie)", pageIds: copies.map((p) => p.id), created: Date.now(), modified: Date.now() };
    await db.putMany("pages", copies);
    await db.put("notebooks", copy);
    notebooks.push(copy);
    render();
  } else if (r === "delete") {
    $("#confirm-text").textContent = `« ${nb.title || "Sans titre"} » et ses ${nb.pageIds.length} page(s) seront effacés de l'iPad. Ce n'est pas réversible.`;
    if ((await ask($("#dlg-confirm"))) !== "ok") return;
    await db.deleteMany("pages", nb.pageIds);
    await db.deleteMany("notebooks", [nb.id]);
    notebooks = notebooks.filter((n) => n.id !== nb.id);
    render();
  }
}
