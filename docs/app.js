import { freshnessPageId, freshnessMarkup } from './freshness.js?v=freshness-20261029-1';
import { escapeHtml, section } from './html.js';
import { renderMagicTrials } from './magic-trials-view.js?v=magic-trials-20261024-1';
import { attributeLocation, renderAttributeReference } from './attributes-view.js?v=gochak-rmt-20261024-1';
import { resolveSystem } from './system-resolver.mjs?v=20261011';
import { isNarrativeData, renderStoryWorld, storyLocation, isWikiIndex, isWikiDocument } from './story-world.js?v=dashboard-20261224-1';
import { CATEGORY_ORDER, buildGraphModel, edgePath, layoutGraph } from './graph-model.mjs?v=stat-panel-20260831-1';
import { mountProjectionSelector } from './projection-selector.js?v=solid-origins-20261020-1';
import { mountProjectionPeriodicTable } from './projection-periodic-table.js?v=periodic-grouping-20261020-1';
import { dashboardViewFromHash, dashboardViewHref } from './dashboard-routing.js?v=attributes-20261020-1';

let freshness = null;
let usingLocalDraft = false;
let data;
let relationships;
let statsDocument;
let statsCatalog;
let repositoryRevision;
let projectionReference = null;
let currentView = 'overview';
let dirty = false;

const $ = (q) => document.querySelector(q);
const view = $('#view');
const dialog = $('#editorDialog');

const navItems = [
  ['overview','Overview'], ['story','Story & World'], ['systems','Systems'],
  ['character','Character'], ['attributes','Attributes'], ['projections','Projections'], ['questions','Open Questions'], ['archive','Archive']
];

const THEORY_CARDS = [
  ['속성과 조작 영역', '다섯 속성은 개체 상태·물질·운동·관계·작용 이력처럼 서로 다른 대상을 다룬다.', '정의와 상징, 전투 역할의 단일 원본은 Attributes의 속성별 표제어 문서에서 확인한다.'],
  ['사영도 = 연산자', '사영도는 완성 주문이 아니라 해당 속성의 영역에 적용되는 기본 실행 동사다.', '해리·소외·초조의 개시 연산 16개는 확정, 고착·반추의 27개는 가설이다.'],
  ['개시 → 전개 → 완결', '개시는 속성과 출발 연산을, 전개는 대상·형태·변환·조건·제약·보강을, 완결은 시전 형식을 정한다.', '강도·범위·마나·조건 같은 수치적 조정은 사영도보다 전개 각인의 책임으로 둔다.'],
  ['타입 있는 마법 문법', '각인은 입력과 출력 타입을 가진 함수처럼 취급한다. 문법적으로 연결되지 않는 조합은 구성 단계에서 거부한다.', '무한한 주문을 개별 구현하지 않고 유한한 문법이 큰 조합 공간을 만든다.'],
  ['효과 그래프', '유효한 서클은 Entity, Field, Relation, Boundary, SpatialState, Motion, PossibilityState 같은 공통 객체의 그래프로 변환한다.', '유도 화염구도 별도 스킬 코드가 아니라 열·운동·추적 관계·충돌 조건이 결합된 그래프로 실행한다.'],
  ['구조적 상성', '속성표의 고정 배율보다 동일한 위협에 서로 다른 연산으로 대응하는 구조를 지향한다.', '투사체는 해리로 방어하고, 소외로 소멸시키고, 초조로 감속하고, 고착으로 관계를 구속할 수 있다. 반추는 남은 마법적 작용의 이력을 다룬다.'],
  ['마법 이름', '현상적 이름과 내부 구조를 분리한다. 구조명 → 마법군 → 변형명 → 플레이어 개인명을 겹쳐 사용할 수 있다.', '겉으로 같은 화염구라도 초조 집속식과 소외 전이식은 내부 구조와 카운터가 다를 수 있다.'],
  ['화염구 예시', '같은 현상도 출발 속성에 따라 다른 구현이 가능하다.', '소외는 지정 공간에 화염을 생성하고 초기 운동 상태를 각인으로 지정한다. 초조는 이미 존재하는 물질의 운동·연소 과정을 조작한다.']
];

const DRAFT_KEY = 'spellwright-project-draft';
const STALE_DRAFT_KEY = 'spellwright-project-draft-stale-backup';

async function contentRevision(content) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(content));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

function isProjectData(value) {
  const strings = (item, keys) => keys.every(key => typeof item?.[key] === 'string');
  return Boolean(strings(value?.project, ['name', 'version', 'phase'])
    && Array.isArray(value?.priorities) && value.priorities.length
    && value.priorities.every(p => Number.isInteger(p?.rank) && strings(p, ['title', 'description', 'status']))
    && isNarrativeData(value.narrative)
    && ['statuses', 'systems', 'elements', 'openQuestions', 'mvp', 'decisions']
      .every(key => Array.isArray(value[key]))
    && ['confirmed','review','undecided'].every(id => value.statuses.some(s => s?.id === id))
    && value.statuses.every(s => strings(s, ['id','label','icon']))
    && value.mvp.every(row => strings(row, ['item','value']))
    && value.decisions.every(d => strings(d, ['date','version','title','type','reason']))
    && value.openQuestions.every(q => typeof q === 'string')
    && (value.magicTrials === undefined || (Array.isArray(value.magicTrials) && value.magicTrials.every(t => strings(t, ['title','summary']))))
    && value.systems.every(system => strings(system, ['id','name','status','category'])
      && Array.isArray(system.dependencies) && system.dependencies.every(id => typeof id === 'string')
      && (system.statRef === undefined || statsCatalog.has(system.statRef))
      && (system.senses === undefined || (Array.isArray(system.senses) && system.senses.every(s => strings(s, ['label','definition']))))
      && (system.previousTerms === undefined || Array.isArray(system.previousTerms)))
    && new Set(value.systems.map(s => s.id)).size === value.systems.length
    && value.elements.every(element => ['name', 'solid', 'motto', 'loss', 'meaning']
      .every(key => typeof element?.[key] === 'string')
      && Number.isInteger(element.projectionClasses)
      && typeof element.id === 'string' && /^[a-z0-9-]+$/.test(element.id)
      && typeof element.summary === 'string' && element.summary.length > 0
      && Array.isArray(element.motifIdeas)
      && element.motifIdeas.every(motif => typeof motif === 'string')
      && ['identity', 'attack', 'defense', 'limits'].every(key => typeof element.gameplay?.[key] === 'string'))
    && new Set(value.elements.map(element => element.id)).size === value.elements.length
    && value.elements.every(({ rootFramework: frame, relationStudy: study }) =>
      (!frame || (Array.isArray(frame.pairs) && frame.pairs.every(Boolean)))
      && (!study || (study.philosophy && Array.isArray(study.rmt?.principles)
        && study.rmt.principles.every(g => Array.isArray(g?.candidates) && g.candidates.every(Boolean))
        && [study.representation?.details, study.representation?.primitives, study.candidateHistory?.core,
            study.candidateHistory?.composite, study.candidateHistory?.decisions, study.openQuestions].every(Array.isArray)
        && study.representation.primitives.every(Boolean))))
    && Array.isArray(value.attributeRules?.sequence)
    && ['initiation', 'adjacency', 'interpretation'].every(key => typeof value.attributeRules?.[key] === 'string')
    && Array.isArray(value.attributeRules?.open));
}

function isRelationshipData(value) {
  return Boolean(value
    && ['hierarchy', 'sequence', 'hiddenSystems', 'suppressedDependencies']
      .every(key => Array.isArray(value[key]))
    && value.hierarchy.every(edge => typeof edge?.parent === 'string' && typeof edge.child === 'string')
    && value.sequence.every(edge => typeof edge?.from === 'string' && typeof edge.to === 'string'));
}

async function load() {
  freshness = await fetch('./data/freshness.json', {cache:'no-store'})
    .then(response => response.ok ? response.json() : null).catch(() => null);
  const [projectResponse, relationshipResponse, statsResponse, projectionContext] = await Promise.all([
    fetch('./data/project.json', { cache: 'no-store' }),
    fetch('./data/relationships.json', { cache: 'no-store' }),
    fetch('./data/stats.json', { cache: 'no-store' }),
    Promise.all([
      fetch('./data/projections.json', { cache: 'no-store' }),
      fetch('./data/projection-views.json', { cache: 'no-store' })
    ]).then(async ([projections, views]) =>
      projections.ok && views.ok ? {
        projectionData: await projections.json(),
        viewData: await views.json()
      } : null
    ).catch(() => null)
  ]);
  if (!projectResponse.ok || !relationshipResponse.ok || !statsResponse.ok) {
    throw new Error('Failed to load dashboard data');
  }
  const [projectSource, statsSource] = await Promise.all([projectResponse.text(), statsResponse.text()]);
  const remote = JSON.parse(projectSource);
  projectionReference = projectionContext;
  relationships = await relationshipResponse.json();
  statsDocument = JSON.parse(statsSource);
  statsCatalog = new Map((statsDocument.stats || []).map(item => [item.id, item]));
  if (!isProjectData(remote) || !isRelationshipData(relationships)) {
    throw new Error('Invalid dashboard data');
  }
  repositoryRevision = await contentRevision(projectSource + '\n' + statsSource);
  data = remote;
  try {
    const draft = localStorage.getItem(DRAFT_KEY);
    if (draft) {
      const parsed = JSON.parse(draft);
      if (parsed?.revision === repositoryRevision && isProjectData(parsed.data)) {
        data = parsed.data;
        usingLocalDraft = true;
      } else {
        localStorage.setItem(STALE_DRAFT_KEY, JSON.stringify(parsed?.data ?? parsed));
        localStorage.removeItem(DRAFT_KEY);
      }
    }
  } catch {
    // Keep the original intact, even if a second copy exceeds the storage quota.
    $('#saveBtn').disabled = true;
    toast('초안을 읽거나 백업하지 못해 덮어쓰기를 차단했습니다. 기존 초안은 보존됩니다.');
  }

  renderHeader();
  currentView = dashboardViewFromHash(location.hash);
  renderNav();
  render();

  if (!document.querySelector('#resetDraftBtn')) {
    const btn = document.createElement('button');
    btn.id = 'resetDraftBtn';
    btn.className = 'ghost';
    btn.textContent = 'Use repository data';
    btn.onclick = () => {
      localStorage.removeItem(DRAFT_KEY);
      location.reload();
    };
    document.querySelector('.sidebar-footer').prepend(btn);
  }
}

function renderHeader() {
  $('#projectName').textContent = data.project.name;
  $('#version').textContent = `${data.project.version} · ${data.project.phase}`;
}

function renderNav() {
  $('#nav').innerHTML = navItems
    .map(([id,label]) => `<a class="nav-btn ${id===currentView?'active':''}" href="${dashboardViewHref(id)}" data-view="${id}"${id===currentView?' aria-current="page"':''}>${label}</a>`)
    .join('');
}

function statusMeta(id) {
  return data.statuses.find(s => s.id === id) || {icon:'?',label:id};
}

function statusBadge(id) {
  const s = statusMeta(id);
  return `<span class="status ${escapeHtml(id)}">${escapeHtml(s.icon)} ${escapeHtml(s.label)}</span>`;
}

function categoryLabel(id) {
  return ({
    magic:'Magic',
    combat:'Combat',
    character:'Character',
    attribute:'Attribute',
    roguelite:'Roguelite',
    legacy:'Legacy'
  })[id] || id;
}

function render() {
  const fn = ({
    overview:renderOverview,
    story:renderStory,
    systems:renderSystems,
    character:renderCharacter,
    attributes:renderAttributes,
    projections:renderProjections,
    questions:renderQuestions,
    archive:renderArchive
  })[currentView];
  fn();
  if (currentView !== 'story') renderFreshness();
}

function renderFreshness(storyRoute) {
  const id = freshnessPageId(currentView, location.hash, storyRoute);
  document.getElementById('pageFreshness').innerHTML = freshnessMarkup(freshness?.pages?.[id], usingLocalDraft || dirty);
}

function renderOverview() {
  const counts = Object.fromEntries(
    data.statuses.map(s => [s.id, data.systems.filter(x => x.status===s.id).length])
  );

  view.innerHTML = `
    <div class="grid cols-4">
      <div class="card metric"><span>Confirmed systems</span><strong>${counts.confirmed}</strong></div>
      <div class="card metric"><span>Open / review</span><strong>${counts.undecided + counts.review}</strong></div>
      <div class="card metric"><span>Projection classes</span><strong>${data.elements.reduce((a,e)=>a+e.projectionClasses,0)}</strong></div>
      <div class="card metric"><span>Current priority</span><strong>P${data.priorities[0].rank}</strong></div>
    </div>
    ${section('Core identity', data.project.updatedAt)}
    <div class="card">
      <p class="core-statement">${escapeHtml(data.project.coreStatement)}</p>
      <p class="muted" style="margin:16px 0 0">MVP question · ${escapeHtml(data.project.mvpQuestion)}</p>
    </div>
    ${section('Current priorities','세부 시스템은 Systems 관계 맵에서 확인')}
    <div class="grid cols-2">${data.priorities.map(priorityCard).join('')}</div>
    ${section('Recent decisions')}
    <div class="card timeline">${data.decisions.slice(0,4).map(decisionRow).join('')}</div>
    ${section('MVP scope',data.project.mvpQuestion)}
    <div class="card"><table class="table"><tbody>${data.mvp.map(x=>`<tr><th>${escapeHtml(x.item)}</th><td>${escapeHtml(x.value)}</td></tr>`).join('')}</tbody></table></div>
  `;
}

let wikiIndex;
const wikiDocuments = new Map();
let storyRequest = 0;
async function fetchWikiFile(name) {
  const response = await fetch('./data/wiki/' + name + '.json', { cache: 'no-store' });
  if (!response.ok) throw new Error('Wiki document unavailable');
  return response.json();
}

async function renderStory() {
  const request = ++storyRequest;
  const hash = location.hash;
  document.getElementById('pageFreshness').textContent = '';
  view.innerHTML = '<p role="status">문서를 불러오고 있어요…</p>';
  try {
    if (!wikiIndex) {
      const index = await fetchWikiFile('index');
      if (!isWikiIndex(index)) throw new Error('Invalid wiki index');
      wikiIndex = index;
    }
    const route = storyLocation(hash, wikiIndex);
    let article;
    if (route.article && wikiIndex.documents.some(d => d.id === route.article)) {
      article = wikiDocuments.get(route.article);
      if (!article) {
        article = await fetchWikiFile(route.article);
        if (article.id !== route.article || !isWikiDocument(article, wikiIndex)) throw new Error('Invalid wiki document');
        wikiDocuments.set(route.article, article);
      }
    }
    if (request !== storyRequest || currentView !== 'story' || location.hash !== hash) return;
    view.innerHTML = renderStoryWorld(data.narrative, wikiIndex, route, article);
    renderFreshness(route);
    const search = document.getElementById('wikiSearch');
    if (search) search.addEventListener('input', () => {
      const query = search.value.trim().toLowerCase();
      let count = 0;
      for (const card of view.querySelectorAll('.wiki-document')) {
        card.hidden = !card.dataset.search.includes(query);
        if (!card.hidden) count++;
      }
      for (const category of view.querySelectorAll('.wiki-category')) category.hidden = !category.querySelector('.wiki-document:not([hidden])');
      document.getElementById('wikiSearchCount').textContent = count + '개 문서';
      document.getElementById('wikiNoResults').hidden = count !== 0;
    });
    const target = route.target && document.getElementById(route.target);
    if (target && view.contains(target)) {
      target.scrollIntoView({ block: 'start' });
      target.focus({ preventScroll: true });
    } else {
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
      document.getElementById('wiki-title')?.focus({ preventScroll: true });
    }
  } catch (error) {
    console.error('Story wiki rendering failed:', error);
    if (request !== storyRequest || currentView !== 'story' || location.hash !== hash) return;
    view.innerHTML = '<div class="card"><h2>문서를 불러오지 못했어요</h2><p>연결 상태를 확인한 뒤 다시 시도해 주세요.</p><button id="wikiRetry">다시 시도</button> <a href="#story">전체 문서</a></div>';
    document.getElementById('wikiRetry').onclick = renderStory;
  }
}

function priorityCard(p) {
  return `<div class="card priority"><div class="rank">${escapeHtml(p.rank)}</div><div><h3>${escapeHtml(p.title)}</h3><p>${escapeHtml(p.description)}</p></div>${statusBadge(p.status)}</div>`;
}

function decisionRow(d) {
  return `<div class="decision"><div class="date">${escapeHtml(d.date)}<br>${escapeHtml(d.version)}</div><div class="type">${escapeHtml(d.type)}</div><div><h3>${escapeHtml(d.title)}</h3><p>${escapeHtml(d.reason)}</p></div></div>`;
}

function activeSystems() {
  return data.systems.filter(x => x.category !== 'legacy' && x.status !== 'rejected')
    .map(system => resolveSystem(system, statsCatalog));
}

function renderSystems() {
  view.innerHTML = `
    <div class="toolbar">
      <input id="search" placeholder="시스템 검색…" />
      <select id="statusFilter"><option value="">모든 상태</option>${data.statuses.filter(s=>s.id!=='rejected').map(s=>`<option value="${escapeHtml(s.id)}">${escapeHtml(s.icon)} ${escapeHtml(s.label)}</option>`).join('')}</select>
      <select id="categoryFilter"><option value="">모든 카테고리</option>${CATEGORY_ORDER.map(c=>`<option value="${c}">${categoryLabel(c)}</option>`).join('')}</select>
    </div>
    <div class="map-note"><span>위 → 아래 = 관계 흐름</span><span>실선 = 상하위 · 점선 = 기능 의존 · 파선 = 단계 순서</span></div>
    <div id="systemMap"></div>
    ${section('마법 재현 검증', '외부 작품 기술 9건 · 펼쳐서 연산과 미결 사항 확인')}
    ${renderMagicTrials(data.magicTrials || [])}
    ${section('Combat design order', '전투의 핵심 판단 과정')}
    <div class="card"><p class="core-statement" style="font-size:15px">상황 파악 → 속성 선택 → 사영 선택 → 각인 구성 → 각인력 검사 → 카르마 확인 → 위험 판단 → 영창</p></div>
    ${section('Magic theory', '전투와 마법 구현 원리')}
    <div class="theory-grid">${THEORY_CARDS.map(([title, body, note]) => `
      <article class="card theory-card"><h3>${escapeHtml(title)}</h3><p>${escapeHtml(body)}</p><p class="theory-note">${escapeHtml(note)}</p></article>`).join('')}</div>
    <p class="muted">능력치·직업안은 <a href="#character">Character</a>, 속성의 상징·조작 영역은 <a href="#attributes">Attributes</a>, 개별 사영도는 <a href="#projections">Projections</a>에서 관리해요.</p>`;

  const refresh = () => {
    const q = $('#search').value.trim().toLowerCase();
    const st = $('#statusFilter').value;
    const cat = $('#categoryFilter').value;
    const list = activeSystems().filter(x => {
      const haystack = `${x.name} ${x.definition || ''} ${x.details || ''}`.toLowerCase();
      return (!q || haystack.includes(q)) && (!st || x.status===st) && (!cat || x.category===cat);
    });
    renderSystemMap($('#systemMap'), list);
  };

  ['search','statusFilter','categoryFilter'].forEach(id => $(`#${id}`).oninput = refresh);
  refresh();
}

function categoryLegend(systems) {
  const categories = new Set(systems.map(system => system.category));
  return CATEGORY_ORDER
    .filter(category => categories.has(category))
    .map(category => `<span class="category-legend ${category}"><i></i>${categoryLabel(category)}</span>`)
    .join('');
}

function renderSystemMap(container, systems) {
  const model = buildGraphModel(systems, relationships);
  if (!model.systems.length) {
    container.innerHTML = '<div class="map-empty">일치하는 시스템이 없다.</div>';
    return;
  }

  const layout = layoutGraph(model);
  const prefix = container.id || 'systemMap';
  const edgeHtml = model.edges.map((edge, index) => {
    const marker = edge.kind === 'hierarchy'
      ? `url(#${prefix}-hierarchy-arrow)`
      : edge.kind === 'sequence'
        ? `url(#${prefix}-sequence-arrow)`
        : `url(#${prefix}-dependency-arrow)`;
    const markerStart = edge.mutual ? ` marker-start="${marker}"` : '';
    return `<path class="compact-edge ${edge.kind}${edge.mutual ? ' mutual' : ''}"
      data-from="${escapeHtml(edge.from)}" data-to="${escapeHtml(edge.to)}"
      d="${edgePath(edge, layout, index)}"${markerStart} marker-end="${marker}" />`;
  }).join('');

  const nodeHtml = model.systems.map(system => {
    const position = layout.nodes.get(system.id);
    const status = statusMeta(system.status);
    return `<button class="compact-node" data-id="${escapeHtml(system.id)}"
      data-category="${escapeHtml(system.category)}"
      style="left:${position.x}px;top:${position.y}px;width:${position.w}px;height:${position.h}px">
      <span class="compact-node-kicker">
        <span class="compact-category">${escapeHtml(categoryLabel(system.category))}</span>
        <span class="compact-status">${escapeHtml(status.icon)} ${escapeHtml(status.label)}</span>
      </span>
      <strong>${escapeHtml(system.name)}</strong>
      <small>${escapeHtml(system.definition || '')}</small>
    </button>`;
  }).join('');

  container.innerHTML = `
    <div class="compact-map-root">
      <div class="compact-legend">
        <div class="relation-legend">
          <span class="solid-sample">상하위</span>
          <span class="dash-sample">기능 의존</span>
          <span class="sequence-sample">단계 순서</span>
        </div>
        <div class="category-legends">${categoryLegend(model.systems)}</div>
      </div>
      <div class="compact-map-scroll">
        <div class="compact-map" style="width:${layout.width}px;height:${layout.height}px">
          ${layout.isolatedTop === null ? '' : `<div class="isolated-label" style="top:${layout.isolatedTop}px">현재 관계선 없음</div>`}
          <svg class="compact-lines" viewBox="0 0 ${layout.width} ${layout.height}" aria-hidden="true">
            <defs>
              <marker id="${prefix}-hierarchy-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto">
                <path d="M0,0 L10,5 L0,10 Z" class="hierarchy-arrow" />
              </marker>
              <marker id="${prefix}-dependency-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M0,1 L9,5 L0,9 Z" class="dependency-arrow" />
              </marker>
              <marker id="${prefix}-sequence-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                <path d="M0,1 L9,5 L0,9 Z" class="sequence-arrow" />
              </marker>
            </defs>
            ${edgeHtml}
          </svg>
          ${nodeHtml}
        </div>
      </div>
    </div>`;

  bindMapInteractions(container.querySelector('.compact-map-root'), model.edges);
}

function bindMapInteractions(root, edges) {
  const nodes = [...root.querySelectorAll('.compact-node')];
  const edgeElements = [...root.querySelectorAll('.compact-edge')];

  const clear = () => {
    root.classList.remove('relation-focus-active');
    nodes.forEach(node => node.classList.remove('focus', 'dim'));
    edgeElements.forEach(edge => edge.classList.remove('focus', 'dim'));
  };

  const focus = id => {
    const related = new Set([id]);
    edges.forEach(edge => {
      if (edge.from === id) related.add(edge.to);
      if (edge.to === id) related.add(edge.from);
    });
    root.classList.add('relation-focus-active');
    nodes.forEach(node => {
      const active = related.has(node.dataset.id);
      node.classList.toggle('focus', active);
      node.classList.toggle('dim', !active);
    });
    edgeElements.forEach(edge => {
      const direct = edge.dataset.from === id || edge.dataset.to === id;
      edge.classList.toggle('focus', direct);
      edge.classList.toggle('dim', !direct);
    });
  };

  nodes.forEach(node => {
    node.addEventListener('mouseenter', () => focus(node.dataset.id));
    node.addEventListener('mouseleave', clear);
    node.addEventListener('focus', () => focus(node.dataset.id));
    node.addEventListener('blur', event => {
      const next = event.relatedTarget?.closest?.('.compact-node[data-id]');
      if (next && root.contains(next)) focus(next.dataset.id);
      else clear();
    });
    node.addEventListener('click', () => openEditor(node.dataset.id));
  });
}
function systemCard(s) {
  return `<article class="card system-card" data-id="${escapeHtml(s.id)}">
    ${statusBadge(s.status)}
    <h3>${escapeHtml(s.name)}</h3>
    <p>${escapeHtml(s.definition)}</p>
    <div class="meta">
      <span>${escapeHtml(categoryLabel(s.category))}</span>
      <span>·</span>
      <span>${escapeHtml(s.lastModifiedAt || s.lastModified + ' · 날짜 미기록')}</span>
      ${s.dependencies?.length ? `<span>· ${escapeHtml(s.dependencies.length)} deps</span>` : ''}
    </div>
  </article>`;
}

function bindSystemCards() {
  document.querySelectorAll('.system-card').forEach(card => {
    card.onclick = () => openEditor(card.dataset.id);
  });
}

function renderAttributes() {
  view.innerHTML = renderAttributeReference(data, location.hash, projectionReference);
  const targetId = attributeLocation(location.hash).target;
  if (!targetId) return;
  const target = view.querySelector(`[id="${targetId}"]`);
  if (target) {
    target.scrollIntoView({ block: 'start' });
    target.focus({ preventScroll: true });
  }
}

function renderProjections() {
  view.innerHTML = `${section('Projection periodic table','H = 최외곽 정점 수 · P = Convex Hull 층수 · X = 속성별 기준축을 적용한 전역 사영 ID #000–#999')}
    <p class="muted">5대속성의 모티프·상징·전투 역할은 <a href="#attributes">Attributes</a>의 개별 표제어에서 확인할 수 있어요. 해리 4개·소외 6개·초조 6개의 개시 연산은 확정했으며, 고착·반추의 나머지 27개 역할명은 검토 중인 가설입니다.</p>
    <nav class="attribute-term-nav" aria-label="5대속성 정의 바로가기">${data.elements.map(element => `<a href="#attributes/wiki/${encodeURIComponent(element.id)}">${escapeHtml(element.name)}</a>`).join('')}</nav>
    <div id="projectionPeriodicTable"></div>
    ${section('Projection simulation','정다면체 선택 → 좌우 드래그 · 방향키 · #nnn 사영 번호로 전환')}
    <div id="projectionSimulation"></div>
    <p class="muted">사영 연산자와 관련된 마법 규칙은 <a href="#systems">Systems</a>에서 관리해요.</p>`;
  mountProjectionPeriodicTable(data.elements);
  mountProjectionSelector();
}

let characterDataPromise;
async function renderCharacter() {
  view.innerHTML = `${section('Character', '능력치와 직업 초안을 한곳에서 확인')}
    <div class="card"><p class="muted">캐릭터 설계 데이터를 불러오는 중…</p></div>`;
  try {
    characterDataPromise ||= Promise.all([
      Promise.resolve(statsDocument),
      fetch('./data/classes.json', { cache: 'no-store' }).then(response => {
        if (!response.ok) throw new Error('Classes load failed');
        return response.json();
      })
    ]);
    const [statsData, classesData] = await characterDataPromise;
    if (currentView !== 'character') return;
    if (!Array.isArray(statsData.stats) || !Array.isArray(classesData.classes)) throw new Error('Invalid character data');
    const stats = [...statsData.stats].sort((left,right) => left.order - right.order);
    const regular = classesData.classes.filter(item => item.id !== classesData.assignmentRule.potential.classId);
    const potential = classesData.classes.find(item => item.id === classesData.assignmentRule.potential.classId);
    const statCard = stat => `<article class="card system-card"><span class="status confirmed">확정</span>
      <h3>${escapeHtml(stat.name)}</h3><p>${escapeHtml(stat.details)}</p>
      <div class="meta"><span>${escapeHtml(stat.role)}</span></div></article>`;
    const classCard = item => `<article class="card system-card"><span class="status review">검토 중</span>
      <h3>${escapeHtml(item.name)} <small class="muted">${escapeHtml(item.englishName)}</small></h3>
      <p class="muted">${escapeHtml(item.stats.join(' + '))}</p>
      <p><strong>${escapeHtml(item.mechanic)}</strong> · ${escapeHtml(item.mechanicDescription)}</p>
      <p>${escapeHtml(item.playstyle)}</p></article>`;
    view.innerHTML = `
      ${section('Character stats', '체력 · 마력 · 서클 · 각인력 · 통찰력 · 정신력 · 잠재력')}
      <div class="card"><p>런 시작 시 여섯 기초 스탯에 포인트를 분배하고, 남은 포인트는 잠재력으로 전환해요.</p>
      <p class="muted">스탯 마지막 정리: ${escapeHtml(statsData.updatedAt)} · 직업 마지막 정리: ${escapeHtml(classesData.updatedAt)}</p></div>
      <div class="card"><table class="table"><thead><tr><th>#</th><th>능력치</th><th>역할</th></tr></thead>
      <tbody>${stats.map(stat=>`<tr><td>${stat.order}</td><td>${escapeHtml(stat.name)}</td><td>${escapeHtml(stat.role)}</td></tr>`).join('')}</tbody></table></div>
      <div class="system-grid">${stats.map(statCard).join('')}</div>
      ${section('Classes', '15개 일반 직업 + 잠재력 특수 직업 1개 · 모두 검토 중')}
      <div class="card"><p>${escapeHtml(classesData.assignmentRule.summary)}</p></div>
      <div class="system-grid">${regular.map(classCard).join('')}</div>
      ${potential ? `${section('Potential class')}<div class="system-grid">${classCard(potential)}</div>
        <p class="muted">${escapeHtml(classesData.assignmentRule.potential.note)}</p>` : ''}`;
  } catch (error) {
    characterDataPromise = null;
    if (currentView === 'character') {
      view.innerHTML = `${section('Character')}<div class="card">캐릭터 데이터를 불러오지 못했어요.</div>`;
    }
    console.error(error);
  }
}

function renderArchive() {
  view.innerHTML = `${section('Decision log','결정을 삭제하지 않고 이유와 함께 축적')}
    <div class="card timeline">${data.decisions.map(decisionRow).join('')}</div>
    ${section('Graveyard','폐기된 설계도 변경 이력으로 보존')}
    <div class="system-grid">${data.systems.filter(x=>x.status==='rejected').map(systemCard).join('')}</div>
    ${section('Add decision')}
    <form class="card" id="decisionForm">
      <div class="grid cols-2">
        <label>제목<input id="dTitle" required></label>
        <label>유형<input id="dType" value="rule"></label>
      </div>
      <label>이유<textarea id="dReason" rows="4" required></textarea></label>
      <button type="submit">Add decision</button>
    </form>`;

  $('#decisionForm').onsubmit = e => {
    e.preventDefault();
    data.decisions.unshift({
      date:todayKST(),
      version:data.project.version,
      title:$('#dTitle').value,
      type:$('#dType').value,
      reason:$('#dReason').value
    });
    markDirty();
    render();
  };
  bindSystemCards();
}

function renderQuestions() {
  const narrative = data.narrative || {};
  const worldQuestions = narrative.unresolved || [];
  const groups = [...(narrative.questionGroups || [])];
  const grouped = new Set(groups.flatMap(group => group.indices));
  const missing = worldQuestions.map((_, i) => i).filter(i => !grouped.has(i));
  if (missing.length && groups.length) groups.push({ title:'미분류', indices:missing });
  view.innerHTML = `${section('Open questions','게임 시스템과 세계관의 미결정 사항을 통합 관리')}
    ${section('Game systems', `${data.openQuestions.length}개`)}
    <div class="question-list">${data.openQuestions.map((q,i)=>`<div class="question"><span class="muted">${String(i+1).padStart(2,'0')}</span> &nbsp;${escapeHtml(q)}</div>`).join('')}</div>
    ${section('Story & World', `${worldQuestions.length}개`)}
    ${groups.map(group => `<details class="card question-group">
      <summary>${escapeHtml(group.title)} · ${group.indices.length}개</summary>
      <ol>${group.indices.map(index=>`<li>${escapeHtml(worldQuestions[index])}</li>`).join('')}</ol>
    </details>`).join('') || `<div class="question-list">${worldQuestions.map(q=>`<div class="question">${escapeHtml(q)}</div>`).join('')}</div>`}`;
}

function renderEditorExtra(item) {
  const dependencies = (item.dependencies || [])
    .map(id => data.systems.find(s => s.id === id))
    .filter(Boolean)
    .map(s => s.name);

  const dependents = data.systems
    .filter(s => (s.dependencies || []).includes(item.id) && s.category !== 'legacy')
    .map(s => s.name);

  const senses = item.senses?.length
    ? `<div class="detail-block">
        <h3>용례</h3>
        ${item.senses.map(s => `<div class="detail-sense"><strong>${escapeHtml(s.label)}</strong><p>${escapeHtml(s.definition)}</p></div>`).join('')}
      </div>`
    : '';

  const previousTerms = item.previousTerms?.length
    ? `<div class="detail-row"><span>이전 용어</span><strong>${item.previousTerms.map(escapeHtml).join(' · ')}</strong></div>`
    : '';

  return `
    <div class="detail-block">
      <h3>관계</h3>
      <div class="detail-row"><span>의존함</span><strong>${dependencies.length ? dependencies.map(escapeHtml).join(' · ') : '없음'}</strong></div>
      <div class="detail-row"><span>참조됨</span><strong>${dependents.length ? dependents.map(escapeHtml).join(' · ') : '없음'}</strong></div>
    </div>
    <div class="detail-block">
      <h3>속성</h3>
      <div class="detail-row"><span>도입</span><strong>${escapeHtml(item.introduced || '-')}</strong></div>
      <div class="detail-row"><span>최종 수정일</span><strong>${escapeHtml(item.lastModifiedAt || '기록 없음')}</strong></div>
      ${item.statRef ? `<div class="detail-row"><span>정의 원본</span><strong>Character · ${escapeHtml(item.statRef)}</strong></div>` : ''}
      ${previousTerms}
    </div>
    ${senses}
  `;
}

function openEditor(id) {
  const item = data.systems.find(x=>x.id===id);
  $('#editId').value = id;
  $('#editorTitle').textContent = item.name;
  $('#editStatus').innerHTML = data.statuses
    .map(s=>`<option value="${escapeHtml(s.id)}" ${s.id===item.status?'selected':''}>${escapeHtml(s.icon)} ${escapeHtml(s.label)}</option>`)
    .join('');
  const display = resolveSystem(item, statsCatalog);
  $('#editDefinition').value = display.definition || '';
  $('#editDetails').value = display.details || display.definition || '';
  $('#editDefinition').readOnly = Boolean(item.statRef);
  $('#editDetails').readOnly = Boolean(item.statRef);
  $('#editCategory').value = item.category;
  $('#editVersion').value = item.lastModified;
  $('#editorExtra').innerHTML = (item.statRef ? '<p class="muted">스탯 설명은 Character의 정식 데이터에서 관리해요. 여기서는 읽기 전용이에요.</p>' : '') + renderEditorExtra(item);
  dialog.showModal();
}

for (const cancel of dialog.querySelectorAll('button[value="cancel"]')) {
  cancel.onclick = () => dialog.close();
}

$('#editorForm').addEventListener('submit', e => {
  e.preventDefault();
  const item = data.systems.find(x=>x.id===$('#editId').value);
  item.status = $('#editStatus').value;
  if (!item.statRef) {
    item.definition = $('#editDefinition').value.trim();
    item.details = $('#editDetails').value.trim();
  } else {
    delete item.definition;
    delete item.details;
  }
  item.category = $('#editCategory').value.trim();
  item.lastModified = $('#editVersion').value.trim() || data.project.version;
  item.lastModifiedAt = todayKST();
  markDirty();
  dialog.close();
  render();
});

function todayKST() {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
}

function markDirty() {
  usingLocalDraft = true;
  data.project.updatedAt = todayKST();
  dirty = true;
  $('#saveBtn').textContent = 'Save local draft *';
}

function toast(message) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = message;
  document.body.appendChild(t);
  setTimeout(()=>t.remove(),1800);
}

$('#saveBtn').onclick = () => {
  if (!data || $('#saveBtn').disabled) return;
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ revision: repositoryRevision, data }));
  } catch {
    toast('저장 공간을 확인하거나 Export JSON으로 초안을 보관하세요.');
    return;
  }
  dirty = false;
  $('#saveBtn').textContent = 'Save local draft';
  toast('Saved as local draft');
};

$('#exportBtn').onclick = () => {
  const blob = new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'project.json';
  a.click();
  URL.revokeObjectURL(a.href);
};

$('#importInput').onchange = async e => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const imported = JSON.parse(await file.text());
    if (!isProjectData(imported)) throw new Error('Invalid project data');
    const previous = data;
    data = imported;
    try {
      render();
    } catch (error) {
      data = previous;
      render();
      throw error;
    }
    markDirty();
    renderHeader();
    if (currentView !== 'story') renderFreshness();
    toast('Imported — save as local draft or commit JSON');
  } catch {
    toast('프로젝트 JSON을 확인하세요. 기존 데이터를 유지했습니다.');
  } finally {
    e.target.value = '';
  }
};

window.addEventListener('hashchange', () => {
  const nextView = dashboardViewFromHash(location.hash);
  if (nextView === currentView && nextView !== 'story' && nextView !== 'attributes') return;
  currentView = nextView;
  renderNav();
  if (data) render();
  const withinArticle = nextView === 'attributes' && attributeLocation(location.hash).target;
  const withinStory = nextView === 'story' && storyLocation(location.hash).target;
  if (!withinArticle && !withinStory) window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
});

window.addEventListener('beforeunload',e=>{
  if (dirty) {
    e.preventDefault();
    e.returnValue='';
  }
});

await load();
