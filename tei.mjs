// Turns GROBID's TEI XML (processFulltextDocument) into the paper's header, its references, and the
// sentences that cite each reference.
import { XMLParser } from 'fast-xml-parser';

const xml = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '', parseTagValue: false });
const arr = x => (x == null ? [] : Array.isArray(x) ? x : [x]);
const text = x => (x == null ? '' : typeof x === 'object' ? String(x['#text'] ?? '') : String(x)).trim();
const section = (s, tag) => { const a = s.indexOf(`<${tag}`); return a < 0 ? '' : s.slice(a, s.indexOf(`</${tag}>`, a) + tag.length + 3); };
const decode = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

const names = authors => arr(authors).map(a => {
  const p = a.persName ?? {};
  return [...arr(p.forename).map(text), text(p.surname)].filter(Boolean).join(' ');
}).filter(Boolean);
const year = date => { const m = String(arr(date)[0]?.when ?? text(arr(date)[0])).match(/\d{4}/); return m ? +m[0] : null; };
const idno = (b, type) => text([...arr(b.idno), ...arr(b.analytic?.idno), ...arr(b.monogr?.idno)].find(i => i.type === type)) || null;
const arxivId = s => s?.match(/\d{4}\.\s?\d{4,5}/)?.[0].replace(/\s/, "") ?? null; // versionless new-style id; PDFs sometimes break it after the dot

/** @returns {{title, authors, year, doi, refs}} with each ref {id, title, authors, year, venue, arxiv, doi, raw, contexts} */
export function parseTei(tei) {
  const head = xml.parse(section(tei, 'teiHeader')).teiHeader?.fileDesc ?? {};
  const src = head.sourceDesc?.biblStruct ?? {};

  const contexts = new Map(); // grobid id -> citing sentences
  for (const [, s] of tei.matchAll(/<s\b[^>]*>([\s\S]*?)<\/s>/g)) {
    const sentence = decode(s.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
    for (const [, targets] of s.matchAll(/<ref type="bibr" target="([^"]+)"/g))
      for (const t of targets.split(/\s+/)) {
        const list = contexts.get(t.replace('#', '')) ?? [];
        if (!list.includes(sentence)) list.push(sentence);
        contexts.set(t.replace('#', ''), list);
      }
  }

  const refs = arr(xml.parse(section(tei, 'listBibl')).listBibl?.biblStruct).map(b => {
    const main = t => arr(t).find(x => x.type === 'main');
    const title = text(main(b.analytic?.title)) || text(main(b.monogr?.title)) || null;
    const venue = b.analytic ? text(arr(b.monogr?.title)[0]) || null : null;
    const raw = text(arr(b.note).find(n => n.type === 'raw_reference')) || null;
    return {
      id: b['xml:id'],
      title,
      authors: names(b.analytic?.author ?? b.monogr?.author),
      year: year(b.monogr?.imprint?.date),
      venue,
      arxiv: arxivId(idno(b, 'arXiv')) ?? arxivId(raw?.match(/arxiv[^0-9]{0,12}\d{4}\.\s?\d{4,5}/i)?.[0]),
      doi: idno(b, 'DOI')?.toLowerCase() ?? null,
      raw,
      contexts: contexts.get(b['xml:id']) ?? [],
    };
  });

  return {
    title: text(arr(head.titleStmt?.title)[0]) || null,
    authors: names(src.analytic?.author),
    year: year(src.monogr?.imprint?.date),
    doi: idno(src, 'DOI')?.toLowerCase() ?? null,
    refs,
  };
}
