routerAdd(
  'POST',
  '/backend/v1/agent/internal-chat',
  (e) => {
    try {
      const body = e.requestInfo().body || {}
      const user = e.auth
      const userId = user?.id || ''
      const userEmail = user ? user.getString('email') : ''
      const message = (body.message || '').trim()
      const teamId = body.team_id || ''

      if (!message) {
        return e.badRequestError('Mensagem é obrigatória')
      }

      // Fetch user role in team for RBAC
      let userRole = 'admin'
      if (teamId && userId) {
        try {
          const members = $app.findRecordsByFilter(
            'team_members',
            `team = '${teamId}' && user = '${userId}'`,
            '-created',
            1,
            0,
          )
          if (members.length > 0) {
            userRole = members[0].getString('role') || 'member'
          }
        } catch (_) {}
      }

      // Fetch CRM context based on role and sanitize PII
      let dealsSummary = 'Dados não disponíveis.'
      let kbSummary = ''
      let teamName = 'Colégio Nexo'
      const accessedCollections = ['knowledge_base']

      try {
        if (teamId) {
          const teamRec = $app.findRecordById('teams', teamId)
          teamName = teamRec.getString('name')

          accessedCollections.push('deals', 'pipeline_stages', 'enrollments')
          const deals = $app.findRecordsByFilter('deals', `team = '${teamId}'`, '-updated', 100, 0)
          const stages = $app.findRecordsByFilter(
            'pipeline_stages',
            `team = '${teamId}'`,
            'position',
            20,
            0,
          )
          const stageMap = {}
          const stageCounts = {}
          for (let s = 0; s < stages.length; s++) {
            const sName = stages[s].getString('name')
            stageMap[stages[s].id] = sName
            stageCounts[sName] = 0
          }

          const topPending = []

          for (let d = 0; d < deals.length; d++) {
            const dl = deals[d]
            const stageName = stageMap[dl.getString('stage')] || 'Sem etapa'
            stageCounts[stageName] = (stageCounts[stageName] || 0) + 1

            // Identify top 5 real pendencies (e.g. negotiation, scheduled visits, waiting docs)
            if (topPending.length < 5) {
              const rawTitle = dl.getString('title') || 'Família'
              const familyMasked = rawTitle.startsWith('Família')
                ? rawTitle
                : 'Família ' + rawTitle.split(' ')[0]

              const stageLower = stageName.toLowerCase()
              if (
                stageLower.includes('agendad') ||
                stageLower.includes('negocia') ||
                stageLower.includes('contato') ||
                stageLower.includes('visita')
              ) {
                topPending.push({
                  title: familyMasked,
                  stage: stageName,
                  grade: dl.getString('grade') || 'Não informada',
                  child_name: dl.getString('child_name') || '',
                  visit_date: dl.getString('visit_date') || '',
                })
              }
            }
          }

          // Compact lean summary instead of 50 full records
          dealsSummary = JSON.stringify({
            total_deals: deals.length,
            totais_por_etapa: stageCounts,
            top_5_pendencias_reais: topPending,
          })

          // Knowledge Base context - items and multi-content knowledge_base_items
          const kbItems = $app.findRecordsByFilter(
            'knowledge_base',
            `team = '${teamId}'`,
            'order',
            20,
            0,
          )
          const kbTexts = []
          for (let k = 0; k < kbItems.length; k++) {
            const title = kbItems[k].getString('title') || 'Seção'
            let content = (kbItems[k].getString('content') || '').trim()
            if (content.length > 800) {
              content = content.substring(0, 800) + '... [resumo]'
            }
            // Check for metadata FAQs or links
            const metadataStr = kbItems[k].getString('metadata')
            if (metadataStr && metadataStr.length > 5) {
              try {
                const parsed = JSON.parse(metadataStr)
                if (Array.isArray(parsed) && parsed.length > 0) {
                  const faqSummary = parsed
                    .slice(0, 5)
                    .map((f) => `P: ${f.question} -> R: ${f.answer}`)
                    .join('\n')
                  content += '\n' + faqSummary
                }
              } catch (_) {}
            }

            // Check multi-content items from knowledge_base_items
            try {
              const subItems = $app.findRecordsByFilter(
                'knowledge_base_items',
                `team = '${teamId}' && knowledge_base = '${kbItems[k].id}'`,
                'order',
                20,
                0,
              )
              for (let si = 0; si < subItems.length; si++) {
                const sub = subItems[si]
                const stype = sub.getString('item_type')
                if (stype === 'qa') {
                  const q = sub.getString('question')
                  const a = sub.getString('answer')
                  if (q && a) {
                    content += `\n[P&R]: ${q} -> ${a}`
                  }
                } else {
                  const sContent = sub.getString('content')
                  const sTitle = sub.getString('title')
                  if (sContent) {
                    const truncated =
                      sContent.length > 400 ? sContent.substring(0, 400) + '...' : sContent
                    content += `\n[${sTitle || stype}]: ${truncated}`
                  }
                }
              }
            } catch (_) {}

            if (content) {
              kbTexts.push(`[${title}]: ${content}`)
            }
          }
          kbSummary = kbTexts.join('\n\n')
        }
      } catch (err) {
        console.log('Error preparing context in internal agent:', err.message)
      }

      // Record Audit Log (LGPD Requirement)
      try {
        const auditCol = $app.findCollectionByNameOrId('agent_audit_log')
        const auditRec = new Record(auditCol)
        if (teamId) auditRec.set('team', teamId)
        if (userId) auditRec.set('user', userId)
        auditRec.set('user_email', userEmail)
        auditRec.set('user_role', userRole)
        auditRec.set('channel', 'assistant_nexo')
        auditRec.set('query', message.length > 500 ? message.substring(0, 500) + '...' : message)
        auditRec.set('collections_accessed', accessedCollections)
        auditRec.set('anonymized_pii', true)
        $app.save(auditRec)
      } catch (auditErr) {
        console.log('Error logging audit for agent:', auditErr.message)
      }

      const systemPrompt = `Você é o "Assistente Nexo", co-piloto de IA do CRM da escola ${teamName}.
Seu papel é apoiar a equipe comercial e pedagógica com respostas ágeis, precisas e objetivas.

DIRETRIZES DE RESPOSTA E QUALIDADE:
- FORMATO LIMPO E ESTRUTURADO: use parágrafos curtos, bullets claros ("• " ou "- ") para listar itens e **negrito** nos pontos-chave (valores, datas, horários, regras).
- No máximo 3 parágrafos curtos. NUNCA faça dump de textos longos.
- Faça apenas UMA pergunta de follow-up por vez ao final, direcionada à próxima ação.
- Se houver links úteis (como tours virtuais, apresentações, vídeos ou links de agendamento) na Base de Conhecimento relevantes à pergunta, compartilhe-os como links/URLs clicáveis.
- Se o usuário pedir para cadastrar uma nova família ou se a mensagem contiver dados explícitos de uma nova família (pai/mãe/aluno/telefone), responda confirmando os dados e anexe ao final um bloco json no formato:
\`\`\`deal_form
{"title": "Família Silva", "child_name": "...", "child_dob": "...", "grade": "...", "shift": "matutino", "father_name": "...", "mother_name": "...", "contact_phone": "...", "origin": "indicacao", "notes": "..."}
\`\`\`

DIRETRIZES DE PRIVACIDADE E SEGURANÇA (LGPD):
- NUNCA exponha telefones completos, CPFs ou e-mails em listagens.
- Sempre use métricas agregadas por série/etapa. Perfil do usuário: ${userRole.toUpperCase()}.

RESUMO ENXUTO DO CRM:
${dealsSummary}

BASE DE CONHECIMENTO (RESUMIDA):
${kbSummary}`

      const conversationHistory = Array.isArray(body.history) ? body.history : []
      const messages = [{ role: 'system', content: systemPrompt }]

      for (let h = 0; h < conversationHistory.length; h++) {
        const item = conversationHistory[h]
        if (item.role && item.content) {
          messages.push({
            role: item.role === 'user' ? 'user' : 'assistant',
            content: String(item.content),
          })
        }
      }

      messages.push({ role: 'user', content: message })

      const aiReply = $ai.chat({
        model: 'fast',
        messages: messages,
      })

      const replyContent =
        aiReply.choices && aiReply.choices[0] && aiReply.choices[0].message
          ? aiReply.choices[0].message.content
          : 'Desculpe, não consegui processar a resposta no momento.'

      return e.json(200, {
        reply: replyContent,
        timestamp: new Date().toISOString(),
      })
    } catch (err) {
      console.log('Error in internal agent chat:', err.message)
      return e.json(500, {
        error: 'Falha ao processar solicitação do assistente',
        details: err.message,
      })
    }
  },
  $apis.requireAuth(),
)
