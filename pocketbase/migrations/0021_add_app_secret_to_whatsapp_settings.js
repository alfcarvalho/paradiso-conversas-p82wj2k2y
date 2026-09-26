/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('whatsapp_settings')
      if (!col.fields.getByName('app_secret')) {
        col.fields.add(
          new TextField({
            name: 'app_secret',
            required: false,
          }),
        )
        app.save(col)
      }
    } catch (err) {
      console.log('Error adding app_secret to whatsapp_settings:', err.message)
    }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('whatsapp_settings')
      const field = col.fields.getByName('app_secret')
      if (field) {
        col.fields.remove(field)
        app.save(col)
      }
    } catch (_) {}
  },
)
