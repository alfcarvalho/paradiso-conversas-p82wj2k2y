// TESTE — temporário, será neutralizado.
//
// Prova que o motor do bot voltou a responder depois do TDZ de 19/11.
// Chama o motor como o webhook chama, com `send: false` — NÃO envia mensagem
// a ninguém e NÃO grava nada.

routerAdd('POST', '/backend/v1/public/teste-motor-s9d4', (e) => {
  const body = e.requestInfo().body || {}
  const out = { casos: [] }

  let chave = ''
  try {
    chave = ($secrets.get('BOT_INTERNAL_KEY') || '').trim()
  } catch (_) {}
  if (!chave) chave = ($os.getenv('BOT_INTERNAL_KEY') || '').trim()

  const telefones = Array.isArray(body.telefones) ? body.telefones : []
  const frase = body.frase || 'oi, tudo bem?'

  for (let i = 0; i < telefones.length; i++) {
    const tel = ('' + telefones[i]).replace(/\D/g, '')
    try {
      const r = $http.send({
        url:
          'https://crm-de-vendas-comercial-5ac50.shrd02.internal.goskip.dev' +
          '/backend/v1/whatsapp/simulate-incoming',
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-internal-key': chave },
        body: JSON.stringify({
          team_id: '3oa9s5vp8qv4wsu',
          phone_number: tel,
          message: frase,
          family_name: 'Teste Interno',
          send: false,
        }),
        timeout: 90,
      })
      const j = r.json || {}
      out.casos.push({
        telefone: '...' + tel.slice(-4),
        status: r.statusCode,
        respondeu: Boolean((j.reply || '').length),
        erro: j.error || j.details || '',
        texto: (j.reply || '').slice(0, 240),
      })
    } catch (err) {
      out.casos.push({ telefone: '...' + tel.slice(-4), falhou: err.message })
    }
  }

  return e.json(200, out)
})
