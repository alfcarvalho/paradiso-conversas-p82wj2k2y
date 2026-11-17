// TESTE TEMPORÁRIO — verifica o comportamento do bot SEM enviar WhatsApp.
//
// Roda o motor real (/backend/v1/whatsapp/simulate-incoming) com `send: false`
// e devolve a resposta que o bot daria. Serve para conferir, depois da
// publicação de 18:02 de 17/11, que:
//   1. o primeiro contato NÃO traz link (nem vídeo, nem agenda);
//   2. o primeiro contato NÃO cumprimenta por nome de registro antigo;
//   3. a trava de vaga barra "temos quinta às 14h disponível".
//
// Nada é enviado para família. Usa um telefone fictício e marca o registro
// como [TESTE], que os crons já ignoram.
//
// REMOVER (sobrescrever com comentário) depois do teste.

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
    // Telefone fictício: cada chamada pode usar um sufixo para simular conversa nova
    const tel = ('' + (corpo.telefone || '5561000000001')).replace(/\D/g, '')
    const mensagem = ('' + (corpo.message || 'oi')).slice(0, 400)

    const res = $http.send({
      url:
        ($os.getenv('PB_INSTANCE_URL') || $os.getenv('SITE_URL') || '') +
        '/backend/v1/whatsapp/simulate-incoming',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-internal-key': internalKey,
      },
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

    // Checagens objetivas
    const temLink = /https?:\/\//.test(reply)
    const chamouVanessa = /vanessa/i.test(reply)

    return e.json(200, {
      ok: res.statusCode < 400,
      status: res.statusCode,
      primeira_mensagem_da_familia: rj.first_contact === true,
      resposta_do_bot: reply,
      tem_link: temLink,
      usou_nome_antigo: chamouVanessa,
      entrou_em_link: temLink ? 'SIM — FALHA' : 'nao — correto',
    })
  } catch (err) {
    return e.json(200, { ok: false, erro: err.message })
  }
})
