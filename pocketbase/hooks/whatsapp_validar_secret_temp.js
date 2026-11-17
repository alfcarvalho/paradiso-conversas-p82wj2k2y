// VALIDAÇÃO TEMPORÁRIA — o App Secret guardado pertence a qual app da Meta?
//
// A assinatura do webhook só fecha se o segredo for do app que envia o evento.
// O teste decisivo: pedir um token de aplicativo com client_id + client_secret.
// Se o par estiver certo, a Meta devolve um token; se o segredo for de outro
// app, recusa com "Error validating client secret".
//
// O segredo nunca sai do servidor nem aparece na resposta.
// REMOVER depois da validação.

routerAdd('POST', '/backend/v1/whatsapp/conferir-chave-app-h2p6', (e) => {
  try {
    let secret = ''
    try {
      secret = ($secrets.get('WHATSAPP_APP_SECRET') || '').trim()
    } catch (_) {}
    if (!secret) secret = ($os.getenv('WHATSAPP_APP_SECRET') || '').trim()
    if (!secret) return e.json(200, { ok: false, erro: 'WHATSAPP_APP_SECRET ausente' })

    const corpo = e.requestInfo().body || {}
    const candidatos =
      Array.isArray(corpo.app_ids) && corpo.app_ids.length
        ? corpo.app_ids.map((x) => ('' + x).trim())
        : ['1144528935106246']

    const resultados = []
    let tokenObtido = ''
    for (let i = 0; i < candidatos.length; i++) {
      const appId = candidatos[i]
      if (!/^\d+$/.test(appId)) continue
      try {
        const r = $http.send({
          url:
            'https://graph.facebook.com/v21.0/oauth/access_token' +
            '?grant_type=client_credentials' +
            '&client_id=' +
            encodeURIComponent(appId) +
            '&client_secret=' +
            encodeURIComponent(secret),
          method: 'GET',
          headers: { Accept: 'application/json' },
          timeout: 20,
        })
        const c = r.json || {}
        const confere = r.statusCode === 200 && Boolean(c.access_token)
        if (confere) tokenObtido = c.access_token
        resultados.push({
          app_id: appId,
          confere: confere,
          status: r.statusCode,
          erro: c.error ? c.error.message || '' : '',
          // Só informa se veio token; o valor em si não volta na resposta.
          tem_token: confere,
        })
      } catch (err) {
        resultados.push({ app_id: appId, confere: false, status: 0, erro: err.message })
      }
    }

    // Se o segredo confere com algum app, aproveitamos o token de aplicativo
    // para ler o nome do app — assim confirmamos QUAL app é, não só que fecha.
    let appConfirmado = null
    if (tokenObtido) {
      try {
        const r2 = $http.send({
          url: 'https://graph.facebook.com/v21.0/me?fields=id,name,link',
          method: 'GET',
          headers: { Authorization: 'Bearer ' + tokenObtido, Accept: 'application/json' },
          timeout: 20,
        })
        appConfirmado = r2.json && !r2.json.error ? r2.json : null
      } catch (_) {}
    }

    const algumConfere = resultados.some((x) => x.confere)
    return e.json(200, {
      ok: true,
      secret_bytes: secret.length,
      resultados: resultados,
      app_confirmado: appConfirmado,
      conclusao: algumConfere
        ? 'A chave pertence a um dos apps testados.'
        : 'A chave NÃO pertence a nenhum dos apps testados — é de outro app.',
    })
  } catch (err) {
    return e.json(200, { ok: false, erro: err.message })
  }
})
