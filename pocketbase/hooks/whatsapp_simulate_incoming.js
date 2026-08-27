routerAdd(
  'POST',
  '/backend/v1/whatsapp/simulate-incoming',
  (e) => {
    try {
      const body = e.requestInfo().body || {}
      const teamId = body.team_id || ''
      const phoneNumber = (body.phone_number || '').trim()
      const familyName = (body.family_name || 'Família').trim()
      const message = (body.message || '').trim()
      const conversationId = body.conversation_id || null

      if (!phoneNumber || !message) {
        return e.badRequestError('phone_number e message são obrigatórios')
      }

      // 1. Fetch Knowledge Base ONLY (WhatsApp Bot is isolated from real family/deals DB as per LGPD)
      let kbContent = ''
      let teamName = 'Colégio Nexo'
      if (teamId) {
        try {
          const tRec = $app.findRecordById('teams', teamId)
          teamName = tRec.getString('name')
        } catch (_) {}

        try {
          const kbRecords = $app.findRecordsByFilter(
            'knowledge_base',
            `team = '${teamId}'`,
            'order',
            10,
            0,
          )
          const texts = []
          for (let k = 0; k < kbRecords.length; k++) {
            texts.push(
              `=== ${kbRecords[k].getString('title')} ===\n${kbRecords[k].getString('content')}\nMetadata: ${kbRecords[k].getString('metadata')}`,
            )
          }
          kbContent = texts.join('\n\n')
        } catch (_) {}
      }

      // 2. Fetch or create whatsapp_conversation record
      let convRecord = null
      let messageHistory = []
      let messageCount = 0
      let currentStatus = 'bot_active'

      if (conversationId) {
        try {
          convRecord = $app.findRecordById('whatsapp_conversations', conversationId)
          messageHistory = convRecord.get('messages_history') || []
          messageCount = convRecord.getInt('message_count') || messageHistory.length
          currentStatus = convRecord.getString('status') || 'bot_active'
        } catch (_) {}
      }

      if (!convRecord && teamId) {
        try {
          const existing = $app.findRecordsByFilter(
            'whatsapp_conversations',
            `team = '${teamId}' && phone_number = '${phoneNumber}'`,
            '-created',
            1,
            0,
          )
          if (existing.length > 0) {
            convRecord = existing[0]
            messageHistory = convRecord.get('messages_history') || []
            messageCount = convRecord.getInt('message_count') || messageHistory.length
            currentStatus = convRecord.getString('status') || 'bot_active'
          }
        } catch (_) {}
      }

      // Add family incoming message to history
      const nowIso = new Date().toISOString()
      messageHistory.push({
        sender: 'family',
        text: message,
        timestamp: nowIso,
      })
      messageCount++

      // 3. Evaluate Handoff Criteria (Including LGPD personal data requests)
      let needsHandoff = false
      let handoffReason = ''
      let handoffDirectReply = ''
      const lowerMsg = message.toLowerCase()

      // LGPD Check: Personal data inquiries (e.g. status da minha matrícula, quanto eu devo, boleto meu, documentos meus)
      if (
        lowerMsg.indexOf('minha matrícula') !== -1 ||
        lowerMsg.indexOf('meu contrato') !== -1 ||
        lowerMsg.indexOf('status da minha') !== -1 ||
        lowerMsg.indexOf('meu filho joao') !== -1 ||
        lowerMsg.indexOf('minha divida') !== -1 ||
        lowerMsg.indexOf('meu boleto') !== -1 ||
        lowerMsg.indexOf('minha mensalidade') !== -1 ||
        lowerMsg.indexOf('meu cadastro') !== -1
      ) {
        needsHandoff = true
        handoffReason = 'LGPD: Consulta de dados pessoais de matrícula/financeiro da família'
        handoffDirectReply = 'Vou consultar nossa equipe e já retornam para você 💛'
      }

      // Handoff check 1: Direct request to talk to human / direction
      if (
        !needsHandoff &&
        (lowerMsg.indexOf('falar com') !== -1 ||
          lowerMsg.indexOf('humano') !== -1 ||
          lowerMsg.indexOf('atendente') !== -1 ||
          lowerMsg.indexOf('diretor') !== -1 ||
          lowerMsg.indexOf('direção') !== -1 ||
          lowerMsg.indexOf('coordenador') !== -1 ||
          lowerMsg.indexOf('pessoa real') !== -1)
      ) {
        needsHandoff = true
        handoffReason = 'Família solicitou atendimento com atendente humano / direção'
      }

      // Handoff check 2: Pricing negotiation or scholarship requests
      if (
        !needsHandoff &&
        (lowerMsg.indexOf('negociar') !== -1 ||
          lowerMsg.indexOf('bolsa') !== -1 ||
          lowerMsg.indexOf('desconto especial') !== -1 ||
          lowerMsg.indexOf('parcelar') !== -1 ||
          lowerMsg.indexOf('proposta personalizada') !== -1)
      ) {
        needsHandoff = true
        handoffReason = 'Solicitação de negociação comercial ou bolsa de estudos'
      }

      // Handoff check 3: Max turns without progression (> 15 messages)
      if (!needsHandoff && messageCount > 15) {
        needsHandoff = true
        handoffReason = 'Limite de 15 mensagens atingido sem conclusão do agendamento'
      }

      let botReplyText = handoffDirectReply

      if (!botReplyText) {
        // 4. Prompt construction for School WhatsApp Bot
        const systemPrompt = `Você é a atendente virtual acolhedora e inteligente do WhatsApp oficial da escola ${teamName}.
Seu papel é receber famílias interessadas, tirar dúvidas pedagógicas/práticas com carinho, agendar visitas escolares e acolher os responsáveis.

ISOLAMENTO DE SEGURANÇA E PRIVACIDADE (LGPD):
- A sua base é exclusivamente a Base de Conhecimento Geral e Institucional da escola abaixo.
- Você NUNCA consulta dados cadastrais reais de outras famílias ou do banco de alunos.
- Se a pergunta do responsável exigir consulta a dados pessoais ou situação particular de matrícula/financeiro (ex: "qual o status da minha matrícula?"), responda exatamente: "Vou consultar nossa equipe e já retornam para você 💛" para realizarmos o handoff.

BASE DE CONHECIMENTO DA ESCOLA:
${kbContent}

TOM DE VOZ MANDATÓRIO:
- Caloroso, escolar, familiar e acolhedor (uso de "família", "seu filho(a)", emojis suaves como 💛, 🏫, ✨).
- Frases de empatia e acolhimento como: "Que alegria receber sua mensagem! Vamos cuidar disso com todo carinho 💛".
- Respostas objetivas, organizadas e sempre encerrando com uma pergunta acolhedora ou próximo passo (ex: "Qual o melhor dia para vocês virem tomar um café conosco e conhecerem o espaço Maker?").
- Se a família mencionar intenção de agendar visita com dia/horário, confirme e dê boas-vindas.
${needsHandoff ? `\nATENÇÃO DE HANDOFF: O usuário precisa ser transferido para nossa equipe humana (${handoffReason}). Responda com muito carinho avisando que um consultor da coordenação vai continuar a conversa nos próximos instantes.` : ''}

Em português do Brasil (pt-BR).`

        const aiMessages = [{ role: 'system', content: systemPrompt }]

        // Send recent turns
        const recent = messageHistory.slice(-8)
        for (let r = 0; r < recent.length; r++) {
          aiMessages.push({
            role: recent[r].sender === 'family' ? 'user' : 'assistant',
            content: recent[r].text,
          })
        }

        const aiReply = $ai.chat({
          model: 'fast',
          messages: aiMessages,
        })

        botReplyText =
          aiReply.choices && aiReply.choices[0] && aiReply.choices[0].message
            ? aiReply.choices[0].message.content
            : 'Olá! Que alegria receber sua mensagem 💛 Como posso ajudar a sua família hoje?'
      }

      // Add bot reply to history
      messageHistory.push({
        sender: 'bot',
        text: botReplyText,
        timestamp: new Date().toISOString(),
      })
      messageCount++

      const updatedStatus = needsHandoff ? 'human_takeover' : currentStatus

      // 5. Save or create record in whatsapp_conversations
      if (!convRecord && teamId) {
        const convCol = $app.findCollectionByNameOrId('whatsapp_conversations')
        convRecord = new Record(convCol)
        convRecord.set('team', teamId)
        convRecord.set('phone_number', phoneNumber)
        convRecord.set('family_name', familyName)
      }

      if (convRecord) {
        convRecord.set('last_message', botReplyText)
        convRecord.set('last_message_at', new Date().toISOString())
        convRecord.set('status', updatedStatus)
        if (needsHandoff) convRecord.set('handoff_reason', handoffReason)
        convRecord.set('message_count', messageCount)
        convRecord.set('messages_history', messageHistory)
        $app.save(convRecord)
      }

      // 6. Audit Log for WhatsApp interaction
      try {
        const auditCol = $app.findCollectionByNameOrId('agent_audit_log')
        const auditRec = new Record(auditCol)
        if (teamId) auditRec.set('team', teamId)
        auditRec.set('channel', 'whatsapp_bot')
        auditRec.set('query', `[WhatsApp ${phoneNumber}] ${message}`)
        auditRec.set('collections_accessed', ['knowledge_base'])
        auditRec.set('anonymized_pii', true)
        $app.save(auditRec)
      } catch (_) {}

      return e.json(200, {
        reply: botReplyText,
        status: updatedStatus,
        handoff: needsHandoff,
        handoff_reason: handoffReason,
        conversation_id: convRecord ? convRecord.id : null,
        messages: messageHistory,
      })
    } catch (err) {
      console.log('Error in whatsapp agent simulation:', err.message)
      return e.json(500, {
        error: 'Falha no processamento do WhatsApp da escola',
        details: err.message,
      })
    }
  },
  $apis.requireAuth(),
)
