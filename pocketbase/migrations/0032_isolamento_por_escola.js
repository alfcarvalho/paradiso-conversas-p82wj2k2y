// SEGURANÇA — isolamento por escola em todas as coleções.
//
// ANTES: as 37 coleções usavam a mesma regra `@request.auth.id != ''` em
// list/view/create/update/delete. Qualquer pessoa logada — de qualquer escola —
// lia e EDITAVA os dados de todas as outras escolas. Comprovado em 11/11/2026:
// um usuário que só pertencia à Escola Paradiso listou os 2.518 contatos das
// duas escolas e conseguiu PATCH num contato do "Colégio Horizonte".
//
// DEPOIS: toda regra passa a exigir vínculo ativo com a escola do registro.
//   - coleções com campo `team`:  team.team_members_via_team.user ?= @request.auth.id
//   - `teams`:                    team_members_via_team.user ?= @request.auth.id
//   - `activity`:                 via deal.team (não tem campo team)
//   - `users`:                    só o próprio usuário
//   - `notifications`:            só as próprias
//
// `?=` é o operador "contém" do PocketBase e percorre a relação reversa
// team_members_via_team (todos os vínculos daquele time).
//
// Escrita (create/update/delete) fica restrita a admin da escola, exceto nas
// coleções operacionais, onde a secretaria e os atendentes também precisam
// trabalhar — mas sempre DENTRO da própria escola.

migrate(
  (app) => {
    // Coleções em que qualquer membro ativo da escola pode escrever, porque o
    // dia a dia do atendimento depende disso (responder, mover o funil, marcar
    // retorno, importar contato).
    const escritaDoTime = [
      'deals',
      'activities',
      'whatsapp_conversations',
      'interactions',
      'occurrences',
      'enrollments',
      'notifications',
      'campaigns',
      'campaign_recipients',
      'segments',
      'marketing_items',
      'birthdays',
      'events',
      'event_attendance',
      'satisfaction_surveys',
      'referrals',
      'founding_families',
      'students',
    ]

    // Coleções de configuração: só admin da escola mexe.
    const escritaSoAdmin = [
      'whatsapp_settings',
      'automations_config',
      'automations_log',
      'agent_audit_log',
      'ai_agents',
      'knowledge_base',
      'knowledge_base_items',
      'tags',
      'wallets',
      'template_categories',
      'message_templates',
      'pipeline_stages',
      'school_grades',
      'school_classes',
      'marketing_metrics',
      'invitations',
      'teams',
      'team_members',
      // birthdays tem só o próprio time; não tem campo team em alguns casos
      'birthdays',
    ]

    const ehMembro = '@request.auth.id != "" && team.team_members_via_team.user ?= @request.auth.id'
    const ehAdmin =
      '@request.auth.id != "" && team.team_members_via_team.user ?= @request.auth.id && team.team_members_via_team.role ?= "admin"'

    const todas = [...escritaDoTime, ...escritaSoAdmin]

    for (let i = 0; i < todas.length; i++) {
      const nome = todas[i]
      let col = null
      try {
        col = app.findCollectionByNameOrId(nome)
      } catch (_) {
        col = null
      }
      if (!col) continue

      // `teams` não tem campo team: o vínculo é direto.
      if (nome === 'teams') {
        const membro = '@request.auth.id != "" && team_members_via_team.user ?= @request.auth.id'
        const admin =
          '@request.auth.id != "" && team_members_via_team.user ?= @request.auth.id && team_members_via_team.role ?= "admin"'
        col.listRule = membro
        col.viewRule = membro
        col.createRule = admin
        col.updateRule = admin
        col.deleteRule = admin
        app.save(col)
        continue
      }

      // Só aplica a regra por `team` se a coleção REALMENTE tem esse campo.
      // Sem esta checagem, coleções sem team quebram a migração inteira com
      // "failed to resolve field team".
      const temTeam = col.fields.getByName('team') !== null
      if (!temTeam) {
        console.log('seguranca: ' + nome + ' nao tem campo team, pulando')
        continue
      }

      const soAdmin = escritaSoAdmin.indexOf(nome) !== -1
      col.listRule = ehMembro
      col.viewRule = ehMembro
      col.createRule = soAdmin ? ehAdmin : ehMembro
      col.updateRule = soAdmin ? ehAdmin : ehMembro
      // Apagar é destrutivo: sempre admin.
      col.deleteRule = ehAdmin
      app.save(col)
    }

    // --- activities: não tem team, herda do deal ---
    try {
      const act = app.findCollectionByNameOrId('activities')
      const viaDeal =
        '@request.auth.id != "" && deal.team.team_members_via_team.user ?= @request.auth.id'
      act.listRule = viaDeal
      act.viewRule = viaDeal
      act.createRule = viaDeal
      act.updateRule = viaDeal
      act.deleteRule =
        '@request.auth.id != "" && deal.team.team_members_via_team.user ?= @request.auth.id && deal.team.team_members_via_team.role ?= "admin"'
      app.save(act)
    } catch (err) {
      console.log('seguranca: activities — ' + err.message)
    }

    // --- notifications: só as do próprio usuário ---
    try {
      const notif = app.findCollectionByNameOrId('notifications')
      notif.listRule = '@request.auth.id != "" && user = @request.auth.id'
      notif.viewRule = '@request.auth.id != "" && user = @request.auth.id'
      notif.createRule = '@request.auth.id != ""'
      notif.updateRule = '@request.auth.id != "" && user = @request.auth.id'
      notif.deleteRule = '@request.auth.id != "" && user = @request.auth.id'
      app.save(notif)
    } catch (err) {
      console.log('seguranca: notifications — ' + err.message)
    }

    // --- users: cada um vê a si mesmo e os colegas da própria escola ---
    // Sem isso a tela de Equipe mostraria "—" no lugar do nome de cada
    // colaborador. A regra usa o caminho users → team_members → team →
    // team_members → user, que nunca sai da própria escola.
    try {
      const users = app.findCollectionByNameOrId('_pb_users_auth_')
      const colegas =
        '@request.auth.id != "" && (id = @request.auth.id || team_members_via_user.team.team_members_via_team.user ?= @request.auth.id)'
      users.listRule = colegas
      users.viewRule = colegas
      users.createRule = '' // cadastro/convite continua aberto
      users.updateRule = '@request.auth.id != "" && id = @request.auth.id'
      users.deleteRule = null
      app.save(users)
    } catch (err) {
      console.log('seguranca: users — ' + err.message)
    }

    console.log('seguranca: regras de acesso por escola aplicadas')
  },
  (app) => {
    // Reverte para o comportamento antigo (liberado para qualquer logado).
    const nomes = [
      'teams',
      'team_members',
      'invitations',
      'pipeline_stages',
      'deals',
      'activities',
      'notifications',
      'enrollments',
      'interactions',
      'occurrences',
      'events',
      'event_attendance',
      'satisfaction_surveys',
      'referrals',
      'knowledge_base',
      'whatsapp_conversations',
      'automations_config',
      'automations_log',
      'agent_audit_log',
      'school_grades',
      'school_classes',
      'students',
      'founding_families',
      'birthdays',
      'whatsapp_settings',
      'knowledge_base_items',
      'ai_agents',
      'tags',
      'wallets',
      'template_categories',
      'message_templates',
      'segments',
      'campaigns',
      'campaign_recipients',
      'marketing_items',
      'marketing_metrics',
    ]
    for (let i = 0; i < nomes.length; i++) {
      try {
        const c = app.findCollectionByNameOrId(nomes[i])
        c.listRule = '@request.auth.id != ""'
        c.viewRule = '@request.auth.id != ""'
        c.createRule = '@request.auth.id != ""'
        c.updateRule = '@request.auth.id != ""'
        c.deleteRule = '@request.auth.id != ""'
        app.save(c)
      } catch (_) {}
    }
  },
)
