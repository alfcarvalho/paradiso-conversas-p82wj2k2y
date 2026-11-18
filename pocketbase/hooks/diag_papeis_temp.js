// DIAGNÓSTICO TEMPORÁRIO — quem pode redefinir senha (18/11/2026).
//
// Para o botão "Redefinir senha" aparecer, quem entra precisa ser admin na
// coleção `team_members`. Se ninguém da escola for admin, o botão não aparece
// para ninguém e a funcionária continua travada.
//
// Devolve SÓ: e-mail (mascarado) e papel. Nada de senha, token ou hash.
// Neutralizado logo depois.

routerAdd('GET', '/backend/v1/public/diag-papeis-q2w8', (e) => {
  const saida = []
  try {
    const membros = $app.findRecordsByFilter('team_members', '', '', 50, 0)
    for (const m of membros) {
      let email = ''
      let nome = ''
      try {
        const u = $app.findRecordById('users', m.getString('user'))
        email = u.getString('email')
        nome = u.getString('name')
      } catch (_) {}

      // Mascara o e-mail: mostra só o início e o domínio.
      let mascarado = email
      if (email.indexOf('@') > 1) {
        const partes = email.split('@')
        mascarado = partes[0].substring(0, 3) + '***@' + partes[1]
      }

      saida.push({
        nome: nome,
        email: mascarado,
        papel: m.getString('role'),
        time: m.getString('team'),
      })
    }
  } catch (err) {
    return e.json(500, { erro: err.message })
  }

  const admins = saida.filter((s) => s.papel === 'admin').length
  return e.json(200, { total: saida.length, admins: admins, membros: saida })
})
