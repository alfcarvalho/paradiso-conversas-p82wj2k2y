migrate(
  (app) => {
    const deals = app.findCollectionByNameOrId('deals')

    // Add fields to deals if not already present
    // Child info
    if (!deals.fields.getByName('child_name')) {
      deals.fields.add(new TextField({ name: 'child_name' }))
    }
    if (!deals.fields.getByName('child_dob')) {
      deals.fields.add(new DateField({ name: 'child_dob' }))
    }
    if (!deals.fields.getByName('grade')) {
      deals.fields.add(new TextField({ name: 'grade' }))
    }
    if (!deals.fields.getByName('shift')) {
      deals.fields.add(
        new SelectField({
          name: 'shift',
          values: ['matutino', 'vespertino'],
          maxSelect: 1,
        }),
      )
    }

    // Parents info
    if (!deals.fields.getByName('father_name')) {
      deals.fields.add(new TextField({ name: 'father_name' }))
    }
    if (!deals.fields.getByName('mother_name')) {
      deals.fields.add(new TextField({ name: 'mother_name' }))
    }

    // Flow tracking
    if (!deals.fields.getByName('visit_date')) {
      deals.fields.add(new DateField({ name: 'visit_date' }))
    }
    if (!deals.fields.getByName('post_visit_sent_at')) {
      deals.fields.add(new DateField({ name: 'post_visit_sent_at' }))
    }
    if (!deals.fields.getByName('post_visit_feedback')) {
      deals.fields.add(new TextField({ name: 'post_visit_feedback' }))
    }
    if (!deals.fields.getByName('post_visit_status')) {
      deals.fields.add(
        new SelectField({
          name: 'post_visit_status',
          values: ['pendente', 'enviado', 'respondido'],
          maxSelect: 1,
        }),
      )
    }
    if (!deals.fields.getByName('negotiation_notes')) {
      deals.fields.add(new TextField({ name: 'negotiation_notes' }))
    }
    if (!deals.fields.getByName('negotiation_status')) {
      deals.fields.add(
        new SelectField({
          name: 'negotiation_status',
          values: ['pendente', 'em_andamento', 'concluido'],
          maxSelect: 1,
        }),
      )
    }
    if (!deals.fields.getByName('registration_link_sent_at')) {
      deals.fields.add(new DateField({ name: 'registration_link_sent_at' }))
    }
    if (!deals.fields.getByName('registration_completed_at')) {
      deals.fields.add(new DateField({ name: 'registration_completed_at' }))
    }

    // Make company and value optional on existing collection so school deals can omit them if desired
    const companyField = deals.fields.getByName('company')
    if (companyField) {
      companyField.required = false
    }
    const valueField = deals.fields.getByName('value')
    if (valueField) {
      valueField.required = false
    }

    app.save(deals)

    // Add indexes for grade and visit_date
    deals.addIndex('idx_deals_grade', false, 'grade', '')
    deals.addIndex('idx_deals_visit_date', false, 'visit_date', '')
    deals.addIndex('idx_deals_child_name', false, 'child_name', '')
    app.save(deals)

    // Now update or create pipeline stages for default teams and re-seed school deals
    const teams = app.findCollectionByNameOrId('teams')
    const pipelineStages = app.findCollectionByNameOrId('pipeline_stages')
    const users = app.findCollectionByNameOrId('_pb_users_auth_')

    // Find admin and reps
    let adminUser
    try {
      adminUser = app.findAuthRecordByEmail('_pb_users_auth_', 'alfredo.assis@gmail.com')
    } catch (_) {}

    let rep1
    try {
      rep1 = app.findAuthRecordByEmail('_pb_users_auth_', 'beatriz.lima@nexocrm.com.br')
    } catch (_) {}

    let rep2
    try {
      rep2 = app.findAuthRecordByEmail('_pb_users_auth_', 'carlos.moraes@nexocrm.com.br')
    } catch (_) {}

    // Find or update team name to "Colégio Horizonte" or keep existing
    let team
    try {
      team = app.findFirstRecordByData('teams', 'name', 'Nexo Comercial')
      team.set('name', 'Colégio Horizonte')
      team.set('description', 'Captação e Matrículas - Colégio Horizonte')
      app.save(team)
    } catch (_) {
      try {
        const allTeams = app.findRecordsByFilter('teams', '', '-created', 1, 0)
        if (allTeams.length > 0) team = allTeams[0]
      } catch (_) {}
    }

    if (!team) return

    // The 9 school pipeline stages
    const schoolStages = [
      {
        name: 'Contato Inicial',
        position: 1,
        color: '#3B82F6',
        is_closed: false,
        follow_up_after_days: 2,
      },
      {
        name: 'Visita Agendada',
        position: 2,
        color: '#8B5CF6',
        is_closed: false,
        follow_up_after_days: 1,
      },
      {
        name: 'Visita Realizada',
        position: 3,
        color: '#6366F1',
        is_closed: false,
        follow_up_after_days: 2,
      },
      {
        name: 'Pós-Visita',
        position: 4,
        color: '#06B6D4',
        is_closed: false,
        follow_up_after_days: 2,
      },
      {
        name: 'Em Negociação',
        position: 5,
        color: '#F59E0B',
        is_closed: false,
        follow_up_after_days: 3,
      },
      {
        name: 'Contrato Fechado',
        position: 6,
        color: '#10B981',
        is_closed: false,
        follow_up_after_days: 2,
      },
      {
        name: 'Cadastro Enviado',
        position: 7,
        color: '#14B8A6',
        is_closed: false,
        follow_up_after_days: 2,
      },
      {
        name: 'Matrícula Concluída',
        position: 8,
        color: '#059669',
        is_closed: true,
        follow_up_after_days: 0,
      },
      { name: 'Perdido', position: 9, color: '#EF4444', is_closed: true, follow_up_after_days: 0 },
    ]

    // Remove old unused stages if empty or update/create the 9 school stages
    const stageMap = {}
    for (const s of schoolStages) {
      try {
        const existing = app.findRecordsByFilter(
          'pipeline_stages',
          `team = '${team.id}' && name = '${s.name}'`,
          '',
          1,
          0,
        )
        if (existing.length > 0) {
          const st = existing[0]
          st.set('position', s.position)
          st.set('color', s.color)
          st.set('is_closed', s.is_closed)
          st.set('follow_up_after_days', s.follow_up_after_days)
          app.save(st)
          stageMap[s.name] = st
          continue
        }
      } catch (_) {}

      const newSt = new Record(pipelineStages)
      newSt.set('team', team.id)
      newSt.set('name', s.name)
      newSt.set('position', s.position)
      newSt.set('color', s.color)
      newSt.set('is_closed', s.is_closed)
      newSt.set('follow_up_after_days', s.follow_up_after_days)
      app.save(newSt)
      stageMap[s.name] = newSt
    }

    // Clean old demo deals that don't match school context
    try {
      const oldDeals = app.findRecordsByFilter('deals', `team = '${team.id}'`, '', 100, 0)
      for (const od of oldDeals) {
        if (!od.getString('child_name')) {
          try {
            app.delete(od)
          } catch (_) {}
        }
      }
    } catch (_) {}

    // Seed realistic school leads (families)
    const now = new Date()
    const formatIso = (d) => d.toISOString().replace('T', ' ').substring(0, 19) + 'Z'
    const addDays = (d, n) => {
      const r = new Date(d)
      r.setDate(r.getDate() + n)
      return r
    }

    const schoolDeals = [
      {
        title: 'Família Silva (Lucas Silva)',
        child_name: 'Lucas Silva Santos',
        child_dob: '2019-02-14 00:00:00.000Z',
        grade: '1º Ano',
        shift: 'matutino',
        father_name: 'Roberto Santos',
        mother_name: 'Mariana Silva',
        contact_name: 'Mariana Silva',
        contact_phone: '(11) 98765-4321',
        contact_email: 'mariana.silva@gmail.com',
        stage: stageMap['Contato Inicial']?.id,
        owner: adminUser?.id,
        notes: 'Mãe ligou interessada em metodologia bilíngue para o 1º ano.',
      },
      {
        title: 'Família Oliveira (Sophia Oliveira)',
        child_name: 'Sophia Oliveira Prado',
        child_dob: '2021-05-20 00:00:00.000Z',
        grade: 'Infantil 4',
        shift: 'vespertino',
        father_name: 'Carlos Prado',
        mother_name: 'Fernanda Oliveira',
        contact_name: 'Fernanda Oliveira',
        contact_phone: '(11) 97654-3210',
        contact_email: 'fernanda.prado@hotmail.com',
        stage: stageMap['Visita Agendada']?.id,
        owner: rep1?.id || adminUser?.id,
        visit_date: formatIso(addDays(now, 2)),
        notes: 'Visita agendada para conhecer o espaço da Educação Infantil e parquinho.',
      },
      {
        title: 'Família Mendes (Gabriel Mendes)',
        child_name: 'Gabriel Mendes Ribeiro',
        child_dob: '2015-01-10 00:00:00.000Z',
        grade: '5º Ano',
        shift: 'matutino',
        father_name: 'Eduardo Ribeiro',
        mother_name: 'Carla Mendes Ribeiro',
        contact_name: 'Eduardo Ribeiro',
        contact_phone: '(11) 99123-4567',
        contact_email: 'eduardo.ribeiro@uol.com.br',
        stage: stageMap['Visita Realizada']?.id,
        owner: rep2?.id || adminUser?.id,
        visit_date: formatIso(addDays(now, -3)),
        last_activity_at: formatIso(addDays(now, -3)),
        notes: 'Visita realizada na terça-feira. Conheceram os laboratórios e quadras.',
      },
      {
        title: 'Família Castro (Beatriz Castro)',
        child_name: 'Beatriz Castro Alencar',
        child_dob: '2012-08-15 00:00:00.000Z',
        grade: '7º Ano',
        shift: 'matutino',
        father_name: 'Paulo Alencar',
        mother_name: 'Luciana Castro',
        contact_name: 'Luciana Castro',
        contact_phone: '(11) 98234-5678',
        contact_email: 'luciana.castro@yahoo.com.br',
        stage: stageMap['Pós-Visita']?.id,
        owner: adminUser?.id,
        visit_date: formatIso(addDays(now, -2)),
        post_visit_sent_at: formatIso(addDays(now, -1)),
        post_visit_status: 'respondido',
        post_visit_feedback:
          'Gostaram muito da estrutura, mas querem conversar com a direção sobre desconto para irmãos.',
        notes: 'Família com 2 filhos; adoraram a proposta pedagógica.',
      },
      {
        title: 'Família Ferreira (Pedro Henrique Ferreira)',
        child_name: 'Pedro Henrique Ferreira',
        child_dob: '2010-04-02 00:00:00.000Z',
        grade: '9º Ano',
        shift: 'matutino',
        father_name: 'Marcelo Ferreira',
        mother_name: 'Renata Ferreira',
        contact_name: 'Marcelo Ferreira',
        contact_phone: '(11) 97345-6789',
        contact_email: 'marcelo.ferreira@gmail.com',
        stage: stageMap['Em Negociação']?.id,
        owner: rep1?.id || adminUser?.id,
        visit_date: formatIso(addDays(now, -5)),
        post_visit_sent_at: formatIso(addDays(now, -4)),
        post_visit_status: 'respondido',
        post_visit_feedback: 'Adoraram os projetos de robótica e olimpíadas do colégio.',
        negotiation_notes: 'Pai solicitou bolsa de 15% na mensalidade para fechar contrato anual.',
        negotiation_status: 'em_andamento',
        notes: 'Em análise pela coordenação financeira.',
      },
      {
        title: 'Família Souza (Laura Souza)',
        child_name: 'Laura Souza Carvalho',
        child_dob: '2017-11-25 00:00:00.000Z',
        grade: '2º Ano',
        shift: 'vespertino',
        father_name: 'Guilherme Carvalho',
        mother_name: 'Camila Souza',
        contact_name: 'Camila Souza',
        contact_phone: '(11) 98456-7890',
        contact_email: 'camila.souza@outlook.com',
        stage: stageMap['Contrato Fechado']?.id,
        owner: rep2?.id || adminUser?.id,
        visit_date: formatIso(addDays(now, -6)),
        post_visit_status: 'respondido',
        negotiation_status: 'concluido',
        negotiation_notes: 'Condições aceitas. Matrícula com desconto de antecipação aprovado.',
        notes: 'Contrato pedagógico assinado verbalmente. Preparando envio do link de matrícula.',
      },
      {
        title: 'Família Ramos (Enzo Ramos)',
        child_name: 'Enzo Ramos Barbosa',
        child_dob: '2009-03-12 00:00:00.000Z',
        grade: '1ª Série EM',
        shift: 'matutino',
        father_name: 'Fabio Barbosa',
        mother_name: 'Aline Ramos',
        contact_name: 'Aline Ramos',
        contact_phone: '(11) 99567-8901',
        contact_email: 'aline.ramos@gmail.com',
        stage: stageMap['Cadastro Enviado']?.id,
        owner: adminUser?.id,
        visit_date: formatIso(addDays(now, -7)),
        registration_link_sent_at: formatIso(addDays(now, -1)),
        notes:
          'Link do sistema escolar enviado via WhatsApp e e-mail. Aguardando upload dos documentos.',
      },
      {
        title: 'Família Martins (Helena Martins)',
        child_name: 'Helena Martins Albuquerque',
        child_dob: '2022-09-05 00:00:00.000Z',
        grade: 'Infantil 2',
        shift: 'matutino',
        father_name: 'Leonardo Albuquerque',
        mother_name: 'Juliana Martins',
        contact_name: 'Juliana Martins',
        contact_phone: '(11) 98678-9012',
        contact_email: 'juliana.martins@gmail.com',
        stage: stageMap['Matrícula Concluída']?.id,
        owner: rep1?.id || adminUser?.id,
        visit_date: formatIso(addDays(now, -10)),
        registration_link_sent_at: formatIso(addDays(now, -4)),
        registration_completed_at: formatIso(addDays(now, -2)),
        closed_at: formatIso(addDays(now, -2)),
        notes:
          'Documentação completa e primeira mensalidade quitada. Aluna matriculada no Infantil 2!',
      },
      {
        title: 'Família Costa (Arthur Costa)',
        child_name: 'Arthur Costa Brandão',
        child_dob: '2016-06-30 00:00:00.000Z',
        grade: '3º Ano',
        shift: 'vespertino',
        father_name: 'Marcos Brandão',
        mother_name: 'Patricia Costa',
        contact_name: 'Patricia Costa',
        contact_phone: '(11) 97789-0123',
        contact_email: 'patricia.costa@empresa.com.br',
        stage: stageMap['Perdido']?.id,
        owner: adminUser?.id,
        closed_at: formatIso(addDays(now, -8)),
        notes: 'Família optou por escola mais próxima da residência dos avós.',
      },
    ]

    for (const d of schoolDeals) {
      if (!d.stage) continue
      try {
        const existing = app.findRecordsByFilter(
          'deals',
          `team = '${team.id}' && child_name = '${d.child_name}'`,
          '',
          1,
          0,
        )
        if (existing.length > 0) continue
      } catch (_) {}

      const dealRec = new Record(deals)
      dealRec.set('team', team.id)
      dealRec.set('title', d.title)
      dealRec.set('company', '')
      dealRec.set('value', 0)
      dealRec.set('child_name', d.child_name)
      dealRec.set('child_dob', d.child_dob)
      dealRec.set('grade', d.grade)
      dealRec.set('shift', d.shift)
      dealRec.set('father_name', d.father_name)
      dealRec.set('mother_name', d.mother_name)
      dealRec.set('contact_name', d.contact_name)
      dealRec.set('contact_phone', d.contact_phone)
      dealRec.set('contact_email', d.contact_email)
      dealRec.set('stage', d.stage)
      if (d.owner) dealRec.set('owner', d.owner)
      if (d.visit_date) dealRec.set('visit_date', d.visit_date)
      if (d.post_visit_sent_at) dealRec.set('post_visit_sent_at', d.post_visit_sent_at)
      if (d.post_visit_feedback) dealRec.set('post_visit_feedback', d.post_visit_feedback)
      if (d.post_visit_status) dealRec.set('post_visit_status', d.post_visit_status)
      if (d.negotiation_notes) dealRec.set('negotiation_notes', d.negotiation_notes)
      if (d.negotiation_status) dealRec.set('negotiation_status', d.negotiation_status)
      if (d.registration_link_sent_at)
        dealRec.set('registration_link_sent_at', d.registration_link_sent_at)
      if (d.registration_completed_at)
        dealRec.set('registration_completed_at', d.registration_completed_at)
      if (d.closed_at) dealRec.set('closed_at', d.closed_at)
      dealRec.set('notes', d.notes)
      dealRec.set('last_activity_at', d.last_activity_at || formatIso(now))
      app.save(dealRec)
    }
  },
  (app) => {
    // down migration
  },
)
