migrate(
  (app) => {
    const deals = app.findCollectionByNameOrId('deals')

    // Novos campos no deal / família:
    // visit_conductor (texto): nome de quem conduziu a visita
    // visit_notes (texto longo / editor): observações da visita, destaques da Educação Personalizada
    // origin (select): origem do lead — site, indicacao, redes_sociais, evento, outdoor, outro
    // referred_by (relação): link para outra família (deal) que indicou

    if (!deals.fields.getByName('visit_conductor')) {
      deals.fields.add(
        new TextField({
          name: 'visit_conductor',
          required: false,
        }),
      )
    }

    if (!deals.fields.getByName('visit_notes')) {
      deals.fields.add(
        new TextField({
          name: 'visit_notes',
          required: false,
        }),
      )
    }

    if (!deals.fields.getByName('origin')) {
      deals.fields.add(
        new SelectField({
          name: 'origin',
          required: false,
          values: ['site', 'indicacao', 'redes_sociais', 'evento', 'outdoor', 'outro'],
          maxSelect: 1,
        }),
      )
    }

    if (!deals.fields.getByName('referred_by')) {
      deals.fields.add(
        new RelationField({
          name: 'referred_by',
          required: false,
          collectionId: deals.id,
          cascadeDelete: false,
          maxSelect: 1,
        }),
      )
    }

    app.save(deals)

    // 1. enrollments
    const enrollments = new Collection({
      name: 'enrollments',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'team',
          type: 'relation',
          required: true,
          collectionId: app.findCollectionByNameOrId('teams').id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        {
          name: 'deal',
          type: 'relation',
          required: false,
          collectionId: deals.id,
          maxSelect: 1,
          cascadeDelete: false,
        },
        { name: 'student_name', type: 'text', required: true },
        { name: 'student_dob', type: 'date', required: false },
        { name: 'grade', type: 'text', required: false },
        {
          name: 'shift',
          type: 'select',
          required: false,
          values: ['matutino', 'vespertino'],
          maxSelect: 1,
        },
        { name: 'father_name', type: 'text', required: false },
        { name: 'mother_name', type: 'text', required: false },
        { name: 'contact_phone', type: 'text', required: false },
        { name: 'contact_email', type: 'email', required: false },
        {
          name: 'enrollment_type',
          type: 'select',
          required: true,
          values: ['nova_matricula', 'rematricula'],
          maxSelect: 1,
        },
        {
          name: 'status',
          type: 'select',
          required: true,
          values: ['pendente_documentos', 'confirmada', 'cancelada'],
          maxSelect: 1,
        },
        { name: 'documents_status', type: 'json', required: false },
        {
          name: 'cancellation_reason',
          type: 'select',
          required: false,
          values: ['mudanca', 'valor', 'metodologia', 'outro'],
          maxSelect: 1,
        },
        { name: 'cancellation_notes', type: 'text', required: false },
        { name: 'risk_flags', type: 'json', required: false },
        {
          name: 'intention',
          type: 'select',
          required: false,
          values: ['sim', 'nao', 'indeciso'],
          maxSelect: 1,
        },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_enrollments_team ON enrollments (team)',
        'CREATE INDEX idx_enrollments_status ON enrollments (status)',
        'CREATE INDEX idx_enrollments_type ON enrollments (enrollment_type)',
        'CREATE INDEX idx_enrollments_intention ON enrollments (intention)',
      ],
    })
    app.save(enrollments)

    // 2. interactions
    const interactions = new Collection({
      name: 'interactions',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'team',
          type: 'relation',
          required: true,
          collectionId: app.findCollectionByNameOrId('teams').id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        {
          name: 'deal',
          type: 'relation',
          required: false,
          collectionId: deals.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        {
          name: 'type',
          type: 'select',
          required: true,
          values: ['ligacao', 'whatsapp', 'email', 'reuniao_presencial', 'evento', 'outro'],
          maxSelect: 1,
        },
        { name: 'interaction_date', type: 'date', required: false },
        { name: 'description', type: 'text', required: true },
        {
          name: 'responsible',
          type: 'relation',
          required: false,
          collectionId: '_pb_users_auth_',
          maxSelect: 1,
        },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_interactions_team ON interactions (team)',
        'CREATE INDEX idx_interactions_deal ON interactions (deal)',
      ],
    })
    app.save(interactions)

    // 3. occurrences
    const occurrences = new Collection({
      name: 'occurrences',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'team',
          type: 'relation',
          required: true,
          collectionId: app.findCollectionByNameOrId('teams').id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        {
          name: 'deal',
          type: 'relation',
          required: false,
          collectionId: deals.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        { name: 'student_name', type: 'text', required: false },
        {
          name: 'type',
          type: 'select',
          required: true,
          values: ['elogio', 'ocorrencia_leve', 'ocorrencia_grave'],
          maxSelect: 1,
        },
        { name: 'date', type: 'date', required: false },
        { name: 'description', type: 'text', required: true },
        { name: 'action_taken', type: 'text', required: false },
        {
          name: 'author',
          type: 'relation',
          required: false,
          collectionId: '_pb_users_auth_',
          maxSelect: 1,
        },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_occurrences_team ON occurrences (team)',
        'CREATE INDEX idx_occurrences_deal ON occurrences (deal)',
      ],
    })
    app.save(occurrences)

    // 4. events
    const events = new Collection({
      name: 'events',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'team',
          type: 'relation',
          required: true,
          collectionId: app.findCollectionByNameOrId('teams').id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        { name: 'name', type: 'text', required: true },
        {
          name: 'type',
          type: 'select',
          required: true,
          values: ['missa', 'adoracao', 'festa', 'reuniao_pais', 'palestra', 'outro'],
          maxSelect: 1,
        },
        { name: 'event_date', type: 'date', required: true },
        { name: 'description', type: 'text', required: false },
        { name: 'location', type: 'text', required: false },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_events_team ON events (team)',
        'CREATE INDEX idx_events_date ON events (event_date)',
      ],
    })
    app.save(events)

    // 5. event_attendance
    const eventAttendance = new Collection({
      name: 'event_attendance',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'team',
          type: 'relation',
          required: true,
          collectionId: app.findCollectionByNameOrId('teams').id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        {
          name: 'event',
          type: 'relation',
          required: true,
          collectionId: events.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        {
          name: 'deal',
          type: 'relation',
          required: false,
          collectionId: deals.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        { name: 'attendees_count', type: 'number', required: false },
        { name: 'notes', type: 'text', required: false },
        { name: 'confirmed', type: 'bool', required: false },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_attendance_team ON event_attendance (team)',
        'CREATE INDEX idx_attendance_event ON event_attendance (event)',
        'CREATE INDEX idx_attendance_deal ON event_attendance (deal)',
      ],
    })
    app.save(eventAttendance)

    // 6. satisfaction_surveys
    const satisfactionSurveys = new Collection({
      name: 'satisfaction_surveys',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'team',
          type: 'relation',
          required: true,
          collectionId: app.findCollectionByNameOrId('teams').id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        {
          name: 'deal',
          type: 'relation',
          required: false,
          collectionId: deals.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        { name: 'survey_date', type: 'date', required: true },
        { name: 'score', type: 'number', required: true, min: 0, max: 10 },
        { name: 'comments', type: 'text', required: false },
        { name: 'categories', type: 'json', required: false },
        {
          name: 'followup_status',
          type: 'select',
          required: false,
          values: ['pendente', 'contatado', 'resolvido'],
          maxSelect: 1,
        },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_surveys_team ON satisfaction_surveys (team)',
        'CREATE INDEX idx_surveys_deal ON satisfaction_surveys (deal)',
        'CREATE INDEX idx_surveys_score ON satisfaction_surveys (score)',
      ],
    })
    app.save(satisfactionSurveys)

    // 7. referrals
    const referrals = new Collection({
      name: 'referrals',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'team',
          type: 'relation',
          required: true,
          collectionId: app.findCollectionByNameOrId('teams').id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        {
          name: 'referrer_deal',
          type: 'relation',
          required: true,
          collectionId: deals.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        {
          name: 'referred_deal',
          type: 'relation',
          required: false,
          collectionId: deals.id,
          maxSelect: 1,
          cascadeDelete: false,
        },
        { name: 'referred_name', type: 'text', required: false },
        { name: 'referred_phone', type: 'text', required: false },
        {
          name: 'status',
          type: 'select',
          required: true,
          values: ['aguardando', 'matriculada', 'perdida'],
          maxSelect: 1,
        },
        { name: 'referral_date', type: 'date', required: false },
        { name: 'reward_notes', type: 'text', required: false },
        { name: 'thanked', type: 'bool', required: false },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_referrals_team ON referrals (team)',
        'CREATE INDEX idx_referrals_referrer ON referrals (referrer_deal)',
        'CREATE INDEX idx_referrals_status ON referrals (status)',
      ],
    })
    app.save(referrals)
  },
  (app) => {
    const collections = [
      'referrals',
      'satisfaction_surveys',
      'event_attendance',
      'events',
      'occurrences',
      'interactions',
      'enrollments',
    ]

    for (const name of collections) {
      try {
        const col = app.findCollectionByNameOrId(name)
        app.delete(col)
      } catch (_) {}
    }
  },
)
