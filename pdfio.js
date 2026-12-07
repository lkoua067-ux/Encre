// PDF : importer un PDF entier (une page de carnet par page du PDF, on peut écrire dessus),
// et exporter un carnet en PDF (papier, templates, pages PDF, textes, images et encre).
import { putAsset, withImages, pageAssetIds } from "./assets.js";
import { drawPage } from "./ink.js";
import { pageSizePoints, MM } from "./store.js";
import { el, icon, openSheet } from "./ui.js";

// Lecteur de PDF (pdf.js, Mozilla) : chargé seulement au moment d'importer un PDF.
const PDFJS = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/";
let pdfjsReady = null;
function loadPdfJs() {
  pdfjsReady ??= (async () => {
    if (!window.pdfjsLib) {
      await new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = PDFJS + "pdf.min.js"; s.crossOrigin = "anonymous";
        s.onload = resolve; s.onerror = () => reject(new Error("net"));
        document.head.append(s);
      });
    }
    // Le « worker » doit venir du même site : on le recopie dans un Blob.
    const code = await (await fetch(PDFJS + "pdf.worker.min.js")).text();
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
    return window.pdfjsLib;
  })().catch((e) => { pdfjsReady = null; throw e; });
  return pdfjsReady;
}

export class PdfError extends Error {}

/**
 * Lit un PDF et range chaque page comme image nette (2,5 × la taille de la page).
 * Renvoie { pages: [{ image, wMM, hMM }] }.
 */
export async function importPdf(file, onProgress = () => {}) {
  let lib;
  try { lib = await loadPdfJs(); } catch { throw new PdfError("Le lecteur de PDF n'a pas pu être chargé. Vérifie la connexion internet (elle n'est nécessaire que pour importer un PDF), puis réessaie."); }
  let doc;
  try { doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise; }
  catch (e) {
    throw new PdfError(e?.name === "PasswordException" ? "Ce PDF est protégé par un mot de passe : il ne peut pas être importé." : "Ce PDF ne peut pas être lu (fichier abîmé ou protégé par un mot de passe).");
  }
  const pages = [];
  try {
    for (let i = 1; i <= doc.numPages; i++) {
      const pg = await doc.getPage(i);
      const vp1 = pg.getViewport({ scale: 1 }); // points PDF (72 par pouce)
      const scale = Math.min(2.2 * 96 / 72, 2000 / Math.max(vp1.width, vp1.height));
      const vp = pg.getViewport({ scale });
      const c = document.createElement("canvas");
      c.width = Math.round(vp.width); c.height = Math.round(vp.height);
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
      await pg.render({ canvasContext: ctx, viewport: vp }).promise;
      const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.86));
      // petite image pour la colonne des pages
      const t = document.createElement("canvas"), tw = 240;
      t.width = tw; t.height = Math.max(1, Math.round(c.height * tw / c.width));
      t.getContext("2d").drawImage(c, 0, 0, t.width, t.height);
      const tblob = await new Promise((r) => t.toBlob(r, "image/jpeg", 0.8));
      c.width = c.height = 0; t.width = t.height = 0;
      pg.cleanup();
      if (!blob) throw new PdfError("Ce PDF est trop lourd pour être importé sur cet appareil.");
      pages.push({ image: await putAsset(blob, "pdf"), thumb: tblob ? await putAsset(tblob, "thumb") : null, wMM: vp1.width / 72 * 25.4, hMM: vp1.height / 72 * 25.4 });
      onProgress(i / doc.numPages);
    }
  } finally { doc.destroy(); }
  if (!pages.length) throw new PdfError("Ce PDF ne contient aucune page.");
  return { pages };
}

// ---------- Export ----------

const enc = new TextEncoder();

/** Texte PDF (UTF-16, pour les accents). */
function pdfString(s) {
  let hex = "FEFF";
  for (const ch of s) {
    const c = ch.codePointAt(0);
    if (c > 0xffff) { const v = c - 0x10000; hex += ((0xd800 + (v >> 10)).toString(16) + (0xdc00 + (v & 0x3ff)).toString(16)).toUpperCase().padStart(8, "0"); }
    else hex += c.toString(16).toUpperCase().padStart(4, "0");
  }
  return "<" + hex + ">";
}

/** Assemble un PDF dont chaque page est une image JPEG. */
function buildPdf(title, pages) {
  const parts = [], offsets = [];
  let size = 0;
  const push = (x) => { const b = typeof x === "string" ? enc.encode(x) : x; parts.push(b); size += b.length; };
  const obj = (n, body) => { offsets[n] = size; push(`${n} 0 obj\n`); body(); push("\nendobj\n"); };
  push("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  const n = pages.length, kids = pages.map((_, i) => `${4 + i * 3} 0 R`).join(" ");
  obj(1, () => push("<< /Type /Catalog /Pages 2 0 R >>"));
  obj(2, () => push(`<< /Type /Pages /Kids [${kids}] /Count ${n} >>`));
  obj(3, () => push(`<< /Title ${pdfString(title)} /Creator ${pdfString("Encre")} /Producer ${pdfString("Encre")} >>`));
  pages.forEach((p, i) => {
    const pageN = 4 + i * 3, contN = pageN + 1, imgN = pageN + 2;
    const w = p.wPt.toFixed(2), h = p.hPt.toFixed(2);
    obj(pageN, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im0 ${imgN} 0 R >> >> /Contents ${contN} 0 R >>`));
    const content = `q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`;
    obj(contN, () => { push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`); });
    obj(imgN, () => {
      push(`<< /Type /XObject /Subtype /Image /Width ${p.px} /Height ${p.py} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`);
      push(p.jpeg); push("\nendstream");
    });
  });
  const xref = size, count = 4 + n * 3;
  let x = `xref\n0 ${count}\n0000000000 65535 f \n`;
  for (let i = 1; i < count; i++) x += String(offsets[i]).padStart(10, "0") + " 00000 n \n";
  push(x + `trailer\n<< /Size ${count} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: "application/pdf" });
}

/** Exporte un carnet : renvoie un fichier PDF. */
export async function exportPdf(nb, pages, onProgress = () => {}) {
  const pt = pageSizePoints(nb.pageSize);
  const scale = Math.min(2.5, 2800 / Math.max(pt.w, pt.h));
  const out = [];
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    const c = document.createElement("canvas");
    c.width = Math.round(pt.w * scale); c.height = Math.round(pt.h * scale);
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
    ctx.scale(c.width / pt.w, c.height / pt.h);
    await withImages(pageAssetIds(p).filter((id) => id !== p.template?.thumb), () => drawPage(ctx, p, pt.w, pt.h, scale));
    const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.9));
    out.push({ jpeg: new Uint8Array(await blob.arrayBuffer()), px: c.width, py: c.height, wPt: pt.w * 0.75, hPt: pt.h * 0.75 });
    c.width = c.height = 0;
    onProgress((i + 1) / pages.length);
    await new Promise((r) => setTimeout(r));
  }
  return new File([buildPdf(nb.title, out)], safeName(nb.title) + ".pdf", { type: "application/pdf" });
}

export function safeName(title) {
  const s = (title || "").replace(/[\/\\:?%*|"<>]/g, "-").trim();
  return s || "Carnet";
}

/** Taille d'un carnet créé depuis un PDF : celle de sa 1re page (bornée comme sur l'iPad). */
export function pdfPageSize(first) {
  const clampMM = (v) => Math.min(Math.max(v, 50), 600);
  return { format: "custom", w: Math.round(clampMM(first.wMM) * 10) / 10, h: Math.round(clampMM(first.hMM) * 10) / 10, landscape: false };
}
export { MM };

/** Fenêtre d'export : progression, puis partage (Fichiers, AirDrop, Mail, impression…). */
export async function exportSheet(nb, pages) {
  const ic = el("div", { class: "export-icon" }, icon("pdf", 54));
  const title = el("div", { class: "display export-title" }, "Création du PDF…");
  const track = el("div", { class: "progress-track" }, el("div", { class: "progress-fill" }));
  const pct = el("div", { class: "muted small" }, "0 %");
  const zone = el("div", { class: "export-zone" }, track, pct);
  const body = el("div", { class: "export-box" }, ic, title, zone);
  const p = openSheet({ title: "Exporter en PDF", cancel: null, confirm: "Fermer", body });
  try {
    const file = await exportPdf(nb, pages, (v) => { track.firstChild.style.width = Math.round(v * 100) + "%"; pct.textContent = Math.round(v * 100) + " %"; });
    ic.replaceChildren(icon("check", 54)); ic.classList.add("done");
    title.textContent = "PDF prêt";
    const url = URL.createObjectURL(file);
    const canShare = !!navigator.canShare?.({ files: [file] });
    zone.replaceChildren(
      el("div", { class: "muted" }, file.name),
      canShare
        ? el("button", { type: "button", class: "pill accent", onclick: () => navigator.share({ files: [file], title: nb.title }).catch(() => {}) }, icon("share", 18), "Partager ou enregistrer")
        : el("a", { class: "pill accent", href: url, download: file.name }, icon("save", 18), "Enregistrer le PDF"),
      el("div", { class: "muted small" }, canShare ? "« Enregistrer dans Fichiers », AirDrop, Mail, impression…" : "Le PDF sera enregistré dans tes téléchargements."));
    p.then(() => setTimeout(() => URL.revokeObjectURL(url), 60000));
  } catch {
    title.textContent = "L'export n'a pas pu être créé.";
    zone.replaceChildren();
  }
  await p;
}
