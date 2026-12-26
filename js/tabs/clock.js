/**
 * @fileoverview Módulo da Aba 4: Relógio de Foco (Sessões de Concentração & Andamento Diário).
 * Arquitetura baseada em funções puras (determinísticas e testáveis), múltiplos timbres de alarme,
 * notificações nativas do Windows e motor de tempo baseado em timestamps reais (Date.now).
 */

import { keyOf, todayN } from '../core/dates.js';
import { $, esc, uid } from '../core/dom.js';
import { DEFAULT_TIMERS, saveFocus, saveHub, state } from '../core/state.js';
import { pushFocus, quiet } from '../core/supabase.js';

export const MIN_SESSION_MIN = 15;
export const MAX_SESSION_MIN = 240;
export const SESSION_STEP_MIN = 15;

export const TCARD_RADIUS = 86;
export const TCARD_CIRC = 2 * Math.PI * TCARD_RADIUS;

/**
 * Catálogo de opções de som de alarme sintetizados via Web Audio API.
 */
export const ALARM_SOUNDS = [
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
export function calcFocusIntervals(totalMinutes, skipBreaks = false, blockMinutes = 60) {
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
export function buildSessionPlan(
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
export function calcDailyFocusStats(history = {}, dailyGoalMin = 240, todayInt = todayN()) {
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
export function formatGoalDisplay(goalMin) {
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
export function formatHoursDisplay(minutes) {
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
export function applyLinkedFocusMinutes(target, mins, ctx = {}) {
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

export const RUNTIME_KEY = 'habit-tracker.runtime.v1';

/**
 * Empacota o andamento atual (sessão de concentração e temporizadores com progresso)
 * em um objeto serializável. Função pura. Retorna null quando não há nada a guardar.
 * @param {null|{plan: object, stepIdx: number, paused: boolean, creditedMinInStep?: number}} session
 * @param {number} sessionElapsedSec Segundos já decorridos na etapa atual
 * @param {Array<{id: string, elapsedSec: number}>} timerEntries
 * @param {number} [now]
 */
export function packRuntime(session, sessionElapsedSec, timerEntries, now = Date.now()) {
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
export function unpackRuntime(raw, timerDurations = {}) {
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
export function formatCountdown(totalSeconds) {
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
export function formatTimerHMS(totalSeconds) {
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
export function formatStopwatch(elapsedMs) {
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
export function calcStopwatchLap(laps, currentElapsedMs) {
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
export function calcTimerDurationSec(hours = 0, minutes = 0, seconds = 0) {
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
export function splitTimerDurationHMS(totalSeconds) {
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
export function calcTimerProgress(remainingSec, durationSec, circumference = TCARD_CIRC) {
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
export function buildTimerNotification(timerName, durationSec) {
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
export function resolveAlarmId(focus = {}) {
  if (focus.sound === false || focus.soundType === 'off') return 'off';
  return ALARM_SOUNDS.some((s) => s.id === focus.soundType) ? focus.soundType : 'chime';
}

/**
 * Monta a notificação de transição entre etapas da sessão (função pura).
 * @param {{type: string, minutes?: number, label?: string}|undefined} finishedStep Etapa que acabou de terminar
 * @param {{type: string, minutes: number, label: string}|undefined} nextStep Próxima etapa (undefined = sessão acabou)
 * @returns {{title: string, body: string}|null}
 */
export function buildPhaseNotification(finishedStep, nextStep) {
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
export function justReachedGoal(before, after, goal) {
  return before < goal && after >= goal;
}

/** Duração padrão (em ms) da repetição do alarme sonoro (4 bips / 4s) e da notificação (5s). */
export const ALARM_DURATION_MS = 4000;
export const ALARM_REPEAT_CYCLES = 4;
export const NOTIFY_DURATION_MS = 5000;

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
export function stopAlarmSound() {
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
export function playAlarmSound(soundType, options = {}) {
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
export function hideInAppNotification() {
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
export function showInAppNotification(title, body, durationMs = NOTIFY_DURATION_MS) {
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
export async function sendWindowsNotification(title, body, durationMs = NOTIFY_DURATION_MS) {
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
export function setFocusLinkHandlers(handlers = {}) {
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
export function recordFocusMinutes(mins, targetOverride) {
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

export function advanceSessionStep() {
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

export function getTimerRemainingSec(timer) {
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

export function getStopwatchElapsedMs() {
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

export function toggleStopwatch() {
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

export function lapStopwatch() {
  const ms = getStopwatchElapsedMs();
  if (ms <= 0) return;
  stopwatch.laps.push(calcStopwatchLap(stopwatch.laps, ms));
  drawClock();
}

export function resetStopwatch() {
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

export function completeTimer(timerId) {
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

export function toggleTimer(timerId) {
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

export function resetTimer(timerId) {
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

export function startFocusSession() {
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

export function togglePauseSession() {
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

export function stopFocusSession(flushPartial = true) {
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
export function persistRuntime(force = false) {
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

export function switchClockSubtab(subtab) {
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
export function getClockActivity() {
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
export function drawClock() {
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

export function openClockConfigModal() {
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

export function openTimerModal(timerId = null) {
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

export const FLOAT_POS_KEY = 'habit-tracker.float-pos.v1';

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
export function clampFloatPosition(x, y, elW, elH, winW, winH, margin = 8) {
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
export function updateFloatingTimer() {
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
export function initClockTab() {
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
