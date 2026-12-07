// Outils d'interface partagés : création d'éléments, icônes, menus, fenêtres.
export const $ = (sel, root = document) => root.querySelector(sel);

export function el(tag, attrs = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v == null) continue;
    if (k === "class") n.className = v;
    else if (k === "style") typeof v === "string" ? (n.style.cssText = v) : Object.assign(n.style, v);
    else if (k === "html") n.innerHTML = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat(Infinity)) if (c != null && c !== false) n.append(c);
  return n;
}

export function uid() {
  return crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);
}

// ---------- Couleurs ----------

export function isLight(hex) {
  const v = parseInt(hex.replace("#", ""), 16);
  const r = (v >> 16) & 255, g = (v >> 8) & 255, b = v & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6;
}

// ---------- Icônes (traits, 24 × 24) ----------

const P = {
  books: '<rect x="3" y="4" width="4.5" height="16" rx="1"/><rect x="9.5" y="4" width="4.5" height="16" rx="1"/><path d="M16.2 5.2l3.9-1 3.4 15.4-3.9 1z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  heart: '<path d="M12 20s-7-4.4-9-9a4.8 4.8 0 0 1 9-3 4.8 4.8 0 0 1 9 3c-2 4.6-9 9-9 9z"/>',
  heartFill: '<path fill="currentColor" d="M12 20s-7-4.4-9-9a4.8 4.8 0 0 1 9-3 4.8 4.8 0 0 1 9 3c-2 4.6-9 9-9 9z"/>',
  palette: '<path d="M12 3a9 9 0 0 0 0 18c1.4 0 2-1 1.6-2.2-.5-1.4.4-2.8 1.9-2.8H18a3 3 0 0 0 3-3c0-5.5-4-10-9-10z"/><circle cx="7.5" cy="11" r="1.2" fill="currentColor"/><circle cx="10" cy="7" r="1.2" fill="currentColor"/><circle cx="15" cy="7.5" r="1.2" fill="currentColor"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M20 20l-4.8-4.8"/>',
  sort: '<path d="M7 4v16M3.5 7.5L7 4l3.5 3.5M17 20V4M13.5 16.5L17 20l3.5-3.5"/>',
  chevL: '<path d="M15 5l-7 7 7 7"/>',
  chevR: '<path d="M9 5l7 7-7 7"/>',
  sidebar: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>',
  hand: '<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11m0-6.5a1.5 1.5 0 0 1 3 0V11m0-5a1.5 1.5 0 0 1 3 0v7c0 4-2.5 8-7 8-3 0-4.5-1.5-6-4l-2.2-3.8a1.5 1.5 0 0 1 2.6-1.5L8 13"/>',
  dots: '<circle cx="5.5" cy="12" r="1.8" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.8" fill="currentColor" stroke="none"/><circle cx="18.5" cy="12" r="1.8" fill="currentColor" stroke="none"/>',
  pen: '<path d="M4 20l1.5-5L15.5 5a2.1 2.1 0 0 1 3 3L8.5 18z"/><path d="M13.5 7l3 3"/>',
  fountain: '<path d="M12 3l4.5 7-4.5 11-4.5-11z"/><path d="M12 10v5"/><circle cx="12" cy="9.5" r="1"/>',
  fine: '<path d="M5 19L17 7"/><path d="M15 5l4 4"/><path d="M3.5 20.5l1.8-.5"/>',
  highlighter: '<path d="M9 15l-3 5h6l1.2-2.2"/><path d="M9 15l7.2-11.5 4.3 3L13.2 18z"/>',
  eraser: '<path d="M8 20h12"/><path d="M5.5 14.5l8-8a2 2 0 0 1 2.8 0l2.2 2.2a2 2 0 0 1 0 2.8L11 19H8.5z"/><path d="M9.5 10.5l4.5 4.5"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  pencil: '<path d="M4 20l1-4 11-11 3 3-11 11z"/>',
  tag: '<path d="M9 3L7 21M17 3l-2 18M4 9h16M3 15h16"/>',
  book: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h11"/>',
  photo: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="M21 16l-5-5-8 8"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  page: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>',
  save: '<path d="M12 3v12M7 10l5 5 5-5"/><path d="M4 17v3h16v-3"/>',
  restore: '<path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.5"/><path d="M4 4v4.5h4.5"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
  lasso: '<path d="M12 4c5 0 9 2.2 9 5.5S17 15 12 15c-1.6 0-3.1-.2-4.4-.6"/><path d="M12 4C7 4 3 6.2 3 9.5c0 1.6 1 3 2.6 4"/><circle cx="6.5" cy="16" r="2"/><path d="M6.5 18c0 1.5-1 2.5-2.5 3"/>',
  shapes: '<rect x="3.5" y="10" width="10" height="10" rx="1.5"/><circle cx="15.5" cy="8.5" r="5"/>',
  transform: '<path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/>',
  textformat: '<path d="M3 19l5-13 5 13M4.8 14.5h6.4"/><path d="M15 12.2a2.7 2.7 0 0 1 2.6-1.7c1.6 0 2.4.9 2.4 2.4V19M20 15.4c-3.6-.3-5.5.5-5.5 2 0 1 .8 1.7 2 1.7 1.8 0 3.5-1.2 3.5-3.4"/>',
  bold: '<path d="M7 4h6a4 4 0 0 1 0 8H7zM7 12h7a4 4 0 0 1 0 8H7z" stroke-width="2.6"/>',
  minus: '<path d="M5 12h14"/>',
  front: '<rect x="8" y="8" width="12" height="12" rx="2" fill="currentColor" fill-opacity=".25"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  share: '<path d="M12 3v12M7.5 7.5L12 3l4.5 4.5"/><path d="M8 10H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2h-2"/>',
  pdf: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M9 13h6M9 16.5h6M9 9.5h2"/>',
  fit: '<path d="M3 12h18M6.5 8.5L3 12l3.5 3.5M17.5 8.5L21 12l-3.5 3.5"/><path d="M3 4v16M21 4v16" stroke-opacity=".4"/>',
  shLine: '<path d="M5 19L19 5"/>',
  shArrow: '<path d="M5 19L19 5M10 5h9v9"/>',
  shRect: '<rect x="4" y="6" width="16" height="12" rx="1"/>',
  shEllipse: '<ellipse cx="12" cy="12" rx="8.5" ry="6.5"/>',
  font: '<path d="M4 20L10 4h1l6 16M6.5 14h8"/><path d="M18 9v6M15 12h6"/>',
};

export function icon(name, size = 22) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 24 24");
  s.setAttribute("width", size); s.setAttribute("height", size);
  s.setAttribute("aria-hidden", "true");
  s.classList.add("ic");
  s.innerHTML = P[name] || "";
  return s;
}

// ---------- Menu flottant (équivalent des menus iPad) ----------

let openMenuEl = null;
export function closeMenu() {
  openMenuEl?.remove();
  openMenuEl = null;
}

/**
 * items : [{ label, icon, action, danger, checked, disabled } | "-" ]
 * anchor : élément, ou { x, y } (appui long).
 */
export function showMenu(anchor, items, { title } = {}) {
  closeMenu();
  const backdrop = el("div", { class: "menu-backdrop", onpointerdown: (e) => { if (e.target === backdrop) { e.preventDefault(); closeMenu(); } } });
  const box = el("div", { class: "menu", role: "menu" },
    title ? el("div", { class: "menu-title" }, title) : null,
    items.map((it) => it === "-" ? el("div", { class: "menu-sep" }) :
      el("button", {
        type: "button", role: "menuitem", class: "menu-item" + (it.danger ? " danger" : ""), disabled: it.disabled,
        onclick: () => { closeMenu(); it.action?.(); },
      }, el("span", { class: "menu-label" }, it.label), it.checked ? icon("check", 18) : (it.icon ? icon(it.icon, 18) : null))));
  backdrop.append(box);
  document.body.append(backdrop);
  openMenuEl = backdrop;
  // position
  const r = anchor instanceof Element ? anchor.getBoundingClientRect() : { left: anchor.x, right: anchor.x, top: anchor.y, bottom: anchor.y, width: 0 };
  const mw = box.offsetWidth, mh = box.offsetHeight, vw = innerWidth, vh = innerHeight;
  let left = Math.min(Math.max(8, r.left + r.width / 2 - mw / 2), vw - mw - 8);
  let top = r.bottom + 8;
  if (top + mh > vh - 8) top = Math.max(8, r.top - mh - 8);
  box.style.left = left + "px"; box.style.top = top + "px";
}

/** Appui long (ou clic droit) sur un élément ; renvoie true pendant un appui long pour bloquer le toucher. */
export function onLongPress(node, handler) {
  let timer = null, start = null, fired = false;
  node.addEventListener("pointerdown", (e) => {
    if (e.button > 0) return;
    fired = false; start = [e.clientX, e.clientY];
    timer = setTimeout(() => { fired = true; handler({ x: start[0], y: start[1] }); }, 480);
  });
  node.addEventListener("pointermove", (e) => {
    if (start && Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 10) { clearTimeout(timer); start = null; }
  });
  const end = () => { clearTimeout(timer); start = null; };
  node.addEventListener("pointerup", end);
  node.addEventListener("pointercancel", end);
  node.addEventListener("contextmenu", (e) => { e.preventDefault(); end(); if (!fired) { fired = true; handler({ x: e.clientX, y: e.clientY }); } });
  // un clic qui suit un appui long n'ouvre pas le carnet
  node.addEventListener("click", (e) => { if (fired) { e.stopImmediatePropagation(); e.preventDefault(); fired = false; } }, true);
}

// ---------- Fenêtres (équivalent des feuilles iPad) ----------

/**
 * Ouvre une fenêtre avec barre « Annuler — Titre — OK ».
 * Renvoie une promesse résolue par true (confirmé) ou false.
 */
export function openSheet({ title, body, cancel = "Annuler", confirm = "OK", wide = false, onConfirm }) {
  return new Promise((resolve) => {
    const dlg = el("dialog", { class: "sheet" + (wide ? " wide" : "") });
    const finish = async (ok) => {
      if (ok && onConfirm && (await onConfirm()) === false) return;
      dlg.close(); dlg.remove(); resolve(ok);
    };
    dlg.append(
      el("header", { class: "sheet-bar" },
        cancel ? el("button", { type: "button", class: "bar-btn", onclick: () => finish(false) }, cancel) : el("span"),
        el("div", { class: "sheet-title" }, title),
        confirm ? el("button", { type: "button", class: "bar-btn strong", onclick: () => finish(true) }, confirm) : el("span")),
      el("div", { class: "sheet-body" }, body));
    dlg.addEventListener("cancel", (e) => { e.preventDefault(); finish(false); });
    document.body.append(dlg);
    dlg.showModal();
  });
}

/** Confirmation simple. */
export function confirmBox(title, message, action = "Supprimer") {
  return new Promise((resolve) => {
    const dlg = el("dialog", { class: "alert" });
    const done = (v) => { dlg.close(); dlg.remove(); resolve(v); };
    dlg.append(el("h3", {}, title), el("p", {}, message),
      el("div", { class: "alert-actions" },
        el("button", { type: "button", onclick: () => done(false) }, "Annuler"),
        el("button", { type: "button", class: "danger", onclick: () => done(true) }, action)));
    dlg.addEventListener("cancel", (e) => { e.preventDefault(); done(false); });
    document.body.append(dlg); dlg.showModal();
  });
}

/** Saisie d'un texte (renommer…). */
export function promptBox(title, value = "", placeholder = "", action = "OK") {
  return new Promise((resolve) => {
    const dlg = el("dialog", { class: "alert" });
    const input = el("input", { value, placeholder, maxlength: 80 });
    const done = (v) => { dlg.close(); dlg.remove(); resolve(v); };
    dlg.append(el("h3", {}, title), input,
      el("div", { class: "alert-actions" },
        el("button", { type: "button", onclick: () => done(null) }, "Annuler"),
        el("button", { type: "button", class: "strong", onclick: () => done(input.value.trim()) }, action)));
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") done(input.value.trim()); });
    dlg.addEventListener("cancel", (e) => { e.preventDefault(); done(null); });
    document.body.append(dlg); dlg.showModal(); input.focus(); input.select();
  });
}

export function alertBox(title, message) {
  return new Promise((resolve) => {
    const dlg = el("dialog", { class: "alert" });
    const done = () => { dlg.close(); dlg.remove(); resolve(); };
    dlg.append(el("h3", {}, title), el("p", {}, message),
      el("div", { class: "alert-actions" }, el("button", { type: "button", class: "strong", onclick: done }, "OK")));
    document.body.append(dlg); dlg.showModal();
  });
}

/** Pastilles de couleur sélectionnables. */
export function swatches(colors, current, pick, size = 36) {
  const row = el("div", { class: "swatches", style: { "--s": size + "px" } });
  const render = (cur) => row.replaceChildren(...colors.map((c) => el("button", {
    type: "button", class: "swatch" + (c.toUpperCase() === (cur || "").toUpperCase() ? " on" : ""),
    style: { background: "#" + c }, "aria-label": "Couleur " + c,
    onclick: () => { pick(c); render(c); },
  })));
  render(current);
  row.update = render;
  return row;
}

/** Choix segmenté (comme les « Picker » iPad). */
export function segmented(options, current, pick) {
  const box = el("div", { class: "segmented" });
  const render = (cur) => box.replaceChildren(...options.map(([value, label]) => el("button", {
    type: "button", class: value === cur ? "on" : "", onclick: () => { pick(value); render(value); },
  }, label)));
  render(current);
  return box;
}

export function formBlock(title, ...content) {
  return el("section", { class: "form-block" }, el("h4", {}, title), ...content);
}

export function readImageFile(file, maxSide = 1400) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, maxSide / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("image illisible")); };
    img.src = url;
  });
}

export function pickFile(accept) {
  return new Promise((resolve) => {
    const input = el("input", { type: "file", accept, style: "display:none" });
    input.addEventListener("change", () => { resolve(input.files[0] || null); input.remove(); });
    input.addEventListener("cancel", () => { resolve(null); input.remove(); });
    document.body.append(input);
    input.click();
  });
}

/** Fenêtre de progression (import, export). */
export function progressBox(title) {
  const bar = el("div", { class: "progress-fill" });
  const pct = el("div", { class: "muted small center-text" }, "0 %");
  const dlg = el("dialog", { class: "alert progress" }, el("h3", {}, title), el("div", { class: "progress-track" }, bar), pct);
  dlg.addEventListener("cancel", (e) => e.preventDefault());
  document.body.append(dlg); dlg.showModal();
  return {
    set(v) { bar.style.width = Math.round(v * 100) + "%"; pct.textContent = Math.round(v * 100) + " %"; },
    close() { dlg.close(); dlg.remove(); },
  };
}
