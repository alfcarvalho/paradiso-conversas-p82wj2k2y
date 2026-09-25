migrate(
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('whatsapp_conversations')
      const targetTeam = 'lcaa4cnkt3vwmlf' // Colégio Horizonte

      // Check if we already have conversations for this team
      const existing = app.findRecordsByFilter(
        'whatsapp_conversations',
        `team = '${targetTeam}'`,
        '-created',
        10,
        0,
      )
      if (existing && existing.length > 0) {
        return
      }

      // Sample conversations matching reference screenshot (Tereza, Marina, Mac Leonardo, Anderson Luciana, Ivana, Amandda)
      const samples = [
        {
          team: targetTeam,
          phone_number: '556199683232',
          family_name: 'Anderson Luciana Capelania',
          last_message: 'A 1ª - 12/5/2020; A 2ª - 17/7/2023.',
          last_message_at: '2026-09-25T16:51:00.000Z',
          status: 'human_takeover',
          handoff_reason: 'Atendente assumiu para envio de contrato e dados de matrícula',
          message_count: 5,
          sentiment: 'positive',
          messages_history: [
            {
              sender: 'bot',
              text: 'Olá! Bem-vindos ao Colégio! Como podemos ajudar hoje com as informações da escola?',
              timestamp: '2026-09-25T16:40:00.000Z',
            },
            {
              sender: 'family',
              text: 'Boa tarde! Gostaria de consultar os valores e as turmas disponíveis para as minhas filhas.',
              timestamp: '2026-09-25T16:42:00.000Z',
            },
            {
              sender: 'human',
              text: 'Esses são os valores das mensalidades. Nós não cobramos taxa de matrícula. Para efetivar a matrícula, solicitamos apenas o adiantamento da mensalidade de janeiro, que pode ser pago à vista, com 5% de desconto de pontualidade, ou em até 3x sem juros no boleto.',
              timestamp: '2026-09-25T16:46:00.000Z',
            },
            {
              sender: 'human',
              text: 'Pedimos desculpas pela demora em retornar. Estamos com um volume muito grande de mensagens e, além disso, estamos nos preparativos finais para um evento escolar.',
              timestamp: '2026-09-25T16:47:00.000Z',
            },
            {
              sender: 'human',
              text: 'Qual a data de nascimento da sua filha?',
              timestamp: '2026-09-25T16:50:00.000Z',
            },
            {
              sender: 'family',
              text: 'A 1ª - 12/5/2020; A 2ª - 17/7/2023.',
              timestamp: '2026-09-25T16:51:00.000Z',
            },
          ],
        },
        {
          team: targetTeam,
          phone_number: '5511987654321',
          family_name: 'Tereza Mendes (Enzo)',
          last_message: 'Dia 07/10 à tarde, seria possível?',
          last_message_at: '2026-09-25T17:49:00.000Z',
          status: 'bot_active',
          handoff_reason: '',
          message_count: 3,
          sentiment: 'positive',
          messages_history: [
            {
              sender: 'bot',
              text: 'Olá Tereza! Ficamos muito felizes pelo interesse no nosso Ensino Fundamental. Podemos agendar uma visita guiada para conhecer a estrutura pedagógica?',
              timestamp: '2026-09-25T17:40:00.000Z',
            },
            {
              sender: 'family',
              text: 'Dia 07/10 à tarde, seria possível?',
              timestamp: '2026-09-25T17:49:00.000Z',
            },
          ],
        },
        {
          team: targetTeam,
          phone_number: '5511976543210',
          family_name: 'Marina Oliveira',
          last_message: 'Você pode vir para uma visita à nossa escola amanhã?',
          last_message_at: '2026-09-25T17:43:00.000Z',
          status: 'human_takeover',
          handoff_reason: 'Agendamento de visita confirmado',
          message_count: 4,
          sentiment: 'positive',
          messages_history: [
            {
              sender: 'family',
              text: 'Olá! Gostaria de conhecer o berçário e a Educação Infantil.',
              timestamp: '2026-09-25T17:35:00.000Z',
            },
            {
              sender: 'human',
              text: 'Você pode vir para uma visita à nossa escola amanhã às 15h? A coordenadora pedagógica acompanhará vocês.',
              timestamp: '2026-09-25T17:43:00.000Z',
            },
          ],
        },
        {
          team: targetTeam,
          phone_number: '5511991234567',
          family_name: 'Mac Leonardo Silva Souto',
          last_message: '*Letticia:* O Zac também vai?',
          last_message_at: '2026-09-25T17:04:00.000Z',
          status: 'human_takeover',
          handoff_reason: 'Atendimento comercial ativo',
          message_count: 2,
          sentiment: 'neutral',
          messages_history: [
            {
              sender: 'human',
              text: 'Olá Leonardo! Confirmamos a recepção dos documentos para matrícula. O Zac também vai participar da aula experimental?',
              timestamp: '2026-09-25T17:04:00.000Z',
            },
          ],
        },
        {
          team: targetTeam,
          phone_number: '5561988882233',
          family_name: 'Ivana Ilisiane',
          last_message: 'Boa tarde, Ivana! 🥰 Que bom ter você por aqui.',
          last_message_at: '2026-09-25T16:42:00.000Z',
          status: 'bot_active',
          handoff_reason: '',
          message_count: 1,
          sentiment: 'positive',
          messages_history: [
            {
              sender: 'bot',
              text: 'Boa tarde, Ivana! 🥰 Que bom ter você por aqui na secretaria do Colégio Horizonte.',
              timestamp: '2026-09-25T16:42:00.000Z',
            },
          ],
        },
        {
          team: targetTeam,
          phone_number: '5561993334455',
          family_name: 'Amandda Souza',
          last_message:
            '*Letticia:* Certo! Nesse caso, a mensalidade fica com desconto de pontualidade.',
          last_message_at: '2026-09-25T16:35:00.000Z',
          status: 'human_takeover',
          handoff_reason: 'Negociação financeira de desconto',
          message_count: 4,
          sentiment: 'positive',
          messages_history: [
            {
              sender: 'family',
              text: 'Tenho duas filhas, há condição especial para irmãos?',
              timestamp: '2026-09-25T16:30:00.000Z',
            },
            {
              sender: 'human',
              text: 'Certo! Nesse caso, a mensalidade fica com desconto de pontualidade de 10% na segunda vaga.',
              timestamp: '2026-09-25T16:35:00.000Z',
            },
          ],
        },
      ]

      for (let i = 0; i < samples.length; i++) {
        const item = samples[i]
        const rec = new Record(col)
        rec.set('team', item.team)
        rec.set('phone_number', item.phone_number)
        rec.set('family_name', item.family_name)
        rec.set('last_message', item.last_message)
        rec.set('last_message_at', item.last_message_at)
        rec.set('status', item.status)
        rec.set('handoff_reason', item.handoff_reason)
        rec.set('message_count', item.message_count)
        rec.set('sentiment', item.sentiment)
        rec.set('messages_history', item.messages_history)
        app.save(rec)
      }
    } catch (err) {
      console.log('Seed conversations error:', err.message)
    }
  },
  (app) => {
    // Revert not required
  },
)
