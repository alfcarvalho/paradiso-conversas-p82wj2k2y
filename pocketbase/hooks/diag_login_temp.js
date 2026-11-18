// DIAGNÓSTICO TEMPORÁRIO — estado da conta de login (18/11/2026).
//
// A secretária relatou "o sistema está fora do ar". Os logs de produção
// mostram 17 POSTs em auth-with-password devolvendo 400 "Failed to
// authenticate" desde 17/11 — ou seja, o sistema responde, mas recusa a senha.
//
// Esta rota só informa o ESTADO da conta: existe, está verificada, tem vínculo
// com a escola, quando foi criada. NUNCA devolve senha, token ou hash.
//
// Rota aleatória e será neutralizada logo depois.

routerAdd('GET', '/backend/v1/public/diag-login-k7m3x9', (e) => {
  const emails = [
    'secretaria.escolaparadiso@gmail.com',
    'fianceiro.escolaparadiso@gmail.com',
    'financeiro.escolaparadiso@gmail.com',
  ]
  const saida = []

  for (const mail of emails) {
    try {
      const achados = $app.findRecordsByFilter('users', 'email = {:email}', '', 5, 0, {
        email: mail,
      })
      if (!achados || achados.length === 0) {
        saida.push({ email: mail, existe: false })
        continue
      }
      const u = achados[0]
      // Vínculos com a escola
      let membros = []
      try {
        const ms = $app.findRecordsByFilter('team_members', 'user = {:uid}', '', 10, 0, {
          uid: u.id,
        })
        membros = (ms || []).map((m) => ({ team: m.getString('team'), role: m.getString('role') }))
      } catch (ee) {
        membros = ['erro: ' + ee.message]
      }
      saida.push({
        email: mail,
        existe: true,
        id: u.id,
        verificado: u.getBool('verified'),
        role_no_user: u.getString('role'),
        team_no_user: u.getString('team'),
        criado: u.getString('created'),
        atualizado: u.getString('updated'),
        emailVisibility: u.getBool('emailVisibility'),
        tem_vinculo: membros,
      })
    } catch (err) {
      saida.push({ email: mail, erro: err.message })
    }
  }

  // Quantas contas existem ao todo, e quantas verificadas
  let total = -1
  let verificadas = -1
  try {
    total = $app.countRecords('users')
    verificadas = $app.countRecords('users', $dbx.hashExp({ verified: true }))
  } catch (err) {
    console.log('diag-login: contagem: ' + err.message)
  }

  return e.json(200, { total_users: total, verificadas: verificadas, contas: saida })
})
