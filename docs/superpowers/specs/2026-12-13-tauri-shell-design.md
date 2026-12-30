# Tauri reading shell: design

## Intent

eesyreader grows from a script plus a graph page into an app people read papers in. Reading is the main screen; the
citation graph becomes an auxiliary tool later. This first step is the empty shell: a desktop window with a paper list
and a PDF view.

## Goals

- A Tauri desktop app in `app/`.
- Left sidebar: every PDF in the repo's `papers/` folder. Each row shows the paper's title from `graph.json`
  (matched by arXiv id = file name), or the file name when the paper isn't in the graph.
- Right canvas: clicking a row renders every page of that PDF with pdf.js, stacked vertically, fit to the canvas width,
  scrolling like a normal PDF reader. The selected row is highlighted.

## Non-goals (for this step)

Importing files from the file explorer, arXiv search, the graph view, zoom controls, text selection, remembering the
last open paper, packaging/installers. HTML versions of papers: PDFs are the only supported format for now (user's call).

## Constraints

- Windows 11 dev machine; Rust 1.100 (MSVC) and VS Build Tools 2022 with C++ tools are installed.
- The library folder is the repo's `papers/` (gitignored). `add.mjs` and the graph files stay as they are.
- Git: GitHub flow. This work lives on `feature/tauri-shell` and lands in `main` via a pull request.

## Approaches

1. **Tauri 2 + TypeScript + Vite, no UI framework (chosen).** Native window and file access; screens are plain web
   code. Picked by the user over Electron after comparing sizes; no framework because two panels don't need one.
2. Local web app (Node server + browser). Fastest to start, but needs Node and a terminal for every user and can't
   offer a native file dialog. Kept as the fallback if Tauri gets in the way; the screens would carry over unchanged.
3. Electron. All TypeScript, no Rust, but ~100 MB+ installers. Not chosen.

## How it works

- Rust command `list_papers` reads `papers/*.pdf` and `graph.json`, returns `[{file, title}]` sorted by title.
- Rust command `read_paper(file)` returns the PDF's bytes as a raw binary IPC response (not JSON, since PDFs are up to
  ~20 MB). It rejects names that aren't a plain `*.pdf` file name, so the window can't read outside `papers/`.
- The front end renders pages with `pdfjs-dist` (worker bundled by Vite), one `<canvas>` per page, at the canvas
  width times the device pixel ratio so text stays sharp.

## Calls I made (Claude)

- The repo's `papers/` path is fixed at build time relative to the app (dev setup). It becomes a user-chosen library
  folder when file import lands.
- Pages render one after another on open; no lazy rendering until papers feel slow.
