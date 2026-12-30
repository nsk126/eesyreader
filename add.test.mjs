import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { merge, importPdf, readGraph, writeGraph } from './add.mjs';

// Shapes as parseTei (tei.mjs) and the CLI produce them.
const ref = (id, o) => ({ id, title: null, authors: [], year: null, venue: null, arxiv: null, doi: null, raw: null, contexts: [], ...o });
const paper = o => ({ title: 'P', authors: [], year: 2025, arxiv: null, doi: null, ...o });
const empty = () => ({ papers: {}, cites: [] });

test('keys_by_arxiv_then_doi_then_title', () => {
  const g = merge(empty(), paper({ arxiv: '2507.13097', title: 'GraspGen' }), [
    ref('b0', { arxiv: '1805.11085', doi: '10.1/x', title: 'A' }),
    ref('b1', { doi: '10.1/y', title: 'B' }),
    ref('b2', { title: 'C: The Paper!' }),
  ]);
  assert.deepEqual(Object.keys(g.papers).sort(), ['arxiv:1805.11085', 'arxiv:2507.13097', 'doi:10.1/y', 'title:c the paper']);
  assert.equal(g.papers['arxiv:2507.13097'].have, true);
  assert.equal(g.papers['doi:10.1/y'].have, false);
});

test('ref_matches_existing_by_doi', () => {
  const g = merge(empty(), paper({ arxiv: '1111.11111' }), [ref('b0', { doi: '10.1/x', title: 'Foo' })]);
  merge(g, paper({ arxiv: '2222.22222' }), [ref('b0', { doi: '10.1/x', title: 'Foo, extended version' })]);
  assert.equal(Object.keys(g.papers).filter(k => k.startsWith('doi:')).length, 1);
  assert.equal(g.cites.filter(e => e.to === 'doi:10.1/x').length, 2);
});

test('library_paper_absorbs_title_node', () => {
  const g = merge(empty(), paper({ arxiv: '2603.12263', title: 'Psi0' }), [ref('b4', { title: 'Sonic', contexts: ['We use SONIC [4].'] })]);
  merge(g, paper({ arxiv: '2511.07820', title: 'SONIC' }), []);
  assert.equal(g.papers['title:sonic'], undefined);
  assert.equal(g.papers['arxiv:2511.07820'].have, true);
  assert.deepEqual(g.cites, [{ from: 'arxiv:2603.12263', to: 'arxiv:2511.07820', contexts: ['We use SONIC [4].'] }]);
});

test('readd_replaces_edges', () => {
  const g = empty();
  for (let i = 0; i < 2; i++) merge(g, paper({ arxiv: '1111.11111' }), [ref('b0', { title: 'Foo' }), ref('b1', { title: 'Bar' })]);
  assert.equal(g.cites.length, 2);
  assert.equal(Object.keys(g.papers).length, 3);
});

test('untitled_ref_gets_raw_key', () => {
  const g = merge(empty(), paper({ arxiv: '1111.11111' }), [ref('b7', { raw: 'C. Chi et al. Some policy. 2024.' })]);
  merge(g, paper({ arxiv: '2222.22222' }), [ref('b7', { raw: 'C. Chi et al. Some policy. 2024.' })]);
  assert.equal(g.papers['raw:arxiv:1111.11111#b7'].title, 'C. Chi et al. Some policy. 2024.');
  assert.ok(g.papers['raw:arxiv:2222.22222#b7'], 'raw nodes never match across papers');
});

test('normalizes_ligatures', () => {
  const g = merge(empty(), paper({ arxiv: '1111.11111' }), [ref('b0', { title: 'Equigraspﬂow' })]);
  merge(g, paper({ arxiv: '2222.22222' }), [ref('b3', { title: 'Equigraspflow' })]);
  assert.deepEqual(Object.keys(g.papers).filter(k => k.startsWith('title:')), ['title:equigraspflow']);
});

test('duplicate_refs_in_one_paper_make_one_edge', () => {
  const g = merge(empty(), paper({ arxiv: '1111.11111' }), [ref('b0', { title: 'Foo', contexts: ['x'] }), ref('b9', { title: 'Foo', contexts: ['y'] })]);
  assert.deepEqual(g.cites, [{ from: 'arxiv:1111.11111', to: 'title:foo', contexts: ['x', 'y'] }]);
});

test('refuses_to_overwrite', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'eesy-')), papers = join(dir, 'papers');
  const src = join(dir, 'My Paper.pdf');
  writeFileSync(src, '%PDF one');
  assert.equal(await importPdf(src, papers), 'My Paper.pdf');
  assert.equal(readFileSync(join(papers, 'My Paper.pdf'), 'utf8'), '%PDF one');
  assert.equal(await importPdf(src, papers), 'My Paper.pdf', 'same file again is fine');
  writeFileSync(src, '%PDF two');
  await assert.rejects(importPdf(src, papers), /already/);
  assert.equal(readFileSync(join(papers, 'My Paper.pdf'), 'utf8'), '%PDF one');
});

test('titles_match_across_lost_line_break_hyphens', () => {
  const g = merge(empty(), paper({ arxiv: '1111.11111' }), [ref('b0', { title: 'Rt-2: Vision-language-action models' })]);
  merge(g, paper({ arxiv: '2222.22222' }), [ref('b5', { title: 'Rt-2: Vision-languageaction models' })]);
  assert.equal(Object.keys(g.papers).filter(k => k.startsWith('title:')).length, 1);
});

test('untitled_ref_with_arxiv_id_is_titled_by_its_raw_citation', () => {
  const g = merge(empty(), paper({ arxiv: '1111.11111' }), [ref('b7', { arxiv: '2303.04137', raw: 'C. Chi. Diffusion policy. arXiv 2303.04137' })]);
  assert.equal(g.papers['arxiv:2303.04137'].title, 'C. Chi. Diffusion policy. arXiv 2303.04137');
});

test('non_latin_titles_without_ids_stay_separate', () => {
  const g = merge(empty(), paper({ arxiv: '1111.11111' }), [ref('b0', { title: '机器人抓取', raw: 'A. 机器人抓取' }), ref('b1', { title: 'Глубокое обучение', raw: 'B. Глубокое обучение' })]);
  assert.equal(g.cites.length, 2);
  assert.equal(Object.keys(g.papers).length, 3);
  assert.equal(g.papers['title:'], undefined);
});

test('self_citation_does_not_strand_edges', () => {
  const g = merge(empty(), paper({ title: 'My Local Paper' }), [
    ref('b0', { title: 'My local paper', arxiv: '2401.00001' }),
    ref('b1', { title: 'Other' }),
  ]);
  for (const e of g.cites) assert.ok(g.papers[e.from] && g.papers[e.to], `edge ${e.from} -> ${e.to} points at a missing node`);
});

test('read_graph_only_defaults_when_missing', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'eesy-'));
  assert.deepEqual(await readGraph(join(dir, 'graph.json')), { papers: {}, cites: [] });
  await assert.rejects(readGraph(dir)); // unreadable (a folder here; a locked file in real life) must not become an empty graph
});

test('old_root_graph_carries_forward_into_library', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'eesy-')), lib = join(dir, 'library'), old = join(dir, 'graph.json');
  const oldText = JSON.stringify(merge(empty(), paper({ arxiv: '1111.11111', title: 'Old' }), []));
  writeFileSync(old, oldText);
  const g = await readGraph(join(lib, 'graph.json'), old); // no library/ yet: start from the old root graph
  assert.equal(g.papers['arxiv:1111.11111'].title, 'Old');
  await writeGraph(merge(g, paper({ arxiv: '2222.22222', title: 'New' }), []), lib);
  assert.equal(readFileSync(old, 'utf8'), oldText, 'the old file is left alone');
  assert.deepEqual(readdirSync(lib).sort(), ['graph.js', 'graph.json'], 'no temp files left behind');
  assert.equal(readFileSync(join(lib, 'graph.js'), 'utf8'), `const GRAPH = ${JSON.stringify(g)};\n`);
  writeFileSync(old, '{"papers":{},"cites":[]}');
  assert.deepEqual(Object.keys((await readGraph(join(lib, 'graph.json'), old)).papers).sort(), ['arxiv:1111.11111', 'arxiv:2222.22222'], 'library/ wins once it exists');
});

test('failed_write_leaves_no_temp_files', async () => {
  const lib = mkdtempSync(join(tmpdir(), 'eesy-'));
  mkdirSync(join(lib, 'graph.js')); // a folder where graph.js should go: the swap-in fails
  await assert.rejects(writeGraph(empty(), lib));
  assert.deepEqual(readdirSync(lib).filter(f => f.endsWith('.tmp')), []);
});
