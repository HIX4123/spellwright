import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = file => readFileSync(new URL('../docs/' + file, import.meta.url), 'utf8');
const index = read('index.html');
const app = read('app.js');
const story = read('story-world.js');
const project = JSON.parse(read('data/project.json'));

test('changed JSON schema cannot be loaded with a stale cached module', () => {
  // New story schema requires a fresh module URL; keep the old baseline as a regression guard.
  assert.match(index, /app\.js\?v=[\w-]+/);
  assert.match(app, /story-world\.js\?v=[\w-]+/);
  assert.doesNotMatch(index, /app\.js\?v=cache-schema-fix-20261011-3/);
  assert.doesNotMatch(app, /story-world\.js\?v=cache-schema-fix-20261011-3/);
  assert.doesNotMatch(index, /app\.js\?v=(?:freshness-20261029-1|wiki-table-20261208-2)/);
  // Browsers cache modules by URL. Every route to the same shared renderer
  // needs the same version, even if the version names change next release.
  const version = (source, file) => {
    const ref = source.split('./' + file + '?v=')[1];
    assert.ok(ref, file + ' needs a cache version');
    assert.match(ref, /^[\w-]+['"]/);
    return ref.split(/['"]/)[0];
  };
  for (const asset of ['styles.css', 'projection-periodic-table.css', 'graph-layout.css', 'stat-tree-ui.js']) version(index, asset);
  for (const module of ['dashboard-routing.js', 'attributes-view.js', 'projection-periodic-table.js']) version(app, module);
  const periodic = read('projection-periodic-table.js');
  const selector = read('projection-selector.js');
  const entryVersion = version(app, 'projection-selector.js');
  assert.notEqual(entryVersion, 'solid-origins-20261020-1');
  for (const source of [periodic, read('attributes-view.js')]) {
    assert.equal(version(source, 'projection-selector.js'), entryVersion);
  }
  for (const source of [periodic, read('projection-features.js'), read('projection-feature-guides.js'), read('projection-geometry-analysis.js')]) {
    assert.equal(version(source, 'projection-core.js'), version(selector, 'projection-core.js'));
  }
  assert.equal(JSON.parse(read('data/wiki/kar.json')).sections.find(s => s.id === 'kaidesignstages-0').items.length, 4);
  assert.match(story, /kaiDesignStages/);
  assert.equal('worldbuilding' in project.narrative, false);
  assert.match(story, /typeof n\.story !== 'string'/);
});

test('Gochak RMT study remains explicitly exploratory and linked from its attribute article', () => {
  const gochak = project.elements.find(element => element.id === 'gochak');
  assert.equal(gochak.projectionClasses, 14);
  assert.equal(gochak.relationStudy.status, 'review');
  assert.deepEqual(gochak.relationStudy.rmt.principles.map(group => group.code), ['CS', 'AR', 'EM', 'MP']);
  assert.equal(gochak.relationStudy.rmt.principles.reduce((count, group) => count + group.candidates.length, 0), 15);
  const attributeView = read('attributes-view.js');
  assert.match(attributeView, /function relationStudyView\(element\)/);
  assert.match(attributeView, /\['relations', '관계 모델'\]/);
  assert.match(attributeView, /\['rmt', 'RMT 작용 후보'\]/);
});
