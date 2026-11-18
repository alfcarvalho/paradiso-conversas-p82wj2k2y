// DIAGNÓSTICO TEMPORÁRIO — estado da conta de login (18/11/2026).
//
// A secretária relatou "o sistema está fora do ar". Os logs de produção
// mostram 17 POSTs em auth-with-password devolvendo 400 "Failed to
// authenticate" desde 17/11 — ou seja, o sistema responde, mas recusa a senha.
//
// Esta rota só informa o ESTADO da conta: existe, está verificada, tem vínculo
// com a escola, quando foi criada. NUNCA devolve senha, token ou hash.
//
// A segunda e decisiva pergunta: o LINK do e-mail de redefinição aponta para o
// endereço onde a tela de nova senha existe? Se o `meta.appUrl` do PocketBase
// estiver no host do backend, o e-mail manda a pessoa para uma página que não
// existe — e a funcionária nunca consegue trocar a senha.
//
// Rota aleatória e será neutralizada logo depois.

routerAdd('GET', '/backend/v1/public/diag-login-k7m3x9', (e) => {
  const saída = {}

  // ---------------------------------------------- 1. endereço dos e-mails
  try {
    const s = $app.settings()
    saída.app_url_dos_emails = s.meta.appUrl || '(vazio)'
    saída.nome_do_app = s.meta.appName || '(vazio)'
    saída.smtp_ativo = s.smtp.enabled
    saída.smtp_host = s.smtp.host || '(padrão da plataforma)'
    saída.smtp_remetente = s.smtp.senderAddress || '(vazio)'
  } catch (errS) {
    saída.erro_settings = errS.message
  }

  // ---------------------------------------------- 2. contas
  const emails = ['secretaria.escolaparadiso@gmail.com', 'financeiro.escolaparadiso@gmail.com']
  saída.contas = []

  for (const mail of emails) {
    try {
      const achados = $app.findRecordsByFilter('users', 'email = {:email}', '', 5, 0, {
        email: mail,
      })
      if (!achados || achados.length === 0) {
        saída.contas.push({ email: mail, existe: false })
        continue
      }
      const u = achados[0]
      const membros = []
      try {
        const ms = $app.findRecordsByFilter('team_members', 'user = {:uid}', '', 10, 0, {
          uid: u.id,
        })
        for (const m of ms) membros.push({ team: m.getString('team'), role: m.getString('role') })
      } catch (_) {}

      saída.contas.push({
        email: mail,
        existe: true,
        verificado: u.getBool('verified'),
        criado: u.getString('created'),
        atualizado: u.getString('updated'),
        // Token de redefinição pendente: se existir, há pedido não concluído.
        tem_token_pendente: !!u.getString('passwordResetToken'),
        token_expira: u.getString('passwordResetTokenExpire') || '',
        vinculos: membros,
      })
    } catch (err) {
      saída.contas.push({ email: mail, erro: err.message })
    }
  }

  return e.json(200, saída)
})
