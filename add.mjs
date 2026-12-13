// Add a paper to the reading graph: node add.mjs <arXiv id | arXiv URL | Semantic Scholar id>
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const API = 'https://api.semanticscholar.org/graph/v1/paper/';
const FIELDS = 'paperId,title,year,authors,externalIds,venue';
const GRAPH = new URL('graph.json', import.meta.url);

// Semantic Scholar id when it has one; otherwise fall back to the normalized title.
export const keyOf = p => p.paperId ?? 'title:' + (p.title ?? '').normalize('NFKC').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const node = p => ({
  title: p.title, year: p.year, venue: p.venue || null,
  authors: (p.authors ?? []).map(a => a.name),
  arxiv: p.externalIds?.ArXiv ?? null, doi: p.externalIds?.DOI ?? null,
});

export function merge(graph, paper, refs) {
  const from = keyOf(paper);
  graph.papers[from] = { ...graph.papers[from], ...node(paper), have: true };
  graph.cites = graph.cites.filter(e => e.from !== from); // re-adding a paper replaces its edges
  for (const r of refs) {
    const to = keyOf(r.citedPaper);
    if (to === 'title:') continue; // reference Semantic Scholar couldn't parse at all
    graph.papers[to] ??= { ...node(r.citedPaper), have: false };
    graph.cites.push({ from, to, influential: r.isInfluential, intents: r.intents, contexts: r.contexts });
  }
  return graph;
}

async function get(url) {
  for (let wait = 2000; ; wait *= 1.5) {
    const res = await fetch(url);
    if (res.ok) return res;
    if (res.status !== 429 || wait > 300000) throw new Error(`${res.status} on ${url}`);
    // shortcut: unauthenticated shared rate limit; get a free Semantic Scholar API key if this gets slow.
    console.warn(`rate-limited, retrying in ${Math.round(wait / 1000)}s`);
    await new Promise(r => setTimeout(r, wait));
  }
}

if (import.meta.main) {
  const arg = process.argv[2];
  if (!arg) { console.error('usage: node add.mjs <arXiv id | arXiv URL | Semantic Scholar id>'); process.exit(1); }
  // shortcut: only new-style arXiv ids (2507.13097); old ones like hep-th/9901001 need "arXiv:" passed explicitly.
  const arxiv = arg.match(/\d{4}\.\d{4,5}/)?.[0];
  const id = arxiv ? `arXiv:${arxiv}` : arg;

  const paper = await (await get(`${API}${id}?fields=${FIELDS}`)).json();
  const refs = (await (await get(`${API}${id}/references?fields=${FIELDS},contexts,intents,isInfluential&limit=1000`)).json()).data ?? [];
  if (!refs.length) console.warn('WARNING: Semantic Scholar has no references for this paper; extract them from the PDF by hand.');

  if (paper.externalIds?.ArXiv) {
    await mkdir(new URL('papers/', import.meta.url), { recursive: true });
    const pdf = await (await get(`https://arxiv.org/pdf/${paper.externalIds.ArXiv}`)).arrayBuffer();
    await writeFile(new URL(`papers/${paper.externalIds.ArXiv}.pdf`, import.meta.url), Buffer.from(pdf));
  }

  const graph = JSON.parse(await readFile(GRAPH, 'utf8').catch(() => '{"papers":{},"cites":[]}'));
  merge(graph, paper, refs);
  await writeFile(GRAPH, JSON.stringify(graph, null, 1));
  // graph.html loads this as a script, because browsers block fetch() of local files.
  await writeFile(new URL('graph.js', import.meta.url), `const GRAPH = ${JSON.stringify(graph)};\n`);
  const papers = Object.values(graph.papers);
  console.log(`Added "${paper.title}" with ${refs.length} references. Graph: ${papers.length} papers (${papers.filter(p => p.have).length} in library), ${graph.cites.length} citations.`);
}
