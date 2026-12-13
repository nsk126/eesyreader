import { test } from 'node:test';
import assert from 'node:assert/strict';
import { merge } from './add.mjs';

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
