// TESTE CONTROLADO — temporário, será neutralizado.
//
// Envia um áudio de voz pelo MESMO caminho de produção e devolve a resposta
// COMPLETA da Meta no `sendMessage` — incluindo o wamid. Com o wamid em mãos,
// o aviso de entrega (`statuses`) que o webhook agora registra diz o que
// realmente aconteceu com a mensagem.
//
// Também confere o estado do número na Meta antes de enviar: se o número
// estiver com qualidade baixa, restrito ou com limite, isso aparece.

routerAdd('POST', '/backend/v1/public/teste-audio-v2n5', (e) => {
  const body = e.requestInfo().body || {}
  const destino = (body.phone || '5561999288607').replace(/\D/g, '')
  const out = { destino: '...' + destino.slice(-4) }

  let token = ''
  let pnid = ''
  try {
    token = ($secrets.get('WHATSAPP_TOKEN') || '').trim()
    pnid = ($secrets.get('WHATSAPP_PHONE_NUMBER_ID_FAMILIA') || '').trim()
  } catch (_) {}
  if (!token) token = ($os.getenv('WHATSAPP_TOKEN') || '').trim()
  if (!pnid) pnid = ($os.getenv('WHATSAPP_PHONE_NUMBER_ID') || '').trim()

  // 1) Estado do número na Meta ANTES de enviar.
  try {
    const h = $http.send({
      url:
        'https://graph.facebook.com/v21.0/' +
        pnid +
        '?fields=display_phone_number,verified_name,quality_rating,status,code_verification_status,platform_type,throughput,health_status',
      method: 'GET',
      headers: { Authorization: 'Bearer ' + token },
      timeout: 30,
    })
    out.numero = h.json || { status_http: h.statusCode }
  } catch (errH) {
    out.numero = { falhou: errH.message }
  }

  const decodificar = (bruto) => {
    const tabela = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
    let s = ('' + (bruto || '')).trim()
    const virgula = s.indexOf(',')
    if (s.indexOf('base64') !== -1 && virgula !== -1) s = s.slice(virgula + 1)
    s = s
      .replace(/-/g, '+')
      .replace(/_/g, '/')
      .replace(/[^A-Za-z0-9+/=]/g, '')
    const limpo = s.replace(/=+$/, '')
    const pedacos = []
    let acc = ''
    let buf = 0
    let bits = 0
    for (let i = 0; i < limpo.length; i++) {
      const v = tabela.indexOf(limpo[i])
      if (v < 0) continue
      buf = (buf << 6) | v
      bits += 6
      if (bits >= 8) {
        bits -= 8
        acc += String.fromCharCode((buf >> bits) & 0xff)
        if (acc.length >= 8192) {
          pedacos.push(acc)
          acc = ''
        }
      }
    }
    if (acc) pedacos.push(acc)
    return pedacos.join('')
  }

  try {
    const bin = decodificar(body.audio_b64 || '')
    out.bytes = bin.length
    const boundary = '----v' + Date.now()

    const up = $http.send({
      url: 'https://graph.facebook.com/v21.0/' + pnid + '/media',
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'multipart/form-data; boundary=' + boundary,
      },
      body:
        '--' +
        boundary +
        '\r\nContent-Disposition: form-data; name="file"; filename="voz.ogg"\r\nContent-Type: audio/ogg\r\n\r\n' +
        bin +
        '\r\n--' +
        boundary +
        '\r\nContent-Disposition: form-data; name="messaging_product"\r\n\r\nwhatsapp\r\n--' +
        boundary +
        '--\r\n',
      timeout: 90,
    })
    const mediaId = (up.json || {}).id || ''
    out.upload = {
      status: up.statusCode,
      media_id: mediaId ? 'sim' : 'nao',
      erro: (up.json || {}).error || null,
    }
    if (!mediaId) return e.json(200, out)

    const env = $http.send({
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
        type: 'audio',
        audio: { id: mediaId, voice: true },
      }),
      timeout: 45,
    })
    out.envio_http = env.statusCode
    out.envio_corpo = env.json || {}
  } catch (err) {
    out.falhou = err.message
  }

  return e.json(200, out)
})
