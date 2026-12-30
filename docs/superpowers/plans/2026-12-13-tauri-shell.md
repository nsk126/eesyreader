# Tauri reading shell Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Tauri desktop window with a sidebar listing the PDFs in `papers/` and a canvas that renders the selected PDF.

**Architecture:** Rust owns file access (list `papers/`, read titles from `graph.json`, return PDF bytes as a raw
binary IPC response). The TypeScript front end draws the sidebar and renders pages with pdf.js. No UI framework.

**Tech Stack:** Tauri 2, Rust (serde_json), TypeScript, Vite, pdfjs-dist.

**Spec:** `docs/superpowers/specs/2026-12-13-tauri-shell-design.md`

## Global Constraints

- App lives in `app/` (Tauri project in `app/src-tauri/`). `add.mjs`, `graph.json`, `graph.html` are untouched.
- Library folder = repo `papers/`, resolved at build time as `concat!(env!("CARGO_MANIFEST_DIR"), "/../../papers")`;
  graph = `.../../../graph.json`.
- PDFs only. Titles come from `graph.json` `papers[*].title` where `papers[*].arxiv` equals the file name without `.pdf`.
- Work on branch `feature/tauri-shell`; nothing is pushed or merged without the user.

## Review Focus

1. A PDF that isn't in `graph.json` (e.g. `2611.21919.pdf`, Flash ALOHA) shows its file name, not an empty row. Test: Task 1 `falls_back_to_file_name`.
2. `read_paper` given `../graph.json`, `a/b.pdf`, or `x.txt` is refused, so the window can't read outside `papers/`. Test: Task 1 `rejects_unsafe_names`.
3. `papers/` missing or empty: sidebar shows "No papers in papers/" and nothing crashes. Test: Task 1 `missing_dir_is_empty`.
4. Clicking a second paper while the first is still rendering must not mix pages of both. Check: Task 2 step 4 (render token).
5. A PDF that fails to load shows an error message in the canvas and the sidebar keeps working. Check: Task 2 step 4.

---

### Task 1: Scaffold the app and the Rust paper commands

**Files:**
- Create: `app/` via `npm create tauri-app@latest` (template `vanilla-ts`, identifier `ai.eesyreader.app`, product name `eesyreader`)
- Create: `app/src-tauri/src/papers.rs`
- Modify: `app/src-tauri/src/lib.rs` (register commands), `app/src-tauri/tauri.conf.json` (window title "eesyreader", 1280x800)

**Interfaces:**
- Produces (Rust, `papers.rs`):
  - `#[derive(Serialize)] pub struct Paper { pub file: String, pub title: String }`
  - `pub fn list_papers_in(dir: &Path, graph: &Path) -> Vec<Paper>`: sorted by title, case-insensitive
  - `pub fn is_safe_pdf_name(name: &str) -> bool`: true only for a bare file name ending `.pdf`, no `/`, `\`, or `..`
- Produces (Tauri commands, invoked from TS):
  - `list_papers() -> Vec<Paper>` (JSON `[{file, title}]`)
  - `read_paper(file: String) -> Result<tauri::ipc::Response, String>` (raw bytes → `ArrayBuffer` in JS)

- [ ] **Step 1: Scaffold** with create-tauri-app into `app/`, `npm install`, add `serde_json` to `app/src-tauri/Cargo.toml`.
- [ ] **Step 2: Write failing tests** in `papers.rs` `#[cfg(test)]`, using a temp dir with `a.pdf`, `2507.13097.pdf`, `notes.txt` and a `graph.json` mapping arxiv `2507.13097` → `"GraspGen: X"`:
  - `uses_graph_titles`: the 2507 entry has title `"GraspGen: X"`
  - `falls_back_to_file_name`: `a.pdf` has title `"a.pdf"`; `notes.txt` is not listed
  - `missing_dir_is_empty`: nonexistent dir → empty vec; missing graph.json → file-name titles
  - `rejects_unsafe_names`: false for `../graph.json`, `a/b.pdf`, `a\\b.pdf`, `x.txt`, `..pdf`-style `../x.pdf`; true for `2507.13097.pdf`
- [ ] **Step 3: Run** `cargo test` in `app/src-tauri` → FAIL (functions missing).
- [ ] **Step 4: Implement** `papers.rs` and the two commands in `lib.rs`.
- [ ] **Step 5: Run** `cargo test` → all 4 pass.
- [ ] **Step 6: Commit** `app/` (excluding `node_modules`, `target`) with message `Scaffold Tauri app with paper listing commands`.

### Task 2: Sidebar and PDF canvas

**Files:**
- Modify: `app/index.html`, `app/src/main.ts`, `app/src/styles.css` (replace the template's greet demo)

**Interfaces:**
- Consumes: `invoke<Paper[]>("list_papers")`, `invoke<ArrayBuffer>("read_paper", { file })` from Task 1.

- [ ] **Step 1:** `npm install pdfjs-dist`; set `GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString()`.
- [ ] **Step 2: Layout:** left sidebar 280px (paper rows: title, file name in small text), right scrolling canvas. Clean reading look: neutral background, pages centered with a soft shadow and 16px gaps. Follows system light/dark.
- [ ] **Step 3: Sidebar:** on load, list papers; click selects (highlight row) and opens. Empty list → "No papers in papers/".
- [ ] **Step 4: Render:** one `<canvas>` per page, width = canvas column width − 48px, scaled by `devicePixelRatio`. A module-level render counter: each open increments it, and the page loop stops if the counter changed (Review Focus 4). Load errors replace the canvas with "Couldn't open <file>: <message>" (Review Focus 5). Re-render on window resize, debounced 200 ms.
- [ ] **Step 5: Verify:** `npm run build` (tsc + vite) passes; `npm run tauri dev` opens the window, the sidebar lists 5 papers (Flash ALOHA by file name), clicking GraspGen shows all its pages sharply, switching papers quickly shows only the last one.
- [ ] **Step 6: Commit** with message `Add paper sidebar and pdf.js reader`.
