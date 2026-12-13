import { test } from 'node:test';
import assert from 'node:assert/strict';
import { merge } from './add.mjs';

const p = (paperId, title) => ({ paperId, title, year: 2020, authors: [], externalIds: {} });

test('a cited paper added later stays one node, flips to have=true, and re-adding replaces its edges', () => {
  const g = { papers: {}, cites: [] };
  merge(g, p('A', 'Paper A'), [{ citedPaper: p('B', 'Paper B') }, { citedPaper: p(null, 'No Id!') }, { citedPaper: p(null, null) }]);
  assert.equal(g.papers.B.have, false);
  assert.ok(g.papers['title:no id']);
  merge(g, p('B', 'Paper B'), [{ citedPaper: p('A', 'Paper A') }]);
  merge(g, p('B', 'Paper B'), [{ citedPaper: p('A', 'Paper A') }]);
  assert.equal(g.papers.B.have, true);
  assert.equal(g.papers.A.have, true);
  assert.equal(Object.keys(g.papers).length, 3);
  assert.equal(g.cites.length, 3);
});
