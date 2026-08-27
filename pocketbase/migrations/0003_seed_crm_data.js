migrate(
  (app) => {
    const users = app.findCollectionByNameOrId('_pb_users_auth_')
    const teams = app.findCollectionByNameOrId('teams')
    const teamMembers = app.findCollectionByNameOrId('team_members')
    const pipelineStages = app.findCollectionByNameOrId('pipeline_stages')
    const deals = app.findCollectionByNameOrId('deals')
    const activities = app.findCollectionByNameOrId('activities')
    const notifications = app.findCollectionByNameOrId('notifications')

    // 1. Seed or find admin user
    let adminUser
    try {
      adminUser = app.findAuthRecordByEmail('_pb_users_auth_', 'alfredo.assis@gmail.com')
    } catch (_) {
      adminUser = new Record(users)
      adminUser.setEmail('alfredo.assis@gmail.com')
      adminUser.setPassword('Skip@Pass')
      adminUser.setVerified(true)
      adminUser.set('name', 'Alfredo Assis')
      app.save(adminUser)
    }

    // Also seed a couple demo sales reps
    let rep1
    try {
      rep1 = app.findAuthRecordByEmail('_pb_users_auth_', 'beatriz.lima@nexocrm.com.br')
    } catch (_) {
      rep1 = new Record(users)
      rep1.setEmail('beatriz.lima@nexocrm.com.br')
      rep1.setPassword('Skip@Pass')
      rep1.setVerified(true)
      rep1.set('name', 'Beatriz Lima')
      app.save(rep1)
    }

    let rep2
    try {
      rep2 = app.findAuthRecordByEmail('_pb_users_auth_', 'carlos.moraes@nexocrm.com.br')
    } catch (_) {
      rep2 = new Record(users)
      rep2.setEmail('carlos.moraes@nexocrm.com.br')
      rep2.setPassword('Skip@Pass')
      rep2.setVerified(true)
      rep2.set('name', 'Carlos Moraes')
      app.save(rep2)
    }

    // 2. Seed Team "Nexo Comercial"
    let team
    try {
      team = app.findFirstRecordByData('teams', 'name', 'Nexo Comercial')
    } catch (_) {
      team = new Record(teams)
      team.set('name', 'Nexo Comercial')
      team.set('description', 'Equipe de vendas enterprise & mid-market Nexo CRM')
      team.set('creator', adminUser.id)
      team.set('automations_enabled', true)
      app.save(team)
    }

    // 3. Team members
    const seedMember = (userId, role, status) => {
      try {
        const records = app.findRecordsByFilter(
          'team_members',
          `team = '${team.id}' && user = '${userId}'`,
          '',
          1,
          0,
        )
        if (records.length === 0) throw new Error('not found')
      } catch (_) {
        const member = new Record(teamMembers)
        member.set('team', team.id)
        member.set('user', userId)
        member.set('role', role)
        member.set('status', status)
        app.save(member)
      }
    }

    seedMember(adminUser.id, 'admin', 'active')
    seedMember(rep1.id, 'member', 'active')
    seedMember(rep2.id, 'member', 'active')

    // 4. Pipeline Stages
    const defaultStages = [
      {
        name: 'Prospecção',
        position: 1,
        color: '#3B82F6',
        is_closed: false,
        follow_up_after_days: 7,
      },
      {
        name: 'Qualificação',
        position: 2,
        color: '#8B5CF6',
        is_closed: false,
        follow_up_after_days: 5,
      },
      {
        name: 'Proposta',
        position: 3,
        color: '#F59E0B',
        is_closed: false,
        follow_up_after_days: 3,
      },
      {
        name: 'Negociação',
        position: 4,
        color: '#EF4444',
        is_closed: false,
        follow_up_after_days: 2,
      },
      {
        name: 'Fechado (Ganho)',
        position: 5,
        color: '#10B981',
        is_closed: true,
        follow_up_after_days: null,
      },
      {
        name: 'Fechado (Perdido)',
        position: 6,
        color: '#6B7280',
        is_closed: true,
        follow_up_after_days: null,
      },
    ]

    const stageMap = {}
    for (const s of defaultStages) {
      try {
        const existing = app.findRecordsByFilter(
          'pipeline_stages',
          `team = '${team.id}' && name = '${s.name}'`,
          '',
          1,
          0,
        )
        if (existing.length > 0) {
          stageMap[s.name] = existing[0]
          continue
        }
      } catch (_) {}

      const stageRec = new Record(pipelineStages)
      stageRec.set('team', team.id)
      stageRec.set('name', s.name)
      stageRec.set('position', s.position)
      stageRec.set('color', s.color)
      stageRec.set('is_closed', s.is_closed)
      if (s.follow_up_after_days !== null) {
        stageRec.set('follow_up_after_days', s.follow_up_after_days)
      }
      app.save(stageRec)
      stageMap[s.name] = stageRec
    }

    // 5. Seed Deals
    const now = new Date()
    const formatIsoDate = (d) => d.toISOString().replace('T', ' ').substring(0, 19) + 'Z'
    const addDays = (d, n) => {
      const res = new Date(d)
      res.setDate(res.getDate() + n)
      return res
    }

    const sampleDeals = [
      {
        title: 'Expansão Plataforma Cloud',
        company: 'Loggi Tech do Brasil',
        contact_name: 'Renata Silveira',
        contact_email: 'renata.silveira@loggitech.com.br',
        contact_phone: '(11) 98765-4321',
        value: 85000,
        stage: stageMap['Proposta']?.id,
        owner: adminUser.id,
        expected_close_date: formatIsoDate(addDays(now, 14)),
        notes: 'Cliente solicitou proposta customizada para 150 licenças corporativas.',
        last_activity_at: formatIsoDate(addDays(now, -1)),
      },
      {
        title: 'Implementação CRM Enterprise',
        company: 'Banco Votoran S.A.',
        contact_name: 'Marcos Aurelio',
        contact_email: 'marcos.aurelio@bancovotoran.com.br',
        contact_phone: '(11) 97123-8899',
        value: 195000,
        stage: stageMap['Negociação']?.id,
        owner: rep1.id,
        expected_close_date: formatIsoDate(addDays(now, 7)),
        notes: 'Minuta contratual em análise pelo jurídico. Reunião de alinhamento final agendada.',
        last_activity_at: formatIsoDate(addDays(now, 0)),
      },
      {
        title: 'Migração de Legado para SaaS',
        company: 'Rede Farma Mais',
        contact_name: 'Juliana Paes',
        contact_email: 'juliana@farmamais.com.br',
        contact_phone: '(21) 99888-1122',
        value: 62000,
        stage: stageMap['Qualificação']?.id,
        owner: adminUser.id,
        expected_close_date: formatIsoDate(addDays(now, 25)),
        notes: 'Demonstração do produto realizada com excelente feedback da diretoria.',
        last_activity_at: formatIsoDate(addDays(now, -6)), // overdue follow up trigger!
      },
      {
        title: 'Consultoria de Automação Comercial',
        company: 'Grupo Horizonte Logística',
        contact_name: 'Eduardo Fontes',
        contact_email: 'eduardo@horizontelog.com.br',
        contact_phone: '(31) 98456-7890',
        value: 48000,
        stage: stageMap['Prospecção']?.id,
        owner: rep2.id,
        expected_close_date: formatIsoDate(addDays(now, 40)),
        notes: 'Primeiro contato via Inbound. Lead muito qualificado.',
        last_activity_at: formatIsoDate(addDays(now, -2)),
      },
      {
        title: 'Contrato Anual de Licenciamento',
        company: 'Soluções Integradas Delta',
        contact_name: 'Camila Rocha',
        contact_email: 'camila@deltasolucoes.com.br',
        contact_phone: '(41) 99123-4567',
        value: 120000,
        stage: stageMap['Fechado (Ganho)']?.id,
        owner: adminUser.id,
        expected_close_date: formatIsoDate(addDays(now, -5)),
        closed_at: formatIsoDate(addDays(now, -5)),
        notes: 'Contrato assinado digitalmente! Onboarding iniciado.',
        last_activity_at: formatIsoDate(addDays(now, -5)),
      },
      {
        title: 'Licenças Adicionais Vendas',
        company: 'Alpha Distribuidora',
        contact_name: 'Lucas Nogueira',
        contact_email: 'lucas@alphadist.com.br',
        contact_phone: '(19) 98321-6540',
        value: 34000,
        stage: stageMap['Fechado (Ganho)']?.id,
        owner: rep1.id,
        expected_close_date: formatIsoDate(addDays(now, -10)),
        closed_at: formatIsoDate(addDays(now, -10)),
        notes: 'Upgrade aprovado pelo comitê financeiro.',
        last_activity_at: formatIsoDate(addDays(now, -10)),
      },
      {
        title: 'Projeto Omnichannel B2B',
        company: 'Inovare Têxtil',
        contact_name: 'Patricia Gomes',
        contact_email: 'patricia@inovaretextil.com.br',
        contact_phone: '(47) 99765-1234',
        value: 75000,
        stage: stageMap['Proposta']?.id,
        owner: rep2.id,
        expected_close_date: formatIsoDate(addDays(now, 18)),
        notes: 'Apresentação da proposta comercial feita na última quarta.',
        last_activity_at: formatIsoDate(addDays(now, -1)),
      },
    ]

    const createdDeals = []
    for (const d of sampleDeals) {
      if (!d.stage) continue
      try {
        const existing = app.findRecordsByFilter(
          'deals',
          `team = '${team.id}' && title = '${d.title}'`,
          '',
          1,
          0,
        )
        if (existing.length > 0) {
          createdDeals.push(existing[0])
          continue
        }
      } catch (_) {}

      const dealRec = new Record(deals)
      dealRec.set('team', team.id)
      dealRec.set('title', d.title)
      dealRec.set('company', d.company)
      dealRec.set('contact_name', d.contact_name)
      dealRec.set('contact_email', d.contact_email)
      dealRec.set('contact_phone', d.contact_phone)
      dealRec.set('value', d.value)
      dealRec.set('stage', d.stage)
      dealRec.set('owner', d.owner)
      dealRec.set('expected_close_date', d.expected_close_date)
      if (d.closed_at) dealRec.set('closed_at', d.closed_at)
      dealRec.set('notes', d.notes)
      dealRec.set('last_activity_at', d.last_activity_at)
      app.save(dealRec)
      createdDeals.push(dealRec)
    }

    // 6. Seed Activities
    if (createdDeals.length > 0) {
      const sampleActivities = [
        {
          deal: createdDeals[0].id,
          type: 'follow-up',
          title: 'Enviar revisão da cláusula de SLA para Renata',
          due_at: formatIsoDate(addDays(now, 0)), // Today
          completed: false,
          created_by: adminUser.id,
        },
        {
          deal: createdDeals[1].id,
          type: 'meeting',
          title: 'Reunião de alinhamento com Jurídico e CTO',
          due_at: formatIsoDate(addDays(now, 1)), // Tomorrow
          completed: false,
          created_by: rep1.id,
        },
        {
          deal: createdDeals[2].id,
          type: 'follow-up',
          title: 'Ligar para Juliana para checar validação do teste técnico',
          due_at: formatIsoDate(addDays(now, -2)), // Overdue!
          completed: false,
          created_by: adminUser.id,
        },
        {
          deal: createdDeals[0].id,
          type: 'call',
          title: 'Ligação de alinhamento com a diretoria de compras',
          due_at: formatIsoDate(addDays(now, -1)),
          completed: true,
          completed_at: formatIsoDate(addDays(now, -1)),
          created_by: adminUser.id,
        },
        {
          deal: createdDeals[4].id,
          type: 'note',
          title: 'Negócio marcado como ganho — Contrato assinado!',
          completed: true,
          completed_at: formatIsoDate(addDays(now, -5)),
          created_by: adminUser.id,
        },
      ]

      for (const act of sampleActivities) {
        try {
          const existing = app.findRecordsByFilter(
            'activities',
            `deal = '${act.deal}' && title = '${act.title}'`,
            '',
            1,
            0,
          )
          if (existing.length > 0) continue
        } catch (_) {}

        const actRec = new Record(activities)
        actRec.set('deal', act.deal)
        actRec.set('type', act.type)
        actRec.set('title', act.title)
        if (act.due_at) actRec.set('due_at', act.due_at)
        actRec.set('completed', act.completed)
        if (act.completed_at) actRec.set('completed_at', act.completed_at)
        actRec.set('created_by', act.created_by)
        app.save(actRec)
      }
    }

    // 7. Seed Notifications for admin
    try {
      const existingNotif = app.findRecordsByFilter(
        'notifications',
        `user = '${adminUser.id}'`,
        '',
        1,
        0,
      )
      if (existingNotif.length === 0) {
        const notif1 = new Record(notifications)
        notif1.set('user', adminUser.id)
        notif1.set('title', '🎉 Novo negócio fechado!')
        notif1.set('message', 'Soluções Integradas Delta (R$ 120.000,00) foi marcado como Ganho.')
        notif1.set('link', '/pipeline')
        notif1.set('read', false)
        app.save(notif1)

        const notif2 = new Record(notifications)
        notif2.set('user', adminUser.id)
        notif2.set('title', '⏰ Follow-up pendente hoje')
        notif2.set('message', 'Você tem 2 atividades programadas para hoje.')
        notif2.set('link', '/followups')
        notif2.set('read', false)
        app.save(notif2)
      }
    } catch (_) {}
  },
  (app) => {
    // down migration
  },
)
