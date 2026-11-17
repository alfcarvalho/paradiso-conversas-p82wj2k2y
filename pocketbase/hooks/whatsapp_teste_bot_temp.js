// TESTE TEMPORÁRIO — verifica o comportamento do bot SEM enviar WhatsApp.
// Roda o motor real com send:false e devolve a resposta. REMOVER depois.

routerAdd('POST', '/backend/v1/whatsapp/teste-bot-n7q2', (e) => {
  try {
    let internalKey = ''
    try {
      internalKey = ($secrets.get('BOT_INTERNAL_KEY') || '').trim()
    } catch (_) {}
    if (!internalKey) internalKey = ($os.getenv('BOT_INTERNAL_KEY') || '').trim()
    if (!internalKey) return e.json(200, { ok: false, erro: 'BOT_INTERNAL_KEY ausente' })

    const corpo = e.requestInfo().body || {}
    const teamId = ('' + (corpo.team_id || '3oa9s5vp8qv4wsu')).trim()
    const tel = ('' + (corpo.telefone || '5561000000001')).replace(/\D/g, '')
    const mensagem = ('' + (corpo.message || 'oi')).slice(0, 400)

    const res = $http.send({
      url:
        ($os.getenv('PB_INSTANCE_URL') || $os.getenv('SITE_URL') || '') +
        '/backend/v1/whatsapp/simulate-incoming',
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-internal-key': internalKey },
      body: JSON.stringify({
        team_id: teamId,
        phone_number: tel,
        message: mensagem,
        family_name: 'Vanessa Teste [TESTE]',
        send: false,
        internal_key: internalKey,
      }),
      timeout: 90,
    })

    const rj = res.json || {}
    const reply = ('' + (rj.reply || rj.message || '')).trim()
    const temLink = /https?:\/\//.test(reply)
    const chamouVanessa = /vanessa/i.test(reply)

    return e.json(200, {
      ok: res.statusCode < 400,
      status: res.statusCode,
      resposta_do_bot: reply,
      tem_link: temLink,
      usou_nome_antigo: chamouVanessa,
    })
  } catch (err) {
    return e.json(200, { ok: false, erro: err.message })
  }
})
