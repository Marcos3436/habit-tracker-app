/**
 * @fileoverview Hub "Rabitures" (antiga aba Relógio): um campo de funcionalidades que o usuário
 * pode adicionar, remover, abrir ou deixar de lado. Barra lateral com os módulos ativos e um
 * catálogo para gerenciar todos eles. Os dados de cada módulo são preservados ao removê-lo.
 */

import { $, ask, esc } from '../core/dom.js';
import { saveHub, state } from '../core/state.js';
import { drawClock, updateFloatingTimer } from './clock.js';
import { EXTRA_MODULES, initHubModules, normalizeHubState, setModulesRerenderHook } from './modules.js';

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
];

export const HUB_MODULE_IDS = HUB_MODULES.map((m) => m.id);

function sanitizeHub() {
  const n = normalizeHubState(state.hub, HUB_MODULE_IDS);
  state.hub.enabled = n.enabled;
  state.hub.active = n.active;
}

function renderHubSidebar() {
  const h = state.hub;
  const items = h.enabled
    .map((id) => HUB_MODULES.find((m) => m.id === id))
    .filter(Boolean)
    .map(
      (m) => `<button type="button" class="clock-nav-item ${h.active === m.id ? 'active' : ''}" id="hub-nav-${esc(m.id)}" data-hub="${esc(m.id)}">
        ${m.icon}<span>${esc(m.name)}</span>
      </button>`
    )
    .join('');

  return `
    <aside class="clock-sidebar" aria-label="Módulos do Rabitures">
      <div class="clock-sidebar-brand">${HUB_GRID_SVG}<span>Rabitures</span></div>
      ${items}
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
    const stored = Array.isArray(h.data[m.id]) && h.data[m.id].length > 0;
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
  root.querySelector('.clock-sidebar').onclick = (e) => {
    const b = e.target.closest('[data-hub]');
    if (!b) return;
    state.hub.active = b.dataset.hub;
    saveHub();
    drawHub();
  };
  mountActive();
}

/**
 * Atualiza o conteúdo vivo do módulo aberto quando o estado global muda (ex.: sincronização).
 * Somente o Relógio depende de dados remotos; os demais são locais e não devem perder o foco ao digitar.
 */
export function refreshHub() {
  if (state.hub.active === 'clock') drawClock();
}

/** Inicializa o hub (lembretes em segundo plano e redesenho de módulos). */
export function initHub() {
  sanitizeHub();
  setModulesRerenderHook((id) => {
    if (state.activeTab === 'clock' && state.hub.active === id) mountActive();
  });
  initHubModules();
}
