// Dessin du papier et des traits. Coordonnées en « points page » (page A4 = 794 × 1123).
export const PAGE_W = 794;
export const PAGE_H = 1123;

export const PAPERS = [
  { id: "lined", name: "Ligné" },
  { id: "grid", name: "Quadrillé" },
  { id: "dots", name: "Pointillé" },
  { id: "blank", name: "Vierge" },
];

export function drawPaper(ctx, paper) {
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  const step = 32;
  if (paper === "lined") {
    ctx.strokeStyle = "#C9D6E8"; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let y = 128; y < PAGE_H - 40; y += step) { ctx.moveTo(0, y); ctx.lineTo(PAGE_W, y); }
    ctx.stroke();
    ctx.strokeStyle = "#F0A3AE";
    ctx.beginPath(); ctx.moveTo(96, 0); ctx.lineTo(96, PAGE_H); ctx.stroke();
  } else if (paper === "grid") {
    ctx.strokeStyle = "#DCE3EC"; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = step / 2; x < PAGE_W; x += step) { ctx.moveTo(x, 0); ctx.lineTo(x, PAGE_H); }
    for (let y = step / 2; y < PAGE_H; y += step) { ctx.moveTo(0, y); ctx.lineTo(PAGE_W, y); }
    ctx.stroke();
  } else if (paper === "dots") {
    ctx.fillStyle = "#BAC4D1";
    for (let x = step / 2; x < PAGE_W; x += step)
      for (let y = step / 2; y < PAGE_H; y += step) { ctx.beginPath(); ctx.arc(x, y, 1.4, 0, Math.PI * 2); ctx.fill(); }
  }
}

/** Épaisseur d'un point de stylo selon la pression. */
export const penWidth = (w, p) => w * (0.45 + p * 1.1);

/**
 * Trait de stylo : segments lissés (milieux + courbes), épaisseur variable.
 * `pts` est une liste plate [x, y, pression, x, y, pression, …]. `from` permet de ne dessiner que la fin.
 */
export function drawPen(ctx, s, from = 0) {
  const p = s.p, n = p.length / 3;
  ctx.strokeStyle = s.c; ctx.fillStyle = s.c;
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  if (n === 1) {
    ctx.beginPath(); ctx.arc(p[0], p[1], penWidth(s.w, p[2]) / 2, 0, Math.PI * 2); ctx.fill();
    return;
  }
  const start = Math.max(1, from);
  for (let i = start; i < n; i++) {
    const x0 = p[(i - 1) * 3], y0 = p[(i - 1) * 3 + 1];
    const x1 = p[i * 3], y1 = p[i * 3 + 1];
    // départ au milieu du segment précédent, courbe jusqu'au milieu du suivant
    const mx0 = i > 1 ? (p[(i - 2) * 3] + x0) / 2 : x0, my0 = i > 1 ? (p[(i - 2) * 3 + 1] + y0) / 2 : y0;
    const mx1 = (x0 + x1) / 2, my1 = (y0 + y1) / 2;
    ctx.lineWidth = penWidth(s.w, (p[(i - 1) * 3 + 2] + p[i * 3 + 2]) / 2);
    ctx.beginPath(); ctx.moveTo(mx0, my0); ctx.quadraticCurveTo(x0, y0, mx1, my1); ctx.stroke();
    if (i === n - 1) { ctx.beginPath(); ctx.moveTo(mx1, my1); ctx.lineTo(x1, y1); ctx.stroke(); }
  }
}

/** Surligneur : un seul tracé d'épaisseur fixe, transparent, sans surcharge aux jointures. */
export function drawHighlighter(ctx, s) {
  const p = s.p, n = p.length / 3;
  ctx.save();
  ctx.globalAlpha = 0.38;
  ctx.globalCompositeOperation = "multiply";
  ctx.strokeStyle = s.c; ctx.lineWidth = s.w; ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.beginPath(); ctx.moveTo(p[0], p[1]);
  if (n === 1) ctx.lineTo(p[0] + 0.1, p[1]);
  for (let i = 1; i < n; i++) ctx.lineTo(p[i * 3], p[i * 3 + 1]);
  ctx.stroke();
  ctx.restore();
}

export function drawStroke(ctx, s) {
  if (s.t === "hl") drawHighlighter(ctx, s); else drawPen(ctx, s);
}

export function drawPage(ctx, page, paper) {
  drawPaper(ctx, paper);
  // le surligneur passe sous l'encre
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
