// TESTE DO BOT REAL — NEUTRALIZAR depois.
//
// Roda o motor de ponta a ponta (preview, sem gravar e sem enviar) e devolve
// a resposta que a família receberia. Serve para provar que a IA voltou e que
// o bot responde de verdade, não com a mensagem de fallback.

routerAdd('POST', '/backend/v1/whatsapp/teste-bot-real-h4t8', (e) => {
  try {
    const body = e.requestInfo().body || {}
    let k = ''
    try {
      k = ($secrets.get('BOT_INTERNAL_KEY') || '').trim()
    } catch (_) {}
    if (!k) {
      try {
        k = ($os.getenv('BOT_INTERNAL_KEY') || '').trim()
      } catch (_) {}
    }
    if (!k) return e.json(200, { ok: false, erro: 'sem BOT_INTERNAL_KEY' })

    const res = $http.send({
      url:
        ($os.getenv('PB_INSTANCE_URL') || $os.getenv('SITE_URL') || '') +
        '/backend/v1/whatsapp/simulate-incoming',
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-internal-key': k },
      body: JSON.stringify({
        team_id: '3oa9s5vp8qv4wsu',
        phone_number: '' + (body.telefone || '5561988887777'),
        message: '' + (body.mensagem || 'oi, tudo bem?'),
        preview: true,
      }),
      timeout: 90,
    })

    const j = res.json || {}
    const texto = '' + (j.reply || '')
    return e.json(200, {
      ok: true,
      pergunta: '' + (body.mensagem || 'oi, tudo bem?'),
      resposta_do_bot: texto,
      usou_fallback: texto.indexOf('não consegui te responder') !== -1,
      status: res.statusCode,
    })
  } catch (err) {
    return e.json(200, { ok: false, erro: err.message })
  }
})
