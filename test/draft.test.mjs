import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../docs/' + path, import.meta.url), 'utf8');
const draftKey = 'spellwright-project-draft';
let run = 0;

// Each test loads the real dashboard against an isolated storage and event surface.
async function dashboard(hash = '', store = new Map()) {
  const nodes = new Map(), cancel = [{}, {}], events = {};
  function element(id) {
    if (!nodes.has(id)) nodes.set(id, {
      id, value: '', close() { this.closed = true; }, remove() {}, prepend() {},
      querySelectorAll: () => id === '#editorDialog' ? cancel : [],
      addEventListener(type, fn) { this[type] = fn; }
    });
    return nodes.get(id);
  }
  globalThis.document = {
    querySelector: id => id === '#resetDraftBtn' ? null : element(id),
    querySelectorAll: () => [], getElementById: id => element('#' + id),
    createElement: element, body: { appendChild() {} }
  };
  globalThis.window = { addEventListener(type, fn) { events[type] = fn; }, scrollTo() {} };
  globalThis.location = { hash };
  globalThis.localStorage = {
    getItem: k => store.get(k), setItem: (k,v) => store.set(k,v), removeItem: k => store.delete(k)
  };
  globalThis.fetch = async url => new Response(read(url));
  await import('../docs/app.js?draftTest=' + (++run));
  const save = () => element('#saveBtn').onclick();
  const upload = data => element('#importInput').onchange({ target: { files: [{text: async () => JSON.stringify(data)}] }});
  return { element, events, cancel, save, upload, store };
}

test('stale backup succeeds before deletion and a full store retains the original', async () => {
  const old = JSON.stringify({revision:'old', data:{project:{name:'unique draft'}}});
  const ok = new Map([[draftKey, old]]);
  await dashboard('', ok);
  assert.equal(ok.has(draftKey), false);
  assert.equal(JSON.parse(ok.get(draftKey + '-stale-backup')).project.name, 'unique draft');
  const full = new Map([[draftKey, old]]);
  full.set = () => { throw new DOMException('full', 'QuotaExceededError'); };
  const app = await dashboard('', full);
  assert.equal(full.get(draftKey), old);
  assert.equal(app.element('#saveBtn').disabled, true);
  assert.match(app.element('#view').innerHTML, /Current priorities/);
});

test('cancel and close never submit. Only Apply changes the serialized draft', async () => {
  assert.equal(read('index.html').match(/<button type="button"[^>]*value="cancel"/g).length, 2);
  const { element, cancel, store, save } = await dashboard();
  element('#editId').value = 'circle';
  element('#editDefinition').value = 'new definition';
  element('#editStatus').value = 'confirmed';
  element('#editCategory').value = 'magic';
  const first = () => JSON.parse(store.get(draftKey)).data.systems.find(s => s.id === 'circle');
  for (const button of cancel) {
    button.onclick();
    save();
    assert.notEqual(first().definition, 'new definition');
    assert.ok(element('#editorDialog').closed);
  }
  element('#editorForm').submit({preventDefault() {}});
  save();
  assert.equal(first().definition, 'new definition');
});

test('invalid imports cannot replace the last valid project or break a reload', async () => {
  const { element, store, save, upload } = await dashboard();
  const data = JSON.parse(read('data/project.json'));
  data.project.name = 'Good';
  await upload(data);
  assert.equal(element('#projectName').textContent, 'Good');
  for (const change of [
    p => p.priorities = [], p => p.systems[0].statRef = 'unknown',
    p => p.decisions = [null], p => p.elements[3].relationStudy = {}
  ]) {
    const bad = structuredClone(data);
    bad.project.name = 'Invalid';
    change(bad);
    await upload(bad);
    save();
    assert.equal(JSON.parse(store.get(draftKey)).data.project.name, 'Good');
  }
  assert.equal((await dashboard('', store)).element('#projectName').textContent, 'Good');
});

test('archive updates the draft badge immediately and dates match KST before 09:00', async t => {
  t.mock.timers.enable({apis:['Date'], now:Date.parse('2026-12-24T00:15:00+09:00')});
  const { element, save, store } = await dashboard('#archive');
  element('#dTitle').value = 'Decision';
  element('#decisionForm').onsubmit({preventDefault() {}});
  assert.match(element('#pageFreshness').innerHTML, /로컬 초안/);
  save();
  const data = JSON.parse(store.get(draftKey)).data;
  assert.equal(data.decisions[0].date, '2026-12-24');
  assert.equal(data.project.updatedAt, data.decisions[0].date);
});

test('unassigned story questions in a draft stay visible', async () => {
  const { element, upload } = await dashboard('#questions');
  const data = JSON.parse(read('data/project.json'));
  data.narrative.unresolved.push('미배정 질문 73');
  await upload(data);
  assert.match(element('#view').innerHTML, /미분류 · 1개/);
  assert.match(element('#view').innerHTML, /미배정 질문 73/);
});
