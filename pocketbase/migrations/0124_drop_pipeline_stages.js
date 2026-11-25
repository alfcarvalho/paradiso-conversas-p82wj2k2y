/// Run 20c-2 — remoção do funil: drop da única coleção autorizada, pipeline_stages.
/// Nenhuma tela ou rota viva do frontend referencia mais a coleção (grep provado
/// nesta run: services/crm.ts mantém stageService por compatibilidade, sem
/// chamadas vivas). Tabelas tocadas: somente pipeline_stages.
migrate(
  (app) => {
    // Idempotente: em cópias do projeto a coleção pode já não existir.
    try {
      const col = app.findCollectionByNameOrId('pipeline_stages')
      app.delete(col)
      console.log('[0124] pipeline_stages dropada')
    } catch (e) {
      console.log('[0124] pipeline_stages já ausente — nada a fazer')
    }
  },
  (app) => {
    // Down: recria a coleção com a estrutura original (schema 0123).
    const teamsId = app.findCollectionByNameOrId('teams').id
    const collection = new Collection({
      name: 'pipeline_stages',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        { name: 'name', type: 'text', required: true },
        { name: 'team', type: 'relation', required: true, collectionId: teamsId, maxSelect: 1 },
        { name: 'position', type: 'number', onlyInt: true },
        { name: 'color', type: 'text' },
        { name: 'follow_up_after_days', type: 'number' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_pipeline_stages_team ON pipeline_stages (team)',
        'CREATE INDEX idx_pipeline_stages_position ON pipeline_stages (position)',
      ],
    })
    app.save(collection)
  },
)
