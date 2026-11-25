// ============================================================================
// NÚMEROS DE ORIGEM DO WHATSAPP DO TIME (25/11/2026, revisada 26/11 — 18b-2)
//
// O DEFEITO
//   A tela de Conversas lia `whatsapp_settings` DIRETO pelo cliente PocketBase
//   para saber quais números são do time (o indicador colorido de origem:
//   principal × anúncios). A coleção está com listRule/viewRule em `null`, então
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
//     -> { ok, principal, familia,
//          display_principal, display_anuncios,
//          erros: { principal?, anuncios? } }
//   IDs dos dois números + telefones de EXIBIÇÃO. Nenhum token, nenhum
//   segredo, nenhum telefone de família.
//
// TELEFONE REAL (18b-2)
//   O banco guarda só IDs internos da Meta. A cada chamada, para cada ID
//   preenchido, consulta a Graph API:
//     GET https://graph.facebook.com/v21.0/{phone_number_id}?fields=display_phone_number
//   com o access_token do time (whatsapp_settings) e grava o resultado em
//   display_phone_number_principal / display_phone_number_anuncios.
//   Se a Graph falhar para UM número, devolve o outro (gravado ou não) e
//   registra o motivo em `erros` + console.log — a rota NUNCA dá 500 por
//   causa de um número só.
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
    let displayPrincipal = ''
    let displayAnuncios = ''
    let rec = null
    try {
      const recs = $app.findRecordsByFilter('whatsapp_settings', 'team = {:t}', '-updated', 1, 0, {
        t: teamId,
      })
      if (recs.length > 0) rec = recs[0]
    } catch (_) {}

    if (rec) {
      principal = (rec.getString('phone_number_id') || '').trim()
      familia = (rec.getString('phone_number_id_familia') || '').trim()
      // Últimos valores gravados (fallback se a Graph falhar agora).
      displayPrincipal = (rec.getString('display_phone_number_principal') || '').trim()
      displayAnuncios = (rec.getString('display_phone_number_anuncios') || '').trim()

      // Token do time: a própria whatsapp_settings (mesmo padrão dos outros
      // hooks — secrets → env → coleção; aqui a coleção já está na mão).
      let token = ''
      try {
        token = ($secrets.get('WHATSAPP_TOKEN') || '').trim()
      } catch (_) {}
      if (!token) token = ($os.getenv('WHATSAPP_TOKEN') || '').trim()
      if (!token) token = (rec.getString('access_token') || '').trim()

      const erros = {}

      // Consulta display_phone_number na Graph e grava no registro.
      // Falha em UM número não derruba a rota nem o outro número.
      const buscarDisplay = (pid, campo, chave) => {
        if (!pid || !token) return
        try {
          const res = $http.send({
            url:
              'https://graph.facebook.com/v21.0/' +
              encodeURIComponent('' + pid) +
              '?fields=display_phone_number',
            method: 'GET',
            headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
            timeout: 25,
          })
          let disp = ''
          try {
            disp = '' + ((res.json || {}).display_phone_number || '')
          } catch (_) {}
          disp = disp.trim()
          if (res.statusCode >= 200 && res.statusCode < 300 && disp) {
            if (disp !== rec.getString(campo)) {
              rec.set(campo, disp)
              $app.save(rec)
            }
            if (chave === 'principal') displayPrincipal = disp
            else displayAnuncios = disp
          } else {
            const motivo =
              'Graph ' + res.statusCode + (disp ? ': ' + disp : ': sem display_phone_number')
            erros[chave] = motivo
            console.log('whatsapp/numeros: falha Graph (' + chave + '): ' + motivo)
          }
        } catch (errG) {
          erros[chave] = errG.message
          console.log('whatsapp/numeros: erro Graph (' + chave + '): ' + errG.message)
        }
      }

      // RUN 19 — ORDEM DOS CAMPOS CONFIRMADA PELO USUÁRIO (26/11):
      // phone_number_id (principal) é o número com final 0026 e
      // phone_number_id_familia é o dos anúncios (final 9680). A versão 18b-2
      // gravava as DISPLAYS nos campos trocados — a legenda de /conversas
      // mostrava "Principal (61 3199-9680)", invertido. Esta ordem corrige a
      // gravação; a troca dos valores já gravados é feita 1x pela rota
      // reparar-legenda (sem migration de dados).
      buscarDisplay(principal, 'display_phone_number_principal', 'principal')
      buscarDisplay(familia, 'display_phone_number_anuncios', 'anuncios')
      try {
        const dispP = (rec.getString('display_phone_number_principal') || '').trim()
        const dispA = (rec.getString('display_phone_number_anuncios') || '').trim()
        if (dispP && dispA && dispP === dispA) {
          console.log('whatsapp/numeros: ALERTA — displays iguais, conferir inversion')
        }
      } catch (_) {}

      const temErro = Object.keys(erros).length > 0
      return e.json(200, {
        ok: true,
        principal: principal,
        familia: familia,
        display_principal: displayPrincipal,
        display_anuncios: displayAnuncios,
        erros: temErro ? erros : undefined,
      })
    }

    // Sem whatsapp_settings para o time: devolve vazio (não é erro da rota).
    return e.json(200, {
      ok: true,
      principal: '',
      familia: '',
      display_principal: '',
      display_anuncios: '',
    })
  } catch (err) {
    return e.json(500, { ok: false, erro: err.message })
  }
})
