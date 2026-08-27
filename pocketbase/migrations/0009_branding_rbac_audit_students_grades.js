migrate(
  (app) => {
    // 1. Add logo field to teams collection
    const teams = app.findCollectionByNameOrId('teams')
    if (!teams.fields.getByName('logo')) {
      teams.fields.add(
        new FileField({
          name: 'logo',
          maxSelect: 1,
          maxSize: 2097152, // 2MB
          mimeTypes: ['image/png', 'image/jpeg', 'image/svg+xml', 'image/webp'],
        }),
      )
      app.save(teams)
    }

    // 2. Expand role field in team_members and invitations
    const teamMembers = app.findCollectionByNameOrId('team_members')
    const roleField = teamMembers.fields.getByName('role')
    if (roleField) {
      roleField.values = ['admin', 'secretaria', 'financeiro', 'coordenador', 'member']
      app.save(teamMembers)
    }

    const invitations = app.findCollectionByNameOrId('invitations')
    const invRoleField = invitations.fields.getByName('role')
    if (invRoleField) {
      invRoleField.values = ['admin', 'secretaria', 'financeiro', 'coordenador', 'member']
      app.save(invitations)
    }

    const teamsId = teams.id
    const usersId = '_pb_users_auth_'

    // 3. Create agent_audit_log collection (LGPD)
    if (!app.hasTable('agent_audit_log')) {
      const auditLog = new Collection({
        name: 'agent_audit_log',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: null,
        deleteRule: null,
        fields: [
          {
            name: 'team',
            type: 'relation',
            required: false,
            collectionId: teamsId,
            cascadeDelete: true,
            maxSelect: 1,
          },
          {
            name: 'user',
            type: 'relation',
            required: false,
            collectionId: usersId,
            cascadeDelete: false,
            maxSelect: 1,
          },
          { name: 'user_email', type: 'text' },
          { name: 'user_role', type: 'text' },
          {
            name: 'channel',
            type: 'select',
            values: ['assistant_nexo', 'whatsapp_bot', 'system'],
            maxSelect: 1,
            required: true,
          },
          { name: 'query', type: 'text', required: true },
          { name: 'collections_accessed', type: 'json' },
          { name: 'anonymized_pii', type: 'bool' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_audit_log_team ON agent_audit_log (team)',
          'CREATE INDEX idx_audit_log_user ON agent_audit_log (user)',
          'CREATE INDEX idx_audit_log_channel ON agent_audit_log (channel)',
        ],
      })
      app.save(auditLog)
    }

    // 4. Create school_grades collection (Séries)
    if (!app.hasTable('school_grades')) {
      const schoolGrades = new Collection({
        name: 'school_grades',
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
            collectionId: teamsId,
            cascadeDelete: true,
            maxSelect: 1,
          },
          { name: 'name', type: 'text', required: true },
          {
            name: 'segment',
            type: 'select',
            required: true,
            values: ['Infantil', 'Fundamental 1', 'Fundamental 2', 'Médio'],
            maxSelect: 1,
          },
          { name: 'order', type: 'number', required: true },
          { name: 'capacity', type: 'number', required: true },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_school_grades_team ON school_grades (team)',
          'CREATE INDEX idx_school_grades_order ON school_grades (order)',
        ],
      })
      app.save(schoolGrades)
    }

    const schoolGradesId = app.findCollectionByNameOrId('school_grades').id

    // 5. Create school_classes collection (Turmas)
    if (!app.hasTable('school_classes')) {
      const schoolClasses = new Collection({
        name: 'school_classes',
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
            collectionId: teamsId,
            cascadeDelete: true,
            maxSelect: 1,
          },
          {
            name: 'grade',
            type: 'relation',
            required: true,
            collectionId: schoolGradesId,
            cascadeDelete: true,
            maxSelect: 1,
          },
          { name: 'name', type: 'text', required: true }, // A, B, C...
          {
            name: 'shift',
            type: 'select',
            required: true,
            values: ['matutino', 'vespertino', 'integral'],
            maxSelect: 1,
          },
          { name: 'capacity', type: 'number', required: true },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_school_classes_team ON school_classes (team)',
          'CREATE INDEX idx_school_classes_grade ON school_classes (grade)',
        ],
      })
      app.save(schoolClasses)
    }

    const dealsId = app.findCollectionByNameOrId('deals').id

    // 6. Create students collection
    if (!app.hasTable('students')) {
      const students = new Collection({
        name: 'students',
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
            collectionId: teamsId,
            cascadeDelete: true,
            maxSelect: 1,
          },
          {
            name: 'deal',
            type: 'relation',
            required: false,
            collectionId: dealsId,
            cascadeDelete: false,
            maxSelect: 1,
          },
          { name: 'full_name', type: 'text', required: true },
          { name: 'date_of_birth', type: 'date' },
          { name: 'grade', type: 'text', required: true },
          { name: 'class', type: 'text' },
          {
            name: 'shift',
            type: 'select',
            required: true,
            values: ['matutino', 'vespertino', 'integral'],
            maxSelect: 1,
          },
          {
            name: 'plan',
            type: 'select',
            required: true,
            values: [
              'integral',
              'semi_integral',
              'medio',
              'fundamental_1',
              'fundamental_2',
              'infantil',
            ],
            maxSelect: 1,
          },
          { name: 'additional_meals', type: 'bool' },
          { name: 'father_name', type: 'text' },
          { name: 'mother_name', type: 'text' },
          { name: 'father_phone', type: 'text' },
          { name: 'mother_phone', type: 'text' },
          { name: 'family_email', type: 'email' },
          { name: 'enrollment_year', type: 'number', required: true },
          {
            name: 'status',
            type: 'select',
            required: true,
            values: ['ativo', 'transferido', 'concluiu', 'desistente'],
            maxSelect: 1,
          },
          { name: 'notes', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_students_team ON students (team)',
          'CREATE INDEX idx_students_deal ON students (deal)',
          'CREATE INDEX idx_students_status ON students (status)',
          'CREATE INDEX idx_students_grade ON students (grade)',
          'CREATE INDEX idx_students_year ON students (enrollment_year)',
        ],
      })
      app.save(students)
    }
  },
  (app) => {
    try {
      const students = app.findCollectionByNameOrId('students')
      app.delete(students)
    } catch (_) {}
    try {
      const schoolClasses = app.findCollectionByNameOrId('school_classes')
      app.delete(schoolClasses)
    } catch (_) {}
    try {
      const schoolGrades = app.findCollectionByNameOrId('school_grades')
      app.delete(schoolGrades)
    } catch (_) {}
    try {
      const auditLog = app.findCollectionByNameOrId('agent_audit_log')
      app.delete(auditLog)
    } catch (_) {}
  },
)
