// REGISTRO TEMPORÁRIO — registra um número no WhatsApp Cloud API.
//
// O número verificado no WhatsApp Manager ainda não envia porque a Meta exige
// uma chamada POST /{phone_number_id}/register, que NÃO existe na interface.
// O PIN vem do segredo WHATSAPP_CELULAR_PIN: ele nunca passa pela rota, pelo
// chat nem pelo código.
//
// Limite da Meta: 10 registros por número a cada 72 horas. Se estourar, o
// número fica travado por 72 horas — por isso esta rota NÃO repete sozinha e
// recusa rodar se o número já estiver CONNECTED.
//
// REMOVER depois do registro.

// Envio real de teste por um número específico. Fica no mesmo arquivo do
// registro porque é o par natural dele: registrar sem enviar não prova nada.
routerAdd('POST', '/backend/v1/whatsapp/envio-teste-r5t1', (e) => {
  try {
    let token = ''
    try {
      token = ($secrets.get('WHATSAPP_TOKEN') || '').trim()
    } catch (_) {}
    if (!token) token = ($os.getenv('WHATSAPP_TOKEN') || '').trim()
    if (!token) return e.json(200, { ok: false, erro: 'WHATSAPP_TOKEN ausente' })

    const corpo = e.requestInfo().body || {}
    const pnid = ('' + (corpo.pnid || '')).replace(/\D/g, '')
    let para = ('' + (corpo.para || '')).replace(/\D/g, '')
    if (!pnid) return e.json(200, { ok: false, erro: 'pnid é obrigatório' })
    if (!para) return e.json(200, { ok: false, erro: 'para é obrigatório' })
    if (para.length === 10 || para.length === 11) para = '55' + para

    const texto =
      ('' + (corpo.texto || '')).slice(0, 300) || 'Teste de conexao do numero da escola.'

    const r = $http.send({
      url: 'https://graph.facebook.com/v21.0/' + pnid + '/messages',
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: para,
        type: 'text',
        text: { preview_url: false, body: texto },
      }),
      timeout: 25,
    })

    const c = r.json || {}
    const erroMeta = c.error || null
    return e.json(200, {
      ok: r.statusCode >= 200 && r.statusCode < 300,
      status_http: r.statusCode,
      destinatario: para.slice(0, 4) + '****' + para.slice(-4),
      id_mensagem: c.messages && c.messages[0] ? c.messages[0].id : '',
      erro: erroMeta ? erroMeta.message || '' : '',
      codigo: erroMeta ? erroMeta.code || 0 : 0,
      detalhe: erroMeta ? erroMeta.error_data || {} : {},
    })
  } catch (err) {
    return e.json(200, { ok: false, erro: err.message })
  }
})

// Valida a QUAL APP pertence o App Secret guardado.
//
// A assinatura do webhook só bate se o segredo for do app que envia o evento.
// O jeito de provar isso sem expor o segredo: pedir um token de aplicativo com
// client_id + client_secret. Se o par estiver certo, a Meta devolve um token;
// se o segredo for de outro app, recusa. Assim descobrimos o descompasso sem
// que o segredo saia do servidor.
routerAdd('POST', '/backend/v1/whatsapp/validar-secret-h2p6', (e) => {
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
        resultados.push({
          app_id: appId,
          confere: r.statusCode === 200 && Boolean(c.access_token),
          status: r.statusCode,
          erro: c.error ? c.error.message || '' : '',
        })
      } catch (err) {
        resultados.push({ app_id: appId, confere: false, status: 0, erro: err.message })
      }
    }

    return e.json(200, {
      ok: true,
      secret_bytes: secret.length,
      resultados: resultados,
      conclusao: resultados.some((x) => x.confere)
        ? 'O segredo pertence a um dos apps testados.'
        : 'O segredo NÃO pertence a nenhum dos apps testados — é de outro app.',
    })
  } catch (err) {
    return e.json(200, { ok: false, erro: err.message })
  }
})

routerAdd('POST', '/backend/v1/whatsapp/registrar-numero-q7w2', (e) => {
  try {
    let token = ''
    try {
      token = ($secrets.get('WHATSAPP_TOKEN') || '').trim()
    } catch (_) {}
    if (!token) token = ($os.getenv('WHATSAPP_TOKEN') || '').trim()
    if (!token) return e.json(200, { ok: false, erro: 'WHATSAPP_TOKEN ausente' })

    let pin = ''
    try {
      pin = ($secrets.get('WHATSAPP_CELULAR_PIN') || '').trim()
    } catch (_) {}
    if (!pin) pin = ($os.getenv('WHATSAPP_CELULAR_PIN') || '').trim()
    if (!/^\d{6}$/.test(pin)) {
      return e.json(200, { ok: false, erro: 'PIN ausente ou fora do formato de 6 dígitos' })
    }

    const info = e.requestInfo()
    const corpo = info.body || {}
    const pnid = ('' + (corpo.pnid || '')).replace(/\D/g, '')
    if (!pnid) return e.json(200, { ok: false, erro: 'pnid é obrigatório' })

    const graph = (caminho, metodo, dados) => {
      try {
        const opcoes = {
          url: 'https://graph.facebook.com/v21.0' + caminho,
          method: metodo,
          headers: {
            Authorization: 'Bearer ' + token,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          timeout: 25,
        }
        if (dados) opcoes.body = JSON.stringify(dados)
        const r = $http.send(opcoes)
        return { status: r.statusCode, corpo: r.json || {} }
      } catch (err) {
        return { status: 0, corpo: { erro: err.message } }
      }
    }

    // Estado antes: se já está CONNECTED, não registra de novo — cada chamada
    // consome uma das 10 tentativas da janela de 72 horas.
    const antes = graph(
      '/' + pnid + '?fields=id,status,code_verification_status,platform_type',
      'GET',
    )
    const dadosAntes = antes.corpo || {}
    if (dadosAntes.status === 'CONNECTED') {
      return e.json(200, {
        ok: true,
        ja_estava_registrado: true,
        status: dadosAntes.status,
        plataforma: dadosAntes.platform_type || '',
        mensagem: 'O número já está registrado e conectado. Nada foi feito.',
      })
    }
    if (dadosAntes.code_verification_status !== 'VERIFIED') {
      return e.json(200, {
        ok: false,
        erro: 'O número ainda não tem a verificação de posse concluída.',
        verificacao_codigo: dadosAntes.code_verification_status || '',
        mensagem: 'Verifique o número no WhatsApp Manager antes de registrar.',
      })
    }

    const reg = graph('/' + pnid + '/register', 'POST', {
      messaging_product: 'whatsapp',
      pin: pin,
    })

    const c = reg.corpo || {}
    const resposta = {
      ok: reg.status >= 200 && reg.status < 300 && c.success === true,
      status_http: reg.status,
      sucesso_meta: c.success === true,
      erro: c.error ? c.error.message || '' : '',
      codigo: c.error ? c.error.code || 0 : 0,
      detalhe: c.error ? c.error.error_data || {} : {},
    }

    // Estado depois: confirma se realmente conectou.
    const depois = graph('/' + pnid + '?fields=id,status,platform_type,quality_rating', 'GET')
    const dadosDepois = depois.corpo || {}
    resposta.status_depois = dadosDepois.status || ''
    resposta.plataforma_depois = dadosDepois.platform_type || ''
    resposta.qualidade_depois = dadosDepois.quality_rating || ''

    return e.json(200, resposta)
  } catch (err) {
    return e.json(200, { ok: false, erro: err.message })
  }
})
