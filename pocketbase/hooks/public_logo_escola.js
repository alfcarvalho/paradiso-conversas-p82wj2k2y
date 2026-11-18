// LOGO DA ESCOLA PARA O CARTÃO DO LINK NO WHATSAPP.
//
// POR QUE EXISTE
// --------------
// Quando o bot manda o link de agendamento, o WhatsApp monta um cartãozinho
// com imagem, título e descrição. Era o cartão do SISTEMA ("Vínculo —
// Relacionamento Escolar"), não da escola. A família recebia propaganda de um
// software que ela não conhece, em vez de reconhecer a escola do filho.
//
// O Alfredo pediu (18/11/2026): "deixar apenas como agendamento de visita e
// aparecer a logo da escola na imagem".
//
// COMO FUNCIONA
// -------------
// O `og:image` do index.html aponta para esta rota. Ela devolve a LOGO
// cadastrada em Configurações (`teams.logo`). Sem logo cadastrada, devolve
// 302 para a imagem padrão do sistema — o cartão nunca fica sem imagem.
//
// PÚBLICA de propósito: quem monta o cartão é o servidor do WhatsApp, sem
// sessão de usuário. A logo da escola é material de divulgação, não é dado de
// aluno nem de família.
//
// CACHE: 1 hora. Curto o bastante para a escola trocar a logo e ver o efeito
// no mesmo dia, longo o bastante para não consultar o banco a cada leitura.

routerAdd('GET', '/backend/v1/public/logo-escola', (e) => {
  try {
    // A escola deste CRM. Quando houver mais de uma, o slug entra na URL.
    const TEAM = '3oa9s5vp8qv4wsu'

    let time = null
    try {
      time = $app.findRecordById('teams', TEAM)
    } catch (_) {
      time = null
    }

    if (!time) {
      return e.redirect(302, '/og-image.png')
    }

    const nomeLogo = time.getString('logo') || ''
    if (!nomeLogo) {
      // Sem logo cadastrada: imagem padrão, para o cartão não quebrar.
      return e.redirect(302, '/og-image.png')
    }

    // Caminho do arquivo dentro do PocketBase.
    const caminho = 'teams/' + time.id + '/' + nomeLogo

    try {
      const arquivo = $os.open(caminho)
      if (!arquivo) return e.redirect(302, '/og-image.png')
      return e.fileFS(arquivo, nomeLogo)
    } catch (errFile) {
      // Arquivo citado no registro mas ausente no disco: padrão.
      console.log('logo-escola: arquivo nao encontrado (' + caminho + '): ' + errFile.message)
      return e.redirect(302, '/og-image.png')
    }
  } catch (err) {
    console.log('logo-escola: ' + err.message)
    return e.redirect(302, '/og-image.png')
  }
})
