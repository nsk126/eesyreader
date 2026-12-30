# eesyreader

A paper library plus a citation graph of the papers in it and everything they cite. References are read from the
PDFs themselves, on this machine. `app/` is the desktop reader (Tauri).

## Setup

Needs Node 24+ and Docker Desktop. Install the one dependency, then start GROBID (the PDF parser) whenever you add papers:

```
npm install
docker run --rm -p 8070:8070 grobid/grobid:0.9.1-crf
```

## Add papers

```
node add.mjs 2507.13097                          # arXiv id
node add.mjs https://arxiv.org/abs/2507.13097    # or arXiv URL
node add.mjs "C:\path\to\some paper.pdf"         # or a local PDF
node add.mjs 2507.13097 2511.07820               # several at once
```

An arXiv paper's PDF is downloaded to `papers/<arxiv id>.pdf` (unless it's already there); a local PDF is copied into
`papers/` under its own name, and never overwrites a different file of the same name. GROBID then reads the PDF's
title, authors, reference list and the sentences that cite each reference, and everything is merged into
`library/graph.json`. Re-adding a paper refreshes it. GROBID's online lookups are off, so nothing leaves the machine; arXiv
is only contacted to download PDFs.

## See the graph

Open `graph.html` in a browser (it loads d3 from a CDN, so it needs internet). Blue = in the library, orange = cited by
2+ library papers, gray = cited by one. Hover for details and the citing sentences; click to open the paper on arXiv
or by its DOI. `add.mjs` rewrites `library/graph.js` (the same data as `library/graph.json`, as a script the page can
load from disk).

`library/` and `papers/` are your own library and are not kept in git. A fresh clone starts empty; the page says so
until you add a paper.

**If you cloned before the graph moved to `library/`:** your `graph.json` and `graph.js` sit in the repo root, where
older commits tracked them, so git may overwrite or delete them when you pull or switch branches. Before pulling, copy
both into a new `library/` folder (git has never tracked that path, so it leaves it alone). If you forget and they
survive, `add.mjs` still starts from a root `graph.json` when `library/` has none, so adding a paper carries the old
library over; the root copies are never deleted for you.

If you check out a commit from before that move, git no longer ignores `library/` there: don't run `git clean` or
`git add -A` until you are back on a current commit, or the first deletes your library and the second stages it.

## library/graph.json

```
papers: { <key>: { title, year, venue, authors[], arxiv, doi, have } }
cites:  [ { from, to, contexts[] } ]
```

- `key` is `arxiv:<id>`, else `doi:<doi>`, else `title:<normalized title>`. A reference GROBID couldn't read a title or
  id from is kept as `raw:<citing paper>#<ref>`, titled with the raw citation text.
- References are matched by arXiv id, then DOI, then normalized title, so the same paper cited by two papers is one node.
- `have: true` means it's in the library (we added it); `false` means it's only known because something cites it.
- `contexts` are the sentences where `from` cites `to`.

## Known limits

- By choice, the graph only follows what library papers cite, not the papers that cite them.
- Only formal citations are captured, not papers named in passing without a citation.
- Matching is exact after normalizing titles; the same paper cited with a differently worded or garbled title (and no
  arXiv id or DOI) shows up as two nodes. `raw:` nodes never match anything.
- Some titles come out as GROBID read them: odd capitals or spacing, or the whole raw citation when it found no title.
- A paper's year is taken from its arXiv id; local PDFs use the date GROBID finds, if any.

`npm test` runs the parser and merge checks.
