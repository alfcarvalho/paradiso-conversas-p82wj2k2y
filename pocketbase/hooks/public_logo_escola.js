// LOGO DA ESCOLA PARA O CARTÃO DO LINK NO WHATSAPP.
//
// POR QUE EXISTE
// --------------
// Quando o bot manda o link de agendamento, o WhatsApp monta um cartãozinho
// com imagem, título e descrição. Era o cartão do SISTEMA ("Vínculo —
// Relacionamento Escolar"), não da escola. A família recebia propaganda de um
// software que não conhece, em vez de reconhecer a escola do filho.
//
// O Alfredo pediu (18/11/2026): "deixar apenas como agendamento de visita e
// aparecer a logo da escola na imagem".
//
// POR QUE ESTA ROTA DEVOLVE BYTES, NÃO REDIRECIONAMENTO
// -----------------------------------------------------
// A primeira versão redirecionava (302) para a imagem padrão quando a escola
// não tinha logo. O WhatsApp NÃO segue redirecionamento ao montar o cartão —
// ele simplesmente descarta a imagem. Por isso aqui:
//   • com logo cadastrada → devolve a imagem da escola;
//   • sem logo → devolve a imagem padrão do sistema, os BYTES, nunca 302.
//
// PÚBLICA de propósito: quem busca a imagem é o servidor do WhatsApp, sem
// sessão. A logo é material de divulgação, não é dado de aluno nem de família.
//
// CACHE: 1 hora.

routerAdd('GET', '/backend/v1/public/logo-escola', (e) => {
  const TEAM = '3oa9s5vp8qv4wsu'

  // --------------------------------------------------------- 1ª opção: logo
  try {
    const time = $app.findRecordById('teams', TEAM)
    const nomeLogo = time.getString('logo') || ''
    if (nomeLogo) {
      const caminho = 'teams/' + time.id + '/' + nomeLogo
      try {
        const arquivo = $os.open(caminho)
        if (arquivo) {
          e.response.header().set('Cache-Control', 'public, max-age=3600')
          return e.fileFS(arquivo, nomeLogo)
        }
      } catch (errFile) {
        console.log('logo-escola: arquivo ausente (' + caminho + '): ' + errFile.message)
      }
    }
  } catch (errT) {
    console.log('logo-escola: time: ' + errT.message)
  }

  // --------------------------- 2ª opção: imagem padrão, em BYTES (sem 302)
  // É o que garante que o cartão nunca fique sem imagem.
  try {
    const arquivo = $os.open('public/og-image.png')
    if (arquivo) {
      e.response.header().set('Cache-Control', 'public, max-age=3600')
      return e.fileFS(arquivo, 'og-image.png')
    }
  } catch (errPad) {
    console.log('logo-escola: imagem padrao ausente: ' + errPad.message)
  }

  // Último recurso: SVG gerado na hora com a marca. Sempre existe, nunca
  // depende de arquivo em disco.
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">' +
    '<rect width="1200" height="630" fill="#0F766E"/>' +
    '<circle cx="600" cy="250" r="88" fill="none" stroke="#FFFFFF" stroke-width="16" opacity="0.9"/>' +
    '<text x="600" y="270" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" ' +
    'font-size="64" font-weight="bold" fill="#FFFFFF">EP</text>' +
    '<text x="600" y="410" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" ' +
    'font-size="52" font-weight="bold" fill="#FFFFFF">Escola Paradiso</text>' +
    '<text x="600" y="470" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" ' +
    'font-size="30" fill="#CCFBF1">Agendamento de Visita</text>' +
    '</svg>'
  e.response.header().set('Content-Type', 'image/svg+xml; charset=utf-8')
  e.response.header().set('Cache-Control', 'public, max-age=3600')
  return e.string(200, svg)
})
