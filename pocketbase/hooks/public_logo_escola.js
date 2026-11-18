// LOGO DA ESCOLA — instalação e entrega (18/11/2026).
//
// DUAS ROTAS AQUI
// ---------------
// 1) POST /backend/v1/public/instalar-logo-p4x7
//    Recebe a logo em BASE64 e grava no campo `teams.logo`.
//    Por que base64: meu canal de escrita no projeto é texto puro e um binário
//    atravessa corrompido. A imagem chega codificada, é decodificada em memória
//    e vira arquivo de verdade.
//    Gravar em `teams.logo` (e não num arquivo solto) faz a logo aparecer
//    sozinha em TODOS os lugares que já leem esse campo: login, barra lateral,
//    menu do celular e favicon.
//
// 2) GET /backend/v1/public/logo-escola
//    Devolve a logo em BYTES (nunca redirecionamento — o WhatsApp descarta a
//    imagem do cartão quando recebe 302). É o endereço que o `og:image` usa.
//
// IMPORTANTE — ESCOPO DO JSVM: o PocketBase executa cada callback num pool de
// VM separado, então função ou constante declarada fora do callback NÃO existe
// em tempo de execução (ReferenceError). Todo o código fica INLINE dentro de
// cada callback, mesmo que repetido.
//
// Trava da instalação: cabeçalho `x-instalar-key`. Chave descartável, existe só
// para esta instalação; o arquivo é neutralizado logo depois.

// -------------------------------------------------------------- INSTALAÇÃO
routerAdd('POST', '/backend/v1/public/instalar-logo-p4x7', (e) => {
  const CHAVE = 'p4x7-instalar-logo-2026'
  const recebida = e.request.header.get('x-instalar-key') || ''
  if (recebida !== CHAVE) {
    return e.json(401, { ok: false, erro: 'nao autorizado' })
  }

  try {
    const body = e.requestInfo().body || {}
    const b64 = '' + (body.b64 || '')
    const nome = '' + (body.nome || 'logo.png')

    if (b64.length < 1000) {
      return e.json(400, { ok: false, erro: 'b64 ausente ou curto (' + b64.length + ')' })
    }

    // Decodificador base64 inline (o runtime de hooks não expõe atob).
    const tabela = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
    const limpo = b64.replace(/[^A-Za-z0-9+/]/g, '')
    const bytes = []
    let buffer = 0
    let bits = 0
    for (let i = 0; i < limpo.length; i++) {
      const valor = tabela.indexOf(limpo[i])
      if (valor < 0) continue
      buffer = (buffer << 6) | valor
      bits += 6
      if (bits >= 8) {
        bits -= 8
        bytes.push((buffer >> bits) & 0xff)
      }
    }
    const dados = new Uint8Array(bytes)

    if (dados.length < 1000) {
      return e.json(400, { ok: false, erro: 'decodificou pouco: ' + dados.length })
    }

    // Confere a assinatura do arquivo para não gravar lixo no lugar da logo.
    let formato = 'desconhecido'
    if (dados[0] === 0xff && dados[1] === 0xd8) formato = 'jpeg'
    else if (dados[0] === 0x89 && dados[1] === 0x50) formato = 'png'
    else if (dados[0] === 0x3c) formato = 'svg'

    const time = $app.findRecordById('teams', '3oa9s5vp8qv4wsu')
    time.set('logo', $filesystem.fileFromBytes(dados, nome))
    $app.save(time)

    const conferido = $app.findRecordById('teams', '3oa9s5vp8qv4wsu').getString('logo')
    console.log('instalar-logo: ' + conferido + ' (' + dados.length + ' bytes, ' + formato + ')')

    return e.json(200, {
      ok: true,
      nome_no_banco: conferido,
      bytes: dados.length,
      formato: formato,
    })
  } catch (err) {
    console.log('instalar-logo erro: ' + err.message)
    return e.json(500, { ok: false, erro: err.message })
  }
})

// -------------------------------------------------------------- ENTREGA
// O `og:image` do cartão do link aponta para cá.
routerAdd('GET', '/backend/v1/public/logo-escola', (e) => {
  // 1º: a logo que a escola enviou.
  //
  // O caminho do arquivo no disco depende de como a instância monta o storage,
  // então tentamos os formatos conhecidos e paramos no primeiro que abrir.
  // O cabeçalho X-Logo-Origem diz qual funcionou (diagnóstico sem novo deploy).
  try {
    const time = $app.findRecordById('teams', '3oa9s5vp8qv4wsu')
    const nomeLogo = time.getString('logo') || ''
    if (nomeLogo) {
      const candidatos = [
        'storage/teams/' + time.id + '/' + nomeLogo,
        'pb_data/storage/teams/' + time.id + '/' + nomeLogo,
        'teams/' + time.id + '/' + nomeLogo,
      ]
      for (let i = 0; i < candidatos.length; i++) {
        try {
          const arquivo = $os.open(candidatos[i])
          if (arquivo) {
            e.response.header().set('Cache-Control', 'public, max-age=300')
            e.response.header().set('X-Logo-Origem', 'arquivo:' + i)
            return e.fileFS(arquivo, nomeLogo)
          }
        } catch (_) {
          /* tenta o próximo */
        }
      }
      // Nenhum abriu: informa quais existem, para corrigir de uma vez.
      try {
        const lista = $os.readDir('storage')
        const nomes = []
        if (lista) {
          for (const d of lista) nomes.push(d.name())
        }
        console.log('logo-escola: storage contem ' + nomes.join(','))
        e.response.header().set('X-Logo-Storage', nomes.join('|'))
      } catch (errDir) {
        console.log('logo-escola: readDir falhou: ' + errDir.message)
      }
    }
  } catch (errT) {
    console.log('logo-escola: ' + errT.message)
  }

  // 2º: SVG gerado na hora — sempre existe, nunca fica sem imagem
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">' +
    '<rect width="1200" height="630" fill="#0A3A42"/>' +
    '<text x="600" y="300" text-anchor="middle" font-family="Georgia,serif" font-size="82" font-weight="bold" fill="#FFFFFF">ESCOLA</text>' +
    '<text x="600" y="404" text-anchor="middle" font-family="Georgia,serif" font-size="82" font-weight="bold" fill="#FFFFFF">PARADISO</text>' +
    '<text x="600" y="500" text-anchor="middle" font-family="Arial,sans-serif" font-size="32" fill="#9AD9E0">Agendamento de Visita</text>' +
    '</svg>'
  e.response.header().set('Content-Type', 'image/svg+xml; charset=utf-8')
  e.response.header().set('Cache-Control', 'public, max-age=300')
  return e.string(200, svg)
})
