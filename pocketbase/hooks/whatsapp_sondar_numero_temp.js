// SONDAGEM TEMPORÁRIA — qual formato deste número existe no WhatsApp?
//
// O cadastro na Meta mostra +55 61 9888-0026 (oito dígitos após o DDD). O
// celular brasileiro costuma ter nove (9 + oito). Antes de mexer em qualquer
// coisa, é preciso saber QUAL número existe de fato: apagar um número na Meta
// é irreversível e exige nova verificação por SMS.
//
// O teste é o único jeito honesto: mandar uma mensagem de verdade para cada
// candidato e ler o erro da Meta. Número que não está no WhatsApp devolve
// 131026 ("Message undeliverable") / "recipient not on WhatsApp".
//
// Envia do número FIXO (que funciona) para o candidato: assim o teste não
// depende do próprio número investigado.
//
// REMOVER depois.

routerAdd('POST', '/backend/v1/whatsapp/sondar-numero-z8k3', (e) => {
  try {
    let token = ''
    try {
      token = ($secrets.get('WHATSAPP_TOKEN') || '').trim()
    } catch (_) {}
    if (!token) token = ($os.getenv('WHATSAPP_TOKEN') || '').trim()
    if (!token) return e.json(200, { ok: false, erro: 'WHATSAPP_TOKEN ausente' })

    // Envia do fixo: é o número que já envia e recebe com certeza.
    let de = ''
    try {
      de = ($secrets.get('WHATSAPP_PHONE_NUMBER_ID_CAMPANHA') || '').trim()
    } catch (_) {}
    if (!de) de = '1486911287828970'

    const corpo = e.requestInfo().body || {}
    const candidatos = Array.isArray(corpo.numeros) ? corpo.numeros : []
    if (!candidatos.length) return e.json(200, { ok: false, erro: 'numeros é obrigatório' })

    const texto = ('' + (corpo.texto || '')).slice(0, 200) || 'Verificacao de numero da escola.'

    const resultados = []
    for (let i = 0; i < candidatos.length; i++) {
      const bruto = ('' + candidatos[i]).replace(/\D/g, '')
      if (!bruto) continue
      try {
        const r = $http.send({
          url: 'https://graph.facebook.com/v21.0/' + de + '/messages',
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + token,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: bruto,
            type: 'text',
            text: { preview_url: false, body: texto },
          }),
          timeout: 25,
        })
        const c = r.json || {}
        const erro = c.error || null
        const msgErro = erro ? erro.message || '' : ''
        // Um erro de "não está no WhatsApp" prova que o número NÃO existe.
        const inexistente =
          msgErro.toLowerCase().indexOf('not on whatsapp') !== -1 ||
          msgErro.toLowerCase().indexOf('undeliverable') !== -1 ||
          (erro && (erro.code === 131026 || erro.code === 133010))

        resultados.push({
          numero: bruto.slice(0, 4) + '****' + bruto.slice(-4),
          digitos: bruto.length,
          aceito_pela_meta: r.statusCode >= 200 && r.statusCode < 300,
          enviado: Boolean(c.messages && c.messages[0] && c.messages[0].id),
          existe_no_whatsapp: inexistente ? false : r.statusCode < 300,
          codigo_erro: erro ? erro.code || 0 : 0,
          detalhe: msgErro,
        })
      } catch (err) {
        resultados.push({ numero: bruto, erro_rede: err.message })
      }
    }

    return e.json(200, { ok: true, enviado_de: de, resultados: resultados })
  } catch (err) {
    return e.json(200, { ok: false, erro: err.message })
  }
})
