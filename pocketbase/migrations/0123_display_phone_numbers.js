// ============================================================================
// Run 18b-2 (26/11/2026) — Telefones de EXIBIÇÃO dos dois números do time.
//
// whatsapp_settings guarda só os IDs internos da Meta (phone_number_id e
// phone_number_id_familia). A legenda/tooltips de /conversas precisam do
// telefone real ("Anúncios (61 XXXXX-XXXX)"). A rota
// GET /backend/v1/whatsapp/numeros consulta a Graph API
// (GET /v21.0/{phone_number_id}?fields=display_phone_number) e grava o
// resultado nestes dois campos de texto — nenhum segredo, só o telefone.
// ============================================================================
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('whatsapp_settings')
    if (!col.fields.getByName('display_phone_number_principal')) {
      col.fields.add(new TextField({ name: 'display_phone_number_principal', max: 40 }))
    }
    if (!col.fields.getByName('display_phone_number_anuncios')) {
      col.fields.add(new TextField({ name: 'display_phone_number_anuncios', max: 40 }))
    }
    app.save(col)
  },
  (app) => {
    const col = app.findCollectionByNameOrId('whatsapp_settings')
    try {
      if (col.fields.getByName('display_phone_number_principal'))
        col.fields.removeByName('display_phone_number_principal')
      if (col.fields.getByName('display_phone_number_anuncios'))
        col.fields.removeByName('display_phone_number_anuncios')
      app.save(col)
    } catch (_) {}
  },
)
