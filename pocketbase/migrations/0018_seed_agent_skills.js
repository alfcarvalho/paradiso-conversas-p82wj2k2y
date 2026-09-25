migrate(
  (app) => {
    try {
      const teams = app.findRecordsByFilter('teams', '', 'created', 100, 0)
      const defaultSkills = [
        {
          key: 'no_context',
          title: 'Sair do agente ao faltar contexto',
          description:
            'Quando o assistente não encontra uma resposta ou está fora do escopo da base de conhecimento.',
          type: 'SAÍDA DO AGENTE',
          enabled: true,
        },
        {
          key: 'human_request',
          title: 'Sair do agente ao receber solicitação para falar com um humano',
          description:
            'Solicita para falar com um atendente, consultor ou vendedor, usando termos como "atendimento humano".',
          type: 'SAÍDA DO AGENTE',
          enabled: true,
        },
        {
          key: 'negative_sentiment',
          title: 'Sair do agente ao detectar sentimentos negativos',
          description:
            'Demonstra frustração extrema, usa palavras ofensivas, culpa o assistente ou faz ameaças.',
          type: 'SAÍDA DO AGENTE',
          enabled: true,
        },
        {
          key: 'conversation_end',
          title: 'Sair do agente ao encerrar a conversa',
          description:
            "Demonstra agradecer, se despedir ou encerrar a conversa usando termos como 'sair' ou 'finalizar'.",
          type: 'SAÍDA DO AGENTE',
          enabled: true,
        },
        {
          key: 'system_error',
          title: 'Sair do agente ao acontecer um erro',
          description: 'Quando houver instabilidades e problemas no processamento da IA.',
          type: 'SAÍDA DO AGENTE',
          enabled: true,
        },
      ]

      for (let t = 0; t < teams.length; t++) {
        const teamId = teams[t].id
        const existingHandoff = app.findRecordsByFilter(
          'knowledge_base',
          `team = '${teamId}' && section = 'handoff_rules'`,
          '-created',
          1,
          0,
        )

        if (existingHandoff.length > 0) {
          const rec = existingHandoff[0]
          const existingMeta = rec.get('metadata')
          if (!existingMeta || typeof existingMeta !== 'object' || !existingMeta.skills) {
            rec.set(
              'metadata',
              JSON.stringify({
                skills: defaultSkills,
              }),
            )
            app.save(rec)
          }
        } else {
          const kbCol = app.findCollectionByNameOrId('knowledge_base')
          const newRec = new Record(kbCol)
          newRec.set('team', teamId)
          newRec.set('section', 'handoff_rules')
          newRec.set('title', 'Habilidades e Regras de Handoff')
          newRec.set(
            'content',
            'Critérios e regras de saída do agente para transferência automática ao atendimento humano.',
          )
          newRec.set('order', 7)
          newRec.set(
            'metadata',
            JSON.stringify({
              skills: defaultSkills,
            }),
          )
          app.save(newRec)
        }
      }
    } catch (err) {
      console.log('Error in 0018_seed_agent_skills migration:', err.message)
    }
  },
  (app) => {
    // Revert not strictly necessary as it is harmless data initialization
  },
)
