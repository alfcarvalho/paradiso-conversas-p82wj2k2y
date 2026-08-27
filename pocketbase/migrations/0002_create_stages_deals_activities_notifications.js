migrate(
  (app) => {
    const teamsId = app.findCollectionByNameOrId('teams').id

    // 4. pipeline_stages collection
    const pipelineStages = new Collection({
      name: 'pipeline_stages',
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
        { name: 'position', type: 'number', required: true, onlyInt: true },
        { name: 'color', type: 'text', required: true },
        { name: 'is_closed', type: 'bool' },
        { name: 'follow_up_after_days', type: 'number', onlyInt: true },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_pipeline_stages_team ON pipeline_stages (team)',
        'CREATE INDEX idx_pipeline_stages_position ON pipeline_stages (position)',
      ],
    })
    app.save(pipelineStages)

    const stagesId = app.findCollectionByNameOrId('pipeline_stages').id

    // 5. deals collection
    const deals = new Collection({
      name: 'deals',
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
        { name: 'title', type: 'text', required: true },
        { name: 'company', type: 'text', required: true },
        { name: 'contact_name', type: 'text' },
        { name: 'contact_email', type: 'email' },
        { name: 'contact_phone', type: 'text' },
        { name: 'value', type: 'number', required: true, min: 0 },
        {
          name: 'stage',
          type: 'relation',
          required: true,
          collectionId: stagesId,
          cascadeDelete: false,
          maxSelect: 1,
        },
        {
          name: 'owner',
          type: 'relation',
          required: false,
          collectionId: '_pb_users_auth_',
          cascadeDelete: false,
          maxSelect: 1,
        },
        { name: 'expected_close_date', type: 'date' },
        { name: 'closed_at', type: 'date' },
        { name: 'notes', type: 'text' },
        { name: 'last_activity_at', type: 'date' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_deals_team ON deals (team)',
        'CREATE INDEX idx_deals_stage ON deals (stage)',
        'CREATE INDEX idx_deals_owner ON deals (owner)',
        'CREATE INDEX idx_deals_expected_close_date ON deals (expected_close_date)',
        'CREATE INDEX idx_deals_last_activity_at ON deals (last_activity_at)',
        'CREATE INDEX idx_deals_closed_at ON deals (closed_at)',
      ],
    })
    app.save(deals)

    const dealsId = app.findCollectionByNameOrId('deals').id

    // 6. activities collection
    const activities = new Collection({
      name: 'activities',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'deal',
          type: 'relation',
          required: true,
          collectionId: dealsId,
          cascadeDelete: true,
          maxSelect: 1,
        },
        {
          name: 'type',
          type: 'select',
          required: true,
          values: ['call', 'email', 'meeting', 'follow-up', 'note'],
          maxSelect: 1,
        },
        { name: 'title', type: 'text', required: true },
        { name: 'due_at', type: 'date' },
        { name: 'completed', type: 'bool' },
        { name: 'completed_at', type: 'date' },
        {
          name: 'created_by',
          type: 'relation',
          required: false,
          collectionId: '_pb_users_auth_',
          cascadeDelete: false,
          maxSelect: 1,
        },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_activities_deal ON activities (deal)',
        'CREATE INDEX idx_activities_completed ON activities (completed)',
        'CREATE INDEX idx_activities_due_at ON activities (due_at)',
        'CREATE INDEX idx_activities_created_by ON activities (created_by)',
      ],
    })
    app.save(activities)

    // 7. notifications collection
    const notifications = new Collection({
      name: 'notifications',
      type: 'base',
      listRule: "@request.auth.id != '' && user = @request.auth.id",
      viewRule: "@request.auth.id != '' && user = @request.auth.id",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != '' && user = @request.auth.id",
      deleteRule: "@request.auth.id != '' && user = @request.auth.id",
      fields: [
        {
          name: 'user',
          type: 'relation',
          required: true,
          collectionId: '_pb_users_auth_',
          cascadeDelete: true,
          maxSelect: 1,
        },
        { name: 'title', type: 'text', required: true },
        { name: 'message', type: 'text' },
        { name: 'link', type: 'text' },
        { name: 'read', type: 'bool' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE INDEX idx_notifications_user_read ON notifications (user, read)'],
    })
    app.save(notifications)
  },
  (app) => {
    try {
      const notifications = app.findCollectionByNameOrId('notifications')
      app.delete(notifications)
    } catch (_) {}
    try {
      const activities = app.findCollectionByNameOrId('activities')
      app.delete(activities)
    } catch (_) {}
    try {
      const deals = app.findCollectionByNameOrId('deals')
      app.delete(deals)
    } catch (_) {}
    try {
      const pipelineStages = app.findCollectionByNameOrId('pipeline_stages')
      app.delete(pipelineStages)
    } catch (_) {}
  },
)
