// Redefinição de senha de funcionária pelo administrador da escola.
//
// POR QUÊ: as contas das funcionárias existiam, mas com senha que ninguém
// sabia (criadas por convite/teste) e o painel não oferecia como redefinir.
// Sem isso, uma funcionária que esquece a senha fica travada até alguém com
// acesso ao banco mexer — na prática, a escola não conseguia operar.
//
// POST /backend/v1/users/reset-password
//   Body: { user_id, new_password }
//   Permite quando quem chama é:
//     - admin da escola (role = "admin"), redefinindo conta do MESMO time; ou
//     - a própria pessoa, redefinindo a própria senha.
//
// A senha nunca é devolvida e não é gravada em log.

routerAdd('POST', '/backend/v1/users/reset-password', (e) => {
  try {
    if (!e.auth || !e.auth.id) return e.unauthorizedError('Não autorizado')

    const body = e.requestInfo().body || {}
    const userId = ('' + (body.user_id || e.auth.id)).trim()
    const novaSenha = '' + (body.new_password || '')

    if (!userId) return e.badRequestError('user_id é obrigatório')
    if (novaSenha.length < 8) {
      return e.badRequestError('A senha precisa ter pelo menos 8 caracteres')
    }

    // ------------------------------------------------------------------
    // Permissão
    // ------------------------------------------------------------------
    // O papel vem de `team_members`, que é a fonte única da verdade.
    //
    // ANTES lia `users.role`. Como o convite cria o vínculo em `team_members` e
    // nunca preenche `users.role`, o papel ficava vazio e NINGUÉM conseguia
    // redefinir a senha de uma funcionária — a escola travava quando alguém
    // esquecia a senha. Além disso, `role` em `users` deixou de ser editável
    // pelo app (migration 0038), então ele nunca seria preenchido depois.
    const ehProprio = userId === e.auth.id
    let ehAdminDeAlgumTime = false
    let timesDoRemetente = {}
    if (!ehProprio) {
      try {
        const vinculos = $app.findRecordsByFilter('team_members', 'user = {:u}', '', 50, 0, {
          u: e.auth.id,
        })
        for (let i = 0; i < vinculos.length; i++) {
          if (vinculos[i].getString('role') === 'admin') {
            ehAdminDeAlgumTime = true
            timesDoRemetente[vinculos[i].getString('team')] = true
          }
        }
      } catch (_) {}
      if (!ehAdminDeAlgumTime) {
        return e.forbiddenError('Somente um administrador pode redefinir a senha de outra pessoa')
      }
    }

    // ------------------------------------------------------------------
    // Alvo
    // ------------------------------------------------------------------
    const alvo = $app.findRecordById('users', userId)
    if (!ehProprio) {
      // Só redefine quem é da MESMA escola de quem chama. A conta pode ter
      // vários vínculos, então basta UM em comum com o admin.
      let temTimeEmComum = false
      try {
        const vinculosAlvo = $app.findRecordsByFilter('team_members', 'user = {:u}', '', 50, 0, {
          u: alvo.id,
        })
        for (let i = 0; i < vinculosAlvo.length; i++) {
          if (timesDoRemetente[vinculosAlvo[i].getString('team')]) {
            temTimeEmComum = true
            break
          }
        }
      } catch (_) {}
      if (!temTimeEmComum) {
        return e.forbiddenError('Esta conta é de outra escola')
      }
    }

    alvo.setPassword(novaSenha)
    $app.save(alvo)

    console.log(
      'reset-password: senha redefinida para ' +
        alvo.getString('email') +
        ' por ' +
        (ehProprio ? 'a própria pessoa' : 'um administrador'),
    )

    return e.json(200, {
      success: true,
      user_id: alvo.id,
      email: alvo.getString('email'),
      message: 'Senha redefinida.',
    })
  } catch (err) {
    console.log('reset-password erro:', err.message)
    return e.json(500, { success: false, error: err.message })
  }
})
