// ============================================================================
// NÚMEROS DE ORIGEM DO WHATSAPP DO TIME (25/11/2026)
//
// O DEFEITO
//   A tela de Conversas lia `whatsapp_settings` DIRETO pelo cliente PocketBase
//   para saber quais números são do time (o indicador colorido de origem:
//   principal × família). A coleção está com listRule/viewRule em `null`, então
//   o PocketBase só libera para superusuário. O usuário comum tomava
//   403 "Only superusers can perform this action" e o indicador de origem
//   simplesmente não aparecia — falha silenciosa, ninguém reclamou porque a
//   tela "funcionava".
//
// POR QUE NÃO BASTA LIBERAR A LEITURA DA COLEÇÃO
//   `whatsapp_settings` guarda `access_token`, `app_secret` e `verify_token` —
//   são segredos vivos. Abrir listRule/viewRule para o time colocaria o token
//   da Meta no navegador de qualquer atendente. Segredo não circula.
//
// O QUE ESTA ROTA ENTREGA (só isso)
//   GET /backend/v1/whatsapp/numeros?team_id=...
//     -> { ok, principal, familia }
//   Só dois IDs de número de telefone. Nenhum token, nenhum segredo, nenhum
//   telefone de família.
//
// AUTORIZAÇÃO
//   Usuário logado E membro do time pedido. Sem sessão: 401. Time alheio: 403.
// ============================================================================

routerAdd('GET', '/backend/v1/whatsapp/numeros', (e) => {
  try {
    if (!(e.auth && e.auth.id)) return e.unauthorizedError('Não autorizado')

    const info = e.requestInfo()
    const q = info.query || {}
    const teamId = ('' + (q.team_id || '')).trim()
    if (!teamId) return e.json(400, { ok: false, erro: 'team_id é obrigatório' })

    // Só devolve o número de um time de que a pessoa FAZ PARTE.
    let pertence = []
    try {
      pertence = $app.findRecordsByFilter(
        'team_members',
        'team = {:t} && user = {:u}',
        '-created',
        1,
        0,
        { t: teamId, u: e.auth.id },
      )
    } catch (_) {
      pertence = []
    }
    if (pertence.length === 0) return e.forbiddenError('Você não é membro deste time')

    let principal = ''
    let familia = ''
    try {
      const recs = $app.findRecordsByFilter('whatsapp_settings', 'team = {:t}', '-updated', 1, 0, {
        t: teamId,
      })
      if (recs.length > 0) {
        principal = (recs[0].getString('phone_number_id') || '').trim()
        familia = (recs[0].getString('phone_number_id_familia') || '').trim()
      }
    } catch (_) {}

    return e.json(200, { ok: true, principal: principal, familia: familia })
  } catch (err) {
    return e.json(500, { ok: false, erro: err.message })
  }
})
