// SONDA TEMPORÁRIA — descobre como subir binário para a Meta neste runtime.
//
// O anexo grava no CRM mas não chega no WhatsApp. Antes de reescrever, esta
// rota responde três perguntas com fato, não com suposição:
//   1) quais APIs existem aqui (FormData, Blob, atob, TextEncoder);
//   2) `$http.send` com corpo em string binária consegue subir um PNG?
//   3) `fetch` + FormData consegue?
//
// Só sobe um PNG de 70 bytes e NÃO envia mensagem a ninguém.

routerAdd('POST', '/backend/v1/public/sonda-midia-m9x4', (e) => {
  const out = { apis: {}, string: null, formdata: null }

  const tipos = ['FormData', 'Blob', 'File', 'atob', 'btoa', 'Uint8Array', 'TextEncoder', 'fetch']
  for (let i = 0; i < tipos.length; i++) {
    try {
      out.apis[tipos[i]] = typeof globalThis[tipos[i]]
    } catch (_) {
      out.apis[tipos[i]] = 'erro'
    }
  }

  const pngB64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
  const tabela = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
  const limpo = pngB64.replace(/[^A-Za-z0-9+/]/g, '')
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
  out.bytes = bytes.length

  let token = ''
  let pnid = ''
  try {
    token = ($secrets.get('WHATSAPP_TOKEN') || '').trim()
    pnid = ($secrets.get('WHATSAPP_PHONE_NUMBER_ID_FAMILIA') || '').trim()
  } catch (_) {}
  if (!token) token = ($os.getenv('WHATSAPP_TOKEN') || '').trim()
  if (!pnid) pnid = ($os.getenv('WHATSAPP_PHONE_NUMBER_ID') || '').trim()
  out.pnid_final = pnid ? pnid.slice(-6) : '(vazio)'

  const url = 'https://graph.facebook.com/v21.0/' + pnid + '/media'

  // ---------- A) $http.send com string binária ----------
  try {
    const boundary = '----sondaA' + Date.now()
    let bin = ''
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
    const corpo =
      '--' +
      boundary +
      '\r\nContent-Disposition: form-data; name="file"; filename="sonda.png"\r\nContent-Type: image/png\r\n\r\n' +
      bin +
      '\r\n--' +
      boundary +
      '\r\nContent-Disposition: form-data; name="messaging_product"\r\n\r\nwhatsapp\r\n--' +
      boundary +
      '--\r\n'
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
    out.string = {
      status: r.statusCode,
      id: (r.json || {}).id ? 'sim' : 'nao',
      erro: (r.json || {}).error ? (r.json || {}).error.message : '',
    }
  } catch (errA) {
    out.string = { falhou: true, erro: errA.message }
  }

  // ---------- B) fetch + FormData ----------
  try {
    if (typeof FormData !== 'undefined') {
      const fd = new FormData()
      fd.append('messaging_product', 'whatsapp')
      fd.append('file', new Blob([new Uint8Array(bytes)], { type: 'image/png' }), 'sonda.png')
      // fetch no runtime de hooks pode não ser promessa do jeito padrão;
      // por isso só reportamos o que acontecer.
      const resp = fetch(url, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token },
        body: fd,
      })
      out.formdata = { tipo_retorno: typeof resp, tem_then: !!(resp && resp.then) }
    } else {
      out.formdata = { indisponivel: 'sem FormData' }
    }
  } catch (errB) {
    out.formdata = { falhou: true, erro: errB.message }
  }

  return e.json(200, out)
})
