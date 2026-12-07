// Couvertures : tranche sur l'étagère, carte « ouverts récemment », couverture d'aperçu.
import { el, icon, isLight } from "./ui.js";
import { store } from "./store.js";

const fgOf = (color, photo) => (photo || !isLight(color) ? "255,255,255" : "26,26,26");

function seed(id) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h;
}
export const spineWidth = (nb) => 54 + (seed(nb.id) % 4) * 6;
export const spineHeight = (nb) => 250 + (Math.floor(seed(nb.id) / 4) % 5) * 22;

function pattern(style, fg, small) {
  const a = (x) => `rgba(${fg},${x})`;
  switch (style) {
    case "stripes": return { backgroundImage: `repeating-linear-gradient(to bottom, ${a(.13)} 0 ${small ? 10 : 14}px, transparent ${small ? 10 : 14}px ${small ? 20 : 28}px)` };
    case "dots": return { backgroundImage: `radial-gradient(${a(.2)} 3px, transparent 3.5px), radial-gradient(${a(.2)} 3px, transparent 3.5px)`, backgroundSize: "20px 36px", backgroundPosition: "0 0, 10px 18px" };
    case "grid": { const s = small ? 14 : 18; return { backgroundImage: `linear-gradient(${a(.16)} 1px, transparent 1px), linear-gradient(90deg, ${a(.16)} 1px, transparent 1px)`, backgroundSize: `${s}px ${s}px` }; }
    default: return {};
  }
}

const fontClass = (f) => "cf-" + (f || "condensed");

/** Tranche d'un carnet sur l'étagère. */
export function spine(nb) {
  const w = spineWidth(nb), h = spineHeight(nb);
  const photo = store.coverPhoto(nb);
  const fg = fgOf("#" + nb.color, photo);
  const textColor = nb.coverStyle === "label" ? "#1A1A1A" : `rgb(${fg})`;
  const box = el("div", { class: "spine", style: { width: w + "px", height: h + "px", background: "#" + nb.color } });
  if (photo) box.append(el("div", { class: "spine-photo", style: { backgroundImage: `url(${photo})` } }), el("div", { class: "spine-shade" }));
  if (!photo || nb.coverStyle === "label" || nb.coverStyle === "spine") {
    const a = (x) => `rgba(${fg},${x})`;
    if (nb.coverStyle === "spine") box.append(el("div", { class: "bar", style: { top: "16px", background: a(.28) } }), el("div", { class: "bar", style: { bottom: "30px", background: a(.28) } }));
    else if (nb.coverStyle === "duo") box.append(el("div", { class: "duo", style: { height: h * 0.36 + "px" } }));
    else if (nb.coverStyle === "label") box.append(el("div", { class: "spine-label", style: { width: w - 14 + "px", height: h * 0.66 + "px" } }));
    else Object.assign(box.style, pattern(nb.coverStyle, fg, true));
  }
  // Titre long : plus petit, puis sur deux lignes, pour qu'il se lise en entier.
  const room = nb.coverStyle === "label" ? h * 0.66 - 16 : h - 60, len = Math.max((nb.title || "").length, 1);
  const size = Math.max(15, Math.min(26, room / (len * 0.6)));
  const two = len * 0.6 * size > room;
  box.append(el("div", { class: "spine-title " + (two ? "two " : "") + fontClass(nb.coverFont), style: { width: room + "px", color: textColor, fontSize: (two ? Math.max(14, Math.min(19, room * 2 / (len * 0.6))) : size) + "px" } }, nb.title));
  if (nb.favorite) box.append(el("div", { class: "spine-heart", style: { color: `rgb(${fg})` } }, icon("heartFill", 13)));
  return box;
}

const titleSize = (t = "") => (t.length <= 16 ? "28px" : t.length <= 28 ? "24px" : "20px");

/** Carte « ouverts récemment ». */
export function recentCard(nb, isFront) {
  const photo = store.coverPhoto(nb);
  const fg = fgOf("#" + nb.color, photo);
  const n = nb.pageIds.length;
  const card = el("div", { class: "recent-card", style: { background: "#" + nb.color, color: `rgb(${fg})` } });
  if (photo) card.append(el("div", { class: "card-photo", style: { backgroundImage: `linear-gradient(rgba(0,0,0,.55), rgba(0,0,0,.15)), url(${photo})` } }));
  card.append(
    el("div", { class: "card-top" },
      el("span", { class: "card-meta" }, `${n} page${n > 1 ? "s" : ""} · ${relative(nb.openedAt || nb.modified)}`),
      isFront ? el("span", { class: "card-open" }, "Ouvrir") : null),
    el("div", { class: "card-title " + fontClass(nb.coverFont), style: { fontSize: titleSize(nb.title) } }, nb.title));
  return card;
}

/** Couverture d'aperçu (création, personnalisation). */
export function coverPreview({ title, color, coverStyle, coverFont, photo }, aspect, width = 200) {
  const fg = fgOf("#" + color, photo);
  const box = el("div", { class: "cover", style: { width: width + "px", height: width / aspect + "px", background: "#" + color } });
  if (photo) box.append(el("div", { class: "cover-photo", style: { backgroundImage: `linear-gradient(rgba(0,0,0,.55), rgba(0,0,0,.05) 50%), url(${photo})` } }));
  else if (coverStyle === "duo") box.append(el("div", { class: "duo", style: { height: "38%" } }));
  else Object.assign(box.style, pattern(coverStyle, fg, false));
  if (coverStyle === "spine") box.append(el("div", { class: "cover-spine" }));
  if (coverStyle === "label") {
    box.append(el("div", { class: "cover-label-wrap" }, el("div", { class: "cover-label " + fontClass(coverFont) }, title)));
  } else {
    box.append(el("div", { class: "cover-title " + fontClass(coverFont), style: { color: `rgb(${fg})`, paddingLeft: coverStyle === "spine" ? "28px" : "16px" } }, title));
  }
  return box;
}

export function relative(t) {
  const diff = (Date.now() - t) / 1000;
  const rtf = new Intl.RelativeTimeFormat("fr", { numeric: "auto" });
  if (diff < 60) return "à l'instant";
  if (diff < 3600) return rtf.format(-Math.round(diff / 60), "minute");
  if (diff < 86400) return rtf.format(-Math.round(diff / 3600), "hour");
  if (diff < 86400 * 30) return rtf.format(-Math.round(diff / 86400), "day");
  return new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" }).format(t);
}

/** Illustration de dossier (fenêtre de création). */
export function folderShape(color) {
  return el("div", { class: "folder-shape" },
    el("div", { class: "fs-tab", style: { background: "#" + color, opacity: .75 } }),
    el("div", { class: "fs-back", style: { background: "#" + color, opacity: .75 } }),
    el("div", { class: "fs-paper1" }), el("div", { class: "fs-paper2" }),
    el("div", { class: "fs-front", style: { background: "#" + color } }));
}
