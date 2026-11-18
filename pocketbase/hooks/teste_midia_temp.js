// TESTE REAL — temporário, será neutralizado.
//
// Envia, pelo número de FAMÍLIA, um ÁUDIO de voz e uma IMAGEM para o celular
// do Alfredo, usando o MESMO caminho da tela (whatsapp_send_media). Se o
// telefone e a imagem chegarem no aparelho, o anexo está resolvido.
//
// Faz o upload na Meta e o sendMessage — igual à produção, sem atalho.

routerAdd('POST', '/backend/v1/public/teste-midia-q8w3', (e) => {
  const body = e.requestInfo().body || {}
  const destino = (body.phone || '5561999288607').replace(/\D/g, '')
  const out = { destino: '...' + destino.slice(-4), audio: null, imagem: null }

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
    let out = ''
    let buf = 0
    let bits = 0
    for (let i = 0; i < limpo.length; i++) {
      const v = tabela.indexOf(limpo[i])
      if (v < 0) continue
      buf = (buf << 6) | v
      bits += 6
      if (bits >= 8) {
        bits -= 8
        out += String.fromCharCode((buf >> bits) & 0xff)
      }
    }
    return out
  }

  const enviar = (mimeMeta, nomeArq, b64, tipo, extra) => {
    try {
      const bin = decodificar(b64)
      if (!bin) return { falhou: true, erro: 'base64 vazio' }
      const boundary = '----teste' + Date.now() + Math.floor(Math.random() * 999)

      // 1) upload
      const corpoUp =
        '--' +
        boundary +
        '\r\nContent-Disposition: form-data; name="file"; filename="' +
        nomeArq +
        '"\r\nContent-Type: ' +
        mimeMeta +
        '\r\n\r\n' +
        bin +
        '\r\n--' +
        boundary +
        '\r\nContent-Disposition: form-data; name="messaging_product"\r\n\r\nwhatsapp\r\n--' +
        boundary +
        '--\r\n'

      const up = $http.send({
        url: 'https://graph.facebook.com/v21.0/' + pnid + '/media',
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + token,
          'Content-Type': 'multipart/form-data; boundary=' + boundary,
        },
        body: corpoUp,
        timeout: 90,
      })
      const mediaId = (up.json || {}).id || ''
      if (!mediaId) {
        return {
          etapa: 'upload',
          status: up.statusCode,
          erro: (up.json || {}).error ? (up.json || {}).error.message : 'sem media id',
        }
      }

      // 2) mensagem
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
      return {
        etapa: 'envio',
        status: env.statusCode,
        entregue: env.statusCode >= 200 && env.statusCode < 300,
        wamid: (env.json || {}).messages
          ? ((env.json || {}).messages[0] || {}).id
            ? 'sim'
            : 'nao'
          : 'nao',
        erro: (env.json || {}).error ? (env.json || {}).error.message : '',
      }
    } catch (err) {
      return { falhou: true, erro: err.message }
    }
  }

  // ÁUDIO — o arquivo de teste vem no corpo da chamada (base64 de um OGG/opus
  // real gerado aqui), rotulado como audio/ogg, que é o mime que a Meta aceita.
  const b64Audio = (body.audio_b64 || '').replace(/^data:[^,]*,/, '')
  if (b64Audio) {
    out.audio = enviar('audio/ogg', 'teste-voz.ogg', b64Audio, 'audio', (id) => ({
      id: id,
      voice: true,
    }))
  } else {
    out.audio = { pulado: 'sem audio_b64 no corpo' }
  }

  // IMAGEM — PNG 1x1 mínimo.
  const b64Png =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
  out.imagem = enviar('image/png', 'teste-anexo.png', b64Png, 'image', (id) => ({
    id: id,
    caption: 'Teste de anexo — CRM Escola Paradiso',
  }))

  return e.json(200, out)
})
