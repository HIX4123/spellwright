import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { formatProjectionSerial, globalProjectionSerialLayout, mountProjectionSelector } from '../docs/projection-selector.js';

const read = name => JSON.parse(readFileSync(new URL(`../docs/data/${name}.json`, import.meta.url)));
const project = read('project');
const projectionData = read('projections');
const viewData = read('projection-views');

// Exercise the actual input handler and its output fields without a browser dependency.
class Control extends EventTarget {
  fields = new Map();
  children = [];
  value = '';
  isConnected = true;
  classList = { add() {}, remove() {} };
  querySelector(selector) {
    if (selector === '#projectionSelectorPrototype') return this.children[0];
    if (!this.fields.has(selector)) this.fields.set(selector, new Control());
    return this.fields.get(selector);
  }
  querySelectorAll() { return []; }
  appendChild(child) { this.children.push(child); }
  getBoundingClientRect() { return { width: 480, height: 360 }; }
  getContext() { return new Proxy({}, { get: () => () => {} }); }
  setAttribute() {}
  focus() {}
}

test('the selector finds every displayed serial and updates role status and filter options', async t => {
  const container = new Control();
  globalThis.document = {
    getElementById: id => id === 'projectionSimulation' ? container : container.children[0],
    createElement: () => new Control(),
    documentElement: { getAttribute: () => 'dark' },
    head: new Control()
  };
  globalThis.window = { devicePixelRatio: 1 };
  globalThis.cancelAnimationFrame = () => {};
  t.after(() => {
    delete globalThis.document;
    delete globalThis.window;
    delete globalThis.cancelAnimationFrame;
  });
  t.mock.method(globalThis, 'fetch', async url => ({ ok: true, json: () =>
    url.endsWith('/project.json') ? project : url.endsWith('/projections.json') ? projectionData : viewData
  }));
  assert.equal(await mountProjectionSelector(), true);
  const field = selector => container.children[0].querySelector(selector);
  const search = field('.projection-filter-search');
  const filter = term => {
    search.value = term;
    search.dispatchEvent(new Event('input'));
    return field('.projection-filter-count').textContent;
  };
  const { serialsByKey } = globalProjectionSerialLayout(projectionData.solids, viewData.solids);
  for (const [key, number] of serialsByKey) {
    const [solid, id] = key.split(':');
    const { role } = projectionData.solids.find(s => s.id === solid).classes.find(c => c.id === Number(id));
    const serial = formatProjectionSerial(number);
    assert.equal(filter(serial), '1 / 43개 사영도', key);
    const title = serial + ' · ' + role.name;
    assert.equal(field('[data-projection-title]').textContent, title);
    assert.ok(field('.projection-class-rail').innerHTML.includes(title));
    assert.equal((field('#projectionRadialLayers').innerHTML.match(/<option /g) || []).length, 2);
    const confirmed = role.status === 'confirmed';
    assert.equal(field('[data-role="status"]').textContent, confirmed ? '개시 연산 확정' : '역할 가설');
    assert.equal(field('[data-role="note"]').textContent.includes('가설'), !confirmed);
  }
  assert.equal(filter(' 000 '), '1 / 43개 사영도');
  assert.equal(field('[data-projection-title]').textContent, '#000 · 정립');
  assert.equal(filter('#998'), '0 / 43개 사영도');
  assert.equal(filter(''), '43 / 43개 사영도');
});
