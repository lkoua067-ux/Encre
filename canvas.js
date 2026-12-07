// Zone d'écriture : page affichée avec zoom (pincer à deux doigts) et défilement libre,
// écriture au Pencil, gomme, lasso, déplacer / redimensionner, formes.
// Le Pencil écrit ; le doigt fait défiler (ou écrit, si « écrire au doigt » est activé) ; deux doigts zooment.
import { S, V, prefs, page, record, snapshot, hooks } from "./edstate.js";
import { drawBackground, drawStrokes, drawPen, drawHighlighter, hits, strokeBounds, transformStroke } from "./ink.js";
import * as EL from "./elements.js";
import { el } from "./ui.js";

const PADT = 76, PADB = 110, SIDE = 24, ZMIN = 0.5, ZMAX = 5;
let vp, bg, ink, live, ui, layer, bgx, inkx, livex, uix;
let raf = 0, wantFull = false, fullTimer = 0, inertiaRaf = 0;
const touches = new Map(); // doigts posés : id -> {x, y}
let action = null;          // geste en cours (un seul pointeur)
let pinch = null;
let preview = null;         // traits affichés à la place de ceux de la page (aperçu d'un déplacement)
let selBounds = null;       // rectangle de la sélection de traits (repère de la page)
let path = null;            // lasso / cadre / forme en cours : { mode, pts }
// Pencil posé (même dans un texte en cours de saisie) : la main posée sur l'écran ne doit rien faire.
let penDown = 0, penUp = 0;
const penRecent = () => (penDown && performance.now() - penDown < 15000) || performance.now() - penUp < 600;

// ---------- Mise en place ----------

export function initCanvas(stage) {
  bg = el("canvas", { class: "vp-c" }); ink = el("canvas", { class: "vp-c vp-ink" });
  live = el("canvas", { class: "vp-c vp-live" }); ui = el("canvas", { class: "vp-c vp-ui" });
  layer = el("div", { class: "el-layer" });
  vp = el("div", { id: "viewport", class: "viewport" }, bg, layer, ink, live, ui);
  stage.prepend(vp);
  [bgx, inkx, livex, uix] = [bg, ink, live, ui].map((c) => c.getContext("2d"));
  EL.initElements(layer);

  vp.addEventListener("pointerdown", (e) => { if (e.pointerType === "pen") penDown = performance.now(); }, true);
  const penEnd = (e) => { if (e.pointerType === "pen") { penDown = 0; penUp = performance.now(); } };
  vp.addEventListener("pointerup", penEnd, true);
  vp.addEventListener("pointercancel", penEnd, true);
  // Safari fait parfois défiler la zone pour montrer le curseur d'un texte : on la remet en place.
  vp.addEventListener("scroll", () => { vp.scrollTop = 0; vp.scrollLeft = 0; });
  window.addEventListener("scroll", () => { if (scrollX || scrollY) scrollTo(0, 0); });
  vp.addEventListener("pointerdown", down);
  vp.addEventListener("pointermove", move);
  vp.addEventListener("pointerup", (e) => up(e, false));
  vp.addEventListener("pointercancel", (e) => up(e, true));
  vp.addEventListener("wheel", wheel, { passive: false });
  // Le Pencil ne sélectionne pas de texte et ne fait rien défiler (sauf dans un texte en cours de saisie).
  vp.addEventListener("touchstart", (e) => { if (!EL.isEditableTarget(e.target) && [...e.touches].some((t) => t.touchType === "stylus")) e.preventDefault(); }, { passive: false });
  vp.addEventListener("touchmove", (e) => { if (!EL.isEditableTarget(e.target)) e.preventDefault(); }, { passive: false });
  // Pincer avec le trackpad du Mac (Safari) ; sur iPad le pincement passe par les doigts ci-dessous.
  let g0 = 1;
  vp.addEventListener("gesturestart", (e) => { e.preventDefault(); g0 = 1; });
  vp.addEventListener("gesturechange", (e) => {
    e.preventDefault();
    if (touches.size) return;
    const r = vp.getBoundingClientRect();
    zoomAt(V.z * e.scale / g0, e.clientX - r.left, e.clientY - r.top); g0 = e.scale; requestRender(true);
  });
  vp.addEventListener("gestureend", (e) => e.preventDefault());
  new ResizeObserver(() => resize()).observe(vp);
}

function resize() {
  const r = vp.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const first = !V.w;
  V.w = r.width; V.h = r.height; V.dpr = Math.min(devicePixelRatio || 1, 2);
  for (const c of [bg, ink, live, ui]) {
    c.width = Math.round(V.w * V.dpr); c.height = Math.round(V.h * V.dpr);
    c.style.width = V.w + "px"; c.style.height = V.h + "px";
  }
  computeFit();
  if (first) fitWidth(); else { V.k = V.fit * V.z; clamp(); }
  render(false);
}

function computeFit() { V.fit = Math.min(V.w - 2 * SIDE, 1100) / S.W; }

/** Page entière à la largeur de l'écran, en haut. */
export function fitWidth() {
  if (!V.w) return;
  computeFit();
  V.z = 1; V.k = V.fit; V.tx = (V.w - S.W * V.k) / 2; V.ty = PADT;
  clamp(); requestRender(false);
}

/** Nouvelle page affichée : même zoom, haut de la page. */
export function resetView() {
  clearSelection(false);
  preview = null; path = null;
  if (!V.w) return;
  computeFit(); V.k = V.fit * V.z; V.ty = PADT; clamp();
  EL.rebuild();
  requestRender(false);
}

function clamp() {
  const pw = S.W * V.k, ph = S.H * V.k;
  if (pw <= V.w - 2 * SIDE) V.tx = (V.w - pw) / 2; else V.tx = Math.min(SIDE, Math.max(V.w - SIDE - pw, V.tx));
  if (ph <= V.h - PADT - PADB) V.ty = PADT; else V.ty = Math.min(PADT, Math.max(V.h - PADB - ph, V.ty));
}

function zoomAt(z, sx, sy) {
  z = Math.min(ZMAX, Math.max(ZMIN, z));
  const px = (sx - V.tx) / V.k, py = (sy - V.ty) / V.k;
  V.z = z; V.k = V.fit * z;
  V.tx = sx - px * V.k; V.ty = sy - py * V.k;
  clamp();
}

export const toPage = (x, y) => [(x - V.tx) / V.k, (y - V.ty) / V.k];
export function visibleCenter() {
  const [x, y] = toPage(V.w / 2, V.h / 2);
  return [Math.min(Math.max(x, 0), S.W), Math.min(Math.max(y, 0), S.H)];
}

// ---------- Dessin ----------

/** Redessine au prochain affichage. `fast` : version allégée pendant un geste, puis version complète. */
export function requestRender(fast = false) {
  if (!fast) wantFull = true;
  clearTimeout(fullTimer);
  if (fast) fullTimer = setTimeout(() => requestRender(false), 160);
  if (!raf) raf = requestAnimationFrame(() => { raf = 0; const f = !wantFull; wantFull = false; render(f); });
}
hooks.render = () => requestRender(false);

function viewTransform(ctx) { ctx.setTransform(V.dpr * V.k, 0, 0, V.dpr * V.k, V.dpr * V.tx, V.dpr * V.ty); }
function clearCtx(ctx) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height); }

function render(fast) {
  const p = page();
  if (!p || !V.w) return;
  const pw = S.W * V.k, ph = S.H * V.k;
  // fond : ombre de la feuille, papier, template
  clearCtx(bgx);
  bgx.setTransform(V.dpr, 0, 0, V.dpr, 0, 0);
  bgx.save(); bgx.shadowColor = "rgba(0,0,0,.28)"; bgx.shadowBlur = 22; bgx.shadowOffsetY = 8; bgx.fillStyle = "#fff";
  bgx.fillRect(V.tx, V.ty, pw, ph); bgx.restore();
  viewTransform(bgx);
  bgx.save(); bgx.beginPath(); bgx.rect(0, 0, S.W, S.H); bgx.clip();
  drawBackground(bgx, p, S.W, S.H, V.k);
  bgx.restore();
  // encre
  renderInk(fast);
  // textes et images (HTML, toujours nets)
  layer.style.transform = `translate(${V.tx}px, ${V.ty}px) scale(${V.k})`;
  layer.style.setProperty("--k", V.k);
  renderUI();
}

function renderInk(fast = false) {
  clearCtx(inkx);
  viewTransform(inkx);
  inkx.save(); inkx.beginPath(); inkx.rect(0, 0, S.W, S.H); inkx.clip();
  drawStrokes(inkx, preview || page().strokes, fast);
  inkx.restore();
}

/** Cadre de sélection, lasso en cours. */
function renderUI() {
  clearCtx(uix);
  uix.setTransform(V.dpr, 0, 0, V.dpr, 0, 0);
  const red = "#D7263D";
  if (path && (path.mode === "loop" || path.mode === "rect") && path.pts.length) {
    uix.save(); uix.strokeStyle = red; uix.lineWidth = 1.5; uix.setLineDash([5, 4]); uix.fillStyle = "rgba(215,38,61,.06)";
    uix.beginPath();
    if (path.mode === "rect") {
      const [a, b] = [path.pts[0], path.pts[path.pts.length - 1]];
      const [x0, y0] = scr(a[0], a[1]), [x1, y1] = scr(b[0], b[1]);
      uix.rect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
    } else path.pts.forEach(([x, y], i) => { const [sx, sy] = scr(x, y); i ? uix.lineTo(sx, sy) : uix.moveTo(sx, sy); });
    uix.fill(); uix.stroke(); uix.restore();
  }
  if (selBounds) {
    const r = selRectScreen();
    uix.save();
    uix.fillStyle = "rgba(215,38,61,.06)"; uix.fillRect(r.x, r.y, r.w, r.h);
    uix.strokeStyle = red; uix.lineWidth = 1.5; uix.setLineDash([6, 4]); uix.strokeRect(r.x, r.y, r.w, r.h);
    uix.setLineDash([]); uix.beginPath(); uix.arc(r.x + r.w, r.y + r.h, 9, 0, Math.PI * 2);
    uix.fillStyle = red; uix.fill(); uix.lineWidth = 2; uix.strokeStyle = "#fff"; uix.stroke();
    uix.restore();
  }
}

const scr = (x, y) => [V.tx + x * V.k, V.ty + y * V.k];
function selRectScreen() {
  const [x, y] = scr(selBounds.x, selBounds.y);
  return { x: x - 6, y: y - 6, w: selBounds.w * V.k + 12, h: selBounds.h * V.k + 12 };
}

// ---------- Gestes ----------

const local = (e) => { const r = vp.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
const penBusy = () => action && action.type !== "touch";

function down(e) {
  if (EL.isEditableTarget(e.target)) return; // saisie dans un texte : comportement normal de l'iPad
  const pt = local(e);
  if (e.pointerType === "touch") {
    touches.set(e.pointerId, pt);
    if (penBusy() || penRecent()) return; // la paume pendant que le Pencil écrit
    stopInertia();
    if (touches.size === 2) { cancelAction(); startPinch(); return; }
    if (touches.size > 2) return;
  } else {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    cancelTouch();
  }
  e.preventDefault();
  try { vp.setPointerCapture(e.pointerId); } catch {}
  action = begin(e, pt);
  if (action) { action.id = e.pointerId; action.type = e.pointerType; }
}

function move(e) {
  if (e.pointerType === "touch" && touches.has(e.pointerId)) {
    touches.set(e.pointerId, local(e));
    if (pinch) { updatePinch(); return; }
  }
  if (!action || e.pointerId !== action.id) return;
  e.preventDefault();
  action.move?.(e, local(e));
}

function up(e, cancelled) {
  if (e.pointerType === "touch") {
    touches.delete(e.pointerId);
    if (pinch) {
      if (touches.size < 2) { pinch = null; requestRender(false); }
      if (touches.size === 1) { // un doigt reste : il continue à faire défiler
        const [id, pt] = [...touches.entries()][0];
        action = panAction(pt, true); action.id = id; action.type = "touch";
      }
      return;
    }
  }
  if (!action || e.pointerId !== action.id) return;
  const a = action; action = null;
  a.up?.(e, local(e), cancelled);
}

function cancelAction() { if (action) { const a = action; action = null; a.up?.(null, null, true); } }
function cancelTouch() { pinch = null; if (action?.type === "touch") cancelAction(); }

function wheel(e) {
  e.preventDefault();
  stopInertia();
  const [x, y] = local(e);
  if (e.ctrlKey) zoomAt(V.z * Math.exp(-e.deltaY * 0.01), x, y);
  else { V.tx -= e.deltaX; V.ty -= e.deltaY; clamp(); }
  requestRender(true);
}

// Deux doigts : zoom et défilement en même temps.
function startPinch() {
  const [a, b] = [...touches.values()];
  pinch = { d0: Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, c0: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], z0: V.z, k0: V.k, tx0: V.tx, ty0: V.ty };
}
function updatePinch() {
  const [a, b] = [...touches.values()];
  if (!a || !b) return;
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]), c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const px = (pinch.c0[0] - pinch.tx0) / pinch.k0, py = (pinch.c0[1] - pinch.ty0) / pinch.k0;
  V.z = Math.min(ZMAX, Math.max(ZMIN, pinch.z0 * d / pinch.d0)); V.k = V.fit * V.z;
  V.tx = c[0] - px * V.k; V.ty = c[1] - py * V.k;
  clamp(); requestRender(true);
}

// Un doigt : défilement, avec élan.
function panAction(pt, inertia) {
  let last = pt, hist = [[performance.now(), pt]];
  return {
    move(e, p) {
      V.tx += p[0] - last[0]; V.ty += p[1] - last[1]; last = p;
      hist.push([performance.now(), p]); if (hist.length > 6) hist.shift();
      clamp(); requestRender(true);
    },
    up(e, p, cancelled) {
      if (cancelled || !inertia) return;
      const [t0, p0] = hist[0], [t1, p1] = hist[hist.length - 1], dt = t1 - t0;
      if (dt <= 0 || performance.now() - t1 > 80) return;
      let vx = (p1[0] - p0[0]) / dt * 16, vy = (p1[1] - p0[1]) / dt * 16;
      const step = () => {
        vx *= 0.94; vy *= 0.94;
        if (Math.hypot(vx, vy) < 0.4) { inertiaRaf = 0; requestRender(false); return; }
        V.tx += vx; V.ty += vy; clamp(); requestRender(true);
        inertiaRaf = requestAnimationFrame(step);
      };
      inertiaRaf = requestAnimationFrame(step);
    },
  };
}
function stopInertia() { if (inertiaRaf) { cancelAnimationFrame(inertiaRaf); inertiaRaf = 0; } }

/** Doigt dans les outils de sélection et de texte : il fait défiler ; seul un toucher bref et franc agit
 *  (jamais la paume posée pour écrire). Pour déplacer ou agrandir, on utilise le Pencil. */
function fingerTap(pt, onTap) {
  const t0 = performance.now();
  let pan = null, alone = true;
  return {
    move(e, p) {
      if (touches.size > 1) alone = false;
      if (pan) return pan.move(e, p);
      if (Math.hypot(p[0] - pt[0], p[1] - pt[1]) > 8) { pan = panAction(pt, true); pan.move(e, p); }
    },
    up(e, p, cancelled) {
      if (pan) return pan.up(e, p, cancelled);
      if (!cancelled && alone && touches.size === 0 && performance.now() - t0 < 350 && !penRecent()) onTap();
    },
  };
}

/** Toucher sans glisser = action ; avec le doigt, glisser fait défiler. */
function tapOrPan(pt, isTouch, onTap) {
  let pan = null;
  return {
    move(e, p) {
      if (pan) return pan.move(e, p);
      if (isTouch && Math.hypot(p[0] - pt[0], p[1] - pt[1]) > 8) { pan = panAction(pt, true); pan.move(e, p); }
    },
    up(e, p, cancelled) {
      if (pan) return pan.up(e, p, cancelled);
      if (!cancelled && Math.hypot(p[0] - pt[0], p[1] - pt[1]) <= 8) onTap();
    },
  };
}

function begin(e, pt) {
  const isTouch = e.pointerType === "touch";
  const writes = !isTouch || S.finger;
  const P = toPage(pt[0], pt[1]);
  const t = prefs.tool;
  const fingerOnly = isTouch && !S.finger;
  if (t === "text") {
    if (fingerOnly) return fingerTap(pt, () => EL.fingerTap(e.target, P));
    const h = EL.down(e, P);
    if (h) return h;
    return tapOrPan(pt, isTouch, () => EL.tapEmpty(P));
  }
  if (t === "lasso" || t === "transform") {
    if (fingerOnly) return fingerTap(pt, () => { if (S.sel && !onSelection(pt)) clearSelection(); });
    const h = selectionGesture(pt, P);
    if (h) return h;
    if (S.sel) clearSelection();
    return writes ? selectGesture(t === "lasso" ? "loop" : "rect", P) : panAction(pt, true);
  }
  if (!writes) return panAction(pt, true);
  if (t === "shape") return shapeGesture(P);
  if (t === "eraser") return eraseGesture(e);
  return inkGesture(e);
}

// ---------- Écriture ----------

function pagePoints(e) {
  const list = e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e];
  const r = vp.getBoundingClientRect();
  return list.map((ev) => [(ev.clientX - r.left - V.tx) / V.k, (ev.clientY - r.top - V.ty) / V.k, ev.pointerType === "pen" ? (ev.pressure || 0.5) : 0.5]);
}

function inkGesture(e) {
  const t = prefs.tool;
  const stroke = { t, c: "#" + (t === "hl" ? prefs.hl : prefs.ink), w: prefs.widths[t], p: [] };
  const before = snapshot(page());
  let drawn = 0;
  clearCtx(livex); viewTransform(livex);
  const add = (ev) => {
    const p = stroke.p;
    for (const [x, y, pr] of pagePoints(ev)) {
      const n = p.length;
      if (n && Math.hypot(p[n - 3] - x, p[n - 2] - y) < 0.7 / Math.max(V.z, 1)) continue;
      p.push(Math.round(x * 10) / 10, Math.round(y * 10) / 10, Math.round(pr * 100) / 100);
    }
    const count = p.length / 3;
    if (!count) return;
    if (t === "hl") { clearCtx(livex); viewTransform(livex); drawHighlighter(livex, stroke); }
    else if (count > drawn) { drawPen(livex, stroke, Math.max(0, drawn - 1)); drawn = count; }
  };
  add(e);
  return {
    move(ev) { add(ev); },
    up(ev, p, cancelled) {
      if (ev && !cancelled) add(ev);
      clearCtx(livex);
      if (cancelled || !stroke.p.length) return;
      const pg = page();
      pg.strokes = [...pg.strokes, stroke];
      if (t === "hl") renderInk(); else { viewTransform(inkx); inkx.save(); inkx.beginPath(); inkx.rect(0, 0, S.W, S.H); inkx.clip(); drawPen(inkx, stroke); inkx.restore(); }
      record(pg, before);
    },
  };
}

function eraseGesture(e) {
  const pg = page(), before = snapshot(pg);
  let changed = false;
  const run = (ev) => {
    let any = false;
    for (const [x, y] of pagePoints(ev)) {
      if (prefs.pixelEraser) {
        const r = prefs.widths.eraser / 2, out = [];
        for (const s of pg.strokes) {
          if (!hits(s, x, y, r)) { out.push(s); continue; }
          any = true;
          // coupe le trait : les points sous la gomme disparaissent
          let piece = [];
          const pts = s.p, rr = r + s.w / 2;
          for (let i = 0; i < pts.length; i += 3) {
            if (Math.hypot(pts[i] - x, pts[i + 1] - y) < rr) { if (piece.length > 3) out.push({ ...s, p: piece }); piece = []; }
            else piece.push(pts[i], pts[i + 1], pts[i + 2]);
          }
          if (piece.length > 3) out.push({ ...s, p: piece });
        }
        if (any) pg.strokes = out;
      } else {
        const keep = pg.strokes.filter((s) => !hits(s, x, y, 8 / Math.max(V.z, 0.5)));
        if (keep.length !== pg.strokes.length) { pg.strokes = keep; any = true; }
      }
    }
    if (any) { changed = true; requestRender(false); }
  };
  run(e);
  return { move(ev) { run(ev); }, up() { if (changed) record(pg, before); } };
}

// ---------- Formes ----------

function shapeLines(kind, a, b) {
  const [ax, ay] = a, [bx, by] = b;
  if (kind === "line") return [[a, b]];
  if (kind === "arrow") {
    const ang = Math.atan2(by - ay, bx - ax), len = Math.hypot(bx - ax, by - ay), head = Math.min(Math.max(len * 0.25, 12), 40);
    const l = [bx - head * Math.cos(ang - Math.PI / 7), by - head * Math.sin(ang - Math.PI / 7)];
    const r = [bx - head * Math.cos(ang + Math.PI / 7), by - head * Math.sin(ang + Math.PI / 7)];
    return [[a, b], [l, b, r]];
  }
  const x0 = Math.min(ax, bx), y0 = Math.min(ay, by), x1 = Math.max(ax, bx), y1 = Math.max(ay, by);
  if (kind === "rect") return [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]];
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = (x1 - x0) / 2, ry = (y1 - y0) / 2;
  return [Array.from({ length: 97 }, (_, i) => { const t = i / 96 * Math.PI * 2; return [cx + rx * Math.cos(t), cy + ry * Math.sin(t)]; })];
}

function densify(line, step) {
  const out = [line[0]];
  for (let i = 1; i < line.length; i++) {
    const [px, py] = line[i - 1], [qx, qy] = line[i], n = Math.max(1, Math.floor(Math.hypot(qx - px, qy - py) / step));
    for (let j = 1; j <= n; j++) out.push([px + (qx - px) * j / n, py + (qy - py) * j / n]);
  }
  return out;
}

function shapeGesture(P) {
  const a = P; let b = P;
  const color = "#" + prefs.ink, w = prefs.widths.shape;
  const strokesFor = () => shapeLines(prefs.shape, a, b).map((line) => ({ t: "mono", c: color, w, p: densify(line, 3).flatMap(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10, 0.5]) }));
  return {
    move(e, p) {
      b = toPage(p[0], p[1]);
      clearCtx(livex); viewTransform(livex);
      for (const s of strokesFor()) drawPen(livex, s);
    },
    up(e, p, cancelled) {
      clearCtx(livex);
      if (cancelled || Math.hypot(b[0] - a[0], b[1] - a[1]) * V.k <= 4) return;
      const pg = page(), before = snapshot(pg);
      pg.strokes = [...pg.strokes, ...strokesFor()];
      renderInk();
      record(pg, before);
    },
  };
}

// ---------- Lasso, déplacer et redimensionner ----------

function boundsOf(idx, strokes) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const i of idx) { const b = strokeBounds(strokes[i]); x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); }
  return idx.length ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

function setStrokeSelection(idx) {
  S.sel = idx.length ? { kind: "strokes", idx } : null;
  selBounds = idx.length ? boundsOf(idx, page().strokes) : null;
  renderUI(); hooks.renderSelectionBar();
}

export function clearSelection(redraw = true) {
  if (S.sel?.kind === "el") EL.clearSel();
  const had = !!S.sel;
  S.sel = null; selBounds = null;
  if (redraw) renderUI();
  if (had) hooks.renderSelectionBar();
}

function inside(poly, x, y) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}

function selectGesture(mode, P) {
  path = { mode, pts: [P] };
  return {
    move(e, p) { const q = toPage(p[0], p[1]); const last = path.pts[path.pts.length - 1]; if (Math.hypot(q[0] - last[0], q[1] - last[1]) * V.k > 2) path.pts.push(q); renderUI(); },
    up(e, p, cancelled) {
      const pts = path.pts; path = null;
      if (cancelled || pts.length < 2) { renderUI(); return; }
      const strokes = page().strokes, idx = [];
      if (mode === "rect") {
        const [a, b] = [pts[0], pts[pts.length - 1]];
        const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
        if ((x1 - x0) * V.k < 4 && (y1 - y0) * V.k < 4) { renderUI(); return; }
        strokes.forEach((s, i) => { const r = strokeBounds(s), cx = r.x + r.w / 2, cy = r.y + r.h / 2; if (cx >= x0 && cx <= x1 && cy >= y0 && cy <= y1) idx.push(i); });
      } else {
        if (pts.length < 3) { renderUI(); return; }
        strokes.forEach((s, i) => {
          let n = 0, k = 0;
          for (let j = 0; j < s.p.length; j += 3) { n++; if (inside(pts, s.p[j], s.p[j + 1])) k++; }
          if (n && k / n >= 0.5) idx.push(i);
        });
      }
      setStrokeSelection(idx);
    },
  };
}

function onSelection(pt) {
  if (S.sel?.kind !== "strokes" || !selBounds) return false;
  const r = selRectScreen();
  return pt[0] >= r.x - 12 && pt[0] <= r.x + r.w + 12 && pt[1] >= r.y - 12 && pt[1] <= r.y + r.h + 12;
}

/** Geste sur une sélection existante : glisser (déplacer) ou poignée rouge (agrandir / réduire). */
function selectionGesture(pt, P) {
  if (S.sel?.kind !== "strokes" || !selBounds) return null;
  const r = selRectScreen();
  const onHandle = Math.hypot(pt[0] - (r.x + r.w), pt[1] - (r.y + r.h)) <= 26;
  const onSel = pt[0] >= r.x - 12 && pt[0] <= r.x + r.w + 12 && pt[1] >= r.y - 12 && pt[1] <= r.y + r.h + 12;
  if (!onHandle && !onSel) return null;
  const pg = page(), before = snapshot(pg), orig = pg.strokes, set = new Set(S.sel.idx), b0 = { ...selBounds };
  let f = null;
  const apply = (fx, fy, sc) => orig.map((s, i) => (set.has(i) ? transformStroke(s, fx, fy, sc) : s));
  return {
    move(e, p) {
      const q = toPage(p[0], p[1]);
      if (onHandle) {
        const s = Math.min(Math.max(Math.max((q[0] - b0.x) / Math.max(b0.w, 1), (q[1] - b0.y) / Math.max(b0.h, 1)), 0.1), 10);
        f = { fx: (x) => b0.x + (x - b0.x) * s, fy: (x, y) => b0.y + (y - b0.y) * s, sc: s };
        selBounds = { x: b0.x, y: b0.y, w: b0.w * s, h: b0.h * s };
      } else {
        const dx = q[0] - P[0], dy = q[1] - P[1];
        f = { fx: (x) => x + dx, fy: (x, y) => y + dy, sc: 1 };
        selBounds = { ...b0, x: b0.x + dx, y: b0.y + dy };
      }
      preview = apply(f.fx, f.fy, f.sc);
      renderInk(true); renderUI();
    },
    up(e, p, cancelled) {
      preview = null;
      if (cancelled || !f) { selBounds = b0; requestRender(false); return; }
      pg.strokes = apply(f.fx, f.fy, f.sc);
      record(pg, before);
      selBounds = boundsOf(S.sel.idx, pg.strokes);
      requestRender(false);
    },
  };
}

export function deleteStrokeSelection() {
  if (S.sel?.kind !== "strokes") return;
  const pg = page(), before = snapshot(pg), set = new Set(S.sel.idx);
  pg.strokes = pg.strokes.filter((s, i) => !set.has(i));
  clearSelection(); record(pg, before); requestRender(false);
}

export function duplicateStrokeSelection() {
  if (S.sel?.kind !== "strokes") return;
  const pg = page(), before = snapshot(pg);
  const copies = S.sel.idx.map((i) => transformStroke(pg.strokes[i], (x) => x + 24, (x, y) => y + 24, 1));
  const start = pg.strokes.length;
  pg.strokes = [...pg.strokes, ...copies];
  record(pg, before);
  setStrokeSelection(copies.map((_, j) => start + j));
  requestRender(false);
}

/** Après annuler / rétablir : la sélection de traits n'a plus de sens. */
export function afterUndo() { if (S.sel?.kind === "strokes") { S.sel = null; selBounds = null; hooks.renderSelectionBar(); } EL.rebuild(); requestRender(false); }
