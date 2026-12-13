# Local reference parsing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `add.mjs` builds the citation graph from GROBID's parse of each PDF instead of Semantic Scholar.

**Architecture:** `tei.mjs` turns GROBID's TEI XML into plain objects; `add.mjs` keeps `merge()` (now with key
resolution) and the CLI (download/copy the PDF, call GROBID, write `graph.json` + `graph.js`).

**Tech Stack:** Node 24 ESM, `node:test`, `fast-xml-parser`, GROBID 0.9.1-crf in Docker.

**Spec:** `docs/superpowers/specs/2026-12-13-local-references-design.md`

## Global Constraints

- No Semantic Scholar code or URLs remain in `add.mjs`, `README.md` or `graph.html`.
- GROBID URL `http://localhost:8070`; form fields `segmentSentences=1`, `includeRawCitations=1`, `consolidateHeader=0`, `consolidateCitations=0`.
- Keys: `arxiv:<id>` > `doi:<lowercase>` > `title:<normalized>`; untitled refs `raw:<from>#<grobid id>`.
- Node fields stay `{title, year, venue, authors, arxiv, doi, have}`; edges `{from, to, contexts}`.

## Review Focus

1. GROBID not running: `add.mjs` prints the `docker run` command and exits non-zero without touching `graph.json`. Check: Task 3 step 3.
2. Adding a paper that was already cited by title only (e.g. SONIC cited by Ψ0) leaves one node, not two. Test: Task 2 `library_paper_absorbs_title_node`.
3. Re-adding the same paper replaces its edges instead of duplicating them. Test: Task 2 `readd_replaces_edges`.
4. A local PDF whose name already exists in `papers/` with different bytes is refused, not overwritten. Test: Task 3 `refuses_to_overwrite`.
5. A reference title with ligatures/odd unicode normalizes like before (NFKC). Test: Task 2 `normalizes_ligatures`.

---

### Task 1: Parse GROBID TEI

**Files:** Create `tei.mjs`, `tei.test.mjs`, `test/fixtures/graspgen.tei.xml` (real GROBID output for 2507.13097); modify `package.json` (add `fast-xml-parser`, `"test": "node --test"`).

**Interfaces:**
- Produces: `parseTei(xml: string) -> { title, authors: string[], year: number|null, doi: string|null, refs: Ref[] }`,
  `Ref = { id: "b7", title: string|null, authors: string[], year: number|null, venue: string|null, arxiv: string|null, doi: string|null, raw: string|null, contexts: string[] }`.
  `contexts` = text of every `<s>` in the body containing `<ref type="bibr" target="#<id>">`, deduped. `arxiv` from `<idno type="arXiv">` or, failing that, `\d{4}\.\d{4,5}` in the raw citation, version stripped.

- [ ] **Step 1: Failing tests** in `tei.test.mjs` against the fixture: header title starts `"GraspGen"`; `refs.length === 74`; refs with a title `=== 63`; the ref titled `"On the continuity of rotation representations in neural networks"` exists; at least one ref has a non-empty `contexts` whose first entry contains `"FetchBench"`; every `arxiv` matches `/^\d{4}\.\d{4,5}$/`.
- [ ] **Step 2:** `node --test tei.test.mjs` → FAIL (module missing).
- [ ] **Step 3:** Implement `parseTei` with `fast-xml-parser` (`ignoreAttributes: false`, arrays forced for `biblStruct`, `author`, `s`, `ref`).
- [ ] **Step 4:** `node --test tei.test.mjs` → PASS.
- [ ] **Step 5: Commit** `Parse GROBID TEI into references and citing sentences`.

### Task 2: Key resolution and merge

**Files:** Modify `add.mjs` (replace `keyOf`/`merge`), rewrite `add.test.mjs`.

**Interfaces:**
- Consumes: `Ref` from Task 1.
- Produces: `normTitle(s) -> string`; `merge(graph, paper, refs) -> graph` where `paper = {title, authors, year, arxiv, doi}` and the library node gets `have: true`.

- [ ] **Step 1: Failing tests** in `add.test.mjs`: `keys_by_arxiv_then_doi_then_title`; `ref_matches_existing_by_doi`; `library_paper_absorbs_title_node` (cite "Sonic" by title from paper A, then add paper with `arxiv` + same title → 1 node keyed `arxiv:…`, A's edge points to it, `have: true`); `readd_replaces_edges`; `untitled_ref_gets_raw_key`; `normalizes_ligatures` (`"Equigraspﬂow"` and `"Equigraspflow"` resolve to one node).
- [ ] **Step 2:** `node --test add.test.mjs` → FAIL.
- [ ] **Step 3:** Implement: index existing nodes by arxiv/doi/normTitle; resolve each ref; on absorb, rewrite edges `from`/`to` and delete the old key.
- [ ] **Step 4:** `node --test` → all PASS.
- [ ] **Step 5: Commit** `Resolve references to one node by arXiv id, DOI or title`.

### Task 3: CLI, rebuild the graph, docs

**Files:** Modify `add.mjs` (CLI), `README.md`, `graph.html:71` (link), `.gitignore` if needed; regenerate `graph.json`, `graph.js`.

- [ ] **Step 1: Failing test** `refuses_to_overwrite` for exported `importPdf(src, papersDir) -> fileName` (copies, returns name; same bytes → no-op; different bytes → throws).
- [ ] **Step 2:** Implement `importPdf` and the CLI: arXiv id/URL → download if missing; path → `importPdf`; POST to GROBID; `parseTei`; `merge`; write `graph.json` and `graph.js`. Year from arXiv id when present.
- [ ] **Step 3:** With GROBID stopped, `node add.mjs 2507.13097` prints the `docker run` hint, exits 1, `graph.json` unchanged.
- [ ] **Step 4:** Start GROBID, delete `graph.json`, add `2507.13097 2511.07820 2603.12263 2611.10148 2611.21919`. Expected: 5 library papers; Ψ0→SONIC edge present; `grep -c semanticscholar add.mjs README.md graph.html` → 0.
- [ ] **Step 5:** `graph.html` link: arXiv, else `https://doi.org/<doi>`, else none. README: GROBID setup, new usage, known limits (untitled refs, title-only matching).
- [ ] **Step 6:** `node --test` → PASS; open `graph.html` and check it renders. **Commit** `Build the graph from local GROBID parses`.
