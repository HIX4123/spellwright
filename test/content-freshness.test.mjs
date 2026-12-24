import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, cpSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT, snapshot, pending, syncIndex, validate } from '../scripts/content-freshness.mjs';
import { freshnessPageId, freshnessMarkup } from '../docs/freshness.js';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'spellwright-freshness-'));
  cpSync(join(ROOT,'docs'), join(root,'docs'), {recursive:true});
  t.after(() => rmSync(root,{recursive:true,force:true}));
  return root;
}
function edit(root,path,fn) {
  const file=join(root,path), value=JSON.parse(readFileSync(file,'utf8'));
  fn(value); writeFileSync(file,JSON.stringify(value,null,2)+'\n');
}

test('actual catalog and committed review fingerprints cover all pages', () => {
  assert.deepEqual(validate(), []);
  const pages=snapshot().pages;
  for(const id of ['overview','story','systems','character','attributes','projections','questions','archive','attributes/wiki/rules','attributes/wiki/haeri','story/wiki/chronology']) assert.ok(pages[id],id);
});

test('source paths use forward slashes and LF and CRLF yield identical review fingerprints', t => {
  const root = fixture(t);
  const file = join(root, 'docs/story-flow.js');
  const text = readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
  writeFileSync(file, text);
  const before = snapshot(root);
  assert.ok(before.pages['story/wiki/chronology'].ownSources.includes('docs/story-flow.js'));
  assert.ok(Object.keys(before.sources).every(path => !path.includes('\\')));
  writeFileSync(file, text.replaceAll('\n', '\r\n'));
  assert.deepEqual(pending(snapshot(root), before), []);
});

test('scripts and styles linked from index.html are tracked by their own pages', t => {
  const root = fixture(t), before = snapshot(root);
  const html = readFileSync(join(root, 'docs/index.html'), 'utf8');
  for (const [, asset] of html.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)=["']\.\/([^"'?#]+\.(?:m?js|css))/g)) {
    assert.ok(before.sources['docs/' + asset], asset);
  }
  const assets = {
    systems: ['docs/graph-layout.css', 'docs/stat-tree-ui.js'],
    projections: ['docs/projection-selector.css', 'docs/projection-features.css',
      'docs/projection-periodic-table.css', 'docs/projection-feature-guides.css']
  };
  for (const [id, paths] of Object.entries(assets)) {
    for (const path of paths) {
      assert.ok(before.pages[id].ownSources.includes(path), path);
      const file = join(root, path);
      writeFileSync(file, readFileSync(file, 'utf8') + '\n/* changed */\n');
    }
  }
  const affected = pending(snapshot(root), before);
  assert.deepEqual(affected.map(item => item.id).sort(), Object.keys(assets).sort());
  for (const {id, changed} of affected) assert.deepEqual(changed, assets[id].sort());
});

test('editing an event invalidates its chronology, referring articles and open questions even within the same timestamp', t => {
  const root=fixture(t), before=snapshot(root);
  edit(root,'docs/data/wiki/event-third-final-battle.json',doc => doc.sections[0].items[0].description += ' 회귀 검사');
  const ids=pending(snapshot(root),before).map(p=>p.id);
  for(const id of ['story/wiki/event-third-final-battle','story/wiki/chronology','story/wiki/third-act','story','questions']) assert.ok(ids.includes(id), id);
  assert.ok(!ids.includes('projections'));
  assert.ok(validate(root).some(error=>error.includes('review required')));
});

test('title/summary edits cannot bypass preview synchronization; aliases survive sync', t => {
  const root=fixture(t);
  const oldIndex=JSON.parse(readFileSync(join(root,'docs/data/wiki/index.json'),'utf8'));
  const oldAliases=oldIndex.documents.find(d=>d.id==='event-kai-dissociation').aliases;
  edit(root,'docs/data/wiki/event-kai-dissociation.json',doc => {doc.summary='새 요약';doc.aliases.push('새 별칭');});
  assert.ok(validate(root).some(error=>error.includes('index summary drift')));
  syncIndex(root);
  const index=JSON.parse(readFileSync(join(root,'docs/data/wiki/index.json'),'utf8'));
  const entry=index.documents.find(d=>d.id==='event-kai-dissociation');
  assert.equal(entry.summary,'새 요약');
  for(const alias of [...oldAliases,'새 별칭']) assert.ok(entry.aliases.includes(alias));
  assert.ok(validate(root).some(error=>error.includes('review required')));
});

test('changing reference sets and renderer code invalidates affected receipts', t => {
  const root=fixture(t), before=snapshot(root);
  edit(root,'docs/data/wiki/chronology.json',doc => doc.related.push('elin'));
  assert.ok(pending(snapshot(root),before).some(p=>p.id==='story/wiki/chronology'));
  const file=join(root,'docs/story-flow.js');writeFileSync(file,readFileSync(file,'utf8')+'\n// test change\n');
  assert.ok(pending(snapshot(root),before).some(p=>p.id==='story/wiki/chronology' && p.changed.includes('docs/story-flow.js')));
});

test('wiki references follow whole names, summaries, explicit IDs and links', t => {
  const root = fixture(t);
  edit(root, 'docs/data/wiki/event-hand.json', doc => { doc.summary = '다음 줄\n헨의 무간성'; });
  edit(root, 'docs/data/wiki/event-resistance.json', doc => {
    doc.sections.push({id:'references', title:'참조', links:['zero']});
  });
  edit(root, 'docs/data/wiki/event-reunion.json', doc => {
    doc.sections[0].items[0].description = '#story/wiki/kar-domain';
  });
  const { pages } = snapshot(root);
  const has = (page, id) => pages['story/wiki/' + page].sources.includes('docs/data/wiki/' + id + '.json');
  assert.ok(has('event-hand', 'zero'), '헨의');
  assert.ok(!has('bori', 'zero'), '실제로 does not refer to 제로');
  assert.ok(has('event-resistance', 'zero'));
  assert.ok(has('event-reunion', 'kar-domain'));
  assert.ok(!has('event-reunion', 'kar'), 'URL prefixes are not links');
  assert.ok(has('event-reunion', 'elin'), 'related entries are independent of prose');
});

test('timestamps use Korean time, preserve unreviewed state, and never imply local draft review', () => {
  const html=freshnessMarkup({updatedAt:'2026-10-28T01:02:00Z',reviewedAt:null},true);
  assert.match(html,/10:02/);assert.match(html,/연관 검토 기록 없음/);assert.match(html,/로컬 초안/);
  assert.doesNotMatch(freshnessMarkup({updatedAt:'<img>',reviewedAt:null}),/<img>/);
  assert.equal(freshnessPageId('story','#story/plot',{article:'chronology'}),'story/wiki/chronology');
  assert.equal(freshnessPageId('attributes','#attributes/wiki/haeri/operators'),'attributes/wiki/haeri');
  assert.equal(freshnessPageId('attributes','#%E0%A4%A'),'attributes');
});
