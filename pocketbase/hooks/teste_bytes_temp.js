// TESTE — temporário, será neutralizado.
//
// Comprova a correção do corpo em BYTES. Envia áudio e imagem pelo caminho
// real e devolve o wamid. O veredito final vem do aviso de entrega da Meta,
// que o webhook agora registra em log ("META STATUS: ...").

routerAdd('POST', '/backend/v1/public/teste-bytes-c3j8', (e) => {
  const body = e.requestInfo().body || {}
  const destino = (body.phone || '5561999288607').replace(/\D/g, '')
  const out = { destino: '...' + destino.slice(-4), resultados: [] }

  let token = ''
  let pnid = ''
  try {
    token = ($secrets.get('WHATSAPP_TOKEN') || '').trim()
    pnid = ($secrets.get('WHATSAPP_PHONE_NUMBER_ID_FAMILIA') || '').trim()
  } catch (_) {}
  if (!token) token = ($os.getenv('WHATSAPP_TOKEN') || '').trim()
  if (!pnid) pnid = ($os.getenv('WHATSAPP_PHONE_NUMBER_ID') || '').trim()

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

  const utf8 = (txt) => {
    const b = []
    for (let i = 0; i < txt.length; i++) {
      const c = txt.charCodeAt(i)
      if (c < 0x80) b.push(c)
      else if (c < 0x800) b.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f))
      else b.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f))
    }
    return b
  }

  const enviar = (mime, nomeArq, b64, tipo, extra) => {
    const bin = decodificar(b64)
    if (!bin) return { falhou: 'base64 vazio' }
    const boundary = '----b' + Date.now() + Math.floor(Math.random() * 999)
    const pre =
      '--' +
      boundary +
      '\r\nContent-Disposition: form-data; name="file"; filename="' +
      nomeArq +
      '"\r\nContent-Type: ' +
      mime +
      '\r\n\r\n'
    const pos =
      '\r\n--' +
      boundary +
      '\r\nContent-Disposition: form-data; name="messaging_product"\r\n\r\nwhatsapp\r\n--' +
      boundary +
      '--\r\n'
    const bp = utf8(pre)
    const bpo = utf8(pos)
    const corpo = new Uint8Array(bp.length + bin.length + bpo.length)
    let k = 0
    for (let i = 0; i < bp.length; i++) corpo[k++] = bp[i]
    for (let i = 0; i < bin.length; i++) corpo[k++] = bin.charCodeAt(i) & 0xff
    for (let i = 0; i < bpo.length; i++) corpo[k++] = bpo[i]

    const up = $http.send({
      url: 'https://graph.facebook.com/v21.0/' + pnid + '/media',
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'multipart/form-data; boundary=' + boundary,
      },
      body: corpo,
      timeout: 90,
    })
    const mediaId = (up.json || {}).id || ''
    if (!mediaId) {
      return { etapa: 'upload', status: up.statusCode, erro: (up.json || {}).error || null }
    }
    const payload = { messaging_product: 'whatsapp', to: destino, type: tipo }
    payload[tipo] = extra(mediaId)
    const env = $http.send({
      url: 'https://graph.facebook.com/v21.0/' + pnid + '/messages',
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
      timeout: 45,
    })
    const j = env.json || {}
    return {
      status: env.statusCode,
      wamid: j.messages ? (j.messages[0] || {}).id || '' : '',
      erro: j.error || null,
      bytes_enviados: corpo.length,
    }
  }

  if (body.audio_b64) {
    out.resultados.push({
      tipo: 'audio',
      resposta: enviar(
        'audio/ogg',
        'voz.ogg',
        body.audio_b64.replace(/^data:[^,]*,/, ''),
        'audio',
        (id) => ({
          id: id,
          voice: true,
        }),
      ),
    })
  }
  if (body.imagem_b64) {
    out.resultados.push({
      tipo: 'imagem',
      resposta: enviar(
        'image/jpeg',
        'anexo.jpg',
        body.imagem_b64.replace(/^data:[^,]*,/, ''),
        'image',
        (id) => ({
          id: id,
          caption: 'Teste de anexo — corpo em bytes',
        }),
      ),
    })
  }

  return e.json(200, out)
})
