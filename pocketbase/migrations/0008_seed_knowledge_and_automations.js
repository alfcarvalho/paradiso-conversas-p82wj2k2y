migrate(
  (app) => {
    const teams = app.findRecordsByFilter('teams', '', '', 10, 0)
    if (teams.length === 0) return

    const kbCol = app.findCollectionByNameOrId('knowledge_base')
    const autoCol = app.findCollectionByNameOrId('automations_config')
    const logCol = app.findCollectionByNameOrId('automations_log')
    const deals = app.findRecordsByFilter('deals', '', '', 10, 0)
    const firstDeal = deals.length > 0 ? deals[0] : null

    for (let t = 0; t < teams.length; t++) {
      const team = teams[t]

      // 1. Seed Knowledge Base sections for team
      const existingKb = app.findRecordsByFilter('knowledge_base', `team = '${team.id}'`, '', 1, 0)
      if (existingKb.length === 0) {
        // Section: Sobre a escola
        const kb1 = new Record(kbCol)
        kb1.set('team', team.id)
        kb1.set('section', 'about_school')
        kb1.set('title', 'Sobre a Escola e Metodologia')
        kb1.set(
          'content',
          `### Nossa História e Missão
O **Colégio Nexo Integrado** é uma instituição de ensino de excelência focada na formação integral do aluno — acadêmica, humana e socioemocional.

- **Valores Centrais:** Respeito, autonomia, curiosidade científica, espírito colaborativo e acolhimento familiar.
- **Metodologia:** Aprendizagem ativa com abordagem bilíngue contextualizada, programa Maker e tutoria personalizada para cada família.
- **Estrutura Física:** Espaço verde de 12.000m², laboratórios modernos de ciências e robótica, quadras poliesportivas cobertas, biblioteca interativa e cantina com nutrição balanceada.
- **Diferencial:** Acompanhamento individualizado com tutor pedagógico por aluno e comunicação aberta e transparente com os responsáveis.`,
        )
        kb1.set('order', 1)
        app.save(kb1)

        // Section: Informações Práticas
        const kb2 = new Record(kbCol)
        kb2.set('team', team.id)
        kb2.set('section', 'practical_info')
        kb2.set('title', 'Horários, Valores e Finanças')
        kb2.set(
          'content',
          `### Horários de Funcionamento
- **Turno Matutino:** 07h15 às 12h00 (Infantil e Fund I) | 07h15 às 12h50 (Fund II e Médio)
- **Turno Vespertino:** 13h15 às 18h00
- **Período Integral Opcional:** 07h00 às 18h30 com oficinas, apoio pedagógico e alimentação completa.

### Tabela Referencial de Mensalidades (2025/2026)
- **Educação Infantil (Infantil 1 a 5):** R$ 1.850,00 / mês
- **Ensino Fundamental I (1º ao 5º ano):** R$ 2.150,00 / mês
- **Ensino Fundamental II (6º ao 9º ano):** R$ 2.450,00 / mês
- **Ensino Médio (1ª a 3ª série):** R$ 2.890,00 / mês

### Benefícios e Formas de Pagamento
- **Desconto de Irmãos:** 10% para o segundo filho, 15% a partir do terceiro filho.
- **Pontualidade:** 5% de desconto para pagamentos até o dia 5 de cada mês.
- **Formas de Pagamento:** Boleto bancário, PIX e débito em conta.`,
        )
        kb2.set('order', 2)
        app.save(kb2)

        // Section: Processo de Matrícula
        const kb3 = new Record(kbCol)
        kb3.set('team', team.id)
        kb3.set('section', 'enrollment_process')
        kb3.set('title', 'Processo de Admissão e Documentos')
        kb3.set(
          'content',
          `### Passo a Passo da Admissão
1. **Primeiro Contato & Agendamento de Visita:** Apresentação da proposta e tour pelo campus.
2. **Entrevista Pedagógica e Avaliação Diagnóstica:** Momento com a coordenação para conhecer o histórico do estudante.
3. **Proposta e Negociação Comercial:** Envio formal de proposta com plano de pagamento.
4. **Envio Digital da Documentação:** Upload dos documentos na plataforma Nexo.
5. **Assinatura do Contrato e Efetivação:** Conclusão da matrícula com entrega do kit de boas-vindas.

### Documentos Obrigatórios
- Certidão de Nascimento e RG/CPF do aluno
- RG e CPF dos pais ou responsáveis financeiros
- Comprovante de residência atualizado (últimos 60 dias)
- Carteira de vacinação atualizada (especialmente para Educação Infantil)
- Declaração de quitação e Histórico Escolar / Declaração de transferência (Fund I, II e Médio)
- 1 foto 3x4 recente`,
        )
        kb3.set('order', 3)
        app.save(kb3)

        // Section: FAQ
        const kb4 = new Record(kbCol)
        kb4.set('team', team.id)
        kb4.set('section', 'faq')
        kb4.set('title', 'Perguntas Frequentes (FAQ)')
        kb4.set(
          'content',
          `FAQ estruturado para resposta rápida do Agente e consulta da equipe escolar.`,
        )
        kb4.set(
          'metadata',
          JSON.stringify([
            {
              question: 'Como funciona o processo de adaptação na Educação Infantil?',
              answer:
                'O processo é gradual e com presença de um responsável nos primeiros dias. Nossa equipe pedagógica acolhe a criança respeitando seu tempo e ritmo de segurança emocional.',
            },
            {
              question: 'A escola oferece alimentação inclusa ou cantina?',
              answer:
                'Os alunos do período integral têm cardápio balanceado supervisionado por nutricionista incluso. No meio período, oferecemos cantina saudável ou opção de trazer lanche de casa.',
            },
            {
              question: 'Qual a data de corte de idade pelo MEC?',
              answer:
                'A data de corte oficial é 31 de março. A criança deve ter a idade da série completada até 31/03 do ano letivo de ingresso.',
            },
            {
              question: 'Como agendar uma visita presencial?',
              answer:
                'Você pode agendar diretamente comigo aqui pelo WhatsApp ou no site! Nossos horários de visita são de segunda a sexta, das 8h às 11h e das 14h às 17h, além de sábados pela manhã com agendamento prévio.',
            },
          ]),
        )
        kb4.set('order', 4)
        app.save(kb4)

        // Section: Regras de Handoff
        const kb5 = new Record(kbCol)
        kb5.set('team', team.id)
        kb5.set('section', 'handoff_rules')
        kb5.set('title', 'Regras de Transferência para Humano (Handoff)')
        kb5.set(
          'content',
          `### Critérios Mandatórios de Transbordo Humano:
1. **Pedido explícito:** Família solicita falar com atendente, coordenador ou direção.
2. **Negociação de Valores:** Pedidos de desconto especial, bolsas de estudo ou negociação fora da tabela padrão.
3. **Sentimento negativo ou frustração:** Reclamações, queixas de atendimento ou descontentamento.
4. **Dúvida fora da base:** Perguntas sobre casos clínicos específicos, inclusão com laudos complexos ou exceções curriculares.
5. **Limite de 15 mensagens:** Conversas longas sem avanço direto no agendamento ou matrícula.`,
        )
        kb5.set('order', 5)
        app.save(kb5)
      }

      // 2. Seed default Automation Configs
      const existingConfigs = app.findRecordsByFilter(
        'automations_config',
        `team = '${team.id}'`,
        '',
        1,
        0,
      )
      if (existingConfigs.length === 0) {
        const triggers = [
          {
            trigger_key: 'visit_confirmation',
            title: 'Confirmação de Visita Agendada',
            description:
              'Dispara imediatamente após o agendamento de visita no CRM com detalhes de endereço e data.',
            enabled: true,
            channel: 'whatsapp',
            delay_rule: 'Imediato ao agendar',
            template_whatsapp:
              'Olá, família {{familia}}! 💛\nConfirmamos com muita alegria a visita de vocês ao nosso colégio no dia {{data_visita}} às {{horario_visita}}.\n\n📍 Nosso endereço: Rua das Palmeiras, 450 - Jardim América.\n\nEstamos ansiosos para receber vocês e apresentar cada detalhe do nosso projeto pedagógico!',
            template_email_subject: 'Visita Confirmada • Colégio Nexo',
            template_email_body:
              'Olá {{familia}},\n\nÉ uma honra receber sua família! Sua visita está confirmada para {{data_visita}} às {{horario_visita}}.\n\nAté breve,\nEquipe Nexo CRM.',
          },
          {
            trigger_key: 'visit_reminder',
            title: 'Lembrete de Visita (Véspera)',
            description: 'Envia mensagem 1 dia antes da visita para confirmar presença.',
            enabled: true,
            channel: 'whatsapp',
            delay_rule: '1 dia antes da visita (às 09:00)',
            template_whatsapp:
              'Olá, {{familia}}! 🌟\nAmanhã é o grande dia de conhecerem nossa escola! Lembramos que sua visita está marcada para às {{horario_visita}}.\n\nPrecisa de alguma orientação de estacionamento ou remarcação? Estamos à disposição!',
            template_email_subject: 'Lembrete da sua visita de amanhã!',
            template_email_body:
              'Olá {{familia}},\n\nEstamos esperando por vocês amanhã às {{horario_visita}}.\n\nEquipe de Matrículas.',
          },
          {
            trigger_key: 'post_visit',
            title: 'Pesquisa e Acolhimento Pós-Visita',
            description: 'Envia mensagem amigável 1 dia após a realização da visita.',
            enabled: true,
            channel: 'both',
            delay_rule: '24 horas após visita realizada',
            template_whatsapp:
              'Olá, família {{familia}}! Esperamos que tenham tido um retorno tranquilo.\n\nFoi um imenso prazer receber vocês ontem para conhecer o colégio! 💛 O que acharam da nossa proposta educacional para {{nome_crianca}}? Ficaram com alguma dúvida que possamos ajudar?',
            template_email_subject: 'Como foi sua experiência no Colégio Nexo?',
            template_email_body:
              'Olá {{familia}},\n\nMuito obrigado pela visita ontem! Gostaríamos de saber o que acharam e como podemos ajudá-los na decisão escolar.\n\nUm abraço caloroso!',
          },
          {
            trigger_key: 'student_birthday',
            title: 'Parabéns no Aniversário do Aluno',
            description: 'Mensagem carinhosa no dia do aniversário da criança.',
            enabled: true,
            channel: 'whatsapp',
            delay_rule: 'No dia do aniversário às 08:30',
            template_whatsapp:
              '🎂 Parabéns, {{nome_crianca}}! Que alegria celebrar mais um ano de vida!\n\nToda a comunidade escolar deseja um dia repleto de brincadeiras, amor e luz para você e sua família! 🎉🎈',
            template_email_subject: 'Feliz Aniversário, {{nome_crianca}}! 🎂🎉',
            template_email_body:
              'Querida família {{familia}},\n\nDesejamos muitas felicidades e saúde para {{nome_crianca}} neste dia especial!\n\nCom carinho,\nEquipe Escolar.',
          },
          {
            trigger_key: 'pending_document',
            title: 'Lembrete de Documentação Pendente',
            description: 'Lembrete a cada 7 dias para famílias com matrícula em andamento.',
            enabled: true,
            channel: 'email',
            delay_rule: 'A cada 7 dias com docs pendentes',
            template_whatsapp:
              'Olá, {{familia}}! Lembramos que faltam alguns documentos para finalizar a matrícula de {{nome_crianca}}. Pode nos enviar fotos legíveis aqui mesmo pelo WhatsApp ou pelo portal do aluno. Estamos quase lá!',
            template_email_subject: 'Documentos pendentes para a matrícula de {{nome_crianca}}',
            template_email_body:
              'Olá {{familia}},\n\nPara garantir a vaga de {{nome_crianca}}, ainda precisamos de: {{documentos_pendentes}}.\n\nPor favor, envie-os pelo link ou responda a este e-mail.',
          },
          {
            trigger_key: 'referral_thanks',
            title: 'Agradecimento por Indicação',
            description:
              'Agradece a família embaixadora assim que a família indicada conclui a matrícula.',
            enabled: true,
            channel: 'whatsapp',
            delay_rule: 'Imediato após matrícula concluída',
            template_whatsapp:
              'Que notícia maravilhosa, família {{familia}}! 💛\nA família {{familia_indicada}}, que vocês nos indicaram com tanto carinho, concluiu a matrícula hoje!\n\nMuito obrigado pela confiança em nossa escola. O carinho e a parceria de vocês fazem toda a diferença para nós! 🎓✨',
            template_email_subject: 'Sua indicação virou matrícula! Nosso muito obrigado 💛',
            template_email_body:
              'Querida família {{familia}},\n\nÉ com muita alegria que informamos que a família {{familia_indicada}} agora faz parte da nossa comunidade escolar graças à sua indicação!\n\nNosso muito obrigado pela confiança!',
          },
        ]

        for (let i = 0; i < triggers.length; i++) {
          const cfg = triggers[i]
          const rec = new Record(autoCol)
          rec.set('team', team.id)
          rec.set('trigger_key', cfg.trigger_key)
          rec.set('title', cfg.title)
          rec.set('description', cfg.description)
          rec.set('enabled', cfg.enabled)
          rec.set('channel', cfg.channel)
          rec.set('delay_rule', cfg.delay_rule)
          rec.set('template_whatsapp', cfg.template_whatsapp)
          rec.set('template_email_subject', cfg.template_email_subject)
          rec.set('template_email_body', cfg.template_email_body)
          app.save(rec)
        }
      }

      // 3. Seed some initial automation logs for demonstration
      const existingLogs = app.findRecordsByFilter(
        'automations_log',
        `team = '${team.id}'`,
        '',
        1,
        0,
      )
      if (existingLogs.length === 0) {
        const sampleLogs = [
          {
            trigger_key: 'visit_confirmation',
            recipient_name: 'Família Rocha',
            recipient_contact: '(11) 98765-4321',
            channel: 'whatsapp',
            status: 'enviado',
            message_preview:
              'Olá, família Rocha! 💛 Confirmamos com muita alegria a visita de vocês no dia 22/10 às 14:30.',
            sent_at: new Date(Date.now() - 3600 * 1000 * 24 * 2).toISOString(),
          },
          {
            trigger_key: 'post_visit',
            recipient_name: 'Família Albuquerque',
            recipient_contact: 'albuquerque@familia.com.br',
            channel: 'email',
            status: 'enviado',
            message_preview:
              'Como foi sua experiência no Colégio Nexo? Foi um prazer receber vocês ontem!',
            sent_at: new Date(Date.now() - 3600 * 1000 * 18).toISOString(),
          },
          {
            trigger_key: 'student_birthday',
            recipient_name: 'Mariana Lima (Mãe do Lucas)',
            recipient_contact: '(11) 99123-8877',
            channel: 'whatsapp',
            status: 'enviado',
            message_preview:
              '🎂 Parabéns, Lucas! Toda a comunidade escolar deseja um dia repleto de brincadeiras!',
            sent_at: new Date(Date.now() - 3600 * 1000 * 4).toISOString(),
          },
          {
            trigger_key: 'referral_thanks',
            recipient_name: 'Família Santos',
            recipient_contact: '(11) 97654-3210',
            channel: 'whatsapp',
            status: 'enviado',
            message_preview:
              'A família Martins que vocês nos indicaram concluiu a matrícula hoje! Muito obrigado pela confiança 💛',
            sent_at: new Date(Date.now() - 3600 * 1000 * 30).toISOString(),
          },
        ]

        for (let l = 0; l < sampleLogs.length; l++) {
          const slog = sampleLogs[l]
          const lrec = new Record(logCol)
          lrec.set('team', team.id)
          if (firstDeal) lrec.set('deal', firstDeal.id)
          lrec.set('trigger_key', slog.trigger_key)
          lrec.set('recipient_name', slog.recipient_name)
          lrec.set('recipient_contact', slog.recipient_contact)
          lrec.set('channel', slog.channel)
          lrec.set('status', slog.status)
          lrec.set('message_preview', slog.message_preview)
          lrec.set('sent_at', slog.sent_at)
          app.save(lrec)
        }
      }
    }
  },
  (app) => {
    // Revert seeds if necessary
  },
)
