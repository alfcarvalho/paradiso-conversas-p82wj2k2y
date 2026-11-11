// Métricas de marketing vindas do Facebook / Instagram / Meta Ads.
//
// Uma linha por métrica capturada. O hook /backend/v1/marketing/sync substitui
// o snapshot inteiro de um período, então não há histórico duplicado.
//
// source: facebook_page | instagram | meta_ads
// metric: followers, media_views, post_engagements, video_views, reach, views,
//         profile_views, interactions, spend, impressions, clicks, ctr, cpc,
//         conversations
// unit:   count | currency | percent

migrate(
  (app) => {
    const teamsId = app.findCollectionByNameOrId('teams').id

    if (!app.hasTable('marketing_metrics')) {
      const col = new Collection({
        name: 'marketing_metrics',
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
            name: 'source',
            type: 'select',
            required: true,
            maxSelect: 1,
            values: ['facebook_page', 'instagram', 'meta_ads'],
          },
          { name: 'reference_id', type: 'text' },
          { name: 'reference_name', type: 'text' },
          { name: 'metric', type: 'text', required: true },
          { name: 'value', type: 'number' },
          {
            name: 'unit',
            type: 'select',
            maxSelect: 1,
            values: ['count', 'currency', 'percent'],
          },
          { name: 'period', type: 'text' },
          { name: 'captured_at', type: 'date' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_mktm_team ON marketing_metrics (team)',
          'CREATE INDEX idx_mktm_source ON marketing_metrics (source)',
          'CREATE INDEX idx_mktm_period ON marketing_metrics (period)',
          'CREATE INDEX idx_mktm_metric ON marketing_metrics (metric)',
        ],
      })
      app.save(col)
    }

    console.log('0031: marketing_metrics criada')
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId('marketing_metrics'))
    } catch (_) {}
  },
)
