# reading-graph

A paper library plus a citation graph of the papers in it and everything they cite.

## Add a paper

```
node add.mjs 2507.13097                          # arXiv id
node add.mjs https://arxiv.org/abs/2507.13097    # or arXiv URL
node add.mjs <Semantic Scholar paperId>          # for non-arXiv papers
```

This fetches the paper and its reference list from Semantic Scholar, saves the arXiv PDF to `papers/<arxiv id>.pdf`,
and merges everything into `graph.json`. Re-adding a paper refreshes it. Needs Node 24+, no dependencies.

For a PDF that isn't on arXiv: look it up on Semantic Scholar by title and add it by `paperId`. If Semantic Scholar
has no references for it, the script warns and the references need extracting from the PDF by hand.

## See the graph

Open `graph.html` in a browser (it loads d3 from a CDN, so it needs internet). Blue = in the library, orange = cited by
2+ library papers, gray = cited by one. Hover for details and the citing sentences; click to open the paper.
`add.mjs` rewrites `graph.js` (the same data as `graph.json`, as a script the page can load from disk).

## graph.json

```
papers: { <key>: { title, year, venue, authors[], arxiv, doi, have } }
cites:  [ { from, to, influential, intents[], contexts[] } ]
```

- `key` is the Semantic Scholar `paperId`, or `title:<normalized title>` when Semantic Scholar couldn't match a reference.
  The same paper cited by two papers is one node.
- `have: true` means it's in the library (we added it); `false` means it's only known because something cites it.
- `contexts` are the sentences where `from` cites `to`; `influential` is Semantic Scholar's flag for a key reference.

## Known limits

- By choice, the graph only follows what library papers cite, not the papers that cite them.
- Only formal citations are captured, not papers named in passing without a citation.
- Semantic Scholar's free API is rate-limited; the script retries with backoff for up to ~10 minutes.
- Its references sometimes come from a different version of the paper than the arXiv PDF.

`node --test` runs the merge check.
