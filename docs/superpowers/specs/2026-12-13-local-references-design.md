# Local reference parsing: design

## Intent

Stop depending on Semantic Scholar (rate limits, an outside service). Every paper's references and citing sentences
come from its own PDF, parsed on the user's machine by GROBID. PDFs stay the only supported format.

## Goals

- `node add.mjs <arXiv id | arXiv URL | path\to\file.pdf>`.
  - arXiv: download the PDF to `papers/<id>.pdf` unless it's already there.
  - Local file: copy it into `papers/` under its own file name (refuse to overwrite a different file).
- Send the PDF to GROBID at `http://localhost:8070` (`processFulltextDocument`, `segmentSentences=1`,
  `includeRawCitations=1`, `consolidateHeader=0`, `consolidateCitations=0`), so nothing leaves the machine.
- The paper's own title and authors come from GROBID's header. Its year comes from the arXiv id (`2507.x` → 2025);
  local PDFs use the header date when GROBID finds one.
- Each reference becomes a node and each citation an edge `{from, to, contexts}`. `contexts` holds the sentences in
  which the paper cites that reference.
- `graph.json` keeps its shape: `papers{key: {title, year, venue, authors, arxiv, doi, have}}`, `cites[]`. `graph.js`
  is still written alongside it.
- Rebuild `graph.json` from the 5 PDFs in `papers/`, Flash ALOHA included.

## Keys and matching (one paper = one dot)

- Key order: `arxiv:<id without version>`, else `doi:<lowercased doi>`, else `title:<normalized title>` (NFKC, lowercase,
  non-alphanumerics to spaces).
- A reference resolves to an existing node when its arXiv id, DOI, or normalized title matches that node's. Otherwise
  it becomes a new node.
- A library paper whose node already exists under another key (e.g. cited earlier by title only) takes over that node:
  its edges move to the new key and the old key is removed.
- A reference GROBID returns with no title (11 of 74 in GraspGen, including Diffusion Policy) becomes its own node,
  key `raw:<citing key>#<GROBID id>`, titled with the raw citation text. It never matches across papers.

## Non-goals

Adding papers from the Tauri app, Crossref/OpenAlex lookups, fuzzy title matching, labelling citations as
supporting or contrasting, and starting GROBID automatically.

## Constraints

- GROBID runs in Docker: `docker run --rm -p 8070:8070 grobid/grobid:0.9.1-crf` (lightweight CRF image, ~510 MB).
  Docker Desktop must be running. If GROBID can't be reached, `add.mjs` prints that command and exits without writing
  anything.
- One new npm dependency at the repo root, `fast-xml-parser`, to read GROBID's TEI XML.
- The Tauri app's `list_papers` matches titles by the node's `arxiv` field, which stays.
- Branch `feature/local-references` from `main`, merged through a PR.

## Approaches

1. **GROBID locally (chosen by the user).** Works for any PDF, gives the citing sentences, no outside service.
   Matching relies on ids GROBID finds and normalized titles.
2. OpenAlex. Instant and already-matched references, but no citing sentences, it misses references it can't match,
   and it's an outside service.
3. Semantic Scholar with an API key. Best data, but the user decided not to depend on it.

## Measured on the real PDFs (2026-12-13, GROBID 0.9.1-crf)

GraspGen: 74 references (its PDF lists ~73), 63 with titles, 11 with arXiv ids, 3 DOIs, 136 in-text citations
linked to sentences, 26 s on first call. Flash ALOHA: 59 references, 17 arXiv ids, 9 s.

## Calls I made (Claude)

- Year from the arXiv id rather than an arXiv API call, so arXiv is only used to download PDFs.
- Untitled references are kept as their own nodes rather than dropped.
- `graph.html`'s "open paper" link uses arXiv, else `https://doi.org/<doi>`, else none (it used to link Semantic Scholar).
- Semantic Scholar's `influential` and `intents` fields are dropped from edges.
