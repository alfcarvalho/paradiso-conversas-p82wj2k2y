// SONDA DE DESEMPENHO — temporária, será neutralizada.
//
// O envio do anexo de 355 KB levou 137 SEGUNDOS (log de 18/11 21:51:43) e
// mesmo assim não entregou. Suspeita principal: montar a string binária
// concatenando caractere por caractere (`out += ...`) cresce de forma
// quadrática — para 355 mil bytes isso explode.
//
// Esta rota mede, com fato:
//   A) decodificar base64 concatenando string (o que está em produção)
//   B) decodificar base64 montando array de pedaços e juntando com join
//   C) se `$http.send` aceita corpo em Uint8Array puro (evita string enorme)

routerAdd('POST', '/backend/v1/public/sonda-perf-p3z8', (e) => {
  const out = {}

  // base64 de ~355 KB (mesmo tamanho da imagem que falhou)
  const alvo = 355 * 1024
  const pedaco =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
  const limpo = pedaco.replace(/[^A-Za-z0-9+/]/g, '')
  let b64 = ''
  while (b64.length < alvo * 1.34) b64 += limpo
  out.tamanho_base64 = b64.length

  const tabela = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

  // ---------- A) concatenação de string (método em produção hoje) ----------
  const tA = Date.now()
  try {
    let s = ''
    let buf = 0
    let bits = 0
    for (let i = 0; i < b64.length; i++) {
      const v = tabela.indexOf(b64[i])
      if (v < 0) continue
      buf = (buf << 6) | v
      bits += 6
      if (bits >= 8) {
        bits -= 8
        s += String.fromCharCode((buf >> bits) & 0xff)
      }
    }
    out.A_concat = { ms: Date.now() - tA, tamanho: s.length }
  } catch (errA) {
    out.A_concat = { falhou: errA.message, ms: Date.now() - tA }
  }

  // ---------- B) array de pedaços + join ----------
  const tB = Date.now()
  try {
    const pedacos = []
    let buf = 0
    let bits = 0
    const CHUNK = 8000
    let acc = ''
    for (let i = 0; i < b64.length; i++) {
      const v = tabela.indexOf(b64[i])
      if (v < 0) continue
      buf = (buf << 6) | v
      bits += 6
      if (bits >= 8) {
        bits -= 8
        acc += String.fromCharCode((buf >> bits) & 0xff)
        if (acc.length >= CHUNK) {
          pedacos.push(acc)
          acc = ''
        }
      }
    }
    if (acc) pedacos.push(acc)
    const s = pedacos.join('')
    out.B_join = { ms: Date.now() - tB, tamanho: s.length, pedacos: pedacos.length }
  } catch (errB) {
    out.B_join = { falhou: errB.message, ms: Date.now() - tB }
  }

  // ---------- C) $http.send aceita Uint8Array? ----------
  try {
    const pequeno = new Uint8Array([123, 34, 97, 34, 58, 49, 125]) // {"a":1}
    const r = $http.send({
      url: 'https://httpbin.org/post',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: pequeno,
      timeout: 30,
    })
    out.C_uint8array = { status: r.statusCode, aceito: r.statusCode >= 200 && r.statusCode < 300 }
  } catch (errC) {
    out.C_uint8array = { falhou: true, erro: errC.message }
  }

  // ---------- D) $filesystem.fileFromPath existe? ----------
  try {
    out.D_filesystem = {
      fileFromPath: typeof $filesystem.fileFromPath,
      fileFromBytes: typeof $filesystem.fileFromBytes,
      fileFromURL: typeof $filesystem.fileFromURL,
    }
  } catch (errD) {
    out.D_filesystem = { falhou: errD.message }
  }

  return e.json(200, out)
})
