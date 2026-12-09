// ============================================================================
// R20 · D16 — FECHA A LEITURA PÚBLICA DE whatsapp_media_files (tarefa única).
// ============================================================================
// Diagnóstico da R18: a coleção whatsapp_media_files foi criada com TODAS as
// regras vazias ("") = público. Qualquer pessoa com a URL podia listar e ver
// a mídia das conversas (imagem, áudio, documento) sem login.
//
// Efeito desta migration: listRule e viewRule passam a exigir usuário
// autenticado ("@request.auth.id != ''"). O frontend consome o binário via
// URL de arquivo com TOKEN (pb.files.getToken()), que o PocketBase aceita
// como credencial para essas regras.
//
// createRule/updateRule/deleteRule NÃO são tocados aqui (mantêm o valor atual
// "") — as escritas só acontecem por hooks server-side
// (whatsapp_send_media.js, whatsapp_webhook_post.js), que não passam pelas
// regras do PocketBase.
//
// Aditiva e idempotente: nada de dados, campos ou índices são alterados.
// ============================================================================
migrate(
  (app) => {
    let midia = null
    try {
      midia = app.findCollectionByNameOrId('whatsapp_media_files')
    } catch (err) {
      console.log('[0163] coleção whatsapp_media_files não encontrada — nada a fazer')
      return
    }
    const LEITURA_AUTH = "@request.auth.id != ''"
    // Idempotência: se a leitura já exige autenticação, sai sem tocar.
    if (midia.listRule === LEITURA_AUTH && midia.viewRule === LEITURA_AUTH) {
      console.log('[0163] whatsapp_media_files já exige autenticação na leitura — nada a fazer')
      return
    }
    midia.listRule = LEITURA_AUTH
    midia.viewRule = LEITURA_AUTH
    // Escrita permanece como está ("" = pública; hooks não passam por regras).
    app.save(midia)
    console.log('[0163] whatsapp_media_files: listRule/viewRule = "@request.auth.id != \'\'"')
  },
  (app) => {
    // Down: volta ao estado anterior (leitura pública, "" em tudo).
    try {
      const midia = app.findCollectionByNameOrId('whatsapp_media_files')
      midia.listRule = ''
      midia.viewRule = ''
      app.save(midia)
    } catch (_) {}
  },
)
