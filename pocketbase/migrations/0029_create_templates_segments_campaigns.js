// Templates de WhatsApp, Segmentações e Campanhas.
//
//  template_categories  categoria das mensagens (Avisos, Matrículas...)
//  message_templates    template aprovado na Meta + corpo local para prévia
//  segments             segmentação salva (filtros em JSON) + contagem
//  campaigns            disparo de um template para uma segmentação
//  campaign_recipients  um registro por contato alcançado (permite retomar)
//
// A contagem de contatos da segmentação é denormalizada em contacts_count e
// recalculada pelo hook /backend/v1/segments/resolve.

migrate(
  (app) => {
    const teamsId = app.findCollectionByNameOrId('teams').id

    // ------------------------------------------------------------------
    // 1. Categorias de template
    // ------------------------------------------------------------------
    if (!app.hasTable('template_categories')) {
      const col = new Collection({
        name: 'template_categories',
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
          { name: 'created_by_name', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: ['CREATE UNIQUE INDEX idx_tplcat_team_name ON template_categories (team, name)'],
      })
      app.save(col)
    }

    // ------------------------------------------------------------------
    // 2. Templates
    // ------------------------------------------------------------------
    if (!app.hasTable('message_templates')) {
      const catsId = app.findCollectionByNameOrId('template_categories').id
      const col = new Collection({
        name: 'message_templates',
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
            name: 'category',
            type: 'relation',
            collectionId: catsId,
            cascadeDelete: false,
            maxSelect: 1,
          },
          { name: 'name', type: 'text', required: true },
          {
            name: 'channel',
            type: 'select',
            values: ['whatsapp', 'rd_station', 'gupshup', 'dialogflow', 'messenger'],
            maxSelect: 1,
          },
          {
            name: 'status',
            type: 'select',
            values: ['approved', 'pending', 'rejected', 'draft', 'paused'],
            maxSelect: 1,
          },
          {
            name: 'meta_category',
            type: 'select',
            values: ['MARKETING', 'UTILITY', 'AUTHENTICATION'],
            maxSelect: 1,
          },
          { name: 'language', type: 'text' },
          { name: 'meta_template_name', type: 'text' },
          { name: 'meta_template_id', type: 'text' },
          {
            name: 'header_type',
            type: 'select',
            values: ['none', 'text', 'image', 'video', 'document'],
            maxSelect: 1,
          },
          { name: 'header_text', type: 'text' },
          { name: 'header_media_url', type: 'text' },
          { name: 'body', type: 'text' },
          { name: 'footer', type: 'text' },
          { name: 'buttons', type: 'json', maxSize: 20000 },
          { name: 'variables', type: 'json', maxSize: 20000 },
          { name: 'synced_at', type: 'date' },
          { name: 'created_by_name', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_tpl_team ON message_templates (team)',
          'CREATE INDEX idx_tpl_status ON message_templates (status)',
          'CREATE UNIQUE INDEX idx_tpl_team_name ON message_templates (team, name)',
        ],
      })
      app.save(col)
    }

    // ------------------------------------------------------------------
    // 3. Segmentações
    // ------------------------------------------------------------------
    if (!app.hasTable('segments')) {
      const col = new Collection({
        name: 'segments',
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
          { name: 'filters', type: 'json', maxSize: 40000 },
          { name: 'contacts_count', type: 'number', onlyInt: true, min: 0 },
          { name: 'legal_basis', type: 'text' },
          { name: 'created_by_name', type: 'text' },
          { name: 'last_resolved_at', type: 'date' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_seg_team ON segments (team)',
          'CREATE UNIQUE INDEX idx_seg_team_name ON segments (team, name)',
        ],
      })
      app.save(col)
    }

    // ------------------------------------------------------------------
    // 4. Campanhas
    // ------------------------------------------------------------------
    if (!app.hasTable('campaigns')) {
      const segId = app.findCollectionByNameOrId('segments').id
      const tplId = app.findCollectionByNameOrId('message_templates').id
      const col = new Collection({
        name: 'campaigns',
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
            name: 'template',
            type: 'relation',
            collectionId: tplId,
            cascadeDelete: false,
            maxSelect: 1,
          },
          {
            name: 'segment',
            type: 'relation',
            collectionId: segId,
            cascadeDelete: false,
            maxSelect: 1,
          },
          {
            name: 'status',
            type: 'select',
            values: ['draft', 'scheduled', 'sending', 'sent', 'paused', 'failed'],
            maxSelect: 1,
          },
          { name: 'scheduled_at', type: 'date' },
          { name: 'started_at', type: 'date' },
          { name: 'finished_at', type: 'date' },
          { name: 'total_recipients', type: 'number', onlyInt: true, min: 0 },
          { name: 'sent_count', type: 'number', onlyInt: true, min: 0 },
          { name: 'delivered_count', type: 'number', onlyInt: true, min: 0 },
          { name: 'read_count', type: 'number', onlyInt: true, min: 0 },
          { name: 'failed_count', type: 'number', onlyInt: true, min: 0 },
          { name: 'variable_values', type: 'json', maxSize: 20000 },
          { name: 'notes', type: 'text' },
          { name: 'created_by_name', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_camp_team ON campaigns (team)',
          'CREATE INDEX idx_camp_status ON campaigns (status)',
        ],
      })
      app.save(col)
    }

    // ------------------------------------------------------------------
    // 5. Destinatários
    // ------------------------------------------------------------------
    if (!app.hasTable('campaign_recipients')) {
      const campId = app.findCollectionByNameOrId('campaigns').id
      const dealsId = app.findCollectionByNameOrId('deals').id
      const col = new Collection({
        name: 'campaign_recipients',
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
            name: 'campaign',
            type: 'relation',
            required: true,
            collectionId: campId,
            cascadeDelete: true,
            maxSelect: 1,
          },
          {
            name: 'deal',
            type: 'relation',
            collectionId: dealsId,
            cascadeDelete: false,
            maxSelect: 1,
          },
          { name: 'phone', type: 'text', required: true },
          { name: 'contact_name', type: 'text' },
          {
            name: 'status',
            type: 'select',
            values: ['pending', 'sent', 'delivered', 'read', 'failed', 'skipped'],
            maxSelect: 1,
          },
          { name: 'error', type: 'text' },
          { name: 'meta_message_id', type: 'text' },
          { name: 'sent_at', type: 'date' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_crec_campaign ON campaign_recipients (campaign)',
          'CREATE INDEX idx_crec_status ON campaign_recipients (status)',
        ],
      })
      app.save(col)
    }

    // ------------------------------------------------------------------
    // 6. Semeia as categorias e o template que já está aprovado na Meta
    // ------------------------------------------------------------------
    let teamId = ''
    try {
      const times = app.findRecordsByFilter('teams', '', '', 100, 0)
      let maior = -1
      for (let i = 0; i < times.length; i++) {
        let qtd = 0
        try {
          qtd = app.countRecords('deals', 'team = {:t}', { t: times[i].id })
        } catch (_) {
          qtd = 0
        }
        if (qtd > maior) {
          maior = qtd
          teamId = times[i].id
        }
      }
    } catch (_) {}
    if (!teamId) return

    const cats = ['Avisos', 'Matrículas', 'Financeiro', 'Pedagógico', 'Eventos']
    const catIds = {}
    for (let i = 0; i < cats.length; i++) {
      try {
        const existe = app.findRecordsByFilter(
          'template_categories',
          'team = {:t} && name = {:n}',
          '',
          1,
          0,
          { t: teamId, n: cats[i] },
        )
        if (existe.length > 0) {
          catIds[cats[i]] = existe[0].id
          continue
        }
        const rec = new Record(app.findCollectionByNameOrId('template_categories'))
        rec.set('team', teamId)
        rec.set('name', cats[i])
        rec.set('created_by_name', 'Sincronização Meta')
        app.save(rec)
        catIds[cats[i]] = rec.id
      } catch (e) {
        console.log('0029 cat: ' + cats[i] + ' — ' + e.message)
      }
    }

    // Template já aprovado na conta da escola (visto no painel da Meta)
    try {
      const existe = app.findRecordsByFilter(
        'message_templates',
        'team = {:t} && name = {:n}',
        '',
        1,
        0,
        { t: teamId, n: 'ESCOLAPARADISO00026' },
      )
      if (existe.length === 0) {
        const rec = new Record(app.findCollectionByNameOrId('message_templates'))
        rec.set('team', teamId)
        if (catIds['Avisos']) rec.set('category', catIds['Avisos'])
        rec.set('name', 'ESCOLAPARADISO00026')
        rec.set('channel', 'whatsapp')
        rec.set('status', 'approved')
        rec.set('meta_category', 'UTILITY')
        rec.set('language', 'pt_BR')
        rec.set('meta_template_name', 'ESCOLAPARADISO00026')
        rec.set('header_type', 'none')
        rec.set(
          'body',
          'Prezadas famílias da Escola Paradiso. Com o objetivo de manter vocês informados, ' +
            'comunicamos: {{1}}',
        )
        rec.set('variables', [
          { index: 1, label: 'Mensagem', example: 'recesso escolar de 15 a 20 de dezembro' },
        ])
        rec.set('created_by_name', 'Sincronização Meta')
        app.save(rec)
      }
    } catch (e) {
      console.log('0029 template: ' + e.message)
    }

    console.log('0029: estrutura de templates, segmentações e campanhas criada')
  },
  (app) => {
    const nomes = [
      'campaign_recipients',
      'campaigns',
      'segments',
      'message_templates',
      'template_categories',
    ]
    for (let i = 0; i < nomes.length; i++) {
      try {
        app.delete(app.findCollectionByNameOrId(nomes[i]))
      } catch (_) {}
    }
  },
)
