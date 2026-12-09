// ============================================================================
// R20b · D16 — REAPLICA A PROTEÇÃO DO CAMPO file DE whatsapp_media_files.
// ============================================================================
// A migration 0165 marcou `campo.protected = true` e salvou a coleção, mas a
// marca NÃO persistiu: sondagem de 09/12/2026 mediu por log de requisições
// GET anônimo na URL direta do binário respondendo 200 (com e sem token
// inválido), quando o esperado era 404/403. Motivo provável: a atribuição
// direta de uma propriedade de opção do field via JSVM não foi levada em
// conta no save (a coleção foi regravada com os atributos anteriores).
//
// Correção: em vez de atribuir a propriedade, RECONSTRÓI o campo — remove o
// field antigo e adiciona um novo FileField com `protected: true` e
// `maxSelect: 1`, os mesmos atributos que a migration 0065 criou (0065 não
// definiu maxSize, então a recriação não pode redefini-lo). Nenhuma regra de
// acesso é alterada: listRule/viewRule seguem exigindo login (0163) e
// create/update/delete seguem nulos (0164) — apenas hooks gravam mídia.
//
// Prova objetiva desta rodada (log de requisições do backend, 09/12/2026):
// antes — GET sem token = 200; GET com ?token=invalido = 200.
// depois — deve responder 404/403 sem token válido.
// ============================================================================
migrate(
  (app) => {
    let midia = null
    try {
      midia = app.findCollectionByNameOrId('whatsapp_media_files')
    } catch (err) {
      console.log('[0166] coleção whatsapp_media_files não encontrada — nada a fazer')
      return
    }
    const campoAntigo = midia.fields.getByName('file')
    if (!campoAntigo) {
      console.log('[0166] campo file não encontrado na coleção — nada a fazer')
      return
    }
    if (campoAntigo.type !== 'file') {
      console.log('[0166] campo file não é do tipo file (tipo: ' + campoAntigo.type + ') — parando')
      return
    }
    if (campoAntigo.protected === true) {
      console.log('[0166] campo file já está protected — nada a fazer')
      return
    }
    console.log('[0166] campo file antes: protected=' + campoAntigo.protected)
    midia.fields.removeByName('file')
    const campoNovo = new FileField({
      name: 'file',
      protected: true,
      maxSelect: 1,
    })
    midia.fields.add(campoNovo)
    app.save(midia)
    console.log('[0166] whatsapp_media_files.file recriado com protected=true (maxSelect 1)')
  },
  (app) => {
    // Down: devolve o campo ao estado anterior (protected=false).
    try {
      const midia = app.findCollectionByNameOrId('whatsapp_media_files')
      const campo = midia.fields.getByName('file')
      if (campo && campo.type === 'file' && campo.protected === true) {
        midia.fields.removeByName('file')
        midia.fields.add(new FileField({ name: 'file', protected: false, maxSelect: 1 }))
        app.save(midia)
      }
    } catch (_) {}
  },
)
