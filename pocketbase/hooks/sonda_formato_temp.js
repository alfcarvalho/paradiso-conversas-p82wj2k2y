// SONDA TEMPORÁRIA 2 — por que o anexo não CHEGA no WhatsApp.
//
// A sonda anterior provou que o upload multipart via `$http.send` funciona
// neste runtime (200 + media id). Agora testa os formatos REAIS usados pela
// escola:
//   • audio/webm;codecs=opus  → é o que o Chrome grava. A Cloud API aceita
//     áudio em aac, mp4, mpeg, amr e OGG/opus — webm NÃO está na lista.
//   • image/jpeg              → formato normal, deve passar.
//
// Não envia mensagem a ninguém: só faz o UPLOAD e reporta o que a Meta diz.

routerAdd('POST', '/backend/v1/public/sonda-formato-m9x4', (e) => {
  const out = {}

  let token = ''
  let pnid = ''
  try {
    token = ($secrets.get('WHATSAPP_TOKEN') || '').trim()
    pnid = ($secrets.get('WHATSAPP_PHONE_NUMBER_ID_FAMILIA') || '').trim()
  } catch (_) {}
  if (!token) token = ($os.getenv('WHATSAPP_TOKEN') || '').trim()
  if (!pnid) pnid = ($os.getenv('WHATSAPP_PHONE_NUMBER_ID') || '').trim()

  const url = 'https://graph.facebook.com/v21.0/' + pnid + '/media'
  const b64png =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

  const subir = (mime, nomeArq, b64) => {
    const boundary = '----sonda' + Date.now() + Math.floor(Math.random() * 1000)
    // tenta usar atob quando existir (a sonda anterior mostrou que existe)
    let bin = ''
    try {
      if (typeof atob === 'function') {
        bin = atob(b64)
      } else {
        const tabela = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
        const limpo = b64.replace(/[^A-Za-z0-9+/]/g, '')
        const bytes = []
        let buf = 0
        let bits = 0
        for (let i = 0; i < limpo.length; i++) {
          const v = tabela.indexOf(limpo[i])
          if (v < 0) continue
          buf = (buf << 6) | v
          bits += 6
          if (bits >= 8) {
            bits -= 8
            bytes.push((buf >> bits) & 0xff)
          }
        }
        for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
      }
    } catch (errB64) {
      return { falhou: true, erro: 'base64: ' + errB64.message }
    }

    const corpo =
      '--' +
      boundary +
      '\r\nContent-Disposition: form-data; name="file"; filename="' +
      nomeArq +
      '"\r\nContent-Type: ' +
      mime +
      '\r\n\r\n' +
      bin +
      '\r\n--' +
      boundary +
      '\r\nContent-Disposition: form-data; name="messaging_product"\r\n\r\nwhatsapp\r\n--' +
      boundary +
      '--\r\n'

    try {
      const r = $http.send({
        url: url,
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + token,
          'Content-Type': 'multipart/form-data; boundary=' + boundary,
        },
        body: corpo,
        timeout: 60,
      })
      const j = r.json || {}
      return {
        status: r.statusCode,
        media_id: j.id ? 'sim' : 'nao',
        erro_codigo: j.error ? j.error.code : '',
        erro: j.error ? j.error.message : '',
      }
    } catch (errUp) {
      return { falhou: true, erro: errUp.message }
    }
  }

  // A) imagem PNG (formato que a Meta aceita)
  out.imagem_png = subir('image/png', 'sonda.png', b64png)

  // B) áudio EXATAMENTE como o navegador manda hoje
  out.audio_webm = subir(
    'audio/webm;codecs=opus',
    'sonda.webm',
    'GkXfowEAAAAAAAAAAAQAAABvZxA8AAAACGZyZWUAAAAABs0gUwAAAAFtZLS0AAAAAA==',
  )

  // C) mesmo conteúdo rotulado como OGG/opus (formato que a Meta aceita)
  out.audio_ogg_rotulo = subir('audio/ogg;codecs=opus', 'sonda.ogg', b64png)

  return e.json(200, out)
})
