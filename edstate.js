// État partagé de l'éditeur : carnet ouvert, pages, outil, préférences, annuler / rétablir.

export const TOOLS = [
  { id: "pen", label: "Stylo", icon: "pen", min: 1, max: 24, def: 3, color: true },
  { id: "fountain", label: "Stylo plume", icon: "fountain", min: 1, max: 24, def: 4, color: true },
  { id: "fine", label: "Stylo fin", icon: "fine", min: 0.5, max: 8, def: 1.5, color: true },
  { id: "hl", label: "Surligneur", icon: "highlighter", min: 6, max: 40, def: 16, color: true },
  { id: "eraser", label: "Gomme", icon: "eraser", min: 4, max: 60, def: 20 },
  { id: "lasso", label: "Lasso", icon: "lasso" },
  { id: "shape", label: "Formes", icon: "shapes", min: 1, max: 20, def: 3, color: true },
  { id: "transform", label: "Déplacer et redimensionner", icon: "transform" },
  { id: "text", label: "Texte et images", icon: "textformat" },
];
export const SHAPES = [["line", "Trait", "shLine"], ["arrow", "Flèche", "shArrow"], ["rect", "Rectangle", "shRect"], ["ellipse", "Ellipse", "shEllipse"]];
export const INK_TOOLS = new Set(["pen", "fountain", "fine", "hl", "eraser"]);

const saved = (() => { try { return JSON.parse(localStorage.getItem("editor.prefs") || "{}"); } catch { return {}; } })();
export const prefs = {
  tool: TOOLS.some((t) => t.id === saved.tool) ? saved.tool : "pen",
  widths: { ...Object.fromEntries(TOOLS.filter((t) => t.def).map((t) => [t.id, t.def])), ...(saved.widths || {}) },
  ink: saved.ink || "1C1C1E", hl: saved.hl || "FFE066",
  favorites: saved.favorites || ["1C1C1E", "2F5BEA", "E5484D", "2E9E5B", "F2A93B", "8E4EC6"],
  pixelEraser: !!saved.pixelEraser,
  showPages: saved.showPages !== false,
  shape: saved.shape || "line",
  text: { font: "system", size: 22, color: "1C1C1E", bold: false, custom: null, ...(saved.text || {}) },
};
export const savePrefs = () => { try { localStorage.setItem("editor.prefs", JSON.stringify(prefs)); } catch {} };

export const S = {
  nb: null, pages: [], index: 0, W: 794, H: 1123,
  undo: [], redo: [], dirty: new Set(), finger: false, thumbs: new Map(),
  /** Sélection : null | { kind: "strokes", idx: [...] } | { kind: "el", id } */
  sel: null,
};

/** Fonctions fournies par editor.js (évite les imports circulaires). */
export const hooks = { markDirty() {}, updateChrome() {}, renderSelectionBar() {}, renderCapsule() {}, render() {}, showPage() {} };

/** Vue de la page : zoom (z, 1 = largeur ajustée), échelle k = fit × z, décalage (tx, ty) en pixels d'écran. */
export const V = { w: 0, h: 0, dpr: 1, fit: 1, z: 1, k: 1, tx: 0, ty: 0 };

export const page = () => S.pages[S.index];
export const tool = () => TOOLS.find((t) => t.id === prefs.tool);

export function snapshot(p) { return { s: p.strokes.slice(), e: structuredClone(p.elements || []) }; }

/** Enregistre une modification (annulable) : `before` = snapshot pris avant. */
export function record(p, before) {
  S.undo.push({ p, before, after: snapshot(p) });
  if (S.undo.length > 200) S.undo.shift();
  S.redo = [];
  hooks.markDirty(p);
}
