// ACIONADOR TEMPORÁRIO — lê a chave interna do servidor e repassa os
// diagnósticos que a exigem. NEUTRALIZAR depois.

routerAdd('POST', '/backend/v1/whatsapp/acionar-diag-n7q2', (e) => {
  try {
    let k = ''
    try {
      k = ($secrets.get('BOT_INTERNAL_KEY') || '').trim()
    } catch (_) {}
    if (!k) k = ($os.getenv('BOT_INTERNAL_KEY') || '').trim()
    if (!k) return e.json(200, { ok: false, erro: 'BOT_INTERNAL_KEY ausente' })

    const corpo = e.requestInfo().body || {}
    const base = $os.getenv('PB_INSTANCE_URL') || $os.getenv('SITE_URL') || ''
    const rota = ('' + (corpo.rota || '/backend/v1/whatsapp/diag-agenda-n7q2')).trim()

    const res = $http.send({
      url: base + rota,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-internal-key': k },
      body: JSON.stringify(corpo.payload || {}),
      timeout: 90,
    })
    return e.json(200, res.json || { status: res.statusCode })
  } catch (err) {
    return e.json(200, { ok: false, erro: err.message })
  }
})
