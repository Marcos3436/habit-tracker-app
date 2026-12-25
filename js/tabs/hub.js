/**
 * @fileoverview Hub "Rabitures" (antiga aba Relógio): um campo de funcionalidades que o usuário
 * pode adicionar, remover, abrir ou deixar de lado. Barra lateral com os módulos ativos e um
 * catálogo para gerenciar todos eles. Os dados de cada módulo são preservados ao removê-lo.
 */

import { $, ask, esc } from '../core/dom.js';
import { saveHub, state } from '../core/state.js';
import { drawClock, updateFloatingTimer } from './clock.js';
import { EXPENSES_MODULE } from './expenses.js';
import { EXTRA_MODULES, initHubModules, migrateLegacyGoals, normalizeHubState, setModulesRerenderHook } from './modules.js';

const HUB_CLOCK_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><polyline points="12 7 12 12 15.5 14"></polyline></svg>';
const HUB_GRID_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5"></rect><rect x="14" y="3" width="7" height="7" rx="1.5"></rect><rect x="3" y="14" width="7" height="7" rx="1.5"></rect><rect x="14" y="14" width="7" height="7" rx="1.5"></rect></svg>';

/** Catálogo completo de módulos disponíveis no Rabitures. */
export const HUB_MODULES = [
  {
    id: 'clock',
    name: 'Relógio',
    desc: 'Sessões de concentração (foco) e temporizadores, com alarme, meta diária e timer flutuante.',
    icon: HUB_CLOCK_SVG,
    mount: () => drawClock(),
  },
  ...EXTRA_MODULES,
  EXPENSES_MODULE,
];

export const HUB_MODULE_IDS = HUB_MODULES.map((m) => m.id);

let hubDragState = null;
let hubDragJustEndedAt = 0;

/**
 * Aplica uma nova ordem aos módulos ativos, preservando apenas ids válidos e existentes.
 * @param {string[]} enabled Lista atual de módulos ativos
 * @param {string[]} orderedIds Nova ordem desejada
 * @returns {string[]}
 */
export function reorderHubModules(enabled, orderedIds) {
  const current = Array.isArray(enabled) ? enabled : [];
  const next = [];
  for (const id of Array.isArray(orderedIds) ? orderedIds : []) {
    if (current.includes(id) && !next.includes(id)) next.push(id);
  }
  for (const id of current) {
    if (!next.includes(id)) next.push(id);
  }
  return next;
}

function sanitizeHub() {
  // Migra módulos antigos ('finance' e 'year') para o módulo unificado 'goals' sem perder dados
  if (Array.isArray(state.hub.enabled)) {
    state.hub.enabled = state.hub.enabled.map((id) => (id === 'finance' || id === 'year' ? 'goals' : id));
  }
  if (state.hub.active === 'finance' || state.hub.active === 'year') {
    state.hub.active = 'goals';
  }
  if (state.hub.data && (state.hub.data.finance || state.hub.data.year)) {
    migrateLegacyGoals(state.hub.data);
  }
  const n = normalizeHubState(state.hub, HUB_MODULE_IDS);
  state.hub.enabled = n.enabled;
  state.hub.active = n.active;
}

function renderHubSidebar() {
  const h = state.hub;
  const canDrag = h.enabled.length > 1;
  const items = h.enabled
    .map((id) => HUB_MODULES.find((m) => m.id === id))
    .filter(Boolean)
    .map(
      (m) => `<div class="hub-nav-row ${h.active === m.id ? 'active' : ''}" data-hub-row="${esc(m.id)}">
        ${canDrag ? '<b class="hub-grip" title="Arraste para reordenar" aria-hidden="true">⋮⋮</b>' : ''}
        <button type="button" class="clock-nav-item ${h.active === m.id ? 'active' : ''}" id="hub-nav-${esc(m.id)}" data-hub="${esc(m.id)}">
          ${m.icon}<span>${esc(m.name)}</span>
        </button>
      </div>`
    )
    .join('');

  return `
    <aside class="clock-sidebar" aria-label="Módulos do Rabitures">
      <div class="clock-sidebar-brand">${HUB_GRID_SVG}<span>Rabitures</span></div>
      <div class="hub-nav-list" id="hub-nav-list">${items}</div>
      <div class="hub-sidebar-sep"></div>
      <button type="button" class="clock-nav-item ${h.active === 'catalog' ? 'active' : ''}" id="hub-nav-catalog" data-hub="catalog">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
        <span>Adicionar módulo</span>
      </button>
    </aside>`;
}

function renderCatalog(host) {
  const h = state.hub;
  const cards = HUB_MODULES.map((m) => {
    const on = h.enabled.includes(m.id);
    const rawMod = h.data[m.id];
    const stored =
      (Array.isArray(rawMod) && rawMod.length > 0) ||
      (rawMod && typeof rawMod === 'object' && Array.isArray(rawMod.entries) && rawMod.entries.length > 0);
    return `<article class="hub-card hub-mod ${on ? 'is-on' : ''}" data-mod="${esc(m.id)}">
      <div class="hub-mod-icon">${m.icon}</div>
      <div class="hub-mod-body">
        <h3>${esc(m.name)} ${on ? '<span class="hub-pill">Ativo</span>' : ''}</h3>
        <p class="hub-muted">${esc(m.desc)}</p>
        ${!on && stored ? '<p class="hub-muted"><small>Seus dados anteriores estão guardados.</small></p>' : ''}
      </div>
      <div class="hub-row">
        ${
          on
            ? `<button type="button" class="hub-btn primary" data-act="open">Abrir</button>
               <button type="button" class="hub-btn soft-danger" data-act="remove">Remover</button>`
            : `<button type="button" class="hub-btn primary" data-act="add">＋ Adicionar</button>`
        }
      </div>
    </article>`;
  }).join('');

  host.innerHTML = `<div class="hub-wrap">
    <div class="hub-head"><h2>Módulos do Rabitures</h2>
    <p>Escolha o que quer usar. Remover só tira o módulo da barra lateral — seus dados continuam guardados.</p></div>
    <div class="hub-catalog">${cards}</div>
  </div>`;

  host.onclick = async (e) => {
    const btn = e.target.closest('[data-act]');
    const card = e.target.closest('[data-mod]');
    if (!btn || !card) return;
    const id = card.dataset.mod;
    const def = HUB_MODULES.find((m) => m.id === id);
    if (!def) return;
    const act = btn.dataset.act;
    if (act === 'add') {
      if (!state.hub.enabled.includes(id)) state.hub.enabled.push(id);
      state.hub.active = id;
    } else if (act === 'open') {
      state.hub.active = id;
    } else if (act === 'remove') {
      if (!(await ask(`Remover "${def.name}" da barra lateral? Seus dados continuam guardados e você pode adicioná-lo de novo.`, 'Remover'))) return;
      state.hub.enabled = state.hub.enabled.filter((x) => x !== id);
      state.hub.active = 'catalog';
    }
    saveHub();
    drawHub();
  };
}

function mountActive() {
  const host = $('hub-content');
  if (!host) return;
  host.onclick = null;
  const def = HUB_MODULES.find((m) => m.id === state.hub.active);
  if (state.hub.active === 'catalog' || !def) {
    renderCatalog(host);
  } else {
    def.mount(host, { rerender: mountActive });
  }
  updateFloatingTimer();
}

/**
 * Desenha o hub inteiro (barra lateral + módulo aberto) dentro de #clock.
 */
export function drawHub() {
  const root = $('clock');
  if (!root) return;
  sanitizeHub();
  root.innerHTML = `<div class="clock-shell hub-shell">${renderHubSidebar()}<div class="clock-content" id="hub-content"></div></div>`;
  const sidebar = root.querySelector('.clock-sidebar');
  sidebar.onclick = (e) => {
    if (Date.now() - hubDragJustEndedAt < 180) return;
    if (e.target.closest('.hub-grip')) return;
    const b = e.target.closest('[data-hub]');
    if (!b) return;
    state.hub.active = b.dataset.hub;
    saveHub();
    drawHub();
  };
  sidebar.addEventListener('pointerdown', (e) => {
    const g = e.target.closest('.hub-grip');
    if (!g) return;
    e.preventDefault();
    e.stopPropagation();
    const row = g.closest('.hub-nav-row');
    const list = $('hub-nav-list');
    if (!row || !list) return;
    hubDragState = { row, list, y: e.clientY };
    row.classList.add('lift');
    document.body.classList.add('dragging');
  });
  mountActive();
}

/**
 * Atualiza o conteúdo vivo do módulo aberto quando o estado global muda (ex.: sincronização).
 * Somente o Relógio depende de dados remotos; os demais são locais e não devem perder o foco ao digitar.
 */
export function refreshHub() {
  if (state.hub.active === 'clock') drawClock();
}

/** Inicializa o hub (lembretes em segundo plano, drag-and-drop e redesenho de módulos). */
export function initHub() {
  sanitizeHub();
  setModulesRerenderHook((id) => {
    if (state.activeTab === 'clock' && state.hub.active === id) mountActive();
  });

  addEventListener('pointermove', (e) => {
    if (!hubDragState) return;
    const r = hubDragState.row;
    r.style.transform = `translateY(${e.clientY - hubDragState.y}px)`;
    const b = r.getBoundingClientRect();
    const c = b.top + b.height / 2;
    const p = r.previousElementSibling;
    const n = r.nextElementSibling;

    if (
      p &&
      p.classList.contains('hub-nav-row') &&
      c < p.getBoundingClientRect().top + p.offsetHeight / 2
    ) {
      const h = p.offsetHeight;
      r.parentNode.insertBefore(r, p);
      hubDragState.y -= h;
    } else if (
      n &&
      n.classList.contains('hub-nav-row') &&
      c > n.getBoundingClientRect().top + n.offsetHeight / 2
    ) {
      const h = n.offsetHeight;
      r.parentNode.insertBefore(n, r);
      hubDragState.y += h;
    }
    r.style.transform = `translateY(${e.clientY - hubDragState.y}px)`;
  });

  function endHubDrag() {
    if (!hubDragState) return;
    const { list } = hubDragState;
    const ids = [...list.querySelectorAll('.hub-nav-row')].map((x) => x.dataset.hubRow);
    state.hub.enabled = reorderHubModules(state.hub.enabled, ids);
    hubDragState = null;
    hubDragJustEndedAt = Date.now();
    document.body.classList.remove('dragging');
    saveHub();
    drawHub();
  }

  addEventListener('pointerup', endHubDrag);
  addEventListener('pointercancel', endHubDrag);

  initHubModules();
}
