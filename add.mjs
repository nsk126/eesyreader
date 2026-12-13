// Add a paper to the reading graph: node add.mjs <arXiv id | arXiv URL | Semantic Scholar id>
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const API = 'https://api.semanticscholar.org/graph/v1/paper/';
const FIELDS = 'paperId,title,year,authors,externalIds,venue';
const GRAPH = new URL('graph.json', import.meta.url);

export const normTitle = t => (t ?? '').normalize('NFKC').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const keyOf = p => p.arxiv ? `arxiv:${p.arxiv}` : p.doi ? `doi:${p.doi}` : `title:${normTitle(p.title)}`;
const NODE_FIELDS = ['title', 'year', 'venue', 'authors', 'arxiv', 'doi'];

// Existing node for this paper: same arXiv id, else same DOI, else same title (unless their arXiv ids differ).
// shortcut: first match wins; a ref matching two different nodes (one by id, one by title) leaves both, fine at this size.
function find(graph, p) {
  const nodes = Object.entries(graph.papers).filter(([k]) => !k.startsWith('raw:'));
  const t = normTitle(p.title);
  return (p.arxiv && nodes.find(([, n]) => n.arxiv === p.arxiv)
    || p.doi && nodes.find(([, n]) => n.doi === p.doi)
    || t && nodes.find(([, n]) => normTitle(n.title) === t && !(p.arxiv && n.arxiv && p.arxiv !== n.arxiv)))?.[0];
}

// Put p into the graph, merged with its existing node, under its best key; returns that key.
// `own` = the paper's own PDF header, which outranks what a citation of it says.
function upsert(graph, p, own) {
  const old = find(graph, p), was = graph.papers[old] ?? {};
  const [first, second] = own ? [p, was] : [was, p];
  const node = Object.fromEntries(NODE_FIELDS.map(f => [f, first[f] ?? second[f] ?? null]));
  node.have = own || !!was.have;
  const key = keyOf(node);
  if (old && old !== key) { // it gained a better key: move the node and its edges
    delete graph.papers[old];
    for (const e of graph.cites) { if (e.from === old) e.from = key; if (e.to === old) e.to = key; }
  }
  graph.papers[key] = node;
  return key;
}

/** paper = {title, authors, year, arxiv, doi}; refs = parseTei(...).refs */
export function merge(graph, paper, refs) {
  const from = upsert(graph, paper, true);
  graph.cites = graph.cites.filter(e => e.from !== from); // re-adding a paper replaces its edges
  for (const r of refs) {
    let to;
    if (r.title || r.arxiv || r.doi) to = upsert(graph, r, false);
    else if (r.raw) graph.papers[to = `raw:${from}#${r.id}`] = { ...Object.fromEntries(NODE_FIELDS.map(f => [f, r[f] ?? null])), title: r.raw, have: false };
    else continue; // GROBID found nothing usable
    const edge = graph.cites.find(e => e.from === from && e.to === to);
    if (edge) edge.contexts = [...new Set([...edge.contexts, ...r.contexts])];
    else graph.cites.push({ from, to, contexts: r.contexts });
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
