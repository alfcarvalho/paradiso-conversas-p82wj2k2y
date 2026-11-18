// ARQUIVO NEUTRALIZADO — nenhuma rota aqui.
//
// Diagnóstico das notificações de 18/11/2026: 19.866 de "Follow-up
// automático", 39 títulos distintos, ~7 mil por dia. Causa: o cron de
// follow-up criava notificação a cada execução horária, sem deduplicar.
// Corrigido em cron_automations.js.
