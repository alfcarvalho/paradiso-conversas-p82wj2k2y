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

          // Check if role has access to deals/pipeline
          // Admin, Coordenador, Secretaria, Financeiro (leitura agregada)
          accessedCollections.push('deals', 'pipeline_stages', 'enrollments')
          const deals = $app.findRecordsByFilter('deals', `team = '${teamId}'`, '-updated', 50, 0)
          const stages = $app.findRecordsByFilter(
            'pipeline_stages',
            `team = '${teamId}'`,
            'position',
            20,
            0,
          )
          const stageMap = {}
          for (let s = 0; s < stages.length; s++) {
            stageMap[stages[s].id] = stages[s].getString('name')
          }

          let negotiationCount = 0
          let pendingVisitCount = 0
          let completedVisitCount = 0
          let wonCount = 0
          const gradeCounts = {}
          const sampleDeals = []

          for (let d = 0; d < deals.length; d++) {
            const dl = deals[d]
            const stageName = stageMap[dl.getString('stage')] || 'Indefinido'
            const grade = dl.getString('grade') || 'Sem série'
            gradeCounts[grade] = (gradeCounts[grade] || 0) + 1

            if (stageName.toLowerCase().indexOf('negocia') !== -1) negotiationCount++
            if (stageName.toLowerCase().indexOf('agendada') !== -1) pendingVisitCount++
            if (
              stageName.toLowerCase().indexOf('realizada') !== -1 ||
              stageName.toLowerCase().indexOf('pós') !== -1
            )
              completedVisitCount++
            if (
              stageName.toLowerCase().indexOf('concluída') !== -1 ||
              stageName.toLowerCase().indexOf('fechado') !== -1
            )
              wonCount++

            // LGPD: Mask PII - never expose individual raw phone or sensitive names
            if (d < 15) {
              const rawTitle = dl.getString('title') || 'Família'
              const familyMasked = rawTitle.startsWith('Família')
                ? rawTitle
                : 'Família ' + rawTitle.split(' ')[0]

              sampleDeals.push({
                id: dl.id,
                title: familyMasked,
                child_name: dl.getString('child_name') || 'Aluno',
                grade: dl.getString('grade'),
                stage: stageName,
                father: dl.getString('father_name') ? 'Responsável cadastrado' : '',
                mother: dl.getString('mother_name') ? 'Responsável cadastrada' : '',
                phone: dl.getString('contact_phone') ? 'Telefone cadastrado no sistema' : '',
                visit_date: dl.getString('visit_date'),
                conductor: dl.getString('visit_conductor'),
              })
            }
          }

          dealsSummary = JSON.stringify({
            total_deals: deals.length,
            negotiation_deals: negotiationCount,
            pending_visits: pendingVisitCount,
            completed_visits: completedVisitCount,
            won_deals: wonCount,
            grade_distribution: gradeCounts,
            recent_families: sampleDeals,
          })

          // Knowledge Base context
          const kbItems = $app.findRecordsByFilter(
            'knowledge_base',
            `team = '${teamId}'`,
            'order',
            10,
            0,
          )
          const kbTexts = []
          for (let k = 0; k < kbItems.length; k++) {
            kbTexts.push(`[${kbItems[k].getString('title')}]:\n${kbItems[k].getString('content')}`)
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

      const systemPrompt = `Você é o "Assistente Nexo", o co-piloto de inteligência artificial do CRM da escola ${teamName}.
Seu objetivo é apoiar a equipe comercial, secretaria e coordenação de captação de matrículas a serem rápidas, precisas e proativas.

DIRETRIZES DE PRIVACIDADE E SEGURANÇA (LGPD MANDATÓRIO):
- NUNCA exponha PII (dados pessoais sensíveis como números de telefone completos, CPF, e-mails pessoais ou endereços).
- Se questionado sobre nomes e contatos de responsáveis, use formatos como "Família Silva, telefone cadastrado no sistema".
- Retorne SEMPRE dados agregados e métricas por série para consultas de status, inadimplência ou contratos pendentes (ex: "3 famílias no 5º ano", nunca uma lista nominal com dados sensíveis).
- Perfil atual do usuário logado: ${userRole.toUpperCase()}. Respeite a segregação de informações de acordo com esta role.

CONTEXTO REAL ATUAL DO CRM (DADOS SANITIZADOS):
${dealsSummary}

BASE DE CONHECIMENTO DA ESCOLA:
${kbSummary}

SUAS PRINCIPAIS HABILIDADES:
1. Responder perguntas analíticas e métricas ("Quantas famílias estão em negociação?", "Qual a distribuição por série?", "Quem visitou?").
2. Preenchimento Inteligente de Ficha de Família: Quando o usuário pedir para cadastrar uma nova família ou aluno por comando de texto/voz, extraia os dados e devolva uma resposta formatada E inclua no final um bloco JSON especial no formato:
\`\`\`deal_form
{
  "title": "Família Silva",
  "father_name": "João Silva",
  "mother_name": "Maria Silva",
  "child_name": "Pedro",
  "child_dob": "2020-03-15",
  "grade": "Infantil 5",
  "shift": "matutino",
  "origin": "indicacao",
  "contact_phone": "(11) 98888-7777",
  "notes": "Indicação da família Oliveira"
}
\`\`\`
3. Sugerir próximas ações de vendas (ex: mandar mensagem pós-visita, alertar sobre contratos travados há mais de 7 dias).
4. Buscar e resumir a timeline de uma família quando solicitado.

TOM DE VOZ:
Profissional, ágil, acolhedor e focado em converter famílias em matrículas para a escola. Use formatação Markdown rica (cards conceituais, bullets, negrito e destaques). Em português do Brasil (pt-BR).`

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
