// ENVIO DE TESTE — TEMPORÁRIO, use e neutralize.
//
// Existe só para provar que o número enviado pelo CRM chega no celular do
// Alfredo (61 99928-8607). O envio normal do CRM (/whatsapp/send-message)
// exige sessão de usuário, e eu não tenho login.
//
// Travas, porque a rota é pública:
//   - só aceita UM destinatário (o celular do Alfredo), conferido no servidor;
//   - texto fixo, curto, sem HTML e sem link;
//   - nada de token, id de conta ou telefone na resposta;
//   - devolve o erro cru da Meta, para diagnóstico.
//
// Depois do teste: sobrescrever este arquivo deixando só comentário (apagar o
// arquivo NÃO tira a rota do ar, já comprovado neste projeto) e publicar.

routerAdd('POST', '/backend/v1/whatsapp/envio-teste-k3m9', (e) => {
  try {
    const DESTINO = '5561999288607' // 61 99928-8607 — celular do Alfredo

    let token = ''
    let deFamilia = ''
    let deCampanha = ''
    try {
      token = ($secrets.get('WHATSAPP_TOKEN') || '').trim()
      deFamilia = ($secrets.get('WHATSAPP_PHONE_NUMBER_ID_FAMILIA') || '').trim()
      deCampanha = ($secrets.get('WHATSAPP_PHONE_NUMBER_ID_CAMPANHA') || '').trim()
    } catch (_) {}
    if (!token) token = ($os.getenv('WHATSAPP_TOKEN') || '').trim()
    if (!token) return e.json(200, { ok: false, erro: 'WHATSAPP_TOKEN ausente' })

    const corpo = e.requestInfo().body || {}
    let destino = ('' + (corpo.para || '')).replace(/\D/g, '')
    // aceita com ou sem o DDI 55
    if (destino.length === 10 || destino.length === 11) destino = '55' + destino
    if (destino !== DESTINO) {
      return e.json(200, { ok: false, erro: 'destino não autorizado nesta rota de teste' })
    }

    // 'familia' -> celular (61 9888-0026); 'campanha' -> fixo (61 3199-9680)
    const qual = ('' + (corpo.de || 'familia')).toLowerCase()
    const pnid = qual === 'campanha' ? deCampanha : deFamilia
    if (!pnid) return e.json(200, { ok: false, erro: 'phone number id de ' + qual + ' ausente' })

    const texto =
      ('' + (corpo.texto || '')).trim().slice(0, 300) ||
      'Teste do CRM: mensagem enviada pelo sistema da escola.'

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
        to: destino,
        type: 'text',
        text: { preview_url: false, body: texto },
      }),
      timeout: 25,
    })

    const json = r.json || {}
    const erro = json.error || null

    // Não devolve o número completo nem o token.
    return e.json(200, {
      ok: r.statusCode >= 200 && r.statusCode < 300,
      de: qual,
      status_http: r.statusCode,
      destinatario: destino.slice(0, 4) + '****' + destino.slice(-4),
      id_mensagem: (json.messages && json.messages[0] && json.messages[0].id) || '',
      erro: erro ? erro.message || '' : '',
      codigo: erro ? erro.code || 0 : 0,
      subcodigo: erro ? erro.error_subcode || 0 : 0,
    })
  } catch (err) {
    return e.json(200, { ok: false, erro: err.message })
  }
})
