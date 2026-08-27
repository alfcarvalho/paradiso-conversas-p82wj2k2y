migrate(
  (app) => {
    // 1. teams collection
    const teams = new Collection({
      name: 'teams',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: null, // superuser only
      fields: [
        { name: 'name', type: 'text', required: true },
        { name: 'description', type: 'text' },
        {
          name: 'creator',
          type: 'relation',
          required: true,
          collectionId: '_pb_users_auth_',
          cascadeDelete: false,
          maxSelect: 1,
        },
        { name: 'automations_enabled', type: 'bool' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE INDEX idx_teams_creator ON teams (creator)'],
    })
    app.save(teams)

    const teamsId = app.findCollectionByNameOrId('teams').id

    // 2. team_members collection
    const teamMembers = new Collection({
      name: 'team_members',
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
          name: 'user',
          type: 'relation',
          required: true,
          collectionId: '_pb_users_auth_',
          cascadeDelete: true,
          maxSelect: 1,
        },
        { name: 'role', type: 'select', required: true, values: ['admin', 'member'], maxSelect: 1 },
        {
          name: 'status',
          type: 'select',
          required: true,
          values: ['invited', 'active'],
          maxSelect: 1,
        },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_team_members_team ON team_members (team)',
        'CREATE INDEX idx_team_members_user ON team_members (user)',
        'CREATE UNIQUE INDEX idx_team_members_team_user ON team_members (team, user)',
      ],
    })
    app.save(teamMembers)

    // 3. invitations collection
    const invitations = new Collection({
      name: 'invitations',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: '', // anyone can view an invitation by token to accept it
      createRule: "@request.auth.id != ''",
      updateRule: '', // needed to accept/mark accepted or update token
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
        { name: 'email', type: 'email', required: true },
        { name: 'role', type: 'select', required: true, values: ['admin', 'member'], maxSelect: 1 },
        { name: 'token', type: 'text', required: true },
        {
          name: 'status',
          type: 'select',
          required: true,
          values: ['pending', 'accepted', 'revoked'],
          maxSelect: 1,
        },
        {
          name: 'invited_by',
          type: 'relation',
          required: false,
          collectionId: '_pb_users_auth_',
          cascadeDelete: false,
          maxSelect: 1,
        },
        { name: 'expires_at', type: 'date', required: true },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_invitations_team ON invitations (team)',
        'CREATE UNIQUE INDEX idx_invitations_token ON invitations (token)',
        'CREATE INDEX idx_invitations_email ON invitations (email)',
      ],
    })
    app.save(invitations)
  },
  (app) => {
    try {
      const invitations = app.findCollectionByNameOrId('invitations')
      app.delete(invitations)
    } catch (_) {}
    try {
      const teamMembers = app.findCollectionByNameOrId('team_members')
      app.delete(teamMembers)
    } catch (_) {}
    try {
      const teams = app.findCollectionByNameOrId('teams')
      app.delete(teams)
    } catch (_) {}
  },
)
