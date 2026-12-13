import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseTei } from './tei.mjs';

// Real GROBID 0.9.1 output for GraspGen (arXiv 2507.13097).
const tei = parseTei(readFileSync(new URL('./test/fixtures/graspgen.tei.xml', import.meta.url), 'utf8'));

test('reads the paper header', () => {
  assert.match(tei.title, /^GraspGen/);
  assert.ok(tei.authors.length > 0);
});

test('reads every reference, titled or not', () => {
  assert.equal(tei.refs.length, 74);
  assert.equal(tei.refs.filter(r => r.title).length, 63);
  assert.ok(tei.refs.some(r => r.title === 'On the continuity of rotation representations in neural networks'));
  assert.ok(tei.refs.filter(r => !r.title).every(r => r.raw), 'untitled refs keep their raw citation text');
});

test('attaches citing sentences to the reference they cite', () => {
  const withContext = tei.refs.filter(r => r.contexts.length);
  assert.ok(withContext.length > 40);
  assert.ok(withContext.some(r => r.contexts.some(s => s.includes('FetchBench'))));
});

test('arXiv ids are bare, versionless ids', () => {
  const ids = tei.refs.map(r => r.arxiv).filter(Boolean);
  assert.ok(ids.length >= 11);
  for (const id of ids) assert.match(id, /^\d{4}\.\d{4,5}$/);
});
