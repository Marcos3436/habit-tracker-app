/**
 * @fileoverview Bootstrapper principal da aplicação.
 * Conecta o roteamento de abas (Hábitos, Dashboard, Banco de Horas, Relógio),
 * inicializa os módulos independentes, executa a suíte de testes de saúde e dispara a sincronização.
 */

import { $, initTheme, initTooltips } from './core/dom.js';
import { runHealthCheck } from './core/health.js';
import { state, subscribeUI } from './core/state.js';
import { initSupabaseModal, sync } from './core/supabase.js';
import { completeNextBankSquare, drawBank, drawTank, initBankTab } from './tabs/bank.js';
import { initClockTab, openClockConfigModal, setFocusLinkHandlers, updateFloatingTimer } from './tabs/clock.js';
import { drawHub, initHub, refreshHub } from './tabs/hub.js';
import { drawDash } from './tabs/dashboard.js';
import { completeHabitFromFocus, goToday, initHabitsTab, renderHabits, runAutoCloseBlankDays } from './tabs/habits.js';
import { initReportsModal } from './tabs/reports.js';

/**
 * Alterna a aba ativa do aplicativo.
 * @param {'habits'|'dash'|'bank'|'clock'} view
 */
export function setView(view) {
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
