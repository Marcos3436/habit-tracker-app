/* Gerado por scripts/release.mjs — NÃO editar à mão. Fallback para execução direta via file:// */
(() => {
'use strict';

/* === js/core/dates.js === */
/**
 * @fileoverview Motor de manipulação de datas em dias inteiros UTC desde 1970-01-01.
 * Evita bugs de fuso horário (horário de verão / meia-noite local vs UTC).
 */

const DAY = 864e5;
const WD = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'];
const MONTHS_SHORT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const MONTHS_INITIAL = 'JFMAMJJASOND';

/**
 * Converte um objeto Date para o número inteiro de dias desde 01/01/1970 (UTC).
 * @param {Date} d
 * @returns {number}
 */
const nOf = (d) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY);

/**
 * Converte o índice inteiro do dia (n) para string ISO 'YYYY-MM-DD'.
 * @param {number} n
 * @returns {string}
 */
const keyOf = (n) => new Date(n * DAY).toISOString().slice(0, 10);

/**
 * Converte uma string 'YYYY-MM-DD' de volta para o índice inteiro do dia (n).
 * @param {string} k
 * @returns {number}
 */
const parseKey = (k) => Math.floor(Date.parse(k) / DAY);

/**
 * Retorna o índice inteiro do dia de hoje.
 * @returns {number}
 */
const todayN = () => nOf(new Date());

/**
 * Retorna o dia da semana (0 = Domingo ... 6 = Sábado) para um dia n.
 * @param {number} n
 * @returns {number}
 */
const dow = (n) => (n + 4) % 7;

/**
 * Retorna o índice inteiro do primeiro dia do mês (m: 0..11) do ano y.
 * @param {number} y
 * @param {number} m
 * @returns {number}
 */
const mStart = (y, m) => Math.floor(Date.UTC(y, m, 1) / DAY);

/**
 * Retorna a quantidade de dias no mês (m: 0..11) do ano y.
 * @param {number} y
 * @param {number} m
 * @returns {number}
 */
const dim = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();

/**
 * Retorna a quantidade de semanas (linhas no calendário) de um mês.
 * @param {number} y
 * @param {number} m
 * @returns {number}
 */
const nWeeks = (y, m) => Math.ceil((dow(mStart(y, m)) + dim(y, m)) / 7);

/**
 * Formata o índice inteiro do dia (n) como 'DD/MM/AAAA'.
 * @param {number} n
 * @returns {string}
 */
const fmtD = (n) => keyOf(n).split('-').reverse().join('/');

/**
 * Formata mês e ano por extenso em português (ex.: "outubro de 2026").
 * @param {number} y
 * @param {number} m
 * @returns {string}
 */
const fmtMonthYear = (y, m) =>
  new Date(Date.UTC(y, m, 1)).toLocaleDateString('pt-BR', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });


/* === js/core/dom.js === */
/**
 * @fileoverview Utilitários de DOM, segurança (escape XSS), tema claro/escuro,
 * modal de confirmação assíncrono (compatível com Web e Electron) e sistema de Tooltips.
 */

const THEME_KEY = 'habit-tracker.theme';

/**
 * Atalho para document.getElementById.
 * @param {string} id
 * @returns {HTMLElement|null}
 */
const $ = (id) => document.getElementById(id);

/**
 * Escapa caracteres HTML especiais para prevenir XSS em templates.
 * @param {string} s
 * @returns {string}
 */
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));

/**
 * Gera um identificador único (UUID v4 ou fallback seguro).
 * @returns {string}
 */
const uid = () =>
  crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2);

/**
 * Modal de confirmação interno ao app (substitui o window.confirm nativo, que trava o Electron).
 * @param {string} msg Mensagem da pergunta
 * @param {string} [label='Excluir'] Texto do botão de confirmação
 * @returns {Promise<boolean>}
 */
function ask(msg, label = 'Excluir') {
  return new Promise((resolve) => {
    const q = $('qdlg');
    $('qmsg').textContent = msg;
    $('qyes').textContent = label;
    $('qyes').classList.toggle('danger', label === 'Excluir');
    q.returnValue = '';

    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      q.onclose = null;
      q.oncancel = null;
      resolve(ok);
    };

    $('qyes').onclick = () => {
      q.returnValue = 'y';
      if (q.open) q.close('y');
      finish(true);
    };
    $('qno').onclick = () => {
      q.returnValue = '';
      if (q.open) q.close('');
      finish(false);
    };
    q.oncancel = () => finish(false);
    q.onclose = () => finish(q.returnValue === 'y');
    q.showModal();
  });
}

/**
 * Inicializa e gerencia o tema Claro / Escuro.
 */
function initTheme() {
  const isDesktop = !!(window.rabituNative && window.rabituNative.isDesktop);
  if (isDesktop) document.documentElement.classList.add('is-desktop');

  function setTheme(theme) {
    document.documentElement.dataset.theme = theme;
    $('theme').textContent = theme === 'dark' ? '☀️' : '🌙';
    if (isDesktop && typeof window.rabituNative.setTitleBarTheme === 'function') {
      try {
        window.rabituNative.setTitleBarTheme(theme === 'dark');
      } catch (_) {}
    }
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch (_) {}
  }

  $('theme').onclick = () =>
    setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');

  let saved = null;
  try {
    saved = localStorage.getItem(THEME_KEY);
  } catch (_) {}

  const prefersDark = matchMedia('(prefers-color-scheme: dark)').matches;
  setTheme(saved || (prefersDark ? 'dark' : 'light'));
}

/** Tempo padrão (em ms) com o cursor sobre o elemento antes de exibir a descrição: 1,75s */
const DEFAULT_TIP_DELAY = 1750;

/**
 * Inicializa o sistema de Tooltips customizados baseado na Popover API.
 */
function initTooltips() {
  const tip = $('tip');
  let tipEl = null;
  let tipTimer = null;

  function hideTip() {
    clearTimeout(tipTimer);
    tipEl = null;
    try {
      tip.hidePopover();
    } catch (_) {}
  }

  function showTip(el) {
    tipEl = el;
    tip.textContent = el.dataset.tip;
    try {
      if (!tip.matches(':popover-open')) tip.showPopover();
    } catch (_) {}
    const r = el.getBoundingClientRect();
    const t = tip.getBoundingClientRect();
    let x = r.left + r.width / 2 - t.width / 2;
    let y = r.top - t.height - 10;
    if (y < 6) y = r.bottom + 10;
    tip.style.left = Math.max(6, Math.min(x, innerWidth - t.width - 6)) + 'px';
    tip.style.top = y + 'px';
  }

  document.addEventListener('mouseover', (e) => {
    const el = e.target.closest('[title],[data-tip]');
    if (el) {
      const t = el.getAttribute('title');
      if (t) {
        el.dataset.tip = t;
        el.removeAttribute('title');
      }
    }
    if (el && el.dataset.tip) {
      if (el !== tipEl) {
        hideTip();
        tipEl = el;
        const delay = +el.dataset.tipDelay || DEFAULT_TIP_DELAY;
        tipTimer = setTimeout(() => {
          if (tipEl === el) showTip(el);
        }, delay);
      }
    } else {
      hideTip();
    }
  });

  document.addEventListener('mousedown', hideTip);
  document.addEventListener('scroll', hideTip, true);
  document.documentElement.addEventListener('mouseleave', hideTip);
}


/* === js/core/state.js === */
/**
 * @fileoverview Gerenciamento centralizado de estado da aplicação,
 * persistência em LocalStorage, cálculo de ofensivas (streaks) e regras de negócio do Tanque de Lazer.
 */

const KEY = 'habit-tracker.v1';
const MOCK_KEY = 'habit-tracker.is-mock';
const BK = 'habit-tracker.bank.v1';
const RK = 'habit-tracker.reward.v1';
const FK = 'habit-tracker.focus.v1';
const HK = 'habit-tracker.hub.v1';
const MK = 'habit-tracker.meta.v1';

/* Constantes Padrão de Recompensa (Tanque de Lazer):
 * 30 min (0,5h) de estudo = 1 crédito = 20 min de lazer
 * Cada hábito concluído = 0,5 crédito = 10 min de lazer
 * (Todas configuráveis pelo usuário em Configurações -> Tanque de Lazer)
 */
const CAP = 500;
const PER = 0.5;
const MINS = 20;
const HABCREDIT = 0.5;
const HABMIN = MINS * HABCREDIT;
const DEFAULT_STUDY_MIN_PER_CREDIT = 30;
const DEFAULT_HABIT_CREDITS = 0.5;
const DEFAULT_LEISURE_MIN_PER_CREDIT = 20;
/** Janela máxima (em dias passados) permitida para marcar/desmarcar um hábito. */
const HABIT_EDIT_WINDOW_DAYS = 2;
/** Prazo (em dias) após a confirmação de um hábito concluído a partir do qual não pode mais ser desmarcado. */
const HABIT_REGRET_LOCK_DAYS = 2;
/** Limite padrão de dívida máxima no Tanque de Lazer (em créditos positivos: 5 => teto de -5 créditos). */
const DEFAULT_MAX_DEBT_CREDITS = 5;

/**
 * Gera dados iniciais de demonstração quando o app é aberto pela primeira vez.
 */
function createMockHabits() {
  let s = 7;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const t = todayN();
  const mk = (name, p) => ({
    id: uid(),
    name,
    dates: Array.from({ length: 60 }, (_, i) => i + 1)
      .filter(() => r() < p)
      .map((i) => keyOf(t - i)),
    fails: [],
  });
  return [
    mk('2h de estudo', 0.8),
    mk('5 Lições duolingo', 0.9),
    mk('15m de limpeza', 0.6),
    mk('Treino', 0.5),
  ];
}

/* Inicialização do estado local */
let loadedHabits = null;
let isMock = false;
try {
  loadedHabits = JSON.parse(localStorage.getItem(KEY));
  isMock = localStorage.getItem(MOCK_KEY) === '1';
} catch (_) {}

if (!loadedHabits) {
  loadedHabits = createMockHabits();
  isMock = true;
  try {
    localStorage.setItem(MOCK_KEY, '1');
  } catch (_) {}
}
loadedHabits.forEach((h) => {
  h.dates = h.dates || [];
  h.fails = h.fails || [];
  h.pauses = Array.isArray(h.pauses) ? h.pauses : [];
  h.confirmedAt = h.confirmedAt && typeof h.confirmedAt === 'object' ? h.confirmedAt : {};
  h.goalMin = Math.max(0, Math.round(+h.goalMin || 0));
  if (typeof h.createdAt !== 'string') h.createdAt = null;
});

let loadedBank = [];
try {
  loadedBank = JSON.parse(localStorage.getItem(BK)) || [];
} catch (_) {}
loadedBank.forEach((b) => {
  b.done = b.done || [];
  b.half = b.half || [];
});

let loadedRw = {
  hours: 0,
  spentMin: 0,
  habitMin: 0,
  maxDebtCredits: DEFAULT_MAX_DEBT_CREDITS,
  studyMinPerCredit: DEFAULT_STUDY_MIN_PER_CREDIT,
  habitCredits: DEFAULT_HABIT_CREDITS,
  leisureMinPerCredit: DEFAULT_LEISURE_MIN_PER_CREDIT,
  at: 0,
};
let rwSaved = false;
try {
  const j = JSON.parse(localStorage.getItem(RK));
  if (j) {
    Object.assign(loadedRw, j);
    rwSaved = true;
  }
} catch (_) {}
if (!Number.isFinite(+loadedRw.maxDebtCredits) || +loadedRw.maxDebtCredits < 0) {
  loadedRw.maxDebtCredits = DEFAULT_MAX_DEBT_CREDITS;
} else {
  loadedRw.maxDebtCredits = Math.min(100, Math.round(+loadedRw.maxDebtCredits * 10) / 10);
}
if (!Number.isFinite(+loadedRw.studyMinPerCredit) || +loadedRw.studyMinPerCredit < 1) {
  loadedRw.studyMinPerCredit = DEFAULT_STUDY_MIN_PER_CREDIT;
} else {
  loadedRw.studyMinPerCredit = Math.max(5, Math.min(480, Math.round(+loadedRw.studyMinPerCredit)));
}
if (!Number.isFinite(+loadedRw.habitCredits) || +loadedRw.habitCredits < 0) {
  loadedRw.habitCredits = DEFAULT_HABIT_CREDITS;
} else {
  loadedRw.habitCredits = Math.max(0, Math.min(20, Math.round(+loadedRw.habitCredits * 100) / 100));
}
if (!Number.isFinite(+loadedRw.leisureMinPerCredit) || +loadedRw.leisureMinPerCredit < 1) {
  loadedRw.leisureMinPerCredit = DEFAULT_LEISURE_MIN_PER_CREDIT;
} else {
  loadedRw.leisureMinPerCredit = Math.max(1, Math.min(240, Math.round(+loadedRw.leisureMinPerCredit)));
}

// Migração de formato legado (créditos usados -> minutos)
if (loadedRw.spent !== undefined) {
  loadedRw.spentMin = (loadedRw.spentMin || 0) + loadedRw.spent * MINS;
  delete loadedRw.spent;
}
if (!rwSaved) {
  loadedRw.hours =
    Math.round(loadedBank.reduce((a, b) => a + b.done.length * b.hours, 0) * 100) / 100;
}

// Migração da regra de hábitos: antes 1 hábito = 15 min; agora 0,5 crédito = 10 min.
// Reescala o acumulado uma única vez para que desmarcar hábitos antigos continue consistente.
if (loadedRw.habitRule !== 2) {
  if (rwSaved && loadedRw.habitMin) {
    loadedRw.habitMin = Math.round((loadedRw.habitMin * HABMIN) / 15);
    loadedRw.at = Date.now(); // mais recente que a nuvem: o novo valor é enviado ao Supabase
  }
  loadedRw.habitRule = 2;
  try {
    localStorage.setItem(RK, JSON.stringify(loadedRw));
  } catch (_) {}
}

const DEFAULT_TIMERS = [
  { id: 't-30m', name: '30 minutos', durationSec: 1800 },
  { id: 't-15m', name: '15 minutos', durationSec: 900 },
  { id: 't-60m', name: '1 hora', durationSec: 3600 },
];

let loadedFocus = {
  sessionMin: 180,
  skipBreaks: false,
  blockMin: 60,
  breakMin: 5,
  sound: true,
  soundType: 'chime',
  dailyGoalMin: 240,
  history: {},
  timers: DEFAULT_TIMERS.map((t) => ({ ...t })),
  subtab: 'focus',
  linkedTarget: null,
  linkProgress: {},
  at: 0,
};
try {
  const f = JSON.parse(localStorage.getItem(FK));
  if (f && typeof f === 'object') {
    Object.assign(loadedFocus, f);
    if (!f.soundType) {
      loadedFocus.soundType = f.sound === false ? 'off' : 'chime';
    }
    loadedFocus.history = loadedFocus.history && typeof loadedFocus.history === 'object' ? loadedFocus.history : {};
    if (!Array.isArray(loadedFocus.timers)) {
      loadedFocus.timers = DEFAULT_TIMERS.map((t) => ({ ...t }));
    } else {
      loadedFocus.timers = loadedFocus.timers
        .filter((t) => t && typeof t === 'object')
        .map((t, idx) => ({
          id: String(t.id || `t-${idx}-${uid()}`),
          name: String(t.name || `Temporizador ${idx + 1}`).slice(0, 40),
          durationSec: Math.max(1, Math.min(359999, Math.round(+t.durationSec || 60))),
        }));
    }
    if (loadedFocus.subtab !== 'timer') loadedFocus.subtab = 'focus';
    loadedFocus.linkProgress =
      loadedFocus.linkProgress && typeof loadedFocus.linkProgress === 'object'
        ? loadedFocus.linkProgress
        : {};
    if (
      !loadedFocus.linkedTarget ||
      typeof loadedFocus.linkedTarget !== 'object' ||
      !['habit', 'bank'].includes(loadedFocus.linkedTarget.type) ||
      !loadedFocus.linkedTarget.id
    ) {
      loadedFocus.linkedTarget = null;
    }
  }
} catch (_) {}

const now = new Date();

/* Hub "Rabitures": módulos ativos, módulo aberto e os dados de cada módulo (somente local por enquanto;
 * tudo fica em um único objeto com carimbo `at`, pronto para sincronizar com a nuvem no futuro). */
let loadedHub = { enabled: ['clock'], active: 'clock', data: {}, at: 0 };
try {
  const h = JSON.parse(localStorage.getItem(HK));
  if (h && typeof h === 'object') {
    if (Array.isArray(h.enabled)) loadedHub.enabled = h.enabled.filter((x) => typeof x === 'string');
    if (typeof h.active === 'string') loadedHub.active = h.active;
    if (h.data && typeof h.data === 'object' && !Array.isArray(h.data)) loadedHub.data = h.data;
    loadedHub.at = +h.at || 0;
  }
} catch (_) {}

/* Metadados de regras locais (ex.: data de ativação do fechamento automático de dias em branco). */
let loadedMeta = { autoCloseSince: keyOf(todayN()) };
let metaExisted = false;
try {
  const mm = JSON.parse(localStorage.getItem(MK));
  if (mm && typeof mm === 'object') {
    if (typeof mm.autoCloseSince === 'string' && Number.isFinite(parseKey(mm.autoCloseSince))) {
      loadedMeta.autoCloseSince = mm.autoCloseSince;
      metaExisted = true;
    }
  }
} catch (_) {}
if (!metaExisted) {
  try {
    localStorage.setItem(MK, JSON.stringify(loadedMeta));
  } catch (_) {}
}

/**
 * Estado reativo compartilhado entre os módulos.
 */
const state = {
  habits: loadedHabits,
  isMock,
  bank: loadedBank,
  rw: loadedRw,
  focus: loadedFocus,
  hub: loadedHub,
  meta: loadedMeta,
  activeTab: 'habits',
  view: {
    y: now.getFullYear(),
    m: now.getMonth(),
    w: 0,
  },
};

/* Listeners de atualização de interface */
const listeners = new Set();
function subscribeUI(fn) {
  listeners.add(fn);
}
function notifyUI() {
  listeners.forEach((fn) => fn());
}

/**
 * Salva a lista de hábitos no LocalStorage.
 * @param {boolean} [userAction=true] Se verdadeiro, desmarca a flag de dados mock.
 */
function saveHabits(userAction = true) {
  if (userAction && state.isMock) {
    state.isMock = false;
    try {
      localStorage.removeItem(MOCK_KEY);
    } catch (_) {}
  }
  try {
    localStorage.setItem(KEY, JSON.stringify(state.habits));
  } catch (_) {}
}

/**
 * Salva a lista de atividades do Banco de Horas no LocalStorage.
 */
function saveBank() {
  try {
    localStorage.setItem(BK, JSON.stringify(state.bank));
  } catch (_) {}
}

/**
 * Salva o estado do Tanque de Lazer no LocalStorage.
 */
function persistRw() {
  try {
    localStorage.setItem(RK, JSON.stringify(state.rw));
  } catch (_) {}
  notifyUI();
}

/**
 * Salva as configurações e histórico do Relógio de Foco no LocalStorage.
 */
function saveFocus() {
  try {
    localStorage.setItem(FK, JSON.stringify(state.focus));
  } catch (_) {}
}

/**
 * Salva os módulos ativos e os dados dos módulos do hub "Rabitures" no LocalStorage.
 */
function saveHub() {
  state.hub.at = Date.now();
  try {
    localStorage.setItem(HK, JSON.stringify(state.hub));
  } catch (_) {}
}

/**
 * Verifica se um dia pode ser marcado/desmarcado pelo usuário.
 * Bloqueia dias futuros e dias com mais de `maxPastDays` dias passados (padrão: 2 dias).
 * @param {number} dayInt Índice inteiro UTC do dia
 * @param {number} [todayInt=todayN()] Índice inteiro UTC de hoje
 * @param {number} [maxPastDays=HABIT_EDIT_WINDOW_DAYS]
 * @returns {boolean}
 */
function isHabitDayEditable(
  dayInt,
  todayInt = todayN(),
  maxPastDays = HABIT_EDIT_WINDOW_DAYS
) {
  return dayInt <= todayInt && dayInt >= todayInt - maxPastDays;
}

/**
 * Trava de "Arrependimento" (nativa): impede desmarcar um hábito já concluído (✓) após
 * 2 dias da confirmação (ou caso o dia já esteja fora da janela de edição de 2 dias).
 * @param {{dates?: string[], confirmedAt?: Record<string, number>}} habit
 * @param {number} dayInt Índice inteiro UTC do dia
 * @param {number} [nowMs=Date.now()]
 * @param {number} [todayInt=todayN()]
 * @returns {boolean}
 */
function isHabitCompletionLocked(
  habit,
  dayInt,
  nowMs = Date.now(),
  todayInt = todayN()
) {
  if (!habit) return false;
  const k = keyOf(dayInt);
  if (!Array.isArray(habit.dates) || !habit.dates.includes(k)) return false;
  if (dayInt < todayInt - HABIT_REGRET_LOCK_DAYS) return true;
  const ts = habit.confirmedAt && +habit.confirmedAt[k];
  if (Number.isFinite(ts) && ts > 0 && nowMs - ts >= HABIT_REGRET_LOCK_DAYS * DAY) {
    return true;
  }
  return false;
}

/**
 * Fechamento automático de dias em branco ao virar o dia (de ontem para trás).
 * Percorre apenas de `sinceKey` (e da data de criação de cada hábito) até ontem (`todayInt - 1`),
 * marcando automaticamente como vermelho/falha (✕) dias deixados sem ✓, sem ✕ e sem pausa.
 * Dias dentro da janela de 2 dias (`ontem` e `anteontem`) continuam editáveis pelo usuário;
 * após 2 dias passados, a trava de edição impede qualquer alteração.
 * @param {Array<{id: string, dates?: string[], fails?: string[], pauses?: Array<any>, createdAt?: string|null}>} habits
 * @param {string} sinceKey Data 'YYYY-MM-DD' de ativação da regra
 * @param {number} [todayInt=todayN()]
 * @returns {Array<{habitId: string, key: string}>} Marcações de falha criadas automaticamente
 */
function autoCloseBlankHabitDays(
  habits,
  sinceKey,
  todayInt = todayN()
) {
  const list = Array.isArray(habits) ? habits : [];
  const sinceN = parseKey(sinceKey);
  const cutoff = todayInt - 1; // assim que o dia vira, ontem (sem marcação) já fica vermelho
  if (!Number.isFinite(sinceN) || cutoff < sinceN) return [];

  const added = [];
  for (const h of list) {
    if (!h) continue;
    h.dates = Array.isArray(h.dates) ? h.dates : [];
    h.fails = Array.isArray(h.fails) ? h.fails : [];
    const createdN = h.createdAt ? parseKey(h.createdAt) : NaN;
    const startN = Number.isFinite(createdN) ? Math.max(sinceN, createdN) : sinceN;
    if (cutoff < startN) continue;

    const doneSet = new Set(h.dates);
    const failSet = new Set(h.fails);
    for (let n = startN; n <= cutoff; n++) {
      const k = keyOf(n);
      if (doneSet.has(k) || failSet.has(k) || isHabitPausedOnDay(h, n)) continue;
      h.fails.push(k);
      failSet.add(k);
      added.push({ habitId: h.id, key: k });
    }
  }
  return added;
}

/**
 * Retorna a configuração normalizada do Tanque de Lazer (conversões de estudo, hábitos, lazer e dívida).
 * @param {object} [rw=state.rw]
 */
function getRewardConfig(rw = state.rw) {
  const src = rw && typeof rw === 'object' ? rw : {};
  const studyMinPerCredit =
    Number.isFinite(+src.studyMinPerCredit) && +src.studyMinPerCredit >= 5
      ? Math.min(480, Math.round(+src.studyMinPerCredit))
      : DEFAULT_STUDY_MIN_PER_CREDIT;
  const habitCredits =
    Number.isFinite(+src.habitCredits) && +src.habitCredits >= 0
      ? Math.min(20, Math.round(+src.habitCredits * 100) / 100)
      : DEFAULT_HABIT_CREDITS;
  const leisureMinPerCredit =
    Number.isFinite(+src.leisureMinPerCredit) && +src.leisureMinPerCredit >= 1
      ? Math.min(240, Math.round(+src.leisureMinPerCredit))
      : DEFAULT_LEISURE_MIN_PER_CREDIT;
  const maxDebtCredits =
    Number.isFinite(+src.maxDebtCredits) && +src.maxDebtCredits >= 0
      ? Math.min(100, Math.round(+src.maxDebtCredits * 10) / 10)
      : DEFAULT_MAX_DEBT_CREDITS;
  const habitLeisureMin = Math.round(habitCredits * leisureMinPerCredit * 100) / 100;
  return {
    studyMinPerCredit,
    habitCredits,
    leisureMinPerCredit,
    maxDebtCredits,
    habitLeisureMin,
  };
}

/**
 * Verifica se o consumo de lazer respeita o teto configurável de dívida no Tanque de Lazer.
 * @param {number} currentBalanceCredits Saldo atual em créditos
 * @param {number} spendMin Minutos de lazer que o usuário quer gastar
 * @param {number} [maxDebtCredits=DEFAULT_MAX_DEBT_CREDITS] Limite máximo de dívida (ex.: 5 => até -5 créditos)
 * @param {number} [leisureMinPerCredit=MINS] Quantos minutos de lazer equivalem a 1 crédito
 * @returns {{allowed: boolean, afterBalance: number, maxDebt: number, deficitCredits: number}}
 */
function canSpendLeisure(
  currentBalanceCredits,
  spendMin,
  maxDebtCredits = DEFAULT_MAX_DEBT_CREDITS,
  leisureMinPerCredit = MINS
) {
  const maxDebt = Math.max(0, Number.isFinite(+maxDebtCredits) ? +maxDebtCredits : DEFAULT_MAX_DEBT_CREDITS);
  const minPerCr = Math.max(1, Number.isFinite(+leisureMinPerCredit) && +leisureMinPerCredit > 0 ? +leisureMinPerCredit : MINS);
  const deltaCredits = Math.max(0, +spendMin || 0) / minPerCr;
  const afterBalance = currentBalanceCredits - deltaCredits;
  const allowed = afterBalance >= -maxDebt - 1e-9;
  return {
    allowed,
    afterBalance,
    maxDebt,
    deficitCredits: Math.max(0, -afterBalance),
  };
}

const DEBT_BLOCK_MSGS = [
  'Respeitar seus limites é parte da disciplina. Faça uma sessão de foco ou conclua um hábito para recuperar o verde — você consegue!',
  'Seu tanque chegou ao limite de proteção para você não desanimar. Um bloco de estudo ou um hábito concluído já começa a virar o jogo!',
  'Pausa no lazer para proteger sua jornada: cada pequeno avanço no foco traz seu tanque de volta ao positivo. Vamos nessa!',
];

const DEBT_WARN_MSGS = [
  'Seu tanque entrou no vermelho, mas ainda está fácil de recuperar. Um hábito ou 30 min de foco já diminuem bem a dívida!',
  'Lembrete amigo: manter a dívida pequena torna muito mais leve voltar ao verde. Que tal uma sessão rápida de concentração?',
  'Resiliência acima de culpa: anote o descanso, respire fundo e retome o ritmo no próximo bloco de estudo!',
];

/**
 * Gera uma notificação personalizada de motivação e resiliência quando o Tanque está negativo.
 * @param {number} balanceCredits Saldo atual (ou projetado) em créditos
 * @param {number} maxDebtCredits Teto de dívida configurado
 * @param {boolean} [blocked=false] Se o gasto foi bloqueado pelo teto
 * @param {number} [seed=0] Índice determinístico opcional para escolha da mensagem
 * @returns {{title: string, body: string}}
 */
function pickDebtMotivationMessage(balanceCredits, maxDebtCredits, blocked = false, seed = 0) {
  const maxDebt = Math.max(0, +maxDebtCredits || 0);
  const pool = blocked ? DEBT_BLOCK_MSGS : DEBT_WARN_MSGS;
  const msg = pool[Math.abs(Math.floor(seed)) % pool.length];
  const limTxt = maxDebt === 0 ? '0 créditos' : `-${maxDebt.toLocaleString('pt-BR')} créditos`;
  const balTxt = (Math.round(balanceCredits * 100) / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  if (blocked) {
    return {
      title: `🛡️ Limite de dívida atingido (${limTxt})`,
      body: `Saldo atual: ${balTxt} cr. ${msg}`,
    };
  }
  return {
    title: '🌱 Tanque de lazer no vermelho — hora de virar o jogo!',
    body: `Saldo atual: ${balTxt} cr (limite ${limTxt}). ${msg}`,
  };
}

/**
 * Verifica se um hábito está em período de pausa (férias/descanso) em um dia específico.
 * @param {{pauses?: Array<{from: string, to?: string|null}>}} habit
 * @param {number} dayInt Índice inteiro UTC do dia
 * @returns {boolean}
 */
function isHabitPausedOnDay(habit, dayInt) {
  const pauses = habit && Array.isArray(habit.pauses) ? habit.pauses : [];
  for (const p of pauses) {
    if (!p || !p.from) continue;
    const fromN = parseKey(p.from);
    if (!Number.isFinite(fromN)) continue;
    if (dayInt < fromN) continue;
    if (!p.to) return true;
    const toN = parseKey(p.to);
    if (Number.isFinite(toN) && dayInt <= toN) return true;
  }
  return false;
}

/**
 * Indica se o hábito está pausado hoje.
 * @param {{pauses?: Array<{from: string, to?: string|null}>}} habit
 * @param {number} [todayInt=todayN()]
 * @returns {boolean}
 */
function isHabitCurrentlyPaused(habit, todayInt = todayN()) {
  return isHabitPausedOnDay(habit, todayInt);
}

/**
 * Retorna a data de retorno programada (YYYY-MM-DD) caso o hábito esteja pausado com data limite.
 * @param {{pauses?: Array<{from: string, to?: string|null}>}} habit
 * @param {number} [todayInt=todayN()]
 * @returns {string|null}
 */
function getActivePauseUntil(habit, todayInt = todayN()) {
  const pauses = habit && Array.isArray(habit.pauses) ? habit.pauses : [];
  for (const p of pauses) {
    if (!p || !p.from) continue;
    const fromN = parseKey(p.from);
    if (!Number.isFinite(fromN) || todayInt < fromN) continue;
    if (!p.to) return null;
    const toN = parseKey(p.to);
    if (Number.isFinite(toN) && todayInt <= toN) return p.to;
  }
  return null;
}

/**
 * Pausa um hábito a partir de hoje (por tempo indeterminado ou até `untilKey`), preservando a ofensiva.
 * @param {{pauses?: Array<{from: string, to?: string|null}>}} habit
 * @param {string|null} [untilKey=null] Data final 'YYYY-MM-DD' opcional (inclusiva)
 * @param {number} [todayInt=todayN()]
 */
function pauseHabit(habit, untilKey = null, todayInt = todayN()) {
  if (!habit) return;
  habit.pauses = Array.isArray(habit.pauses) ? habit.pauses : [];
  const todayKey = keyOf(todayInt);
  const cleanUntil =
    untilKey && Number.isFinite(parseKey(untilKey)) && parseKey(untilKey) >= todayInt
      ? untilKey
      : null;

  // Atualiza período ativo existente se já houver um cobrindo hoje
  for (const p of habit.pauses) {
    if (!p || !p.from) continue;
    const fromN = parseKey(p.from);
    const toN = p.to ? parseKey(p.to) : null;
    if (Number.isFinite(fromN) && todayInt >= fromN && (toN === null || todayInt <= toN)) {
      p.to = cleanUntil;
      return;
    }
  }
  habit.pauses.push({ from: todayKey, to: cleanUntil });
}

/**
 * Retoma um hábito pausado, liberando o dia de hoje para novas marcações e preservando os dias pausados anteriores.
 * @param {{pauses?: Array<{from: string, to?: string|null}>}} habit
 * @param {number} [todayInt=todayN()]
 */
function resumeHabit(habit, todayInt = todayN()) {
  if (!habit || !Array.isArray(habit.pauses)) return;
  const yesterdayKey = keyOf(todayInt - 1);
  const next = [];
  for (const p of habit.pauses) {
    if (!p || !p.from) continue;
    const fromN = parseKey(p.from);
    if (!Number.isFinite(fromN)) continue;
    if (fromN >= todayInt) continue; // Pausa iniciada hoje ou futura: descarta sem deixar resíduo
    const toN = p.to ? parseKey(p.to) : null;
    if (toN === null || toN >= todayInt) {
      next.push({ from: p.from, to: yesterdayKey });
    } else {
      next.push(p);
    }
  }
  habit.pauses = next;
}

/**
 * Calcula estatísticas de ofensiva (streak atual, melhor ofensiva e total) de um hábito.
 * Dias em pausa atuam como ponte: não somam na ofensiva, mas também não a quebram.
 * @param {{dates: string[], pauses?: Array<{from: string, to?: string|null}>}} h
 * @param {number} [todayInt=todayN()]
 * @returns {{cur: number, best: number, total: number}}
 */
function stats(h, todayInt = todayN()) {
  const set = new Set(h.dates || []);
  const nums = [...set].map(parseKey).filter(Number.isFinite).sort((a, b) => a - b);
  if (!nums.length) return { cur: 0, best: 0, total: 0 };

  const minDate = nums[0];
  let n = todayInt;
  let cur = 0;
  if (!set.has(keyOf(n))) n--; // Hoje ainda pode ser marcado sem quebrar a ofensiva de ontem
  while (n >= minDate) {
    if (set.has(keyOf(n))) {
      cur++;
      n--;
    } else if (isHabitPausedOnDay(h, n)) {
      n--;
    } else {
      break;
    }
  }

  let best = 0;
  let run = 0;
  let p = null;
  for (const x of nums) {
    if (p === null) {
      run = 1;
    } else if (x === p + 1) {
      run++;
    } else {
      let bridged = true;
      for (let d = p + 1; d < x; d++) {
        if (!isHabitPausedOnDay(h, d)) {
          bridged = false;
          break;
        }
      }
      run = bridged ? run + 1 : 1;
    }
    best = Math.max(best, run);
    p = x;
  }
  return { cur, best, total: set.size };
}

/**
 * Calcula créditos ganhos pelas horas acumuladas no Banco de Horas (usando a taxa configurada).
 * @param {object} [rw=state.rw]
 * @returns {number}
 */
const earned = (rw = state.rw) => {
  const { studyMinPerCredit } = getRewardConfig(rw);
  return Math.floor(((rw.hours || 0) * 60 + 1e-6) / studyMinPerCredit);
};

/**
 * Calcula o saldo líquido em créditos de lazer (pode ser negativo em caso de dívida).
 * @param {object} [rw=state.rw]
 * @returns {number}
 */
const balance = (rw = state.rw) => {
  const { leisureMinPerCredit } = getRewardConfig(rw);
  return (earned(rw) * leisureMinPerCredit + (rw.habitMin || 0) - (rw.spentMin || 0)) / leisureMinPerCredit;
};

/**
 * Formata minutos em string legível (ex.: "45 min" ou "1h30").
 * @param {number} m
 * @returns {string}
 */
const fMin = (m) =>
  m >= 60
    ? Math.floor(m / 60) + 'h' + (m % 60 ? String(m % 60).padStart(2, '0') : '')
    : m + ' min';

/**
 * Formata horas decimais no padrão brasileiro (ex.: "1,5h").
 * @param {number} h
 * @returns {string}
 */
const fH = (h) => (Math.round(h * 100) / 100).toLocaleString('pt-BR') + 'h';


/* === js/core/supabase.js === */
/**
 * @fileoverview Cliente REST direto para o Supabase (sem dependências externas)
 * e motor de sincronização bidirecional (Hábitos, Conclusões, Banco de Horas e Tanque de Lazer).
 */

const SB_KEY = 'habit-tracker.sb';
const UP = { Prefer: 'resolution=merge-duplicates,return=minimal' };

/**
 * Obtém a configuração salva do Supabase (URL e Anon Key).
 * @returns {{url?: string, key?: string}}
 */
const cfg = () => {
  try {
    return JSON.parse(localStorage.getItem(SB_KEY)) || {};
  } catch (_) {
    return {};
  }
};

/**
 * Verifica se a sincronização em nuvem está configurada.
 * @returns {boolean}
 */
const isCloudOn = () => {
  const c = cfg();
  return !!(c.url && c.key);
};

/**
 * Atualiza o indicador visual de status da nuvem no topo da tela.
 * @param {'off'|'busy'|'ok'|'err'} st
 * @param {string} [msg]
 */
function cloud(st, msg) {
  const labels = {
    off: 'off',
    busy: 'sincronizando…',
    ok: 'ok',
    err: 'erro',
  };
  const safeSt = labels[st] ? st : 'off';
  const cs = $('cs');
  if (cs) cs.textContent = labels[safeSt];
  const tipText = msg || (safeSt === 'off' ? 'Desconectado — configure o Supabase para sincronizar na nuvem.' : 'Supabase');
  const cloudBtn = $('cloud');
  if (cloudBtn) cloudBtn.dataset.tip = tipText;
  const badge = $('cs-badge');
  if (badge) badge.className = `set-cloud-badge st-${safeSt}`;
  const detail = $('set-cloud-detail');
  if (detail) detail.textContent = tipText;
  const dot = $('settings-cloud-dot');
  if (dot) dot.className = `gear-cloud st-${safeSt}`;
}

/**
 * Executa uma chamada HTTP para a API REST v1 do Supabase.
 * @param {string} path Caminho relativo em /rest/v1/
 * @param {RequestInit} [o={}] Opções do fetch
 * @returns {Promise<any>}
 */
async function sb(path, o = {}) {
  const c = cfg();
  const baseUrl = c.url.replace(/\/$/, '');
  const res = await fetch(`${baseUrl}/rest/v1/${path}`, {
    ...o,
    headers: {
      apikey: c.key,
      Authorization: 'Bearer ' + c.key,
      'Content-Type': 'application/json',
      ...(o.headers || {}),
    },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(text);
  return text ? JSON.parse(text) : null;
}

/**
 * Busca todos os registros paginados de uma tabela do Supabase (blocos de 1000).
 * @param {string} query Query string inicial (ex.: 'habits?select=*')
 * @returns {Promise<any[]>}
 */
async function sbAll(query) {
  let out = [];
  let off = 0;
  for (;;) {
    const r = await sb(`${query}&limit=1000&offset=${off}`);
    out = out.concat(r);
    if (r.length < 1000) break;
    off += 1000;
  }
  return out;
}

/**
 * Executa uma operação assíncrona na nuvem em background se estiver conectado.
 * @param {() => Promise<any>} fn
 */
const quiet = (fn) => {
  if (isCloudOn()) {
    fn()
      .then(() => cloud('ok', 'Última sincronização: ' + new Date().toLocaleTimeString()))
      .catch((e) => cloud('err', e.message));
  }
};

/* ---------- Sincronização de Hábitos e Marcações ---------- */

async function pushHabits() {
  if (!state.habits.length) return;
  const rows = state.habits.map((h, i) => ({
    id: h.id,
    name: h.name,
    position: i,
  }));
  try {
    await sb('habits', { method: 'POST', headers: UP, body: JSON.stringify(rows) });
  } catch (e) {
    if (!/position/i.test(e.message)) throw e;
    await sb('habits', {
      method: 'POST',
      headers: UP,
      body: JSON.stringify(rows.map(({ id, name }) => ({ id, name }))),
    });
  }
}

async function pushDay(id, k, st) {
  const del = () =>
    sb(`completions?habit_id=eq.${encodeURIComponent(id)}&day=eq.${k}`, {
      method: 'DELETE',
    });
  if (!st) return del();
  const post = (b) =>
    sb('completions', { method: 'POST', headers: UP, body: JSON.stringify([b]) });
  try {
    await post({ habit_id: id, day: k, status: st === 'f' ? 'fail' : 'done' });
  } catch (e) {
    if (!/status/i.test(e.message)) throw e;
    if (st === 'd') await post({ habit_id: id, day: k });
    else await del();
  }
}

async function pushRows(rows) {
  if (!rows.length) return;
  const go = async (r) => {
    for (let i = 0; i < r.length; i += 500) {
      await sb('completions', {
        method: 'POST',
        headers: UP,
        body: JSON.stringify(r.slice(i, i + 500)),
      });
    }
  };
  try {
    await go(rows);
  } catch (e) {
    if (!/status/i.test(e.message)) throw e;
    await go(
      rows
        .filter((r) => r.status === 'done')
        .map(({ habit_id, day }) => ({ habit_id, day }))
    );
  }
}

function deleteHabitRemote(id) {
  quiet(() => sb('habits?id=eq.' + encodeURIComponent(id), { method: 'DELETE' }));
}

/* ---------- Sincronização do Banco de Horas ---------- */

async function pushBankItems() {
  if (!state.bank.length) return;
  await sb('study_items', {
    method: 'POST',
    headers: UP,
    body: JSON.stringify(
      state.bank.map((b, i) => ({
        id: b.id,
        name: b.name,
        size: b.size,
        hours: b.hours,
        position: i,
      }))
    ),
  });
}

function toggleBankSquareRemote(itemId, idx, had) {
  quiet(() =>
    had
      ? sb(`study_progress?item_id=eq.${encodeURIComponent(itemId)}&idx=eq.${idx}`, {
          method: 'DELETE',
        })
      : sb('study_progress', {
          method: 'POST',
          headers: UP,
          body: JSON.stringify([{ item_id: itemId, idx }]),
        })
  );
}

function saveBankItemRemote(itemId, shrink, newSize) {
  quiet(async () => {
    await pushBankItems();
    if (shrink) {
      await sb(
        `study_progress?item_id=eq.${encodeURIComponent(itemId)}&idx=gte.${newSize}`,
        { method: 'DELETE' }
      );
    }
  });
}

function deleteBankItemRemote(itemId) {
  quiet(() => sb('study_items?id=eq.' + encodeURIComponent(itemId), { method: 'DELETE' }));
}

async function syncBank() {
  if (!isCloudOn()) return;
  const ri = await sbAll('study_items?select=*');
  const rp = await sbAll('study_progress?select=item_id,idx');

  ri.sort((a, b) => (a.position || 0) - (b.position || 0)).forEach((r) => {
    const existing = state.bank.find((b) => b.id === r.id);
    if (!existing) {
      state.bank.push({
        id: r.id,
        name: r.name,
        size: r.size,
        hours: +r.hours,
        done: [],
        half: [],
      });
    } else {
      existing.name = r.name;
      existing.size = r.size;
      existing.hours = +r.hours;
      existing.half = existing.half || [];
    }
  });

  const map = Object.fromEntries(state.bank.map((b) => [b.id, b]));
  rp.forEach((r) => {
    const b = map[r.item_id];
    if (b && r.idx < b.size && !b.done.includes(r.idx)) {
      b.done.push(r.idx);
      b.half = (b.half || []).filter((x) => x !== r.idx);
    }
  });
  saveBank();

  await pushBankItems();
  const rows = [];
  state.bank.forEach((b) =>
    b.done.forEach((i) => {
      if (i < b.size) rows.push({ item_id: b.id, idx: i });
    })
  );
  for (let i = 0; i < rows.length; i += 500) {
    await sb('study_progress', {
      method: 'POST',
      headers: UP,
      body: JSON.stringify(rows.slice(i, i + 500)),
    });
  }
}

/* ---------- Sincronização do Tanque de Lazer ---------- */

async function pushRw() {
  await sb('reward_state', {
    method: 'POST',
    headers: UP,
    body: JSON.stringify([
      {
        id: 'main',
        hours: state.rw.hours,
        spent: 0,
        spent_min: state.rw.spentMin,
        habit_min: state.rw.habitMin || 0,
        updated_at: new Date(state.rw.at || Date.now()).toISOString(),
      },
    ]),
  });
}

async function syncReward() {
  if (!isCloudOn()) return;
  const rows = await sb('reward_state?id=eq.main&select=*');
  const r = rows && rows[0];
  const ra = r ? Date.parse(r.updated_at) : 0;
  if (r && ra > state.rw.at) {
    state.rw.hours = +r.hours;
    state.rw.spentMin = r.spent_min > 0 ? r.spent_min : (r.spent || 0) * MINS;
    state.rw.habitMin = r.habit_min || 0;
    state.rw.at = ra;
    persistRw();
  } else {
    await pushRw();
  }
}

/* ---------- Sincronização do Relógio de Foco ---------- */

async function pushFocus() {
  try {
    await sb('focus_state', {
      method: 'POST',
      headers: UP,
      body: JSON.stringify([
        {
          id: 'main',
          daily_goal_min: state.focus.dailyGoalMin,
          session_min: state.focus.sessionMin,
          skip_breaks: state.focus.skipBreaks,
          block_min: state.focus.blockMin,
          break_min: state.focus.breakMin,
          history: state.focus.history || {},
          updated_at: new Date(state.focus.at || Date.now()).toISOString(),
        },
      ]),
    });
  } catch (_) {
    // Ignora silenciosamente caso a tabela opcional focus_state ainda não tenha sido criada no Supabase
  }
}

async function syncFocus() {
  if (!isCloudOn()) return;
  try {
    const rows = await sb('focus_state?id=eq.main&select=*');
    const r = rows && rows[0];
    const ra = r ? Date.parse(r.updated_at) : 0;
    if (r && ra > (state.focus.at || 0)) {
      state.focus.dailyGoalMin = +r.daily_goal_min || 240;
      state.focus.sessionMin = +r.session_min || 180;
      state.focus.skipBreaks = !!r.skip_breaks;
      state.focus.blockMin = +r.block_min || 60;
      state.focus.breakMin = +r.break_min || 5;
      const mergedHist = { ...(r.history || {}) };
      for (const [day, min] of Object.entries(state.focus.history || {})) {
        mergedHist[day] = Math.max(mergedHist[day] || 0, min || 0);
      }
      state.focus.history = mergedHist;
      state.focus.at = ra;
      saveFocus();
    } else {
      await pushFocus();
    }
  } catch (_) {}
}

/* ---------- Sincronização Geral (Inicialização e Manual) ---------- */

async function sync() {
  if (!isCloudOn()) return cloud('off');
  cloud('busy');
  try {
    const rh = await sbAll('habits?select=*');
    const rc = await sbAll('completions?select=*');

    // Se os dados locais ainda forem os dados de exemplo (mock) e a nuvem já tiver hábitos,
    // substitui os dados mock pelos dados reais da nuvem para não poluir o banco.
    if (state.isMock && rh.length > 0) {
      state.habits = [];
      state.isMock = false;
    }

    rh.sort((a, b) => (a.position || 0) - (b.position || 0)).forEach((r) => {
      const existing = state.habits.find((h) => h.id === r.id);
      if (!existing) {
        state.habits.push({
          id: r.id,
          name: r.name,
          dates: [],
          fails: [],
          pauses: [],
          confirmedAt: {},
          goalMin: 0,
          createdAt: null,
        });
      } else {
        existing.name = r.name;
        existing.pauses = existing.pauses || [];
        existing.confirmedAt = existing.confirmedAt || {};
        existing.goalMin = existing.goalMin || 0;
      }
    });

    const map = Object.fromEntries(state.habits.map((h) => [h.id, h]));
    rc.forEach((r) => {
      const h = map[r.habit_id];
      if (!h) return;
      h.fails = h.fails || [];
      if (h.dates.includes(r.day) || h.fails.includes(r.day)) return;
      (r.status === 'fail' ? h.fails : h.dates).push(r.day);
    });
    saveHabits(false);

    await pushHabits();

    // Sincroniza todas as marcações (incluindo o mês atual e o dia de hoje)
    const rows = [];
    state.habits.forEach((h) => {
      h.dates.forEach((d) => rows.push({ habit_id: h.id, day: d, status: 'done' }));
      (h.fails || []).forEach((d) =>
        rows.push({ habit_id: h.id, day: d, status: 'fail' })
      );
    });
    await pushRows(rows);

    let bankErr = null;
    try {
      await syncBank();
      await syncReward();
      await syncFocus();
    } catch (e) {
      bankErr = e.message;
    }

    cloud(
      bankErr ? 'err' : 'ok',
      bankErr
        ? 'Banco de horas: ' + bankErr
        : 'Última sincronização: ' + new Date().toLocaleTimeString()
    );
    notifyUI();
  } catch (e) {
    cloud('err', e.message);
  }
}

/**
 * Inicializa o modal de configuração do Supabase (#sdlg).
 */
function initSupabaseModal() {
  const sd = $('sdlg');
  $('cloud').onclick = () => {
    const setDlg = $('setdlg');
    if (setDlg && setDlg.open) setDlg.close();
    const c = cfg();
    $('surl').value = c.url || '';
    $('skey').value = c.key || '';
    sd.showModal();
  };
  $('scancel').onclick = () => sd.close();
  $('sok').onclick = () => {
    try {
      localStorage.setItem(
        SB_KEY,
        JSON.stringify({
          url: $('surl').value.trim(),
          key: $('skey').value.trim(),
        })
      );
    } catch (_) {}
    sd.close();
    sync();
  };
  $('sclear').onclick = () => {
    try {
      localStorage.removeItem(SB_KEY);
    } catch (_) {}
    sd.close();
    cloud('off');
  };
}


/* === js/tabs/bank.js === */
/**
 * @fileoverview Módulo da Aba 3: Banco de Horas e Tanque de Lazer.
 * Gerencia atividades/matérias de estudo, progresso em quadradinhos e saldo de créditos de lazer.
 */

let editingBankItem = null;
let debtNotifSeed = 0;

/**
 * Atualiza a visualização do Tanque de Lazer flutuante (#tank).
 */
function drawTank() {
  const b = balance();
  const neg = b < 0;
  const cfg = getRewardConfig();
  const maxDebt = cfg.maxDebtCredits;
  const minPerCr = cfg.leisureMinPerCredit;
  const atLimit = b <= -maxDebt + 1e-9 && maxDebt >= 0 && b <= 0;

  $('lq').style.height = Math.min(100, (Math.abs(b) / CAP) * 100) + '%';
  document.querySelector('.tk').classList.toggle('neg', neg);
  $('tkc').textContent = (Math.round(b * 100) / 100).toLocaleString('pt-BR', {
    maximumFractionDigits: 2,
  });
  $('tkc').classList.toggle('neg', neg);
  const mn = Math.round(Math.abs(b) * minPerCr);
  $('tkcw').dataset.tip = neg
    ? `Faltam ${fMin(mn)} para o tanque ficar verde`
    : `Lazer disponível: ${fMin(mn)}`;
  const tankEl = $('tank');
  if (tankEl) {
    tankEl.dataset.tip = `1 crédito = ${fMin(minPerCr)} de lazer · ${fMin(cfg.studyMinPerCredit)} de estudo = 1 cr`;
  }

  const syncVal = (id, val) => {
    const el = $(id);
    if (el && document.activeElement !== el) el.value = String(val);
  };
  syncVal('tkmax', maxDebt);
  syncVal('tkstudy', cfg.studyMinPerCredit);
  syncVal('tkhabcr', cfg.habitCredits);
  syncVal('tklzmin', minPerCr);

  const eqEl = $('tkmax-eq');
  if (eqEl) {
    const eqMin = Math.round(maxDebt * minPerCr);
    const balTxt = (Math.round(b * 100) / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
    const habCrTxt = cfg.habitCredits.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
    const habMinTxt = fMin(Math.round(cfg.habitLeisureMin));
    const limTxt = maxDebt === 0 ? 'sem dívida' : `limite −${fMin(eqMin)}`;
    eqEl.textContent = `${fMin(cfg.studyMinPerCredit)} estudo = 1 cr · 1 hábito = ${habCrTxt} cr (${habMinTxt}) · 1 cr = ${fMin(minPerCr)} lazer · ${limTxt} (saldo: ${balTxt} cr)`;
  }
  const hintEl = $('tkhint');
  if (hintEl) {
    if (atLimit && neg) {
      hintEl.textContent = '🛡️ Limite atingido — recupere no foco!';
      hintEl.className = 'tank-debt-hint blocked';
    } else if (neg) {
      const left = Math.max(0, Math.round((maxDebt + b) * 100) / 100);
      hintEl.textContent = `Margem restante: ${left.toLocaleString('pt-BR')} cr`;
      hintEl.className = 'tank-debt-hint warn';
    } else {
      hintEl.textContent = '';
      hintEl.className = 'tank-debt-hint';
    }
  }
}

function saveRw() {
  state.rw.at = Date.now();
  persistRw();
  quiet(pushRw);
}

function triggerTankBump(before) {
  if (balance() > before) {
    const k = $('tank');
    k.classList.remove('bump');
    void k.offsetWidth;
    k.classList.add('bump');
  }
}

/**
 * Soma ou subtrai minutos de lazer provenientes de hábitos concluídos.
 * @param {number} min
 */
function addLeisure(min) {
  const before = balance();
  state.rw.habitMin = (state.rw.habitMin || 0) + min;
  saveRw();
  triggerTankBump(before);
}

/**
 * Soma ou subtrai horas de estudo provenientes dos quadradinhos do Banco de Horas.
 * @param {number} delta
 */
function addHours(delta) {
  const before = balance();
  state.rw.hours = Math.max(0, Math.round((state.rw.hours + delta) * 100) / 100);
  saveRw();
  triggerTankBump(before);
}

/**
 * Confirma automaticamente o próximo quadradinho livre de uma atividade do Banco de Horas
 * (usado pelo vínculo com o Relógio de Foco ao completar o bloco de horas da atividade).
 * @param {string} itemId
 * @returns {{completed: boolean, idx: number, itemName?: string, hours?: number}}
 */
function completeNextBankSquare(itemId) {
  const b = state.bank.find((x) => x.id === itemId);
  if (!b) return { completed: false, idx: -1 };
  b.done = Array.isArray(b.done) ? b.done : [];
  b.half = Array.isArray(b.half) ? b.half : [];

  let nextIdx = -1;
  for (let i = 0; i < b.size; i++) {
    if (!b.done.includes(i)) {
      nextIdx = i;
      break;
    }
  }
  if (nextIdx < 0) return { completed: false, idx: -1 };

  b.half = b.half.filter((x) => x !== nextIdx);
  b.done.push(nextIdx);
  saveBank();
  addHours(b.hours);
  if (state.activeTab === 'bank') drawBank();
  toggleBankSquareRemote(b.id, nextIdx, false);
  return { completed: true, idx: nextIdx, itemName: b.name, hours: b.hours };
}

/**
 * Avança o estado de um quadradinho na matriz do Banco de Horas (ciclo de double-check):
 *  - 1º clique (vazio -> 'half'): deixa o quadrado levemente verde com borda verde escura (apenas visual, 0 crédito).
 *  - 2º clique ('half' -> 'done'): confirma o check e contabiliza os créditos no Tanque de Lazer.
 *  - 3º clique ('done' -> 'empty'): desmarca o quadrado e estorna os créditos.
 * @param {{hours: number, done: number[], half?: number[]}} item
 * @param {number} idx
 * @returns {{state: 'half'|'done'|'empty', hoursDelta: number, remoteConfirmed: boolean|null}}
 */
function advanceBankSquareState(item, idx) {
  item.done = Array.isArray(item.done) ? item.done : [];
  item.half = Array.isArray(item.half) ? item.half : [];

  const isDone = item.done.includes(idx);
  const isHalf = !isDone && item.half.includes(idx);

  if (!isDone && !isHalf) {
    item.half = [...item.half, idx];
    return { state: 'half', hoursDelta: 0, remoteConfirmed: null };
  }

  if (isHalf) {
    item.half = item.half.filter((x) => x !== idx);
    item.done = [...item.done, idx];
    return { state: 'done', hoursDelta: item.hours, remoteConfirmed: true };
  }

  item.done = item.done.filter((x) => x !== idx);
  item.half = item.half.filter((x) => x !== idx);
  return { state: 'empty', hoursDelta: -item.hours, remoteConfirmed: false };
}

/**
 * Renderiza a aba Banco de Horas (#bank).
 */
function drawBank() {
  const keep = $('bank').scrollTop;
  const rows = state.bank
    .map((b) => {
      const doneSet = new Set(b.done || []);
      const halfSet = new Set(b.half || []);
      const squares = Array.from({ length: b.size }, (_, i) => {
        const cls = doneSet.has(i) ? 'on' : halfSet.has(i) ? 'half' : '';
        return `<button type="button" class="sq ${cls}" data-b="${b.id}" data-i="${i}"></button>`;
      }).join('');
      return `<div class="br">
        <div class="bn">
          <span>${esc(b.name)}</span>
          <div class="bt">
            <button type="button" data-bedit="${b.id}" title="Editar">✎</button>
            <button type="button" data-bdel="${b.id}" title="Excluir">✕</button>
          </div>
        </div>
        <div class="bsq">${squares}</div>
        <div class="bg"><b>${b.done.length}/${b.size}</b></div>
      </div>`;
    })
    .join('');

  $('bank').innerHTML = `<div class="dp">
    <div class="section-header">
      <h2 class="bh">Banco de horas</h2>
      <button type="button" class="add" id="bnew">+ Nova atividade</button>
    </div>
    <div class="bank-list">
      ${rows || '<p class="muted-msg">Nenhuma atividade ainda. Clique em “+ Nova atividade”.</p>'}
    </div>
  </div>`;

  $('bnew').onclick = () => openBankModal();
  $('bank').scrollTop = keep;
}

function updateBankSummary() {
  const n = +$('bsize').value || 0;
  const h = +$('bhours').value || 0;
  $('bsum').textContent = `Total: ${n} × ${fH(h)} = ${fH(n * h)}`;
}

function clearBankErrors() {
  $('berr').textContent = '';
  ['bname', 'bsize', 'bhours'].forEach((id) => $(id).classList.remove('bad'));
}

function openBankModal(id) {
  editingBankItem = id ? state.bank.find((b) => b.id === id) : null;
  $('btitle').textContent = editingBankItem ? 'Editar atividade' : 'Nova atividade';
  $('bname').value = editingBankItem ? editingBankItem.name : '';
  $('bsize').value = editingBankItem ? editingBankItem.size : 10;
  $('bhours').value = editingBankItem ? editingBankItem.hours : 1;
  $('bdel').style.display = editingBankItem ? '' : 'none';
  updateBankSummary();
  clearBankErrors();
  $('bdlg').showModal();
  $('bname').focus();
}

async function saveBankForm() {
  const name = $('bname').value.trim();
  const size = Math.floor(+$('bsize').value);
  const hours = +$('bhours').value;

  const bad = (id, msg) => {
    $('berr').textContent = msg;
    $(id).classList.add('bad');
    $(id).focus();
  };

  if (!name) return bad('bname', 'Dê um nome à atividade.');
  if (!(size >= 1 && size <= 200)) return bad('bsize', 'Use de 1 a 200 quadradinhos.');
  if (!(hours > 0)) return bad('bhours', 'As horas por quadradinho precisam ser maiores que 0.');

  let b = editingBankItem;
  let shrink = false;

  if (b) {
    const lost = b.done.filter((i) => i >= size);
    if (
      lost.length &&
      !(await ask(
        `Reduzir para ${size} quadradinhos apaga ${lost.length} já concluído(s). Continuar?`,
        'Continuar'
      ))
    ) {
      return;
    }
    shrink = size < b.size;
    const oldHoursEarned = b.done.length * b.hours;
    const keptDone = b.done.filter((i) => i < size);
    const keptHalf = (b.half || []).filter((i) => i < size);
    const newHoursEarned = keptDone.length * hours;
    const deltaHours = newHoursEarned - oldHoursEarned;

    Object.assign(b, { name, size, hours, done: keptDone, half: keptHalf });
    if (deltaHours !== 0) addHours(deltaHours);
  } else {
    b = { id: uid(), name, size, hours, done: [], half: [] };
    state.bank.push(b);
  }

  saveBank();
  $('bdlg').close();
  drawBank();
  saveBankItemRemote(b.id, shrink, size);
}

function consumeLeisure() {
  const v = parseFloat($('lzv').value);
  if (!isFinite(v) || v <= 0) {
    $('lzv').value = '';
    return;
  }
  const m = Math.round($('lzu').value === 'h' ? v * 60 : v);
  if (m <= 0) return;

  const curBal = balance();
  const cfg = getRewardConfig();
  const maxDebt = cfg.maxDebtCredits;
  const check = canSpendLeisure(curBal, m, maxDebt, cfg.leisureMinPerCredit);

  if (!check.allowed) {
    const note = pickDebtMotivationMessage(curBal, maxDebt, true, debtNotifSeed++);
    sendWindowsNotification(note.title, note.body, 5000);
    $('lzv').value = '';
    return;
  }

  state.rw.spentMin += m;
  saveRw();
  $('lzv').value = '';

  const after = balance();
  if (after < 0) {
    const note = pickDebtMotivationMessage(after, maxDebt, false, debtNotifSeed++);
    if (maxDebt === 0 || -after >= maxDebt * 0.5 || curBal >= 0) {
      showInAppNotification(note.title, note.body, 5000);
    }
  }
}

/**
 * Inicializa os eventos da Aba Banco de Horas e do Tanque de Lazer.
 */
function initBankTab() {
  $('bank').addEventListener('click', (e) => {
    const q = e.target.closest('.sq');
    if (q) {
      const b = state.bank.find((x) => x.id === q.dataset.b);
      if (!b) return;
      const i = +q.dataset.i;
      const transition = advanceBankSquareState(b, i);
      saveBank();
      if (transition.hoursDelta !== 0) {
        addHours(transition.hoursDelta);
      }
      drawBank();
      if (transition.remoteConfirmed !== null) {
        toggleBankSquareRemote(b.id, i, !transition.remoteConfirmed);
      }
      return;
    }

    const ed = e.target.closest('[data-bedit]');
    const dl = e.target.closest('[data-bdel]');
    if (ed) openBankModal(ed.dataset.bedit);
    if (dl) {
      const b = state.bank.find((x) => x.id === dl.dataset.bdel);
      if (!b) return;
      ask(`Excluir "${b.name}" e todo o progresso?`).then((ok) => {
        if (!ok) return;
        state.bank = state.bank.filter((x) => x !== b);
        saveBank();
        drawBank();
        deleteBankItemRemote(b.id);
      });
    }
  });

  $('bok').onclick = saveBankForm;
  $('bcancel').onclick = () => $('bdlg').close();
  ['bsize', 'bhours'].forEach((id) => {
    $(id).oninput = () => {
      updateBankSummary();
      clearBankErrors();
    };
  });
  $('bname').oninput = clearBankErrors;
  $('bname').onkeydown = (e) => {
    if (e.key === 'Enter') saveBankForm();
  };
  $('bdel').onclick = () => {
    const b = editingBankItem;
    if (!b) return;
    ask(`Excluir "${b.name}" e todo o progresso?`).then((ok) => {
      if (!ok) return;
      state.bank = state.bank.filter((x) => x !== b);
      saveBank();
      $('bdlg').close();
      drawBank();
      deleteBankItemRemote(b.id);
    });
  };

  $('lzb').onclick = consumeLeisure;
  $('lzv').onkeydown = (e) => {
    if (['-', '+', 'e', 'E'].includes(e.key)) e.preventDefault();
    if (e.key === 'Enter') consumeLeisure();
  };

  const maxEl = $('tkmax');
  if (maxEl) {
    maxEl.onchange = () => {
      const raw = parseFloat(maxEl.value);
      const val = Number.isFinite(raw) && raw >= 0 ? Math.min(100, Math.round(raw * 10) / 10) : DEFAULT_MAX_DEBT_CREDITS;
      state.rw.maxDebtCredits = val;
      maxEl.value = String(val);
      saveRw();
    };
  }

  const studyEl = $('tkstudy');
  if (studyEl) {
    studyEl.onchange = () => {
      const raw = parseFloat(studyEl.value);
      const val = Number.isFinite(raw) && raw >= 5 ? Math.min(480, Math.round(raw)) : DEFAULT_STUDY_MIN_PER_CREDIT;
      state.rw.studyMinPerCredit = val;
      studyEl.value = String(val);
      saveRw();
    };
  }

  const habCrEl = $('tkhabcr');
  if (habCrEl) {
    habCrEl.onchange = () => {
      const raw = parseFloat(habCrEl.value);
      const val = Number.isFinite(raw) && raw >= 0 ? Math.min(20, Math.round(raw * 100) / 100) : DEFAULT_HABIT_CREDITS;
      state.rw.habitCredits = val;
      habCrEl.value = String(val);
      saveRw();
    };
  }

  const lzMinEl = $('tklzmin');
  if (lzMinEl) {
    lzMinEl.onchange = () => {
      const raw = parseFloat(lzMinEl.value);
      const val = Number.isFinite(raw) && raw >= 1 ? Math.min(240, Math.round(raw)) : DEFAULT_LEISURE_MIN_PER_CREDIT;
      state.rw.leisureMinPerCredit = val;
      lzMinEl.value = String(val);
      saveRw();
    };
  }

  drawTank();
}


/* === js/tabs/dashboard.js === */
/**
 * @fileoverview Módulo da Aba 2: Dashboard.
 * Exibe o gráfico de barras empilhadas (concluídos vs falhas) e, ao lado dele,
 * a estatística de porcentagem de hábitos concluídos e as listas de hábitos
 * que mais são feitos e hábitos mais falhos no período.
 */

let dashRange = 'month';

/**
 * Calcula o resumo estatístico do Dashboard para o intervalo [startDay, endDay].
 * @param {Array<{id?: string, name: string, dates?: string[], fails?: string[]}>} habits
 * @param {number} startDay
 * @param {number} endDay
 */
function calcDashboardSummary(habits, startDay, endDay) {
  const list = Array.isArray(habits) ? habits : [];
  const days = Math.max(1, endDay - startDay + 1);

  const items = list.map((h) => {
    const set = new Set(Array.isArray(h.dates) ? h.dates : []);
    const fset = new Set(Array.isArray(h.fails) ? h.fails : []);
    let done = 0;
    let fails = 0;
    let pausedDays = 0;
    for (let n = startDay; n <= endDay; n++) {
      const k = keyOf(n);
      if (set.has(k)) done++;
      else if (fset.has(k)) fails++;
      else if (isHabitPausedOnDay(h, n)) pausedDays++;
    }
    const activeDays = Math.max(0, days - pausedDays);
    const missed = Math.max(0, activeDays - done);
    const pct = activeDays > 0 ? Math.round((done / activeDays) * 100) : done > 0 ? 100 : 0;
    const failPct = activeDays > 0 ? Math.max(0, 100 - pct) : 0;
    return {
      id: h.id || h.name,
      name: h.name,
      done,
      fails,
      pausedDays,
      missed,
      days: activeDays,
      pct,
      failPct,
    };
  });

  const totalPossible = items.reduce((acc, it) => acc + it.days, 0);
  const totalDone = items.reduce((acc, it) => acc + it.done, 0);
  const totalFails = items.reduce((acc, it) => acc + it.fails, 0);
  const overallPct = totalPossible > 0 ? Math.round((totalDone / totalPossible) * 100) : 0;

  // Hábitos que mais são feitos: maior número de conclusões, desempate por menor número de falhas
  const mostDone = [...items].sort(
    (a, b) => b.done - a.done || a.fails - b.fails || a.name.localeCompare(b.name)
  );

  // Hábitos mais falhos: prioriza os que têm mais marcações de falha (✕) e menos conclusões nos dias ativos
  const mostFailed = [...items]
    .filter((it) => it.fails > 0 || it.missed > 0)
    .sort(
      (a, b) => b.fails - a.fails || b.missed - a.missed || a.done - b.done || a.name.localeCompare(b.name)
    );

  return {
    days,
    totalHabits: list.length,
    totalPossible,
    totalDone,
    totalFails,
    overallPct,
    items,
    mostDone,
    mostFailed,
  };
}

/**
 * Renderiza a aba Dashboard (#dash).
 */
function drawDash() {
  const d0 = new Date();
  const t = todayN();
  const y = d0.getFullYear();
  const s =
    dashRange === 'month'
      ? mStart(y, d0.getMonth())
      : dashRange === '30d'
        ? t - 29
        : Math.floor(Date.UTC(y, 0, 1) / DAY);

  const H = state.habits;
  const sets = H.map((h) => new Set(h.dates));
  const fsets = H.map((h) => new Set(h.fails || []));
  const summary = calcDashboardSummary(H, s, t);

  const daily = [];
  for (let n = s; n <= t; n++) {
    const k = keyOf(n);
    const c = sets.filter((x) => x.has(k)).length;
    const f = fsets.filter((x) => x.has(k)).length;
    daily.push([n, c, f]);
  }

  let bars; // [rótulo, concluídos, máximo possível, falhas]
  if (dashRange === 'year') {
    const byMonth = {};
    daily.forEach(([n, c, f]) => {
      const m = new Date(n * DAY).getUTCMonth();
      byMonth[m] = byMonth[m] || [0, 0, 0];
      byMonth[m][0] += c;
      byMonth[m][1]++;
      byMonth[m][2] += f;
    });
    bars = Object.entries(byMonth).map(([m, [c, dd, f]]) => [
      MONTHS_INITIAL[m],
      c,
      dd * H.length,
      f,
    ]);
  } else {
    bars = daily.map(([n, c, f]) => [
      new Date(n * DAY).getUTCDate(),
      c,
      H.length,
      f,
    ]);
  }

  const topDone = summary.mostDone.slice(0, 5);
  const topFailed = summary.mostFailed.slice(0, 5);

  const doneListHtml = topDone.length
    ? topDone
        .map(
          (it) => `<div class="dash-rank-item">
            <div class="dash-rank-top">
              <span class="dash-rank-name" title="${esc(it.name)}">${esc(it.name)}</span>
              <b class="dash-rank-val good">${it.done}/${it.days}d · ${it.pct}%</b>
            </div>
            <div class="dash-rank-bar"><i class="good" style="width:${it.pct}%"></i></div>
          </div>`
        )
        .join('')
    : '<p class="muted-msg">Nenhum hábito cadastrado.</p>';

  const failListHtml = !H.length
    ? '<p class="muted-msg">Nenhum hábito cadastrado.</p>'
    : topFailed.length
      ? topFailed
          .map((it) => {
            const failDetail =
              it.fails > 0
                ? `${it.fails} ✕ · ${it.failPct}% falho`
                : `${it.missed}d sem fazer · ${it.failPct}% falho`;
            return `<div class="dash-rank-item">
              <div class="dash-rank-top">
                <span class="dash-rank-name" title="${esc(it.name)}">${esc(it.name)}</span>
                <b class="dash-rank-val bad">${failDetail}</b>
              </div>
              <div class="dash-rank-bar"><i class="bad" style="width:${it.failPct}%"></i></div>
            </div>`;
          })
          .join('')
      : '<p class="muted-msg">Todos os hábitos foram 100% concluídos!</p>';

  $('dash').innerHTML = `<div class="dp">
    <div class="section-header">
      <h2>Dashboard</h2>
      <select class="sel" id="drg">
        <option value="month">Este mês</option>
        <option value="30d">Últimos 30 dias</option>
        <option value="year">Este ano</option>
      </select>
    </div>

    <div class="dash-main-grid">
      <div class="dash-chart-card">
        <div class="dash-card-head">
          <strong>Conclusões por ${dashRange === 'year' ? 'mês' : 'dia'}</strong>
          <div class="dash-legend">
            <span><i class="dot-g"></i> Concluídos</span>
            <span><i class="dot-r"></i> Falhas (✕)</span>
          </div>
        </div>
        <div class="bars">
          ${bars
            .map(
              ([l, v, m, f]) =>
                `<div class="bc" title="${l}: ✓${v} ✕${f} de ${m}">
                  <i style="height:${m ? (v / m) * 100 : 0}%"></i>
                  <i class="r" style="height:${m ? (f / m) * 100 : 0}%"></i>
                </div>`
            )
            .join('')}
        </div>
        <div class="bl">${bars.map((b) => `<span>${b[0]}</span>`).join('')}</div>
      </div>

      <div class="dash-side-panel">
        <div class="dash-pct-card" id="dash-pct-card">
          <div class="dash-pct-ring" style="--pct:${summary.overallPct}">
            <span id="dash-pct-value">${summary.overallPct}%</span>
          </div>
          <div class="dash-pct-info">
            <strong>Hábitos concluídos</strong>
            <p>${summary.totalDone} de ${summary.totalPossible} conclusões no período</p>
            <small>${summary.totalHabits} ${summary.totalHabits === 1 ? 'hábito ativo' : 'hábitos ativos'} · ${summary.days} ${summary.days === 1 ? 'dia avaliado' : 'dias avaliados'}</small>
          </div>
        </div>

        <div class="dash-lists-grid">
          <div class="dash-rank-card" id="dash-most-done">
            <div class="dash-rank-head">
              <span class="dash-badge good">✓</span>
              <strong>Mais feitos</strong>
            </div>
            <div class="dash-rank-list">
              ${doneListHtml}
            </div>
          </div>

          <div class="dash-rank-card" id="dash-most-failed">
            <div class="dash-rank-head">
              <span class="dash-badge bad">✕</span>
              <strong>Mais falhos</strong>
            </div>
            <div class="dash-rank-list">
              ${failListHtml}
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>`;

  $('drg').value = dashRange;
  $('drg').onchange = () => {
    dashRange = $('drg').value;
    drawDash();
  };
}


/* === js/tabs/reports.js === */
/**
 * @fileoverview Módulo de Relatórios (Mensal e Anual) com Matriz Visual de Hábitos
 * (barras de conclusão diária conectadas no mês e barras mensais no ano),
 * exportação CSV (UTF-8 BOM para Excel) e visualização para Impressão / PDF.
 */

let reportData = null;

/**
 * Constrói os dados da matriz visual de hábitos concluídos no mês.
 * Cada dia do mês possui flags de barra conectada (`on`, `pl`, `nr`) e falha (`x`),
 * idênticas às barras de conclusão diária da aba Hábitos.
 * @param {Array<{id?: string, name: string, dates?: string[], fails?: string[]}>} habits
 * @param {number} y Ano
 * @param {number} m Mês (0..11)
 * @param {number} [today] Dia atual inteiro UTC
 */
function buildMonthlyReportMatrix(habits, y, m, today = todayN()) {
  const list = Array.isArray(habits) ? habits : [];
  const totalDays = dim(y, m);
  const startDay = mStart(y, m);
  const endDay = startDay + totalDays - 1;
  const evalEnd = Math.min(endDay, today);
  const evalDays = Math.max(0, evalEnd - startDay + 1);
  const denomDays = evalDays > 0 ? evalDays : totalDays;

  const dayHeaders = [];
  for (let i = 0; i < totalDays; i++) {
    const n = startDay + i;
    dayHeaders.push({
      dayNum: i + 1,
      n,
      wd: WD[dow(n)].slice(0, 1),
      isToday: n === today,
      isFuture: n > today,
    });
  }

  let totalDone = 0;
  let totalFails = 0;
  let totalPossible = 0;

  const rows = list.map((h) => {
    const set = new Set(Array.isArray(h.dates) ? h.dates : []);
    const fset = new Set(Array.isArray(h.fails) ? h.fails : []);
    let doneCount = 0;
    let failCount = 0;
    let pausedEvalCount = 0;

    const cells = [];
    for (let i = 0; i < totalDays; i++) {
      const n = startDay + i;
      const k = keyOf(n);
      const on = set.has(k);
      const x = !on && fset.has(k);
      const paused = !on && !x && isHabitPausedOnDay(h, n);
      const pl = on && i > 0 && set.has(keyOf(n - 1));
      const nr = on && i < totalDays - 1 && set.has(keyOf(n + 1));
      const fut = n > today;

      if (on) doneCount++;
      if (x) failCount++;
      if (paused && n <= (evalDays > 0 ? evalEnd : endDay)) pausedEvalCount++;

      cells.push({
        dayNum: i + 1,
        n,
        k,
        on,
        pl,
        nr,
        x,
        paused,
        fut,
        isToday: n === today,
      });
    }

    const activeDays = Math.max(0, denomDays - pausedEvalCount);
    totalDone += doneCount;
    totalFails += failCount;
    totalPossible += activeDays;
    const pct = activeDays > 0 ? Math.round((doneCount / activeDays) * 100) : doneCount > 0 ? 100 : 0;

    return {
      id: h.id || h.name,
      name: h.name,
      cells,
      doneCount,
      failCount,
      pausedEvalCount,
      pct,
    };
  });

  const overallPct = totalPossible > 0 ? Math.round((totalDone / totalPossible) * 100) : 0;

  return {
    y,
    m,
    totalDays,
    startDay,
    endDay,
    evalEnd,
    evalDays,
    denomDays,
    dayHeaders,
    rows,
    totalDone,
    totalFails,
    overallPct,
  };
}

function buildReport() {
  const t = todayN();
  const yr = $('rtype').value === 'year';
  const pct = (a, b) => (b ? Math.round((a / b) * 100) + '%' : '—');
  const V = state.view;

  let s;
  let e;
  let title;
  let head;
  const rows = [];

  if (yr) {
    const y = +$('ryear').value || V.y;
    s = Math.floor(Date.UTC(y, 0, 1) / DAY);
    e = Math.floor(Date.UTC(y, 11, 31) / DAY);
    title = 'Relatório anual — ' + y;
  } else {
    const [y, m1] = ($('rmonth').value || `${V.y}-${V.m + 1}`).split('-').map(Number);
    const m = m1 - 1;
    s = mStart(y, m);
    e = s + dim(y, m) - 1;
    title = 'Relatório mensal — ' + fmtMonthYear(y, m);
  }

  const end = Math.min(e, t);
  const days = Math.max(0, end - s + 1);
  const inR = (h) =>
    h.dates.filter((d) => {
      const n = parseKey(d);
      return n >= s && n <= end;
    });
  const inF = (h) =>
    (h.fails || []).filter((d) => {
      const n = parseKey(d);
      return n >= s && n <= end;
    });

  if (yr) {
    const y = +$('ryear').value || V.y;
    head = ['Hábito', ...MONTHS_SHORT, 'Taxa'];
    const tot = Array(12).fill(0);
    let all = 0;
    let allF = 0;

    const visualAnnualRows = state.habits.map((h) => {
      const c = Array(12).fill(0);
      inR(h).forEach((d) => c[+d.slice(5, 7) - 1]++);
      c.forEach((v, i) => (tot[i] += v));
      const sum = c.reduce((a, b) => a + b, 0);
      const fx = inF(h).length;
      all += sum;
      allF += fx;
      const monthPcts = c.map((v, mIdx) => {
        const md = dim(y, mIdx);
        return Math.round((v / md) * 100);
      });
      const rateNum = days > 0 ? Math.round((sum / days) * 100) : 0;
      rows.push([h.name, ...monthPcts.map((p) => p + '%'), pct(sum, days)]);
      return { name: h.name, monthCounts: c, monthPcts, rateNum };
    });

    const overallAnnualPct =
      days * state.habits.length > 0
        ? Math.round((all / (days * state.habits.length)) * 100)
        : 0;
    rows.push([
      'Média Geral',
      ...tot.map((v, mIdx) =>
        state.habits.length ? Math.round((v / (dim(y, mIdx) * state.habits.length)) * 100) + '%' : '0%'
      ),
      overallAnnualPct + '%',
    ]);

    const sub = days
      ? `Período considerado: ${fmtD(s)} a ${fmtD(end)} · Gerado em ${new Date().toLocaleDateString('pt-BR')}`
      : 'Este período ainda não começou.';

    return {
      isYear: true,
      title,
      sub,
      head,
      rows,
      visualAnnualRows,
      overallPct: overallAnnualPct,
    };
  }

  const [y, m1] = ($('rmonth').value || `${V.y}-${V.m + 1}`).split('-').map(Number);
  const m = m1 - 1;
  const matrix = buildMonthlyReportMatrix(state.habits, y, m, t);

  head = ['Hábito', ...matrix.dayHeaders.map((d) => String(d.dayNum)), 'Taxa'];
  matrix.rows.forEach((r) => {
    rows.push([
      r.name,
      ...r.cells.map((c) => (c.on ? '✓' : c.x ? '✕' : c.paused ? '⏸' : '')),
      r.pct + '%',
    ]);
  });

  const sub = matrix.evalDays
    ? `Matriz mensal de hábitos · ${fmtD(s)} a ${fmtD(matrix.evalEnd)} · Gerado em ${new Date().toLocaleDateString('pt-BR')}`
    : `Matriz mensal de hábitos · ${fmtMonthYear(y, m)}`;

  return {
    isYear: false,
    title,
    sub,
    head,
    rows,
    matrix,
    overallPct: matrix.overallPct,
  };
}

function showReport() {
  const isYear = $('rtype').value === 'year';
  $('rmonth').style.display = isYear ? 'none' : '';
  $('ryear').style.display = isYear ? '' : 'none';
  reportData = buildReport();

  const headerHtml = `<div class="rpt-top-bar">
    <div>
      <h3 class="report-heading">${esc(reportData.title)}</h3>
      <p class="report-sub">${esc(reportData.sub)}</p>
    </div>
    <div class="rpt-meta-right">
      <div class="rpt-legend">
        <span><i class="leg-bar on"></i> Concluído</span>
        <span><i class="leg-bar x"></i> Falha (✕)</span>
        <span><i class="leg-bar paused"></i> Pausado</span>
      </div>
      <div class="rpt-overall-pill">
        <b>${reportData.overallPct}%</b> concluído
      </div>
    </div>
  </div>`;

  if (!state.habits.length) {
    $('rpt').innerHTML = `${headerHtml}<p class="muted-msg">Nenhum hábito cadastrado.</p>`;
    return;
  }

  if (!reportData.isYear) {
    const mx = reportData.matrix;
    const thDays = mx.dayHeaders
      .map(
        (d) =>
          `<th class="rpt-th-day ${d.isToday ? 'today' : ''} ${d.isFuture ? 'fut' : ''}">
            <small>${d.wd}</small>
            <span>${d.dayNum}</span>
          </th>`
      )
      .join('');

    const bodyRows = mx.rows
      .map((r) => {
        const dayCells = r.cells
          .map((c) => {
            const statusLabel = c.on
              ? 'Concluído ✓'
              : c.x
                ? 'Não feito ✕'
                : c.paused
                  ? 'Pausado ⏸'
                  : 'Em branco';
            return `<td class="rpt-d ${c.on ? 'on' : ''} ${c.pl ? 'pl' : ''} ${c.nr ? 'nr' : ''} ${c.x ? 'x' : ''} ${c.paused ? 'paused' : ''} ${c.fut ? 'fut' : ''} ${c.isToday ? 'today' : ''}" title="${esc(r.name)} — ${fmtD(c.n)}: ${statusLabel}"><i></i></td>`;
          })
          .join('');
        return `<tr class="rpt-row">
          <td class="rpt-hname" title="${esc(r.name)}">${esc(r.name)}</td>
          ${dayCells}
          <td class="rpt-pct"><b>${r.pct}%</b></td>
        </tr>`;
      })
      .join('');

    $('rpt').innerHTML = `${headerHtml}
      <div class="rpt-matrix-wrap">
        <table class="rt rpt-matrix" id="rpt-matrix-table">
          <thead>
            <tr>
              <th class="rpt-th-name">Hábito</th>
              ${thDays}
              <th class="rpt-th-pct">Taxa</th>
            </tr>
          </thead>
          <tbody>
            ${bodyRows}
          </tbody>
        </table>
      </div>`;
    return;
  }

  // Visualização Anual com barras visuais mensais
  const thMonths = MONTHS_SHORT.map((m) => `<th class="rpt-th-month">${esc(m)}</th>`).join('');
  const annualBody = reportData.visualAnnualRows
    .map((r) => {
      const mCells = r.monthPcts
        .map(
          (p, idx) =>
            `<td class="rpt-mcell" title="${esc(r.name)} — ${MONTHS_SHORT[idx]}: ${p}%">
              <div class="rpt-mbar"><i style="width:${p}%"></i></div>
              <small>${p}%</small>
            </td>`
        )
        .join('');
      return `<tr class="rpt-row">
        <td class="rpt-hname" title="${esc(r.name)}">${esc(r.name)}</td>
        ${mCells}
        <td class="rpt-pct"><b>${r.rateNum}%</b></td>
      </tr>`;
    })
    .join('');

  $('rpt').innerHTML = `${headerHtml}
    <div class="rpt-matrix-wrap">
      <table class="rt rpt-annual" id="rpt-annual-table">
        <thead>
          <tr>
            <th class="rpt-th-name">Hábito</th>
            ${thMonths}
            <th class="rpt-th-pct">Taxa</th>
          </tr>
        </thead>
        <tbody>
          ${annualBody}
        </tbody>
      </table>
    </div>`;
}

/**
 * Inicializa os eventos do Modal de Relatórios (#rdlg).
 */
function initReportsModal() {
  $('rbtn').onclick = () => {
    const setDlg = $('setdlg');
    if (setDlg && setDlg.open) setDlg.close();
    const V = state.view;
    $('rtype').value = 'month';
    $('rmonth').value = `${V.y}-${String(V.m + 1).padStart(2, '0')}`;
    $('ryear').value = V.y;
    showReport();
    $('rdlg').showModal();
  };

  ['rtype', 'rmonth', 'ryear'].forEach((id) => {
    $(id).onchange = showReport;
  });

  $('rclose').onclick = () => $('rdlg').close();

  $('rcsv').onclick = () => {
    const q = (v) => `"${String(v).replace(/"/g, '""')}"`;
    const csv =
      '\ufeff' +
      [reportData.head, ...reportData.rows].map((r) => r.map(q).join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download =
      reportData.title
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\W+/g, '_') + '.csv';
    a.click();
  };

  $('rprint').onclick = () => {
    $('pa').innerHTML = $('rpt').innerHTML;
    window.print();
  };
}


/* === js/tabs/clock.js === */
/**
 * @fileoverview Módulo da Aba 4: Relógio de Foco (Sessões de Concentração & Andamento Diário).
 * Arquitetura baseada em funções puras (determinísticas e testáveis), múltiplos timbres de alarme,
 * notificações nativas do Windows e motor de tempo baseado em timestamps reais (Date.now).
 */

const MIN_SESSION_MIN = 15;
const MAX_SESSION_MIN = 240;
const SESSION_STEP_MIN = 15;

const TCARD_RADIUS = 86;
const TCARD_CIRC = 2 * Math.PI * TCARD_RADIUS;

/**
 * Catálogo de opções de som de alarme sintetizados via Web Audio API.
 */
const ALARM_SOUNDS = [
  { id: 'chime', label: 'Sino Suave (Chime)' },
  { id: 'bell', label: 'Campainha Cristalina' },
  { id: 'digital', label: 'Alarme Digital (Beep)' },
  { id: 'marimba', label: 'Marimba Zen' },
  { id: 'harp', label: 'Harpa Celestial' },
  { id: 'off', label: 'Silencioso (Sem som)' },
];

/* ==========================================================================
   1. FUNÇÕES PURAS DE REGRA DE NEGÓCIO (Fáceis de Testar e Depurar)
   ========================================================================== */

/**
 * Calcula a quantidade de intervalos (pausas) para uma sessão de foco.
 * @param {number} totalMinutes Duração total de foco escolhida (em minutos)
 * @param {boolean} [skipBreaks=false] Se o usuário marcou "Pular pausas"
 * @param {number} [blockMinutes=60] Tamanho máximo de cada bloco de foco antes de pausa
 * @returns {number} Quantidade de intervalos
 */
function calcFocusIntervals(totalMinutes, skipBreaks = false, blockMinutes = 60) {
  const total = Math.max(5, Math.min(480, Math.round(+totalMinutes || 30)));
  const block = Math.max(10, Math.round(+blockMinutes || 60));
  if (skipBreaks || total <= block) return 0;
  return Math.max(0, Math.ceil(total / block) - 1);
}

/**
 * Constrói o plano detalhado de etapas (blocos de foco intercalados com pausas).
 * @param {number} totalMinutes
 * @param {boolean} [skipBreaks=false]
 * @param {number} [blockMinutes=60]
 * @param {number} [breakMinutes=5]
 * @returns {{totalMinutes: number, breakCount: number, steps: Array<{type: 'focus'|'break', minutes: number, focusIndex?: number, totalFocusBlocks: number, breakIndex?: number, label: string}>}}
 */
function buildSessionPlan(
  totalMinutes,
  skipBreaks = false,
  blockMinutes = 60,
  breakMinutes = 5
) {
  const total = Math.max(5, Math.min(480, Math.round(+totalMinutes || 30)));
  const brkMin = Math.max(1, Math.min(60, Math.round(+breakMinutes || 5)));
  const breakCount = calcFocusIntervals(total, skipBreaks, blockMinutes);
  const totalFocusBlocks = breakCount + 1;

  const baseFocus = Math.floor(total / totalFocusBlocks);
  const remainder = total % totalFocusBlocks;

  const steps = [];
  for (let i = 0; i < totalFocusBlocks; i++) {
    const focusMin = baseFocus + (i < remainder ? 1 : 0);
    steps.push({
      type: 'focus',
      minutes: focusMin,
      focusIndex: i + 1,
      totalFocusBlocks,
      label:
        totalFocusBlocks > 1
          ? `Foco (${i + 1} de ${totalFocusBlocks})`
          : 'Sessão de concentração',
    });

    if (i < breakCount) {
      steps.push({
        type: 'break',
        minutes: brkMin,
        breakIndex: i + 1,
        totalFocusBlocks,
        label: `Intervalo (${i + 1} de ${breakCount})`,
      });
    }
  }

  return { totalMinutes: total, breakCount, steps };
}

/**
 * Calcula os indicadores do painel "Andamento diário" (Ontem, Hoje, Meta, %, Sequência e Conclusão).
 * @param {Record<string, number>} history Mapa 'YYYY-MM-DD' -> minutos concluídos
 * @param {number} dailyGoalMin Meta diária em minutos
 * @param {number} [todayInt=todayN()] Índice inteiro do dia de hoje
 * @returns {{todayMin: number, yesterdayMin: number, goalMin: number, progressPct: number, streak: number, goalReached: boolean}}
 */
function calcDailyFocusStats(history = {}, dailyGoalMin = 240, todayInt = todayN()) {
  const safeHist = history && typeof history === 'object' ? history : {};
  const goalMin = Math.max(15, Math.round(+dailyGoalMin || 240));
  const todayKey = keyOf(todayInt);
  const yesterdayKey = keyOf(todayInt - 1);

  const todayMin = Math.max(0, Math.round(+(safeHist[todayKey] || 0)));
  const yesterdayMin = Math.max(0, Math.round(+(safeHist[yesterdayKey] || 0)));
  const progressPct = Math.min(100, Math.round((todayMin / goalMin) * 100));
  const goalReached = todayMin >= goalMin;

  // Sequência de metas diárias batidas (hoje ainda pode estar em andamento)
  let n = todayInt;
  let streak = 0;
  if ((safeHist[keyOf(n)] || 0) < goalMin) {
    n--;
  }
  while ((safeHist[keyOf(n)] || 0) >= goalMin) {
    streak++;
    n--;
  }

  return { todayMin, yesterdayMin, goalMin, progressPct, streak, goalReached };
}

/**
 * Formata a exibição da meta diária para o centro do anel circular.
 * @param {number} goalMin
 * @returns {{value: string, unit: string}}
 */
function formatGoalDisplay(goalMin) {
  if (goalMin >= 60 && goalMin % 30 === 0) {
    const h = goalMin / 60;
    return {
      value: h.toLocaleString('pt-BR', { maximumFractionDigits: 1 }),
      unit: h === 1 ? 'hora' : 'horas',
    };
  }
  return {
    value: String(goalMin),
    unit: goalMin === 1 ? 'minuto' : 'minutos',
  };
}

/**
 * Converte minutos em horas decimais no padrão pt-BR (ex.: 90 → "1,5" horas).
 * Usado no indicador "Ontem" do Andamento diário.
 * @param {number} minutes
 * @returns {{value: string, unit: string}}
 */
function formatHoursDisplay(minutes) {
  const m = Math.max(0, Math.round(+minutes || 0));
  const h = Math.round((m / 60) * 100) / 100;
  return {
    value: h.toLocaleString('pt-BR', { maximumFractionDigits: 2 }),
    unit: h === 1 ? 'hora' : 'horas',
  };
}

/**
 * Credita minutos reais de foco exclusivamente no alvo vinculado (um hábito com meta de tempo
 * ou uma atividade do Banco de Horas). Função pura (não toca outros hábitos nem o DOM).
 * @param {null|{type: 'habit'|'bank', id: string}} target
 * @param {number} mins Minutos cronometrados a creditar
 * @param {{habits?: Array, bank?: Array, linkProgress?: Object, todayKey: string}} ctx
 * @returns {{matched: boolean, type: string|null, name: string, accumulated: number, goalMin: number, habitCompleted: boolean, bankSquaresEarned: number, linkProgress: Object}}
 */
function applyLinkedFocusMinutes(target, mins, ctx = {}) {
  const lp = ctx.linkProgress && typeof ctx.linkProgress === 'object' ? ctx.linkProgress : {};
  const empty = {
    matched: false,
    type: null,
    name: '',
    accumulated: 0,
    goalMin: 0,
    habitCompleted: false,
    bankSquaresEarned: 0,
    linkProgress: lp,
  };
  if (!target || !target.id || !(mins > 0)) return empty;

  const todayKey = ctx.todayKey || keyOf(todayN());

  if (target.type === 'habit') {
    const habits = Array.isArray(ctx.habits) ? ctx.habits : [];
    const h = habits.find((x) => x && x.id === target.id);
    const goalMin = h ? Math.max(0, Math.round(+h.goalMin || 0)) : 0;
    if (!h || goalMin <= 0) return empty;

    const k = 'habit:' + h.id;
    if (!lp[k] || typeof lp[k] !== 'object') lp[k] = {};
    const prev = Math.max(0, Math.round(+lp[k][todayKey] || 0));
    const acc = prev + Math.round(mins);
    lp[k][todayKey] = acc;
    const alreadyDone = Array.isArray(h.dates) && h.dates.includes(todayKey);

    return {
      matched: true,
      type: 'habit',
      name: h.name || 'Hábito',
      accumulated: acc,
      goalMin,
      habitCompleted: acc >= goalMin && !alreadyDone,
      bankSquaresEarned: 0,
      linkProgress: lp,
    };
  }

  if (target.type === 'bank') {
    const bank = Array.isArray(ctx.bank) ? ctx.bank : [];
    const b = bank.find((x) => x && x.id === target.id);
    if (!b) return empty;
    const blockMin = Math.max(15, Math.round((+b.hours || 1) * 60));
    const k = 'bank:' + b.id;
    if (!lp[k] || typeof lp[k] !== 'object') lp[k] = { remainder: 0 };
    const total = Math.max(0, Math.round(+lp[k].remainder || 0)) + Math.round(mins);
    const squares = Math.floor(total / blockMin);
    lp[k].remainder = total % blockMin;

    return {
      matched: true,
      type: 'bank',
      name: b.name || 'Banco de Horas',
      accumulated: lp[k].remainder,
      goalMin: blockMin,
      habitCompleted: false,
      bankSquaresEarned: squares,
      linkProgress: lp,
    };
  }

  return empty;
}

/* ----- Persistência do andamento (sessão + temporizadores) entre aberturas do app ----- */

const RUNTIME_KEY = 'habit-tracker.runtime.v1';

/**
 * Empacota o andamento atual (sessão de concentração e temporizadores com progresso)
 * em um objeto serializável. Função pura. Retorna null quando não há nada a guardar.
 * @param {null|{plan: object, stepIdx: number, paused: boolean, creditedMinInStep?: number}} session
 * @param {number} sessionElapsedSec Segundos já decorridos na etapa atual
 * @param {Array<{id: string, elapsedSec: number}>} timerEntries
 * @param {number} [now]
 */
function packRuntime(session, sessionElapsedSec, timerEntries, now = Date.now()) {
  const timers = (Array.isArray(timerEntries) ? timerEntries : [])
    .filter((t) => t && t.id && +t.elapsedSec > 0)
    .map((t) => ({ id: String(t.id), elapsedSec: Math.round(+t.elapsedSec * 10) / 10 }));
  if (!session && !timers.length) return null;
  return {
    v: 1,
    savedAt: now,
    session: session
      ? {
          plan: session.plan,
          stepIdx: session.stepIdx,
          elapsedSec: Math.max(0, +sessionElapsedSec || 0),
          creditedMinInStep: session.creditedMinInStep || 0,
          wasRunning: !session.paused,
          linkedTarget: session.linkedTarget || null,
        }
      : null,
    timers,
  };
}

/**
 * Valida e normaliza o andamento salvo (função pura). Nunca lança exceção.
 * @param {any} raw Objeto lido do armazenamento
 * @param {Record<string, number>} [timerDurations] Mapa id → duração (s) dos temporizadores existentes
 * @returns {{session: null|{plan: object, stepIdx: number, elapsedSec: number, creditedMinInStep: number, wasRunning: boolean}, timers: Array<{id: string, elapsedSec: number}>, savedAt: number}}
 */
function unpackRuntime(raw, timerDurations = {}) {
  const out = { session: null, timers: [], savedAt: 0 };
  if (!raw || typeof raw !== 'object') return out;
  out.savedAt = +raw.savedAt || 0;

  const s = raw.session;
  if (s && s.plan && Array.isArray(s.plan.steps) && s.plan.steps.length) {
    const steps = s.plan.steps;
    const valid = steps.every(
      (st) => st && (st.type === 'focus' || st.type === 'break') && +st.minutes > 0
    );
    const idx = Math.floor(+s.stepIdx);
    if (valid && idx >= 0 && idx < steps.length) {
      const step = steps[idx];
      const total = step.minutes * 60;
      out.session = {
        plan: s.plan,
        stepIdx: idx,
        elapsedSec: Math.max(0, Math.min(total, +s.elapsedSec || 0)),
        creditedMinInStep: Math.max(0, Math.min(step.minutes, Math.floor(+s.creditedMinInStep || 0))),
        wasRunning: !!s.wasRunning,
        linkedTarget:
          s.linkedTarget && s.linkedTarget.type && s.linkedTarget.id
            ? { type: s.linkedTarget.type, id: String(s.linkedTarget.id) }
            : null,
      };
    }
  }

  if (Array.isArray(raw.timers)) {
    for (const t of raw.timers) {
      if (!t || !t.id) continue;
      const dur = +timerDurations[t.id];
      const el = +t.elapsedSec;
      if (dur > 0 && el > 0 && el < dur) out.timers.push({ id: String(t.id), elapsedSec: el });
    }
  }
  return out;
}

/**
 * Formata segundos em 'MM:SS' ou 'HH:MM:SS'.
 * @param {number} totalSeconds
 * @returns {string}
 */
function formatCountdown(totalSeconds) {
  const s = Math.max(0, Math.ceil(totalSeconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

/**
 * Formata segundos sempre em 'HH:MM:SS' (padrão visual dos cartões de Temporizador).
 * @param {number} totalSeconds
 * @returns {string}
 */
function formatTimerHMS(totalSeconds) {
  const s = Math.max(0, Math.ceil(+totalSeconds || 0));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
}

/**
 * Formata milissegundos do Cronômetro em { main: 'HH:MM:SS', cs: '00', full: 'HH:MM:SS.00' }.
 * @param {number} elapsedMs
 */
function formatStopwatch(elapsedMs) {
  const ms = Math.max(0, Math.floor(+elapsedMs || 0));
  const totalSec = Math.floor(ms / 1000);
  const cs = Math.floor((ms % 1000) / 10);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n) => String(n).padStart(2, '0');
  const main = `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  const csStr = pad(cs);
  return { main, cs: csStr, full: `${main}.${csStr}` };
}

/**
 * Calcula uma nova volta (lap) do cronômetro a partir das voltas anteriores e do tempo atual em ms.
 * @param {Array<{totalMs: number}>} laps
 * @param {number} currentElapsedMs
 */
function calcStopwatchLap(laps, currentElapsedMs) {
  const list = Array.isArray(laps) ? laps : [];
  const totalMs = Math.max(0, Math.floor(+currentElapsedMs || 0));
  const prevTotal = list.length ? Math.max(0, Math.floor(+list[list.length - 1].totalMs || 0)) : 0;
  return {
    index: list.length + 1,
    lapMs: Math.max(0, totalMs - prevTotal),
    totalMs,
  };
}

/**
 * Converte (horas, minutos, segundos) em total de segundos válidos (0 se vazio/inválido, máx 99:59:59).
 * @param {number} [hours=0]
 * @param {number} [minutes=0]
 * @param {number} [seconds=0]
 * @returns {number}
 */
function calcTimerDurationSec(hours = 0, minutes = 0, seconds = 0) {
  const h = Math.max(0, Math.min(99, Math.floor(+hours || 0)));
  const m = Math.max(0, Math.min(59, Math.floor(+minutes || 0)));
  const s = Math.max(0, Math.min(59, Math.floor(+seconds || 0)));
  const total = h * 3600 + m * 60 + s;
  return total > 0 ? Math.min(359999, total) : 0;
}

/**
 * Decompõe um total de segundos em { hours, minutes, seconds }.
 * @param {number} totalSeconds
 * @returns {{hours: number, minutes: number, seconds: number}}
 */
function splitTimerDurationHMS(totalSeconds) {
  const s = Math.max(0, Math.round(+totalSeconds || 0));
  return {
    hours: Math.floor(s / 3600),
    minutes: Math.floor((s % 3600) / 60),
    seconds: s % 60,
  };
}

/**
 * Calcula a proporção e o stroke-dashoffset do anel circular de um temporizador.
 * @param {number} remainingSec
 * @param {number} durationSec
 * @param {number} [circumference=TCARD_CIRC]
 * @returns {{remainingSec: number, ratio: number, dashOffset: number}}
 */
function calcTimerProgress(remainingSec, durationSec, circumference = TCARD_CIRC) {
  const dur = Math.max(1, +durationSec || 1);
  const rem = Math.max(0, Math.min(dur, +remainingSec || 0));
  const ratio = rem / dur;
  const dashOffset = circumference * (1 - ratio);
  return { remainingSec: rem, ratio, dashOffset };
}

/**
 * Monta a notificação do Windows quando um temporizador chega a 00:00:00.
 * @param {string} timerName
 * @param {number} durationSec
 * @returns {{title: string, body: string}}
 */
function buildTimerNotification(timerName, durationSec) {
  const safeName = String(timerName || 'Temporizador').trim() || 'Temporizador';
  return {
    title: '⏰ Temporizador concluído!',
    body: `O temporizador "${safeName}" (${formatTimerHMS(durationSec)}) chegou ao fim.`,
  };
}

/* ==========================================================================
   2. SINTETIZADOR DE SONS DE ALARME E NOTIFICAÇÕES DO WINDOWS
   ========================================================================== */

/**
 * Resolve qual alarme deve tocar a partir das configurações salvas (função pura).
 * @param {{sound?: boolean, soundType?: string}} focus
 * @returns {string} ID do som válido ('off' quando silenciado)
 */
function resolveAlarmId(focus = {}) {
  if (focus.sound === false || focus.soundType === 'off') return 'off';
  return ALARM_SOUNDS.some((s) => s.id === focus.soundType) ? focus.soundType : 'chime';
}

/**
 * Monta a notificação de transição entre etapas da sessão (função pura).
 * @param {{type: string, minutes?: number, label?: string}|undefined} finishedStep Etapa que acabou de terminar
 * @param {{type: string, minutes: number, label: string}|undefined} nextStep Próxima etapa (undefined = sessão acabou)
 * @returns {{title: string, body: string}|null}
 */
function buildPhaseNotification(finishedStep, nextStep) {
  if (!nextStep) {
    return {
      title: '🏆 Sessão de concentração concluída!',
      body: 'Excelente trabalho! Você finalizou todas as etapas da sua sessão de foco.',
    };
  }
  if (finishedStep && finishedStep.type === 'focus' && nextStep.type === 'break') {
    return {
      title: '☕ Hora do intervalo!',
      body: `Bloco de foco concluído. Aproveite ${nextStep.minutes} min de pausa para descansar.`,
    };
  }
  if (finishedStep && finishedStep.type === 'break' && nextStep.type === 'focus') {
    return {
      title: '🎯 Fim do intervalo!',
      body: `Hora de retomar a concentração: ${nextStep.label} (${nextStep.minutes} min).`,
    };
  }
  return null;
}

/**
 * Indica se o último incremento de minutos fez a meta diária ser batida agora (função pura).
 * @param {number} before Minutos antes do incremento
 * @param {number} after Minutos depois do incremento
 * @param {number} goal Meta diária
 * @returns {boolean}
 */
function justReachedGoal(before, after, goal) {
  return before < goal && after >= goal;
}

/** Duração padrão (em ms) da repetição do alarme sonoro (4 bips / 4s) e da notificação (5s). */
const ALARM_DURATION_MS = 4000;
const ALARM_REPEAT_CYCLES = 4;
const NOTIFY_DURATION_MS = 5000;

let sharedAudioCtx = null;
let activeAlarmNodes = [];

function getAudioContext() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') sharedAudioCtx = new Ctx();
  if (sharedAudioCtx.state === 'suspended') sharedAudioCtx.resume().catch(() => {});
  return sharedAudioCtx;
}

/**
 * Interrompe imediatamente qualquer alarme sonoro em andamento.
 */
function stopAlarmSound() {
  while (activeAlarmNodes.length) {
    const node = activeAlarmNodes.pop();
    try {
      node.osc.stop();
    } catch (_) {}
    try {
      node.osc.disconnect();
      node.gain.disconnect();
    } catch (_) {}
  }
}

/**
 * Toca um som de alarme usando Web Audio API, repetindo por 4 bips/ciclos como um alarme real.
 * Sem argumento toca o alarme configurado (respeitando "Silencioso").
 * Com `soundType` explícito é uma PRÉVIA: toca mesmo que o alarme salvo esteja silenciado,
 * para que o usuário possa ouvir antes de aplicar.
 * @param {string} [soundType] 'chime'|'bell'|'digital'|'marimba'|'harp'
 * @param {{durationMs?: number}} [options]
 * @returns {boolean} true se algum som foi disparado
 */
function playAlarmSound(soundType, options = {}) {
  const isPreview = soundType !== undefined;
  const type = isPreview ? soundType : resolveAlarmId(state.focus);
  stopAlarmSound();
  if (type === 'off') return false;

  try {
    const ctx = getAudioContext();
    if (!ctx) return false;
    const now = ctx.currentTime + 0.02;
    const durationMs = Math.max(1000, +(options.durationMs || ALARM_DURATION_MS));
    const cycles = Math.max(1, Math.round(durationMs / 1000));

    const tone = (freq, start, dur, wave = 'sine', vol = 0.16) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(freq, now + start);
      gain.gain.setValueAtTime(vol, now + start);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + start);
      osc.stop(now + start + dur + 0.02);
      activeAlarmNodes.push({ osc, gain });
    };

    for (let c = 0; c < cycles; c++) {
      const offset = c * 1.0;
      if (type === 'bell') {
        // Campainha Cristalina (harmônicos agudos)
        [880, 1318.5, 1760].forEach((f, i) => {
          tone(f, offset + i * 0.18, 0.55, 'sine', 0.15);
          tone(f * 2, offset + i * 0.18, 0.28, 'triangle', 0.06);
        });
      } else if (type === 'digital') {
        // Alarme Digital Clássico (bipes duplos)
        [0, 0.12, 0.24, 0.52, 0.64, 0.76].forEach((t) => {
          tone(1046.5, offset + t, 0.08, 'square', 0.09);
        });
      } else if (type === 'marimba') {
        // Marimba Zen
        [392.0, 493.88, 587.33, 783.99].forEach((f, i) => {
          tone(f, offset + i * 0.11, 0.3, 'triangle', 0.2);
        });
      } else if (type === 'harp') {
        // Harpa Celestial (arpejo ascendente suave)
        [523.25, 587.33, 659.25, 783.99, 1046.5].forEach((f, i) => {
          tone(f, offset + i * 0.09, 0.5, 'sine', 0.13);
        });
      } else {
        // 'chime' (Padrão: Sino Suave)
        [523.25, 659.25, 783.99].forEach((f, i) => {
          tone(f, offset + i * 0.15, 0.45, 'sine', 0.15);
        });
      }
    }
    return true;
  } catch (_) {
    return false;
  }
}

let inAppToastTimer = null;

/**
 * Oculta o banner flutuante de notificação interno (#app-toast).
 */
function hideInAppNotification() {
  clearTimeout(inAppToastTimer);
  inAppToastTimer = null;
  const el = $('app-toast');
  if (!el) return;
  try {
    if (typeof el.hidePopover === 'function' && el.matches(':popover-open')) {
      el.hidePopover();
    }
  } catch (_) {}
  el.style.display = 'none';
}

/**
 * Exibe o banner flutuante interno (#app-toast) por 5 segundos no Top-Layer do navegador.
 * Funciona mesmo quando o navegador ou app está em tela cheia (F11 ou Fullscreen API),
 * onde o Windows suprime toasts nativos por padrão via Assistência de Foco.
 * @param {string} title
 * @param {string} body
 * @param {number} [durationMs=NOTIFY_DURATION_MS]
 * @returns {boolean}
 */
function showInAppNotification(title, body, durationMs = NOTIFY_DURATION_MS) {
  if (typeof document === 'undefined') return false;
  const el = $('app-toast');
  if (!el) return false;

  clearTimeout(inAppToastTimer);
  const host = document.fullscreenElement || document.body;
  if (host && el.parentElement !== host) {
    try {
      host.appendChild(el);
    } catch (_) {}
  }

  const dur = Math.max(1000, +durationMs || NOTIFY_DURATION_MS);
  el.innerHTML = `
    <div class="app-toast-head">
      <strong class="app-toast-title">${esc(title || 'Rabitu')}</strong>
      <button type="button" class="app-toast-close" id="app-toast-close" aria-label="Fechar notificação">✕</button>
    </div>
    <p class="app-toast-body">${esc(body || '')}</p>
    <div class="app-toast-bar" style="animation-duration:${dur}ms"></div>
  `;
  el.style.display = 'block';
  try {
    if (typeof el.showPopover === 'function') {
      if (el.matches(':popover-open')) el.hidePopover();
      el.showPopover();
    }
  } catch (_) {}

  const closeBtn = $('app-toast-close');
  if (closeBtn) {
    closeBtn.onclick = () => {
      stopAlarmSound();
      hideInAppNotification();
    };
  }

  inAppToastTimer = setTimeout(() => {
    hideInAppNotification();
  }, dur);
  return true;
}

/**
 * Envia uma notificação do sistema com duração de 5 segundos (compatível com F11 Fullscreen).
 * Sempre exibe o banner Top-Layer interno (#app-toast) por 5 segundos — garantindo visibilidade
 * mesmo em modo tela cheia (F11) no navegador ou Electron — e também dispara o toast do Windows/Web.
 * @param {string} title Título da notificação
 * @param {string} body Corpo da mensagem
 * @param {number} [durationMs=NOTIFY_DURATION_MS] Duração em ms (padrão: 5000ms)
 * @returns {Promise<{channel: 'native'|'web'|'in-app'|'unsupported'|'denied', ok: boolean, error?: string}>}
 */
async function sendWindowsNotification(title, body, durationMs = NOTIFY_DURATION_MS) {
  const shownInApp = showInAppNotification(title, body, durationMs);
  try {
    if (window.rabituNative && typeof window.rabituNative.notify === 'function') {
      const r = await window.rabituNative.notify(title, body, durationMs);
      return { channel: 'native', ok: !!(r && r.ok) || shownInApp, error: r && r.error };
    }
    if (typeof Notification === 'undefined') {
      return shownInApp
        ? { channel: 'in-app', ok: true }
        : { channel: 'unsupported', ok: false, error: 'Notification API indisponível' };
    }
    let perm = Notification.permission;
    if (perm === 'default') perm = await Notification.requestPermission();
    if (perm !== 'granted') {
      return shownInApp
        ? { channel: 'in-app', ok: true }
        : { channel: 'denied', ok: false, error: 'Permissão de notificação negada' };
    }
    const n = new Notification(title, { body });
    setTimeout(() => {
      try {
        n.close();
      } catch (_) {}
    }, Math.max(1000, +durationMs || NOTIFY_DURATION_MS));
    return { channel: 'web', ok: true };
  } catch (err) {
    return shownInApp
      ? { channel: 'in-app', ok: true }
      : { channel: 'unsupported', ok: false, error: err && err.message ? err.message : String(err) };
  }
}

/* ==========================================================================
   3. MOTOR DE EXECUÇÃO DA SESSÃO E TEMPORIZADORES (State Machine sem Drift)
   ========================================================================== */

let activeSession = null;
let tickInterval = null;
let congratsPending = false;
let editingTimerId = null;
let expandedTimerId = null;
let focusLinkHandlers = { onHabitComplete: null, onBankSquare: null };

/**
 * Registra callbacks para concluir automaticamente hábitos e quadradinhos do Banco de Horas
 * quando o tempo cronometrado no Relógio de Foco atinge a meta (evita dependência circular).
 * @param {{onHabitComplete?: Function, onBankSquare?: Function}} handlers
 */
function setFocusLinkHandlers(handlers = {}) {
  focusLinkHandlers = {
    onHabitComplete: typeof handlers.onHabitComplete === 'function' ? handlers.onHabitComplete : null,
    onBankSquare: typeof handlers.onBankSquare === 'function' ? handlers.onBankSquare : null,
  };
}

/**
 * Estado em memória de cada temporizador:
 * Map<timerId, { running: boolean, accumulatedSec: number, lastResumeAt: number, finished: boolean }>
 */
const timerRuntime = new Map();

function ensureTimersArray() {
  if (!Array.isArray(state.focus.timers)) {
    state.focus.timers = DEFAULT_TIMERS.map((t) => ({ ...t }));
  }
  return state.focus.timers;
}

function persistAndSyncFocus() {
  state.focus.at = Date.now();
  saveFocus();
  quiet(pushFocus);
}

/**
 * Credita minutos de foco concluídos no dia de hoje e verifica se bateu a meta diária.
 * @param {number} mins
 */
function recordFocusMinutes(mins, targetOverride) {
  if (!(mins > 0)) return;
  const tN = todayN();
  const k = keyOf(tN);
  state.focus.history = state.focus.history || {};
  state.focus.linkProgress = state.focus.linkProgress || {};
  const before = state.focus.history[k] || 0;
  const after = Math.max(0, Math.round(before + mins));
  state.focus.history[k] = after;

  const target =
    targetOverride !== undefined
      ? targetOverride
      : activeSession && activeSession.linkedTarget
        ? activeSession.linkedTarget
        : state.focus.linkedTarget;

  let linkRes = null;
  if (target && target.type && target.id) {
    linkRes = applyLinkedFocusMinutes(target, mins, {
      habits: state.habits,
      bank: state.bank,
      linkProgress: state.focus.linkProgress,
      todayKey: k,
    });
  }

  persistAndSyncFocus();

  if (linkRes && linkRes.matched) {
    if (linkRes.habitCompleted && focusLinkHandlers.onHabitComplete) {
      const doneNow = focusLinkHandlers.onHabitComplete(target.id, tN);
      if (doneNow) {
        sendWindowsNotification(
          '🎯 Hábito concluído pelo foco!',
          `"${linkRes.name}" atingiu a meta de ${linkRes.goalMin} min hoje e foi marcado automaticamente.`
        );
      }
    }
    if (linkRes.bankSquaresEarned > 0 && focusLinkHandlers.onBankSquare) {
      let awarded = 0;
      for (let i = 0; i < linkRes.bankSquaresEarned; i++) {
        if (focusLinkHandlers.onBankSquare(target.id)) awarded++;
      }
      if (awarded > 0) {
        sendWindowsNotification(
          '🏦 Banco de Horas creditado!',
          `"${linkRes.name}" recebeu +${awarded} ${awarded === 1 ? 'quadradinho confirmado' : 'quadradinhos confirmados'} pelo seu tempo real de foco!`
        );
      }
    }
  }

  const goal = state.focus.dailyGoalMin || 240;
  if (justReachedGoal(before, after, goal)) {
    sendWindowsNotification(
      '🎉 Parabéns! Meta diária atingida!',
      `Você concluiu ${after} minutos de foco hoje e bateu sua meta diária no Rabitu!`
    );
  }
}

function getPhaseElapsedSec() {
  if (!activeSession) return 0;
  const runningDelta = activeSession.paused
    ? 0
    : (Date.now() - activeSession.lastResumeAt) / 1000;
  return activeSession.accumulatedSec + runningDelta;
}

function creditElapsedFocusMinutes(flushRemainder = false) {
  if (!activeSession) return;
  const step = activeSession.plan.steps[activeSession.stepIdx];
  if (!step || step.type !== 'focus') return;

  const totalSec = step.minutes * 60;
  const elapsedSec = Math.min(totalSec, getPhaseElapsedSec());
  const wholeMinutesDone = flushRemainder
    ? Math.round(elapsedSec / 60)
    : Math.floor(elapsedSec / 60);

  const deltaMin = wholeMinutesDone - activeSession.creditedMinInStep;
  if (deltaMin > 0) {
    activeSession.creditedMinInStep += deltaMin;
    recordFocusMinutes(deltaMin);
    updateDailyProgressDOM();
  }
}

function advanceSessionStep() {
  if (!activeSession) return;
  const finishedStep = activeSession.plan.steps[activeSession.stepIdx];
  creditElapsedFocusMinutes(true);
  playAlarmSound();

  activeSession.stepIdx++;
  const nextStep = activeSession.plan.steps[activeSession.stepIdx];

  const note = buildPhaseNotification(finishedStep, nextStep);
  if (note) sendWindowsNotification(note.title, note.body);

  if (!nextStep) {
    stopFocusSession(false);
    return;
  }

  activeSession.accumulatedSec = 0;
  activeSession.creditedMinInStep = 0;
  activeSession.lastResumeAt = Date.now();
  activeSession.paused = false;
  // IMPORTANTE: se a sessão estava pausada, o laço de atualização (setInterval) tinha sido
  // desligado. Ao despausar aqui é preciso religar o laço, senão o relógio "congela" na tela.
  ensureTickLoop();
  persistRuntime(true);
  drawClock();
}

/* --- Temporizadores individuais --- */

function getTimerElapsedSec(id) {
  const rt = timerRuntime.get(id);
  if (!rt) return 0;
  const delta = rt.running ? (Date.now() - rt.lastResumeAt) / 1000 : 0;
  return rt.accumulatedSec + delta;
}

function getTimerRemainingSec(timer) {
  if (!timer) return 0;
  const rt = timerRuntime.get(timer.id);
  if (!rt) return timer.durationSec;
  if (rt.finished) return 0;
  return Math.max(0, timer.durationSec - getTimerElapsedSec(timer.id));
}

function hasAnyRunningTimer() {
  for (const rt of timerRuntime.values()) {
    if (rt && rt.running) return true;
  }
  return false;
}

function countRunningTimers() {
  let c = 0;
  for (const rt of timerRuntime.values()) {
    if (rt && rt.running) c++;
  }
  return c;
}

/** Estado em memória do Cronômetro (Stopwatch). */
const stopwatch = {
  running: false,
  accumulatedMs: 0,
  lastResumeAt: 0,
  laps: [],
};
let swFastInterval = null;

function getStopwatchElapsedMs() {
  return stopwatch.accumulatedMs + (stopwatch.running ? Math.max(0, Date.now() - stopwatch.lastResumeAt) : 0);
}

function updateStopwatchDOM() {
  const elMain = $('sw-digits');
  const elCs = $('sw-cs');
  const arc = $('sw-ring-arc');
  if (!elMain && !elCs) return;
  const ms = getStopwatchElapsedMs();
  const fmt = formatStopwatch(ms);
  if (elMain) elMain.textContent = fmt.main;
  if (elCs) elCs.textContent = `.${fmt.cs}`;
  if (arc) {
    const secRatio = (ms % 60000) / 60000;
    arc.style.strokeDashoffset = String(TIMER_CIRC * (1 - secRatio));
  }
}

function toggleStopwatch() {
  if (stopwatch.running) {
    stopwatch.accumulatedMs = getStopwatchElapsedMs();
    stopwatch.running = false;
  } else {
    stopwatch.running = true;
    stopwatch.lastResumeAt = Date.now();
  }
  ensureTickLoop();
  drawClock();
}

function lapStopwatch() {
  const ms = getStopwatchElapsedMs();
  if (ms <= 0) return;
  stopwatch.laps.push(calcStopwatchLap(stopwatch.laps, ms));
  drawClock();
}

function resetStopwatch() {
  stopwatch.running = false;
  stopwatch.accumulatedMs = 0;
  stopwatch.lastResumeAt = 0;
  stopwatch.laps = [];
  ensureTickLoop();
  drawClock();
}

function ensureTickLoop() {
  const sessionRunning = !!(activeSession && !activeSession.paused);
  const timersRunning = hasAnyRunningTimer();
  const swRunning = !!stopwatch.running;
  if (sessionRunning || timersRunning || swRunning) {
    if (!tickInterval) {
      tickInterval = setInterval(onTimerTick, 200);
    }
  } else if (tickInterval) {
    clearInterval(tickInterval);
    tickInterval = null;
  }

  if (swRunning) {
    if (!swFastInterval) {
      swFastInterval = setInterval(updateStopwatchDOM, 45);
    }
  } else if (swFastInterval) {
    clearInterval(swFastInterval);
    swFastInterval = null;
  }
}

function completeTimer(timerId) {
  const timers = ensureTimersArray();
  const timer = timers.find((t) => t.id === timerId);
  if (!timer) return;

  timerRuntime.set(timerId, {
    running: false,
    accumulatedSec: timer.durationSec,
    lastResumeAt: 0,
    finished: true,
  });
  persistRuntime(true);

  playAlarmSound();
  const note = buildTimerNotification(timer.name, timer.durationSec);
  sendWindowsNotification(note.title, note.body);

  ensureTickLoop();
  drawClock();
}

function toggleTimer(timerId) {
  const timers = ensureTimersArray();
  const timer = timers.find((t) => t.id === timerId);
  if (!timer) return;

  const rt = timerRuntime.get(timerId) || {
    running: false,
    accumulatedSec: 0,
    lastResumeAt: 0,
    finished: false,
  };

  if (rt.running) {
    rt.accumulatedSec = getTimerElapsedSec(timerId);
    rt.running = false;
    timerRuntime.set(timerId, rt);
  } else {
    if (rt.finished || getTimerRemainingSec(timer) <= 0) {
      rt.accumulatedSec = 0;
      rt.finished = false;
    }
    rt.running = true;
    rt.lastResumeAt = Date.now();
    timerRuntime.set(timerId, rt);
  }

  ensureTickLoop();
  persistRuntime(true);
  drawClock();
}

function resetTimer(timerId) {
  timerRuntime.delete(timerId);
  ensureTickLoop();
  persistRuntime(true);
  drawClock();
}

function updateTimerCardDOM(timer) {
  const rem = getTimerRemainingSec(timer);
  const prog = calcTimerProgress(rem, timer.durationSec);
  const digitsEl = $(`tcard-digits-${timer.id}`);
  const arcEl = $(`tcard-arc-${timer.id}`);
  if (digitsEl) digitsEl.textContent = formatTimerHMS(rem);
  if (arcEl) {
    arcEl.style.strokeDashoffset = String(prog.dashOffset);
    arcEl.classList.add('is-active');
  }
}

function onTimerTick() {
  // 1. Atualiza sessão de concentração (se ativa)
  if (activeSession && !activeSession.paused) {
    const step = activeSession.plan.steps[activeSession.stepIdx];
    if (step) {
      const totalSec = step.minutes * 60;
      const elapsedSec = getPhaseElapsedSec();
      creditElapsedFocusMinutes(false);

      if (elapsedSec >= totalSec) {
        advanceSessionStep();
      } else {
        updateActiveTimerDOM(totalSec - elapsedSec, totalSec);
      }
    }
  }

  // 2. Atualiza temporizadores em execução
  const timers = ensureTimersArray();
  for (const timer of timers) {
    const rt = timerRuntime.get(timer.id);
    if (!rt || !rt.running) continue;
    const rem = timer.durationSec - getTimerElapsedSec(timer.id);
    if (rem <= 0) {
      completeTimer(timer.id);
    } else {
      updateTimerCardDOM(timer);
    }
  }

  // Guarda o andamento (no máximo 1x por segundo) para sobreviver a fechamentos inesperados.
  persistRuntime();
  updateFloatingTimer();
  ensureTickLoop();
}

function startFocusSession() {
  try {
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      Notification.requestPermission();
    }
  } catch (_) {}

  const f = state.focus;
  const plan = buildSessionPlan(f.sessionMin, f.skipBreaks, f.blockMin, f.breakMin);
  activeSession = {
    plan,
    stepIdx: 0,
    paused: false,
    accumulatedSec: 0,
    creditedMinInStep: 0,
    lastResumeAt: Date.now(),
    linkedTarget: f.linkedTarget && f.linkedTarget.type && f.linkedTarget.id ? { ...f.linkedTarget } : null,
  };
  ensureTickLoop();
  persistRuntime(true);
  drawClock();
}

function togglePauseSession() {
  if (!activeSession) return;
  if (activeSession.paused) {
    activeSession.paused = false;
    activeSession.restored = false;
    activeSession.lastResumeAt = Date.now();
  } else {
    activeSession.accumulatedSec = getPhaseElapsedSec();
    activeSession.paused = true;
    creditElapsedFocusMinutes(false);
  }
  ensureTickLoop();
  persistRuntime(true);
  drawClock();
}

function stopFocusSession(flushPartial = true) {
  if (activeSession && flushPartial) {
    creditElapsedFocusMinutes(false);
  }
  activeSession = null;
  ensureTickLoop();
  persistRuntime(true);
  drawClock();
}

/* --- Persistência do andamento (sobrevive a fechar o app / reiniciar o PC) --- */

let lastRuntimeSave = 0;

/**
 * Salva a sessão e os temporizadores com progresso no armazenamento local.
 * @param {boolean} [force=false] Ignora o limite de 1 gravação por segundo.
 */
function persistRuntime(force = false) {
  const now = Date.now();
  if (!force && now - lastRuntimeSave < 1000) return;
  lastRuntimeSave = now;
  try {
    const entries = [];
    for (const [id, rt] of timerRuntime) {
      if (!rt || rt.finished) continue;
      const el = getTimerElapsedSec(id);
      if (el > 0) entries.push({ id, elapsedSec: el });
    }
    const snap = packRuntime(activeSession, activeSession ? getPhaseElapsedSec() : 0, entries, now);
    if (snap) localStorage.setItem(RUNTIME_KEY, JSON.stringify(snap));
    else localStorage.removeItem(RUNTIME_KEY);
  } catch (_) {}
}

/**
 * Restaura o andamento salvo. Sessão e temporizadores voltam PAUSADOS, com o tempo exato da
 * última gravação: o tempo em que o app ficou fechado (ou o PC desligado) não conta como foco.
 */
function restoreRuntime() {
  let raw = null;
  try {
    raw = JSON.parse(localStorage.getItem(RUNTIME_KEY));
  } catch (_) {}
  const durations = {};
  ensureTimersArray().forEach((t) => {
    durations[t.id] = t.durationSec;
  });
  const r = unpackRuntime(raw, durations);

  const restored = [];
  if (r.session) {
    activeSession = {
      plan: r.session.plan,
      stepIdx: r.session.stepIdx,
      paused: true,
      accumulatedSec: r.session.elapsedSec,
      creditedMinInStep: r.session.creditedMinInStep,
      lastResumeAt: Date.now(),
      restored: true,
      linkedTarget: r.session.linkedTarget || null,
    };
    restored.push('sessão de concentração');
  }
  r.timers.forEach((t) => {
    timerRuntime.set(t.id, {
      running: false,
      accumulatedSec: t.elapsedSec,
      lastResumeAt: 0,
      finished: false,
    });
  });
  if (r.timers.length) restored.push(r.timers.length === 1 ? 'temporizador' : 'temporizadores');

  if (restored.length) {
    persistRuntime(true);
    showInAppNotification(
      '⏱️ Andamento restaurado',
      `Seu(s) ${restored.join(' e ')} foi(ram) recuperado(s) em pausa, de onde parou. Toque em Continuar para retomar.`
    );
  }
  ensureTickLoop();
  updateFloatingTimer();
}

function switchClockSubtab(subtab) {
  const next = subtab === 'timer' || subtab === 'stopwatch' ? subtab : 'focus';
  state.focus.subtab = next;
  saveFocus();
  drawClock();
}

/* ==========================================================================
   4. RENDERIZAÇÃO VISUAL E ATUALIZAÇÃO DE DOM
   ========================================================================== */

const TIMER_RADIUS = 96;
const TIMER_CIRC = 2 * Math.PI * TIMER_RADIUS;
const GOAL_RADIUS = 86;
const GOAL_CIRC = 2 * Math.PI * GOAL_RADIUS;

function updateActiveTimerDOM(remainingSec, totalSec) {
  const digitsEl = $('clk-digits');
  const arcEl = $('clk-timer-arc');
  if (digitsEl) digitsEl.textContent = formatCountdown(remainingSec);
  if (arcEl) {
    const ratio = totalSec > 0 ? Math.max(0, Math.min(1, remainingSec / totalSec)) : 0;
    arcEl.style.strokeDashoffset = String(TIMER_CIRC * (1 - ratio));
  }
}

function updateDailyProgressDOM() {
  const st = calcDailyFocusStats(state.focus.history, state.focus.dailyGoalMin);
  const gDisp = formatGoalDisplay(st.goalMin);
  const yHours = formatHoursDisplay(st.yesterdayMin);

  const yVal = $('clk-yest-val');
  const yUnit = $('clk-yest-unit');
  const gVal = $('clk-goal-val');
  const gUnit = $('clk-goal-unit');
  const gArc = $('clk-goal-arc');
  const sVal = $('clk-streak-val');
  const sUnit = $('clk-streak-unit');
  const comp = $('clk-completed-txt');
  const congrats = $('clk-congrats-box');

  if (yVal) yVal.textContent = yHours.value;
  if (yUnit) yUnit.textContent = yHours.unit;
  if (gVal) gVal.textContent = gDisp.value;
  if (gUnit) gUnit.textContent = gDisp.unit;
  if (gArc) {
    const offset = GOAL_CIRC * (1 - st.progressPct / 100);
    gArc.style.strokeDashoffset = String(offset);
  }
  if (sVal) sVal.textContent = String(st.streak);
  if (sUnit) sUnit.textContent = st.streak === 1 ? 'dia' : 'dias';
  if (comp) {
    comp.textContent = `Concluído: ${st.todayMin} ${st.todayMin === 1 ? 'minuto' : 'minutos'}`;
  }
  if (congrats) {
    // O aviso só "pipoca" (animação) no instante em que a meta é batida — nunca em redesenhos comuns.
    const wasVisible = congrats.style.display !== 'none';
    congrats.style.display = st.goalReached ? '' : 'none';
    if (st.goalReached && !wasVisible) {
      congrats.classList.remove('pop');
      void congrats.offsetWidth;
      congrats.classList.add('pop');
    }
  }
  const linkPill = $('clk-session-link');
  if (linkPill && activeSession && activeSession.linkedTarget) {
    const info = describeLinkedTarget(activeSession.linkedTarget);
    if (info) linkPill.textContent = `🔗 ${info}`;
  }
}

function describeLinkedTarget(target) {
  if (!target || !target.type || !target.id) return '';
  const lp = state.focus.linkProgress || {};
  const todayKey = keyOf(todayN());
  if (target.type === 'habit') {
    const h = (state.habits || []).find((x) => x.id === target.id);
    if (!h || !(h.goalMin > 0)) return '';
    const done = Math.max(0, Math.round(+(lp['habit:' + h.id] && lp['habit:' + h.id][todayKey]) || 0));
    const ok = Array.isArray(h.dates) && h.dates.includes(todayKey);
    return `${h.name} · ${done}/${h.goalMin} min${ok ? ' ✓' : ''}`;
  }
  if (target.type === 'bank') {
    const b = (state.bank || []).find((x) => x.id === target.id);
    if (!b) return '';
    const blockMin = Math.max(15, Math.round((+b.hours || 1) * 60));
    const rem = Math.max(0, Math.round(+(lp['bank:' + b.id] && lp['bank:' + b.id].remainder) || 0));
    return `${b.name} · ${rem}/${blockMin} min (bloco)`;
  }
  return '';
}

function renderLinkSelectorHtml(f) {
  const lp = f.linkProgress || {};
  const todayKey = keyOf(todayN());
  const timedHabits = (state.habits || []).filter((h) => h && +h.goalMin > 0);
  const bankItems = Array.isArray(state.bank) ? state.bank : [];
  const curVal =
    f.linkedTarget && f.linkedTarget.type && f.linkedTarget.id
      ? `${f.linkedTarget.type}:${f.linkedTarget.id}`
      : '';

  const habitOpts = timedHabits
    .map((h) => {
      const val = `habit:${h.id}`;
      const done = Math.max(0, Math.round(+(lp[val] && lp[val][todayKey]) || 0));
      const ok = Array.isArray(h.dates) && h.dates.includes(todayKey);
      return `<option value="${esc(val)}" ${curVal === val ? 'selected' : ''}>${esc(h.name)} (${done}/${h.goalMin} min${ok ? ' · ✓' : ''})</option>`;
    })
    .join('');

  const bankOpts = bankItems
    .map((b) => {
      const val = `bank:${b.id}`;
      const blockMin = Math.max(15, Math.round((+b.hours || 1) * 60));
      const rem = Math.max(0, Math.round(+(lp[val] && lp[val].remainder) || 0));
      return `<option value="${esc(val)}" ${curVal === val ? 'selected' : ''}>${esc(b.name)} (${rem}/${blockMin} min · ${b.hours}h/bloco)</option>`;
    })
    .join('');

  return `
    <div class="focus-link-row">
      <label for="clk-link-select">🔗 Vincular tempo a:</label>
      <select id="clk-link-select" title="Os minutos desta sessão contarão exclusivamente para o item escolhido">
        <option value="" ${!curVal ? 'selected' : ''}>Nenhum (foco livre)</option>
        ${habitOpts ? `<optgroup label="Hábitos com meta de tempo">${habitOpts}</optgroup>` : ''}
        ${bankOpts ? `<optgroup label="Banco de Horas">${bankOpts}</optgroup>` : ''}
      </select>
      ${
        !timedHabits.length
          ? '<small class="focus-link-hint">Defina uma meta em minutos ao criar/editar um hábito para vinculá-lo aqui.</small>'
          : ''
      }
    </div>`;
}

function alarmLabelOf(focus) {
  const id = resolveAlarmId(focus);
  const found = ALARM_SOUNDS.find((s) => s.id === id);
  return found ? found.label : 'Sino Suave (Chime)';
}

function renderClockSidebar() {
  const sub =
    state.focus.subtab === 'timer' || state.focus.subtab === 'stopwatch'
      ? state.focus.subtab
      : 'focus';
  const runningTimers = countRunningTimers();
  const focusRunning = !!(activeSession && !activeSession.paused);
  const swRunning = !!stopwatch.running;

  // Sub-navegação interna do módulo Relógio (a barra lateral agora pertence ao hub "Rabitures").
  return `
    <div class="clock-subnav" role="tablist" aria-label="Seções do Relógio">
      <button type="button" role="tab" class="clock-subnav-item ${sub === 'focus' ? 'active' : ''}" id="clk-nav-focus">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9"></circle>
          <circle cx="12" cy="12" r="5" stroke-dasharray="3 3"></circle>
          <circle cx="12" cy="12" r="1.5" fill="currentColor"></circle>
        </svg>
        <span>Sessões de concentração</span>
        ${focusRunning ? '<span class="clock-nav-badge" title="Sessão ativa">●</span>' : ''}
      </button>

      <button type="button" role="tab" class="clock-subnav-item ${sub === 'timer' ? 'active' : ''}" id="clk-nav-timer">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M5 3h14"></path>
          <path d="M5 21h14"></path>
          <path d="M7 3v4a5 5 0 0 0 5 5 5 5 0 0 0 5-5V3"></path>
          <path d="M7 21v-4a5 5 0 0 1 5-5 5 5 0 0 1 5 5v4"></path>
        </svg>
        <span>Temporizador</span>
        ${runningTimers > 0 ? `<span class="clock-nav-badge" title="Temporizadores ativos">${runningTimers}</span>` : ''}
      </button>

      <button type="button" role="tab" class="clock-subnav-item ${sub === 'stopwatch' ? 'active' : ''}" id="clk-nav-stopwatch">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <line x1="10" y1="2" x2="14" y2="2"></line>
          <line x1="12" y1="14" x2="15" y2="11"></line>
          <circle cx="12" cy="14" r="8"></circle>
        </svg>
        <span>Cronômetro</span>
        ${swRunning ? '<span class="clock-nav-badge" title="Cronômetro rodando">●</span>' : ''}
      </button>
    </div>
  `;
}

/**
 * Resumo do que está rodando no Relógio (usado pelo hub para exibir o indicador na barra lateral).
 * @returns {{session: boolean, timers: number}}
 */
function getClockActivity() {
  return { session: !!(activeSession && !activeSession.paused), timers: countRunningTimers() };
}

function breaksInfoHtml(f) {
  const breaks = calcFocusIntervals(f.sessionMin, f.skipBreaks, f.blockMin);
  return breaks === 0
    ? 'Você não terá intervalos'
    : `Você terá <b>${breaks}</b> ${breaks === 1 ? 'intervalo' : 'intervalos'}`;
}

/**
 * Atualiza SOMENTE o seletor de tempo (valor, texto de intervalos e botões), sem recriar a tela.
 * Recriar a tela inteira a cada clique era o que fazia o aviso de meta "piscar".
 */
function refreshSetupDOM() {
  const f = state.focus;
  const val = $('clk-session-val');
  const txt = $('clk-breaks-txt');
  const inc = $('clk-inc');
  const dec = $('clk-dec');
  if (val) val.textContent = String(f.sessionMin);
  if (txt) txt.innerHTML = breaksInfoHtml(f);
  if (inc) inc.disabled = f.sessionMin >= MAX_SESSION_MIN;
  if (dec) dec.disabled = f.sessionMin <= MIN_SESSION_MIN;
}

const EYE_ICON =
  '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"></path><circle cx="12" cy="12" r="3"></circle></svg>';
const EYE_OFF_ICON =
  '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.9 10.9 0 0 1 12 19c-6.4 0-10-7-10-7a18.5 18.5 0 0 1 5.06-5.94"></path><path d="M9.9 4.24A10.9 10.9 0 0 1 12 5c6.4 0 10 7 10 7a18.5 18.5 0 0 1-2.16 3.19"></path><path d="M14.12 14.12A3 3 0 1 1 9.88 9.88"></path><line x1="2" y1="2" x2="22" y2="22"></line></svg>';

function renderLeftCardContent() {
  const f = state.focus;
  const alarmLabel = alarmLabelOf(f);

  if (!activeSession) {
    const breaksText = breaksInfoHtml(f);

    return `
      <div class="clock-card-top">
        <span></span>
        <div class="clock-card-actions">
          <button type="button" class="clock-icon-btn" id="clk-cfg-btn" title="Configurar blocos, pausas e som">⋯</button>
        </div>
      </div>
      <div class="session-setup">
        <h3>Prepare-se para se concentrar</h3>
        <p class="session-desc">
          Desativaremos notificações e alertas de aplicativos durante cada sessão.
          Para sessões mais longas, adicionaremos um intervalo curto para que você possa descansar.
        </p>

        <div class="focus-stepper">
          <div class="focus-stepper-val">
            <strong id="clk-session-val">${f.sessionMin}</strong>
            <span>min</span>
          </div>
          <div class="focus-stepper-btns">
            <button type="button" class="focus-step-btn" id="clk-inc" aria-label="Aumentar tempo" ${f.sessionMin >= MAX_SESSION_MIN ? 'disabled' : ''}>⌃</button>
            <button type="button" class="focus-step-btn" id="clk-dec" aria-label="Diminuir tempo" ${f.sessionMin <= MIN_SESSION_MIN ? 'disabled' : ''}>⌄</button>
          </div>
        </div>

        <p class="focus-breaks-info" id="clk-breaks-txt">${breaksText}</p>

        <label class="focus-skip-label" style="margin-bottom:14px">
          <input type="checkbox" id="clk-skip-chk" ${f.skipBreaks ? 'checked' : ''}>
          <span>Pular pausas</span>
        </label>

        ${renderLinkSelectorHtml(f)}

        <div>
          <button type="button" class="focus-start-btn" id="clk-start-btn">
            <span>▶</span>
            <span>Iniciar a sessão de concentração</span>
          </button>
        </div>
      </div>
    `;
  }

  // Visão da sessão em andamento
  const step = activeSession.plan.steps[activeSession.stepIdx];
  const isBreak = step.type === 'break';
  const totalSec = step.minutes * 60;
  const remainingSec = Math.max(0, totalSec - getPhaseElapsedSec());
  const ratio = totalSec > 0 ? Math.max(0, Math.min(1, remainingSec / totalSec)) : 0;
  const dashOffset = TIMER_CIRC * (1 - ratio);

  const stepDots = activeSession.plan.steps
    .map((s, idx) => {
      const stClass =
        idx < activeSession.stepIdx
          ? 'done'
          : idx === activeSession.stepIdx
            ? 'active'
            : '';
      const brkClass = s.type === 'break' ? 'is-break' : '';
      return `<span class="step-pill ${brkClass} ${stClass}" title="${s.label}: ${s.minutes} min"></span>`;
    })
    .join('');

  const hideTime = !!state.focus.hideTime;
  const centerHtml = hideTime
    ? `<div class="timer-hidden-anim ${isBreak ? 'is-break' : ''}" id="clk-hidden-anim" role="img" aria-label="Coelhinho Rabitu deitado comendo cenoura (tempo oculto)">
          <svg class="bunny-svg" viewBox="0 0 156 112" aria-hidden="true">
            <!-- Sombra no chão -->
            <ellipse class="bunny-shadow" cx="76" cy="96" rx="58" ry="7" fill="rgba(10,78,60,0.18)"/>
            <g class="bunny-body">
              <!-- Rabinho fofo à esquerda -->
              <circle cx="20" cy="79" r="9.5" fill="#aaf0cf"/>
              <!-- Patinha traseira deitada no chão -->
              <path d="M27 89 C32 82 48 82 54 88 C57 91 53 95 45 95 L29 95 C25 95 24 91 27 89Z" fill="#0a4e3c"/>
              <!-- Corpo agachado/deitado em perfil lateral -->
              <path d="M23 82 C20 62 34 45 56 46 C72 47 83 56 85 71 C86 84 76 92 60 92 L35 92 C27 92 24 88 23 82Z" fill="#0a4e3c"/>
              <!-- Barriguinha suave em menta -->
              <path d="M34 89 C35 76 47 68 62 72 C70 74 75 81 74 89 Z" fill="#aaf0cf" opacity="0.55"/>
              <!-- Orelha de trás (grande e alta, levemente inclinada) -->
              <g class="bunny-ear-r">
                <path d="M72 44 C66 26 64 11 72 6 C79 3 84 17 84 37 C84 43 80 47 76 47 Z" fill="#13b67f"/>
                <path d="M74 41 C70 27 70 15 74 12 C78 10 81 20 80 35 Z" fill="#aaf0cf" opacity="0.72"/>
              </g>
              <!-- Orelha da frente (grande e alta) -->
              <g class="bunny-ear-l">
                <path d="M62 46 C52 28 47 10 56 5 C64 2 72 17 75 38 C76 44 71 49 66 49 Z" fill="#0a4e3c"/>
                <path d="M63 42 C56 28 54 14 58 11 C63 9 68 20 70 36 Z" fill="#aaf0cf"/>
              </g>
              <!-- Cabeça lateral (faz leve movimento ao mastigar) -->
              <g class="bunny-head">
                <path d="M65 44 C76 38 94 42 101 55 C106 64 103 73 94 76 C84 79 71 75 65 66 C60 58 60 48 65 44Z" fill="#0a4e3c"/>
                <!-- Destaque suave no rosto -->
                <path d="M75 47 C84 44 95 49 98 58 C100 65 96 71 89 72 C82 73 75 68 74 61 C73 55 72 50 75 47Z" fill="#129972" opacity="0.38"/>
                <!-- Olho expressivo com brilho e piscadinha -->
                <g class="bunny-eye">
                  <circle cx="84" cy="54" r="4.6" fill="#06140f"/>
                  <circle cx="85.6" cy="52.4" r="1.7" fill="#ffffff"/>
                  <circle cx="82.4" cy="55.6" r="0.8" fill="#aaf0cf"/>
                </g>
                <!-- Focinho / narizinho e bochecha -->
                <ellipse cx="99.5" cy="61.5" rx="2.7" ry="2" fill="#aaf0cf"/>
                <ellipse cx="90" cy="64" rx="4.2" ry="2.4" fill="#aaf0cf" opacity="0.55"/>
                <!-- Bigodinhos finos -->
                <g stroke="#aaf0cf" stroke-width="1.15" stroke-linecap="round" opacity="0.85">
                  <line x1="97" y1="65" x2="112" y2="62"/>
                  <line x1="97" y1="67" x2="113" y2="68"/>
                  <line x1="95" y1="69" x2="109" y2="73"/>
                </g>
              </g>
              <!-- Cenoura gordinha na vertical sendo mordiscada -->
              <g class="bunny-carrot">
                <path d="M87 69 C92 67 99 70 100 76 L94 94 C92 98 85 98 82 94 L79 79 C78 74 82 70 87 69Z" fill="#f97316"/>
                <path d="M84 78 L92 79 M83 84 L91 85 M84 90 L89 90.5" stroke="#c2410c" stroke-width="1.5" stroke-linecap="round" opacity="0.75"/>
                <ellipse cx="87" cy="76" rx="2.1" ry="5.2" transform="rotate(14 87 76)" fill="#fdba74" opacity="0.55"/>
              </g>
              <!-- Patinha dianteira segurando a cenoura -->
              <path d="M70 76 C76 74 83 76 85 81 C86 85 81 88 74 86 L67 84 C64 82 65 77 70 76Z" fill="#13b67f"/>
              <!-- Folhinha verde fresca ao lado no chão (referência à foto) -->
              <g class="bunny-leaf">
                <path d="M114 93 C112 85 120 79 127 83 C131 79 139 83 137 90 C140 94 134 97 126 96 C119 97 114 96 114 93Z" fill="#13b67f"/>
                <path d="M118 92 C123 89 128 88 134 89" stroke="#aaf0cf" stroke-width="1.4" stroke-linecap="round" fill="none" opacity="0.8"/>
              </g>
            </g>
          </svg>
        </div>`
    : `<strong class="timer-digits" id="clk-digits">${formatCountdown(remainingSec)}</strong>`;

  return `
    <div class="clock-card-top">
      <span class="clock-card-title">Sessão de concentração</span>
      <div class="clock-card-actions">
        <button type="button" class="clock-icon-btn" id="clk-hide-time-btn" aria-pressed="${hideTime}" title="${hideTime ? 'Mostrar o tempo' : 'Ocultar o tempo'}">${hideTime ? EYE_OFF_ICON : EYE_ICON}</button>
        <button type="button" class="clock-icon-btn" id="clk-cfg-btn" title="Configurar blocos, pausas e som">⋯</button>
      </div>
    </div>
    <div class="session-active">
      <div class="phase-badge ${isBreak ? 'is-break' : ''}">
        ${isBreak ? '☕ ' : '🎯 '}${step.label}
      </div>
      ${
        activeSession.linkedTarget && describeLinkedTarget(activeSession.linkedTarget)
          ? `<div class="session-link-pill" id="clk-session-link">🔗 ${esc(describeLinkedTarget(activeSession.linkedTarget))}</div>`
          : ''
      }

      <div class="timer-ring-wrap">
        <svg class="timer-ring-svg" viewBox="0 0 224 224">
          <circle class="timer-ring-bg" cx="112" cy="112" r="${TIMER_RADIUS}"></circle>
          <circle
            class="timer-ring-fg ${isBreak ? 'is-break' : ''}"
            id="clk-timer-arc"
            cx="112"
            cy="112"
            r="${TIMER_RADIUS}"
            stroke-dasharray="${TIMER_CIRC}"
            stroke-dashoffset="${dashOffset}"
          ></circle>
        </svg>
        <div class="timer-center">
          ${centerHtml}
          <span class="timer-sub">${activeSession.paused ? (activeSession.restored ? 'Pausado (restaurado)' : 'Pausado') : isBreak ? 'Hora de descansar' : 'Mantenha o foco'}</span>
        </div>
      </div>

      <div class="session-steps-dots">${stepDots}</div>

      <div class="timer-controls">
        <button type="button" class="timer-btn primary" id="clk-pause-btn">
          ${activeSession.paused ? '▶ Continuar' : '⏸ Pausar'}
        </button>
        <button type="button" class="timer-btn" id="clk-skip-step-btn" title="Avançar para a próxima etapa">
          ⏭ Pular etapa
        </button>
        <button type="button" class="timer-btn danger" id="clk-stop-btn">
          ⏹ Encerrar
        </button>
      </div>
    </div>
  `;
}

function renderFocusView() {
  const st = calcDailyFocusStats(state.focus.history, state.focus.dailyGoalMin);
  const gDisp = formatGoalDisplay(st.goalMin);
  const yHours = formatHoursDisplay(st.yesterdayMin);
  const goalDashOffset = GOAL_CIRC * (1 - st.progressPct / 100);
  // A animação de parabéns só toca quando a meta acabou de ser batida (uma única vez).
  const popClass = congratsPending && st.goalReached ? 'pop' : '';
  congratsPending = false;

  return `
    <div class="clock-wrap">
      <div class="clock-grid">
        <!-- Card Esquerdo: Sessão de Concentração -->
        <div class="clock-card session-card">
          ${renderLeftCardContent()}
        </div>

        <!-- Card Direito: Andamento Diário -->
        <div class="clock-card progress-card">
          <div class="clock-card-top">
            <span class="clock-card-title">Andamento diário</span>
            <div class="clock-card-actions">
              <button type="button" class="clock-icon-btn" id="clk-edit-goal" title="Editar meta diária">✎</button>
            </div>
          </div>

          <div class="daily-progress-body">
            <div class="daily-stat">
              <span class="daily-stat-label">Ontem</span>
              <strong class="daily-stat-val" id="clk-yest-val">${yHours.value}</strong>
              <span class="daily-stat-unit" id="clk-yest-unit">${yHours.unit}</span>
            </div>

            <div class="goal-ring-wrap">
              <svg class="goal-ring-svg" viewBox="0 0 210 210">
                <circle class="goal-ring-bg" cx="105" cy="105" r="${GOAL_RADIUS}"></circle>
                <circle
                  class="goal-ring-fg"
                  id="clk-goal-arc"
                  cx="105"
                  cy="105"
                  r="${GOAL_RADIUS}"
                  stroke-dasharray="${GOAL_CIRC}"
                  stroke-dashoffset="${goalDashOffset}"
                ></circle>
              </svg>
              <div class="goal-ring-center">
                <span>Meta diária</span>
                <strong id="clk-goal-val">${gDisp.value}</strong>
                <span id="clk-goal-unit">${gDisp.unit}</span>
              </div>
            </div>

            <div class="daily-stat">
              <span class="daily-stat-label">Sequência</span>
              <strong class="daily-stat-val" id="clk-streak-val">${st.streak}</strong>
              <span class="daily-stat-unit" id="clk-streak-unit">${st.streak === 1 ? 'dia' : 'dias'}</span>
            </div>
          </div>

          <p class="daily-completed-text" id="clk-completed-txt">
            Concluído: ${st.todayMin} ${st.todayMin === 1 ? 'minuto' : 'minutos'}
          </p>

          <div class="goal-congrats ${popClass}" id="clk-congrats-box" style="${st.goalReached ? '' : 'display:none'}">
            🎉 Parabéns! Você bateu sua meta diária de foco hoje!
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderTimerCard(timer, isExpanded) {
  const rt = timerRuntime.get(timer.id) || {
    running: false,
    accumulatedSec: 0,
    lastResumeAt: 0,
    finished: false,
  };
  const remainingSec = getTimerRemainingSec(timer);
  const isRunning = !!rt.running;
  const isFinished = !!rt.finished;
  const hasStarted = isRunning || rt.accumulatedSec > 0 || isFinished;
  const prog = calcTimerProgress(isFinished ? timer.durationSec : remainingSec, timer.durationSec);
  const idEsc = esc(timer.id);

  return `
    <div class="timer-card ${isExpanded ? 'is-expanded' : ''}" data-timer-card="${idEsc}">
      <div class="timer-card-top">
        <span class="timer-card-name" title="${esc(timer.name)}">${esc(timer.name)}</span>
        <div class="timer-card-actions">
          <button
            type="button"
            class="clock-icon-btn"
            data-expand-timer="${idEsc}"
            data-tip="${isExpanded ? 'Restaurar visualização em grade' : 'Expandir temporizador'}"
            aria-label="${isExpanded ? 'Restaurar' : 'Expandir'}"
          >
            ${
              isExpanded
                ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 14 10 14 10 20"></polyline><polyline points="20 10 14 10 14 4"></polyline><line x1="14" y1="10" x2="21" y2="3"></line><line x1="3" y1="21" x2="10" y2="14"></line></svg>`
                : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"></polyline><polyline points="9 21 3 21 3 15"></polyline><line x1="21" y1="3" x2="14" y2="10"></line><line x1="3" y1="21" x2="10" y2="14"></line></svg>`
            }
          </button>
          <button
            type="button"
            class="clock-icon-btn"
            data-edit-timer="${idEsc}"
            data-tip="Editar temporizador"
            aria-label="Editar temporizador"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"></path><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"></path></svg>
          </button>
        </div>
      </div>

      <div class="tcard-ring-wrap" data-edit-timer="${idEsc}" data-tip="Editar temporizador">
        <svg class="tcard-ring-svg" viewBox="0 0 208 208">
          <circle class="tcard-ring-bg" cx="104" cy="104" r="${TCARD_RADIUS}"></circle>
          <circle
            class="tcard-ring-fg ${hasStarted ? 'is-active' : ''} ${isFinished ? 'is-finished' : ''}"
            id="tcard-arc-${idEsc}"
            cx="104"
            cy="104"
            r="${TCARD_RADIUS}"
            stroke-dasharray="${TCARD_CIRC}"
            stroke-dashoffset="${prog.dashOffset}"
          ></circle>
        </svg>
        <div class="tcard-center">
          <strong class="tcard-digits" id="tcard-digits-${idEsc}">${formatTimerHMS(remainingSec)}</strong>
          <span class="tcard-sub ${isFinished ? 'done' : ''}" id="tcard-sub-${idEsc}">
            ${isFinished ? '🔔 Tempo esgotado!' : !isRunning && hasStarted ? 'Pausado' : ''}
          </span>
        </div>
      </div>

      <div class="timer-card-controls">
        <button
          type="button"
          class="tcard-play-btn"
          id="tcard-play-${idEsc}"
          data-play-timer="${idEsc}"
          data-tip="${isRunning ? 'Pausar temporizador' : 'Iniciar temporizador'}"
          aria-label="${isRunning ? 'Pausar' : 'Iniciar'}"
        >
          ${isRunning ? '⏸' : '▶'}
        </button>
        <button
          type="button"
          class="tcard-reset-btn"
          id="tcard-reset-${idEsc}"
          data-reset-timer="${idEsc}"
          data-tip="Reiniciar temporizador"
          aria-label="Reiniciar"
          ${!hasStarted ? 'disabled' : ''}
        >
          ↺
        </button>
      </div>
    </div>
  `;
}

function renderTimersView() {
  const timers = ensureTimersArray();
  const visibleTimers =
    expandedTimerId && timers.some((t) => t.id === expandedTimerId)
      ? timers.filter((t) => t.id === expandedTimerId)
      : timers;
  const isExpandedMode = visibleTimers.length === 1 && expandedTimerId === visibleTimers[0].id;

  const cardsHtml = timers.length
    ? visibleTimers.map((t) => renderTimerCard(t, isExpandedMode)).join('')
    : `<div class="timers-empty">Nenhum temporizador cadastrado. Clique em <b>+ Adicionar temporizador</b> para criar o primeiro!</div>`;

  return `
    <div class="timers-wrap">
      <div class="timers-toolbar">
        <span class="timers-toolbar-title">Temporizador</span>
        <div class="timers-toolbar-actions">
          <button type="button" class="clock-icon-btn" id="clk-timer-alarm-btn" title="Configurar alarme e notificações" aria-label="Configurar alarme">⋯</button>
          <button type="button" class="timers-add-btn" id="clk-add-timer-btn">
            <span>＋</span>
            <span>Adicionar temporizador</span>
          </button>
        </div>
      </div>

      <div class="timers-grid ${isExpandedMode ? 'has-expanded' : ''}" id="clk-timers-grid">
        ${cardsHtml}
      </div>

      <button
        type="button"
        class="timers-fab"
        id="clk-fab-add-timer"
        data-tip="Adicionar novo temporizador"
        aria-label="Adicionar novo temporizador"
      >＋</button>
    </div>
  `;
}

/**
 * Indica se o módulo Relógio está sendo exibido agora (aba Rabitures aberta E módulo Relógio ativo).
 */
function isClockModuleOpen() {
  return (
    state.activeTab === 'clock' &&
    !!state.hub &&
    state.hub.active === 'clock' &&
    state.hub.enabled.includes('clock')
  );
}

function renderStopwatchView() {
  const ms = getStopwatchElapsedMs();
  const fmt = formatStopwatch(ms);
  const secRatio = (ms % 60000) / 60000;
  const dashOffset = TIMER_CIRC * (1 - secRatio);
  const hasElapsed = ms > 0;
  const canLapOrReset = stopwatch.running || hasElapsed;

  let fastestIdx = -1;
  let slowestIdx = -1;
  if (stopwatch.laps.length >= 2) {
    let minLap = Infinity;
    let maxLap = -1;
    stopwatch.laps.forEach((l) => {
      if (l.lapMs < minLap) {
        minLap = l.lapMs;
        fastestIdx = l.index;
      }
      if (l.lapMs > maxLap) {
        maxLap = l.lapMs;
        slowestIdx = l.index;
      }
    });
  }

  const lapsHtml = stopwatch.laps.length
    ? [...stopwatch.laps]
        .reverse()
        .map((l) => {
          const badge =
            l.index === fastestIdx
              ? '<span class="sw-tag fast">Mais rápida</span>'
              : l.index === slowestIdx
                ? '<span class="sw-tag slow">Mais lenta</span>'
                : '';
          return `<div class="sw-lap-row">
            <span class="sw-lap-num">Volta ${l.index} ${badge}</span>
            <span class="sw-lap-split">+${formatStopwatch(l.lapMs).full}</span>
            <strong class="sw-lap-total">${formatStopwatch(l.totalMs).full}</strong>
          </div>`;
        })
        .join('')
    : '<p class="sw-laps-empty">Clique em <b>🏁 Volta</b> durante a contagem para registrar parciais.</p>';

  return `
    <div class="sw-wrap">
      <div class="clock-card sw-card">
        <div class="clock-card-top">
          <span class="clock-card-title">Cronômetro</span>
          <span class="sw-status-pill ${stopwatch.running ? 'is-running' : ''}">${stopwatch.running ? '● Em execução' : hasElapsed ? 'Pausado' : 'Pronto'}</span>
        </div>

        <div class="sw-main">
          <div class="timer-ring-wrap sw-ring-wrap">
            <svg class="timer-ring-svg" viewBox="0 0 224 224">
              <circle class="timer-ring-bg" cx="112" cy="112" r="${TIMER_RADIUS}"></circle>
              <circle
                class="timer-ring-fg"
                id="sw-ring-arc"
                cx="112"
                cy="112"
                r="${TIMER_RADIUS}"
                stroke-dasharray="${TIMER_CIRC}"
                stroke-dashoffset="${dashOffset}"
              ></circle>
            </svg>
            <div class="timer-center">
              <div class="sw-digits-row">
                <strong class="sw-digits" id="sw-digits">${fmt.main}</strong><span class="sw-cs" id="sw-cs">.${fmt.cs}</span>
              </div>
              <span class="timer-sub">${stopwatch.running ? 'Contando tempo' : hasElapsed ? 'Pausado' : 'Toque em Iniciar'}</span>
            </div>
          </div>

          <div class="timer-controls">
            <button type="button" class="timer-btn primary" id="sw-toggle-btn">
              ${stopwatch.running ? '⏸ Pausar' : hasElapsed ? '▶ Continuar' : '▶ Iniciar'}
            </button>
            <button type="button" class="timer-btn" id="sw-lap-btn" ${!canLapOrReset ? 'disabled' : ''}>
              🏁 Volta
            </button>
            <button type="button" class="timer-btn danger" id="sw-reset-btn" ${!canLapOrReset ? 'disabled' : ''}>
              ↺ Zerar
            </button>
          </div>
        </div>

        <div class="sw-laps" id="sw-laps-list">
          ${lapsHtml}
        </div>
      </div>
    </div>
  `;
}

/**
 * Renderiza o módulo Relógio dentro da área de conteúdo do hub (#hub-content).
 * Se o Relógio não estiver visível (outra aba/módulo), apenas atualiza o timer flutuante.
 */
function drawClock() {
  const mount = $('hub-content');
  if (!mount || !isClockModuleOpen()) {
    updateFloatingTimer();
    return;
  }

  const sub =
    state.focus.subtab === 'timer' || state.focus.subtab === 'stopwatch'
      ? state.focus.subtab
      : 'focus';

  mount.innerHTML = `
    <div class="clock-module">
      ${renderClockSidebar()}
      ${sub === 'timer' ? renderTimersView() : sub === 'stopwatch' ? renderStopwatchView() : renderFocusView()}
    </div>
  `;

  bindClockViewEvents();
  updateFloatingTimer();
}

function adjustSessionMinutes(delta) {
  const next = Math.max(
    MIN_SESSION_MIN,
    Math.min(MAX_SESSION_MIN, state.focus.sessionMin + delta)
  );
  if (next === state.focus.sessionMin) return;
  state.focus.sessionMin = next;
  persistAndSyncFocus();
  refreshSetupDOM();
}

function openGoalModal() {
  const dlg = $('gdlg');
  if (!dlg) return;
  const k = keyOf(todayN());
  $('ggoal').value = state.focus.dailyGoalMin;
  $('gtoday').value = state.focus.history[k] || 0;
  $('gerr').textContent = '';
  dlg.showModal();
  $('ggoal').focus();
}

function saveGoalModal() {
  const goal = Math.round(+$('ggoal').value);
  const todayVal = Math.round(+$('gtoday').value || 0);
  if (!(goal >= 15 && goal <= 960)) {
    $('gerr').textContent = 'Defina uma meta diária entre 15 e 960 minutos (16h).';
    return;
  }
  if (todayVal < 0 || todayVal > 1440) {
    $('gerr').textContent = 'O tempo concluído hoje deve estar entre 0 e 1440 minutos.';
    return;
  }
  const kGoal = keyOf(todayN());
  state.focus.history = state.focus.history || {};
  const wasReached = (state.focus.history[kGoal] || 0) >= (state.focus.dailyGoalMin || 240);
  state.focus.dailyGoalMin = goal;
  const k = kGoal;
  state.focus.history[k] = todayVal;
  congratsPending = !wasReached && todayVal >= goal;
  persistAndSyncFocus();
  $('gdlg').close();
  drawClock();
}

function openClockConfigModal() {
  const dlg = $('cdlg');
  if (!dlg) return;
  $('cblock').value = String(state.focus.blockMin || 60);
  $('cbreak').value = String(state.focus.breakMin || 5);
  $('csound').value = resolveAlarmId(state.focus); // rascunho: só vale ao clicar em Salvar
  setNotifyStatus('', '');
  dlg.showModal();
}

function saveClockConfigModal() {
  stopAlarmSound();
  state.focus.blockMin = Math.max(15, Math.min(120, +$('cblock').value || 60));
  state.focus.breakMin = Math.max(1, Math.min(60, +$('cbreak').value || 5));
  const chosenSound = $('csound').value || 'chime';
  state.focus.soundType = chosenSound;
  state.focus.sound = chosenSound !== 'off';
  persistAndSyncFocus();
  $('cdlg').close();
  drawClock();
}

function setNotifyStatus(text, kind) {
  const el = $('cnotify-status');
  if (!el) return;
  el.textContent = text;
  el.className = 'notify-status' + (kind ? ' ' + kind : '');
}

/** Ouve a prévia do som escolhido no seletor (sem aplicar). */
function previewSelectedAlarm() {
  const id = $('csound').value;
  if (id === 'off') {
    stopAlarmSound();
    setNotifyStatus('“Silencioso” selecionado: nenhum som será tocado ao fim de cada etapa.', '');
    return;
  }
  const played = playAlarmSound(id);
  if (!played) setNotifyStatus('Não foi possível reproduzir áudio neste dispositivo.', 'bad');
}

/** Envia uma notificação de teste e mostra se o sistema a aceitou. */
async function testNotification() {
  setNotifyStatus('Enviando…', '');
  const r = await sendWindowsNotification(
    '🔔 Rabitu — teste de notificação',
    'Se você está vendo isto, as notificações das sessões de foco estão funcionando!'
  );
  if (r.ok) {
    setNotifyStatus(
      r.channel === 'native'
        ? 'Enviada ao Windows. Se não apareceu, verifique o modo “Não incomodar” / Assistência de foco.'
        : 'Enviada pelo navegador.',
      'ok'
    );
  } else {
    setNotifyStatus(`Não foi possível notificar (${r.error || r.channel}).`, 'bad');
  }
}

/* --- Modal de Criar / Editar Temporizador (#tdlg) --- */

function openTimerModal(timerId = null) {
  const dlg = $('tdlg');
  if (!dlg) return;
  const timers = ensureTimersArray();
  const existing = timerId ? timers.find((t) => t.id === timerId) : null;
  editingTimerId = existing ? existing.id : null;

  $('ttitle').textContent = existing ? 'Editar temporizador' : 'Novo temporizador';
  $('tname').value = existing ? existing.name : '';
  const hms = splitTimerDurationHMS(existing ? existing.durationSec : 1800);
  $('thours').value = String(hms.hours);
  $('tmins').value = String(hms.minutes);
  $('tsecs').value = String(hms.seconds);
  $('terr').textContent = '';
  $('tdel').style.display = existing ? '' : 'none';
  dlg.showModal();
  $('tname').focus();
}

function saveTimerModal() {
  const dlg = $('tdlg');
  if (!dlg) return;
  const durSec = calcTimerDurationSec($('thours').value, $('tmins').value, $('tsecs').value);
  if (durSec <= 0) {
    $('terr').textContent = 'Defina um tempo maior que zero (ex.: 15 minutos).';
    return;
  }

  const rawName = $('tname').value.trim();
  const fallbackName = formatTimerHMS(durSec);
  const name = (rawName || fallbackName).slice(0, 40);
  const timers = ensureTimersArray();

  if (editingTimerId) {
    const t = timers.find((x) => x.id === editingTimerId);
    if (t) {
      t.name = name;
      if (t.durationSec !== durSec) {
        t.durationSec = durSec;
        timerRuntime.delete(t.id);
      }
    }
  } else {
    timers.push({
      id: 't-' + uid(),
      name,
      durationSec: durSec,
    });
  }

  editingTimerId = null;
  ensureTickLoop();
  persistRuntime(true);
  persistAndSyncFocus();
  dlg.close();
  drawClock();
}

function deleteTimerFromModal() {
  if (!editingTimerId) return;
  const timers = ensureTimersArray();
  const idx = timers.findIndex((t) => t.id === editingTimerId);
  if (idx >= 0) timers.splice(idx, 1);
  timerRuntime.delete(editingTimerId);
  if (expandedTimerId === editingTimerId) expandedTimerId = null;
  editingTimerId = null;
  ensureTickLoop();
  persistRuntime(true);
  persistAndSyncFocus();
  $('tdlg').close();
  drawClock();
}

function bindClockViewEvents() {
  // Painel lateral de navegação (Sessões de concentração <-> Temporizador <-> Cronômetro)
  const navFocus = $('clk-nav-focus');
  const navTimer = $('clk-nav-timer');
  const navSw = $('clk-nav-stopwatch');
  if (navFocus) navFocus.onclick = () => switchClockSubtab('focus');
  if (navTimer) navTimer.onclick = () => switchClockSubtab('timer');
  if (navSw) navSw.onclick = () => switchClockSubtab('stopwatch');

  // Eventos da sub-aba Cronômetro
  const swToggle = $('sw-toggle-btn');
  const swLap = $('sw-lap-btn');
  const swReset = $('sw-reset-btn');
  if (swToggle) swToggle.onclick = toggleStopwatch;
  if (swLap) swLap.onclick = lapStopwatch;
  if (swReset) swReset.onclick = resetStopwatch;

  // Eventos da aba Sessões de concentração
  const incBtn = $('clk-inc');
  const decBtn = $('clk-dec');
  const skipChk = $('clk-skip-chk');
  const alarmBtn = $('clk-alarm-btn');
  const startBtn = $('clk-start-btn');
  const pauseBtn = $('clk-pause-btn');
  const skipStepBtn = $('clk-skip-step-btn');
  const stopBtn = $('clk-stop-btn');
  const editGoalBtn = $('clk-edit-goal');
  const cfgBtn = $('clk-cfg-btn');

  if (incBtn) incBtn.onclick = () => adjustSessionMinutes(SESSION_STEP_MIN);
  if (decBtn) decBtn.onclick = () => adjustSessionMinutes(-SESSION_STEP_MIN);
  if (skipChk) {
    skipChk.onchange = () => {
      state.focus.skipBreaks = skipChk.checked;
      persistAndSyncFocus();
      refreshSetupDOM();
    };
  }
  const linkSelect = $('clk-link-select');
  if (linkSelect) {
    linkSelect.onchange = () => {
      const v = linkSelect.value;
      if (!v) {
        state.focus.linkedTarget = null;
      } else {
        const sep = v.indexOf(':');
        const type = v.slice(0, sep);
        const id = v.slice(sep + 1);
        state.focus.linkedTarget = (type === 'habit' || type === 'bank') && id ? { type, id } : null;
      }
      persistAndSyncFocus();
    };
  }
  if (alarmBtn) alarmBtn.onclick = openClockConfigModal;
  if (startBtn) startBtn.onclick = startFocusSession;
  if (pauseBtn) pauseBtn.onclick = togglePauseSession;
  if (skipStepBtn) skipStepBtn.onclick = () => advanceSessionStep();
  if (stopBtn) stopBtn.onclick = () => stopFocusSession(true);
  if (editGoalBtn) editGoalBtn.onclick = openGoalModal;
  if (cfgBtn) cfgBtn.onclick = openClockConfigModal;
  const hideTimeBtn = $('clk-hide-time-btn');
  if (hideTimeBtn) {
    hideTimeBtn.onclick = () => {
      state.focus.hideTime = !state.focus.hideTime;
      saveFocus();
      drawClock();
    };
  }

  // Eventos da aba Temporizador
  const timerAlarmBtn = $('clk-timer-alarm-btn');
  const addTimerBtn = $('clk-add-timer-btn');
  const fabAddTimer = $('clk-fab-add-timer');
  const timersGrid = $('clk-timers-grid');

  if (timerAlarmBtn) timerAlarmBtn.onclick = openClockConfigModal;
  if (addTimerBtn) addTimerBtn.onclick = () => openTimerModal(null);
  if (fabAddTimer) fabAddTimer.onclick = () => openTimerModal(null);

  if (timersGrid) {
    timersGrid.onclick = (e) => {
      const playBtn = e.target.closest('[data-play-timer]');
      if (playBtn) {
        toggleTimer(playBtn.dataset.playTimer);
        return;
      }
      const resetBtn = e.target.closest('[data-reset-timer]');
      if (resetBtn) {
        resetTimer(resetBtn.dataset.resetTimer);
        return;
      }
      const expandBtn = e.target.closest('[data-expand-timer]');
      if (expandBtn) {
        const id = expandBtn.dataset.expandTimer;
        expandedTimerId = expandedTimerId === id ? null : id;
        drawClock();
        return;
      }
      const editBtn = e.target.closest('[data-edit-timer]');
      if (editBtn) {
        openTimerModal(editBtn.dataset.editTimer);
      }
    };
  }
}

/* ==========================================================================
   5. TIMER FLUTUANTE ARRASTÁVEL (visível em qualquer aba enquanto ativo)
   ========================================================================== */

const FLOAT_POS_KEY = 'habit-tracker.float-pos.v1';

/**
 * Mantém a posição (x, y) do timer flutuante sempre dentro da área visível da janela.
 * @param {number} x
 * @param {number} y
 * @param {number} elW
 * @param {number} elH
 * @param {number} winW
 * @param {number} winH
 * @param {number} [margin=8]
 * @returns {{x: number, y: number}}
 */
function clampFloatPosition(x, y, elW, elH, winW, winH, margin = 8) {
  const m = Math.max(0, +margin || 0);
  const maxX = Math.max(m, winW - Math.max(0, elW) - m);
  const maxY = Math.max(m, winH - Math.max(0, elH) - m);
  return {
    x: Math.round(Math.max(m, Math.min(maxX, +x || 0))),
    y: Math.round(Math.max(m, Math.min(maxY, +y || 0))),
  };
}

let floatSig = '';
let floatPos = null;
let floatDrag = null;
let floatDragJustEndedAt = 0;

function loadFloatPos() {
  if (floatPos) return floatPos;
  try {
    const raw = JSON.parse(localStorage.getItem(FLOAT_POS_KEY));
    if (raw && Number.isFinite(+raw.x) && Number.isFinite(+raw.y)) {
      floatPos = { x: +raw.x, y: +raw.y };
    }
  } catch (_) {}
  return floatPos;
}

function saveFloatPos(pos) {
  floatPos = pos;
  try {
    if (pos) localStorage.setItem(FLOAT_POS_KEY, JSON.stringify(pos));
    else localStorage.removeItem(FLOAT_POS_KEY);
  } catch (_) {}
}

function applyFloatPosition(el) {
  if (!el || el.hidden) return;
  const pos = loadFloatPos();
  if (!pos) return;
  const r = el.getBoundingClientRect();
  const clamped = clampFloatPosition(
    pos.x,
    pos.y,
    r.width || 240,
    r.height || 64,
    window.innerWidth,
    window.innerHeight
  );
  el.style.left = clamped.x + 'px';
  el.style.top = clamped.y + 'px';
  el.style.right = 'auto';
  el.style.bottom = 'auto';
}

function setupFloatDrag(el) {
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (e.target.closest('[data-ft-toggle]')) return;
    const r = el.getBoundingClientRect();
    floatDrag = {
      el,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origX: r.left,
      origY: r.top,
      w: r.width,
      h: r.height,
      moved: false,
    };
    try {
      el.setPointerCapture(e.pointerId);
    } catch (_) {}
  });

  el.addEventListener('pointermove', (e) => {
    if (!floatDrag || floatDrag.el !== el) return;
    const dx = e.clientX - floatDrag.startX;
    const dy = e.clientY - floatDrag.startY;
    if (!floatDrag.moved && Math.hypot(dx, dy) < 5) return;
    floatDrag.moved = true;
    el.classList.add('is-dragging');
    const clamped = clampFloatPosition(
      floatDrag.origX + dx,
      floatDrag.origY + dy,
      floatDrag.w,
      floatDrag.h,
      window.innerWidth,
      window.innerHeight
    );
    el.style.left = clamped.x + 'px';
    el.style.top = clamped.y + 'px';
    el.style.right = 'auto';
    el.style.bottom = 'auto';
    floatDrag.last = clamped;
  });

  const endFloatDrag = () => {
    if (!floatDrag || floatDrag.el !== el) return;
    const wasMoved = floatDrag.moved;
    const finalPos = floatDrag.last;
    try {
      el.releasePointerCapture(floatDrag.pointerId);
    } catch (_) {}
    el.classList.remove('is-dragging');
    floatDrag = null;
    if (wasMoved && finalPos) {
      floatDragJustEndedAt = Date.now();
      saveFloatPos(finalPos);
    }
  };

  el.addEventListener('pointerup', endFloatDrag);
  el.addEventListener('pointercancel', endFloatDrag);
  window.addEventListener('resize', () => applyFloatPosition(el));
}

function collectFloatItems() {
  const clockOpen = isClockModuleOpen();
  const sub =
    state.focus.subtab === 'timer' || state.focus.subtab === 'stopwatch'
      ? state.focus.subtab
      : 'focus';
  const items = [];

  // Na própria aba Relógio o tempo já aparece grande na tela; o flutuante evita a duplicação.
  if (activeSession && !(clockOpen && sub === 'focus')) {
    const step = activeSession.plan.steps[activeSession.stepIdx];
    if (step) {
      const remaining = Math.max(0, step.minutes * 60 - getPhaseElapsedSec());
      items.push({
        key: 'session',
        kind: 'focus',
        label: step.label,
        text: state.focus.hideTime ? '••:••' : formatCountdown(remaining),
        paused: !!activeSession.paused,
        isBreak: step.type === 'break',
      });
    }
  }
  if (!(clockOpen && sub === 'timer')) {
    ensureTimersArray().forEach((t) => {
      const rt = timerRuntime.get(t.id);
      if (rt && rt.running) {
        items.push({
          key: 't:' + t.id,
          kind: 'timer',
          label: t.name,
          text: formatTimerHMS(getTimerRemainingSec(t)),
          paused: false,
          isBreak: false,
        });
      }
    });
  }
  if (stopwatch.running && !(clockOpen && sub === 'stopwatch')) {
    items.push({
      key: 'stopwatch',
      kind: 'stopwatch',
      label: 'Cronômetro',
      text: formatStopwatch(getStopwatchElapsedMs()).main,
      paused: false,
      isBreak: false,
    });
  }
  return items;
}

/**
 * Mostra/atualiza/esconde o timer flutuante (#float-timer). Barato o bastante para rodar a cada tick:
 * só recria o HTML quando a estrutura muda; do contrário apenas troca o texto dos dígitos.
 */
function updateFloatingTimer() {
  if (typeof document === 'undefined' || !document.body) return;
  let el = document.getElementById('float-timer');
  const items = collectFloatItems();

  if (!items.length) {
    if (el) el.hidden = true;
    floatSig = '';
    return;
  }

  if (!el) {
    el = document.createElement('div');
    el.id = 'float-timer';
    el.className = 'float-timer';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'off');
    el.onclick = (e) => {
      if (Date.now() - floatDragJustEndedAt < 200) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      const tog = e.target.closest('[data-ft-toggle]');
      if (tog) {
        e.stopPropagation();
        const key = tog.dataset.ftToggle;
        if (key === 'session') togglePauseSession();
        else if (key === 'stopwatch') toggleStopwatch();
        else toggleTimer(key.slice(2));
        return;
      }
      const item = e.target.closest('[data-ft-open]');
      if (item) {
        const k = item.dataset.ftOpen;
        state.focus.subtab = k === 'timer' || k === 'stopwatch' ? k : 'focus';
        saveFocus();
        // Garante que o módulo Relógio esteja ativo no hub (mesmo que tenha sido removido da barra).
        if (!state.hub.enabled.includes('clock')) state.hub.enabled.unshift('clock');
        state.hub.active = 'clock';
        saveHub();
        const tab = $('tC');
        if (tab) tab.click();
      }
    };
    setupFloatDrag(el);
    document.body.appendChild(el);
    floatSig = '';
  }
  el.hidden = false;

  const sig = items.map((i) => `${i.key}|${i.label}|${i.paused}|${i.isBreak}`).join(';');
  if (sig !== floatSig) {
    floatSig = sig;
    el.innerHTML = items
      .map(
        (i) => `
      <div class="ft-item ${i.kind === 'timer' ? 'is-timer' : i.isBreak ? 'is-break' : 'is-focus'} ${i.paused ? 'is-paused' : ''}" data-ft-open="${i.kind}" title="Arraste para mover ou clique para abrir o Relógio">
        <span class="ft-grip" aria-hidden="true">⋮⋮</span>
        <span class="ft-pulse" aria-hidden="true"></span>
        <div class="ft-info">
          <small>${esc(i.label)}${i.paused ? ' · pausado' : ''}</small>
          <strong class="ft-digits" data-ft-digits="${esc(i.key)}">${esc(i.text)}</strong>
        </div>
        <button type="button" class="ft-btn" data-ft-toggle="${esc(i.key)}" aria-label="${i.paused ? 'Continuar' : 'Pausar'}" title="${i.paused ? 'Continuar' : 'Pausar'}">${i.paused ? '▶' : '⏸'}</button>
      </div>`
      )
      .join('');
    applyFloatPosition(el);
  }

  el.querySelectorAll('[data-ft-digits]').forEach((node) => {
    const it = items.find((x) => x.key === node.dataset.ftDigits);
    if (it && node.textContent !== it.text) node.textContent = it.text;
  });
}

/**
 * Inicializa os modais e listeners da Aba Relógio.
 */
function initClockTab() {
  // Restaura sessão/temporizadores que estavam em andamento quando o app foi fechado.
  restoreRuntime();
  const saveNow = () => persistRuntime(true);
  window.addEventListener('beforeunload', saveNow);
  window.addEventListener('pagehide', saveNow);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') saveNow();
  });

  const gdlg = $('gdlg');
  if (gdlg) {
    $('gok').onclick = saveGoalModal;
    $('gcancel').onclick = () => gdlg.close();
    ['ggoal', 'gtoday'].forEach((id) => {
      const el = $(id);
      if (el) {
        el.onkeydown = (e) => {
          if (e.key === 'Enter') saveGoalModal();
        };
      }
    });
  }

  const cdlg = $('cdlg');
  if (cdlg) {
    $('cok').onclick = saveClockConfigModal;
    $('ccancel').onclick = () => {
      stopAlarmSound();
      cdlg.close();
    };
    ['cblock', 'cbreak'].forEach((id) => {
      const el = $(id);
      if (el) {
        el.onkeydown = (e) => {
          if (e.key === 'Enter') saveClockConfigModal();
        };
      }
    });
    $('csound-test').onclick = previewSelectedAlarm;
    // Ao trocar a opção, já toca a prévia (ainda sem aplicar).
    $('csound').onchange = previewSelectedAlarm;
    const nbtn = $('cnotify-test');
    if (nbtn) nbtn.onclick = testNotification;
  }

  const tdlg = $('tdlg');
  if (tdlg) {
    $('tok').onclick = saveTimerModal;
    $('tcancel').onclick = () => tdlg.close();
    $('tdel').onclick = deleteTimerFromModal;
    ['tname', 'thours', 'tmins', 'tsecs'].forEach((id) => {
      const el = $(id);
      if (el) {
        el.onkeydown = (e) => {
          if (e.key === 'Enter') saveTimerModal();
        };
      }
    });
    const presets = $('tpresets');
    if (presets) {
      presets.onclick = (e) => {
        const btn = e.target.closest('[data-sec]');
        if (!btn) return;
        const hms = splitTimerDurationHMS(+btn.dataset.sec);
        $('thours').value = String(hms.hours);
        $('tmins').value = String(hms.minutes);
        $('tsecs').value = String(hms.seconds);
        if (!$('tname').value.trim()) {
          $('tname').value = btn.textContent.trim();
        }
      };
    }
  }
}


/* === js/tabs/habits.js === */
/**
 * @fileoverview Módulo da Aba 1: Hábitos.
 * Responsável pela grade semanal, navegação no calendário, marcação de dias (✓ / ✕),
 * arrastar para reordenar (drag-and-drop), modal de criação/edição, diagrama de pontos mensal
 * e detalhes da ofensiva (🔥).
 */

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
function goToday() {
  const d = new Date();
  state.view.y = d.getFullYear();
  state.view.m = d.getMonth();
  state.view.w = Math.floor(
    (dow(mStart(state.view.y, state.view.m)) + d.getDate() - 1) / 7
  );
  renderHabits();
}

function shiftMonth(k) {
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

function shiftWeek(k) {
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
function runAutoCloseBlankDays(force = false) {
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
function completeHabitFromFocus(habitId, todayInt = todayN()) {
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
function renderHabits() {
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

function initHabitsTab() {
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


/* === js/tabs/modules.js === */
/**
 * @fileoverview Módulos extras do hub "Rabitures": Dias sem (hábitos evitados), Metas financeiras,
 * Anotações, Metas do ano e Tarefas/Lembretes.
 *
 * Cada módulo é um objeto { id, name, desc, icon, mount(root, ctx) } e guarda seus dados em
 * `state.hub.data[id]` (localStorage; pronto para sincronizar com a nuvem no futuro).
 * As regras de negócio ficam em funções puras exportadas (testáveis no health check).
 */

/* ==========================================================================
   1. FUNÇÕES PURAS
   ========================================================================== */

/** Marcos (em dias) comemorados no contador de dias sem um hábito. */
const QUIT_MILESTONES = [1, 3, 7, 14, 21, 30, 60, 90, 120, 180, 270, 365, 500, 730, 1000, 1500, 2000];

/**
 * Estatísticas de um contador de "dias sem".
 * @param {{start: string, best?: number}} item
 * @param {number} [today]
 */
function calcQuitStats(item, today = todayN()) {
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
function calcGoalProgress(goal, today = todayN()) {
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
function calcYearSummary(goals, year) {
  const list = (Array.isArray(goals) ? goals : []).filter((g) => g && +g.year === +year);
  const total = list.length;
  const done = list.filter((g) => (+g.progress || 0) >= 100).length;
  const avg = total ? Math.round(list.reduce((a, g) => a + Math.min(100, Math.max(0, +g.progress || 0)), 0) / total) : 0;
  return { total, done, avg, pct: total ? Math.round((done / total) * 100) : 0 };
}

/** Catálogo de modelos/categorias disponíveis na janela flutuante de criação de metas. */
const GOAL_TEMPLATES = [
  { id: 'finance',  label: 'Meta financeira',       icon: '💰', mode: 'finance',  unit: 'R$',      color: '#13b67f', placeholder: 'Ex.: Reserva de emergência, Viagem' },
  { id: 'books',    label: 'Livros & leitura',      icon: '📚', mode: 'count',    unit: 'livros',  color: '#7c3aed', placeholder: 'Ex.: Ler 12 livros no ano' },
  { id: 'career',   label: 'Objetivo profissional', icon: '💼', mode: 'progress', unit: '%',       color: '#0284c7', placeholder: 'Ex.: Certificação, Promoção, Portfólio' },
  { id: 'personal', label: 'Objetivo pessoal',      icon: '🌱', mode: 'progress', unit: '%',       color: '#0a4e3c', placeholder: 'Ex.: Aprender inglês, Meditar todo mês' },
  { id: 'health',   label: 'Saúde & fitness',       icon: '🏋️', mode: 'count',    unit: 'treinos', color: '#f59e0b', placeholder: 'Ex.: 150 treinos no ano, Correr 200 km' },
  { id: 'custom',   label: 'Personalizada',         icon: '✨', mode: 'count',    unit: 'itens',   color: '#ec4899', placeholder: 'Ex.: Assistir 20 aulas, Concluir 5 projetos' },
];

/**
 * Migra metas antigas de `finance` e `year` para o módulo unificado `goals` sem duplicar nem apagar dados.
 * @param {Record<string, any>} hubData
 * @returns {Array} Lista unificada em `hubData.goals`
 */
function migrateLegacyGoals(hubData) {
  if (!hubData || typeof hubData !== 'object') return [];
  if (!Array.isArray(hubData.goals)) hubData.goals = [];
  const existing = new Set(hubData.goals.map((g) => g && g.id));
  const curYear = new Date().getFullYear();

  if (Array.isArray(hubData.finance)) {
    for (const f of hubData.finance) {
      if (!f || !f.id || existing.has(f.id)) continue;
      hubData.goals.push({
        id: f.id,
        category: 'finance',
        mode: 'finance',
        icon: '💰',
        color: '#13b67f',
        name: f.name || 'Meta financeira',
        target: +f.target || 0,
        saved: +f.saved || 0,
        deadline: f.deadline || '',
        year: f.deadline ? Number(String(f.deadline).slice(0, 4)) || curYear : curYear,
        log: Array.isArray(f.log) ? f.log : [],
      });
      existing.add(f.id);
    }
  }
  if (Array.isArray(hubData.year)) {
    for (const y of hubData.year) {
      if (!y || !y.id || existing.has(y.id)) continue;
      hubData.goals.push({
        id: y.id,
        category: 'personal',
        mode: 'progress',
        icon: '🎯',
        color: '#0a4e3c',
        name: y.text || 'Meta do ano',
        progress: Math.min(100, Math.max(0, Math.round(+y.progress || 0))),
        year: +y.year || curYear,
        deadline: '',
      });
      existing.add(y.id);
    }
  }
  return hubData.goals;
}

/**
 * Calcula progresso unificado para qualquer tipo de meta ('finance' | 'count' | 'progress').
 * @param {object} goal
 * @param {number} [today]
 */
function calcUnifiedGoalStats(goal, today = todayN()) {
  if (!goal) return { pct: 0, done: false, current: 0, target: 100, remaining: 100, perMonth: 0, daysLeft: null, overdue: false };
  if (goal.mode === 'finance') {
    const p = calcGoalProgress(goal, today);
    return { ...p, current: p.saved };
  }
  if (goal.mode === 'count') {
    const target = Math.max(1, Math.round(+goal.target || 1));
    const current = Math.max(0, Math.round(+goal.current || 0));
    const remaining = Math.max(0, target - current);
    const pct = Math.min(100, Math.round((current / target) * 100));
    const done = current >= target;
    const deadlineN = goal.deadline ? parseKey(goal.deadline) : NaN;
    const hasDl = Number.isFinite(deadlineN);
    const daysLeft = hasDl ? deadlineN - today : null;
    return { pct, done, current, target, remaining, perMonth: 0, daysLeft, overdue: hasDl && daysLeft < 0 && !done };
  }
  const pct = Math.min(100, Math.max(0, Math.round(+goal.progress || 0)));
  const done = pct >= 100;
  const deadlineN = goal.deadline ? parseKey(goal.deadline) : NaN;
  const hasDl = Number.isFinite(deadlineN);
  const daysLeft = hasDl ? deadlineN - today : null;
  return { pct, done, current: pct, target: 100, remaining: 100 - pct, perMonth: 0, daysLeft, overdue: hasDl && daysLeft < 0 && !done };
}

/**
 * Calcula o resumo agregado das metas unificadas (com filtro opcional de categoria e ano).
 * @param {Array} goals
 * @param {{category?: string, year?: number|string}} [filters]
 * @param {number} [today]
 */
function calcUnifiedGoalsSummary(goals, filters = {}, today = todayN()) {
  const cat = filters.category || 'all';
  const yr = filters.year && filters.year !== 'all' ? Number(filters.year) : null;
  const list = (Array.isArray(goals) ? goals : []).filter((g) => {
    if (!g) return false;
    if (cat !== 'all' && g.category !== cat) return false;
    if (yr && +g.year !== yr) return false;
    return true;
  });
  let done = 0;
  let sumPct = 0;
  let financeSaved = 0;
  let financeTarget = 0;
  for (const g of list) {
    const s = calcUnifiedGoalStats(g, today);
    if (s.done) done++;
    sumPct += s.pct;
    if (g.mode === 'finance') {
      financeTarget += Math.max(0, +g.target || 0);
      financeSaved += Math.min(Math.max(0, +g.saved || 0), Math.max(0, +g.target || 0));
    }
  }
  return {
    filtered: list,
    total: list.length,
    done,
    avgPct: list.length ? Math.round(sumPct / list.length) : 0,
    financeSaved,
    financeTarget,
  };
}

/**
 * Lembretes (tarefas com data + hora) que já venceram e ainda não foram avisados.
 * @param {Array<{done?: boolean, due?: string, time?: string, notified?: boolean}>} todos
 * @param {Date} [now]
 */
function findDueReminders(todos, now = new Date()) {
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
function normalizeHubState(hub, validIds) {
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
function setModulesRerenderHook(fn) {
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
   4. MÓDULO UNIFICADO: METAS (Financeiras, Livros, Profissional, Pessoal, Saúde, Personalizadas)
   ========================================================================== */

let goalsCatFilter = 'all';
let goalsYearFilter = 'all';
let goalsModalRerender = null;
let goalsModalTemplateId = 'finance';

function updateGoalModalFields() {
  const tpl = GOAL_TEMPLATES.find((t) => t.id === goalsModalTemplateId) || GOAL_TEMPLATES[0];
  const isCustom = tpl.id === 'custom';
  const modeWrap = $('mg-mode-wrap');
  const modeSel = $('mg-mode');
  if (modeWrap) modeWrap.style.display = isCustom ? '' : 'none';
  const activeMode = isCustom && modeSel ? modeSel.value : tpl.mode;

  const finBox = $('mg-fin-fields');
  const cntBox = $('mg-cnt-fields');
  if (finBox) finBox.style.display = activeMode === 'finance' ? '' : 'none';
  if (cntBox) cntBox.style.display = activeMode === 'count' ? '' : 'none';

  const nameInp = $('mg-name');
  if (nameInp) nameInp.placeholder = tpl.placeholder;

  const unitInp = $('mg-unit');
  if (unitInp && !isCustom) unitInp.value = tpl.unit;

  const iconInp = $('mg-icon');
  if (iconInp && !isCustom) iconInp.value = tpl.icon;

  const typesEl = $('mg-types');
  if (typesEl) {
    typesEl.querySelectorAll('[data-tpl]').forEach((btn) => {
      const on = btn.dataset.tpl === tpl.id;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-checked', String(on));
    });
  }
}

function openNewGoalModal(rerenderCb) {
  const dlg = $('mgoal-dlg');
  if (!dlg) return;
  goalsModalRerender = rerenderCb;
  goalsModalTemplateId = goalsCatFilter !== 'all' ? goalsCatFilter : 'finance';

  const typesEl = $('mg-types');
  if (typesEl) {
    typesEl.innerHTML = GOAL_TEMPLATES.map(
      (t) => `<button type="button" role="radio" class="mg-type-card ${t.id === goalsModalTemplateId ? 'active' : ''}" data-tpl="${esc(t.id)}">
        <span class="mg-type-ico">${t.icon}</span>
        <strong>${esc(t.label)}</strong>
      </button>`
    ).join('');
    typesEl.onclick = (e) => {
      const b = e.target.closest('[data-tpl]');
      if (!b) return;
      goalsModalTemplateId = b.dataset.tpl;
      const tpl = GOAL_TEMPLATES.find((t) => t.id === goalsModalTemplateId) || GOAL_TEMPLATES[0];
      if ($('mg-mode')) $('mg-mode').value = tpl.mode;
      if ($('mg-unit')) $('mg-unit').value = tpl.unit;
      if ($('mg-icon')) $('mg-icon').value = tpl.icon;
      updateGoalModalFields();
    };
  }

  $('mg-name').value = '';
  $('mg-target-fin').value = '';
  $('mg-saved-fin').value = '';
  $('mg-target-cnt').value = goalsModalTemplateId === 'books' ? '12' : '10';
  $('mg-year').value = String(goalsYearFilter !== 'all' ? goalsYearFilter : new Date().getFullYear());
  $('mg-deadline').value = '';
  $('mgerr').textContent = '';

  const tpl = GOAL_TEMPLATES.find((t) => t.id === goalsModalTemplateId) || GOAL_TEMPLATES[0];
  if ($('mg-mode')) {
    $('mg-mode').value = tpl.mode;
    $('mg-mode').onchange = updateGoalModalFields;
  }
  updateGoalModalFields();

  $('mgclose').onclick = () => dlg.close();
  $('mgcancel').onclick = () => dlg.close();
  $('mgok').onclick = () => {
    const chosen = GOAL_TEMPLATES.find((t) => t.id === goalsModalTemplateId) || GOAL_TEMPLATES[0];
    const name = $('mg-name').value.trim();
    const mode = chosen.id === 'custom' ? $('mg-mode').value : chosen.mode;
    const icon = (chosen.id === 'custom' ? $('mg-icon').value.trim() : chosen.icon) || chosen.icon;
    const year = Math.max(2020, Math.min(2100, Math.round(+$('mg-year').value) || new Date().getFullYear()));
    const deadline = $('mg-deadline').value || '';

    if (!name) {
      $('mgerr').textContent = 'Dê um nome para sua meta.';
      $('mg-name').focus();
      return;
    }

    const goal = {
      id: 'g-' + uid(),
      category: chosen.id,
      mode,
      icon,
      color: chosen.color,
      name: name.slice(0, 90),
      year,
      deadline,
    };

    if (mode === 'finance') {
      const target = Math.round((+$('mg-target-fin').value || 0) * 100) / 100;
      const saved = Math.max(0, Math.round((+$('mg-saved-fin').value || 0) * 100) / 100);
      if (!(target > 0)) {
        $('mgerr').textContent = 'Informe o valor alvo em R$ (maior que zero).';
        $('mg-target-fin').focus();
        return;
      }
      goal.target = target;
      goal.saved = saved;
      goal.log = saved > 0 ? [{ k: hubTodayKey(), amount: saved }] : [];
    } else if (mode === 'count') {
      const target = Math.max(1, Math.round(+$('mg-target-cnt').value || 0));
      const unit = ($('mg-unit').value || chosen.unit || 'itens').trim().slice(0, 20);
      if (!(target > 0)) {
        $('mgerr').textContent = 'Informe uma quantidade alvo maior que zero.';
        $('mg-target-cnt').focus();
        return;
      }
      goal.target = target;
      goal.current = 0;
      goal.unit = unit;
    } else {
      goal.progress = 0;
    }

    const list = migrateLegacyGoals(state.hub.data);
    list.unshift(goal);
    saveHub();
    dlg.close();
    if (goalsModalRerender) goalsModalRerender();
  };

  dlg.showModal();
  $('mg-name').focus();
}

function mountGoals(root, ctx) {
  const list = migrateLegacyGoals(state.hub.data);
  const today = todayN();
  const curYear = new Date().getFullYear();
  const years = Array.from(new Set([curYear, ...list.map((g) => +g.year || curYear)])).sort((a, b) => b - a);
  const sum = calcUnifiedGoalsSummary(list, { category: goalsCatFilter, year: goalsYearFilter }, today);

  const catLabel = (cid) => (GOAL_TEMPLATES.find((t) => t.id === cid) || { label: 'Meta' }).label;

  const cards = sum.filtered
    .map((g) => {
      const s = calcUnifiedGoalStats(g, today);
      let dlTxt = '';
      if (g.deadline) {
        dlTxt = s.done
          ? `Prazo: ${hubDateLabel(g.deadline)}`
          : s.overdue
            ? `<span class="hub-bad">Prazo vencido (${hubDateLabel(g.deadline)})</span>`
            : `Prazo: ${hubDateLabel(g.deadline)} (${s.daysLeft}d)`;
      }

      let bodyHtml = '';
      if (g.mode === 'finance') {
        const hint =
          !s.done && s.perMonth > 0
            ? `<p class="hub-muted">Guardando <b>${hubMoney(s.perMonth)}</b>/mês você chega lá a tempo.</p>`
            : '';
        const lastMoves = (g.log || [])
          .slice(-3)
          .reverse()
          .map((m) => `<li><span>${hubDateLabel(m.k)}</span><b class="${m.amount >= 0 ? 'hub-good' : 'hub-bad'}">${m.amount >= 0 ? '+' : '−'} ${hubMoney(Math.abs(m.amount))}</b></li>`)
          .join('');
        bodyHtml = `
          <div class="fin-values"><strong>${hubMoney(s.current)}</strong><span>de ${hubMoney(s.target)} · ${s.pct}%</span></div>
          <div class="hub-progress"><i style="width:${s.pct}%"></i></div>
          <p class="hub-muted">${s.done ? 'Meta alcançada! 🎉' : `Faltam <b>${hubMoney(s.remaining)}</b>`}${dlTxt ? ' · ' + dlTxt : ''}</p>
          ${hint}
          <div class="hub-row fin-move">
            <input type="number" min="0" step="0.01" placeholder="Valor (R$)" data-f="amount" aria-label="Valor">
            <button type="button" class="hub-btn primary" data-act="deposit">Depositar</button>
            <button type="button" class="hub-btn" data-act="withdraw">Retirar</button>
          </div>
          ${lastMoves ? `<ul class="fin-log">${lastMoves}</ul>` : ''}`;
      } else if (g.mode === 'count') {
        const unit = esc(g.unit || 'itens');
        bodyHtml = `
          <div class="fin-values"><strong>${s.current} / ${s.target} <small style="font-size:14px;font-weight:600;color:var(--mute)">${unit}</small></strong><span>${s.pct}% concluído</span></div>
          <div class="hub-progress"><i style="width:${s.pct}%"></i></div>
          <p class="hub-muted">${s.done ? 'Objetivo concluído! 🎉' : `Faltam <b>${s.remaining}</b> ${unit}`}${dlTxt ? ' · ' + dlTxt : ''}</p>
          <div class="hub-row fin-move">
            <button type="button" class="hub-btn" data-act="dec">− 1</button>
            <button type="button" class="hub-btn primary" data-act="inc">+ 1 ${unit}</button>
          </div>`;
      } else {
        bodyHtml = `
          <div class="fin-values"><strong>${s.pct}%</strong><span>${s.done ? 'Concluída 🎉' : 'Em andamento'}${dlTxt ? ' · ' + dlTxt : ''}</span></div>
          <div class="hub-progress"><i style="width:${s.pct}%"></i></div>
          <div class="mg-range-row">
            <label class="mg-chk-lbl"><input type="checkbox" data-act="toggle" ${s.done ? 'checked' : ''}> Concluída</label>
            <input type="range" min="0" max="100" step="5" value="${s.pct}" data-act="range" aria-label="Progresso da meta">
          </div>`;
      }

      return `<article class="hub-card fin-card mg-card ${s.done ? 'is-done' : ''}" data-id="${esc(g.id)}">
        <header class="hub-card-head">
          <h3 title="${esc(g.name)}"><span class="mg-card-ico">${esc(g.icon || '🎯')}</span> ${esc(g.name)}</h3>
          <div class="hub-card-actions">
            <span class="mg-cat-tag">${esc(catLabel(g.category))} · ${g.year || curYear}</span>
            <button type="button" class="hub-icon-btn" data-act="del" title="Excluir" aria-label="Excluir">✕</button>
          </div>
        </header>
        ${bodyHtml}
      </article>`;
    })
    .join('');

  const catChips = [
    { id: 'all', label: 'Todas', icon: '🎯' },
    ...GOAL_TEMPLATES.map((t) => ({ id: t.id, label: t.label, icon: t.icon })),
  ]
    .map(
      (c) => `<button type="button" class="todo-tab ${goalsCatFilter === c.id ? 'active' : ''}" data-gcat="${esc(c.id)}">${c.icon} ${esc(c.label)}</button>`
    )
    .join('');

  const yearOpts =
    `<option value="all" ${goalsYearFilter === 'all' ? 'selected' : ''}>Todos os anos</option>` +
    years.map((y) => `<option value="${y}" ${String(goalsYearFilter) === String(y) ? 'selected' : ''}>${y}</option>`).join('');

  root.innerHTML = `<div class="hub-wrap">
    <div class="mg-top-bar">
      ${hubHead('Metas', 'Reúna metas financeiras, livros, objetivos profissionais e pessoais em um só lugar.')}
      <button type="button" class="hub-btn primary mg-new-btn" id="mg-open-new">＋ Nova meta</button>
    </div>

    <div class="hub-summary" id="mg-summary">
      <span>Concluídas</span><strong>${sum.done} de ${sum.total}</strong>
      <span>Progresso médio: ${sum.avgPct}%</span>
      ${sum.financeTarget > 0 ? `<span>· Financeiro: <b>${hubMoney(sum.financeSaved)}</b> / ${hubMoney(sum.financeTarget)}</span>` : ''}
      <div class="hub-progress wide"><i style="width:${sum.avgPct}%"></i></div>
    </div>

    <div class="mg-filters">
      <div class="todo-tabs" id="mg-cat-tabs">${catChips}</div>
      <select class="sel" id="mg-year-filter" aria-label="Filtrar por ano">${yearOpts}</select>
    </div>

    <div class="hub-grid" id="mg-grid">${cards || hubEmpty('Nenhuma meta cadastrada neste filtro. Clique em "＋ Nova meta" acima!')}</div>
  </div>`;

  root.querySelector('#mg-open-new').onclick = () => openNewGoalModal(ctx.rerender);
  root.querySelector('#mg-cat-tabs').onclick = (e) => {
    const b = e.target.closest('[data-gcat]');
    if (!b) return;
    goalsCatFilter = b.dataset.gcat;
    ctx.rerender();
  };
  root.querySelector('#mg-year-filter').onchange = (e) => {
    goalsYearFilter = e.target.value;
    ctx.rerender();
  };

  const grid = root.querySelector('#mg-grid');
  grid.oninput = (e) => {
    if (e.target.dataset.act !== 'range') return;
    const card = e.target.closest('[data-id]');
    const g = card ? list.find((x) => x.id === card.dataset.id) : null;
    if (!g) return;
    g.progress = +e.target.value;
    saveHub();
    card.querySelector('.fin-values strong').textContent = g.progress + '%';
    card.querySelector('.hub-progress i').style.width = g.progress + '%';
    const chk = card.querySelector('[data-act="toggle"]');
    if (chk) chk.checked = g.progress >= 100;
    card.classList.toggle('is-done', g.progress >= 100);
    const s = calcUnifiedGoalsSummary(list, { category: goalsCatFilter, year: goalsYearFilter }, today);
    const box = root.querySelector('#mg-summary');
    if (box) {
      box.querySelector('strong').textContent = `${s.done} de ${s.total}`;
      box.querySelector('span:nth-of-type(2)').textContent = `Progresso médio: ${s.avgPct}%`;
      box.querySelector('.hub-progress i').style.width = s.avgPct + '%';
    }
  };

  grid.onclick = async (e) => {
    const btn = e.target.closest('[data-act]');
    const card = e.target.closest('[data-id]');
    if (!btn || !card) return;
    const g = list.find((x) => x.id === card.dataset.id);
    if (!g) return;
    const act = btn.dataset.act;
    if (act === 'range') return;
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
    } else if (act === 'inc' || act === 'dec') {
      const cur = Math.max(0, Math.round(+g.current || 0));
      g.current = act === 'inc' ? cur + 1 : Math.max(0, cur - 1);
    } else if (act === 'toggle') {
      g.progress = btn.checked ? 100 : 0;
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
   6. MÓDULO: TAREFAS E LEMBRETES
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
function checkTodoReminders(now = new Date()) {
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
function initHubModules() {
  setTimeout(() => checkTodoReminders(), 2500);
  setInterval(() => checkTodoReminders(), 20000);
}

/* ==========================================================================
   8. REGISTRO
   ========================================================================== */

const EXTRA_MODULES = [
  {
    id: 'goals',
    name: 'Metas',
    desc: 'Crie metas financeiras, de livros lidos, objetivos profissionais, pessoais, saúde ou personalizadas.',
    icon: HUB_SVGS.year,
    mount: mountGoals,
  },
  {
    id: 'quit',
    name: 'Dias sem',
    desc: 'Contador de dias de hábitos evitados, com recorde, recaídas e marcas a comemorar.',
    icon: HUB_SVGS.quit,
    mount: mountQuit,
  },
  {
    id: 'notes',
    name: 'Anotações',
    desc: 'Bloco de notas com busca e salvamento automático.',
    icon: HUB_SVGS.notes,
    mount: mountNotes,
  },
  {
    id: 'todo',
    name: 'Tarefas e lembretes',
    desc: 'Lista de tarefas com data e hora, avisando quando chegar o momento.',
    icon: HUB_SVGS.todo,
    mount: mountTodo,
  },
];


/* === js/tabs/expenses.js === */
/**
 * @fileoverview Módulo "Controle de gastos" do hub Rabitures (inspirado no app Despezzas).
 * Permite lançar despesas e receitas, visualizar saldo do mês, gráfico de rosca/pizza interativo
 * por categoria, criar categorias personalizadas e configurar limites mensais com alerta visual.
 */

const EXP_ICON_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.21 15.89A10 10 0 1 1 8 2.83"></path><path d="M22 12A10 10 0 0 0 12 2v10z"></path></svg>';

const EXP_MONTH_NAMES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

/** Categorias padrão de despesas. */
const DEFAULT_EXPENSE_CATEGORIES = [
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
const DEFAULT_INCOME_CATEGORIES = [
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
function normalizeExpensesData(raw) {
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
function getAllExpenseCategories(customCategories = []) {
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
function calcExpenseSummary(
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
function buildDonutSegments(byCategory = [], radius = EXP_DONUT_RADIUS) {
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
const EXPENSES_MODULE = {
  id: 'expenses',
  name: 'Controle de gastos',
  desc: 'Gerencie despesas e receitas do mês com gráfico de pizza por categoria e limites mensais.',
  icon: EXP_ICON_SVG,
  mount: mountExpenses,
};


/* === js/tabs/hub.js === */
/**
 * @fileoverview Hub "Rabitures" (antiga aba Relógio): um campo de funcionalidades que o usuário
 * pode adicionar, remover, abrir ou deixar de lado. Barra lateral com os módulos ativos e um
 * catálogo para gerenciar todos eles. Os dados de cada módulo são preservados ao removê-lo.
 */

const HUB_CLOCK_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><polyline points="12 7 12 12 15.5 14"></polyline></svg>';
const HUB_GRID_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5"></rect><rect x="14" y="3" width="7" height="7" rx="1.5"></rect><rect x="3" y="14" width="7" height="7" rx="1.5"></rect><rect x="14" y="14" width="7" height="7" rx="1.5"></rect></svg>';

/** Catálogo completo de módulos disponíveis no Rabitures. */
const HUB_MODULES = [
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

const HUB_MODULE_IDS = HUB_MODULES.map((m) => m.id);

let hubDragState = null;
let hubDragJustEndedAt = 0;

/**
 * Aplica uma nova ordem aos módulos ativos, preservando apenas ids válidos e existentes.
 * @param {string[]} enabled Lista atual de módulos ativos
 * @param {string[]} orderedIds Nova ordem desejada
 * @returns {string[]}
 */
function reorderHubModules(enabled, orderedIds) {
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
function drawHub() {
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
function refreshHub() {
  if (state.hub.active === 'clock') drawClock();
}

/** Inicializa o hub (lembretes em segundo plano, drag-and-drop e redesenho de módulos). */
function initHub() {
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


/* === js/core/health.js === */
/**
 * @fileoverview Suíte Pré-definida de Testes de Qualidade e Saúde do Programa (Self-Diagnostic Suite).
 * Executa automaticamente na inicialização do aplicativo (e via terminal) para validar
 * datas, segurança XSS, cálculo de ofensivas, regras de créditos, sessões de foco, sons,
 * tempo de tooltip (1,75s) e integridade do DOM.
 */

/**
 * Executa todos os testes de saúde e qualidade do sistema.
 * @param {{checkDOM?: boolean, silent?: boolean}} [options]
 * @returns {{passed: number, failed: number, total: number, results: Array<{name: string, ok: boolean, error?: string}>}}
 */
function runHealthCheck(options = {}) {
  const checkDOM = options.checkDOM ?? typeof document !== 'undefined';
  const silent = options.silent ?? false;
  const results = [];

  function test(name, fn) {
    try {
      fn();
      results.push({ name, ok: true });
    } catch (err) {
      results.push({
        name,
        ok: false,
        error: err && err.message ? err.message : String(err),
      });
    }
  }

  function assert(condition, msg) {
    if (!condition) throw new Error(msg || 'Falha de asserção');
  }

  // 1. Motor de Datas UTC
  test('Datas UTC: conversão keyOf <-> parseKey e ano bissexto', () => {
    const sampleDay = 20742; // 2026-10-16
    const iso = keyOf(sampleDay);
    assert(iso === '2026-10-16', `Esperado 2026-10-16, obtido ${iso}`);
    assert(parseKey(iso) === sampleDay, 'parseKey deve reverter keyOf com exatidão');
    assert(fmtD(sampleDay) === '16/10/2026', 'fmtD deve formatar DD/MM/AAAA');
    assert(dim(2024, 1) === 29, 'Fevereiro de 2024 (bissexto) deve ter 29 dias');
    assert(dim(2026, 1) === 28, 'Fevereiro de 2026 deve ter 28 dias');
    assert(dow(sampleDay) >= 0 && dow(sampleDay) <= 6, 'dow deve estar entre 0 e 6');
    assert(nWeeks(2026, 9) >= 4 && nWeeks(2026, 9) <= 6, 'nWeeks válido');
  });

  // 2. Segurança XSS e Tempo de Tooltip (1,75s = 1750ms)
  test('UI Global: escape XSS e tempo de tooltip de 1,75s (1750ms)', () => {
    const dirty = `<script>alert("x"&'y')</script>`;
    const clean = esc(dirty);
    assert(!clean.includes('<') && !clean.includes('>'), 'Tags HTML devem ser escapadas');
    assert(clean.includes('&lt;script&gt;'), 'Deve conter entidades escapadas');
    assert(
      DEFAULT_TIP_DELAY === 1750,
      `Delay padrão de tooltip deve ser 1750ms (1,75s), obtido ${DEFAULT_TIP_DELAY}`
    );
  });

  // 3. Regras do Tanque de Lazer e Double-Check do Banco de Horas
  test('Banco de Horas & Tanque de Lazer: créditos e double-check de atividades', () => {
    assert(MINS === 20, '1 crédito deve equivaler a 20 minutos');
    assert(PER === 0.5, 'Cada 0,5h de estudo deve gerar 1 crédito');
    assert(HABCREDIT === 0.5, 'Cada hábito concluído deve valer 0,5 crédito');
    assert(HABMIN === 10, 'Cada hábito concluído deve somar 10 minutos de lazer');

    const dummyItem = { hours: 1.5, done: [], half: [] };
    const c1 = advanceBankSquareState(dummyItem, 2);
    assert(c1.state === 'half' && c1.hoursDelta === 0, '1º clique deve ser apenas visual (half) e somar 0h');
    assert(dummyItem.half.includes(2) && !dummyItem.done.includes(2), '1º clique deve registrar em half e não em done');

    const c2 = advanceBankSquareState(dummyItem, 2);
    assert(c2.state === 'done' && c2.hoursDelta === 1.5, '2º clique (double-check) deve confirmar e somar 1.5h');
    assert(!dummyItem.half.includes(2) && dummyItem.done.includes(2), '2º clique deve mover de half para done');

    const c3 = advanceBankSquareState(dummyItem, 2);
    assert(c3.state === 'empty' && c3.hoursDelta === -1.5, '3º clique deve desmarcar e estornar -1.5h');
    assert(!dummyItem.half.includes(2) && !dummyItem.done.includes(2), '3º clique deve limpar half e done');
  });

  // 4. Cálculo de Ofensivas (Streaks) de Hábitos
  test('Hábitos: cálculo de ofensiva atual e recorde (stats)', () => {
    const t = 20000;
    const h = {
      dates: [keyOf(t - 5), keyOf(t - 4), keyOf(t - 3), keyOf(t - 1)],
    };
    const st = stats(h);
    assert(st.best === 3, `Melhor ofensiva esperada 3, obtida ${st.best}`);
    assert(st.total === 4, `Total esperado 4, obtido ${st.total}`);
  });

  // 5. Relógio de Foco: Cálculo de Intervalos, Plano de Sessão e Sons de Alarme
  test('Relógio de Foco: intervalos, plano de 180 min e catálogo de sons', () => {
    assert(
      calcFocusIntervals(180, false, 60) === 2,
      '180 min com blocos de 60 min deve ter 2 intervalos'
    );
    assert(
      calcFocusIntervals(180, true, 60) === 0,
      'Com "Pular pausas" marcado deve ter 0 intervalos'
    );
    assert(
      calcFocusIntervals(45, false, 60) === 0,
      'Sessão menor ou igual ao bloco deve ter 0 intervalos'
    );

    const plan = buildSessionPlan(180, false, 60, 5);
    assert(plan.breakCount === 2, 'Plano de 180 min deve conter 2 pausas');
    assert(plan.steps.length === 5, 'Plano deve ter 3 blocos de foco + 2 pausas = 5 etapas');
    const sumFocus = plan.steps
      .filter((s) => s.type === 'focus')
      .reduce((acc, s) => acc + s.minutes, 0);
    assert(sumFocus === 180, `Soma dos blocos de foco deve ser 180, obtido ${sumFocus}`);
    assert(plan.steps[1].type === 'break' && plan.steps[1].minutes === 5, 'Pausa deve ter 5 min');
    assert(
      Array.isArray(ALARM_SOUNDS) && ALARM_SOUNDS.length >= 6,
      'Catálogo de sons deve ter ao menos 6 opções'
    );
  });

  // 6. Relógio de Foco: Andamento Diário, Parabéns da Meta e Sequência
  test('Relógio de Foco: andamento diário, meta batida (goalReached) e sequência', () => {
    const fakeToday = 20742;
    const hist = {
      [keyOf(fakeToday - 3)]: 240,
      [keyOf(fakeToday - 2)]: 250,
      [keyOf(fakeToday - 1)]: 240,
      [keyOf(fakeToday)]: 53,
    };
    const st = calcDailyFocusStats(hist, 240, fakeToday);
    assert(st.todayMin === 53, `Hoje esperado 53 min, obtido ${st.todayMin}`);
    assert(st.yesterdayMin === 240, `Ontem esperado 240 min, obtido ${st.yesterdayMin}`);
    assert(st.streak === 3, `Sequência esperada 3 dias (ontem + 2 anteriores), obtido ${st.streak}`);
    assert(st.goalReached === false, 'Com 53/240 min goalReached deve ser false');

    const stDone = calcDailyFocusStats({ ...hist, [keyOf(fakeToday)]: 240 }, 240, fakeToday);
    assert(stDone.goalReached === true, 'Com 240/240 min goalReached deve ser true');
    assert(stDone.streak === 4, 'Ao bater a meta hoje, a sequência sobe para 4 dias');

    const disp = formatGoalDisplay(240);
    assert(disp.value === '4' && disp.unit === 'horas', '240 min deve exibir 4 horas');
    assert(formatCountdown(1500) === '25:00', '1500s deve formatar como 25:00');
    assert(formatCountdown(3661) === '01:01:01', '3661s deve formatar como 01:01:01');
  });

  // 6b. Relógio de Foco: alarme de 4 bips (4s), notificações de 5s e detecção de meta batida
  test('Relógio de Foco: alarme repetitivo de 4 bips (4s), notificações de 5s e meta batida', () => {
    assert(ALARM_DURATION_MS === 4000, 'Duração do alarme sonoro deve ser 4000ms (4 bips)');
    assert(ALARM_REPEAT_CYCLES === 4, 'Alarme deve repetir por 4 bips/ciclos');
    assert(NOTIFY_DURATION_MS === 5000, 'Duração da notificação deve ser 5000ms (5s)');
    assert(resolveAlarmId({ sound: true, soundType: 'bell' }) === 'bell', 'Deve respeitar o som escolhido');
    assert(resolveAlarmId({ sound: false, soundType: 'bell' }) === 'off', 'sound=false silencia o alarme');
    assert(resolveAlarmId({ soundType: 'off' }) === 'off', 'soundType=off silencia o alarme');
    assert(resolveAlarmId({ soundType: 'inexistente' }) === 'chime', 'Som inválido cai no padrão (chime)');
    assert(resolveAlarmId({}) === 'chime', 'Sem configuração usa o chime');

    const focus = { type: 'focus', minutes: 60, label: 'Foco (1 de 3)' };
    const brk = { type: 'break', minutes: 5, label: 'Intervalo (1 de 2)' };
    const n1 = buildPhaseNotification(focus, brk);
    assert(n1 && n1.title.includes('intervalo') && n1.body.includes('5 min'), 'Fim do foco deve avisar do intervalo');
    const n2 = buildPhaseNotification(brk, focus);
    assert(n2 && n2.title.includes('Fim do intervalo'), 'Fim da pausa deve avisar para retomar');
    const n3 = buildPhaseNotification(focus, undefined);
    assert(n3 && n3.title.includes('concluída'), 'Última etapa deve avisar que a sessão acabou');
    assert(buildPhaseNotification(focus, focus) === null, 'Foco -> foco não gera notificação');

    assert(justReachedGoal(239, 240, 240) === true, 'Cruzar a meta deve disparar o parabéns');
    assert(justReachedGoal(240, 241, 240) === false, 'Já estava batida: não repete o parabéns');
    assert(justReachedGoal(10, 50, 240) === false, 'Abaixo da meta: sem parabéns');
  });

  // 6c. Temporizador: formatação HH:MM:SS, conversão de duração, anel de progresso e notificação
  test('Temporizador: formatação HH:MM:SS, cálculo de duração e progresso circular', () => {
    assert(formatTimerHMS(1805) === '00:30:05', '1805s deve formatar como 00:30:05');
    assert(formatTimerHMS(1478) === '00:24:38', '1478s deve formatar como 00:24:38');
    assert(formatTimerHMS(0) === '00:00:00', '0s deve formatar como 00:00:00');
    assert(calcTimerDurationSec(0, 30, 5) === 1805, '0h 30m 5s deve ser 1805s');
    assert(calcTimerDurationSec(1, 0, 0) === 3600, '1h deve ser 3600s');
    assert(calcTimerDurationSec(0, 0, 0) === 0, '0h 0m 0s deve retornar 0');

    const hms = splitTimerDurationHMS(3665);
    assert(hms.hours === 1 && hms.minutes === 1 && hms.seconds === 5, 'splitTimerDurationHMS deve separar 1h 1m 5s');

    const pHalf = calcTimerProgress(900, 1800, TCARD_CIRC);
    assert(Math.abs(pHalf.ratio - 0.5) < 1e-6, 'Proporção em metade do tempo deve ser 0.5');
    assert(Math.abs(pHalf.dashOffset - TCARD_CIRC * 0.5) < 1e-4, 'dashOffset em 50% deve ser metade da circunferência');

    const tn = buildTimerNotification('CALC II', 1800);
    assert(tn.title.includes('Temporizador') && tn.body.includes('CALC II') && tn.body.includes('00:30:00'), 'Notificação de temporizador deve incluir nome e duração');
  });

  // 6d. Dashboard & Relatórios: Porcentagem Geral, Mais Feitos, Mais Falhos e Matriz Mensal Visual
  test('Dashboard & Relatórios: porcentagem de concluídos, rankings e matriz mensal em barras', () => {
    const d0 = 20727; // 2026-10-01
    const sampleHabits = [
      {
        id: 'h1',
        name: 'Leitura',
        dates: [keyOf(d0), keyOf(d0 + 1), keyOf(d0 + 2), keyOf(d0 + 3)],
        fails: [],
      },
      {
        id: 'h2',
        name: 'Corrida',
        dates: [keyOf(d0)],
        fails: [keyOf(d0 + 1), keyOf(d0 + 2)],
      },
    ];
    const dash = calcDashboardSummary(sampleHabits, d0, d0 + 3); // 4 dias avaliados
    assert(dash.totalPossible === 8, `Total possível esperado 8, obtido ${dash.totalPossible}`);
    assert(dash.totalDone === 5, `Total concluído esperado 5, obtido ${dash.totalDone}`);
    assert(dash.overallPct === 63, `Porcentagem geral esperada 63%, obtida ${dash.overallPct}%`);
    assert(dash.mostDone[0].name === 'Leitura' && dash.mostDone[0].pct === 100, 'Hábito mais feito deve ser Leitura (100%)');
    assert(dash.mostFailed[0].name === 'Corrida' && dash.mostFailed[0].fails === 2, 'Hábito mais falho deve ser Corrida (2 falhas)');

    const mx = buildMonthlyReportMatrix(sampleHabits, 2026, 9, d0 + 3); // Outubro/2026 (m=9)
    assert(mx.totalDays === 31, 'Outubro deve ter 31 colunas na matriz mensal');
    const r1 = mx.rows[0].cells;
    assert(r1[0].on && !r1[0].pl && r1[0].nr, 'Dia 1 de sequência deve iniciar barra (on + nr)');
    assert(r1[1].on && r1[1].pl && r1[1].nr, 'Dia 2 de sequência deve conectar ambos os lados (on + pl + nr)');
    assert(r1[3].on && r1[3].pl && !r1[3].nr, 'Dia 4 de sequência deve fechar barra (on + pl)');
    const r2 = mx.rows[1].cells;
    assert(r2[1].x === true && r2[2].x === true, 'Dias com falha devem marcar x=true na matriz mensal');
  });

  // 6e. Relógio: "Ontem" em horas e persistência do andamento (sessão + temporizadores)
  test('Relógio: "Ontem" em horas e persistência da sessão/temporizadores ao fechar o app', () => {
    const h90 = formatHoursDisplay(90);
    assert(h90.value === '1,5' && h90.unit === 'horas', `90 min deve virar "1,5 horas", obtido ${h90.value} ${h90.unit}`);
    const h60 = formatHoursDisplay(60);
    assert(h60.value === '1' && h60.unit === 'hora', '60 min deve virar "1 hora"');
    const h0 = formatHoursDisplay(0);
    assert(h0.value === '0' && h0.unit === 'horas', '0 min deve virar "0 horas"');
    assert(formatHoursDisplay(250).value === '4,17', '250 min deve virar "4,17" horas');

    assert(RUNTIME_KEY === 'habit-tracker.runtime.v1', 'Chave de persistência do andamento inesperada');
    assert(packRuntime(null, 0, [], 1) === null, 'Sem sessão nem temporizadores não deve haver nada a salvar');

    const plan = buildSessionPlan(180, false, 60, 5);
    const session = { plan, stepIdx: 1, paused: false, creditedMinInStep: 3 };
    const snap = packRuntime(session, 123.4, [{ id: 't-30m', elapsedSec: 600 }, { id: 'x', elapsedSec: 0 }], 1000);
    assert(snap.session.elapsedSec === 123.4 && snap.session.wasRunning === true, 'Snapshot deve guardar o tempo decorrido da etapa');
    assert(snap.timers.length === 1 && snap.timers[0].id === 't-30m', 'Somente temporizadores com progresso são guardados');

    const back = unpackRuntime(JSON.parse(JSON.stringify(snap)), { 't-30m': 1800, 'outro': 60 });
    assert(back.session && back.session.stepIdx === 1 && back.session.elapsedSec === 123.4, 'Sessão deve voltar com etapa e tempo exatos');
    assert(back.session.creditedMinInStep === 3, 'Minutos já creditados devem ser preservados (sem crédito duplicado)');
    assert(back.timers.length === 1 && back.timers[0].elapsedSec === 600, 'Temporizador deve voltar com o progresso salvo');

    const bad = unpackRuntime({ session: { plan: { steps: [{ type: 'x', minutes: 5 }] }, stepIdx: 0 }, timers: [{ id: 'zzz', elapsedSec: 5 }] }, {});
    assert(bad.session === null && bad.timers.length === 0, 'Dados inválidos devem ser ignorados sem lançar erro');
    assert(unpackRuntime('lixo').session === null, 'Entrada inválida não deve quebrar');
  });

  // 6f. Hub Rabitures: módulos (Dias sem, Metas financeiras, Metas do ano, Lembretes) e lista de módulos ativos
  test('Rabitures: catálogo de módulos e regras de Dias sem, Metas financeiras, Metas do ano e Lembretes', () => {
    assert(
      ['clock', 'goals', 'quit', 'notes', 'todo', 'expenses'].every((id) => HUB_MODULE_IDS.includes(id)),
      'Catálogo deve conter Relógio, Metas, Dias sem, Anotações, Tarefas e Controle de gastos'
    );
    const t = 20000;

    const q = calcQuitStats({ start: keyOf(t - 10), best: 0 }, t);
    assert(q.days === 10 && q.best === 10 && q.isRecord, `Dias sem: esperado 10 dias/recorde, obtido ${q.days}/${q.best}`);
    assert(q.prev === 7 && q.next === 14 && q.remaining === 4 && q.pct === 43, 'Próxima marca de 10 dias deve ser 14 (faltam 4, 43%)');
    const q2 = calcQuitStats({ start: keyOf(t - 3), best: 30 }, t);
    assert(q2.best === 30 && !q2.isRecord, 'Recorde anterior maior deve ser preservado');
    assert(calcQuitStats({ start: keyOf(t) }, t).days === 0, 'Contador iniciado hoje deve marcar 0 dias');
    assert(calcQuitStats({ start: keyOf(t + 5) }, t).days === 0, 'Data futura não pode gerar dias negativos');

    const g = calcGoalProgress({ target: 1000, saved: 250, deadline: keyOf(t + 60) }, t);
    assert(g.pct === 25 && g.remaining === 750 && g.monthsLeft === 2 && g.perMonth === 375 && !g.overdue, 'Meta de R$ 1000 com R$ 250 e 60 dias: 25%, faltam 750 (375/mês)');
    assert(calcGoalProgress({ target: 100, saved: 150 }, t).done === true, 'Meta com valor guardado >= alvo está concluída');
    assert(calcGoalProgress({ target: 100, saved: 10, deadline: keyOf(t - 1) }, t).overdue === true, 'Prazo passado sem concluir deve ficar vencido');
    assert(calcGoalProgress({ target: 0, saved: 0 }, t).pct === 0, 'Meta zerada não pode dividir por zero');

    const ys = calcYearSummary([{ year: 2026, progress: 100 }, { year: 2026, progress: 50 }, { year: 2025, progress: 100 }], 2026);
    assert(ys.total === 2 && ys.done === 1 && ys.avg === 75 && ys.pct === 50, 'Resumo anual deve considerar apenas o ano escolhido');

    const now = new Date('2026-12-20T10:00:00');
    const due = findDueReminders(
      [
        { id: 'a', due: '2026-12-20', time: '09:00' },
        { id: 'b', due: '2026-12-20', time: '11:00' },
        { id: 'c', due: '2026-12-20', time: '09:00', notified: true },
        { id: 'd', due: '2026-12-20', time: '09:00', done: true },
        { id: 'e', due: '2026-12-20' },
        { id: 'f', due: '2026-12-19', time: '23:00' },
      ],
      now
    );
    assert(due.map((x) => x.id).join(',') === 'a,f', `Lembretes vencidos esperados a,f; obtidos ${due.map((x) => x.id)}`);

    const n1 = normalizeHubState({ enabled: ['clock', 'x', 'clock', 'todo'], active: 'zzz' }, HUB_MODULE_IDS);
    assert(n1.enabled.join(',') === 'clock,todo' && n1.active === 'clock', 'Lista de módulos deve remover ids inválidos/duplicados');
    assert(normalizeHubState({ enabled: [], active: 'notes' }, HUB_MODULE_IDS).active === 'catalog', 'Sem módulos ativos abre o catálogo');
    assert(normalizeHubState({ enabled: ['clock'], active: 'catalog' }, HUB_MODULE_IDS).active === 'catalog', 'Catálogo é uma tela válida');
    assert(
      reorderHubModules(['clock', 'quit', 'notes'], ['notes', 'clock', 'quit']).join(',') === 'notes,clock,quit',
      'Reordenação de módulos no Rabitures deve aplicar a nova ordem'
    );
    assert(
      reorderHubModules(['clock', 'quit'], ['quit', 'invalido']).join(',') === 'quit,clock',
      'Reordenação deve ignorar ids desconhecidos e preservar módulos faltantes'
    );
  });

  // 6g. Trava de 2 dias passados e Pausa de Hábitos (Modo Férias preservando ofensiva)
  test('Hábitos: trava de edição após 2 dias passados e pausa sem perder a ofensiva', () => {
    const t = 20500;
    assert(HABIT_EDIT_WINDOW_DAYS === 2, 'Janela de edição de hábitos deve ser de 2 dias passados');
    assert(isHabitDayEditable(t, t) === true, 'Hoje deve ser editável');
    assert(isHabitDayEditable(t - 1, t) === true, 'Ontem (1 dia atrás) deve ser editável');
    assert(isHabitDayEditable(t - 2, t) === true, 'Anteontem (2 dias atrás) deve ser editável');
    assert(isHabitDayEditable(t - 3, t) === false, '3 dias atrás deve estar bloqueado');
    assert(isHabitDayEditable(t + 1, t) === false, 'Amanhã (futuro) deve estar bloqueado');

    // Hábito feito por 3 dias (t-5, t-4, t-3), pausado de t-2 até hoje (t)
    const h = {
      id: 'hp1',
      name: 'Estudar',
      dates: [keyOf(t - 5), keyOf(t - 4), keyOf(t - 3)],
      fails: [],
      pauses: [],
    };
    pauseHabit(h, null, t - 2);
    assert(isHabitCurrentlyPaused(h, t) === true, 'Hábito com pausa aberta deve estar pausado hoje');
    assert(isHabitPausedOnDay(h, t - 1) === true, 'Dia intermediário da pausa deve constar como pausado');
    assert(stats(h, t).cur === 3, `Ofensiva atual durante pausa deve permanecer 3, obtida ${stats(h, t).cur}`);

    // Retoma hoje (t) e conclui hoje: ofensiva sobe de 3 para 4 atravessando a ponte de pausa!
    resumeHabit(h, t);
    assert(isHabitCurrentlyPaused(h, t) === false, 'Após retomar hoje não deve mais estar pausado');
    assert(isHabitPausedOnDay(h, t - 1) === true, 'Dias anteriores da pausa continuam protegidos após retomar');
    h.dates.push(keyOf(t));
    const stResumed = stats(h, t);
    assert(stResumed.cur === 4 && stResumed.best === 4, `Após retomar e concluir hoje, cur/best devem ser 4, obtido ${stResumed.cur}/${stResumed.best}`);

    // Dashboard não deve penalizar dias pausados como falhos
    const ds = calcDashboardSummary([h], t - 5, t); // 6 dias: 4 feitos, 2 pausados (t-2, t-1) -> 4/4 = 100%
    assert(ds.overallPct === 100 && ds.mostFailed.length === 0, `Dias pausados não devem contar como falhos no Dashboard (pct=${ds.overallPct}, failed=${ds.mostFailed.length})`);
  });

  // 6h. Trava de "Arrependimento" nativa (2 dias após confirmação) e Fechamento automático de dias em branco
  test('Hábitos: trava de arrependimento (2 dias após confirmação) e fechamento automático de dias em branco', () => {
    const t = 20500;
    const nowMs = 1_750_000_000_000;
    const dayMs = 86400000;
    assert(HABIT_REGRET_LOCK_DAYS === 2, 'Prazo da trava de arrependimento deve ser de 2 dias');

    const hLock = {
      id: 'hl1',
      name: 'Meditar',
      dates: [keyOf(t), keyOf(t - 1)],
      fails: [],
      pauses: [],
      confirmedAt: {
        [keyOf(t)]: nowMs - dayMs, // 1 dia atrás -> ainda desmarcável
        [keyOf(t - 1)]: nowMs - 2 * dayMs - 1000, // > 2 dias após confirmação -> travado
      },
    };
    assert(isHabitCompletionLocked(hLock, t, nowMs, t) === false, 'Hábito confirmado há 1 dia ainda pode ser desmarcado');
    assert(isHabitCompletionLocked(hLock, t - 1, nowMs, t) === true, 'Hábito confirmado há mais de 2 dias deve ficar travado contra arrependimento');

    // Fechamento automático ao virar o dia (marca de ontem para trás como vermelho, respeitando createdAt e pausas; 2 dias continuam editáveis)
    const hAuto = {
      id: 'ha1',
      name: 'Leitura',
      dates: [keyOf(t - 4)],
      fails: [],
      pauses: [{ from: keyOf(t - 5), to: keyOf(t - 5) }],
      createdAt: keyOf(t - 6),
    };
    const closed = autoCloseBlankHabitDays([hAuto], keyOf(t - 5), t);
    const closedKeys = closed.map((c) => c.key).join(',');
    const expectedKeys = [keyOf(t - 3), keyOf(t - 2), keyOf(t - 1)].join(',');
    assert(closedKeys === expectedKeys, `Deve marcar t-3, t-2 e t-1 (ontem) em vermelho; obtido ${closedKeys}`);
    assert(!hAuto.fails.includes(keyOf(t)) && !hAuto.fails.includes(keyOf(t - 5)) && !hAuto.fails.includes(keyOf(t - 6)), 'Não deve alterar hoje, dias pausados ou dias anteriores à ativação');
    assert(isHabitDayEditable(t - 1, t) === true && isHabitDayEditable(t - 2, t) === true && isHabitDayEditable(t - 3, t) === false, 'Ontem e anteontem continuam editáveis mesmo marcados em vermelho; 3 dias atrás segue bloqueado');
  });

  // 6i. Tanque de Lazer: Bloqueio de dívida máxima configurável e mensagens motivacionais
  test('Tanque de Lazer: bloqueio de dívida configurável e mensagens motivacionais', () => {
    assert(DEFAULT_MAX_DEBT_CREDITS === 5, 'Teto padrão de dívida deve ser 5 créditos');
    const okSpend = canSpendLeisure(-4, 20, 5); // -4 - 1 = -5 (no limite exato)
    assert(okSpend.allowed === true && okSpend.afterBalance === -5, 'Gastar até o limite exato (-5) deve ser permitido');
    const blockedSpend = canSpendLeisure(-4, 40, 5); // -4 - 2 = -6 (ultrapassa -5)
    assert(blockedSpend.allowed === false && blockedSpend.afterBalance === -6, 'Gastar além do limite (-6 < -5) deve ser bloqueado');
    const zeroDebt = canSpendLeisure(0, 20, 0);
    assert(zeroDebt.allowed === false, 'Com teto 0, não deve permitir saldo negativo');

    const msgBlocked = pickDebtMotivationMessage(-5, 5, true, 0);
    const msgWarn = pickDebtMotivationMessage(-2, 5, false, 1);
    assert(msgBlocked.title && msgBlocked.title.includes('-5') && msgBlocked.body, 'Mensagem de bloqueio deve ser motivacional e citar o teto');
    assert(msgWarn.title && msgWarn.body, 'Mensagem de atenção ao saldo negativo deve existir');
  });

  // 6j. Vínculo exclusivo do Relógio de Foco com Hábitos (meta em min) e Banco de Horas
  test('Relógio de Foco: vínculo exclusivo com hábito escolhido e Banco de Horas', () => {
    const todayKey = '2026-12-21';
    const habits = [
      { id: 'h1', name: 'Estudar', goalMin: 60, dates: [] },
      { id: 'h2', name: 'Ler', goalMin: 30, dates: [] },
    ];
    const bank = [{ id: 'b1', name: 'Curso JS', hours: 1, done: [], half: [] }];
    const lp = {};

    const r1 = applyLinkedFocusMinutes({ type: 'habit', id: 'h1' }, 30, { habits, bank, linkProgress: lp, todayKey });
    assert(r1.matched && r1.accumulated === 30 && !r1.habitCompleted, '30/60 min deve acumular sem concluir ainda');
    assert(lp['habit:h2'] === undefined, 'Outro hábito com meta de tempo (h2) NÃO pode receber minutos do foco de h1');

    const r2 = applyLinkedFocusMinutes({ type: 'habit', id: 'h1' }, 30, { habits, bank, linkProgress: lp, todayKey });
    assert(r2.matched && r2.accumulated === 60 && r2.habitCompleted === true, 'Ao atingir 60/60 min, h1 deve sinalizar conclusão automática');
    assert(lp['habit:h2'] === undefined, 'h2 continua intacto após conclusão de h1');

    const rb = applyLinkedFocusMinutes({ type: 'bank', id: 'b1' }, 90, { habits, bank, linkProgress: lp, todayKey });
    assert(rb.matched && rb.bankSquaresEarned === 1 && rb.accumulated === 30, '90 min em atividade de 1h deve conceder 1 quadradinho e guardar 30 min de sobra');
  });

  // 6k. Rabitures — Controle de Gastos: resumo mensal, limites e gráfico de rosca
  test('Rabitures (Controle de Gastos): receitas, despesas, saldo, limites e fatias SVG', () => {
    const cats = getAllExpenseCategories();
    const entries = [
      { id: 'e1', type: 'income', desc: 'Salário', amount: 3000, categoryId: 'salario', date: '2026-12-05' },
      { id: 'e2', type: 'expense', desc: 'Aluguel', amount: 1200, categoryId: 'aluguel', date: '2026-12-06' },
      { id: 'e3', type: 'expense', desc: 'Cinema', amount: 400, categoryId: 'lazer', date: '2026-12-10' },
      { id: 'e4', type: 'expense', desc: 'Mês passado', amount: 999, categoryId: 'lazer', date: '2026-11-20' },
    ];
    const sum = calcExpenseSummary(entries, '2026-12', cats, { lazer: 350 });
    assert(sum.totalIncome === 3000 && sum.totalExpense === 1600 && sum.balance === 1400, `Resumo esperado 3000/1600/1400, obtido ${sum.totalIncome}/${sum.totalExpense}/${sum.balance}`);
    assert(sum.byCategory.length === 2, 'Deve agrupar em 2 categorias no mês 2026-12');
    assert(sum.byCategory[0].id === 'aluguel' && sum.byCategory[0].pct === 75, 'Aluguel deve ser 75% das despesas');
    assert(sum.byCategory[1].id === 'lazer' && sum.byCategory[1].overBudget === true, 'Lazer (400 > 350) deve sinalizar overBudget');

    const segs = buildDonutSegments(sum.byCategory, 68);
    const totalLen = segs.reduce((a, s) => a + s.length, 0);
    const circ = 2 * Math.PI * 68;
    assert(segs.length === 2 && Math.abs(totalLen - circ) < 0.01, 'Soma dos arcos do gráfico de rosca deve fechar a circunferência completa');
  });

  // 6l. Rabitures — Metas Unificadas (Migração + Modal) e Cronômetro (Stopwatch + Voltas)
  test('Rabitures (Metas Unificadas) & Relógio (Cronômetro com Voltas)', () => {
    assert(GOAL_TEMPLATES.length >= 6 && GOAL_TEMPLATES.some((t) => t.id === 'finance') && GOAL_TEMPLATES.some((t) => t.id === 'books'), 'Deve oferecer modelos de meta financeira, livros, profissional, pessoal, saúde e personalizada');
    const legacy = {
      finance: [{ id: 'f1', name: 'Viagem', target: 1000, saved: 250, deadline: '' }],
      year: [{ id: 'y1', year: 2026, text: 'Ler 12 livros', progress: 50 }],
    };
    const migrated = migrateLegacyGoals(legacy);
    assert(migrated.length === 2, 'Migração deve unificar metas financeiras e do ano em goals');
    assert(migrateLegacyGoals(legacy).length === 2, 'Migração deve ser idempotente (sem duplicar)');

    const bookGoal = { id: 'b1', category: 'books', mode: 'count', target: 12, current: 3, year: 2026 };
    const bs = calcUnifiedGoalStats(bookGoal);
    assert(bs.pct === 25 && bs.remaining === 9 && !bs.done, '3 de 12 livros deve marcar 25% e faltam 9');

    const usum = calcUnifiedGoalsSummary([...migrated, bookGoal], { category: 'all' });
    assert(usum.total === 3 && usum.financeSaved === 250 && usum.financeTarget === 1000, 'Resumo unificado deve consolidar todas as categorias e totais financeiros');

    const sw = formatStopwatch(3661250);
    assert(sw.main === '01:01:01' && sw.cs === '25' && sw.full === '01:01:01.25', `Formatação do cronômetro esperada 01:01:01.25, obtida ${sw.full}`);
    const lap1 = calcStopwatchLap([], 5400);
    const lap2 = calcStopwatchLap([lap1], 12900);
    assert(lap1.index === 1 && lap1.lapMs === 5400 && lap2.index === 2 && lap2.lapMs === 7500 && lap2.totalMs === 12900, 'Cálculo de voltas (laps) deve separar parcial e acumulado corretamente');
  });

  // 6m. Configurações personalizadas do Tanque de Lazer e Clamp do Timer Flutuante Arrastável
  test('Tanque de Lazer (conversões configuráveis) & Timer Flutuante Arrastável (clamp)', () => {
    const customRw = { hours: 2, studyMinPerCredit: 60, habitCredits: 1, leisureMinPerCredit: 15, habitMin: 15, spentMin: 15, maxDebtCredits: 4 };
    const cfg = getRewardConfig(customRw);
    assert(cfg.studyMinPerCredit === 60 && cfg.habitCredits === 1 && cfg.leisureMinPerCredit === 15 && cfg.habitLeisureMin === 15, 'Conversões personalizadas do tanque devem ser preservadas');
    assert(earned(customRw) === 2, '2h com 60 min/crédito deve gerar 2 créditos');
    assert(balance(customRw) === 2, 'Saldo com 2 cr estudo + 15 min hábito - 15 min gasto (15 min/cr) deve ser 2 créditos');
    assert(canSpendLeisure(0, 30, 1, 15).allowed === false, '30 min com 15 min/cr (= 2 cr) deve bloquear quando teto de dívida é 1 cr');

    const c1 = clampFloatPosition(-50, 2000, 260, 64, 1280, 720, 8);
    assert(c1.x === 8 && c1.y === 648, `Clamp fora da tela esperado (8, 648), obtido (${c1.x}, ${c1.y})`);
    const c2 = clampFloatPosition(300, 200, 260, 64, 1280, 720, 8);
    assert(c2.x === 300 && c2.y === 200, 'Posição válida dentro da janela deve permanecer exata');
  });

  // 7. Integridade do Estado, DOM e Estabilidade dos Modais (quando no navegador)
  if (checkDOM) {
    test('Integridade do DOM, Identidade "Rabitu" e Estado da Aplicação', () => {
      const requiredIds = [
        'app',
        'tH',
        'tD',
        'tB',
        'tC',
        'main',
        'dash',
        'bank',
        'clock',
        'settings-btn',
        'tkstudy',
        'tkhabcr',
        'tklzmin',
        'tkmax',
        'app-toast',
        'dlg',
        'ddlg',
        'fdlg',
        'bdlg',
        'setdlg',
        'rdlg',
        'sdlg',
        'qdlg',
        'mgoal-dlg',
        'pdlg',
        'gdlg',
        'cdlg',
        'tdlg',
      ];
      for (const id of requiredIds) {
        assert($(id) !== null, `Elemento obrigatório #${id} ausente no DOM`);
      }
      const logoSpan = document.querySelector('.logo span');
      assert(
        logoSpan && logoSpan.textContent.trim() === 'Rabitu',
        'Logo deve exibir o nome "Rabitu"'
      );
      assert(Array.isArray(state.habits), 'state.habits deve ser um Array');
      assert(Array.isArray(state.bank), 'state.bank deve ser um Array');
      assert(state.focus && typeof state.focus === 'object', 'state.focus deve existir');
      assert(Array.isArray(state.focus.timers), 'state.focus.timers deve ser um Array');
      assert($('tC').textContent.trim() === 'Rabitures', 'A aba do hub deve se chamar "Rabitures"');
      assert(state.hub && Array.isArray(state.hub.enabled), 'state.hub.enabled deve ser um Array');
    });

    test('Estabilidade dos Modais (<dialog>): não fecham ao clicar fora dos campos editáveis', () => {
      const dialogIds = ['dlg', 'ddlg', 'fdlg', 'bdlg', 'setdlg', 'rdlg', 'sdlg', 'qdlg', 'mgoal-dlg', 'pdlg', 'gdlg', 'cdlg', 'tdlg'];
      for (const id of dialogIds) {
        const dlg = $(id);
        assert(dlg !== null, `Modal #${id} não encontrado`);
        const wasOpen = dlg.open;
        if (!wasOpen) dlg.showModal();
        try {
          // Simula clique diretamente na superfície do <dialog> (fora dos inputs) e em rótulos internos
          dlg.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
          dlg.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
          dlg.dispatchEvent(new MouseEvent('click', { bubbles: true }));
          const label = dlg.querySelector('label, strong, p');
          if (label) {
            label.dispatchEvent(new MouseEvent('click', { bubbles: true }));
          }
          assert(
            dlg.open === true,
            `Modal #${id} fechou sozinho ao clicar fora dos campos editáveis`
          );
        } finally {
          if (!wasOpen && dlg.open) dlg.close();
        }
      }
    });
  }

  const passed = results.filter((r) => r.ok).length;
  const failed = results.length - passed;

  if (!silent) {
    if (failed === 0) {
      console.info(`✅ [HealthCheck] Todos os ${passed}/${results.length} testes de saúde passaram.`);
    } else {
      console.error(
        `❌ [HealthCheck] ${failed} falha(s) em ${results.length} testes:`,
        results.filter((r) => !r.ok)
      );
    }
  }

  return { passed, failed, total: results.length, results };
}


/* === js/main.js === */
/**
 * @fileoverview Bootstrapper principal da aplicação.
 * Conecta o roteamento de abas (Hábitos, Dashboard, Banco de Horas, Relógio),
 * inicializa os módulos independentes, executa a suíte de testes de saúde e dispara a sincronização.
 */

/**
 * Alterna a aba ativa do aplicativo.
 * @param {'habits'|'dash'|'bank'|'clock'} view
 */
function setView(view) {
  state.activeTab = view;
  $('app').classList.toggle('dashmode', view !== 'habits');
  $('main').style.display = view === 'habits' ? '' : 'none';
  $('dash').style.display = view === 'dash' ? '' : 'none';
  $('bank').style.display = view === 'bank' ? '' : 'none';
  $('clock').style.display = view === 'clock' ? '' : 'none';

  [
    ['tH', 'habits'],
    ['tD', 'dash'],
    ['tB', 'bank'],
    ['tC', 'clock'],
  ].forEach(([id, key]) => $(id).classList.toggle('on', key === view));

  $('tank').style.display = view === 'bank' ? '' : 'none';

  if (view === 'habits') renderHabits();
  if (view === 'dash') drawDash();
  if (view === 'bank') drawBank();
  if (view === 'clock') drawHub();
  updateFloatingTimer();
}

function initApp() {
  // Inicializa infraestrutura global de UI
  initTheme();
  initTooltips();

  // Registra observador para atualizações vindas da sincronização ou do tanque
  subscribeUI(() => {
    drawTank();
    if (state.activeTab === 'habits') renderHabits();
    if (state.activeTab === 'dash') drawDash();
    if (state.activeTab === 'bank') drawBank();
    if (state.activeTab === 'clock') refreshHub();
  });

  // Navegação entre abas
  $('tH').onclick = () => setView('habits');
  $('tD').onclick = () => setView('dash');
  $('tB').onclick = () => setView('bank');
  $('tC').onclick = () => setView('clock');

  // Inicializa cada módulo de aba e modais
  initHabitsTab();
  initBankTab();
  initClockTab();
  setFocusLinkHandlers({
    onHabitComplete: (habitId, dayInt) => completeHabitFromFocus(habitId, dayInt),
    onBankSquare: (itemId) => completeNextBankSquare(itemId),
  });
  initHub();
  initReportsModal();
  initSupabaseModal();

  // Central de Configurações (#setdlg)
  const setDlg = $('setdlg');
  const setBtn = $('settings-btn');
  if (setDlg && setBtn) {
    setBtn.onclick = () => {
      drawTank();
      setDlg.showModal();
    };
    const setClose = $('setclose');
    if (setClose) setClose.onclick = () => setDlg.close();
    const setClkCfg = $('set-clock-cfg');
    if (setClkCfg) {
      setClkCfg.onclick = () => {
        setDlg.close();
        openClockConfigModal();
      };
    }
  }

  // Fecha automaticamente dias em branco fora da janela de 2 dias e posiciona na semana atual
  runAutoCloseBlankDays(true);
  goToday();
  sync();

  // Executa os testes de saúde e qualidade do programa na inicialização
  window.runHealthCheck = runHealthCheck;
  runHealthCheck();
}

initApp();


})();
