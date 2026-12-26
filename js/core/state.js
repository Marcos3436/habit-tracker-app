/**
 * @fileoverview Gerenciamento centralizado de estado da aplicação,
 * persistência em LocalStorage, cálculo de ofensivas (streaks) e regras de negócio do Tanque de Lazer.
 */

import { DAY, keyOf, parseKey, todayN } from './dates.js';
import { uid } from './dom.js';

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
export const CAP = 500;
export const PER = 0.5;
export const MINS = 20;
export const HABCREDIT = 0.5;
export const HABMIN = MINS * HABCREDIT;
export const DEFAULT_STUDY_MIN_PER_CREDIT = 30;
export const DEFAULT_HABIT_CREDITS = 0.5;
export const DEFAULT_LEISURE_MIN_PER_CREDIT = 20;
/** Janela máxima (em dias passados) permitida para marcar/desmarcar um hábito. */
export const HABIT_EDIT_WINDOW_DAYS = 2;
/** Prazo (em dias) após a confirmação de um hábito concluído a partir do qual não pode mais ser desmarcado. */
export const HABIT_REGRET_LOCK_DAYS = 2;
/** Limite padrão de dívida máxima no Tanque de Lazer (em créditos positivos: 5 => teto de -5 créditos). */
export const DEFAULT_MAX_DEBT_CREDITS = 5;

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

export const DEFAULT_TIMERS = [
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
export const state = {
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
export function subscribeUI(fn) {
  listeners.add(fn);
}
export function notifyUI() {
  listeners.forEach((fn) => fn());
}

/**
 * Salva a lista de hábitos no LocalStorage.
 * @param {boolean} [userAction=true] Se verdadeiro, desmarca a flag de dados mock.
 */
export function saveHabits(userAction = true) {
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
export function saveBank() {
  try {
    localStorage.setItem(BK, JSON.stringify(state.bank));
  } catch (_) {}
}

/**
 * Salva o estado do Tanque de Lazer no LocalStorage.
 */
export function persistRw() {
  try {
    localStorage.setItem(RK, JSON.stringify(state.rw));
  } catch (_) {}
  notifyUI();
}

/**
 * Salva as configurações e histórico do Relógio de Foco no LocalStorage.
 */
export function saveFocus() {
  try {
    localStorage.setItem(FK, JSON.stringify(state.focus));
  } catch (_) {}
}

/**
 * Salva os módulos ativos e os dados dos módulos do hub "Rabitures" no LocalStorage.
 */
export function saveHub() {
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
export function isHabitDayEditable(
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
export function isHabitCompletionLocked(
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
export function autoCloseBlankHabitDays(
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
export function getRewardConfig(rw = state.rw) {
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
export function canSpendLeisure(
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
export function pickDebtMotivationMessage(balanceCredits, maxDebtCredits, blocked = false, seed = 0) {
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
export function isHabitPausedOnDay(habit, dayInt) {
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
export function isHabitCurrentlyPaused(habit, todayInt = todayN()) {
  return isHabitPausedOnDay(habit, todayInt);
}

/**
 * Retorna a data de retorno programada (YYYY-MM-DD) caso o hábito esteja pausado com data limite.
 * @param {{pauses?: Array<{from: string, to?: string|null}>}} habit
 * @param {number} [todayInt=todayN()]
 * @returns {string|null}
 */
export function getActivePauseUntil(habit, todayInt = todayN()) {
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
export function pauseHabit(habit, untilKey = null, todayInt = todayN()) {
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
export function resumeHabit(habit, todayInt = todayN()) {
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
export function stats(h, todayInt = todayN()) {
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
export const earned = (rw = state.rw) => {
  const { studyMinPerCredit } = getRewardConfig(rw);
  return Math.floor(((rw.hours || 0) * 60 + 1e-6) / studyMinPerCredit);
};

/**
 * Calcula o saldo líquido em créditos de lazer (pode ser negativo em caso de dívida).
 * @param {object} [rw=state.rw]
 * @returns {number}
 */
export const balance = (rw = state.rw) => {
  const { leisureMinPerCredit } = getRewardConfig(rw);
  return (earned(rw) * leisureMinPerCredit + (rw.habitMin || 0) - (rw.spentMin || 0)) / leisureMinPerCredit;
};

/**
 * Formata minutos em string legível (ex.: "45 min" ou "1h30").
 * @param {number} m
 * @returns {string}
 */
export const fMin = (m) =>
  m >= 60
    ? Math.floor(m / 60) + 'h' + (m % 60 ? String(m % 60).padStart(2, '0') : '')
    : m + ' min';

/**
 * Formata horas decimais no padrão brasileiro (ex.: "1,5h").
 * @param {number} h
 * @returns {string}
 */
export const fH = (h) => (Math.round(h * 100) / 100).toLocaleString('pt-BR') + 'h';
