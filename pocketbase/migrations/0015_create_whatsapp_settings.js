migrate(
  (app) => {
    const teamsCol = app.findCollectionByNameOrId('teams')

    const settingsCol = new Collection({
      name: 'whatsapp_settings',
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
          collectionId: teamsCol.id,
          cascadeDelete: true,
          maxSelect: 1,
        },
        {
          name: 'access_token',
          type: 'text',
          required: false,
        },
        {
          name: 'phone_number_id',
          type: 'text',
          required: false,
        },
        {
          name: 'verify_token',
          type: 'text',
          required: false,
        },
        {
          name: 'business_account_id',
          type: 'text',
          required: false,
        },
        {
          name: 'is_active',
          type: 'bool',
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
      indexes: ['CREATE UNIQUE INDEX idx_whatsapp_settings_team ON whatsapp_settings (team)'],
    })

    app.save(settingsCol)
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('whatsapp_settings')
      app.delete(col)
    } catch (_) {}
  },
)
