// Papiers (vierge, ligné, quadrillé, pointillé, Cornell, millimétré) et templates
// (planners, listes, études) : même dessin que l'app iPad, en points de page (96 par pouce).
import { MM, paperHex } from "./store.js";

const CONDENSED = '"SF Pro Display Condensed", "Avenir Next Condensed", "Arial Narrow", sans-serif';
const SCRIPT = '"Noteworthy", "Bradley Hand", "Marker Felt", cursive';
const SANS = '-apple-system, "Helvetica Neue", sans-serif';

const rgba = (r, g, b, a) => `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${a})`;

export function drawPaper(ctx, paper, color, W, H, renderScale = 1) {
  ctx.save();
  ctx.fillStyle = "#" + paperHex(color);
  ctx.fillRect(0, 0, W, H);
  const dark = color === "dark";
  const line = dark ? "rgba(255,255,255,.20)" : rgba(.42, .52, .68, .40);
  const strong = dark ? "rgba(255,255,255,.42)" : rgba(.36, .45, .62, .75);
  const margin = rgba(.90, .36, .36, dark ? .65 : .55);
  const minW = 0.9 / Math.max(renderScale, 0.01);
  const lw = (b) => Math.max(b, minW);
  const steps = (a, b, s) => { const o = []; for (let v = a; v < b; v += s) o.push(v); return o; };
  const hz = (ys, x0, x1, c, w) => { if (!ys.length) return; ctx.strokeStyle = c; ctx.lineWidth = lw(w); ctx.beginPath(); for (const y of ys) { ctx.moveTo(x0, y); ctx.lineTo(x1, y); } ctx.stroke(); };
  const vt = (xs, y0, y1, c, w) => { if (!xs.length) return; ctx.strokeStyle = c; ctx.lineWidth = lw(w); ctx.beginPath(); for (const x of xs) { ctx.moveTo(x, y0); ctx.lineTo(x, y1); } ctx.stroke(); };

  switch (paper) {
    case "lined":
      hz(steps(22 * MM, H - 8 * MM, 8 * MM), 0, W, line, 0.8);
      vt([22 * MM], 0, H, margin, 0.9);
      break;
    case "grid": {
      const s = 5 * MM;
      hz(steps(s, H, s), 0, W, line, 0.6); vt(steps(s, W, s), 0, H, line, 0.6);
      break;
    }
    case "dotted": {
      const s = 5 * MM, r = Math.max(0.9, minW * 0.8);
      ctx.fillStyle = dark ? "rgba(255,255,255,.35)" : rgba(.36, .42, .52, .55);
      ctx.beginPath();
      for (const y of steps(s, H, s)) for (const x of steps(s, W, s)) { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, Math.PI * 2); }
      ctx.fill();
      break;
    }
    case "cornell": {
      const header = 28 * MM, summaryTop = H - 55 * MM, cueX = W * 0.3;
      hz(steps(header + 8 * MM, summaryTop - 2 * MM, 8 * MM), cueX, W, line, 0.8);
      hz([header, summaryTop], 0, W, strong, 1.6);
      vt([cueX], header, summaryTop, strong, 1.6);
      break;
    }
    case "millimeter": {
      const base = dark ? [1, .62, .40] : [.92, .52, .28];
      const c = (a) => rgba(...base, a);
      if (renderScale >= 0.5) { hz(steps(MM, H, MM), 0, W, c(.18), .3); vt(steps(MM, W, MM), 0, H, c(.18), .3); }
      hz(steps(5 * MM, H, 5 * MM), 0, W, c(.35), .5); vt(steps(5 * MM, W, 5 * MM), 0, H, c(.35), .5);
      hz(steps(10 * MM, H, 10 * MM), 0, W, c(.6), .9); vt(steps(10 * MM, W, 10 * MM), 0, H, c(.6), .9);
      break;
    }
  }
  ctx.restore();
}

// ---------- Dates (calendrier français, semaine commençant le lundi) ----------

export function startOfWeek(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
export function startOfMonth(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(1); return x; }
export function startOfDay(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
export const fmt = (d, o) => new Intl.DateTimeFormat("fr-FR", o).format(d);
const daysIn = (d) => new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();

export const TEMPLATES = [
  { cat: "Planners", items: [["daily", "Jour"], ["weekly", "Semaine"], ["monthly", "Mois"]] },
  { cat: "Listes et suivis", items: [["todo", "À faire"], ["habits", "Habitudes"], ["budget", "Budget"]] },
  { cat: "Études", items: [["lecture", "Notes de cours"], ["revision", "Fiche de révision"], ["reading", "Fiche de lecture"]] },
];
export const DATED = new Set(["daily", "weekly", "monthly", "habits", "budget"]);

export function drawTemplate(ctx, template, paperColor, W, H, renderScale = 1) {
  if (!template) return;
  ctx.save();
  ctx.textBaseline = "top";
  const d = new Drawer(ctx, W, H, paperColor === "dark", renderScale);
  const date = template.date ? new Date(template.date) : new Date();
  const fn = { daily: () => d.daily(startOfDay(date)), weekly: () => d.weekly(startOfWeek(date)), monthly: () => d.monthly(startOfMonth(date)),
    todo: () => d.todo(), habits: () => d.habits(startOfMonth(date)), budget: () => d.budget(startOfMonth(date)),
    lecture: () => d.lecture(), revision: () => d.revision(), reading: () => d.reading() }[template.kind];
  fn?.();
  ctx.restore();
}

class Drawer {
  constructor(ctx, W, H, dark, rs) {
    Object.assign(this, { ctx, W, H, dark, rs });
    this.k = W / (210 * MM);
    this.margin = 14 * MM * this.k;
    this.ink = dark ? "rgba(255,255,255,.88)" : "#1A1A1A";
    this.muted = dark ? "rgba(255,255,255,.55)" : "#6B655D";
    this.line = dark ? "rgba(255,255,255,.22)" : rgba(.42, .52, .68, .45);
    this.lineFaint = dark ? "rgba(255,255,255,.06)" : rgba(.42, .52, .68, .11);
    this.frame = dark ? "rgba(255,255,255,.45)" : "rgba(26,26,26,.7)";
    this.accent = "#D7263D";
    this.fill = dark ? "rgba(255,255,255,.06)" : "rgba(26,26,26,.04)";
    const m = this.margin;
    this.c = { x: m, y: m, w: W - 2 * m, h: H - 2 * m, maxX: W - m, maxY: H - m };
  }
  u(v) { return v * MM * this.k; }
  w(b) { return Math.max(b * this.k, 0.9 / Math.max(this.rs, 0.01)); }

  title(text, y, s = 30) {
    const px = s * this.k;
    this.ctx.font = `800 ${px}px ${CONDENSED}`; this.ctx.fillStyle = this.ink;
    this.ctx.fillText(text.toLocaleUpperCase("fr"), this.margin, y);
    return y + px * 1.2;
  }
  subtitle(text, y, s = 15) {
    const px = s * this.k;
    this.ctx.font = `700 ${px}px ${SCRIPT}`; this.ctx.fillStyle = this.accent;
    this.ctx.fillText(text, this.margin, y);
    return y + px * 1.4;
  }
  label(text, x, y, s = 10, weight = 700, color) {
    this.ctx.font = `${weight} ${s * this.k}px ${SANS}`; this.ctx.fillStyle = color || this.muted;
    this.ctx.fillText(text, x, y);
  }
  centered(text, r, s = 9, weight = 700, color) {
    const px = s * this.k;
    this.ctx.font = `${weight} ${px}px ${SANS}`; this.ctx.fillStyle = color || this.muted;
    const tw = this.ctx.measureText(text).width;
    this.ctx.fillText(text, r.x + r.w / 2 - tw / 2, r.y + r.h / 2 - px * 0.6);
  }
  shade(r) { this.ctx.fillStyle = this.fill; this.ctx.fillRect(r.x, r.y, r.w, r.h); }
  box(r, { radius = 3, filled = false, color, width = 1 } = {}) {
    const c = this.ctx, rad = radius * MM * this.k;
    c.beginPath(); c.roundRect ? c.roundRect(r.x, r.y, r.w, r.h, rad) : c.rect(r.x, r.y, r.w, r.h);
    if (filled) { c.fillStyle = this.fill; c.fill(); }
    c.strokeStyle = color || this.frame; c.lineWidth = this.w(width); c.stroke();
  }
  hline(y, x0, x1, color, width = 0.8) { const c = this.ctx; c.strokeStyle = color || this.line; c.lineWidth = this.w(width); c.beginPath(); c.moveTo(x0, y); c.lineTo(x1, y); c.stroke(); }
  vline(x, y0, y1, color, width = 0.8) { const c = this.ctx; c.strokeStyle = color || this.line; c.lineWidth = this.w(width); c.beginPath(); c.moveTo(x, y0); c.lineTo(x, y1); c.stroke(); }
  lines(r, step = 8, top = 0) { let y = r.y + top + this.u(step); while (y < r.y + r.h - 2) { this.hline(y, r.x, r.x + r.w); y += this.u(step); } }
  checkbox(x, y, side = 4.2) {
    const s = this.u(side), c = this.ctx;
    c.beginPath(); c.roundRect ? c.roundRect(x, y - s, s, s, s * 0.22) : c.rect(x, y - s, s, s);
    c.strokeStyle = this.frame; c.lineWidth = this.w(1); c.stroke();
  }
  section(name, r, lined = true) {
    this.label(name.toLocaleUpperCase("fr"), r.x, r.y, 9, 800, this.accent);
    const body = { x: r.x, y: r.y + this.u(6), w: r.w, h: r.h - this.u(6) };
    this.box(body);
    if (lined) this.lines({ x: body.x + this.u(3), y: body.y, w: body.w - this.u(6), h: body.h });
  }

  daily(date) {
    let y = this.title(fmt(date, { weekday: "long" }), this.margin);
    y = this.subtitle(fmt(date, { day: "numeric", month: "long", year: "numeric" }), y) + this.u(5);
    this.hline(y, this.margin, this.W - this.margin, this.frame, 1.5);
    y += this.u(6);
    const c = this.c, colW = (c.w - this.u(8)) / 2;
    const left = { x: c.x, y, w: colW, h: c.maxY - y }, right = { x: c.x + colW + this.u(8), y, w: colW, h: c.maxY - y };
    this.label("PLANNING", left.x, left.y, 9, 800, this.accent);
    const top = left.y + this.u(7), hours = 15, step = (left.y + left.h - top) / hours;
    for (let i = 0; i < hours; i++) {
      const ly = top + i * step;
      this.hline(ly, left.x, left.x + left.w, i === 0 ? this.frame : this.line);
      this.label(`${7 + i} h`, left.x, ly + this.u(1.2), 8, 600);
      this.hline(ly + step / 2, left.x + this.u(12), left.x + left.w, this.lineFaint, 0.5);
    }
    this.hline(left.y + left.h, left.x, left.x + left.w, this.frame);
    const rx = right.x, rmax = right.x + right.w;
    this.label("TROIS PRIORITÉS", rx, right.y, 9, 800, this.accent);
    for (let i = 0; i < 3; i++) { const ly = right.y + this.u(7) + (i + 1) * this.u(8); this.checkbox(rx, ly - this.u(1)); this.hline(ly, rx + this.u(7), rmax); }
    const todoTop = right.y + this.u(32) + this.u(6);
    this.label("À FAIRE", rx, todoTop, 9, 800, this.accent);
    for (let i = 0; i < 9; i++) { const ly = todoTop + this.u(7) + (i + 1) * this.u(8); this.checkbox(rx, ly - this.u(1)); this.hline(ly, rx + this.u(7), rmax); }
    const notesTop = todoTop + this.u(7) + 10 * this.u(8) + this.u(4);
    if (notesTop < right.y + right.h - this.u(20)) this.section("Notes", { x: rx, y: notesTop, w: right.w, h: right.y + right.h - notesTop });
  }

  weekly(monday) {
    const sunday = new Date(monday); sunday.setDate(sunday.getDate() + 6);
    let y = this.title("Semaine", this.margin);
    y = this.subtitle(`du ${fmt(monday, { day: "numeric", month: "long" })} au ${fmt(sunday, { day: "numeric", month: "long", year: "numeric" })}`, y) + this.u(5);
    const c = this.c, gap = this.u(4), cellW = (c.w - gap) / 2, cellH = (c.maxY - y - gap * 3) / 4;
    for (let i = 0; i < 8; i++) {
      const r = { x: c.x + (i % 2) * (cellW + gap), y: y + Math.floor(i / 2) * (cellH + gap), w: cellW, h: cellH };
      this.box(r, { filled: i === 7 });
      if (i < 7) {
        const day = new Date(monday); day.setDate(day.getDate() + i);
        this.ctx.font = `800 ${20 * this.k}px ${CONDENSED}`; this.ctx.fillStyle = i >= 5 ? this.accent : this.ink;
        this.ctx.fillText(String(day.getDate()), r.x + this.u(3), r.y + this.u(2));
        this.label(fmt(day, { weekday: "long" }).toLocaleUpperCase("fr"), r.x + this.u(13), r.y + this.u(4), 9, 800);
      } else this.label("NOTES", r.x + this.u(3), r.y + this.u(4), 9, 800, this.accent);
      this.lines({ x: r.x + this.u(3), y: r.y, w: r.w - this.u(6), h: r.h }, 7, this.u(6));
    }
  }

  monthly(first) {
    let y = this.title(fmt(first, { month: "long" }), this.margin, 40);
    y = this.subtitle(String(first.getFullYear()), y) + this.u(4);
    const c = this.c, notesH = this.u(42), headerH = this.u(7), gridTop = y + headerH, gridBottom = c.maxY - notesH - this.u(4), colW = c.w / 7;
    ["LUN", "MAR", "MER", "JEU", "VEN", "SAM", "DIM"].forEach((n, i) =>
      this.centered(n, { x: c.x + i * colW, y, w: colW, h: headerH }, 9, 800, i >= 5 ? this.accent : this.muted));
    const days = daysIn(first), offset = (first.getDay() + 6) % 7, rows = Math.ceil((offset + days) / 7), rowH = (gridBottom - gridTop) / rows;
    for (let cell = 0; cell < rows * 7; cell++) {
      const col = cell % 7, row = Math.floor(cell / 7);
      const r = { x: c.x + col * colW, y: gridTop + row * rowH, w: colW, h: rowH };
      const day = cell - offset + 1;
      if (day < 1 || day > days) this.shade(r);
      else this.label(String(day), r.x + this.u(1.5), r.y + this.u(1), 10, 800, col >= 5 ? this.accent : this.ink);
    }
    for (let i = 0; i <= 7; i++) this.vline(c.x + i * colW, gridTop, gridBottom, this.frame);
    for (let i = 0; i <= rows; i++) this.hline(gridTop + i * rowH, c.x, c.maxX, this.frame);
    this.section("Notes du mois", { x: c.x, y: c.maxY - notesH, w: c.w, h: notesH });
  }

  todo() {
    let y = this.title("À faire", this.margin);
    const m = this.margin;
    this.label("DATE", this.W - m - this.u(50), m + this.u(6), 9, 800);
    this.hline(m + this.u(11), this.W - m - this.u(40), this.W - m, this.frame);
    y += this.u(6);
    this.hline(y, m, this.W - m, this.frame, 1.5);
    const step = this.u(9);
    for (let ly = y + step; ly < this.c.maxY; ly += step) { this.checkbox(m, ly - this.u(1.2), 4.6); this.hline(ly, m + this.u(8), this.W - m); }
  }

  habits(first) {
    let y = this.title("Suivi d'habitudes", this.margin);
    y = this.subtitle(fmt(first, { month: "long", year: "numeric" }), y) + this.u(5);
    const days = daysIn(first), c = this.c, nameW = this.u(40), cell = (c.w - nameW) / 31, rowH = Math.max(cell * 1.6, this.u(8));
    this.label("HABITUDE", c.x, y, 8, 800, this.accent);
    for (let d = 0; d < 31; d++) this.centered(d < days ? String(d + 1) : "", { x: c.x + nameW + d * cell, y, w: cell, h: this.u(5) }, 6.5, 700);
    const top = y + this.u(6), rows = Math.min(Math.floor((c.maxY - top - this.u(50)) / rowH), 16);
    for (let r = 0; r < rows; r++) if (r % 2 === 1) this.shade({ x: c.x, y: top + r * rowH, w: c.w, h: rowH });
    for (let r = 0; r <= rows; r++) this.hline(top + r * rowH, c.x, c.maxX, r === 0 || r === rows ? this.frame : this.line);
    this.vline(c.x + nameW, top, top + rows * rowH, this.frame);
    for (let d = 1; d <= 31; d++) {
      const x = c.x + nameW + d * cell;
      this.vline(x, top, top + rows * rowH, d === 31 ? this.frame : this.line, 0.5);
      if (d > days) this.shade({ x: x - cell, y: top, w: cell, h: rows * rowH });
    }
    const notesTop = top + rows * rowH + this.u(8);
    this.section("Bilan du mois", { x: c.x, y: notesTop, w: c.w, h: c.maxY - notesTop });
  }

  budget(first) {
    let y = this.title("Budget", this.margin);
    y = this.subtitle(fmt(first, { month: "long", year: "numeric" }), y) + this.u(5);
    const c = this.c;
    const table = (name, top, rows) => {
      this.label(name.toLocaleUpperCase("fr"), c.x, top, 9, 800, this.accent);
      const headTop = top + this.u(6), rowH = this.u(8);
      const r = { x: c.x, y: headTop, w: c.w, h: rowH * (rows + 1) };
      this.shade({ x: r.x, y: r.y, w: r.w, h: rowH });
      const dateW = this.u(22), amountW = this.u(32);
      this.centered("DATE", { x: r.x, y: r.y, w: dateW, h: rowH }, 8);
      this.centered("LIBELLÉ", { x: r.x + dateW, y: r.y, w: r.w - dateW - amountW, h: rowH }, 8);
      this.centered("MONTANT", { x: r.x + r.w - amountW, y: r.y, w: amountW, h: rowH }, 8);
      for (let i = 1; i <= rows; i++) this.hline(r.y + i * rowH, r.x, r.x + r.w);
      this.vline(r.x + dateW, r.y, r.y + r.h); this.vline(r.x + r.w - amountW, r.y, r.y + r.h);
      this.box(r, { radius: 1.5 });
      return r.y + r.h;
    };
    const incomeEnd = table("Revenus", y, 5);
    const totalsH = this.u(34);
    const available = c.maxY - totalsH - (incomeEnd + this.u(8)) - this.u(14);
    const expenseEnd = table("Dépenses", incomeEnd + this.u(8), Math.max(Math.floor(available / this.u(8)), 4));
    const totalsTop = Math.max(expenseEnd + this.u(8), c.maxY - totalsH), gap = this.u(4), bw = (c.w - 2 * gap) / 3;
    ["Total revenus", "Total dépenses", "Solde"].forEach((name, i) => {
      const r = { x: c.x + i * (bw + gap), y: totalsTop, w: bw, h: c.maxY - totalsTop };
      this.box(r, { filled: i === 2, color: i === 2 ? this.accent : null, width: i === 2 ? 1.5 : 1 });
      this.label(name.toLocaleUpperCase("fr"), r.x + this.u(3), r.y + this.u(3), 8, 800, i === 2 ? this.accent : this.muted);
    });
  }

  headerFields(fields, top) {
    const c = this.c, rowH = this.u(9);
    fields.forEach((f, i) => { const ly = top + (i + 1) * rowH; this.label(f.toLocaleUpperCase("fr"), c.x, ly - this.u(5), 8, 800); this.hline(ly, c.x + this.u(24), c.maxX, this.frame); });
    return top + fields.length * rowH;
  }
  lecture() {
    let y = this.title("Notes de cours", this.margin);
    y = this.headerFields(["Matière", "Sujet", "Date"], y + this.u(2)) + this.u(7);
    const c = this.c, keyH = this.u(40);
    const body = { x: c.x, y, w: c.w, h: c.maxY - keyH - this.u(6) - y };
    this.box(body);
    this.lines({ x: body.x + this.u(3), y: body.y, w: body.w - this.u(6), h: body.h });
    this.section("À retenir", { x: c.x, y: c.maxY - keyH, w: c.w, h: keyH });
  }
  revision() {
    let y = this.title("Fiche de révision", this.margin);
    y = this.headerFields(["Matière", "Chapitre"], y + this.u(2)) + this.u(7);
    const c = this.c, gap = this.u(5), bw = (c.w - gap) / 2, bh = (c.maxY - y - gap) / 2;
    ["Notions clés", "Définitions", "Formules et exemples", "Questions à revoir"].forEach((n, i) =>
      this.section(n, { x: c.x + (i % 2) * (bw + gap), y: y + Math.floor(i / 2) * (bh + gap), w: bw, h: bh }));
  }
  reading() {
    let y = this.title("Lecture", this.margin);
    y = this.headerFields(["Titre", "Auteur", "Commencé", "Terminé"], y + this.u(2)) + this.u(5);
    const c = this.c;
    this.label("NOTE", c.x, y, 8, 800);
    for (let i = 0; i < 5; i++) this.star(c.x + this.u(30) + i * this.u(8), y + this.u(2), this.u(3));
    y += this.u(10);
    const rem = c.maxY - y, gap = this.u(5), h1 = rem * 0.38, h2 = rem * 0.27;
    this.section("Résumé", { x: c.x, y, w: c.w, h: h1 - gap });
    this.section("Citations", { x: c.x, y: y + h1, w: c.w, h: h2 - gap });
    this.section("Mon avis", { x: c.x, y: y + h1 + h2, w: c.w, h: rem - h1 - h2 });
  }
  star(cx, cy, r) {
    const c = this.ctx; c.beginPath();
    for (let i = 0; i < 10; i++) { const rr = i % 2 === 0 ? r : r * 0.45, a = -Math.PI / 2 + i * Math.PI / 5; const x = cx + rr * Math.cos(a), y = cy + rr * Math.sin(a); i ? c.lineTo(x, y) : c.moveTo(x, y); }
    c.closePath(); c.strokeStyle = this.frame; c.lineWidth = this.w(1); c.stroke();
  }
}

/** Petite image d'aperçu (galerie, création de carnet). */
export function previewCanvas(paper, color, template, pageW, pageH, width) {
  const s = width / pageW, dpr = Math.min(devicePixelRatio || 1, 2);
  const c = document.createElement("canvas");
  c.width = Math.round(width * dpr); c.height = Math.round(pageH * s * dpr);
  c.style.width = width + "px"; c.style.height = pageH * s + "px";
  const ctx = c.getContext("2d");
  ctx.scale(s * dpr, s * dpr);
  drawPaper(ctx, template ? "blank" : paper, color, pageW, pageH, s);
  drawTemplate(ctx, template, color, pageW, pageH, s);
  return c;
}
