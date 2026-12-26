/**
 * @fileoverview Módulo da Aba 1: Hábitos.
 * Responsável pela grade semanal, navegação no calendário, marcação de dias (✓ / ✕),
 * arrastar para reordenar (drag-and-drop), modal de criação/edição, diagrama de pontos mensal
 * e detalhes da ofensiva (🔥).
 */

import {
  DAY,
  dim,
  dow,
  fmtD,
  fmtMonthYear,
  keyOf,
  mStart,
  nWeeks,
  parseKey,
  todayN,
  WD,
} from '../core/dates.js';
import { $, ask, esc, uid } from '../core/dom.js';
import {
  autoCloseBlankHabitDays,
  fMin,
  getActivePauseUntil,
  getRewardConfig,
  HABIT_EDIT_WINDOW_DAYS,
  HABIT_REGRET_LOCK_DAYS,
  isHabitCompletionLocked,
  isHabitCurrentlyPaused,
  isHabitDayEditable,
  isHabitPausedOnDay,
  pauseHabit,
  resumeHabit,
  saveHabits,
  state,
  stats,
} from '../core/state.js';
import {
  deleteHabitRemote,
  pushDay,
  pushHabits,
  quiet,
} from '../core/supabase.js';
import { addLeisure } from './bank.js';
import { showInAppNotification } from './clock.js';

let dotsPopupState = null;
let editingHabit = null;
let pausingHabit = null;
let dragState = null;

const isCurrentMonth = () => {
  const d = new Date();
  return state.view.y === d.getFullYear() && state.view.m === d.getMonth();
};

/**
 * Navega para a semana do dia de hoje e renderiza a grade.
 */
export function goToday() {
  const d = new Date();
  state.view.y = d.getFullYear();
  state.view.m = d.getMonth();
  state.view.w = Math.floor(
    (dow(mStart(state.view.y, state.view.m)) + d.getDate() - 1) / 7
  );
  renderHabits();
}

export function shiftMonth(k) {
  const V = state.view;
  V.m += k;
  if (V.m < 0) {
    V.m = 11;
    V.y--;
  }
  if (V.m > 11) {
    V.m = 0;
    V.y++;
  }
  V.w = isCurrentMonth()
    ? Math.floor((dow(mStart(V.y, V.m)) + new Date().getDate() - 1) / 7)
    : 0;
  renderHabits();
}

export function shiftWeek(k) {
  const V = state.view;
  V.w += k;
  if (V.w < 0) {
    V.m--;
    if (V.m < 0) {
      V.m = 11;
      V.y--;
    }
    V.w = nWeeks(V.y, V.m) - 1;
  } else if (V.w >= nWeeks(V.y, V.m)) {
    V.m++;
    if (V.m > 11) {
      V.m = 0;
      V.y++;
    }
    V.w = 0;
  }
  renderHabits();
}

let lastAutoCloseDay = -1;

/**
 * Executa o fechamento automático de dias em branco fora da janela de 2 dias passados.
 * Roda no máximo uma vez por dia (ou quando forçado) e sincroniza as novas falhas com a nuvem.
 */
export function runAutoCloseBlankDays(force = false) {
  const t = todayN();
  if (!force && lastAutoCloseDay === t) return [];
  lastAutoCloseDay = t;
  const since = state.meta && state.meta.autoCloseSince;
  if (!since) return [];
  const added = autoCloseBlankHabitDays(state.habits, since, t);
  if (added.length) {
    saveHabits(false);
    added.forEach(({ habitId, key }) => quiet(() => pushDay(habitId, key, 'f')));
  }
  return added;
}

/**
 * Conclui automaticamente um hábito hoje via vínculo com o Relógio de Foco.
 * @param {string} habitId
 * @param {number} [todayInt=todayN()]
 * @returns {boolean} true se o hábito foi marcado agora (false se já estava concluído ou não encontrado)
 */
export function completeHabitFromFocus(habitId, todayInt = todayN()) {
  const h = state.habits.find((x) => x.id === habitId);
  if (!h) return false;
  const k = keyOf(todayInt);
  h.dates = h.dates || [];
  h.fails = h.fails || [];
  h.confirmedAt = h.confirmedAt || {};
  if (h.dates.includes(k)) return false;

  h.fails = h.fails.filter((d) => d !== k);
  h.dates.push(k);
  h.confirmedAt[k] = Date.now();
  const habMin = getRewardConfig().habitLeisureMin;
  if (habMin > 0) addLeisure(habMin);
  saveHabits();
  if (state.activeTab === 'habits') renderHabits();
  quiet(() => pushDay(h.id, k, 'd'));
  return true;
}

/**
 * Renderiza a grade semanal de hábitos (#main) e atualiza a melhor ofensiva no topo.
 */
export function renderHabits() {
  runAutoCloseBlankDays(false);
  const V = state.view;
  const t = todayN();
  const ms = mStart(V.y, V.m);
  const D = dim(V.y, V.m);
  const w0 = ms - dow(ms) + V.w * 7;

  const days = Array.from({ length: 7 }, (_, i) => {
    const n = w0 + i;
    return { n, in: n >= ms && n < ms + D };
  });

  $('mlabel').textContent = fmtMonthYear(V.y, V.m);

  const head =
    `<div class="g hd"><div class="nm"><span class="ttl">Meus Hábitos</span></div>` +
    days
      .map(
        (d) =>
          `<div class="dh ${d.n === t ? 'today' : ''} ${d.in ? '' : 'off'}">${WD[dow(d.n)]}<em>${new Date(d.n * DAY).getUTCDate()}</em></div>`
      )
      .join('') +
    `<div class="st"><small>Ofensiva<br>atual</small></div></div>`;

  const rows = state.habits
    .map((h) => {
      const set = new Set(h.dates);
      const fs = new Set(h.fails || []);
      const s = stats(h, t);
      const pausedNow = isHabitCurrentlyPaused(h, t);
      const pauseUntil = pausedNow ? getActivePauseUntil(h, t) : null;
      const pauseLabel = pauseUntil ? `Pausado até ${fmtD(parseKey(pauseUntil))}` : 'Pausado';

      const cells = days
        .map((d, i) => {
          const k = keyOf(d.n);
          const on = set.has(k);
          const x = !on && fs.has(k);
          const paused = !on && !x && isHabitPausedOnDay(h, d.n);
          const pl = i > 0 && days[i - 1].in && set.has(keyOf(d.n - 1));
          const nr = i < 6 && days[i + 1].in && set.has(keyOf(d.n + 1));
          const fut = d.n > t;
          const regretLocked = on && isHabitCompletionLocked(h, d.n, Date.now(), t);
          const locked = (!fut && !isHabitDayEditable(d.n, t)) || regretLocked;
          const tip = paused
            ? 'Hábito pausado — ofensiva protegida'
            : regretLocked
              ? `Confirmado em definitivo: não é possível desmarcar após ${HABIT_REGRET_LOCK_DAYS} dias`
              : locked
                ? `Bloqueado: só é possível alterar os últimos ${HABIT_EDIT_WINDOW_DAYS} dias`
                : '';
          return `<div class="d ${on ? 'on' : ''} ${on && pl ? 'pl' : ''} ${on && nr ? 'nr' : ''} ${x ? 'x' : ''} ${paused ? 'paused' : ''} ${fut ? 'fut' : ''} ${locked ? 'locked' : ''} ${d.in ? '' : 'off'}" data-h="${h.id}" data-n="${d.n}"${tip ? ` title="${tip}"` : ''}><i></i></div>`;
        })
        .join('');

      const goalMin = +h.goalMin || 0;
      const todayKey = keyOf(t);
      const focusDoneToday =
        goalMin > 0 && state.focus && state.focus.linkProgress && state.focus.linkProgress['habit:' + h.id]
          ? Math.round(state.focus.linkProgress['habit:' + h.id][todayKey] || 0)
          : 0;
      const goalBadge =
        goalMin > 0
          ? `<span class="goal-chip" title="Meta de foco vinculada: ${focusDoneToday}/${goalMin} min hoje">⏱ ${esc(fMin(goalMin))}</span>`
          : '';

      return `<div class="h ${pausedNow ? 'is-paused' : ''}" data-id="${h.id}">
        <div class="g">
          <div class="nm">
            <b class="grip">⋮⋮</b>
            <span data-open="${h.id}">${esc(h.name)}</span>
            ${goalBadge}
            ${
              pausedNow
                ? `<button type="button" class="pause-pill" data-resume="${h.id}" title="Clique para retomar este hábito">⏸ ${esc(pauseLabel)}</button>`
                : `<button type="button" data-pause="${h.id}" title="Pausar hábito (férias / descanso)">⏸</button>`
            }
            <button type="button" data-edit="${h.id}" title="Editar hábito">✎</button>
            <button type="button" data-del="${h.id}" title="Excluir hábito">✕</button>
          </div>
          ${cells}
          <div class="st">
            <button type="button" class="fire ${s.cur ? 'on' : ''} ${pausedNow ? 'is-paused' : ''}" data-streak="${h.id}" title="${pausedNow ? 'Ofensiva protegida durante a pausa' : 'Ver detalhes da ofensiva'}">
              ${pausedNow ? '🧊' : '🔥'}<b>${s.cur}</b>
            </button>
          </div>
        </div>
      </div>`;
    })
    .join('');

  const keep = $('main').scrollTop;
  $('main').innerHTML = state.habits.length
    ? head + rows
    : '<div class="empty">Nenhum hábito ainda. Clique em “+ Novo Hábito”.</div>';
  $('main').scrollTop = keep;
  $('best').textContent = Math.max(0, ...state.habits.map((h) => stats(h).best));
}

/**
 * Alterna o estado de um dia para um hábito: vazio → ✓ (feito) → ✕ (não feito) → vazio.
 * @param {string} id ID do hábito
 * @param {number} n Índice inteiro do dia
 * @param {'d'|'f'|''|null} to Estado alvo explícito ou null para avançar no ciclo
 */
function mark(id, n, to) {
  const t = todayN();
  if (n > t) return; // Dias futuros não podem ser marcados
  if (!isHabitDayEditable(n, t)) {
    showInAppNotification(
      '🔒 Registro bloqueado',
      `Para manter a credibilidade do histórico, só é possível alterar marcações dos últimos ${HABIT_EDIT_WINDOW_DAYS} dias.`,
      3200
    );
    return;
  }
  const h = state.habits.find((x) => x.id === id);
  if (!h) return;

  const k = keyOf(n);
  h.fails = h.fails || [];
  h.confirmedAt = h.confirmedAt || {};
  const cur = h.dates.includes(k) ? 'd' : h.fails.includes(k) ? 'f' : '';

  if (cur === 'd' && isHabitCompletionLocked(h, n, Date.now(), t)) {
    showInAppNotification(
      '🔒 Trava de arrependimento',
      `Este hábito já foi confirmado há mais de ${HABIT_REGRET_LOCK_DAYS} dias e não pode mais ser desmarcado.`,
      3200
    );
    return;
  }

  if (isHabitPausedOnDay(h, n) && !h.dates.includes(k)) {
    showInAppNotification(
      '⏸ Hábito pausado',
      `"${h.name}" está em pausa neste dia (ofensiva protegida). Clique em Pausado para retomar.`,
      3200
    );
    return;
  }
  const nx = to !== null ? (cur === to ? '' : to) : { '': 'd', d: 'f', f: '' }[cur];

  h.dates = h.dates.filter((d) => d !== k);
  h.fails = h.fails.filter((d) => d !== k);
  if (nx === 'd') {
    h.dates.push(k);
    h.confirmedAt[k] = Date.now();
  } else {
    delete h.confirmedAt[k];
  }
  if (nx === 'f') h.fails.push(k);

  // ✓ soma minutos de lazer configurados por hábito; desmarcar ✓ retira os minutos correspondentes
  const habMin = getRewardConfig().habitLeisureMin;
  const dm = (nx === 'd' ? habMin : 0) - (cur === 'd' ? habMin : 0);
  if (dm) addLeisure(dm);

  saveHabits();
  renderHabits();
  quiet(() => pushDay(h.id, k, nx));
}

/* ---------- Modal: Diagrama de Pontos Mensal (#ddlg) ---------- */

function drawDots() {
  const h = state.habits.find((x) => x.id === dotsPopupState.id);
  if (!h) return;
  const set = new Set(h.dates);
  const fs = new Set(h.fails || []);
  const D = dim(dotsPopupState.y, dotsPopupState.m);
  const ms = mStart(dotsPopupState.y, dotsPopupState.m);
  const t = todayN();

  let c = 0;
  let g =
    ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((w) => `<b>${w}</b>`).join('') +
    '<span></span>'.repeat(dow(ms));

  const ICE_SVG =
    '<svg class="dot-icicles" viewBox="0 0 36 42" aria-hidden="true">' +
    // Halo de gelo azul claro envolvendo a bolinha e formando 2 estacas arredondadas abaixo
    '<path d="M18 1C8.6 1 1 8.6 1 18c0 5.6 2.7 10.6 6.9 13.7 1.1 3.3 2.4 8.3 4.3 8.3 1.7 0 2.7-3.4 3.6-5.2.7.1 1.4.2 2.2.2 1 0 2-.1 2.9-.3.9 1.6 1.9 4.3 3.4 4.3 1.8 0 3.1-4.1 4.2-7.1C32.4 28.8 35 23.7 35 18 35 8.6 27.4 1 18 1Z" fill="#7dd3fc"/>' +
    // Núcleo azul vibrante com reflexo diagonal de gelo
    '<circle cx="18" cy="18" r="13.2" fill="#0ea5e9"/>' +
    '<path d="M8.5 26.8A13.2 13.2 0 0 1 26.8 8.5L8.5 26.8Z" fill="#38bdf8" opacity="0.65"/>' +
    '<path d="M9.5 14.5a9.5 9.5 0 0 1 8.5-5.8" fill="none" stroke="#e0f7ff" stroke-width="2" stroke-linecap="round" opacity="0.85"/>' +
    '</svg>';

  for (let i = 0; i < D; i++) {
    const n = ms + i;
    const k = keyOf(n);
    const on = set.has(k);
    const x = !on && fs.has(k);
    const paused = !on && !x && isHabitPausedOnDay(h, n);
    if (on) c++;
    const inner = x
      ? '✕'
      : paused
        ? `${ICE_SVG}<span class="dot-ice-num">${i + 1}</span>`
        : i + 1;
    g += `<span class="dot ${on ? 'on' : ''} ${x ? 'x' : ''} ${paused ? 'paused' : ''} ${n > t ? 'fut' : ''} ${n === t ? 't' : ''}" title="${fmtD(n)}${paused ? ' (Congelado / Pausado)' : ''}">${inner}</span>`;
  }

  $('pname').textContent = h.name;
  $('pgrid').innerHTML = g;
  $('pcount').innerHTML = `<b class="dot-check">✓</b> ${c} concluídos &nbsp;·&nbsp; ${D} dias no mês`;
  $('pmonth').textContent = fmtMonthYear(dotsPopupState.y, dotsPopupState.m);
}

function openDots(id) {
  dotsPopupState = { id, y: state.view.y, m: state.view.m };
  drawDots();
  $('ddlg').showModal();
}

function shiftDotsMonth(k) {
  dotsPopupState.m += k;
  if (dotsPopupState.m < 0) {
    dotsPopupState.m = 11;
    dotsPopupState.y--;
  }
  if (dotsPopupState.m > 11) {
    dotsPopupState.m = 0;
    dotsPopupState.y++;
  }
  drawDots();
}

/* ---------- Modal: Detalhes da Ofensiva (#fdlg) ---------- */

function openStreak(id) {
  const h = state.habits.find((x) => x.id === id);
  if (!h) return;
  const s = stats(h);
  const set = new Set(h.dates);
  const t = todayN();
  const d = new Date();

  let l30 = 0;
  let mo = 0;
  for (let n = t - 29; n <= t; n++) {
    if (set.has(keyOf(n))) l30++;
  }
  for (let n = mStart(d.getFullYear(), d.getMonth()); n <= t; n++) {
    if (set.has(keyOf(n))) mo++;
  }

  const last = [...set].sort().pop();
  const pausedNow = isHabitCurrentlyPaused(h, t);
  const pauseUntil = pausedNow ? getActivePauseUntil(h, t) : null;
  const row = (l, v) => `<div class="fr"><span>${l}</span><b>${v}</b></div>`;

  $('fname').textContent = h.name;
  $('fbody').innerHTML =
    `<div class="fbig">${pausedNow ? '🧊' : '🔥'}<b>${s.cur}</b><small>${s.cur === 1 ? 'dia seguido' : 'dias seguidos'}${pausedNow ? ' · pausado' : ''}</small></div>` +
    (pausedNow
      ? row('Status', pauseUntil ? `Pausado até ${fmtD(parseKey(pauseUntil))}` : 'Pausado (indeterminado)')
      : '') +
    row('Ofensiva atual', s.cur) +
    row('Maior ofensiva', s.best) +
    row('Total de dias concluídos', s.total) +
    row('Concluídos este mês', mo) +
    row('Taxa nos últimos 30 dias', Math.round((l30 / 30) * 100) + '%') +
    row('Último dia concluído', last ? fmtD(parseKey(last)) : '—');

  $('fdlg').showModal();
}

/* ---------- Modal: Criar / Editar Hábito (#dlg) ---------- */

function openHabitModal(id) {
  editingHabit = id ? state.habits.find((h) => h.id === id) : null;
  $('dtitle').textContent = editingHabit ? 'Editar hábito' : 'Novo hábito';
  $('dname').value = editingHabit ? editingHabit.name : '';
  const gm = $('dgoalmin');
  if (gm) gm.value = editingHabit && editingHabit.goalMin > 0 ? String(editingHabit.goalMin) : '';
  $('ddel').style.display = editingHabit ? '' : 'none';
  $('dlg').showModal();
  $('dname').focus();
}

function submitHabitForm() {
  const name = $('dname').value.trim();
  if (!name) return;
  const gmEl = $('dgoalmin');
  const rawGoal = gmEl ? Math.round(+(gmEl.value || 0)) : 0;
  const goalMin = rawGoal > 0 ? Math.min(720, rawGoal) : 0;
  let h = editingHabit;
  if (h) {
    h.name = name;
    h.goalMin = goalMin;
  } else {
    h = {
      id: uid(),
      name,
      dates: [],
      fails: [],
      pauses: [],
      confirmedAt: {},
      goalMin,
      createdAt: keyOf(todayN()),
    };
    state.habits.push(h);
  }
  saveHabits();
  $('dlg').close();
  renderHabits();
  quiet(pushHabits);
}

/* ---------- Modal: Pausar Hábito (#pdlg) ---------- */

function openPauseModal(id) {
  const h = state.habits.find((x) => x.id === id);
  if (!h) return;
  const pdlg = $('pdlg');
  if (!pdlg) return;
  pausingHabit = h;
  const s = stats(h);
  $('pmsg').textContent = `Pausar "${h.name}" protege sua ofensiva atual de ${s.cur} ${s.cur === 1 ? 'dia' : 'dias'} enquanto você descansa.`;
  const untilInput = $('puntil');
  untilInput.min = keyOf(todayN());
  untilInput.value = '';
  pdlg.showModal();
}

function confirmPauseHabit() {
  if (!pausingHabit) return;
  const raw = ($('puntil').value || '').trim();
  // O usuário informa a data em que deseja RETOMAR, então o último dia pausado é o dia anterior
  // (se escolher hoje, pausa só hoje; se escolher data futura, pausa até a véspera do retorno).
  let untilKey = null;
  if (raw) {
    const n = parseKey(raw);
    const t = todayN();
    if (Number.isFinite(n)) {
      untilKey = n > t ? keyOf(n - 1) : keyOf(t);
    }
  }
  pauseHabit(pausingHabit, untilKey, todayN());
  pausingHabit = null;
  saveHabits();
  $('pdlg').close();
  renderHabits();
}

function handleResumeHabit(id) {
  const h = state.habits.find((x) => x.id === id);
  if (!h) return;
  resumeHabit(h, todayN());
  saveHabits();
  renderHabits();
}

/* ---------- Inicialização de Eventos da Aba Hábitos ---------- */

export function initHabitsTab() {
  const mainEl = $('main');
  const dlg = $('dlg');
  const ddlg = $('ddlg');
  const fdlg = $('fdlg');

  // Cliques na grade de hábitos
  mainEl.addEventListener('click', (e) => {
    const c = e.target.closest('.d[data-h]');
    if (c) {
      mark(c.dataset.h, +c.dataset.n, null);
      return;
    }
    const sk = e.target.closest('[data-streak]');
    if (sk) {
      openStreak(sk.dataset.streak);
      return;
    }
    const op = e.target.closest('[data-open]');
    if (op) {
      openDots(op.dataset.open);
      return;
    }
    const ps = e.target.closest('[data-pause]');
    if (ps) {
      openPauseModal(ps.dataset.pause);
      return;
    }
    const rs = e.target.closest('[data-resume]');
    if (rs) {
      handleResumeHabit(rs.dataset.resume);
      return;
    }
    const ed = e.target.closest('[data-edit]');
    const dl = e.target.closest('[data-del]');
    if (ed) openHabitModal(ed.dataset.edit);
    if (dl) {
      const h = state.habits.find((x) => x.id === dl.dataset.del);
      if (!h) return;
      ask(`Excluir "${h.name}" e todo o histórico?`).then((ok) => {
        if (!ok) return;
        state.habits = state.habits.filter((x) => x !== h);
        saveHabits();
        renderHabits();
        deleteHabitRemote(h.id);
      });
    }
  });

  // Clique direito marca diretamente como falha (✕)
  mainEl.addEventListener('contextmenu', (e) => {
    const c = e.target.closest('.d[data-h]');
    if (!c) return;
    e.preventDefault();
    mark(c.dataset.h, +c.dataset.n, 'f');
  });

  // Drag-and-drop para reordenar hábitos
  mainEl.addEventListener('pointerdown', (e) => {
    const g = e.target.closest('.grip');
    if (!g) return;
    e.preventDefault();
    const row = g.closest('.h');
    dragState = { row, y: e.clientY };
    row.classList.add('lift');
    document.body.classList.add('dragging');
  });

  addEventListener('pointermove', (e) => {
    if (!dragState) return;
    const r = dragState.row;
    r.style.transform = `translateY(${e.clientY - dragState.y}px)`;
    const b = r.getBoundingClientRect();
    const c = b.top + b.height / 2;
    const p = r.previousElementSibling;
    const n = r.nextElementSibling;

    if (
      p &&
      p.classList.contains('h') &&
      c < p.getBoundingClientRect().top + p.offsetHeight / 2
    ) {
      const h = p.offsetHeight;
      r.parentNode.insertBefore(r, p);
      dragState.y -= h;
    } else if (
      n &&
      n.classList.contains('h') &&
      c > n.getBoundingClientRect().top + n.offsetHeight / 2
    ) {
      const h = n.offsetHeight;
      r.parentNode.insertBefore(n, r);
      dragState.y += h;
    }
    r.style.transform = `translateY(${e.clientY - dragState.y}px)`;
  });

  function endDrag() {
    if (!dragState) return;
    const ids = [...mainEl.querySelectorAll('.h')].map((x) => x.dataset.id);
    state.habits.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
    dragState = null;
    document.body.classList.remove('dragging');
    saveHabits();
    renderHabits();
    quiet(pushHabits);
  }

  addEventListener('pointerup', endDrag);
  addEventListener('pointercancel', endDrag);

  // Modal de Diagrama de Pontos (#ddlg)
  $('ppm').onclick = () => shiftDotsMonth(-1);
  $('pnm').onclick = () => shiftDotsMonth(1);
  $('pclose').onclick = () => ddlg.close();

  // Modal de Ofensiva (#fdlg)
  $('fclose').onclick = () => fdlg.close();

  // Modal de Pausa (#pdlg)
  const pdlg = $('pdlg');
  if (pdlg) {
    $('pok').onclick = confirmPauseHabit;
    $('pcancel').onclick = () => {
      pausingHabit = null;
      pdlg.close();
    };
  }

  // Modal de Criar / Editar Hábito (#dlg)
  $('new').onclick = () => openHabitModal();
  $('dok').onclick = submitHabitForm;
  $('dcancel').onclick = () => dlg.close();
  $('dname').onkeydown = (e) => {
    if (e.key === 'Enter') submitHabitForm();
  };
  if ($('dgoalmin')) {
    $('dgoalmin').onkeydown = (e) => {
      if (e.key === 'Enter') submitHabitForm();
    };
  }
  $('ddel').onclick = () => {
    const h = editingHabit;
    if (!h) return;
    ask('Excluir este hábito?').then((ok) => {
      if (!ok) return;
      state.habits = state.habits.filter((x) => x !== h);
      saveHabits();
      dlg.close();
      renderHabits();
      deleteHabitRemote(h.id);
    });
  };

  // Botões de navegação de semana/mês no cabeçalho
  $('pw').onclick = () => shiftWeek(-1);
  $('nw').onclick = () => shiftWeek(1);
  $('pm').onclick = () => shiftMonth(-1);
  $('nm').onclick = () => shiftMonth(1);
  $('today').onclick = goToday;

  // Atalhos de teclado (apenas quando a aba Hábitos está ativa e sem foco em inputs/dialogs)
  document.addEventListener('keydown', (e) => {
    if (state.activeTab !== 'habits') return;
    if (document.querySelector('dialog[open]')) return;
    const tag = document.activeElement ? document.activeElement.tagName : '';
    if (['INPUT', 'SELECT', 'TEXTAREA'].includes(tag)) return;
    if (e.key === 'ArrowLeft') shiftWeek(-1);
    if (e.key === 'ArrowRight') shiftWeek(1);
  });

  // Verifica virada de dia (meia-noite) enquanto o app permanece aberto para marcar ontem como vermelho se ficou em branco
  const checkMidnightRollover = () => {
    const added = runAutoCloseBlankDays(false);
    if (added.length && state.activeTab === 'habits') {
      renderHabits();
    }
  };
  setInterval(checkMidnightRollover, 60000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkMidnightRollover();
  });
}
