// COMPARA O ANÚNCIO (Meta) COM O QUE CHEGOU NO CRM. NEUTRALIZAR depois.
//
// Pergunta do Alfredo: "muitos cliques nos anúncios, mas não chegaram
// conversas no CRM".
//
// O CRM já provou que recebe tudo o que a Meta entrega: 28 mensagens hoje, 0
// conversas invisíveis, 0 descartadas. Falta o outro lado: o que a Meta diz
// que aconteceu. Se a Meta registra X conversas iniciadas e o webhook recebeu
// X, o problema é de expectativa (clique ≠ conversa). Se a Meta registra X e
// o webhook recebeu menos, há mensagem se perdendo entre a Meta e o CRM.
//
// Lê o token do servidor (nunca devolve o token) e consulta a Insights API.

routerAdd('POST', '/backend/v1/whatsapp/diag-meta-anuncios-r8t3', (e) => {
  try {
    const body = e.requestInfo().body || {}
    const dias = parseInt('' + (body.dias || 7), 10) || 7

    let token = ''
    try {
      token = ($secrets.get('WHATSAPP_TOKEN') || '').trim()
    } catch (_) {}
    if (!token) {
      try {
        token = ($os.getenv('WHATSAPP_TOKEN') || '').trim()
      } catch (_) {}
    }
    if (!token) return e.json(200, { ok: false, erro: 'sem WHATSAPP_TOKEN' })

    const hoje = new Date()
    const desde = new Date(hoje.getTime() - dias * 24 * 60 * 60 * 1000)
    const fmt = (d) => d.toISOString().substring(0, 10)
    const ate = fmt(hoje)
    const de = fmt(desde)

    // --------------------------------------------------------- 1. contas
    // Descobre a conta de anúncios ligada ao negócio do token.
    let contas = []
    try {
      const r = $http.send({
        url:
          'https://graph.facebook.com/v21.0/me/adaccounts?fields=id,name,account_status&access_token=' +
          token,
        method: 'GET',
        timeout: 30,
      })
      const j = r.json || {}
      if (j.data) {
        for (let i = 0; i < j.data.length; i++) {
          contas.push({
            id: j.data[i].id,
            nome: j.data[i].name || '',
            status: j.data[i].account_status,
          })
        }
      } else if (j.error) {
        return e.json(200, {
          ok: false,
          etapa: 'adaccounts',
          erro: j.error.message,
          codigo: j.error.code,
        })
      }
    } catch (errC) {
      return e.json(200, { ok: false, etapa: 'adaccounts', erro: errC.message })
    }

    // ------------------------------------------- 2. ações por anúncio
    //
    // As métricas que importam para esta pergunta:
    //   clicks                        — clique no anúncio
    //   actions:onsite_conversion.messaging_conversation_started_7d
    //                                 — CONVERSA INICIADA no WhatsApp
    // A segunda é a que deveria chegar no CRM. Comparar as duas é a resposta.
    const porAnuncio = []
    const totais = {}
    for (let a = 0; a < contas.length && a < 3; a++) {
      let dados = []
      try {
        const url =
          'https://graph.facebook.com/v21.0/' +
          contas[a].id +
          '/insights?level=ad&fields=ad_id,ad_name,clicks,spend,impressions,actions&time_range=' +
          encodeURIComponent(JSON.stringify({ since: de, until: ate })) +
          '&limit=100&access_token=' +
          token
        const r = $http.send({ url: url, method: 'GET', timeout: 45 })
        const j = r.json || {}
        if (j.data) dados = j.data
        else if (j.error)
          porAnuncio.push({ erro: j.error.message, conta: contas[a].id, codigo: j.error.code })
      } catch (errI) {
        porAnuncio.push({ erro: errI.message, conta: contas[a].id })
      }

      for (let i = 0; i < dados.length; i++) {
        const d = dados[i]
        let conversas = 0
        let outras = []
        const acoes = d.actions || []
        for (let x = 0; x < acoes.length; x++) {
          const tipo = acoes[x].action_type || ''
          const valor = parseInt('' + (acoes[x].value || 0), 10) || 0
          if (tipo.indexOf('messaging_conversation_started') !== -1) conversas += valor
          if (tipo.indexOf('messaging') !== -1 || tipo.indexOf('lead') !== -1)
            outras.push(tipo + '=' + valor)
        }
        const cliques = parseInt('' + (d.clicks || 0), 10) || 0
        totais.cliques = (totais.cliques || 0) + cliques
        totais.conversas = (totais.conversas || 0) + conversas
        porAnuncio.push({
          anuncio_id: d.ad_id,
          nome: (d.ad_name || '').substring(0, 46),
          cliques: cliques,
          conversas_iniciadas: conversas,
          investimento: d.spend || '0',
          impressoes: d.impressions || '0',
          outras_acoes: outras.slice(0, 6),
        })
      }
    }

    return e.json(200, {
      ok: true,
      periodo: { de: de, ate: ate },
      contas_de_anuncio: contas,
      totais: totais,
      anuncios: porAnuncio,
    })
  } catch (err) {
    return e.json(200, { ok: false, erro: err.message })
  }
})
