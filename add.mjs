// Add papers to the reading graph: node add.mjs <arXiv id | arXiv URL | path/to/file.pdf> ...
// References and citing sentences come from GROBID parsing each PDF locally (see README).
import { readFile, writeFile, mkdir, rename, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseTei } from './tei.mjs';

const GROBID = 'http://localhost:8070';
const PAPERS = fileURLToPath(new URL('papers/', import.meta.url));
// The graph lives in library/, a path git has never tracked, so no checkout or pull can overwrite or delete it.
const LIBRARY = fileURLToPath(new URL('library/', import.meta.url));
const GRAPH = join(LIBRARY, 'graph.json');
const OLD_GRAPH = fileURLToPath(new URL('graph.json', import.meta.url)); // where it was before library/
export const normTitle = t => (t ?? '').normalize('NFKC').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const keyOf = p => p.arxiv ? `arxiv:${p.arxiv}` : p.doi ? `doi:${p.doi}` : `title:${normTitle(p.title)}`;
const NODE_FIELDS = ['title', 'year', 'venue', 'authors', 'arxiv', 'doi'];

// Existing node for this paper: same arXiv id, else same DOI, else same title (unless their arXiv ids differ).
// shortcut: first match wins; a ref matching two different nodes (one by id, one by title) leaves both, fine at this size.
function find(graph, p) {
  const nodes = Object.entries(graph.papers).filter(([k]) => !k.startsWith('raw:'));
  const squash = t => normTitle(t).replace(/ /g, ''); // 'vision-languageaction' = 'vision-language-action' (hyphen lost at a line break)
  const t = squash(p.title);
  return (p.arxiv && nodes.find(([, n]) => n.arxiv === p.arxiv)
    || p.doi && nodes.find(([, n]) => n.doi === p.doi)
    || t && nodes.find(([, n]) => squash(n.title) === t && !(p.arxiv && n.arxiv && p.arxiv !== n.arxiv)))?.[0];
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
    if (find(graph, r) === from) continue; // it cites itself (e.g. its own preprint): no self-loop, and `from` keeps its key
    if (r.arxiv || r.doi || normTitle(r.title)) graph.papers[to = upsert(graph, r, false)].title ??= r.raw ?? to;
    else if (r.raw || r.title) graph.papers[to = `raw:${from}#${r.id}`] = { ...Object.fromEntries(NODE_FIELDS.map(f => [f, r[f] ?? null])), title: r.raw ?? r.title, have: false }; // no id and no latin title to match on
    else continue; // GROBID found nothing usable
    const edge = graph.cites.find(e => e.from === from && e.to === to);
    if (edge) edge.contexts = [...new Set([...edge.contexts, ...r.contexts])];
    else graph.cites.push({ from, to, contexts: r.contexts });
  }
  return graph;
}

/** Copy a local PDF into the papers folder; returns its file name. Never overwrites a different file. */
export async function importPdf(src, dir = PAPERS) {
  await mkdir(dir, { recursive: true });
  const name = basename(src), bytes = await readFile(src);
  const existing = await readFile(join(dir, name)).catch(() => null);
  if (existing && !existing.equals(bytes)) throw new Error(`papers/${name} already exists with different contents; rename one of them`);
  if (!existing) await writeFile(join(dir, name), bytes);
  return name;
}

/** The graph in `file`; if there is none yet, the one in `old` (a clone from before library/), which is left in place. */
export async function readGraph(file = GRAPH, old = file === GRAPH ? OLD_GRAPH : null) {
  for (const f of [file, old]) {
    if (!f) continue;
    try { return JSON.parse(await readFile(f, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; } // only a missing file means a new graph
  }
  return { papers: {}, cites: [] };
}

/** Write graph.json and graph.js into `dir`, each to a temp file first: a crash mid-write leaves the old file whole. */
export async function writeGraph(graph, dir = LIBRARY) {
  await mkdir(dir, { recursive: true });
  // graph.html loads graph.js as a script, because browsers block fetch() of local files.
  const files = [['graph.json', JSON.stringify(graph, null, 1)], ['graph.js', `const GRAPH = ${JSON.stringify(graph)};\n`]];
  const tmp = name => join(dir, `${name}.tmp`);
  try {
    for (const [name, text] of files) await writeFile(tmp(name), text); // both written before either is swapped in
    for (const [name] of files) await rename(tmp(name), join(dir, name));
  } catch (e) {
    for (const [name] of files) await rm(tmp(name), { force: true }); // a failed write leaves no temp files behind
    throw e;
  }
}

async function grobid(file) {
  const form = new FormData();
  form.append('input', new Blob([await readFile(join(PAPERS, file))]), file);
  // consolidate*=0 keeps GROBID from looking anything up online: nothing leaves this machine.
  for (const [k, v] of Object.entries({ segmentSentences: 1, includeRawCitations: 1, consolidateHeader: 0, consolidateCitations: 0 })) form.append(k, String(v));
  const res = await fetch(`${GROBID}/api/processFulltextDocument`, { method: 'POST', body: form });
  if (!res.ok) throw new Error(`GROBID returned ${res.status} for ${file}`);
  return parseTei(await res.text());
}

async function add(arg, graph) {
  let file, arxiv;
  if (existsSync(arg)) {
    file = await importPdf(arg);
    arxiv = file.match(/^(\d{4}\.\d{4,5})(v\d+)?\.pdf$/i)?.[1] ?? null; // a PDF named by its arXiv id
  } else {
    // shortcut: only new-style arXiv ids (2507.13097); old ones like hep-th/9901001 need downloading by hand.
    arxiv = arg.match(/\d{4}\.\d{4,5}/)?.[0];
    if (!arxiv) throw new Error(`not a file or an arXiv id: ${arg}`);
    file = `${arxiv}.pdf`;
    if (!existsSync(join(PAPERS, file))) {
      const res = await fetch(`https://arxiv.org/pdf/${arxiv}`);
      const pdf = Buffer.from(await res.arrayBuffer());
      if (!res.ok || !pdf.subarray(0, 5).equals(Buffer.from('%PDF-'))) throw new Error(`arXiv returned no PDF for ${arxiv} (${res.status})`);
      await mkdir(PAPERS, { recursive: true });
      await writeFile(join(PAPERS, file), pdf);
    }
  }
  const tei = await grobid(file);
  const year = arxiv ? 2000 + Number(arxiv.slice(0, 2)) : tei.year; // arXiv ids start with YYMM
  merge(graph, { title: tei.title ?? file, authors: tei.authors, year, arxiv, doi: tei.doi }, tei.refs);
  const cited = tei.refs.filter(r => r.contexts.length).length;
  console.log(`Added "${tei.title ?? file}": ${tei.refs.length} references, ${cited} with citing sentences.`);
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  if (!args.length) { console.error('usage: node add.mjs <arXiv id | arXiv URL | path/to/file.pdf> ...'); process.exit(1); }
  if (!await fetch(`${GROBID}/api/isalive`).then(r => r.ok, () => false)) {
    console.error(`GROBID isn't running at ${GROBID}. Start Docker Desktop, then run:\n  docker run --rm -p 8070:8070 grobid/grobid:0.9.1-crf`);
    process.exit(1);
  }
  const graph = await readGraph();
  for (const arg of args) {
    try { await add(arg, graph); } catch (e) { console.error(`Skipped ${arg}: ${e.message}`); process.exitCode = 1; continue; }
    await writeGraph(graph);
  }
  const papers = Object.values(graph.papers);
  console.log(`Graph: ${papers.length} papers (${papers.filter(p => p.have).length} in library), ${graph.cites.length} citations.`);
}
