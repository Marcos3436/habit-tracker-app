/**
 * @fileoverview Módulo "Controle de gastos" do hub Rabitures (inspirado no app Despezzas).
 * Permite lançar despesas e receitas, visualizar saldo do mês, gráfico de rosca/pizza interativo
 * por categoria, criar categorias personalizadas e configurar limites mensais com alerta visual.
 */

import { fmtD, keyOf, parseKey, todayN } from '../core/dates.js';
import { ask, esc, uid } from '../core/dom.js';
import { saveHub, state } from '../core/state.js';

const EXP_ICON_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.21 15.89A10 10 0 1 1 8 2.83"></path><path d="M22 12A10 10 0 0 0 12 2v10z"></path></svg>';

const EXP_MONTH_NAMES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

/** Categorias padrão de despesas. */
export const DEFAULT_EXPENSE_CATEGORIES = [
  { id: 'aluguel', name: 'Moradia / Aluguel', type: 'expense', color: '#0a4e3c', icon: '🏠' },
  { id: 'contas', name: 'Contas (Luz, Água, Net)', type: 'expense', color: '#0284c7', icon: '⚡' },
  { id: 'alimentacao', name: 'Alimentação', type: 'expense', color: '#13b67f', icon: '🍽️' },
  { id: 'estudos', name: 'Estudos', type: 'expense', color: '#7c3aed', icon: '📚' },
  { id: 'lazer', name: 'Lazer', type: 'expense', color: '#f59e0b', icon: '🎮' },
  { id: 'transporte', name: 'Transporte', type: 'expense', color: '#14b8a6', icon: '🚌' },
  { id: 'saude', name: 'Saúde', type: 'expense', color: '#ef4444', icon: '🩺' },
  { id: 'assinaturas', name: 'Assinaturas', type: 'expense', color: '#ec4899', icon: '📱' },
  { id: 'outros_desp', name: 'Outros', type: 'expense', color: '#64748b', icon: '📦' },
];

/** Categorias padrão de receitas. */
export const DEFAULT_INCOME_CATEGORIES = [
  { id: 'salario', name: 'Salário', type: 'income', color: '#10b981', icon: '💼' },
  { id: 'freelance', name: 'Freelance / Extras', type: 'income', color: '#0ea5e9', icon: '💻' },
  { id: 'rendimentos', name: 'Rendimentos', type: 'income', color: '#8b5cf6', icon: '📈' },
  { id: 'outros_rec', name: 'Outras receitas', type: 'income', color: '#64748b', icon: '✨' },
];

const EXP_DONUT_RADIUS = 68;

/* ==========================================================================
   1. FUNÇÕES PURAS (testáveis em health.js)
   ========================================================================== */

/**
 * Normaliza a estrutura armazenada em state.hub.data.expenses.
 * @param {any} raw
 * @returns {{entries: Array, customCategories: Array, budgets: Record<string, number>}}
 */
export function normalizeExpensesData(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    entries: Array.isArray(src.entries) ? src.entries : [],
    customCategories: Array.isArray(src.customCategories) ? src.customCategories : [],
    budgets: src.budgets && typeof src.budgets === 'object' && !Array.isArray(src.budgets) ? src.budgets : {},
  };
}

/**
 * Retorna a lista unificada de categorias padrão + personalizadas.
 * @param {Array} [customCategories]
 */
export function getAllExpenseCategories(customCategories = []) {
  const custom = (Array.isArray(customCategories) ? customCategories : []).filter(
    (c) => c && c.id && c.name
  );
  return [...DEFAULT_EXPENSE_CATEGORIES, ...DEFAULT_INCOME_CATEGORIES, ...custom];
}

/**
 * Calcula o resumo financeiro de um mês ('YYYY-MM'), agregando despesas por categoria
 * e avaliando limites mensais. Função pura.
 * @param {Array<{id: string, type: 'expense'|'income', desc: string, amount: number, categoryId: string, date: string}>} entries
 * @param {string} yearMonth Ex.: '2026-12'
 * @param {Array} [categories]
 * @param {Record<string, number>} [budgets]
 */
export function calcExpenseSummary(
  entries = [],
  yearMonth = '',
  categories = getAllExpenseCategories(),
  budgets = {}
) {
  const ym = String(yearMonth || '').slice(0, 7);
  const catMap = new Map();
  for (const c of Array.isArray(categories) ? categories : []) {
    if (c && c.id) catMap.set(c.id, c);
  }
  const safeBudgets = budgets && typeof budgets === 'object' ? budgets : {};

  const filteredEntries = (Array.isArray(entries) ? entries : [])
    .filter((e) => e && typeof e.date === 'string' && (!ym || e.date.startsWith(ym)) && +e.amount > 0)
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (+b.createdAt || 0) - (+a.createdAt || 0));

  let totalIncome = 0;
  let totalExpense = 0;
  const bucket = new Map();

  for (const e of filteredEntries) {
    const amt = Math.round((+e.amount || 0) * 100) / 100;
    if (e.type === 'income') {
      totalIncome += amt;
    } else {
      totalExpense += amt;
      const cid = e.categoryId || 'outros_desp';
      const cur = bucket.get(cid) || { total: 0, count: 0 };
      cur.total += amt;
      cur.count += 1;
      bucket.set(cid, cur);
    }
  }

  totalIncome = Math.round(totalIncome * 100) / 100;
  totalExpense = Math.round(totalExpense * 100) / 100;
  const balance = Math.round((totalIncome - totalExpense) * 100) / 100;

  const byCategory = [...bucket.entries()]
    .map(([id, info]) => {
      const cat = catMap.get(id) || { id, name: 'Outros', color: '#64748b', icon: '📦', type: 'expense' };
      const total = Math.round(info.total * 100) / 100;
      const pct = totalExpense > 0 ? Math.round((total / totalExpense) * 1000) / 10 : 0;
      const budget = Math.max(0, +(safeBudgets[id] || 0));
      const budgetPct = budget > 0 ? Math.round((total / budget) * 100) : 0;
      return {
        id,
        name: cat.name,
        icon: cat.icon || '📦',
        color: cat.color || '#64748b',
        total,
        pct,
        count: info.count,
        budget,
        budgetPct,
        nearBudget: budget > 0 && budgetPct >= 80 && budgetPct < 100,
        overBudget: budget > 0 && budgetPct >= 100,
      };
    })
    .sort((a, b) => b.total - a.total);

  return { yearMonth: ym, totalIncome, totalExpense, balance, byCategory, filteredEntries };
}

/**
 * Converte categorias agrupadas em segmentos prontos para gráfico SVG de rosca/pizza.
 * @param {Array<{id: string, name: string, color: string, total: number, pct: number}>} byCategory
 * @param {number} [radius=68]
 */
export function buildDonutSegments(byCategory = [], radius = EXP_DONUT_RADIUS) {
  const circ = 2 * Math.PI * radius;
  const items = (Array.isArray(byCategory) ? byCategory : []).filter((c) => c && +c.total > 0);
  const grandTotal = items.reduce((acc, c) => acc + +c.total, 0);
  if (!(grandTotal > 0)) return [];

  let offset = 0;
  return items.map((c) => {
    const frac = +c.total / grandTotal;
    const len = frac * circ;
    const seg = {
      id: c.id,
      name: c.name,
      color: c.color || '#64748b',
      pct: c.pct,
      total: c.total,
      length: len,
      dashArray: `${len.toFixed(2)} ${(circ - len).toFixed(2)}`,
      dashOffset: (-offset).toFixed(2),
    };
    offset += len;
    return seg;
  });
}

/* ==========================================================================
   2. UI DO MÓDULO (Controle de gastos)
   ========================================================================== */

const expBRL = (v) =>
  (+v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const expParseNum = (s) => {
  const str = String(s || '').trim();
  const normalized = str.includes(',') ? str.replace(/\./g, '').replace(',', '.') : str;
  return parseFloat(normalized) || 0;
};

function currentYearMonth() {
  return keyOf(todayN()).slice(0, 7);
}

function shiftYearMonth(ym, deltaMonths) {
  const [y, m] = String(ym || currentYearMonth()).split('-').map(Number);
  const d = new Date(y, (m || 1) - 1 + deltaMonths, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function formatYearMonthLabel(ym) {
  const [y, m] = String(ym || currentYearMonth()).split('-').map(Number);
  const name = EXP_MONTH_NAMES[(m || 1) - 1] || '';
  return `${name} de ${y}`;
}

function ensureExpensesStore() {
  const cur = normalizeExpensesData(state.hub.data.expenses);
  state.hub.data.expenses = cur;
  return cur;
}

const expUiState = {
  month: '',
  formType: 'expense',
  selectedCat: '',
  listFilter: 'all',
  showManager: false,
};

function mountExpenses(root, { rerender }) {
  const store = ensureExpensesStore();
  if (!expUiState.month) expUiState.month = currentYearMonth();

  const allCats = getAllExpenseCategories(store.customCategories);
  const expenseCats = allCats.filter((c) => c.type !== 'income');
  const incomeCats = allCats.filter((c) => c.type === 'income');
  const formCats = expUiState.formType === 'income' ? incomeCats : expenseCats;

  const summary = calcExpenseSummary(store.entries, expUiState.month, allCats, store.budgets);
  const segments = buildDonutSegments(summary.byCategory, EXP_DONUT_RADIUS);

  // Se o filtro de categoria não tem mais itens neste mês, limpa
  if (expUiState.selectedCat && !summary.byCategory.some((c) => c.id === expUiState.selectedCat)) {
    expUiState.selectedCat = '';
  }

  const activeCatInfo = expUiState.selectedCat
    ? summary.byCategory.find((c) => c.id === expUiState.selectedCat)
    : null;

  const defaultDate =
    expUiState.month === currentYearMonth() ? keyOf(todayN()) : `${expUiState.month}-01`;

  const catOptions = formCats
    .map((c) => `<option value="${esc(c.id)}">${esc(c.icon || '')} ${esc(c.name)}</option>`)
    .join('');

  const donutSvg = segments.length
    ? `<svg class="exp-donut-svg" viewBox="0 0 180 180" role="img" aria-label="Distribuição de despesas por categoria">
        <circle class="exp-donut-track" cx="90" cy="90" r="${EXP_DONUT_RADIUS}"></circle>
        ${segments
          .map(
            (s) => `<circle
              class="exp-donut-slice ${expUiState.selectedCat === s.id ? 'is-selected' : ''}"
              data-exp-cat="${esc(s.id)}"
              cx="90" cy="90" r="${EXP_DONUT_RADIUS}"
              stroke="${esc(s.color)}"
              stroke-dasharray="${s.dashArray}"
              stroke-dashoffset="${s.dashOffset}"
            ><title>${esc(s.name)}: ${expBRL(s.total)} (${s.pct}%)</title></circle>`
          )
          .join('')}
      </svg>`
    : `<svg class="exp-donut-svg" viewBox="0 0 180 180" aria-hidden="true">
        <circle class="exp-donut-track" cx="90" cy="90" r="${EXP_DONUT_RADIUS}"></circle>
      </svg>`;

  const legendHtml = summary.byCategory.length
    ? summary.byCategory
        .map((c) => {
          const sel = expUiState.selectedCat === c.id;
          const barState = c.overBudget ? 'over' : c.nearBudget ? 'near' : '';
          return `<button type="button" class="exp-cat-row ${sel ? 'is-selected' : ''}" data-exp-cat="${esc(c.id)}">
            <div class="exp-cat-top">
              <span class="exp-cat-name">
                <i class="exp-cat-dot" style="background:${esc(c.color)}"></i>
                <span class="exp-cat-ico">${esc(c.icon)}</span>
                <strong>${esc(c.name)}</strong>
              </span>
              <span class="exp-cat-vals">
                <b>${expBRL(c.total)}</b>
                <small>${c.pct}%</small>
              </span>
            </div>
            ${
              c.budget > 0
                ? `<div class="exp-cat-budget ${barState}">
                    <div class="exp-cat-bar"><i style="width:${Math.min(100, c.budgetPct)}%;background:${
                      c.overBudget ? 'var(--red)' : c.nearBudget ? 'var(--amber)' : c.color
                    }"></i></div>
                    <small>${
                      c.overBudget
                        ? `⚠ Acima do limite (${expBRL(c.budget)} · ${c.budgetPct}%)`
                        : `Limite: ${expBRL(c.budget)} (${c.budgetPct}%)`
                    }</small>
                  </div>`
                : ''
            }
          </button>`;
        })
        .join('')
    : '<p class="hub-empty">Nenhuma despesa lançada neste mês ainda.</p>';

  const visibleEntries = summary.filteredEntries.filter((e) => {
    if (expUiState.selectedCat && e.categoryId !== expUiState.selectedCat) return false;
    if (expUiState.listFilter === 'expense' && e.type !== 'expense') return false;
    if (expUiState.listFilter === 'income' && e.type !== 'income') return false;
    return true;
  });

  const catLookup = new Map(allCats.map((c) => [c.id, c]));
  const entriesHtml = visibleEntries.length
    ? visibleEntries
        .map((e) => {
          const cat = catLookup.get(e.categoryId) || {
            name: e.type === 'income' ? 'Receita' : 'Outros',
            icon: e.type === 'income' ? '💵' : '📦',
            color: '#64748b',
          };
          const isInc = e.type === 'income';
          const dateN = parseKey(e.date);
          const dateTxt = Number.isFinite(dateN) ? fmtD(dateN) : esc(e.date || '');
          return `<div class="exp-item" data-exp-id="${esc(e.id)}">
            <span class="exp-item-ico" style="background:${esc(cat.color)}22;color:${esc(cat.color)}">${esc(cat.icon)}</span>
            <div class="exp-item-body">
              <strong>${esc(e.desc)}</strong>
              <small>${esc(cat.name)} · ${dateTxt}</small>
            </div>
            <span class="exp-item-val ${isInc ? 'inc' : 'dec'}">${isInc ? '+' : '−'} ${expBRL(e.amount)}</span>
            <button type="button" class="hub-icon-btn" data-exp-del="${esc(e.id)}" title="Excluir lançamento">×</button>
          </div>`;
        })
        .join('')
    : '<p class="hub-empty">Nenhum lançamento encontrado para este filtro.</p>';

  const managerHtml = expUiState.showManager
    ? `<section class="hub-card exp-manager">
        <div class="hub-card-head">
          <h3>⚙ Categorias personalizadas e limites mensais</h3>
          <button type="button" class="hub-btn" id="exp-close-mgr">Fechar</button>
        </div>
        <form class="hub-form" id="exp-cat-form">
          <input type="text" id="exp-cat-name" placeholder="Nova categoria (ex.: Pets, Academia)" maxlength="36" required>
          <select id="exp-cat-type">
            <option value="expense">Despesa</option>
            <option value="income">Receita</option>
          </select>
          <input type="text" id="exp-cat-ico" placeholder="Emoji" value="🏷️" maxlength="4" style="width:68px;text-align:center">
          <input type="color" id="exp-cat-color" value="#13b67f" title="Cor da categoria">
          <button type="submit" class="hub-btn primary">＋ Criar categoria</button>
        </form>
        <div class="exp-budget-grid">
          ${expenseCats
            .map((c) => {
              const lim = +(store.budgets[c.id] || 0);
              const isCustom = store.customCategories.some((x) => x.id === c.id);
              return `<div class="exp-budget-item">
                <span><i class="exp-cat-dot" style="background:${esc(c.color)}"></i> ${esc(c.icon)} ${esc(c.name)}</span>
                <div class="exp-budget-ctrl">
                  <input type="number" step="10" min="0" placeholder="Sem limite" value="${lim > 0 ? lim : ''}" data-exp-budget="${esc(c.id)}" aria-label="Limite mensal de ${esc(c.name)}">
                  ${isCustom ? `<button type="button" class="hub-icon-btn" data-exp-delcat="${esc(c.id)}" title="Remover categoria">×</button>` : ''}
                </div>
              </div>`;
            })
            .join('')}
        </div>
      </section>`
    : '';

  root.innerHTML = `<div class="hub-wrap">
    <div class="exp-top-bar">
      <div class="hub-head" style="margin-bottom:0">
        <h2>Controle de gastos</h2>
        <p>Acompanhe receitas, despesas por categoria e limites mensais com gráficos interativos.</p>
      </div>
      <div class="exp-top-actions">
        <div class="exp-month-nav" role="group" aria-label="Selecionar mês">
          <button type="button" class="hub-btn" id="exp-prev-m" title="Mês anterior">‹</button>
          <strong id="exp-month-lbl">${esc(formatYearMonthLabel(expUiState.month))}</strong>
          <button type="button" class="hub-btn" id="exp-next-m" title="Próximo mês">›</button>
          ${expUiState.month !== currentYearMonth() ? '<button type="button" class="hub-btn" id="exp-cur-m">Hoje</button>' : ''}
        </div>
        <button type="button" class="hub-btn ${expUiState.showManager ? 'primary' : ''}" id="exp-toggle-mgr">⚙ Categorias & Limites</button>
      </div>
    </div>

    <div class="exp-kpis">
      <article class="hub-card exp-kpi ${summary.balance >= 0 ? 'pos' : 'neg'}">
        <span class="exp-kpi-lbl">Saldo do mês</span>
        <strong class="exp-kpi-val" id="exp-kpi-balance">${expBRL(summary.balance)}</strong>
        <small>${summary.balance >= 0 ? 'No azul este mês' : 'Despesas acima das receitas'}</small>
      </article>
      <article class="hub-card exp-kpi inc">
        <span class="exp-kpi-lbl">Receitas</span>
        <strong class="exp-kpi-val" id="exp-kpi-income">${expBRL(summary.totalIncome)}</strong>
        <small>Entradas registradas</small>
      </article>
      <article class="hub-card exp-kpi dec">
        <span class="exp-kpi-lbl">Despesas</span>
        <strong class="exp-kpi-val" id="exp-kpi-expense">${expBRL(summary.totalExpense)}</strong>
        <small>${summary.byCategory.length} ${summary.byCategory.length === 1 ? 'categoria' : 'categorias'} com gasto</small>
      </article>
    </div>

    ${managerHtml}

    <form class="hub-card exp-add-form" id="exp-add-form">
      <div class="exp-type-toggle" role="group" aria-label="Tipo do lançamento">
        <button type="button" class="exp-type-btn ${expUiState.formType === 'expense' ? 'active is-dec' : ''}" data-exp-type="expense">− Despesa</button>
        <button type="button" class="exp-type-btn ${expUiState.formType === 'income' ? 'active is-inc' : ''}" data-exp-type="income">+ Receita</button>
      </div>
      <input type="text" id="exp-desc" placeholder="${expUiState.formType === 'income' ? 'Ex.: Salário, Projeto freelance...' : 'Ex.: Conta de luz, Aluguel, Curso...'}" maxlength="70" required>
      <input type="text" id="exp-amount" inputmode="decimal" placeholder="Valor (R$)" required>
      <select id="exp-cat" aria-label="Categoria">${catOptions}</select>
      <input type="date" id="exp-date" value="${esc(defaultDate)}" required>
      <button type="submit" class="hub-btn primary">＋ Lançar</button>
    </form>

    <div class="exp-chart-grid">
      <section class="hub-card exp-donut-card">
        <div class="hub-card-head">
          <h3>Distribuição de despesas</h3>
          ${activeCatInfo ? '<button type="button" class="hub-btn" id="exp-clear-cat">Ver todas</button>' : ''}
        </div>
        <div class="exp-donut-wrap">
          ${donutSvg}
          <div class="exp-donut-center">
            <small>${activeCatInfo ? esc(activeCatInfo.name) : 'Total gasto'}</small>
            <strong>${expBRL(activeCatInfo ? activeCatInfo.total : summary.totalExpense)}</strong>
            ${activeCatInfo ? `<span>${activeCatInfo.pct}% do mês</span>` : ''}
          </div>
        </div>
        <p class="exp-donut-hint">Clique em uma fatia ou categoria para filtrar os lançamentos.</p>
      </section>

      <section class="hub-card exp-legend-card">
        <div class="hub-card-head">
          <h3>Gastos por categoria</h3>
          <span class="hub-muted">${summary.byCategory.length ? `${summary.byCategory.length} ativas` : ''}</span>
        </div>
        <div class="exp-legend-list">${legendHtml}</div>
      </section>
    </div>

    <section class="hub-card exp-list-card">
      <div class="hub-card-head">
        <h3>Lançamentos de ${esc(formatYearMonthLabel(expUiState.month))}</h3>
        <div class="exp-list-filters">
          ${
            activeCatInfo
              ? `<button type="button" class="hub-pill exp-filter-pill" id="exp-clear-cat-2">${esc(activeCatInfo.icon)} ${esc(activeCatInfo.name)} ×</button>`
              : ''
          }
          <button type="button" class="exp-chip ${expUiState.listFilter === 'all' ? 'active' : ''}" data-exp-filter="all">Todos</button>
          <button type="button" class="exp-chip ${expUiState.listFilter === 'expense' ? 'active' : ''}" data-exp-filter="expense">Despesas</button>
          <button type="button" class="exp-chip ${expUiState.listFilter === 'income' ? 'active' : ''}" data-exp-filter="income">Receitas</button>
        </div>
      </div>
      <div class="exp-list">${entriesHtml}</div>
    </section>
  </div>`;

  // Navegação de mês e gerenciador
  root.querySelector('#exp-prev-m').onclick = () => {
    expUiState.month = shiftYearMonth(expUiState.month, -1);
    expUiState.selectedCat = '';
    rerender();
  };
  root.querySelector('#exp-next-m').onclick = () => {
    expUiState.month = shiftYearMonth(expUiState.month, 1);
    expUiState.selectedCat = '';
    rerender();
  };
  const curBtn = root.querySelector('#exp-cur-m');
  if (curBtn) {
    curBtn.onclick = () => {
      expUiState.month = currentYearMonth();
      expUiState.selectedCat = '';
      rerender();
    };
  }
  root.querySelector('#exp-toggle-mgr').onclick = () => {
    expUiState.showManager = !expUiState.showManager;
    rerender();
  };
  const closeMgr = root.querySelector('#exp-close-mgr');
  if (closeMgr) {
    closeMgr.onclick = () => {
      expUiState.showManager = false;
      rerender();
    };
  }

  // Novo lançamento
  root.querySelector('#exp-add-form').onsubmit = (e) => {
    e.preventDefault();
    const desc = root.querySelector('#exp-desc').value.trim();
    const amount = Math.round(expParseNum(root.querySelector('#exp-amount').value) * 100) / 100;
    const categoryId = root.querySelector('#exp-cat').value;
    const date = root.querySelector('#exp-date').value || defaultDate;
    if (!desc || !(amount > 0)) return;
    store.entries.unshift({
      id: uid(),
      type: expUiState.formType,
      desc,
      amount,
      categoryId,
      date,
      createdAt: Date.now(),
    });
    expUiState.month = date.slice(0, 7);
    saveHub();
    rerender();
  };

  // Nova categoria personalizada
  const catForm = root.querySelector('#exp-cat-form');
  if (catForm) {
    catForm.onsubmit = (e) => {
      e.preventDefault();
      const name = root.querySelector('#exp-cat-name').value.trim();
      const type = root.querySelector('#exp-cat-type').value === 'income' ? 'income' : 'expense';
      const icon = root.querySelector('#exp-cat-ico').value.trim() || '🏷️';
      const color = root.querySelector('#exp-cat-color').value || '#13b67f';
      if (!name) return;
      store.customCategories.push({ id: 'cat_' + uid(), name, type, icon, color });
      saveHub();
      rerender();
    };
  }

  // Limites mensais por categoria
  root.querySelectorAll('[data-exp-budget]').forEach((inp) => {
    inp.onchange = () => {
      const cid = inp.dataset.expBudget;
      const v = Math.max(0, Math.round(expParseNum(inp.value) * 100) / 100);
      if (v > 0) store.budgets[cid] = v;
      else delete store.budgets[cid];
      saveHub();
      rerender();
    };
  });

  // Delegação de cliques (tipo, fatias/categorias, filtros, excluir)
  root.onclick = async (e) => {
    const typeBtn = e.target.closest('[data-exp-type]');
    if (typeBtn) {
      expUiState.formType = typeBtn.dataset.expType === 'income' ? 'income' : 'expense';
      rerender();
      return;
    }
    const catEl = e.target.closest('[data-exp-cat]');
    if (catEl) {
      const cid = catEl.dataset.expCat;
      expUiState.selectedCat = expUiState.selectedCat === cid ? '' : cid;
      rerender();
      return;
    }
    if (e.target.closest('#exp-clear-cat') || e.target.closest('#exp-clear-cat-2')) {
      expUiState.selectedCat = '';
      rerender();
      return;
    }
    const flt = e.target.closest('[data-exp-filter]');
    if (flt) {
      expUiState.listFilter = flt.dataset.expFilter;
      rerender();
      return;
    }
    const delBtn = e.target.closest('[data-exp-del]');
    if (delBtn) {
      const id = delBtn.dataset.expDel;
      const item = store.entries.find((x) => x.id === id);
      if (!item || !(await ask(`Excluir "${item.desc}" (${expBRL(item.amount)})?`, 'Excluir'))) return;
      store.entries = store.entries.filter((x) => x.id !== id);
      saveHub();
      rerender();
      return;
    }
    const delCat = e.target.closest('[data-exp-delcat]');
    if (delCat) {
      const cid = delCat.dataset.expDelcat;
      store.customCategories = store.customCategories.filter((c) => c.id !== cid);
      delete store.budgets[cid];
      saveHub();
      rerender();
    }
  };
}

/** Definição do módulo para registro no catálogo do Rabitures. */
export const EXPENSES_MODULE = {
  id: 'expenses',
  name: 'Controle de gastos',
  desc: 'Gerencie despesas e receitas do mês com gráfico de pizza por categoria e limites mensais.',
  icon: EXP_ICON_SVG,
  mount: mountExpenses,
};
