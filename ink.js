// Traits d'encre : stylo (pression), stylo plume (épaisseur selon le sens), stylo fin, surligneur.
// Un trait : { t: "pen" | "fountain" | "fine" | "hl", c: "#hex", w, p: [x, y, pression, …] }.
import { drawPaper, drawTemplate } from "./paper.js";

function width(s, i, j) {
  const p = s.p;
  const pr = (p[i * 3 + 2] + p[j * 3 + 2]) / 2;
  if (s.t === "fine") return s.w * (0.8 + pr * 0.4);
  if (s.t === "fountain") {
    // plume taillée à 45° : fine dans un sens, large dans l'autre
    const a = Math.atan2(p[j * 3 + 1] - p[i * 3 + 1], p[j * 3] - p[i * 3]);
    return s.w * (0.25 + 1.05 * Math.abs(Math.sin(a - Math.PI / 4))) * (0.6 + pr * 0.7);
  }
  return s.w * (0.45 + pr * 1.1);
}

/** Stylos : segments lissés, épaisseur variable. `from` : ne redessiner que la fin (écriture en direct). */
export function drawPen(ctx, s, from = 0) {
  const p = s.p, n = p.length / 3;
  ctx.strokeStyle = s.c; ctx.fillStyle = s.c;
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  if (n === 1) { ctx.beginPath(); ctx.arc(p[0], p[1], width(s, 0, 0) / 2, 0, Math.PI * 2); ctx.fill(); return; }
  for (let i = Math.max(1, from); i < n; i++) {
    const x0 = p[(i - 1) * 3], y0 = p[(i - 1) * 3 + 1], x1 = p[i * 3], y1 = p[i * 3 + 1];
    const mx0 = i > 1 ? (p[(i - 2) * 3] + x0) / 2 : x0, my0 = i > 1 ? (p[(i - 2) * 3 + 1] + y0) / 2 : y0;
    const mx1 = (x0 + x1) / 2, my1 = (y0 + y1) / 2;
    ctx.lineWidth = width(s, i - 1, i);
    ctx.beginPath(); ctx.moveTo(mx0, my0); ctx.quadraticCurveTo(x0, y0, mx1, my1); ctx.stroke();
    if (i === n - 1) { ctx.beginPath(); ctx.moveTo(mx1, my1); ctx.lineTo(x1, y1); ctx.stroke(); }
  }
}

/** Surligneur : un seul tracé transparent (pas de surcharge aux jointures). */
export function drawHighlighter(ctx, s) {
  const p = s.p, n = p.length / 3;
  ctx.save();
  ctx.globalAlpha = 0.4;
  ctx.globalCompositeOperation = "multiply";
  ctx.strokeStyle = s.c; ctx.lineWidth = s.w; ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.beginPath(); ctx.moveTo(p[0], p[1]);
  if (n === 1) ctx.lineTo(p[0] + 0.1, p[1]);
  for (let i = 1; i < n; i++) ctx.lineTo(p[i * 3], p[i * 3 + 1]);
  ctx.stroke();
  ctx.restore();
}

export function drawStroke(ctx, s) { if (s.t === "hl") drawHighlighter(ctx, s); else drawPen(ctx, s); }

/** Page complète : papier, template, surligneur (sous l'encre), encre. */
export function drawPage(ctx, page, W, H, renderScale = 1) {
  drawPaper(ctx, page.paper, page.paperColor, W, H, renderScale);
  drawTemplate(ctx, page.template, page.paperColor, W, H, renderScale);
  for (const s of page.strokes) if (s.t === "hl") drawHighlighter(ctx, s);
  for (const s of page.strokes) if (s.t !== "hl") drawPen(ctx, s);
}

/** Le trait passe-t-il à moins de `r` du point (x, y) ? */
export function hits(s, x, y, r) {
  const p = s.p, n = p.length / 3, rr = r + (s.t === "hl" ? s.w / 2 : s.w);
  for (let i = 0; i < n; i++) {
    const ax = p[i * 3], ay = p[i * 3 + 1];
    if (i === 0 ? Math.hypot(ax - x, ay - y) < rr : segDist(p[(i - 1) * 3], p[(i - 1) * 3 + 1], ax, ay, x, y) < rr) return true;
  }
  return false;
}

function segDist(ax, ay, bx, by, x, y) {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l)) : 0;
  return Math.hypot(ax + t * dx - x, ay + t * dy - y);
}
