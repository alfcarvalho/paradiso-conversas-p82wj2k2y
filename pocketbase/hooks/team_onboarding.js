// Operações de equipe que precisam rodar antes de existir vínculo.
//
// Depois do isolamento por escola (migração 0032), as regras de acesso passam a
// exigir que a pessoa já seja membro ativo da escola. Dois fluxos acontecem
// justamente ANTES disso e quebrariam:
//
//   1. CRIAR ESCOLA — o usuário cria o time e só depois o vínculo admin.
//      Com a regra por vínculo, o create de `teams` seria negado.
//
//   2. ACEITAR CONVITE — a pessoa ainda não é membro; precisa ler o convite
//      pelo token e criar o próprio vínculo.
//
// Estes hooks rodam como superusuário ($app), mas com validações explícitas
// para não virarem porta dos fundos: sempre conferem quem é o dono da ação e
// limitam o que pode ser feito.

// ---------------------------------------------------------------------------
// POST /backend/v1/teams/create — cria a escola e o vínculo admin do criador
// ---------------------------------------------------------------------------
routerAdd('POST', '/backend/v1/teams/create', (e) => {
  try {
    const auth = e.auth
    if (!auth || !auth.id) return e.unauthorizedError('Faça login para criar a escola')

    const body = e.requestInfo().body || {}
    const nome = (body.name || '').trim()
    if (!nome) return e.badRequestError('O nome da escola é obrigatório')

    const teamsCol = $app.findCollectionByNameOrId('teams')
    const team = new Record(teamsCol)
    team.set('name', nome)
    team.set('description', (body.description || '').trim())
    team.set('creator', auth.id)
    team.set('automations_enabled', true)
    $app.save(team)

    const tmCol = $app.findCollectionByNameOrId('team_members')
    const vinculo = new Record(tmCol)
    vinculo.set('team', team.id)
    vinculo.set('user', auth.id)
    vinculo.set('role', 'admin')
    vinculo.set('status', 'active')
    $app.save(vinculo)

    return e.json(200, {
      success: true,
      team: { id: team.id, name: team.getString('name') },
      membership: { id: vinculo.id, role: 'admin' },
    })
  } catch (err) {
    console.log('teams/create erro:', err.message)
    return e.json(500, { success: false, error: err.message })
  }
})

// ---------------------------------------------------------------------------
// POST /backend/v1/invites/read — lê um convite pelo token (sem login)
// ---------------------------------------------------------------------------
routerAdd('POST', '/backend/v1/invites/read', (e) => {
  try {
    const body = e.requestInfo().body || {}
    const token = (body.token || '').trim()
    if (!token) return e.badRequestError('Token do convite é obrigatório')

    let inv = null
    try {
      inv = $app.findFirstRecordByData('invitations', 'token', token)
    } catch (_) {
      return e.json(404, { success: false, error: 'Convite não encontrado' })
    }
    if (!inv) return e.json(404, { success: false, error: 'Convite não encontrado' })

    // nome da escola e de quem convidou
    let teamName = ''
    let inviterName = ''
    try {
      teamName = $app.findRecordById('teams', inv.getString('team')).getString('name')
    } catch (_) {}
    try {
      const quem = inv.getString('invited_by')
      if (quem) inviterName = $app.findRecordById('_pb_users_auth_', quem).getString('name')
    } catch (_) {}

    return e.json(200, {
      success: true,
      id: inv.id,
      email: inv.getString('email'),
      role: inv.getString('role'),
      status: inv.getString('status'),
      expires_at: inv.getString('expires_at'),
      team_name: teamName,
      invited_by_name: inviterName,
    })
  } catch (err) {
    console.log('invites/read erro:', err.message)
    return e.json(500, { success: false, error: err.message })
  }
})

// ---------------------------------------------------------------------------
// POST /backend/v1/invites/accept — cria usuário (se preciso) e o vínculo
// ---------------------------------------------------------------------------
routerAdd('POST', '/backend/v1/invites/accept', (e) => {
  try {
    const body = e.requestInfo().body || {}
    const token = (body.token || '').trim()
    const nome = (body.name || '').trim()
    const senha = (body.password || '').trim()
    if (!token) return e.badRequestError('Token do convite é obrigatório')
    if (!senha || senha.length < 8) {
      return e.badRequestError('A senha precisa ter pelo menos 8 caracteres')
    }

    let inv = null
    try {
      inv = $app.findFirstRecordByData('invitations', 'token', token)
    } catch (_) {
      return e.json(404, { success: false, error: 'Convite não encontrado' })
    }
    if (!inv) return e.json(404, { success: false, error: 'Convite não encontrado' })
    if (inv.getString('status') !== 'pending') {
      return e.json(400, { success: false, error: 'Este convite não está mais pendente' })
    }

    const expira = inv.getString('expires_at')
    if (expira && new Date(expira.replace(' ', 'T')) < new Date()) {
      return e.json(400, { success: false, error: 'Este convite expirou' })
    }

    const email = inv.getString('email')
    const teamId = inv.getString('team')
    const role = inv.getString('role') || 'member'

    // usuário já existe?
    let user = null
    try {
      user = $app.findAuthRecordByEmail('_pb_users_auth_', email)
    } catch (_) {
      user = null
    }

    if (!user) {
      const usersCol = $app.findCollectionByNameOrId('_pb_users_auth_')
      user = new Record(usersCol)
      user.set('email', email)
      user.set('password', senha)
      user.set('passwordConfirm', senha)
      user.set('name', nome || email.split('@')[0])
      user.set('emailVisibility', true)
      user.set('verified', true)
      $app.save(user)
    }

    // vínculo: atualiza se já existir, cria se não
    const tmCol = $app.findCollectionByNameOrId('team_members')
    let vinculo = null
    try {
      const achados = $app.findRecordsByFilter('team_members', 'team = {:t}', '', 200, 0, {
        t: teamId,
      })
      for (let i = 0; i < achados.length; i++) {
        if (achados[i].getString('user') === user.id) {
          vinculo = achados[i]
          break
        }
      }
    } catch (_) {}

    if (vinculo) {
      vinculo.set('role', role)
      vinculo.set('status', 'active')
      $app.save(vinculo)
    } else {
      vinculo = new Record(tmCol)
      vinculo.set('team', teamId)
      vinculo.set('user', user.id)
      vinculo.set('role', role)
      vinculo.set('status', 'active')
      $app.save(vinculo)
    }

    inv.set('status', 'accepted')
    $app.save(inv)

    // autentica e devolve o token, para a pessoa já entrar logada
    let authToken = ''
    try {
      const authRes = $app.collection('users').authWithPassword(email, senha)
      authToken = authRes ? authRes.token : ''
    } catch (_) {}

    return e.json(200, {
      success: true,
      user_id: user.id,
      team_id: teamId,
      role: role,
      token: authToken,
    })
  } catch (err) {
    console.log('invites/accept erro:', err.message)
    return e.json(500, { success: false, error: err.message })
  }
})
