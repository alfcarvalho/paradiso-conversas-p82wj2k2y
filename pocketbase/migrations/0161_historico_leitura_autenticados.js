// ============================================================================
// R4R — REGRA DE LEITURA DO historico PARA USUÁRIO AUTENTICADO (tarefa única).
// ============================================================================
// Contexto provado (não reinvestigado): a migration 0156 criou a coleção
// historico com todas as regras nulas. No PocketBase, null = "only
// superusers", então um usuário autenticado comum recebe 403 "Only superusers
// can perform this action" na listagem — exatamente o que o card "Saúde da
// publicação" exibia no item "Coleção historico".
//
// A migration 0160 já criou o campo created (autodate), então sort=-created
// não dá mais 400; a regra de acesso era o único bloqueio restante.
//
// Efeito (uma linha): listRule e viewRule de null → "@request.auth.id != ''"
// (qualquer usuário autenticado lê). A escrita permanece nula
// (createRule/updateRule/deleteRule = null) — só hooks e superuser gravam.
// Nada é alterado em schema, campos, índices ou dados; aditiva e idempotente.
// ============================================================================
migrate(
  (app) => {
    let historico = null
    try {
      historico = app.findCollectionByNameOrId('historico')
    } catch (err) {
      console.log('[0161] coleção historico não encontrada — nada a fazer')
      return
    }
    const LEITURA_AUTH = "@request.auth.id != ''"
    // Idempotência: se a regra de leitura já é a desejada, sai sem tocar.
    if (historico.listRule === LEITURA_AUTH && historico.viewRule === LEITURA_AUTH) {
      console.log('[0161] historico já permite leitura para autenticados — nada a fazer')
      return
    }
    historico.listRule = LEITURA_AUTH
    historico.viewRule = LEITURA_AUTH
    // Escrita permanece nula (só superuser/hooks) — reforço explícito.
    historico.createRule = null
    historico.updateRule = null
    historico.deleteRule = null
    app.save(historico)
    console.log(
      '[0161] historico: listRule/viewRule = "@request.auth.id != \'\'"; escrita segue nula',
    )
  },
  (app) => {
    // Down: volta ao estado criado pela 0156 (regras nulas = só superuser).
    try {
      const historico = app.findCollectionByNameOrId('historico')
      historico.listRule = null
      historico.viewRule = null
      historico.createRule = null
      historico.updateRule = null
      historico.deleteRule = null
      app.save(historico)
    } catch (_) {}
  },
)
