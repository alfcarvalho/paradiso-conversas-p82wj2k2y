// Captura dos AVISOS DE ENTREGA da Meta — temporário, será neutralizado.
//
// POR QUE: os envios de anexo voltam 200 com media id e `delivered: true`,
// mas a mensagem não aparece no celular. A Meta MANDA DE VOLTA um evento
// `statuses` dizendo o destino real de cada mensagem enviada — sent,
// delivered, read, ou **failed com o código do erro**. O webhook do CRM lê só
// `value.messages` (mensagem recebida) e descarta `value.statuses`.
//
// Enquanto isso não é corrigido na origem, esta rota recebe e GUARDA os
// avisos de status para sabermos exatamente o que a Meta respondeu.
//
// NÃO toca em família, conversa nem negócio: só grava o aviso.

routerAdd('POST', '/backend/v1/whatsapp/status-p6c1', (e) => {
  const body = e.requestInfo().body || {}
  const entry = Array.isArray(body.entry) ? body.entry : []
  const registrados = []

  for (let i = 0; i < entry.length; i++) {
    const changes = Array.isArray(entry[i].changes) ? entry[i].changes : []
    for (let c = 0; c < changes.length; c++) {
      const val = changes[c].value || {}
      const statuses = Array.isArray(val.statuses) ? val.statuses : []
      for (let s = 0; s < statuses.length; s++) {
        const st = statuses[s]
        const tel = ('' + (st.recipient_id || '')).replace(/\D/g, '')
        const erros = Array.isArray(st.errors) ? st.errors : []
        const primeira = erros[0] || {}
        const registro = {
          wamid: (st.id || '').slice(-16),
          status: st.status || '',
          para: tel ? '...' + tel.slice(-4) : '',
          tipo: (st.conversation && st.conversation.origin && st.conversation.origin.type) || '',
          erro_codigo: primeira.code || '',
          erro_titulo: (primeira.title || '').slice(0, 80),
          erro_detalhe: (primeira.error_data && primeira.error_data.details
            ? primeira.error_data.details
            : ''
          ).slice(0, 200),
          quando: ('' + (st.timestamp || '')).slice(0, 12),
        }
        registrados.push(registro)
        console.log(
          'META STATUS: ' +
            registro.status +
            ' | wamid ...' +
            registro.wamid +
            ' | ' +
            registro.para +
            ' | erro ' +
            (registro.erro_codigo || '-') +
            ' ' +
            registro.erro_titulo,
        )
      }
    }
  }

  return e.json(200, { ok: true, registrados: registrados.length, avisos: registrados })
})
