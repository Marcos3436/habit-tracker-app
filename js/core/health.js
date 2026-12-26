/**
 * @fileoverview Suíte Pré-definida de Testes de Qualidade e Saúde do Programa (Self-Diagnostic Suite).
 * Executa automaticamente na inicialização do aplicativo (e via terminal) para validar
 * datas, segurança XSS, cálculo de ofensivas, regras de créditos, sessões de foco, sons,
 * tempo de tooltip (1,75s) e integridade do DOM.
 */

import { dim, dow, fmtD, keyOf, nWeeks, parseKey } from './dates.js';
import { $, DEFAULT_TIP_DELAY, esc } from './dom.js';
import {
  DEFAULT_MAX_DEBT_CREDITS,
  HABCREDIT,
  HABIT_EDIT_WINDOW_DAYS,
  HABIT_REGRET_LOCK_DAYS,
  HABMIN,
  autoCloseBlankHabitDays,
  balance,
  canSpendLeisure,
  earned,
  getRewardConfig,
  isHabitCompletionLocked,
  isHabitCurrentlyPaused,
  isHabitDayEditable,
  isHabitPausedOnDay,
  MINS,
  pauseHabit,
  PER,
  pickDebtMotivationMessage,
  resumeHabit,
  state,
  stats,
} from './state.js';
import { advanceBankSquareState } from '../tabs/bank.js';
import {
  buildDonutSegments,
  calcExpenseSummary,
  getAllExpenseCategories,
} from '../tabs/expenses.js';
import { HUB_MODULE_IDS, reorderHubModules } from '../tabs/hub.js';
import {
  GOAL_TEMPLATES,
  calcGoalProgress,
  calcQuitStats,
  calcUnifiedGoalStats,
  calcUnifiedGoalsSummary,
  calcYearSummary,
  findDueReminders,
  migrateLegacyGoals,
  normalizeHubState,
} from '../tabs/modules.js';
import { calcDashboardSummary } from '../tabs/dashboard.js';
import { buildMonthlyReportMatrix } from '../tabs/reports.js';
import {
  ALARM_DURATION_MS,
  ALARM_REPEAT_CYCLES,
  ALARM_SOUNDS,
  NOTIFY_DURATION_MS,
  RUNTIME_KEY,
  TCARD_CIRC,
  applyLinkedFocusMinutes,
  buildPhaseNotification,
  buildSessionPlan,
  buildTimerNotification,
  calcDailyFocusStats,
  calcFocusIntervals,
  calcStopwatchLap,
  calcTimerDurationSec,
  calcTimerProgress,
  clampFloatPosition,
  formatCountdown,
  formatGoalDisplay,
  formatHoursDisplay,
  formatStopwatch,
  formatTimerHMS,
  justReachedGoal,
  packRuntime,
  resolveAlarmId,
  splitTimerDurationHMS,
  unpackRuntime,
} from '../tabs/clock.js';

/**
 * Executa todos os testes de saúde e qualidade do sistema.
 * @param {{checkDOM?: boolean, silent?: boolean}} [options]
 * @returns {{passed: number, failed: number, total: number, results: Array<{name: string, ok: boolean, error?: string}>}}
 */
export function runHealthCheck(options = {}) {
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
