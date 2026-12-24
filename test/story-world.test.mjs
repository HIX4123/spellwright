import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { isNarrativeData, isWikiIndex, isWikiDocument, renderStoryWorld, storyLocation, linkText, wikiTermIds } from '../docs/story-world.js';

const read = async path => JSON.parse(await readFile(new URL('../docs/data/' + path, import.meta.url), 'utf8'));
const project = await read('project.json');
const { narrative } = project;
const index = await read('wiki/index.json');
const documents = await Promise.all(index.documents.map(d => read('wiki/' + d.id + '.json')));
const byId = new Map(documents.map(d => [d.id, d]));
const page = id => renderStoryWorld(narrative, index, { tab: 'wiki', article: id }, byId.get(id));

test('every catalog entry has one valid, independently rendered document and all links resolve', () => {
  assert.ok(isNarrativeData(narrative));
  assert.ok(isWikiIndex(index));
  for (const doc of documents) {
    assert.ok(isWikiDocument(doc, index), doc.id);
    assert.equal(doc.title, index.documents.find(d => d.id === doc.id).title);
    const html = page(doc.id);
    assert.doesNotMatch(html, /<textarea|contenteditable/);
    const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
    assert.equal(ids.length, new Set(ids).size, doc.id + ' duplicate anchor');
    for (const [, href] of html.matchAll(/href="(#story[^" ]*)"/g)) {
      const route = storyLocation(href, index);
      if (route.article) {
        assert.ok(byId.has(route.article), doc.id + ': ' + href);
        if (route.target) assert.ok(byId.get(route.article).sections.some(s => s.id === route.target), href);
      }
    }
    for (const section of doc.sections) for (const item of section.items || []) {
      // All item titles and status qualifiers remain readable, including linked words.
      const text = html.replace(/<[^>]*>/g, '').replaceAll('&#039;', "'").replaceAll('&quot;', '"').replaceAll('&amp;', '&');
      assert.ok(text.includes((item.title || item.divine)), doc.id + ': ' + item.title);
      if (item.status) assert.ok(text.includes(item.status), item.status);
    }
  }
});

test('index groups and searches titles and old names without rendering every article body', () => {
  const html = renderStoryWorld(narrative, index);
  for (const doc of index.documents) assert.ok(html.includes('#story/wiki/' + doc.id));
  assert.match(html, /id="wikiSearch"/);
  assert.match(html, /카이/);
  assert.doesNotMatch(html, /id="kaipsychology-0"/);
  assert.match(page('kar'), /id="kaipsychology-0"/);
  assert.doesNotMatch(page('kar'), /id="eloiappearance-0"/);
  assert.match(page('kar'), /href="#story\/wiki\/elin"/);
  assert.match(page('eloi'), /자주빛 금속광/);
  assert.match(page('eloi-civilization'), /인위적으로 완벽/);
  assert.match(page('ieumsae'), /이음새/);
});

test('legacy bookmarks, diagram destinations and section URLs map to canonical articles', () => {
  assert.deepEqual(storyLocation('#story/cast/kai-design', index), {tab:'wiki', article:'kar', target:''});
  assert.equal(storyLocation('#story/cast/cast-4', index).article, 'elin');
  assert.equal(storyLocation('#story/world/harvest', index).article, 'eloi-civilization');
  assert.equal(storyLocation('#story/plot/event-prologue', index).article, 'event-prologue');
  assert.equal(storyLocation('#story/plot', index).article, 'chronology');
  assert.equal(storyLocation('#story/wiki/kar/kaipsychology-0', index).target, 'kaipsychology-0');
  assert.match(page('chronology'), /story-flow-svg/);
  for (const node of byId.get('chronology').flow.nodes) assert.ok(page('chronology').includes('href="'+node.href+'"'));
  for (const id of ['causal-loop','restoration','event-meeting','six-beasts']) assert.match(page(id), /role="img"/);
  assert.match(page('six-beasts'), /모식도/);
  assert.match(renderStoryWorld(narrative, index, {tab:'wiki',article:'unknown'}), /문서를 찾을 수/);
});

test('text links are longest-first, do not link to self, and never interpret user HTML', () => {
  const html = linkText('엘로이 문명과 엘로이족. 카르 <img src=x> & "엘린"', index, 'kar');
  assert.match(html, /href="#story\/wiki\/eloi-civilization">엘로이 문명<\/a>/);
  assert.match(html, /href="#story\/wiki\/eloi">엘로이족<\/a>/);
  assert.doesNotMatch(html, /href="#story\/wiki\/kar"|<img/);
  assert.match(html, /&lt;img src=x&gt;/);
  assert.match(html, /&amp;/);
  assert.equal(linkText('실제로 아카이브', index), '실제로 아카이브');
  assert.equal(isWikiIndex({...index, documents:[...index.documents,index.documents[0]]}),false);
  assert.equal(isWikiDocument({...byId.get('kar'), related:['missing']},index),false);
  assert.equal(isWikiDocument({...byId.get('kar'), sections:[{id:'bad',title:'bad',items:[null]}]},index),false);
  assert.equal(isWikiDocument({...byId.get('chronology'),flow:{nodes:[],edges:[{}]}},index),false);
});

test('Korean term links preserve particles, distinguish compounds and include single-character titles', () => {
  const plain = '카르마와 유마거사, 헨리. 실제로 억제로 삭제로';
  assert.equal(linkText(plain, index), plain);
  assert.deepEqual([...wikiTermIds(plain + ' 헨의 엘로이 문명과 카르', index)], ['zero', 'eloi-civilization', 'kar']);
  assert.match(linkText('카르와의 대화', index), /href="#story\/wiki\/kar">카르<\/a>와의/);
  assert.match(linkText('제로와 헨', index), /href="#story\/wiki\/zero">제로<\/a>와/);
  assert.equal(linkText('헨은', index, 'zero'), '헨은');
  assert.match(page('six-beasts'), /href="#story\/wiki\/zero">헨<\/a>은/);
  assert.match(page('topos'), /href="#story\/wiki\/zero">헨<\/a>의/);
  assert.match(page('kanha'), /유마거사 모티프를 가진 <a [^>]*href="#story\/wiki\/rakir">유마<\/a>와/);
  for (const id of ['martial-lineage', 'eloi-metrology']) assert.match(page(id), /카르마/);
  assert.doesNotMatch(JSON.stringify([project, ...documents]), /실헨|억헨|삭헨|헨가|아난타과/);
});

test('the causal loop diagram describes the same four events as its source', () => {
  const steps = byId.get('causal-loop').sections.find(s => s.kind === 'causal').items;
  const label = page('causal-loop').match(/<svg[^>]*aria-label="([^"]+)"/)[1];
  assert.ok(label.includes(steps.map(item => item.title).join(' → ')));
  assert.doesNotMatch(label, /희생 제안/);
});

test('the Eloi rebuilding follows the modern era with no fixed date or change to personal time', () => {
  const chronology = byId.get('chronology');
  const world = chronology.sections.find(s => s.id === 'worldchronology-0').items;
  const i = world.findIndex(e => e.title.includes('자연적 대멸종'));
  assert.match(world[i - 1].title, /1부 · 희생과 종장/);
  assert.match(world[i + 1].title, /엘로이 문명/);
  assert.match(world[i].description, /육환신수.*엘로이 문명.*재건/);
  assert.match(world[i].status, /6000만 년.*후보.*미정/);
  assert.ok(chronology.related.includes('eloi-civilization'));
  assert.ok(byId.get('eloi-civilization').related.includes('chronology'));
  const eloi = narrative.questionGroups.find(group => group.title.startsWith('엘로이'));
  for (const topic of ['평원의 원형 반경', '자연적 대멸종', '잔디 중심', '영양·수분 보충술', '인간형 내부 해부학']) {
    assert.ok(eloi.indices.some(index => narrative.unresolved[index].includes(topic)), topic);
  }
});

test('old text narrative imports remain valid and escaped, questions remain complete', () => {
  assert.ok(isNarrativeData(undefined));
  assert.ok(isNarrativeData({story:'old', worldbuilding:'old'}));
  assert.equal(isNarrativeData({story:'old',acts:[null]}),false);
  assert.equal(isNarrativeData({...narrative,unresolved:[42]}),false);
  assert.match(renderStoryWorld({story:'<script>bad</script>'},index), /&lt;script&gt;bad&lt;\/script&gt;/);
  assert.deepEqual(narrative.questionGroups.flatMap(g=>g.indices).sort((a,b)=>a-b),narrative.unresolved.map((_,i)=>i));
});


test('1부 세부 에피소드와 3부 최종전이 연대표에서 누락되지 않는다', () => {
  const timeline=byId.get('chronology');
  const act1=timeline.sections.find(s=>s.id==='reading-order');
  for(const id of ["event-prologue","event-gathering","event-fieldwork","event-memory","event-premia","event-yuma","event-fake-boss","event-restoration","event-sacrifice","event-aftermath","event-meeting","event-hand","event-fourth-answer"]) assert.ok(act1.links.includes(id),id);
  assert.ok(act1.links.indexOf('event-memory') < act1.links.indexOf('event-premia'));
  assert.ok(act1.links.indexOf('event-fieldwork') < act1.links.indexOf('event-alley'));
  assert.ok(act1.links.indexOf('event-alley') < act1.links.indexOf('event-memory'));
  for (const id of ['hyundan','bori','martial-lineage','event-alley']) assert.ok(byId.has(id),id);
  assert.ok(act1.links.indexOf('event-fake-boss') < act1.links.indexOf('event-restoration'));
  const act3=timeline.sections.find(s=>s.id==='reading-order-third');
  for(const id of ['event-third-first-encounter','event-third-final-battle','event-kai-dissociation']) assert.ok(act3.links.includes(id));
  assert.match(page('chronology'),/wiki-episode-timeline/);
  for(const id of ['kar-domain','kar-duality','event-third-first-encounter','event-third-final-battle']) assert.ok(byId.has(id));
  for(const id of ['kai-domain','kai-first','kai-demon','kai-final','kai-memory','kai-lab','kai-loss']) assert.ok(timeline.flow.nodes.some(n=>n.id===id));
});

test('chronology shows only the original full-width cross-time graph by default',()=>{
 const html=page('chronology');
 assert.match(html,/wiki-article wiki-article--chronology/);
 assert.match(html,/id="time-map"/);
 assert.match(html,/class="story-flow-svg"/);
 assert.match(html,/class="story-flow-scroll"/);
 assert.match(html,/class="story-flow-key"/);
 assert.doesNotMatch(html,/story-flow-fit|story-fit-|story-flow-expanded|<details class="story-flow-expanded"/);
 for(const node of byId.get('chronology').flow.nodes) assert.ok(html.includes('href="'+node.href+'"'),node.id);
 assert.doesNotMatch(page('kar'),/wiki-article--chronology/);
});

test('timeline cards leave room for the arrows between events on each lane', () => {
  const html = page('chronology');
  const boxes = [...html.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="68"/g)]
    .map(([, x, y, width]) => ({x:Number(x), y:Number(y), width:Number(width)}));
  assert.equal(boxes.length, byId.get('chronology').flow.nodes.length);
  for (const [i,a] of boxes.entries()) for (const b of boxes.slice(i + 1)) {
    if (a.y === b.y) assert.ok(a.x + a.width < b.x || b.x + b.width < a.x,
      `timeline overlap at y=${a.y}, x=${a.x} and ${b.x}`);
  }
});
