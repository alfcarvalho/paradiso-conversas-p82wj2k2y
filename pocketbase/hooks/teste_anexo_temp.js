// TESTE REAL — temporário, será neutralizado.
//
// Envia para o celular do Alfredo a MESMA imagem que falhou (355 KB) e um
// áudio, pelo número de família, cronometrando cada etapa. Objetivo: provar
// que o anexo sai E que não demora mais de poucos segundos.
//
// Também exercita o `decodificarBase64` rápido: manda o arquivo como data URL
// completa (com quebra de linha), que é o formato que o navegador produz e o
// que derrubava a versão com `atob`.

routerAdd('POST', '/backend/v1/public/teste-anexo-r4h9', (e) => {
  const body = e.requestInfo().body || {}
  const destino = (body.phone || '5561999288607').replace(/\D/g, '')
  const out = { destino: '...' + destino.slice(-4), passos: [] }

  const t0 = Date.now()
  const marcar = (nome) => out.passos.push({ passo: nome, ms_acumulado: Date.now() - t0 })

  let token = ''
  let pnid = ''
  try {
    token = ($secrets.get('WHATSAPP_TOKEN') || '').trim()
    pnid = ($secrets.get('WHATSAPP_PHONE_NUMBER_ID_FAMILIA') || '').trim()
  } catch (_) {}
  if (!token) token = ($os.getenv('WHATSAPP_TOKEN') || '').trim()
  if (!pnid) pnid = ($os.getenv('WHATSAPP_PHONE_NUMBER_ID') || '').trim()
  marcar('credenciais')

  // decodificador IDENTICO ao de produção (pedaços + join)
  const decodificarBase64 = (bruto) => {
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
    const TAM = 8192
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
        if (acc.length >= TAM) {
          pedacos.push(acc)
          acc = ''
        }
      }
    }
    if (acc) pedacos.push(acc)
    return pedacos.join('')
  }

  const enviar = (mimeMeta, nomeArq, b64, tipo, extra) => {
    try {
      const tDec = Date.now()
      const bin = decodificarBase64(b64)
      const msDec = Date.now() - tDec
      if (!bin) return { falhou: true, erro: 'base64 vazio' }

      const boundary = '----t' + Date.now() + Math.floor(Math.random() * 999)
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

      const tUp = Date.now()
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
      const msUp = Date.now() - tUp
      const mediaId = (up.json || {}).id || ''
      if (!mediaId) {
        return {
          etapa: 'upload',
          status: up.statusCode,
          ms_decodificar: msDec,
          ms_upload: msUp,
          erro: (up.json || {}).error ? (up.json || {}).error.message : 'sem media id',
        }
      }

      const payload = { messaging_product: 'whatsapp', to: destino, type: tipo }
      payload[tipo] = extra(mediaId)
      const tEnv = Date.now()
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
      const msEnv = Date.now() - tEnv
      return {
        entregue: env.statusCode >= 200 && env.statusCode < 300,
        status: env.statusCode,
        ms_decodificar: msDec,
        ms_upload: msUp,
        ms_envio: msEnv,
        bytes: bin.length,
        erro: (env.json || {}).error ? (env.json || {}).error.message : '',
      }
    } catch (err) {
      return { falhou: true, erro: err.message }
    }
  }

  // IMAGEM real (data URL completa, com quebras — o formato que o navegador dá)
  const b64Img = (body.imagem_dataurl || '').replace(/^data:[^,]*,/, '')
  if (b64Img) {
    out.imagem = enviar('image/jpeg', 'anexo-teste.jpg', b64Img, 'image', (id) => ({
      id: id,
      caption: 'Teste de anexo do CRM',
    }))
  } else {
    out.imagem = { pulado: 'sem imagem_dataurl' }
  }
  marcar('imagem')

  const b64Audio = (body.audio_b64 || '').replace(/^data:[^,]*,/, '')
  if (b64Audio) {
    out.audio = enviar('audio/ogg', 'teste-voz.ogg', b64Audio, 'audio', (id) => ({
      id: id,
      voice: true,
    }))
  }
  marcar('audio')

  out.total_ms = Date.now() - t0
  return e.json(200, out)
})
