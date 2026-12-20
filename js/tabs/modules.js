/**
 * @fileoverview Módulos extras do hub "Rabitures": Dias sem (hábitos evitados), Metas financeiras,
 * Anotações, Metas do ano e Tarefas/Lembretes.
 *
 * Cada módulo é um objeto { id, name, desc, icon, mount(root, ctx) } e guarda seus dados em
 * `state.hub.data[id]` (localStorage; pronto para sincronizar com a nuvem no futuro).
 * As regras de negócio ficam em funções puras exportadas (testáveis no health check).
 */

import { fmtD, keyOf, parseKey, todayN } from '../core/dates.js';
import { ask, esc, uid } from '../core/dom.js';
import { saveHub, state } from '../core/state.js';
import { sendWindowsNotification } from './clock.js';

/* ==========================================================================
   1. FUNÇÕES PURAS
   ========================================================================== */

/** Marcos (em dias) comemorados no contador de dias sem um hábito. */
export const QUIT_MILESTONES = [1, 3, 7, 14, 21, 30, 60, 90, 120, 180, 270, 365, 500, 730, 1000, 1500, 2000];

/**
 * Estatísticas de um contador de "dias sem".
 * @param {{start: string, best?: number}} item
 * @param {number} [today]
 */
export function calcQuitStats(item, today = todayN()) {
  const start = parseKey(item && item.start);
  const days = Number.isFinite(start) ? Math.max(0, today - start) : 0;
  const best = Math.max(+(item && item.best) || 0, days);
  const reached = QUIT_MILESTONES.filter((m) => m <= days);
  const prev = reached.length ? reached[reached.length - 1] : 0;
  let next = QUIT_MILESTONES.find((m) => m > days);
  if (!next) next = (Math.floor(days / 365) + 1) * 365;
  return {
    days,
    best,
    prev,
    next,
    remaining: next - days,
    pct: Math.round(((days - prev) / (next - prev)) * 100),
    reachedCount: reached.length,
    isRecord: days > 0 && days >= best,
  };
}

/**
 * Progresso de uma meta financeira.
 * @param {{target: number, saved: number, deadline?: string}} goal
 * @param {number} [today]
 */
export function calcGoalProgress(goal, today = todayN()) {
  const target = Math.max(0, +(goal && goal.target) || 0);
  const saved = Math.max(0, +(goal && goal.saved) || 0);
  const remaining = Math.max(0, target - saved);
  const done = target > 0 && saved >= target;
  const deadlineN = goal && goal.deadline ? parseKey(goal.deadline) : NaN;
  const hasDeadline = Number.isFinite(deadlineN);
  const daysLeft = hasDeadline ? deadlineN - today : null;
  const monthsLeft = hasDeadline && daysLeft > 0 ? Math.max(1, Math.ceil(daysLeft / 30)) : null;
  return {
    target,
    saved,
    remaining,
    done,
    pct: target > 0 ? Math.min(100, Math.round((saved / target) * 100)) : 0,
    daysLeft,
    monthsLeft,
    perMonth: !done && monthsLeft ? remaining / monthsLeft : 0,
    overdue: hasDeadline && daysLeft < 0 && !done,
  };
}

/**
 * Resumo das metas de um ano.
 * @param {Array<{year: number, progress?: number}>} goals
 * @param {number} year
 */
export function calcYearSummary(goals, year) {
  const list = (Array.isArray(goals) ? goals : []).filter((g) => g && +g.year === +year);
  const total = list.length;
  const done = list.filter((g) => (+g.progress || 0) >= 100).length;
  const avg = total ? Math.round(list.reduce((a, g) => a + Math.min(100, Math.max(0, +g.progress || 0)), 0) / total) : 0;
  return { total, done, avg, pct: total ? Math.round((done / total) * 100) : 0 };
}

/**
 * Lembretes (tarefas com data + hora) que já venceram e ainda não foram avisados.
 * @param {Array<{done?: boolean, due?: string, time?: string, notified?: boolean}>} todos
 * @param {Date} [now]
 */
export function findDueReminders(todos, now = new Date()) {
  return (Array.isArray(todos) ? todos : []).filter((t) => {
    if (!t || t.done || t.notified || !t.due || !t.time) return false;
    const at = new Date(`${t.due}T${t.time}:00`);
    return !Number.isNaN(at.getTime()) && at.getTime() <= now.getTime();
  });
}

/**
 * Normaliza a lista de módulos ativos e o módulo aberto (remove ids desconhecidos/duplicados).
 * @param {{enabled?: string[], active?: string}} hub
 * @param {string[]} validIds
 * @returns {{enabled: string[], active: string}}
 */
export function normalizeHubState(hub, validIds) {
  const valid = new Set(validIds);
  const enabled = [];
  for (const id of (hub && Array.isArray(hub.enabled) ? hub.enabled : [])) {
    if (valid.has(id) && !enabled.includes(id)) enabled.push(id);
  }
  let active = hub && typeof hub.active === 'string' ? hub.active : '';
  if (active !== 'catalog' && !enabled.includes(active)) active = enabled[0] || 'catalog';
  return { enabled, active };
}

/* ==========================================================================
   2. AUXILIARES DE INTERFACE
   ========================================================================== */

let modulesRerender = null;

/** Registra a função do hub que redesenha o módulo aberto (usada pelos lembretes). */
export function setModulesRerenderHook(fn) {
  modulesRerender = fn;
}

const hubList = (id) => {
  if (!Array.isArray(state.hub.data[id])) state.hub.data[id] = [];
  return state.hub.data[id];
};
const hubTodayKey = () => keyOf(todayN());
const hubMoney = (v) => (+v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const hubDateLabel = (key) => (key ? fmtD(parseKey(key)) : '');

function hubHead(title, sub) {
  return `<div class="hub-head"><h2>${esc(title)}</h2><p>${esc(sub)}</p></div>`;
}

function hubEmpty(text) {
  return `<div class="hub-empty">${text}</div>`;
}

const HUB_SVGS = {
  quit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><line x1="5.6" y1="5.6" x2="18.4" y2="18.4"></line></svg>',
  finance:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="6" width="20" height="13" rx="2"></rect><path d="M2 10h20"></path><circle cx="16.5" cy="14.5" r="1.4"></circle></svg>',
  notes:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"></path><polyline points="14 3 14 9 20 9"></polyline><line x1="8" y1="14" x2="16" y2="14"></line><line x1="8" y1="18" x2="13" y2="18"></line></svg>',
  year: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 22V4"></path><path d="M4 4h13l-2.5 4L17 12H4"></path></svg>',
  todo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="17" rx="2"></rect><path d="M8 2v4M16 2v4M3 10h18"></path><polyline points="9 15 11 17 15 13"></polyline></svg>',
};

/* ==========================================================================
   3. MÓDULO: DIAS SEM (hábitos evitados)
   ========================================================================== */

let quitEditing = null;

function mountQuit(root, ctx) {
  const list = hubList('quit');
  const today = todayN();

  const cards = list
    .map((item) => {
      const s = calcQuitStats(item, today);
      if (quitEditing === item.id) {
        return `<article class="hub-card" data-id="${esc(item.id)}">
          <div class="hub-form col">
            <label>Nome<input type="text" maxlength="40" data-f="name" value="${esc(item.name)}"></label>
            <label>Sem desde<input type="date" data-f="start" value="${esc(item.start)}" max="${hubTodayKey()}"></label>
            <div class="hub-row">
              <button type="button" class="hub-btn primary" data-act="save">Salvar</button>
              <button type="button" class="hub-btn" data-act="cancel">Cancelar</button>
            </div>
          </div>
        </article>`;
      }
      return `<article class="hub-card quit-card" data-id="${esc(item.id)}">
        <header class="hub-card-head">
          <h3 title="${esc(item.name)}">${esc(item.name)}</h3>
          <div class="hub-card-actions">
            <button type="button" class="hub-icon-btn" data-act="edit" title="Editar" aria-label="Editar">✎</button>
            <button type="button" class="hub-icon-btn" data-act="del" title="Excluir" aria-label="Excluir">✕</button>
          </div>
        </header>
        <div class="quit-days"><strong>${s.days}</strong><span>${s.days === 1 ? 'dia' : 'dias'} sem</span></div>
        <div class="hub-progress"><i style="width:${s.pct}%"></i></div>
        <p class="hub-muted">Próxima marca: <b>${s.next} dias</b> (faltam ${s.remaining})</p>
        <p class="hub-muted">Recorde: <b>${s.best}</b> ${s.best === 1 ? 'dia' : 'dias'}${s.isRecord ? ' 🏆' : ''} · Recaídas: ${item.resets || 0}</p>
        <p class="hub-muted">Desde ${hubDateLabel(item.start)}</p>
        <button type="button" class="hub-btn soft-danger" data-act="relapse">Recomecei (recaí)</button>
      </article>`;
    })
    .join('');

  root.innerHTML = `<div class="hub-wrap">
    ${hubHead('Dias sem', 'Conte há quantos dias você evita um hábito ou vício e comemore cada marca.')}
    <form class="hub-form" id="quit-form">
      <input type="text" id="quit-name" maxlength="40" placeholder="Ex.: Sem refrigerante" autocomplete="off" required>
      <label class="hub-inline">Desde <input type="date" id="quit-date" value="${hubTodayKey()}" max="${hubTodayKey()}"></label>
      <button type="submit" class="hub-btn primary">＋ Adicionar</button>
    </form>
    <div class="hub-grid">${cards || hubEmpty('Nenhum contador ainda. Adicione o primeiro acima!')}</div>
  </div>`;

  root.querySelector('#quit-form').onsubmit = (e) => {
    e.preventDefault();
    const name = root.querySelector('#quit-name').value.trim();
    const start = root.querySelector('#quit-date').value || hubTodayKey();
    if (!name) return;
    list.push({ id: 'q-' + uid(), name: name.slice(0, 40), start, best: 0, resets: 0 });
    saveHub();
    ctx.rerender();
  };

  root.querySelector('.hub-grid').onclick = async (e) => {
    const btn = e.target.closest('[data-act]');
    const card = e.target.closest('[data-id]');
    if (!btn || !card) return;
    const item = list.find((x) => x.id === card.dataset.id);
    if (!item) return;
    const act = btn.dataset.act;
    if (act === 'edit') {
      quitEditing = item.id;
    } else if (act === 'cancel') {
      quitEditing = null;
    } else if (act === 'save') {
      const name = card.querySelector('[data-f="name"]').value.trim();
      const start = card.querySelector('[data-f="start"]').value;
      if (name) item.name = name.slice(0, 40);
      if (start) item.start = start;
      quitEditing = null;
      saveHub();
    } else if (act === 'relapse') {
      if (!(await ask(`Registrar uma recaída em "${item.name}" e recomeçar a contagem hoje?`, 'Recomeçar'))) return;
      const s = calcQuitStats(item);
      item.best = Math.max(item.best || 0, s.days);
      item.resets = (item.resets || 0) + 1;
      item.start = hubTodayKey();
      saveHub();
    } else if (act === 'del') {
      if (!(await ask(`Excluir o contador "${item.name}"?`))) return;
      list.splice(list.indexOf(item), 1);
      saveHub();
    }
    ctx.rerender();
  };
}

/* ==========================================================================
   4. MÓDULO: METAS FINANCEIRAS
   ========================================================================== */

function mountFinance(root, ctx) {
  const list = hubList('finance');
  const today = todayN();
  const totalTarget = list.reduce((a, g) => a + (+g.target || 0), 0);
  const totalSaved = list.reduce((a, g) => a + Math.min(+g.saved || 0, +g.target || 0), 0);

  const cards = list
    .map((g) => {
      const p = calcGoalProgress(g, today);
      let deadlineTxt = '';
      if (g.deadline) {
        deadlineTxt = p.done
          ? `Prazo: ${hubDateLabel(g.deadline)}`
          : p.overdue
            ? `<span class="hub-bad">Prazo vencido em ${hubDateLabel(g.deadline)}</span>`
            : `Prazo: ${hubDateLabel(g.deadline)} (${p.daysLeft} ${p.daysLeft === 1 ? 'dia' : 'dias'})`;
      }
      const hint =
        !p.done && p.perMonth > 0
          ? `<p class="hub-muted">Guardando <b>${hubMoney(p.perMonth)}</b> por mês você chega lá a tempo.</p>`
          : '';
      const lastMoves = (g.log || [])
        .slice(-3)
        .reverse()
        .map((m) => `<li><span>${hubDateLabel(m.k)}</span><b class="${m.amount >= 0 ? 'hub-good' : 'hub-bad'}">${m.amount >= 0 ? '+' : '−'} ${hubMoney(Math.abs(m.amount))}</b></li>`)
        .join('');
      return `<article class="hub-card fin-card ${p.done ? 'is-done' : ''}" data-id="${esc(g.id)}">
        <header class="hub-card-head">
          <h3 title="${esc(g.name)}">${esc(g.name)} ${p.done ? '🎉' : ''}</h3>
          <div class="hub-card-actions">
            <button type="button" class="hub-icon-btn" data-act="del" title="Excluir" aria-label="Excluir">✕</button>
          </div>
        </header>
        <div class="fin-values"><strong>${hubMoney(p.saved)}</strong><span>de ${hubMoney(p.target)} · ${p.pct}%</span></div>
        <div class="hub-progress"><i style="width:${p.pct}%"></i></div>
        <p class="hub-muted">${p.done ? 'Meta concluída!' : `Faltam <b>${hubMoney(p.remaining)}</b>`}${deadlineTxt ? ' · ' + deadlineTxt : ''}</p>
        ${hint}
        <div class="hub-row fin-move">
          <input type="number" min="0" step="0.01" placeholder="Valor (R$)" data-f="amount" aria-label="Valor">
          <button type="button" class="hub-btn primary" data-act="deposit">Depositar</button>
          <button type="button" class="hub-btn" data-act="withdraw">Retirar</button>
        </div>
        ${lastMoves ? `<ul class="fin-log">${lastMoves}</ul>` : ''}
      </article>`;
    })
    .join('');

  root.innerHTML = `<div class="hub-wrap">
    ${hubHead('Metas financeiras', 'Defina quanto quer juntar, acompanhe os depósitos e veja quanto guardar por mês.')}
    ${list.length ? `<div class="hub-summary"><span>Total guardado</span><strong>${hubMoney(totalSaved)}</strong><span>de ${hubMoney(totalTarget)}</span></div>` : ''}
    <form class="hub-form" id="fin-form">
      <input type="text" id="fin-name" maxlength="40" placeholder="Ex.: Viagem, Reserva de emergência" autocomplete="off" required>
      <input type="number" id="fin-target" min="1" step="0.01" placeholder="Meta (R$)" required>
      <label class="hub-inline">Prazo <input type="date" id="fin-deadline" min="${hubTodayKey()}"></label>
      <button type="submit" class="hub-btn primary">＋ Adicionar meta</button>
    </form>
    <div class="hub-grid">${cards || hubEmpty('Nenhuma meta financeira ainda. Crie a primeira acima!')}</div>
  </div>`;

  root.querySelector('#fin-form').onsubmit = (e) => {
    e.preventDefault();
    const name = root.querySelector('#fin-name').value.trim();
    const target = +root.querySelector('#fin-target').value;
    const deadline = root.querySelector('#fin-deadline').value || '';
    if (!name || !(target > 0)) return;
    list.push({ id: 'f-' + uid(), name: name.slice(0, 40), target, saved: 0, deadline, log: [] });
    saveHub();
    ctx.rerender();
  };

  root.querySelector('.hub-grid').onclick = async (e) => {
    const btn = e.target.closest('[data-act]');
    const card = e.target.closest('[data-id]');
    if (!btn || !card) return;
    const g = list.find((x) => x.id === card.dataset.id);
    if (!g) return;
    const act = btn.dataset.act;
    if (act === 'del') {
      if (!(await ask(`Excluir a meta "${g.name}"?`))) return;
      list.splice(list.indexOf(g), 1);
    } else if (act === 'deposit' || act === 'withdraw') {
      const amount = Math.round((+card.querySelector('[data-f="amount"]').value || 0) * 100) / 100;
      if (!(amount > 0)) return;
      const signed = act === 'deposit' ? amount : -Math.min(amount, +g.saved || 0);
      if (!signed) return;
      g.saved = Math.max(0, Math.round(((+g.saved || 0) + signed) * 100) / 100);
      g.log = (g.log || []).concat({ k: hubTodayKey(), amount: signed }).slice(-50);
    } else {
      return;
    }
    saveHub();
    ctx.rerender();
  };
}

/* ==========================================================================
   5. MÓDULO: ANOTAÇÕES
   ========================================================================== */

let noteSel = null;
let noteQuery = '';

function mountNotes(root, ctx) {
  const notes = hubList('notes');
  const sorted = () => [...notes].sort((a, b) => (b.updated || 0) - (a.updated || 0));
  if (noteSel && !notes.some((n) => n.id === noteSel)) noteSel = null;
  if (!noteSel && notes.length) noteSel = sorted()[0].id;

  root.innerHTML = `<div class="hub-wrap">
    ${hubHead('Anotações', 'Escreva livremente. Tudo é salvo automaticamente enquanto você digita.')}
    <div class="notes-layout">
      <aside class="notes-side">
        <div class="notes-side-top">
          <input type="search" id="note-search" placeholder="Buscar anotações…" value="${esc(noteQuery)}" autocomplete="off">
          <button type="button" class="hub-btn primary" id="note-new" title="Nova anotação">＋</button>
        </div>
        <div class="notes-list" id="note-list"></div>
      </aside>
      <section class="notes-editor" id="note-editor"></section>
    </div>
  </div>`;

  const listEl = root.querySelector('#note-list');
  const editor = root.querySelector('#note-editor');
  const titleOf = (n) => (n.title || '').trim() || 'Sem título';
  const stamp = (n) => new Date(n.updated || Date.now()).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

  function renderList() {
    const q = noteQuery.trim().toLowerCase();
    const items = sorted().filter((n) => !q || (n.title + ' ' + n.body).toLowerCase().includes(q));
    listEl.innerHTML =
      items
        .map(
          (n) => `<button type="button" class="note-li ${n.id === noteSel ? 'active' : ''}" data-note="${esc(n.id)}">
            <b class="note-li-title">${esc(titleOf(n))}</b>
            <small>${esc((n.body || '').replace(/\s+/g, ' ').slice(0, 60) || 'Vazia')}</small>
          </button>`
        )
        .join('') || `<p class="hub-muted pad">${notes.length ? 'Nada encontrado.' : 'Nenhuma anotação ainda.'}</p>`;
  }

  function renderEditor() {
    const n = notes.find((x) => x.id === noteSel);
    if (!n) {
      editor.innerHTML = hubEmpty('Crie uma anotação com o botão ＋ para começar a escrever.');
      return;
    }
    editor.innerHTML = `
      <input type="text" id="note-title" maxlength="80" placeholder="Título" value="${esc(n.title || '')}" autocomplete="off">
      <textarea id="note-body" placeholder="Escreva aqui…" spellcheck="true">${esc(n.body || '')}</textarea>
      <footer class="notes-foot"><small id="note-stamp">Atualizada em ${stamp(n)}</small>
        <button type="button" class="hub-btn soft-danger" id="note-del">Excluir</button></footer>`;

    const touch = () => {
      n.updated = Date.now();
      saveHub();
      const li = listEl.querySelector(`[data-note="${CSS.escape(n.id)}"]`);
      if (li) {
        li.querySelector('.note-li-title').textContent = titleOf(n);
        li.querySelector('small').textContent = (n.body || '').replace(/\s+/g, ' ').slice(0, 60) || 'Vazia';
      }
      const st = editor.querySelector('#note-stamp');
      if (st) st.textContent = `Atualizada em ${stamp(n)}`;
    };
    editor.querySelector('#note-title').oninput = (e) => {
      n.title = e.target.value;
      touch();
    };
    editor.querySelector('#note-body').oninput = (e) => {
      n.body = e.target.value;
      touch();
    };
    editor.querySelector('#note-del').onclick = async () => {
      if (!(await ask(`Excluir a anotação "${titleOf(n)}"?`))) return;
      notes.splice(notes.indexOf(n), 1);
      noteSel = null;
      saveHub();
      ctx.rerender();
    };
  }

  root.querySelector('#note-new').onclick = () => {
    const n = { id: 'n-' + uid(), title: '', body: '', updated: Date.now() };
    notes.push(n);
    noteSel = n.id;
    noteQuery = '';
    saveHub();
    ctx.rerender();
    const t = root.querySelector('#note-title');
    if (t) t.focus();
  };
  root.querySelector('#note-search').oninput = (e) => {
    noteQuery = e.target.value;
    renderList();
  };
  listEl.onclick = (e) => {
    const li = e.target.closest('[data-note]');
    if (!li) return;
    noteSel = li.dataset.note;
    renderList();
    renderEditor();
  };

  renderList();
  renderEditor();
}

/* ==========================================================================
   6. MÓDULO: METAS DO ANO
   ========================================================================== */

let yearSel = new Date().getFullYear();

function mountYear(root, ctx) {
  const all = hubList('year');
  const goals = all.filter((g) => +g.year === yearSel);
  const sum = calcYearSummary(all, yearSel);

  const items = goals
    .map((g) => {
      const pr = Math.min(100, Math.max(0, Math.round(+g.progress || 0)));
      return `<li class="yr-item ${pr >= 100 ? 'is-done' : ''}" data-id="${esc(g.id)}">
        <input type="checkbox" class="yr-check" data-act="toggle" ${pr >= 100 ? 'checked' : ''} aria-label="Concluir meta">
        <div class="yr-main">
          <span class="yr-text">${esc(g.text)}</span>
          <div class="yr-bar"><input type="range" min="0" max="100" step="5" value="${pr}" data-act="range" aria-label="Progresso da meta"><b class="yr-pct">${pr}%</b></div>
        </div>
        <button type="button" class="hub-icon-btn" data-act="del" title="Excluir" aria-label="Excluir">✕</button>
      </li>`;
    })
    .join('');

  root.innerHTML = `<div class="hub-wrap">
    ${hubHead('Metas do ano', 'Liste o que você quer conquistar e atualize o progresso ao longo do ano.')}
    <div class="yr-nav">
      <button type="button" class="hub-icon-btn" id="yr-prev" aria-label="Ano anterior">‹</button>
      <strong id="yr-label">${yearSel}</strong>
      <button type="button" class="hub-icon-btn" id="yr-next" aria-label="Próximo ano">›</button>
    </div>
    <div class="hub-summary" id="yr-summary">
      <span>Concluídas</span><strong>${sum.done} de ${sum.total}</strong><span>Progresso médio: ${sum.avg}%</span>
      <div class="hub-progress wide"><i style="width:${sum.avg}%"></i></div>
    </div>
    <form class="hub-form" id="yr-form">
      <input type="text" id="yr-text" maxlength="120" placeholder="Ex.: Ler 12 livros" autocomplete="off" required>
      <button type="submit" class="hub-btn primary">＋ Adicionar meta</button>
    </form>
    ${items ? `<ul class="yr-list">${items}</ul>` : hubEmpty(`Nenhuma meta para ${yearSel}. Adicione a primeira acima!`)}
  </div>`;

  root.querySelector('#yr-prev').onclick = () => {
    yearSel--;
    ctx.rerender();
  };
  root.querySelector('#yr-next').onclick = () => {
    yearSel++;
    ctx.rerender();
  };
  root.querySelector('#yr-form').onsubmit = (e) => {
    e.preventDefault();
    const text = root.querySelector('#yr-text').value.trim();
    if (!text) return;
    all.push({ id: 'y-' + uid(), year: yearSel, text: text.slice(0, 120), progress: 0 });
    saveHub();
    ctx.rerender();
  };

  const list = root.querySelector('.yr-list');
  if (!list) return;
  const refreshSummary = () => {
    const s = calcYearSummary(all, yearSel);
    const box = root.querySelector('#yr-summary');
    box.querySelector('strong').textContent = `${s.done} de ${s.total}`;
    box.querySelector('span:nth-of-type(2)').textContent = `Progresso médio: ${s.avg}%`;
    box.querySelector('.hub-progress i').style.width = s.avg + '%';
  };
  const goalOf = (el) => {
    const li = el.closest('[data-id]');
    return li ? { li, g: all.find((x) => x.id === li.dataset.id) } : { li: null, g: null };
  };
  list.oninput = (e) => {
    if (e.target.dataset.act !== 'range') return;
    const { li, g } = goalOf(e.target);
    if (!g) return;
    g.progress = +e.target.value;
    li.querySelector('.yr-pct').textContent = g.progress + '%';
    li.querySelector('.yr-check').checked = g.progress >= 100;
    li.classList.toggle('is-done', g.progress >= 100);
    saveHub();
    refreshSummary();
  };
  list.onclick = async (e) => {
    const act = e.target.dataset.act || (e.target.closest('[data-act]') || { dataset: {} }).dataset.act;
    const { g } = goalOf(e.target);
    if (!g) return;
    if (act === 'toggle') {
      g.progress = e.target.checked ? 100 : 0;
    } else if (act === 'del') {
      if (!(await ask(`Excluir a meta "${g.text}"?`))) return;
      all.splice(all.indexOf(g), 1);
    } else {
      return;
    }
    saveHub();
    ctx.rerender();
  };
}

/* ==========================================================================
   7. MÓDULO: TAREFAS E LEMBRETES
   ========================================================================== */

let todoFilter = 'pending';

function todoDueBadge(t) {
  if (!t.due) return '';
  const diff = parseKey(t.due) - todayN();
  const time = t.time ? ` às ${esc(t.time)}` : '';
  if (t.done) return `<span class="todo-due">${hubDateLabel(t.due)}${time}</span>`;
  if (diff < 0) return `<span class="todo-due late">Atrasada · ${hubDateLabel(t.due)}${time}</span>`;
  if (diff === 0) return `<span class="todo-due today">Hoje${time}</span>`;
  if (diff === 1) return `<span class="todo-due">Amanhã${time}</span>`;
  return `<span class="todo-due">${hubDateLabel(t.due)}${time}</span>`;
}

function mountTodo(root, ctx) {
  const all = hubList('todo');
  const pending = all.filter((t) => !t.done).length;
  const shown = all
    .filter((t) => (todoFilter === 'all' ? true : todoFilter === 'done' ? t.done : !t.done))
    .sort((a, b) => (a.done - b.done) || String(a.due || '9999').localeCompare(String(b.due || '9999')) || (a.created || 0) - (b.created || 0));

  const rows = shown
    .map(
      (t) => `<li class="todo-item ${t.done ? 'is-done' : ''}" data-id="${esc(t.id)}">
        <input type="checkbox" class="todo-check" data-act="toggle" ${t.done ? 'checked' : ''} aria-label="Concluir">
        <div class="todo-main"><span class="todo-text">${esc(t.text)}</span>${todoDueBadge(t)}${t.due && t.time && !t.done ? '<span class="todo-bell" title="Você será avisado">🔔</span>' : ''}</div>
        <button type="button" class="hub-icon-btn" data-act="del" title="Excluir" aria-label="Excluir">✕</button>
      </li>`
    )
    .join('');

  const tab = (id, label) => `<button type="button" class="todo-tab ${todoFilter === id ? 'active' : ''}" data-filter="${id}">${label}</button>`;

  root.innerHTML = `<div class="hub-wrap">
    ${hubHead('Tarefas e lembretes', 'Anote o que precisa fazer. Com data e hora, o Rabitu avisa na hora certa.')}
    <form class="hub-form" id="todo-form">
      <input type="text" id="todo-text" maxlength="120" placeholder="Nova tarefa…" autocomplete="off" required>
      <input type="date" id="todo-date" aria-label="Data" min="${hubTodayKey()}">
      <input type="time" id="todo-time" aria-label="Hora do lembrete">
      <button type="submit" class="hub-btn primary">＋ Adicionar</button>
    </form>
    <div class="todo-tabs">${tab('pending', `Pendentes (${pending})`)}${tab('done', 'Concluídas')}${tab('all', 'Todas')}</div>
    ${rows ? `<ul class="todo-list">${rows}</ul>` : hubEmpty(todoFilter === 'pending' ? 'Tudo em dia! Nenhuma tarefa pendente.' : 'Nada por aqui.')}
  </div>`;

  root.querySelector('#todo-form').onsubmit = (e) => {
    e.preventDefault();
    const text = root.querySelector('#todo-text').value.trim();
    const due = root.querySelector('#todo-date').value || '';
    let time = root.querySelector('#todo-time').value || '';
    if (!text) return;
    if (time && !due) time = ''; // hora sem data não gera lembrete
    all.push({ id: 'd-' + uid(), text: text.slice(0, 120), done: false, due, time, notified: false, created: Date.now() });
    saveHub();
    ctx.rerender();
  };
  root.querySelector('.todo-tabs').onclick = (e) => {
    const b = e.target.closest('[data-filter]');
    if (!b) return;
    todoFilter = b.dataset.filter;
    ctx.rerender();
  };
  const ul = root.querySelector('.todo-list');
  if (ul) {
    ul.onclick = (e) => {
      const act = e.target.dataset.act || (e.target.closest('[data-act]') || { dataset: {} }).dataset.act;
      const li = e.target.closest('[data-id]');
      const t = li && all.find((x) => x.id === li.dataset.id);
      if (!t) return;
      if (act === 'toggle') t.done = e.target.checked;
      else if (act === 'del') all.splice(all.indexOf(t), 1);
      else return;
      saveHub();
      ctx.rerender();
    };
  }
}

/** Verifica lembretes vencidos e avisa uma única vez por tarefa. */
export function checkTodoReminders(now = new Date()) {
  if (!state.hub || !state.hub.enabled.includes('todo')) return 0;
  const due = findDueReminders(hubList('todo'), now);
  if (!due.length) return 0;
  due.forEach((t) => {
    t.notified = true;
  });
  saveHub();
  const first = due[0].text;
  sendWindowsNotification(
    due.length === 1 ? '⏰ Lembrete' : `⏰ ${due.length} lembretes`,
    due.length === 1 ? first : `${first} e mais ${due.length - 1}.`
  );
  if (modulesRerender) modulesRerender('todo');
  return due.length;
}

/** Inicia verificações periódicas dos módulos que precisam rodar em segundo plano. */
export function initHubModules() {
  setTimeout(() => checkTodoReminders(), 2500);
  setInterval(() => checkTodoReminders(), 20000);
}

/* ==========================================================================
   8. REGISTRO
   ========================================================================== */

export const EXTRA_MODULES = [
  {
    id: 'quit',
    name: 'Dias sem',
    desc: 'Contador de dias de hábitos evitados, com recorde, recaídas e marcas a comemorar.',
    icon: HUB_SVGS.quit,
    mount: mountQuit,
  },
  {
    id: 'finance',
    name: 'Metas financeiras',
    desc: 'Metas de economia com depósitos, progresso e quanto guardar por mês até o prazo.',
    icon: HUB_SVGS.finance,
    mount: mountFinance,
  },
  {
    id: 'notes',
    name: 'Anotações',
    desc: 'Bloco de notas com busca e salvamento automático.',
    icon: HUB_SVGS.notes,
    mount: mountNotes,
  },
  {
    id: 'year',
    name: 'Metas do ano',
    desc: 'Objetivos para o ano com progresso individual e visão geral.',
    icon: HUB_SVGS.year,
    mount: mountYear,
  },
  {
    id: 'todo',
    name: 'Tarefas e lembretes',
    desc: 'Lista de tarefas com data e hora, avisando quando chegar o momento.',
    icon: HUB_SVGS.todo,
    mount: mountTodo,
  },
];
