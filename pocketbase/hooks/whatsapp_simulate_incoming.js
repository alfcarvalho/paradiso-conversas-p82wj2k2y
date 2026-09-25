routerAdd(
  'POST',
  '/backend/v1/whatsapp/simulate-incoming',
  (e) => {
    try {
      const body = e.requestInfo().body || {}
      const teamId = body.team_id || ''
      const phoneNumber = (body.phone_number || '').trim()
      let familyName = (body.family_name || '').trim()
      const message = (body.message || '').trim()
      const conversationId = body.conversation_id || null

      if (!phoneNumber || !message) {
        return e.badRequestError('phone_number e message são obrigatórios')
      }

      // Helper inline function for phone cleaning
      const cleanPhoneDigits = (ph) => {
        if (!ph) return ''
        return ph.replace(/\D/g, '')
      }

      const inputDigits = cleanPhoneDigits(phoneNumber)

      // 1. Fetch Configured AI Agent (ai_agents) + Knowledge Base sections & configured exit skills (Habilidades)
      let teamName = 'Colégio Nexo'
      let agentPurpose =
        'Você é o assistente virtual da escola. Atenda as famílias com tom acolhedor e seguro.'
      let agentFallback =
        'Me desculpe, não consigo entender esse tipo de conteúdo. Envie texto, imagem ou áudio com no máximo 15MB.'
      let allowedKbIds = null
      let activeAgentName = 'Agente IA'
      const kbMap = {}
      const exitSkills = {
        no_context: true,
        human_request: true,
        negative_sentiment: true,
        conversation_end: true,
        system_error: true,
      }

      if (teamId) {
        try {
          const tRec = $app.findRecordById('teams', teamId)
          teamName = tRec.getString('name')
        } catch (_) {}

        // Busca o agente ativo configurado da equipe (principal / primeiro ativo)
        try {
          const agents = $app.findRecordsByFilter(
            'ai_agents',
            `team = '${teamId}' && is_active = true`,
            '-is_default,-created',
            1,
            0,
          )
          if (agents.length > 0) {
            const ag = agents[0]
            activeAgentName = ag.getString('name') || activeAgentName
            const purp = ag.getString('purpose_instructions')
            if (purp) agentPurpose = purp
            const fb = ag.getString('fallback_message')
            if (fb) agentFallback = fb

            const kbIdsRaw = ag.get('knowledge_base_ids')
            if (kbIdsRaw) {
              try {
                const parsedKbIds = typeof kbIdsRaw === 'string' ? JSON.parse(kbIdsRaw) : kbIdsRaw
                if (Array.isArray(parsedKbIds) && parsedKbIds.length > 0) {
                  allowedKbIds = new Set(parsedKbIds)
                }
              } catch (_) {}
            }

            const skillsRaw = ag.get('skills_config')
            if (skillsRaw) {
              try {
                const parsedSkills =
                  typeof skillsRaw === 'string' ? JSON.parse(skillsRaw) : skillsRaw
                if (Array.isArray(parsedSkills)) {
                  // Se o agente tem lista de skills ativas configuradas
                  const skillSet = new Set(parsedSkills)
                  exitSkills.no_context = skillSet.has('no_context')
                  exitSkills.human_request = skillSet.has('human_request')
                  exitSkills.negative_sentiment = skillSet.has('negative_sentiment')
                  exitSkills.conversation_end = skillSet.has('conversation_end')
                  exitSkills.system_error = skillSet.has('system_error')
                }
              } catch (_) {}
            }
          }
        } catch (errAg) {
          console.log(
            'Info: could not fetch custom agent, falling back to team default:',
            errAg.message,
          )
        }

        try {
          const kbRecords = $app.findRecordsByFilter(
            'knowledge_base',
            `team = '${teamId}'`,
            'order',
            50,
            0,
          )
          for (let k = 0; k < kbRecords.length; k++) {
            // Se o agente ativo filtrar bases específicas, verificar se a base está na lista
            if (allowedKbIds && !allowedKbIds.has(kbRecords[k].id)) {
              continue
            }

            const sec = kbRecords[k].getString('section')
            let content = kbRecords[k].getString('content')

            // Incorporate sub items from knowledge_base_items
            try {
              const subItems = $app.findRecordsByFilter(
                'knowledge_base_items',
                `team = '${teamId}' && knowledge_base = '${kbRecords[k].id}'`,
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
                    content += `\n[${sTitle || stype}]: ${sContent.substring(0, 400)}`
                  }
                }
              }
            } catch (_) {}

            kbMap[sec] = (kbMap[sec] || '') + '\n' + content

            if (sec === 'handoff_rules' && !allowedKbIds) {
              const metaRaw = kbRecords[k].get('metadata')
              if (metaRaw) {
                try {
                  const parsed =
                    typeof metaRaw === 'string'
                      ? JSON.parse(metaRaw)
                      : JSON.parse(JSON.stringify(metaRaw))
                  if (parsed && Array.isArray(parsed.skills)) {
                    for (let sk = 0; sk < parsed.skills.length; sk++) {
                      const item = parsed.skills[sk]
                      if (item.key && typeof item.enabled === 'boolean') {
                        exitSkills[item.key] = item.enabled
                      }
                    }
                  }
                } catch (_) {}
              }
            }
          }
        } catch (_) {}
      }

      // 2. Identify Family / Lead in the Database (BLOCO 4 - Passo 1)
      let matchedFamily = null
      let matchedType = '' // 'student' | 'deal' | 'enrollment'
      let matchedDealId = null
      let matchedOwnerId = null

      if (teamId && inputDigits) {
        // A. Search in students (father_phone or mother_phone)
        try {
          const students = $app.findRecordsByFilter(
            'students',
            `team = '${teamId}'`,
            '-created',
            100,
            0,
          )
          for (let s = 0; s < students.length; s++) {
            const st = students[s]
            const fPhone = cleanPhoneDigits(st.getString('father_phone'))
            const mPhone = cleanPhoneDigits(st.getString('mother_phone'))
            if (
              (fPhone && inputDigits.endsWith(fPhone.slice(-8))) ||
              (mPhone && inputDigits.endsWith(mPhone.slice(-8)))
            ) {
              const lastName =
                (
                  st.getString('father_name') ||
                  st.getString('mother_name') ||
                  st.getString('full_name') ||
                  ''
                )
                  .trim()
                  .split(' ')
                  .pop() || 'Silva'
              matchedFamily = {
                lastName: lastName,
                fullName: st.getString('full_name'),
                father: st.getString('father_name'),
                mother: st.getString('mother_name'),
                grade: st.getString('grade'),
                dealId: st.getString('deal') || null,
              }
              matchedType = 'student'
              matchedDealId = st.getString('deal') || null
              break
            }
          }
        } catch (_) {}

        // B. Search in deals (contact_phone)
        if (!matchedFamily) {
          try {
            const deals = $app.findRecordsByFilter(
              'deals',
              `team = '${teamId}'`,
              '-created',
              100,
              0,
            )
            for (let d = 0; d < deals.length; d++) {
              const dl = deals[d]
              const dPhone = cleanPhoneDigits(dl.getString('contact_phone'))
              if (dPhone && inputDigits.endsWith(dPhone.slice(-8))) {
                const parentName =
                  dl.getString('father_name') ||
                  dl.getString('mother_name') ||
                  dl.getString('contact_name') ||
                  ''
                const lastName =
                  parentName.trim().split(' ').pop() ||
                  dl.getString('title').replace('Família', '').trim() ||
                  'Silva'
                matchedFamily = {
                  lastName: lastName,
                  fullName: dl.getString('child_name') || dl.getString('title'),
                  dealId: dl.id,
                  ownerId: dl.getString('owner') || null,
                }
                matchedType = 'deal'
                matchedDealId = dl.id
                matchedOwnerId = dl.getString('owner') || null
                break
              }
            }
          } catch (_) {}
        }

        // C. Search in enrollments (contact_phone)
        if (!matchedFamily) {
          try {
            const enrs = $app.findRecordsByFilter(
              'enrollments',
              `team = '${teamId}'`,
              '-created',
              100,
              0,
            )
            for (let eIdx = 0; eIdx < enrs.length; eIdx++) {
              const enr = enrs[eIdx]
              const ePhone = cleanPhoneDigits(enr.getString('contact_phone'))
              if (ePhone && inputDigits.endsWith(ePhone.slice(-8))) {
                const parentName =
                  enr.getString('father_name') || enr.getString('mother_name') || ''
                const lastName = parentName.trim().split(' ').pop() || 'Silva'
                matchedFamily = {
                  lastName: lastName,
                  fullName: enr.getString('student_name'),
                  dealId: enr.getString('deal') || null,
                }
                matchedType = 'enrollment'
                matchedDealId = enr.getString('deal') || null
                break
              }
            }
          } catch (_) {}
        }
      }

      // If family identified, update familyName
      if (matchedFamily && matchedFamily.lastName) {
        familyName = `Família ${matchedFamily.lastName}`
      } else if (!familyName) {
        familyName = 'Família Interessada'
      }

      // 3. Fetch or create whatsapp_conversation record
      let convRecord = null
      let messageHistory = []
      let messageCount = 0
      let currentStatus = 'bot_active'

      if (conversationId) {
        try {
          convRecord = $app.findRecordById('whatsapp_conversations', conversationId)
          const rawHist = convRecord.get('messages_history')
          if (rawHist) {
            try {
              messageHistory =
                typeof rawHist === 'string'
                  ? JSON.parse(rawHist)
                  : JSON.parse(JSON.stringify(rawHist))
            } catch (_) {
              messageHistory = []
            }
          }
          if (!Array.isArray(messageHistory)) messageHistory = []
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
            const rawHist = convRecord.get('messages_history')
            if (rawHist) {
              try {
                messageHistory =
                  typeof rawHist === 'string'
                    ? JSON.parse(rawHist)
                    : JSON.parse(JSON.stringify(rawHist))
              } catch (_) {
                messageHistory = []
              }
            }
            if (!Array.isArray(messageHistory)) messageHistory = []
            messageCount = convRecord.getInt('message_count') || messageHistory.length
            currentStatus = convRecord.getString('status') || 'bot_active'
          }
        } catch (_) {}
      }

      // Add incoming message
      const nowIso = new Date().toISOString()
      messageHistory.push({
        sender: 'family',
        text: message,
        timestamp: nowIso,
      })
      messageCount++

      // 4. Fluxo de Atendimento Inteligente (BLOCO 4)
      let botReplyText = ''
      let needsHandoff = false
      let handoffReason = ''
      let createdDeal = null
      const isFirstMessage = messageCount <= 1
      const lowerMsg = message.toLowerCase().trim()

      if (matchedFamily) {
        // --- CASO A: FAMÍLIA ENCONTRADA ---
        const lastName = matchedFamily.lastName || 'Silva'

        if (isFirstMessage) {
          // Mensagem inicial de boas-vindas com menu 1, 2, 3, 4
          botReplyText = `Olá, família ${lastName}! 💛 Como posso ajudar hoje?

1️⃣ Falar com atendente
2️⃣ Planos 2026 e Valores
3️⃣ Rematrícula 2027
4️⃣ Outros assuntos

Digite o número da opção desejada ou escreva sua dúvida!`
        } else {
          // Tratar opções do menu ou resposta
          // Checagem de Habilidades de Saída (Handoff) configuradas
          const isHumanRequest =
            lowerMsg === '1' ||
            lowerMsg.indexOf('atendente') !== -1 ||
            lowerMsg.indexOf('falar com') !== -1 ||
            lowerMsg.indexOf('humano') !== -1 ||
            lowerMsg.indexOf('atendimento humano') !== -1 ||
            lowerMsg.indexOf('quero um vendedor') !== -1 ||
            lowerMsg.indexOf('consultor') !== -1 ||
            lowerMsg.indexOf('vendedor') !== -1

          const isNegativeSentiment =
            lowerMsg.indexOf('horrível') !== -1 ||
            lowerMsg.indexOf('pessimo') !== -1 ||
            lowerMsg.indexOf('péssimo') !== -1 ||
            lowerMsg.indexOf('incompetente') !== -1 ||
            lowerMsg.indexOf('palhaçada') !== -1 ||
            lowerMsg.indexOf('absurdo') !== -1 ||
            lowerMsg.indexOf('processar') !== -1 ||
            lowerMsg.indexOf('procon') !== -1 ||
            lowerMsg.indexOf('raiva') !== -1 ||
            lowerMsg.indexOf('burro') !== -1 ||
            lowerMsg.indexOf('lixo') !== -1 ||
            lowerMsg.indexOf('não presta') !== -1

          const isConversationEnd =
            lowerMsg === 'sair' ||
            lowerMsg === 'finalizar' ||
            lowerMsg === 'encerrar' ||
            lowerMsg === 'tchau' ||
            lowerMsg === 'até logo' ||
            lowerMsg === 'ate logo' ||
            lowerMsg.indexOf('obrigado, só isso') !== -1 ||
            lowerMsg.indexOf('obrigada, só isso') !== -1 ||
            lowerMsg.indexOf('pode encerrar') !== -1

          if (exitSkills.human_request && isHumanRequest) {
            needsHandoff = true
            handoffReason = `Habilidade disparada: Solicitação para falar com um humano (Família ${lastName})`
            botReplyText = `Com certeza! Já estou transferindo a conversa para a nossa equipe pedagógica e de atendimento. Um consultor entrará em contato em instantes 💛`
          } else if (exitSkills.negative_sentiment && isNegativeSentiment) {
            needsHandoff = true
            handoffReason = `Habilidade disparada: Sentimento negativo ou frustração extrema detectada (Família ${lastName})`
            botReplyText = `Sentimos muito por qualquer desconforto! Estou direcionando este atendimento com prioridade máxima para a nossa coordenação entrar em contato agora mesmo 💛`
          } else if (exitSkills.conversation_end && isConversationEnd) {
            needsHandoff = true
            handoffReason = `Habilidade disparada: Encerramento de conversa pela família (Família ${lastName})`
            botReplyText = `Agradecemos muito pelo contato, família ${lastName}! Tenham um excelente dia e ficamos sempre à disposição 🏫💛`
          }

          if (needsHandoff) {
            // Notifica o membro da equipe responsável (ou dono do deal)
            const targetNotifyUser = matchedOwnerId || null
            if (targetNotifyUser) {
              try {
                const notifCol = $app.findCollectionByNameOrId('notifications')
                const notifRec = new Record(notifCol)
                notifRec.set('user', targetNotifyUser)
                notifRec.set('title', `Transbordo WhatsApp: Família ${lastName}`)
                notifRec.set('message', `${handoffReason}. Acesse o inbox para assumir o controle.`)
                notifRec.set('link', '/whatsapp')
                notifRec.set('read', false)
                $app.save(notifRec)
              } catch (_) {}
            }
          } else if (
            lowerMsg === '2' ||
            lowerMsg.indexOf('planos') !== -1 ||
            lowerMsg.indexOf('valores') !== -1 ||
            lowerMsg.indexOf('mensalidade') !== -1
          ) {
            // Opção 2: IA responde com base na seção practical_info
            const practicalInfo =
              kbMap['practical_info'] ||
              'Oferecemos turnos matutino, vespertino e integral, além de planos com alimentação opcional.'
            const promptPractical = `A família ${lastName} perguntou sobre os Planos 2026 e valores da escola ${teamName}.
Com base EXCLUSIVAMENTE nas informações práticas abaixo, elabore uma resposta calorosa e acolhedora em PT-BR:
${practicalInfo}

Pergunta/Mensagem da família: "${message}"`

            const aiReply = $ai.chat({
              model: 'fast',
              messages: [
                {
                  role: 'system',
                  content: `${agentPurpose}\nVocê é a atendente do WhatsApp escolar (${activeAgentName}), tom acolhedor e familiar com emojis suaves.`,
                },
                { role: 'user', content: promptPractical },
              ],
            })
            botReplyText =
              aiReply.choices[0]?.message?.content ||
              'Nossos planos incluem turmas matutinas, vespertinas e integrais com alimentação balanceada.'
          } else if (
            lowerMsg === '3' ||
            lowerMsg.indexOf('rematrícula') !== -1 ||
            lowerMsg.indexOf('rematricula') !== -1
          ) {
            // Opção 3: IA explica processo com base em enrollment_process
            const enrollmentProcess =
              kbMap['enrollment_process'] ||
              'O processo de rematrícula é realizado digitalmente com prioridade para alunos veteranos e reserva antecipada de vaga.'
            const promptEnrollment = `A família ${lastName} quer saber sobre o processo de Rematrícula 2027 na escola ${teamName}.
Com base no processo oficial abaixo, explique carinhosamente o processo e finalize com a pergunta: "Posso pedir para a secretaria entrar em contato?"
${enrollmentProcess}

Pergunta da família: "${message}"`

            const aiReply = $ai.chat({
              model: 'fast',
              messages: [
                {
                  role: 'system',
                  content: `${agentPurpose}\nVocê é a atendente do WhatsApp escolar (${activeAgentName}), tom acolhedor.`,
                },
                { role: 'user', content: promptEnrollment },
              ],
            })
            botReplyText =
              aiReply.choices[0]?.message?.content ||
              `O processo de Rematrícula garante a continuidade pedagógica com prioridade na escolha de turmas e turnos. Posso pedir para a secretaria entrar em contato? 💛`
          } else {
            // Opção 4 / Outros assuntos
            const fullKb = Object.values(kbMap).join('\n\n')
            const promptOther = `Você está conversando no WhatsApp com a Família ${lastName} do colégio ${teamName}.
Responda com muito acolhimento e clareza com base na base de conhecimento escolar abaixo.
Se a família perguntar sobre tour virtual, apresentação, vídeos ou conhecer a escola e houver links/vídeos na base, compartilhe a URL completa clicável de forma amigável.
Se não puder resolver com precisão, avise que vai encaminhar para a equipe ou use o fallback: "${agentFallback}".
${fullKb}

Mensagem da família: "${message}"`

            const aiReply = $ai.chat({
              model: 'fast',
              messages: [
                {
                  role: 'system',
                  content: `${agentPurpose}\nVocê é a atendente do WhatsApp escolar (${activeAgentName}), acolhedora, objetiva e empática.`,
                },
                { role: 'user', content: promptOther },
              ],
            })
            botReplyText =
              aiReply.choices[0]?.message?.content ||
              'Que alegria falar com vocês! Como posso ajudar em algo mais?'
          }
        }
      } else {
        // --- CASO B: NÃO ENCONTRADA (LEAD NOVO) ---
        if (isFirstMessage) {
          botReplyText = `Seja bem-vinda! 💛 É um prazer receber sua mensagem. Gostaria de conhecer nossa escola?

Para que eu possa apresentar a melhor experiência para vocês, qual é o nome e a idade (ou série de interesse) da criança?`
        } else {
          // IA extrai informações do lead: nome da criança, idade/série, nome do responsável
          const fullKb = Object.values(kbMap).join('\n\n')
          const extractionPrompt = `Analise a mensagem recebida de uma família interessada (lead novo) no WhatsApp da escola ${teamName}:
Mensagem: "${message}"
Histórico recente: ${JSON.stringify(messageHistory.slice(-4))}

Extraia se possível:
- child_name (nome da criança)
- grade (série pretendida ou inferida pela idade)
- parent_name (nome do pai/mãe/responsável)

Retorne APENAS um JSON no formato:
{"child_name": "...", "grade": "...", "parent_name": "..."}`

          let extractedLead = { child_name: '', grade: '', parent_name: '' }
          try {
            const aiExtract = $ai.chat({
              model: 'fast',
              messages: [{ role: 'user', content: extractionPrompt }],
            })
            let rawExtract = aiExtract.choices[0]?.message?.content || '{}'
            if (rawExtract.startsWith('```json'))
              rawExtract = rawExtract
                .replace(/^```json/, '')
                .replace(/```$/, '')
                .trim()
            else if (rawExtract.startsWith('```'))
              rawExtract = rawExtract.replace(/^```/, '').replace(/```$/, '').trim()
            extractedLead = JSON.parse(rawExtract)
          } catch (_) {}

          // Distribuição Round-Robin de Leads entre membros da equipe (Secretaria ou Admin)
          let assignedMemberId = null
          let assignedMemberName = 'Equipe Comercial'
          try {
            // Find active team members with role admin or secretaria
            const members = $app.findRecordsByFilter(
              'team_members',
              `team = '${teamId}' && status = 'active' && (role = 'secretaria' || role = 'admin')`,
              'created',
              20,
              0,
            )

            if (members.length > 0) {
              // Count deals assigned to each to pick the one with least or round-robin index
              const existingDealsCount = $app.countRecords('deals')
              const pickedIdx = existingDealsCount % members.length
              const chosenMember = members[pickedIdx]
              assignedMemberId = chosenMember.getString('user')

              try {
                const uRec = $app.findRecordById('users', assignedMemberId)
                assignedMemberName = uRec.getString('name')
              } catch (_) {}
            }
          } catch (_) {}

          // Se for nova conversa ou ainda não tiver deal vinculado, cria automaticamente no Pipeline na etapa "Contato"
          if (!matchedDealId && teamId) {
            try {
              // Get first pipeline stage ("Contato")
              const stages = $app.findRecordsByFilter(
                'pipeline_stages',
                `team = '${teamId}'`,
                'position',
                1,
                0,
              )
              const firstStageId = stages.length > 0 ? stages[0].id : ''

              const dealsCol = $app.findCollectionByNameOrId('deals')
              const newDealRec = new Record(dealsCol)
              newDealRec.set('team', teamId)
              const familyTitle = extractedLead.parent_name
                ? `Família ${extractedLead.parent_name.split(' ').pop()}`
                : `Lead WhatsApp (${extractedLead.child_name || phoneNumber})`
              newDealRec.set('title', familyTitle)
              newDealRec.set('stage', firstStageId)
              newDealRec.set('origin', 'outro') // WhatsApp
              newDealRec.set('contact_phone', phoneNumber)
              if (extractedLead.child_name) newDealRec.set('child_name', extractedLead.child_name)
              if (extractedLead.grade) newDealRec.set('grade', extractedLead.grade)
              if (extractedLead.parent_name)
                newDealRec.set('contact_name', extractedLead.parent_name)
              if (assignedMemberId) newDealRec.set('owner', assignedMemberId)
              newDealRec.set(
                'notes',
                `Lead criado automaticamente via WhatsApp em ${new Date().toLocaleDateString('pt-BR')}. Responsável designado: ${assignedMemberName}`,
              )
              $app.save(newDealRec)

              matchedDealId = newDealRec.id
              createdDeal = {
                id: newDealRec.id,
                title: familyTitle,
                owner: assignedMemberName,
              }

              // Criar notificação para o membro designado (Secretaria / Admin)
              if (assignedMemberId) {
                try {
                  const notifCol = $app.findCollectionByNameOrId('notifications')
                  const notifRec = new Record(notifCol)
                  notifRec.set('user', assignedMemberId)
                  notifRec.set('title', 'Novo Lead do WhatsApp')
                  notifRec.set(
                    'message',
                    `Nova família iniciou conversa pelo WhatsApp (${familyTitle}). Distribuído para você via rodízio.`,
                  )
                  notifRec.set('link', '/pipeline')
                  notifRec.set('read', false)
                  $app.save(notifRec)
                } catch (_) {}
              }
            } catch (errDeal) {
              console.log('Error auto-creating deal for WhatsApp lead:', errDeal.message)
            }
          }

          // Resposta acolhedora da IA sugerindo agendar visita
          const leadPrompt = `Você está acolhendo uma nova família interessada no colégio ${teamName}.
Base de conhecimento:
${fullKb}

Mensagem da família: "${message}"
Informações extraídas: Nome da criança: ${extractedLead.child_name || 'informado'}, Série: ${extractedLead.grade || 'a confirmar'}.

INSTRUÇÕES:
- Finalidade do agente: ${agentPurpose}
- Responda calorosamente com tom familiar escolar (emojis suaves 💛, 🏫, ✨).
- Dê detalhes encantadores sobre a proposta pedagógica e acolhimento da escola.
- Se a família perguntar sobre tour virtual, vídeos ou fotos e houver links na base, compartilhe a URL correspondente como link clicável.
- Sugira agendar uma visita presencial para conhecer o colégio e mostre disponibilidade (ex: "Temos horários disponíveis de segunda a sexta, às 09h, 14h ou 16h").
- Finalize com uma pergunta suave sobre o melhor dia para a visita.`

          const aiReply = $ai.chat({
            model: 'fast',
            messages: [
              {
                role: 'system',
                content: `${agentPurpose}\nVocê é a atendente do WhatsApp escolar (${activeAgentName}), acolhedora e proativa.`,
              },
              { role: 'user', content: leadPrompt },
            ],
          })

          botReplyText =
            aiReply.choices[0]?.message?.content ||
            `Que maravilha! Será uma alegria imensa receber vocês aqui no ${teamName} 💛 Gostaria de agendar uma visita nesta semana para conhecer nossas salas e proposta pedagógica? Temos horários às 09h e 14h!`

          // Checagem de regras de saída para leads novos
          const isLeadHumanRequest =
            lowerMsg.indexOf('atendente') !== -1 ||
            lowerMsg.indexOf('falar com') !== -1 ||
            lowerMsg.indexOf('humano') !== -1 ||
            lowerMsg.indexOf('atendimento humano') !== -1 ||
            lowerMsg.indexOf('quero um vendedor') !== -1 ||
            lowerMsg.indexOf('consultor') !== -1

          const isLeadNegative =
            lowerMsg.indexOf('horrível') !== -1 ||
            lowerMsg.indexOf('pessimo') !== -1 ||
            lowerMsg.indexOf('péssimo') !== -1 ||
            lowerMsg.indexOf('absurdo') !== -1 ||
            lowerMsg.indexOf('processar') !== -1

          if (exitSkills.human_request && isLeadHumanRequest) {
            needsHandoff = true
            handoffReason = 'Habilidade disparada: Lead solicitou falar com atendente humano'
          } else if (exitSkills.negative_sentiment && isLeadNegative) {
            needsHandoff = true
            handoffReason = 'Habilidade disparada: Sentimento negativo em atendimento de lead'
          }
        }
      }

      // Add bot reply to history
      // Conversão da resposta da IA para formatação amigável do WhatsApp (*negrito*, bullets •)
      const formatForWhatsApp = (raw) => {
        if (!raw) return ''
        let out = raw
        // Normalizar marcadores Markdown **texto** para *texto* do WhatsApp
        out = out.replace(/\*\*(.*?)\*\*/g, '*$1*')
        // Normalizar marcadores de lista markdown (- item ou * item) no início de linha para bullet WhatsApp
        out = out.replace(/^[ \t]*[-*][ \t]+/gm, '• ')
        // Limpar múltiplos pulos de linha excessivos
        out = out.replace(/\n{3,}/g, '\n\n').trim()
        return out
      }

      const formattedBotReply = formatForWhatsApp(botReplyText)

      messageHistory.push({
        sender: 'bot',
        text: formattedBotReply,
        timestamp: new Date().toISOString(),
      })
      messageCount++

      const updatedStatus = needsHandoff ? 'human_takeover' : currentStatus

      // 5. Save or update record in whatsapp_conversations
      if (!convRecord && teamId) {
        const convCol = $app.findCollectionByNameOrId('whatsapp_conversations')
        convRecord = new Record(convCol)
        convRecord.set('team', teamId)
        convRecord.set('phone_number', phoneNumber)
        convRecord.set('family_name', familyName)
      }

      if (convRecord) {
        convRecord.set('last_message', formattedBotReply)
        convRecord.set('last_message_at', new Date().toISOString())
        convRecord.set('status', updatedStatus)
        if (matchedDealId) convRecord.set('deal', matchedDealId)
        if (needsHandoff) convRecord.set('handoff_reason', handoffReason)
        convRecord.set('message_count', messageCount)
        convRecord.set('messages_history', JSON.stringify(messageHistory))
        $app.save(convRecord)
      }

      // 6. Audit Log
      try {
        const auditCol = $app.findCollectionByNameOrId('agent_audit_log')
        const auditRec = new Record(auditCol)
        if (teamId) auditRec.set('team', teamId)
        auditRec.set('channel', 'whatsapp_bot')
        auditRec.set(
          'query',
          `[WhatsApp ${phoneNumber} - ${matchedFamily ? 'Família Cadastrada' : 'Lead Novo'}] ${message}`,
        )
        auditRec.set('collections_accessed', ['knowledge_base', 'students', 'deals'])
        auditRec.set('anonymized_pii', true)
        $app.save(auditRec)
      } catch (_) {}

      return e.json(200, {
        reply: formattedBotReply,
        status: updatedStatus,
        handoff: needsHandoff,
        handoff_reason: handoffReason,
        conversation_id: convRecord ? convRecord.id : null,
        family_identified: Boolean(matchedFamily),
        deal_created: createdDeal,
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
