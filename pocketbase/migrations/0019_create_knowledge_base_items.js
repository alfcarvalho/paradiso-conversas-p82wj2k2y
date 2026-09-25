migrate(
  (app) => {
    const teams = app.findCollectionByNameOrId('teams')
    const kb = app.findCollectionByNameOrId('knowledge_base')

    // Collection knowledge_base_items to store multiple contents per knowledge base
    const kbItems = new Collection({
      name: 'knowledge_base_items',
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
          collectionId: teams.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        {
          name: 'knowledge_base',
          type: 'relation',
          required: true,
          collectionId: kb.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        {
          name: 'item_type',
          type: 'select',
          required: true,
          values: ['qa', 'document', 'page', 'youtube', 'audio'],
          maxSelect: 1,
        },
        { name: 'title', type: 'text', required: false },
        { name: 'question', type: 'text', required: false },
        { name: 'answer', type: 'text', required: false },
        { name: 'url', type: 'text', required: false },
        {
          name: 'file',
          type: 'file',
          required: false,
          maxSelect: 1,
          maxSize: 15 * 1024 * 1024,
          mimeTypes: [
            'text/plain',
            'text/markdown',
            'application/pdf',
            'application/msword',
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          ],
        },
        { name: 'content', type: 'text', required: false },
        {
          name: 'extraction_status',
          type: 'select',
          required: false,
          values: ['extracted', 'not_extracted', 'pending', 'failed'],
          maxSelect: 1,
        },
        { name: 'metadata', type: 'json', required: false },
        { name: 'order', type: 'number', required: false },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_kb_items_team ON knowledge_base_items (team)',
        'CREATE INDEX idx_kb_items_kb ON knowledge_base_items (knowledge_base)',
        'CREATE INDEX idx_kb_items_type ON knowledge_base_items (item_type)',
        'CREATE INDEX idx_kb_items_order ON knowledge_base_items (order)',
      ],
    })
    app.save(kbItems)

    // Seed initial items from existing FAQs if present
    try {
      const records = app.findRecordsByFilter('knowledge_base', "section = 'faq'", 'order', 50, 0)
      for (let i = 0; i < records.length; i++) {
        const r = records[i]
        const metaStr = r.getString('metadata')
        if (metaStr) {
          try {
            const parsed = JSON.parse(metaStr)
            if (Array.isArray(parsed)) {
              for (let j = 0; j < parsed.length; j++) {
                const item = parsed[j]
                if (item && item.question && item.answer) {
                  const rec = new Record(kbItems)
                  rec.set('team', r.getString('team'))
                  rec.set('knowledge_base', r.id)
                  rec.set('item_type', 'qa')
                  rec.set('title', item.question)
                  rec.set('question', item.question)
                  rec.set('answer', item.answer)
                  rec.set('content', `P: ${item.question}\nR: ${item.answer}`)
                  rec.set('extraction_status', 'extracted')
                  rec.set('order', j + 1)
                  app.save(rec)
                }
              }
            }
          } catch (_) {}
        }
      }
    } catch (_) {}
  },
  (app) => {
    try {
      const kbItems = app.findCollectionByNameOrId('knowledge_base_items')
      app.delete(kbItems)
    } catch (_) {}
  },
)
