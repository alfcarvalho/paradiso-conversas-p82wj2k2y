// TESTE TEMPORÁRIO — roda o motor do bot com send:false. REMOVER depois.
routerAdd('POST', '/backend/v1/whatsapp/teste-bot-n7q2', (e) => {
  try {
    let k = ''
    try {
      k = ($secrets.get('BOT_INTERNAL_KEY') || '').trim()
    } catch (_) {}
    if (!k) k = ($os.getenv('BOT_INTERNAL_KEY') || '').trim()
    if (!k) return e.json(200, { ok: false, erro: 'BOT_INTERNAL_KEY ausente' })
    const c = e.requestInfo().body || {}
    const res = $http.send({
      url:
        ($os.getenv('PB_INSTANCE_URL') || $os.getenv('SITE_URL') || '') +
        '/backend/v1/whatsapp/simulate-incoming',
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-internal-key': k },
      body: JSON.stringify({
        team_id: ('' + (c.team_id || '3oa9s5vp8qv4wsu')).trim(),
        phone_number: ('' + (c.telefone || '5561000000001')).replace(/\D/g, ''),
        message: ('' + (c.message || 'oi')).slice(0, 400),
        family_name: 'Vanessa Teste [TESTE]',
        send: false,
        internal_key: k,
      }),
      timeout: 90,
    })
    const rj = res.json || {}
    const reply = ('' + (rj.reply || rj.message || '')).trim()
    return e.json(200, {
      ok: res.statusCode < 400,
      resposta_do_bot: reply,
      tem_link: /https?:\/\//.test(reply),
      usou_nome_antigo: /vanessa/i.test(reply),
    })
  } catch (err) {
    return e.json(200, { ok: false, erro: err.message })
  }
})
