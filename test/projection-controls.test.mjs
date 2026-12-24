import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  formatProjectionSerial, globalProjectionSerialLayout, mountProjectionSelector, selectProjectionTarget
} from '../docs/projection-selector.js';
import { mountProjectionPeriodicTable } from '../docs/projection-periodic-table.js';

const read = name => JSON.parse(readFileSync(new URL(`../docs/data/${name}.json`, import.meta.url)));
const project = read('project');
const projectionData = read('projections');
const viewData = read('projection-views');

// Exercise the actual input handler and its output fields without a browser dependency.
class Control extends EventTarget {
  fields = new Map();
  children = [];
  value = '';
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

function controls(t) {
  const container = new Control();
  const table = new Control();
  globalThis.document = {
    querySelector: selector => selector === '#projectionPeriodicTable' ? table : null,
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
  return { container, table };
}

test('the selector finds every displayed serial and updates role status and filter options', t => {
  const { container } = controls(t);
  assert.equal(mountProjectionSelector(project.elements, { projectionData, viewData }), true);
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

test('table and simulator use one snapshot and the current draft without fetching again', t => {
  const { container, table } = controls(t);
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('unexpected request'));
  const elements = structuredClone(project.elements);
  elements[0].name = '해리 초안';
  const reference = { projectionData, viewData };
  const tile = new Control();
  tile.dataset = { solid: 'dodecahedron', classId: '4' };
  table.querySelectorAll = selector => selector.includes('projection-periodic-item') ? [tile] : [];
  container.scrollIntoView = t.mock.fn();
  mountProjectionPeriodicTable(elements, reference);
  assert.equal(mountProjectionSelector(elements, reference), true);
  const root = container.children[0];
  assert.ok(table.innerHTML.includes('해리 초안'));
  assert.ok(root.querySelector('[data-projection-kicker]').textContent.includes('해리 초안'));
  const search = root.querySelector('.projection-filter-search');
  search.value = '#000';
  search.dispatchEvent(new Event('input'));
  tile.dispatchEvent(new Event('click'));
  assert.equal(container.scrollIntoView.mock.callCount(), 1);
  assert.equal(search.value, '');
  assert.match(root.querySelector('[data-projection-title]').textContent, /^#999 /);
  assert.equal(selectProjectionTarget('cube', 99), false);
  assert.equal(fetch.mock.callCount(), 0);
});

test('unavailable projection data leaves explanatory messages and no target to select', t => {
  const { container, table } = controls(t);
  mountProjectionPeriodicTable(project.elements, null);
  assert.equal(mountProjectionSelector(project.elements, null), false);
  assert.match(table.innerHTML, /불러오지 못했습니다/);
  assert.match(container.textContent, /불러오지 못했습니다/);
  assert.equal(selectProjectionTarget('cube', 1), false);
});
