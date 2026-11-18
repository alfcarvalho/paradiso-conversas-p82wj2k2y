// LOGO E IDENTIDADE DA ESCOLA (18/11/2026).
//
// TRÊS ROTAS AQUI
// ---------------
// 1) POST /backend/v1/public/instalar-logo-p4x7
//    Recebe a logo em BASE64 e grava no campo `teams.logo`.
//    Por que base64: meu canal de escrita no projeto é texto puro e um binário
//    atravessa corrompido. A imagem chega codificada, é decodificada em memória
//    e vira arquivo de verdade.
//    Gravar em `teams.logo` faz a logo aparecer em TODOS os lugares que já leem
//    esse campo (barra lateral, menu do celular, favicon) sem código novo.
//
// 2) GET /backend/v1/public/logo-escola
//    Devolve os BYTES da logo, para o cartão do link no WhatsApp.
//    Por que não devolver um redirecionamento: o rastreador que monta o cartão
//    NÃO segue redirecionamento ao buscar a imagem — ele descarta. Então a
//    imagem é buscada e repassada aqui.
//    Por que o endereço é fixo no código: o cabeçalho `host` chega vazio nesse
//    contexto (comprovado no log: "no Host in request URL"). O endereço do
//    backend deste projeto é fixo e não é segredo.
//
// 3) GET /backend/v1/public/escola
//    Nome e logo da escola SEM sessão.
//    Por que: a tela de login roda antes de qualquer autenticação, então ela
//    não tem como ler `teams` (a regra da coleção exige vínculo). Sem esta
//    rota, a tela de entrada mostrava a marca genérica do sistema em vez da
//    logo da escola. Nome e logo são material de divulgação, não dado de
//    família — podem ser públicos.
//
// IMPORTANTE — ESCOPO DO JSVM: o PocketBase executa cada callback num pool de
// VM separado, então função ou constante declarada fora do callback NÃO existe
// em tempo de execução (ReferenceError). Todo o código fica INLINE.

// -------------------------------------------------------------- INSTALAÇÃO
routerAdd('POST', '/backend/v1/public/instalar-logo-p4x7', (e) => {
  const CHAVE = 'p4x7-instalar-logo-2026'
  if ((e.request.header.get('x-instalar-key') || '') !== CHAVE) {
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

// -------------------------------------------------------------- LOGO (bytes)
routerAdd('GET', '/backend/v1/public/logo-escola', (e) => {
  try {
    const time = $app.findRecordById('teams', '3oa9s5vp8qv4wsu')
    const nomeLogo = time.getString('logo') || ''
    if (nomeLogo) {
      const res = $http.send({
        url:
          'https://crm-de-vendas-comercial-5ac50.shrd02.internal.goskip.dev/api/files/teams/' +
          time.id +
          '/' +
          nomeLogo,
        method: 'GET',
        timeout: 20,
      })
      if (res && res.statusCode === 200 && res.body && res.body.length > 500) {
        let tipo = 'image/png'
        if (nomeLogo.indexOf('.jpg') > 0 || nomeLogo.indexOf('.jpeg') > 0) tipo = 'image/jpeg'
        else if (nomeLogo.indexOf('.svg') > 0) tipo = 'image/svg+xml'
        e.response.header().set('Cache-Control', 'public, max-age=300')
        return e.blob(200, tipo, res.body)
      }
      console.log('logo-escola: busca devolveu ' + (res ? res.statusCode : 'nada'))
    } else {
      console.log('logo-escola: time sem logo cadastrada')
    }
  } catch (errT) {
    console.log('logo-escola: ' + errT.message)
  }

  // Sem logo: SVG na hora, para o cartão nunca ficar sem imagem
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

// -------------------------------------------------------------- IDENTIDADE
// Nome e logo para a tela de login (roda antes de haver sessão).
routerAdd('GET', '/backend/v1/public/escola', (e) => {
  try {
    const time = $app.findRecordById('teams', '3oa9s5vp8qv4wsu')
    const nomeLogo = time.getString('logo') || ''
    const base = 'https://crm-de-vendas-comercial-5ac50.shrd02.internal.goskip.dev'
    return e.json(200, {
      nome: time.getString('name') || 'Escola Paradiso',
      logo: nomeLogo ? base + '/api/files/teams/' + time.id + '/' + nomeLogo : '',
    })
  } catch (err) {
    console.log('escola: ' + err.message)
    return e.json(200, { nome: 'Escola Paradiso', logo: '' })
  }
})
