migrate(
  (app) => {
    let team
    try {
      team = app.findFirstRecordByData('teams', 'name', 'Colégio Horizonte')
    } catch (_) {
      try {
        const allTeams = app.findRecordsByFilter('teams', '', '-created', 1, 0)
        if (allTeams.length > 0) team = allTeams[0]
      } catch (_) {}
    }
    if (!team) return

    const deals = app.findRecordsByFilter('deals', `team = '${team.id}'`, 'created', 20, 0)
    if (deals.length < 5) return

    // 1. Atualizar deals com visit_conductor, visit_notes, origin, referred_by
    const origins = ['site', 'indicacao', 'redes_sociais', 'evento', 'outdoor', 'outro']
    const conductors = [
      'Profa. Ana Paula (Coordenação)',
      'Prof. Marcelo (Orientador)',
      'Renata (Atendimento Famílias)',
      'Profa. Cláudia (Dir. Pedagógica)',
    ]

    // Link referred_by: Deal 0 referred by Deal 7 (Família Martins)
    const d0 = deals[0]
    const d1 = deals[1]
    const d2 = deals[2]
    const d3 = deals[3]
    const d4 = deals[4]
    const d7 = deals[7] // Helena Martins (matriculada)

    if (d0) {
      d0.set('origin', 'indicacao')
      if (d7) d0.set('referred_by', d7.id)
      d0.set('visit_conductor', conductors[0])
      d0.set(
        'visit_notes',
        'Apresentada metodologia de tutoria personalizada e formação de virtudes. Pais demonstraram interesse no contraturno.',
      )
      app.save(d0)
    }

    if (d1) {
      d1.set('origin', 'redes_sociais')
      d1.set('visit_conductor', conductors[2])
      d1.set(
        'visit_notes',
        'Visita focada no espaço lúdico da Educação Infantil e acompanhamento nutricional.',
      )
      app.save(d1)
    }

    if (d2) {
      d2.set('origin', 'site')
      d2.set('visit_conductor', conductors[1])
      d2.set(
        'visit_notes',
        'Tour completo pelos laboratórios de robótica e biblioteca. Pai conversou com o professor de ciências.',
      )
      app.save(d2)
    }

    if (d3) {
      d3.set('origin', 'indicacao')
      if (d7) d3.set('referred_by', d7.id)
      d3.set('visit_conductor', conductors[0])
      d3.set(
        'visit_notes',
        'Destaque para o plano de tutoria individualizada e o projeto de leitura.',
      )
      app.save(d3)
    }

    if (d4) {
      d4.set('origin', 'evento')
      d4.set('visit_conductor', conductors[3])
      d4.set(
        'visit_notes',
        'Conheceram o colégio na Feira do Livro e agendaram visita com a direção.',
      )
      app.save(d4)
    }

    if (d7) {
      d7.set('origin', 'site')
      d7.set('visit_conductor', conductors[0])
      d7.set('visit_notes', 'Família encantada com o acolhimento da Educação Infantil.')
      app.save(d7)
    }

    // 2. Seed enrollments (matrículas formalizadas / rematrículas)
    const enrollmentsCol = app.findCollectionByNameOrId('enrollments')

    const sampleEnrollments = [
      {
        student_name: 'Helena Martins Albuquerque',
        student_dob: '2022-09-05T00:00:00.000Z',
        grade: 'Infantil 2',
        shift: 'matutino',
        father_name: 'Leonardo Albuquerque',
        mother_name: 'Juliana Martins',
        contact_phone: '(11) 98678-9012',
        contact_email: 'juliana.martins@gmail.com',
        enrollment_type: 'nova_matricula',
        status: 'confirmada',
        deal: d7?.id,
        documents_status: {
          rg_cpf_aluno: 'entregue',
          rg_cpf_responsaveis: 'entregue',
          comprovante_residencia: 'entregue',
          carteira_vacinacao: 'entregue',
          declaracao_transferencia: 'entregue',
          foto_3x4: 'entregue',
        },
        intention: 'sim',
        risk_flags: { inadimplencia: false, faltas_frequentes: false, reclamacoes: false },
      },
      {
        student_name: 'Gabriel Mendes Ribeiro',
        student_dob: '2015-01-10T00:00:00.000Z',
        grade: '5º Ano',
        shift: 'matutino',
        father_name: 'Eduardo Ribeiro',
        mother_name: 'Carla Mendes Ribeiro',
        contact_phone: '(11) 99123-4567',
        contact_email: 'eduardo.ribeiro@uol.com.br',
        enrollment_type: 'rematricula',
        status: 'pendente_documentos',
        deal: d2?.id,
        documents_status: {
          rg_cpf_aluno: 'entregue',
          rg_cpf_responsaveis: 'entregue',
          comprovante_residencia: 'pendente',
          carteira_vacinacao: 'pendente',
          declaracao_transferencia: 'entregue',
          foto_3x4: 'entregue',
        },
        intention: 'indeciso',
        risk_flags: { inadimplencia: false, faltas_frequentes: true, reclamacoes: false },
      },
      {
        student_name: 'Lucas Silva Santos',
        student_dob: '2019-02-14T00:00:00.000Z',
        grade: '1º Ano',
        shift: 'matutino',
        father_name: 'Roberto Santos',
        mother_name: 'Mariana Silva',
        contact_phone: '(11) 98765-4321',
        contact_email: 'mariana.silva@gmail.com',
        enrollment_type: 'rematricula',
        status: 'confirmada',
        deal: d0?.id,
        documents_status: {
          rg_cpf_aluno: 'entregue',
          rg_cpf_responsaveis: 'entregue',
          comprovante_residencia: 'entregue',
          carteira_vacinacao: 'entregue',
          declaracao_transferencia: 'entregue',
          foto_3x4: 'entregue',
        },
        intention: 'sim',
        risk_flags: { inadimplencia: false, faltas_frequentes: false, reclamacoes: false },
      },
      {
        student_name: 'Matheus Antunes Castro',
        student_dob: '2014-03-22T00:00:00.000Z',
        grade: '6º Ano',
        shift: 'vespertino',
        father_name: 'Rodrigo Castro',
        mother_name: 'Patricia Antunes',
        contact_phone: '(11) 97111-2233',
        contact_email: 'patricia.antunes@terra.com.br',
        enrollment_type: 'rematricula',
        status: 'cancelada',
        cancellation_reason: 'mudanca',
        cancellation_notes: 'Família está se mudando para Curitiba a trabalho.',
        documents_status: {
          rg_cpf_aluno: 'pendente',
          rg_cpf_responsaveis: 'pendente',
          comprovante_residencia: 'pendente',
          carteira_vacinacao: 'pendente',
          declaracao_transferencia: 'pendente',
          foto_3x4: 'pendente',
        },
        intention: 'nao',
        risk_flags: { inadimplencia: true, faltas_frequentes: false, reclamacoes: false },
      },
      {
        student_name: 'Beatriz Castro Alencar',
        student_dob: '2012-08-15T00:00:00.000Z',
        grade: '7º Ano',
        shift: 'matutino',
        father_name: 'Paulo Alencar',
        mother_name: 'Luciana Castro',
        contact_phone: '(11) 98234-5678',
        contact_email: 'luciana.castro@yahoo.com.br',
        enrollment_type: 'rematricula',
        status: 'confirmada',
        deal: d3?.id,
        documents_status: {
          rg_cpf_aluno: 'entregue',
          rg_cpf_responsaveis: 'entregue',
          comprovante_residencia: 'entregue',
          carteira_vacinacao: 'entregue',
          declaracao_transferencia: 'entregue',
          foto_3x4: 'entregue',
        },
        intention: 'sim',
        risk_flags: { inadimplencia: false, faltas_frequentes: false, reclamacoes: false },
      },
    ]

    for (const item of sampleEnrollments) {
      try {
        const rec = new Record(enrollmentsCol)
        rec.set('team', team.id)
        if (item.deal) rec.set('deal', item.deal)
        rec.set('student_name', item.student_name)
        rec.set('student_dob', item.student_dob)
        rec.set('grade', item.grade)
        rec.set('shift', item.shift)
        rec.set('father_name', item.father_name)
        rec.set('mother_name', item.mother_name)
        rec.set('contact_phone', item.contact_phone)
        rec.set('contact_email', item.contact_email)
        rec.set('enrollment_type', item.enrollment_type)
        rec.set('status', item.status)
        rec.set('documents_status', item.documents_status)
        if (item.cancellation_reason) rec.set('cancellation_reason', item.cancellation_reason)
        if (item.cancellation_notes) rec.set('cancellation_notes', item.cancellation_notes)
        rec.set('risk_flags', item.risk_flags)
        rec.set('intention', item.intention)
        app.save(rec)
      } catch (_) {}
    }

    // 3. Seed events & attendance
    const eventsCol = app.findCollectionByNameOrId('events')
    const attendanceCol = app.findCollectionByNameOrId('event_attendance')

    const sampleEvents = [
      {
        name: 'Missa de Início do Ano & Bênção das Mochilas',
        type: 'missa',
        event_date: '2026-09-06T10:00:00.000Z',
        description: 'Celebração com todas as famílias e corpo docente na capela do colégio.',
        location: 'Capela São José',
      },
      {
        name: 'Encontro de Pais: Educação do Caráter na Era Digital',
        type: 'reuniao_pais',
        event_date: '2026-09-15T19:30:00.000Z',
        description: 'Palestra com psicopedagoga sobre uso consciente de telas e virtudes.',
        location: 'Auditório Principal',
      },
      {
        name: 'Festa da Família & Mostra Pedagógica',
        type: 'festa',
        event_date: '2026-10-03T09:00:00.000Z',
        description: 'Apresentações dos alunos, oficinas e confraternização de famílias.',
        location: 'Quadra Poliesportiva',
      },
    ]

    const createdEvents = []
    for (const ev of sampleEvents) {
      try {
        const rec = new Record(eventsCol)
        rec.set('team', team.id)
        rec.set('name', ev.name)
        rec.set('type', ev.type)
        rec.set('event_date', ev.event_date)
        rec.set('description', ev.description)
        rec.set('location', ev.location)
        app.save(rec)
        createdEvents.push(rec)
      } catch (_) {}
    }

    if (createdEvents.length > 0 && d7) {
      try {
        const att = new Record(attendanceCol)
        att.set('team', team.id)
        att.set('event', createdEvents[0].id)
        att.set('deal', d7.id)
        att.set('attendees_count', 3)
        att.set('notes', 'Presença confirmada dos pais e aluna.')
        att.set('confirmed', true)
        app.save(att)
      } catch (_) {}
    }

    // 4. Seed occurrences & compliments
    const occurrencesCol = app.findCollectionByNameOrId('occurrences')
    const sampleOccurrences = [
      {
        deal: d7?.id,
        student_name: 'Helena Martins Albuquerque',
        type: 'elogio',
        date: '2026-08-26T14:00:00.000Z',
        description:
          'Excelente adaptação nos primeiros dias, muito comunicativa e carinhosa com os colegas.',
        action_taken: 'Elogio registrado e compartilhado com a família via agenda digital.',
      },
      {
        deal: d0?.id,
        student_name: 'Lucas Silva Santos',
        type: 'elogio',
        date: '2026-08-25T11:00:00.000Z',
        description: 'Destaque na aula de ciências pela curiosidade e respeito aos colegas.',
        action_taken: 'Feedback positivo enviado para os pais.',
      },
      {
        deal: d2?.id,
        student_name: 'Gabriel Mendes Ribeiro',
        type: 'ocorrencia_leve',
        date: '2026-08-20T10:30:00.000Z',
        description: 'Esqueceu o material de robótica pela segunda vez na semana.',
        action_taken: 'Orientador conversou com o aluno para incentivar a organização da mochila.',
      },
    ]

    for (const occ of sampleOccurrences) {
      try {
        const rec = new Record(occurrencesCol)
        rec.set('team', team.id)
        if (occ.deal) rec.set('deal', occ.deal)
        rec.set('student_name', occ.student_name)
        rec.set('type', occ.type)
        rec.set('date', occ.date)
        rec.set('description', occ.description)
        rec.set('action_taken', occ.action_taken)
        app.save(rec)
      } catch (_) {}
    }

    // 5. Seed satisfaction surveys
    const surveysCol = app.findCollectionByNameOrId('satisfaction_surveys')
    const sampleSurveys = [
      {
        deal: d7?.id,
        survey_date: '2026-08-27T00:00:00.000Z',
        score: 10,
        comments:
          'Processo de acolhimento impecável! Estamos muito felizes com a escolha do colégio.',
        categories: { acolhimento: 10, comunicacao: 10, infraestrutura: 9, pedagogico: 10 },
        followup_status: 'resolvido',
      },
      {
        deal: d3?.id,
        survey_date: '2026-08-26T00:00:00.000Z',
        score: 9,
        comments: 'Muito boa a reunião com a coordenação. Atendimento atencioso e transparente.',
        categories: { acolhimento: 9, comunicacao: 9, infraestrutura: 8, pedagogico: 10 },
        followup_status: 'resolvido',
      },
      {
        deal: d2?.id,
        survey_date: '2026-08-22T00:00:00.000Z',
        score: 5,
        comments:
          'Gostamos da visita, mas achamos o processo de envio dos boletos confuso no portal.',
        categories: { acolhimento: 7, comunicacao: 4, infraestrutura: 8, pedagogico: 7 },
        followup_status: 'pendente',
      },
    ]

    for (const surv of sampleSurveys) {
      try {
        const rec = new Record(surveysCol)
        rec.set('team', team.id)
        if (surv.deal) rec.set('deal', surv.deal)
        rec.set('survey_date', surv.survey_date)
        rec.set('score', surv.score)
        rec.set('comments', surv.comments)
        rec.set('categories', surv.categories)
        rec.set('followup_status', surv.followup_status)
        app.save(rec)
      } catch (_) {}
    }

    // 6. Seed referrals (indicações)
    const referralsCol = app.findCollectionByNameOrId('referrals')
    if (d7 && d0) {
      try {
        const ref1 = new Record(referralsCol)
        ref1.set('team', team.id)
        ref1.set('referrer_deal', d7.id)
        ref1.set('referred_deal', d0.id)
        ref1.set('referred_name', 'Lucas Silva Santos (Família Silva)')
        ref1.set('referred_phone', '(11) 98765-4321')
        ref1.set('status', 'matriculada')
        ref1.set('referral_date', '2026-08-20T00:00:00.000Z')
        ref1.set('reward_notes', 'Kit Boas-Vindas + Carta de Agradecimento da Direção')
        ref1.set('thanked', true)
        app.save(ref1)
      } catch (_) {}
    }

    if (d7 && d3) {
      try {
        const ref2 = new Record(referralsCol)
        ref2.set('team', team.id)
        ref2.set('referrer_deal', d7.id)
        ref2.set('referred_deal', d3.id)
        ref2.set('referred_name', 'Beatriz Castro Alencar (Família Castro)')
        ref2.set('referred_phone', '(11) 98234-5678')
        ref2.set('status', 'aguardando')
        ref2.set('referral_date', '2026-08-24T00:00:00.000Z')
        ref2.set('reward_notes', 'Pendente confirmação de matrícula')
        ref2.set('thanked', false)
        app.save(ref2)
      } catch (_) {}
    }

    // 7. Seed interactions
    const interactionsCol = app.findCollectionByNameOrId('interactions')
    const sampleInteractions = [
      {
        deal: d7?.id,
        type: 'whatsapp',
        interaction_date: '2026-08-26T15:00:00.000Z',
        description:
          'Envio de mensagem de boas-vindas com o guia da família e link do grupo de pais.',
      },
      {
        deal: d0?.id,
        type: 'ligacao',
        interaction_date: '2026-08-25T14:30:00.000Z',
        description: 'Ligação para confirmar detalhes do transporte escolar e turno matutino.',
      },
      {
        deal: d3?.id,
        type: 'reuniao_presencial',
        interaction_date: '2026-08-25T10:00:00.000Z',
        description:
          'Reunião de alinhamento com a coordenação pedagógica sobre nivelamento de inglês.',
      },
    ]

    for (const inter of sampleInteractions) {
      try {
        const rec = new Record(interactionsCol)
        rec.set('team', team.id)
        if (inter.deal) rec.set('deal', inter.deal)
        rec.set('type', inter.type)
        rec.set('interaction_date', inter.interaction_date)
        rec.set('description', inter.description)
        app.save(rec)
      } catch (_) {}
    }
  },
  (app) => {},
)
