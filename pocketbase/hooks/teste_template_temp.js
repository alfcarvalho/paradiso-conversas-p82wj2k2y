// TESTE — temporário, será neutralizado.
//
// Envia UM template aprovado para um número, pelo caminho de produção
// (mesma montagem de payload de whatsapp_nova_conversa: componentes com
// BODY e parâmetros). Serve para provar que o template sai e — mais
// importante — que as VARIÁVEIS chegam preenchidas.
//
// Só envia se o template estiver APPROVED na Meta. PENDING não é enviável.

routerAdd('POST', '/backend/v1/public/teste-template-w2q9', (e) => {
  const body = e.requestInfo().body || {}
  const nomeTpl = ('' + (body.template || '')).trim()
  const destino = ('' + (body.phone || '5561999288607')).replace(/\D/g, '')
  const valores = Array.isArray(body.values) ? body.values : []
  const out = { template: nomeTpl, destino: '...' + destino.slice(-4), valores: valores }

  let token = ''
  let pnid = ''
  try {
    token = ($secrets.get('WHATSAPP_TOKEN') || '').trim()
    pnid = ($secrets.get('WHATSAPP_PHONE_NUMBER_ID_FAMILIA') || '').trim()
  } catch (_) {}
  if (!token) token = ($os.getenv('WHATSAPP_TOKEN') || '').trim()
  if (!pnid) pnid = ($os.getenv('WHATSAPP_PHONE_NUMBER_ID') || '').trim()

  const componentes = []
  if (valores.length > 0) {
    const params = []
    for (let i = 0; i < valores.length; i++) params.push({ type: 'text', text: '' + valores[i] })
    componentes.push({ type: 'body', parameters: params })
  }

  try {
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
        to: destino,
        type: 'template',
        template: {
          name: nomeTpl,
          language: { code: 'pt_BR' },
          components: componentes,
        },
      }),
      timeout: 45,
    })
    const j = r.json || {}
    out.status = r.statusCode
    out.wamid = j.messages ? (j.messages[0] || {}).id || '' : ''
    out.erro = j.error || null
  } catch (err) {
    out.falhou = err.message
  }

  return e.json(200, out)
})
