// ============================================================================
// R19c · D16 — FECHA A ESCRITA PÚBLICA DE whatsapp_media_files (tarefa única).
// ============================================================================
// Diagnóstico das rodadas R18/R19: a R20 (migration 0163) fechou a LEITURA
// (listRule e viewRule = "@request.auth.id != ''"), mas deixou as regras de
// ESCRITA como estavam — createRule, updateRule e deleteRule VAZIAS (""),
// que em PocketBase significa acesso público. A coleção ficou com leitura
// fechada e escrita aberta.
//
// Efeito desta migration: createRule, updateRule e deleteRule passam a NULAS
// (só superusuário). As escritas reais continuam acontecendo pelos hooks
// server-side (whatsapp_send_media.js, whatsapp_webhook_post.js), que não
// passam pelas regras do PocketBase.
//
// listRule e viewRule NÃO são tocados aqui — já estão exigindo autenticação
// pela migration 0163 e devem permanecer exatamente como estão.
//
// Aditiva e idempotente: nada de dados, campos ou índices são alterados.
// O down devolve as três regras de escrita ao estado anterior ("").
// ============================================================================
migrate(
  (app) => {
    let midia = null
    try {
      midia = app.findCollectionByNameOrId('whatsapp_media_files')
    } catch (err) {
      console.log('[0164] coleção whatsapp_media_files não encontrada — nada a fazer')
      return
    }
    const ANTES_CREATE = midia.createRule
    const ANTES_UPDATE = midia.updateRule
    const ANTES_DELETE = midia.deleteRule
    let mudou = false
    // Idempotência: só reescreve a regra que ainda não for nula, registrando
    // o que já estava fechado.
    if (ANTES_CREATE === null) {
      console.log('[0164] createRule já é nula — não reescrita')
    } else {
      console.log('[0164] createRule antes: ' + JSON.stringify(ANTES_CREATE))
      midia.createRule = null
      mudou = true
    }
    if (ANTES_UPDATE === null) {
      console.log('[0164] updateRule já é nula — não reescrita')
    } else {
      console.log('[0164] updateRule antes: ' + JSON.stringify(ANTES_UPDATE))
      midia.updateRule = null
      mudou = true
    }
    if (ANTES_DELETE === null) {
      console.log('[0164] deleteRule já é nula — não reescrita')
    } else {
      console.log('[0164] deleteRule antes: ' + JSON.stringify(ANTES_DELETE))
      midia.deleteRule = null
      mudou = true
    }
    if (!mudou) {
      console.log('[0164] nada a mudar — escrita já fechada')
      return
    }
    // Leitura segue intocada: registrada aqui só para prova, sem reescrita.
    console.log('[0164] listRule (intocada): ' + JSON.stringify(midia.listRule))
    console.log('[0164] viewRule (intocada): ' + JSON.stringify(midia.viewRule))
    app.save(midia)
    console.log('[0164] whatsapp_media_files: createRule/updateRule/deleteRule = null')
  },
  (app) => {
    // Down: devolve as três regras de escrita ao estado anterior ("").
    try {
      const midia = app.findCollectionByNameOrId('whatsapp_media_files')
      midia.createRule = ''
      midia.updateRule = ''
      midia.deleteRule = ''
      app.save(midia)
    } catch (_) {}
  },
)
