/**
 * @fileoverview Suíte Pré-definida de Testes de Qualidade e Saúde do Programa (Self-Diagnostic Suite).
 * Executa automaticamente na inicialização do aplicativo (e via terminal) para validar
 * datas, segurança XSS, cálculo de ofensivas, regras de créditos, sessões de foco, sons,
 * tempo de tooltip (1,75s) e integridade do DOM.
 */

import { dim, dow, fmtD, keyOf, nWeeks, parseKey } from './dates.js';
import { $, DEFAULT_TIP_DELAY, esc } from './dom.js';
import { HABCREDIT, HABMIN, MINS, PER, state, stats } from './state.js';
import { advanceBankSquareState } from '../tabs/bank.js';
import { HUB_MODULE_IDS } from '../tabs/hub.js';
import {
  calcGoalProgress,
  calcQuitStats,
  calcYearSummary,
  findDueReminders,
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
  buildPhaseNotification,
  buildSessionPlan,
  buildTimerNotification,
  calcDailyFocusStats,
  calcFocusIntervals,
  calcTimerDurationSec,
  calcTimerProgress,
  formatCountdown,
  formatGoalDisplay,
  formatHoursDisplay,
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

  // 6b. Relógio de Foco: alarme de 5s, notificações de 5s e detecção de meta batida
  test('Relógio de Foco: alarme repetitivo de 5s, notificações de 5s e meta batida', () => {
    assert(ALARM_DURATION_MS === 5000, 'Duração do alarme sonoro deve ser 5000ms (5s)');
    assert(ALARM_REPEAT_CYCLES === 5, 'Alarme deve repetir por 5 ciclos em 5 segundos');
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
      ['clock', 'quit', 'finance', 'notes', 'year', 'todo'].every((id) => HUB_MODULE_IDS.includes(id)),
      'Catálogo deve conter Relógio, Dias sem, Metas financeiras, Anotações, Metas do ano e Tarefas'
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
        'app-toast',
        'dlg',
        'ddlg',
        'fdlg',
        'bdlg',
        'rdlg',
        'sdlg',
        'qdlg',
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
      const dialogIds = ['dlg', 'ddlg', 'fdlg', 'bdlg', 'rdlg', 'sdlg', 'qdlg', 'gdlg', 'cdlg', 'tdlg'];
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
