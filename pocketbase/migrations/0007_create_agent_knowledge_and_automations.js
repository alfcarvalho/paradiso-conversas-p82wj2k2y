migrate(
  (app) => {
    const teams = app.findCollectionByNameOrId('teams')
    const deals = app.findCollectionByNameOrId('deals')

    // 1. knowledge_base
    const knowledgeBase = new Collection({
      name: 'knowledge_base',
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
          name: 'section',
          type: 'select',
          required: true,
          values: [
            'about_school',
            'practical_info',
            'enrollment_process',
            'annual_events',
            'faq',
            'message_templates',
            'handoff_rules',
          ],
          maxSelect: 1,
        },
        { name: 'title', type: 'text', required: true },
        { name: 'content', type: 'text', required: false }, // Markdown rich-text content
        { name: 'metadata', type: 'json', required: false }, // structured items (FAQs, templates)
        { name: 'order', type: 'number', required: false },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_kb_team ON knowledge_base (team)',
        'CREATE INDEX idx_kb_section ON knowledge_base (section)',
        'CREATE INDEX idx_kb_order ON knowledge_base (order)',
      ],
    })
    app.save(knowledgeBase)

    // 2. whatsapp_conversations
    const whatsappConversations = new Collection({
      name: 'whatsapp_conversations',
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
          name: 'deal',
          type: 'relation',
          required: false,
          collectionId: deals.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        { name: 'phone_number', type: 'text', required: true },
        { name: 'family_name', type: 'text', required: false },
        { name: 'last_message', type: 'text', required: false },
        { name: 'last_message_at', type: 'date', required: false },
        {
          name: 'status',
          type: 'select',
          required: true,
          values: ['bot_active', 'human_takeover', 'closed', 'waiting_family'],
          maxSelect: 1,
        },
        { name: 'handoff_reason', type: 'text', required: false },
        { name: 'message_count', type: 'number', required: false },
        {
          name: 'sentiment',
          type: 'select',
          required: false,
          values: ['positive', 'neutral', 'negative', 'frustrated'],
          maxSelect: 1,
        },
        { name: 'messages_history', type: 'json', required: false }, // Array of message objects
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_wpp_conv_team ON whatsapp_conversations (team)',
        'CREATE INDEX idx_wpp_conv_deal ON whatsapp_conversations (deal)',
        'CREATE INDEX idx_wpp_conv_phone ON whatsapp_conversations (phone_number)',
        'CREATE INDEX idx_wpp_conv_status ON whatsapp_conversations (status)',
      ],
    })
    app.save(whatsappConversations)

    // 3. automations_config
    const automationsConfig = new Collection({
      name: 'automations_config',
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
          name: 'trigger_key',
          type: 'select',
          required: true,
          values: [
            'visit_confirmation',
            'visit_reminder',
            'post_visit',
            'student_birthday',
            'pending_document',
            'referral_thanks',
          ],
          maxSelect: 1,
        },
        { name: 'title', type: 'text', required: true },
        { name: 'description', type: 'text', required: false },
        { name: 'enabled', type: 'bool', required: false },
        {
          name: 'channel',
          type: 'select',
          required: true,
          values: ['whatsapp', 'email', 'both'],
          maxSelect: 1,
        },
        { name: 'template_whatsapp', type: 'text', required: false },
        { name: 'template_email_subject', type: 'text', required: false },
        { name: 'template_email_body', type: 'text', required: false },
        { name: 'delay_rule', type: 'text', required: false }, // human readable timing
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_auto_config_team ON automations_config (team)',
        'CREATE INDEX idx_auto_config_trigger ON automations_config (trigger_key)',
      ],
    })
    app.save(automationsConfig)

    // 4. automations_log
    const automationsLog = new Collection({
      name: 'automations_log',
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
          name: 'deal',
          type: 'relation',
          required: false,
          collectionId: deals.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        { name: 'trigger_key', type: 'text', required: true },
        { name: 'recipient_name', type: 'text', required: false },
        { name: 'recipient_contact', type: 'text', required: false },
        {
          name: 'channel',
          type: 'select',
          required: true,
          values: ['whatsapp', 'email'],
          maxSelect: 1,
        },
        {
          name: 'status',
          type: 'select',
          required: true,
          values: ['enviado', 'falhou', 'pendente'],
          maxSelect: 1,
        },
        { name: 'message_preview', type: 'text', required: false },
        { name: 'sent_at', type: 'date', required: false },
        { name: 'error_details', type: 'text', required: false },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_auto_log_team ON automations_log (team)',
        'CREATE INDEX idx_auto_log_deal ON automations_log (deal)',
        'CREATE INDEX idx_auto_log_status ON automations_log (status)',
        'CREATE INDEX idx_auto_log_trigger ON automations_log (trigger_key)',
      ],
    })
    app.save(automationsLog)
  },
  (app) => {
    const collections = [
      'automations_log',
      'automations_config',
      'whatsapp_conversations',
      'knowledge_base',
    ]
    for (const name of collections) {
      try {
        const col = app.findCollectionByNameOrId(name)
        app.delete(col)
      } catch (_) {}
    }
  },
)
