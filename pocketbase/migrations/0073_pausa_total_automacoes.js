// Pausa total das automações de WhatsApp — pedido da direção (21/11/2026).
//
// O QUE FAZ
// ---------
// Põe o interruptor geral da escola em DESLIGADO (teams.automations_enabled
// = false), que é o mesmo mecanismo que a tela Configurações altera. Com o
// interruptor desligado, os três crons (automation_reengajamento,
// automation_followups, acompanhamento_visitas) não geram NENHUMA mensagem
// até nova ordem.
//
// O DESLIGAMENTO é para TODOS os times (sem filtro de nome), porque o
// pedido é "ZERO mensagens automáticas" e o banco pode ser copiado para
// outra escola com nome diferente.
//
// POR QUE UM CAMPO (e não pausar o cron em _cron_settings)
// --------------------------------------------------------
// A pausa por _cron_settings pertence à plataforma Skip (painel), não é
// acessível por migration/hook neste projeto. O campo da escola é o
// mecanismo nativo do app — e é ele que os crons já consultam.
//
// IDEMPOTENTE: pode rodar em banco vazio (no-op) ou já pausado.
//
// NÃO é reversível: é uma pausa pedida explicitamente pela direção — a
// `down` não religa nada. Para retomar, a direção liga o interruptor na
// tela Configurações (ou descomenta o loop da `down`).

migrate(
  (app) => {
    const teams = app.findRecordsByFilter('teams', '', '', 500, 0)
    for (let i = 0; i < teams.length; i++) {
      const t = teams[i]
      if (t.getBool('automations_enabled') === false) continue
      t.set('automations_enabled', false)
      app.save(t)
      console.log('automações pausadas para o time ' + t.getString('name'))
    }
  },
  (app) => {
    // A pausa é uma DECISÃO da direção, não um estado técnico a desfazer.
    // Para retomar, ligue o interruptor na tela Configurações — o campo é o
    // mesmo que a tela altera.
  },
)
