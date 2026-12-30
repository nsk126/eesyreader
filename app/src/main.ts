import { invoke } from "@tauri-apps/api/core";
import * as pdfjs from "pdfjs-dist";

pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();

type Paper = { file: string; title: string };

const list = document.querySelector<HTMLUListElement>("#papers")!;
const reader = document.querySelector<HTMLElement>("#reader")!;
let doc: pdfjs.PDFDocumentProxy | null = null;
let task: pdfjs.PDFDocumentLoadingTask | null = null;
let openFile = "";
let renderId = 0; // bumped on every open and resize; an older render loop sees the change and stops

const message = (text: string, cls = "hint") => Object.assign(document.createElement("p"), { className: cls, textContent: text });

async function showPapers() {
  const papers = await invoke<Paper[]>("list_papers");
  if (!papers.length) return list.replaceChildren(Object.assign(document.createElement("li"), { className: "empty", textContent: "No papers in papers/" }));
  for (const p of papers) {
    const button = document.createElement("button");
    button.append(
      Object.assign(document.createElement("span"), { className: "title", textContent: p.title }),
      Object.assign(document.createElement("span"), { className: "file", textContent: p.file }),
    );
    button.onclick = () => {
      const was = list.querySelector(".active");
      was?.classList.remove("active");
      was?.removeAttribute("aria-current");
      button.classList.add("active");
      button.setAttribute("aria-current", "true");
      open(p.file);
    };
    const li = document.createElement("li");
    li.append(button);
    list.append(li);
  }
}

async function open(file: string) {
  const id = ++renderId;
  task?.destroy(); // drop the old paper now, so a resize mid-load or after a failure can't bring it back
  doc = task = null;
  reader.replaceChildren(message("Opening…"));
  try {
    const bytes = await invoke<ArrayBuffer>("read_paper", { file });
    const loading = pdfjs.getDocument({ data: new Uint8Array(bytes), verbosity: pdfjs.VerbosityLevel.ERRORS });
    const loaded = await loading.promise;
    if (id !== renderId) return void loading.destroy();
    [doc, task, openFile] = [loaded, loading, file];
    reader.scrollTop = 0;
    await render(id);
  } catch (e) {
    if (id === renderId) reader.replaceChildren(message(`Couldn't open ${file}: ${e}`, "error"));
  }
}

/** Every page, one canvas each, fit to the reader's width and sharp at the screen's pixel ratio. */
async function render(id: number, keepPosition = false) {
  const current = doc!;
  const at = keepPosition && reader.scrollHeight ? reader.scrollTop / reader.scrollHeight : 0;
  const width = Math.max(200, reader.clientWidth - 48); // 48 = #reader's 24px side padding; never below 200 in a tiny window
  const dpr = window.devicePixelRatio || 1;
  // Lay every page out at its final size first, so the reading position can be restored before anything is drawn.
  const pages = [];
  for (let n = 1; n <= current.numPages; n++) {
    const page = await current.getPage(n);
    if (id !== renderId) return;
    const viewport = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width });
    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(viewport.width * dpr);
    canvas.height = Math.floor(viewport.height * dpr);
    canvas.style.width = `${viewport.width}px`;
    canvas.style.height = `${viewport.height}px`;
    canvas.setAttribute("aria-label", `Page ${n} of ${current.numPages}`);
    pages.push({ page, canvas, viewport });
  }
  reader.replaceChildren(...pages.map((p) => p.canvas));
  reader.scrollTop = at * reader.scrollHeight;
  for (const { page, canvas, viewport } of pages) {
    await page.render({ canvas, viewport, transform: dpr === 1 ? undefined : [dpr, 0, 0, dpr, 0, 0] }).promise;
    if (id !== renderId) return;
  }
}

let resizeTimer = 0;
window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => {
    if (!doc) return;
    const id = ++renderId;
    render(id, true).catch((e) => id === renderId && reader.replaceChildren(message(`Couldn't render ${openFile}: ${e}`, "error")));
  }, 200);
});

showPapers().catch((e) => list.replaceChildren(Object.assign(document.createElement("li"), { className: "error", textContent: `Couldn't list papers: ${e}` })));
