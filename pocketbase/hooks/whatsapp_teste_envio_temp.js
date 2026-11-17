// TESTE TEMPORÁRIO — envio real por um número específico da conta.
//
// Depois do registro do celular, o único jeito de saber que a conexão está de
// pé é mandar uma mensagem de verdade e ler o retorno. Serve também para
// separar os dois bloqueios possíveis: número não registrado (133010) e conta
// sem forma de pagamento válida (141006).
//
// REMOVER depois do teste.

routerAdd('POST', '/backend/v1/whatsapp/teste-envio-x4b8', (e) => {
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
