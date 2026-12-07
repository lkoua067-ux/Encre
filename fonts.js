// Polices du texte posé sur les pages, et « Mes polices » (fichiers .ttf / .otf ajoutés par l'utilisateur).
import { db } from "./db.js";
import { el, icon, uid, openSheet, pickFile, alertBox, confirmBox } from "./ui.js";

export const TEXT_FONTS = [["system", "Standard"], ["rounded", "Arrondie"], ["serif", "Classique"], ["handwriting", "Manuscrite"], ["mono", "Machine à écrire"]];
export const SIZE_MIN = 10, SIZE_MAX = 96, LINE = 1.25;

const FAMILIES = {
  system: '-apple-system, "SF Pro Text", "Helvetica Neue", Helvetica, Arial, sans-serif',
  rounded: 'ui-rounded, "SF Pro Rounded", -apple-system, "Helvetica Neue", sans-serif',
  serif: 'ui-serif, "New York", Georgia, "Times New Roman", serif',
  handwriting: 'Noteworthy, "Bradley Hand", "Marker Felt", cursive',
  mono: 'ui-monospace, "SF Mono", Menlo, Courier, monospace',
};

export const fontLib = { list: [] };

export function fontFamily(style) {
  const custom = style?.custom && fontLib.list.find((f) => f.family === style.custom);
  if (custom) return `"${custom.family}", ${FAMILIES.system}`;
  return FAMILIES[style?.font] || FAMILIES.system;
}
export function fontWeight(style) {
  if (style?.font === "handwriting" && !style.custom) return style.bold ? 700 : 300;
  return style?.bold ? 700 : 400;
}
export function cssFont(style) { return `${fontWeight(style)} ${style.size}px ${fontFamily(style)}`; }
export function fontLabel(style) {
  const c = style?.custom && fontLib.list.find((f) => f.family === style.custom);
  return c ? c.name : (TEXT_FONTS.find((f) => f[0] === style?.font) || TEXT_FONTS[0])[1];
}

/** Applique le style à un élément HTML (affichage et saisie). */
export function applyStyle(node, style) {
  Object.assign(node.style, { fontFamily: fontFamily(style), fontWeight: String(fontWeight(style)), fontSize: style.size + "px", lineHeight: String(LINE), color: "#" + style.color });
}

/** Coupe le texte en lignes pour une largeur donnée (dessin sur canevas : miniatures, export PDF). */
export function wrapLines(ctx, text, width) {
  const out = [];
  for (const para of text.split("\n")) {
    if (!para) { out.push(""); continue; }
    const words = para.split(/(\s+)/);
    let line = "";
    for (const w of words) {
      const test = line + w;
      if (line && ctx.measureText(test).width > width && w.trim()) {
        out.push(line.trimEnd());
        line = w.trimStart();
        while (ctx.measureText(line).width > width && line.length > 1) {
          let n = line.length - 1;
          while (n > 1 && ctx.measureText(line.slice(0, n)).width > width) n--;
          out.push(line.slice(0, n)); line = line.slice(n);
        }
      } else line = test;
    }
    out.push(line);
  }
  return out;
}

export function drawText(ctx, e) {
  ctx.save();
  ctx.font = cssFont(e.style);
  ctx.fillStyle = "#" + e.style.color;
  ctx.textBaseline = "top";
  const lh = e.style.size * LINE, pad = (lh - e.style.size) / 2;
  wrapLines(ctx, e.text, e.w).forEach((l, i) => ctx.fillText(l, e.x, e.y + i * lh + pad));
  ctx.restore();
}

// ---------- Mes polices ----------

async function register(rec) {
  const face = new FontFace(rec.family, rec.data);
  await face.load();
  document.fonts.add(face);
}

export async function loadFonts() {
  try {
    const rows = await db.all("fonts");
    for (const r of rows) {
      try { await register(r); fontLib.list.push({ id: r.id, family: r.family, name: r.name }); } catch {}
    }
    fontLib.list.sort((a, b) => a.name.localeCompare(b.name, "fr"));
  } catch {}
}

/** Lit le nom d'une police dans son fichier (table « name »). */
function fontName(buf) {
  try {
    const v = new DataView(buf);
    let base = 0;
    if (v.getUint32(0) === 0x74746366) base = v.getUint32(12); // .ttc : première police
    const n = v.getUint16(base + 4);
    for (let i = 0; i < n; i++) {
      const r = base + 12 + i * 16;
      const tag = String.fromCharCode(v.getUint8(r), v.getUint8(r + 1), v.getUint8(r + 2), v.getUint8(r + 3));
      if (tag !== "name") continue;
      const t = v.getUint32(r + 8), count = v.getUint16(t + 2), strings = t + v.getUint16(t + 4);
      let best = null;
      for (let j = 0; j < count; j++) {
        const q = t + 6 + j * 12;
        const platform = v.getUint16(q), id = v.getUint16(q + 6), len = v.getUint16(q + 8), off = strings + v.getUint16(q + 10);
        if (id !== 4 && id !== 1) continue;
        let s = "";
        if (platform === 3 || platform === 0) for (let k = 0; k < len; k += 2) s += String.fromCharCode(v.getUint16(off + k));
        else for (let k = 0; k < len; k++) s += String.fromCharCode(v.getUint8(off + k));
        s = s.trim();
        if (!s) continue;
        if (id === 4 && platform === 3) return s;
        best ??= s;
      }
      return best;
    }
  } catch {}
  return null;
}

/** Ajoute une police. Renvoie la police ajoutée, ou null (avec un message). */
export async function importFontFile(file) {
  const buf = await file.arrayBuffer();
  const id = uid(), family = "EncreF-" + id.slice(0, 8);
  try { await register({ family, data: buf }); }
  catch { await alertBox("Police", "Ce fichier n'est pas une police lisible (formats acceptés : .ttf, .otf)."); return null; }
  const name = fontName(buf) || file.name.replace(/\.[^.]+$/, "");
  if (fontLib.list.some((f) => f.name.toLowerCase() === name.toLowerCase())) {
    await alertBox("Police", "Cette police est déjà disponible."); return null;
  }
  await db.put("fonts", { id, family, name, data: buf });
  const f = { id, family, name };
  fontLib.list.push(f);
  fontLib.list.sort((a, b) => a.name.localeCompare(b.name, "fr"));
  return f;
}

async function removeFont(f) {
  await db.deleteMany("fonts", [f.id]);
  fontLib.list = fontLib.list.filter((x) => x.id !== f.id);
}

/** Fenêtre « Mes polices » : ajouter, aperçu, choisir, supprimer. */
export async function fontManagerSheet(onPick) {
  const list = el("div", { class: "list" });
  let close;
  const render = () => list.replaceChildren(...fontLib.list.map((f) => el("div", { class: "list-row font-row" },
    el("button", { type: "button", class: "grow font-pick", onclick: () => { onPick?.(f); if (onPick) close?.(); } },
      el("span", { class: "font-sample", style: { fontFamily: `"${f.family}"` } }, "Le vif renard brun 123"),
      el("span", { class: "muted small" }, f.name)),
    el("button", { type: "button", class: "round small", "aria-label": "Supprimer " + f.name, onclick: async () => {
      if (await confirmBox("Supprimer cette police ?", `« ${f.name} » ne sera plus proposée. Les textes qui l'utilisent passeront en police Standard.`, "Supprimer")) { await removeFont(f); render(); }
    } }, icon("trash", 16)))));
  render();
  const body = el("div", { class: "sheet-form" },
    el("button", { type: "button", class: "pill accent", onclick: async () => {
      const file = await pickFile("");
      if (!file) return;
      const f = await importFontFile(file);
      if (f) { render(); onPick?.(f); }
    } }, icon("plus", 18), "Ajouter une police (.ttf, .otf)…"),
    el("p", { class: "muted small" }, "Télécharge une police (par exemple sur un site de polices gratuites), enregistre-la dans Fichiers, puis ajoute-la ici."),
    el("h4", {}, "Mes polices"),
    list,
    fontLib.list.length ? null : el("p", { class: "muted small" }, "Aucune police ajoutée pour l'instant."));
  const p = openSheet({ title: "Mes polices", cancel: null, confirm: "OK", body });
  close = () => document.querySelector("dialog.sheet[open] .bar-btn.strong")?.click();
  await p;
}
