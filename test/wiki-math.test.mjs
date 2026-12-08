import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { latexToMathML, renderMathText } from '../docs/wiki-math.js';
import { renderStoryWorld, isWikiDocument } from '../docs/story-world.js';

const article = JSON.parse(readFileSync(new URL('../docs/data/wiki/eloi-metrology.json', import.meta.url), 'utf8'));
const index = JSON.parse(readFileSync(new URL('../docs/data/wiki/index.json', import.meta.url), 'utf8'));

test('LaTeX subscripts, superscripts, fractions and symbols render to native MathML', () => {
  const html = latexToMathML(String.raw`\frac{T_{\mathfrak{l}}^2}{\mathcal{M}}`);
  assert.match(html, /<mfrac>/);
  assert.match(html, /<msubsup>/);
  assert.match(html, /𝔩/);
  assert.match(html, /𝓜/);
});

test('wiki math renders inline and display notation, escaping input and preserving links', () => {
  const html = renderMathText(String.raw`<script> \(x^2\) \[\frac{1}{2}\] \(\text{<img src=x onerror=alert(1)>}\)`);
  assert.match(html, /display="inline"/);
  assert.match(html, /display="block"/);
  assert.doesNotMatch(html, /<script>|<img/);
  assert.match(renderMathText(String.raw`\(\unsupported{<img>}\)`), /wiki-math-fallback/);
  assert.doesNotMatch(renderMathText(String.raw`\(\unsupported{<img>}\)`), /<img>/);
  assert.match(renderMathText(String.raw`term \(x\)`, t => t.replace('term', '<a href="#story">term</a>')), /<a href="#story">term<\/a>/);
});

test('all ElOI metrology expressions are supported and rendered without fallback', () => {
  const source = article.sections.flatMap(s => s.items.flatMap(i => [i.description, i.comparison || ''])).join('\n');
  const expressions = [...source.matchAll(/\\\(([\s\S]*?)\\\)|\\\[([\s\S]*?)\\\]/g)];
  assert.ok(expressions.length >= 97);
  for (const match of expressions) assert.doesNotThrow(() => latexToMathML(match[1] ?? match[2]));
  const html = renderStoryWorld({}, index, { tab: 'wiki', article: article.id }, article);
  assert.equal((html.match(/<math xmlns=/g) || []).length, expressions.length);
  assert.doesNotMatch(html, /wiki-math-fallback/);
});

 test('everyday reference renders a real accessible table, with math in both columns', () => {
  assert.ok(isWikiDocument(article, index));
  const html = renderStoryWorld({}, index, { tab: 'wiki', article: article.id }, article);
  assert.match(html, /<table class="table wiki-reference-table">/);
  assert.match(html, /<th scope="col">항목<\/th><th scope="col">엘로이 단위<\/th><th scope="col">현세 단위<\/th>/);
  const height = html.match(/<tr><th scope="row">평균 성체 신장<\/th>[\s\S]*?<\/tr>/)?.[0] || '';
  assert.ok(height.includes('140.032'));
  assert.ok(height.indexOf('3\\,\\mathrm{m}_{\\mathfrak{l}}') >= 0);
  assert.ok(height.indexOf('3\\,\\mathrm{m}_{\\mathfrak{l}}') < height.indexOf('140.032'));
  assert.match(html, /<th scope="row">평균 성체 신장<\/th>/);
  assert.match(html, /<th scope="row">하루<\/th>/);
  const broken = structuredClone(article);
  delete broken.sections.at(-1).items[0].comparison;
  assert.equal(isWikiDocument(broken, index), false);
});
