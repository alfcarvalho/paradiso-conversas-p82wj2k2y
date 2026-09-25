/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    // 1. Delete orphan duplicated "Base consolidada" without items
    try {
      const orphans = app.findRecordsByFilter(
        'knowledge_base',
        "team = '3oa9s5vp8qv4wsu' && title = 'Base consolidada'",
        'created',
        10,
        0,
      )
      for (let i = 0; i < orphans.length; i++) {
        const orphan = orphans[i]
        const items = app.findRecordsByFilter(
          'knowledge_base_items',
          `knowledge_base = '${orphan.id}'`,
          '',
          1,
          0,
        )
        if (items.length === 0) {
          app.delete(orphan)
        }
      }
    } catch (err) {
      console.log('Error cleaning up orphan knowledge bases:', err.message)
    }

    // 2. Adjust knowledge_base_items mimeTypes for docs (.docx, .doc, .xlsx, .pptx, etc.)
    try {
      const kbItemsCol = app.findCollectionByNameOrId('knowledge_base_items')
      const fileField = kbItemsCol.fields.getByName('file')
      if (fileField) {
        fileField.mimeTypes = [
          'text/plain',
          'text/markdown',
          'application/pdf',
          'application/msword',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'application/vnd.ms-excel',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'application/octet-stream',
        ]
        app.save(kbItemsCol)
      }
    } catch (err) {
      console.log('Error adjusting knowledge_base_items mimeTypes:', err.message)
    }

    // 3. Create ai_agents collection for multi-agents (Inspiração RD Conversas "Agentes e Habilidades")
    try {
      const teamsCol = app.findCollectionByNameOrId('teams')
      const agentsCol = new Collection({
        name: 'ai_agents',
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
            maxSelect: 1,
            cascadeDelete: true,
          },
          { name: 'name', type: 'text', required: true },
          { name: 'purpose_instructions', type: 'text', required: false },
          { name: 'fallback_message', type: 'text', required: false },
          { name: 'knowledge_base_ids', type: 'json', required: false },
          { name: 'skills_config', type: 'json', required: false },
          { name: 'is_active', type: 'bool', required: false },
          { name: 'is_default', type: 'bool', required: false },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_ai_agents_team ON ai_agents (team)',
          'CREATE INDEX idx_ai_agents_active ON ai_agents (is_active)',
        ],
      })
      app.save(agentsCol)

      // Seed default agent for existing teams (e.g. "Eliane M" / "Eliane" style)
      const allTeams = app.findRecordsByFilter('teams', '', 'created', 50, 0)
      for (let t = 0; t < allTeams.length; t++) {
        const teamRec = allTeams[t]
        const existingAgents = app.findRecordsByFilter(
          'ai_agents',
          `team = '${teamRec.id}'`,
          '',
          1,
          0,
        )
        if (existingAgents.length === 0) {
          const agentRec = new Record(agentsCol)
          agentRec.set('team', teamRec.id)
          agentRec.set('name', 'Eliane M')
          agentRec.set(
            'purpose_instructions',
            'Você é a assistente virtual da escola. Sua função é atender as famílias interessadas e alunos através de conversas com tom caloroso, empático e acolhedor, tirando dúvidas sobre propostas pedagógicas, horários e valores, e convidando para conhecer a escola.',
          )
          agentRec.set(
            'fallback_message',
            'Me desculpe, não consigo entender esse tipo de conteúdo. Envie texto, imagem ou áudio com no máximo 15MB.',
          )
          agentRec.set('is_active', true)
          agentRec.set('is_default', true)

          // Link all existing knowledge base records of this team
          const kbs = app.findRecordsByFilter(
            'knowledge_base',
            `team = '${teamRec.id}'`,
            'order',
            50,
            0,
          )
          const kbIds = kbs.map((k) => k.id)
          agentRec.set('knowledge_base_ids', kbIds)

          // Default exit skills
          agentRec.set('skills_config', [
            'no_context',
            'human_request',
            'negative_sentiment',
            'conversation_end',
            'system_error',
          ])

          app.save(agentRec)
        }
      }
    } catch (err) {
      console.log('Error creating ai_agents collection:', err.message)
    }
  },
  (app) => {
    try {
      const agentsCol = app.findCollectionByNameOrId('ai_agents')
      app.delete(agentsCol)
    } catch (_) {}
  },
)
