migrate(
  (app) => {
    const teamsCollection = app.findCollectionByNameOrId('teams')

    // 1. Coleção founding_families
    const foundingFamilies = new Collection({
      name: 'founding_families',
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
          collectionId: teamsCollection.id,
          cascadeDelete: true,
          maxSelect: 1,
        },
        {
          name: 'tier',
          type: 'select',
          required: true,
          values: ['A', 'B', 'C'],
          maxSelect: 1,
        },
        {
          name: 'mother_name',
          type: 'text',
          required: false,
        },
        {
          name: 'mother_phone',
          type: 'text',
          required: false,
        },
        {
          name: 'father_name',
          type: 'text',
          required: false,
        },
        {
          name: 'father_phone',
          type: 'text',
          required: false,
        },
        {
          name: 'notes',
          type: 'text',
          required: false,
        },
        {
          name: 'created',
          type: 'autodate',
          onCreate: true,
          onUpdate: false,
        },
        {
          name: 'updated',
          type: 'autodate',
          onCreate: true,
          onUpdate: true,
        },
      ],
      indexes: [
        'CREATE INDEX idx_ff_team ON founding_families (team)',
        'CREATE INDEX idx_ff_tier ON founding_families (tier)',
        'CREATE INDEX idx_ff_mother_name ON founding_families (mother_name)',
        'CREATE INDEX idx_ff_father_name ON founding_families (father_name)',
      ],
    })
    app.save(foundingFamilies)

    // 2. Coleção birthdays
    const birthdays = new Collection({
      name: 'birthdays',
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
          collectionId: teamsCollection.id,
          cascadeDelete: true,
          maxSelect: 1,
        },
        {
          name: 'person_name',
          type: 'text',
          required: true,
        },
        {
          name: 'date_of_birth',
          type: 'date',
          required: true,
        },
        {
          name: 'parent_name',
          type: 'text',
          required: false,
        },
        {
          name: 'contact_phone',
          type: 'text',
          required: false,
        },
        {
          name: 'grade',
          type: 'text',
          required: false,
        },
        {
          name: 'notes',
          type: 'text',
          required: false,
        },
        {
          name: 'created',
          type: 'autodate',
          onCreate: true,
          onUpdate: false,
        },
        {
          name: 'updated',
          type: 'autodate',
          onCreate: true,
          onUpdate: true,
        },
      ],
      indexes: [
        'CREATE INDEX idx_birthdays_team ON birthdays (team)',
        'CREATE INDEX idx_birthdays_person ON birthdays (person_name)',
        'CREATE INDEX idx_birthdays_dob ON birthdays (date_of_birth)',
      ],
    })
    app.save(birthdays)
  },
  (app) => {
    try {
      const ff = app.findCollectionByNameOrId('founding_families')
      app.delete(ff)
    } catch (_) {}

    try {
      const bday = app.findCollectionByNameOrId('birthdays')
      app.delete(bday)
    } catch (_) {}
  },
)
