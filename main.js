import { askPersistence } from "./db.js";
import { store } from "./store.js";
import { initLibrary, showLibrary } from "./library.js";
import { initEditor, openEditor } from "./editor.js";
import { loadFonts } from "./fonts.js";

// Page de garde : visible au moins 1,2 s (ou jusqu'à ce qu'on la touche), puis s'efface.
const splash = document.getElementById("splash");
const shownAt = performance.now();
let hidden = false;
function hideSplash() {
  if (hidden) return;
  hidden = true;
  splash.classList.add("out");
  setTimeout(() => splash.remove(), 500);
}
splash.addEventListener("pointerdown", hideSplash);

async function start() {
  await Promise.all([store.load(), loadFonts()]);
  initEditor(() => showLibrary());
  initLibrary((nb) => openEditor(nb));
  askPersistence();
  setTimeout(hideSplash, Math.max(0, 1200 - (performance.now() - shownAt)));
}
start().catch((err) => {
  console.error(err);
  hideSplash();
  document.getElementById("library").textContent = "Impossible d'ouvrir le stockage de l'app : " + err.message;
});

if ("serviceWorker" in navigator && location.protocol === "https:") {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
