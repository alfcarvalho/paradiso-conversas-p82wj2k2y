// LOGO E IDENTIDADE DA ESCOLA (18/11/2026).
//
// DUAS ROTAS — ambas de LEITURA, nada de escrita.
//
// 1) GET /backend/v1/public/logo-escola
//    Devolve os BYTES da logo da escola, para o cartão do link no WhatsApp.
//    Por que não devolver um redirecionamento: o rastreador que monta o cartão
//    NÃO segue redirecionamento ao buscar a imagem — ele descarta. Então a
//    imagem é buscada e repassada aqui.
//    Por que o endereço é fixo no código: o cabeçalho `host` chega vazio nesse
//    contexto (comprovado no log: "no Host in request URL"). O endereço do
//    backend deste projeto é fixo e não é segredo.
//
// 2) GET /backend/v1/public/escola
//    Nome e logo da escola SEM sessão.
//    Por que: a tela de login roda antes de qualquer autenticação, então não
//    tem como ler `teams` (a regra da coleção exige vínculo). Sem esta rota, a
//    tela de entrada mostrava a marca genérica do sistema em vez da logo da
//    escola. Nome e logo são material de divulgação, não dado de família.
//
// A INSTALAÇÃO DA LOGO FOI DESLIGADA em 18/11/2026: a logo oficial já está
// gravada em `teams.logo` (arquivo `logo_paradiso_upabsqg0u9.png`) e trocá-la
// agora é pela tela de Configurações, que exige sessão de admin. Não fica
// caminho público de escrita na identidade da escola.
//
// IMPORTANTE — ESCOPO DO JSVM: o PocketBase executa cada callback num pool de
// VM separado, então função ou constante declarada fora do callback NÃO existe
// em tempo de execução (ReferenceError). Todo o código fica INLINE.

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
