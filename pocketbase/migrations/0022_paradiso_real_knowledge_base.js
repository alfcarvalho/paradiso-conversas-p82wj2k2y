/// <reference path="../pb_data/types.d.ts" />

// 0022 — Base de conhecimento REAL da Escola Paradiso + ajustes de qualidade do bot
//
// Substitui o conteúdo fictício semeado pelas migrations 0008/0020 (que descreviam
// um "Colégio Nexo Integrado" inexistente, com mensalidades de R$1.850 e Ensino Médio)
// por informações reais da Escola Paradiso.
//
// Fontes: site escolaparadiso.com.br (/sobre, /institucional, /contato) e
// o Simulador de Mensalidades Paradiso (projeto Skip 53152) para a tabela 2027.

migrate(
  (app) => {
    const PARADISO_TEAM = '3oa9s5vp8qv4wsu' // Escola Paradiso

    // ---------------------------------------------------------------------
    // 1. Remove as seções fictícias do "Colégio Nexo" (só o que é claramente fictício)
    // ---------------------------------------------------------------------
    try {
      const all = app.findRecordsByFilter(
        'knowledge_base',
        `team = '${PARADISO_TEAM}'`,
        'order',
        200,
        0,
      )
      for (let i = 0; i < all.length; i++) {
        const rec = all[i]
        const content = (rec.getString('content') || '') + ' ' + (rec.getString('title') || '')
        if (
          content.indexOf('Nexo') !== -1 ||
          content.indexOf('1.850,00') !== -1 ||
          content.indexOf('2.890,00') !== -1 ||
          content.indexOf('12.000m²') !== -1 ||
          content.indexOf('Rua das Palmeiras') !== -1
        ) {
          app.delete(rec)
        }
      }
    } catch (err) {
      console.log('0022: erro ao limpar base fictícia:', err.message)
    }

    // ---------------------------------------------------------------------
    // 2. Conteúdo real da escola
    // ---------------------------------------------------------------------
    const kbCol = app.findCollectionByNameOrId('knowledge_base')

    const sections = [
      {
        section: 'about_school',
        title: 'Sobre a Escola Paradiso',
        order: 1,
        content: `### Quem somos
A Escola Paradiso fica no Guará II, em Brasília, e atende da Educação Infantil (incluindo berçário) ao Ensino Fundamental.

Nossa missão é formar alunos autônomos, responsáveis e preparados para a vida, unindo excelência acadêmica e formação em valores cristãos.

### Metodologia: Educação Personalizada
Cada criança é vista como única, com seu próprio ritmo, interesses, talentos e formas de aprender. Na prática:
- **Plano de Aprendizagem Individualizado** — acompanhamento que considera ritmo, interesses e potencialidades de cada aluno.
- **Projetos e experiências ativas** — atividades que despertam curiosidade, criatividade e resolução de problemas.
- **Acompanhamento afetivo e pedagógico** — educadores observam de perto o desenvolvimento de cada criança.
- **Parceria com a família** — diálogo constante, com encontros de formação mensais para os pais.

### Diferenciais
- **Inglês diário** em parceria com a TBS (Thomas Bilíngue for Schools, da Casa Thomas Jefferson), com material estruturado e professores em formação contínua.
- **Identidade católica** — orações diárias, celebrações litúrgicas, missas e adorações, vividas no cotidiano e não só em momentos isolados.
- **Psicomotricidade** — trabalho específico de corpo e movimento, em sala própria.
- **Programa de virtudes** — formação de caráter e valores.
- **Alimentação saudável** — refeições preparadas com cuidado, com opções de lanche e almoço.

### Estrutura
Entrada, salas de aula, varandas, refeitório, sala multiuso, parque, sala de psicomotricidade e quadra.`,
      },
      {
        section: 'practical_info',
        title: 'Endereço, Contato, Horários e Valores',
        order: 2,
        content: `### Endereço
Guará II QE 26 Conjunto A casa 1 — Guará, Brasília/DF, CEP 71060-011.

### Contato
- **WhatsApp:** (61) 9 9888-0026
- **E-mail:** contato@escolaparadiso.com.br
- **Site:** escolaparadiso.com.br

### Planos e mensalidades 2027
Os valores variam conforme a carga horária escolhida:
- **Regular (4h):** R$ 2.496,30 / mês
- **Estendido (6h):** R$ 2.896,30 / mês
- **Semi-integral (8h):** R$ 3.226,30 / mês
- **Integral (10h):** R$ 3.596,30 / mês

### Alimentação (valores para 5 dias/semana)
- 1 lanche: R$ 285,00
- 1 refeição: R$ 496,00
- 1 refeição + 1 lanche: R$ 757,00
- 1 refeição + 2 lanches: R$ 985,00
- 2 refeições: R$ 960,00
- 2 refeições + 1 lanche: R$ 1.200,00
- 2 refeições + 2 lanches: R$ 1.435,00

Para 3 dias/semana aplica-se 60% do valor e para 2 dias/semana, 40% — a secretaria calcula o valor exato.

### Descontos
- **Irmãos:** 10% de desconto para o segundo filho, acumulando a partir do terceiro.
- **Pontualidade:** 5% para pagamento em dia.
- **Anualidade:** 12% pagando até 30/09 e 10% após essa data.

ATENÇÃO PARA O ATENDIMENTO: fale dos valores como referência ("a partir de", "a mensalidade do plano Regular fica em torno de"). Se a família pedir desconto fora da tabela, bolsa ou condição especial, transfira para a secretaria — nunca prometa desconto.`,
      },
      {
        section: 'enrollment_process',
        title: 'Como funciona a matrícula e a visita',
        order: 3,
        content: `### Passo a passo
1. **Visita à escola** — a família conhece o espaço e a proposta pedagógica, com acompanhamento da coordenação.
2. **Conversa pedagógica** — para entender o momento e as necessidades da criança.
3. **Proposta e condições** — a secretaria apresenta o plano e as formas de pagamento.
4. **Documentação** — envio dos documentos.
5. **Contrato e efetivação** — conclusão da matrícula.

### Agendamento de visita
As visitas acontecem de segunda a sexta, em horário comercial. Basta combinar o melhor dia e horário aqui pelo WhatsApp — a secretaria confirma.

### Documentos necessários
- Certidão de nascimento e RG/CPF da criança
- RG e CPF dos pais ou responsáveis
- Comprovante de residência atualizado
- Carteira de vacinação atualizada
- Histórico escolar ou declaração de transferência (para Fundamental)
- 1 foto 3x4 recente`,
      },
      {
        section: 'faq',
        title: 'Perguntas frequentes',
        order: 4,
        content: `Perguntas frequentes da Escola Paradiso. As respostas detalhadas estão nos itens de P&R desta seção.`,
      },
      {
        section: 'handoff_rules',
        title: 'Quando transferir para um atendente',
        order: 5,
        content: `### Transfira para a secretaria quando:
1. A família pedir explicitamente para falar com uma pessoa.
2. Houver pedido de desconto, bolsa ou negociação fora da tabela.
3. Houver reclamação, frustração ou sentimento negativo.
4. A pergunta envolver caso clínico, laudo, inclusão ou situação específica da criança.
5. A família quiser tratar de rematrícula, documentos ou financeiro em detalhe.
6. Você não tiver a informação na base.

Ao transferir, avise a família com gentileza e diga que a secretaria responde em seguida.`,
      },
    ]

    for (let i = 0; i < sections.length; i++) {
      const s = sections[i]
      const existing = app.findRecordsByFilter(
        'knowledge_base',
        `team = '${PARADISO_TEAM}' && section = '${s.section}'`,
        '-updated',
        1,
        0,
      )
      let rec = null
      if (existing.length > 0) {
        rec = existing[0]
      } else {
        rec = new Record(kbCol)
        rec.set('team', PARADISO_TEAM)
        rec.set('section', s.section)
      }
      rec.set('title', s.title)
      rec.set('content', s.content)
      rec.set('order', s.order)
      app.save(rec)
    }

    // ---------------------------------------------------------------------
    // 3. P&R estruturadas (respostas exatas, sem passar pela IA)
    // ---------------------------------------------------------------------
    try {
      const faqSection = app.findRecordsByFilter(
        'knowledge_base',
        `team = '${PARADISO_TEAM}' && section = 'faq'`,
        '-updated',
        1,
        0,
      )
      const itemsCol = app.findCollectionByNameOrId('knowledge_base_items')

      if (faqSection.length > 0) {
        const kbId = faqSection[0].id

        // Limpa P&R antigas fictícias desta equipe
        const oldItems = app.findRecordsByFilter(
          'knowledge_base_items',
          `team = '${PARADISO_TEAM}' && knowledge_base = '${kbId}'`,
          'order',
          200,
          0,
        )
        for (let i = 0; i < oldItems.length; i++) {
          const it = oldItems[i]
          const q = (it.getString('question') || '') + ' ' + (it.getString('answer') || '')
          if (
            q.indexOf('Nexo') !== -1 ||
            q.indexOf('R$ 1.850') !== -1 ||
            q.indexOf('12.000m') !== -1 ||
            q.indexOf('março') !== -1
          ) {
            app.delete(it)
          }
        }

        const qas = [
          {
            question: 'Vocês têm berçário? A partir de qual idade?',
            answer:
              'Sim! Temos berçário na Educação Infantil. A partir de 1 ano a criança já pode entrar no Berçário. Me conta a idade do seu filho ou filha que eu confirmo a turma certa.',
          },
          {
            question: 'Quais séries a escola atende?',
            answer:
              'Atendemos da Educação Infantil — incluindo berçário — até o Ensino Fundamental. Me diz a idade da criança que eu te falo a turma correspondente.',
          },
          {
            question: 'Qual o horário de funcionamento?',
            answer:
              'Trabalhamos com quatro cargas horárias: Regular (4h), Estendido (6h), Semi-integral (8h) e Integral (10h). A família escolhe a que faz mais sentido para a rotina de vocês. Quer que eu te explique cada uma?',
          },
          {
            question: 'Quanto custa a mensalidade?',
            answer:
              'Os valores de 2027 partem de R$ 2.496,30 no plano Regular (4h) e chegam a R$ 3.596,30 no Integral (10h). O Estendido (6h) fica em R$ 2.896,30 e o Semi-integral (8h) em R$ 3.226,30. A alimentação é calculada à parte, conforme o plano escolhido. Quer que eu detalhe algum plano?',
          },
          {
            question: 'Quais as formas de pagamento?',
            answer:
              'Pode ser mensal, com 5% de desconto para pagamento em dia, ou por anualidade, com 12% de desconto pagando até 30 de setembro e 10% depois dessa data. A secretaria te explica as opções na visita.',
          },
          {
            question: 'Tem desconto para irmãos?',
            answer:
              'Temos sim: 10% de desconto para o segundo filho, acumulando a partir do terceiro. Quantos filhos você gostaria de matricular?',
          },
          {
            question: 'Como agendo uma visita?',
            answer:
              'É simples! Me diz o melhor dia e horário para você, de segunda a sexta, que eu já reservo com a secretaria. As visitas são acompanhadas pela coordenação, para você conhecer o espaço e a proposta pedagógica.',
          },
          {
            question: 'A escola tem inglês?',
            answer:
              'Tem inglês diário! A parceria é com a TBS — Thomas Bilíngue for Schools, da Casa Thomas Jefferson — com material estruturado e professores em formação contínua. As aulas acontecem todos os dias, dentro da rotina.',
          },
          {
            question: 'A escola é católica?',
            answer:
              'Sim, nossa identidade é cristã católica. Isso aparece no dia a dia: orações diárias, celebrações litúrgicas, missas e adorações, sempre com linguagem e preparo adequados à idade das crianças.',
          },
          {
            question: 'Vocês oferecem alimentação?',
            answer:
              'Oferecemos sim, com opções de lanche e refeição conforme a rotina da criança. Os planos vão de 1 lanche até 2 refeições e 2 lanches por dia, e você escolhe os dias da semana. Quer que eu passe os valores?',
          },
          {
            question: 'Onde fica a escola?',
            answer:
              'Estamos no Guará II — QE 26, Conjunto A, casa 1, Brasília/DF. Bem perto de Águas Claras, Taguatinga e Vicente Pires. Quer que eu te envie a localização?',
          },
          {
            question: 'Qual a data de corte para entrada na Educação Infantil?',
            answer:
              'A entrada segue a idade da criança na turma correspondente. Como cada caso tem uma data específica, a secretaria confirma a turma certa na visita. Me diz a data de nascimento que eu já adianto essa checagem.',
          },
          {
            question: 'Como funciona o período de adaptação?',
            answer:
              'A adaptação é gradual e respeita o tempo de cada criança, com a presença da família nos primeiros dias quando necessário. Nossa equipe acompanha de perto para que a criança se sinta segura.',
          },
          {
            question: 'A escola tem psicomotricidade?',
            answer:
              'Tem sim, e em sala própria. A psicomotricidade trabalha corpo, movimento e coordenação, apoiando o desenvolvimento integral da criança.',
          },
        ]

        for (let i = 0; i < qas.length; i++) {
          const qa = qas[i]
          // Evita duplicar se já existe a mesma pergunta
          const dup = app.findRecordsByFilter(
            'knowledge_base_items',
            `team = '${PARADISO_TEAM}' && knowledge_base = '${kbId}' && question = '${qa.question.replace(/'/g, "\\'")}'`,
            '',
            1,
            0,
          )
          if (dup.length > 0) continue

          const item = new Record(itemsCol)
          item.set('team', PARADISO_TEAM)
          item.set('knowledge_base', kbId)
          item.set('item_type', 'qa')
          item.set('question', qa.question)
          item.set('answer', qa.answer)
          item.set('order', i + 1)
          app.save(item)
        }
      }
    } catch (err) {
      console.log('0022: erro ao criar P&R:', err.message)
    }

    // ---------------------------------------------------------------------
    // 4. Agente configurado para a Paradiso
    // ---------------------------------------------------------------------
    try {
      const agents = app.findRecordsByFilter(
        'ai_agents',
        `team = '${PARADISO_TEAM}'`,
        '-is_default,-created',
        1,
        0,
      )

      const purpose = `Você é a atendente virtual da Escola Paradiso, no WhatsApp. Fala como uma pessoa da secretaria: gentil, calorosa e direta, de você, com no máximo um emoji por mensagem.

COMO RESPONDER
- Respostas curtas: no máximo 4 linhas. É WhatsApp, não e-mail.
- Uma pergunta por vez, sempre a próxima mais útil para avançar o atendimento (nome e idade da criança, série, melhor dia para visitar).
- Use linguagem simples e acolhedora, de escola de bairro que trata bem as famílias.
- Nunca invente informação. Se não estiver na base, diga que vai confirmar com a secretaria e transfira.
- Nunca prometa desconto, bolsa ou vaga. Condições especiais são sempre com a secretaria.
- Não use markdown com asteriscos duplos nem listas com hífen; no WhatsApp use *negrito* simples e o marcador • quando precisar listar.

O QUE VOCÊ QUER QUE ACONTEÇA
Levar a família a agendar uma visita à escola. É esse o objetivo de cada conversa. Assim que souber o nome e a idade da criança, convide para visitar e sugira dois horários concretos.

QUANDO TRANSFERIR PARA A SECRETARIA
Quando a família pedir para falar com uma pessoa, reclamar, pedir desconto fora da tabela, tratar de caso específico da criança ou perguntar algo que você não tem na base. Avise com gentileza que a secretaria segue o atendimento e transfira.`

      const fallback =
        'Desculpe, não consegui te responder direito agora. Já pedi para a secretaria da Escola Paradiso continuar esse atendimento com você 💛'

      if (agents.length > 0) {
        const ag = agents[0]
        ag.set('name', 'Paradiso · Secretaria')
        ag.set('purpose_instructions', purpose)
        ag.set('fallback_message', fallback)
        ag.set('is_active', true)
        ag.set('is_default', true)
        ag.set('skills_config', [
          'no_context',
          'human_request',
          'negative_sentiment',
          'conversation_end',
          'system_error',
        ])

        const kbs = app.findRecordsByFilter(
          'knowledge_base',
          `team = '${PARADISO_TEAM}'`,
          'order',
          50,
          0,
        )
        ag.set(
          'knowledge_base_ids',
          kbs.map((k) => k.id),
        )
        app.save(ag)
      }
    } catch (err) {
      console.log('0022: erro ao ajustar agente:', err.message)
    }

    // ---------------------------------------------------------------------
    // 5. Campos de controle no deal (tempo de primeira resposta + telefone indexado)
    // ---------------------------------------------------------------------
    try {
      const dealsCol = app.findCollectionByNameOrId('deals')
      const hasFirst = dealsCol.fields.getByName('first_response_at')
      if (!hasFirst) {
        dealsCol.fields.add(new Field({ name: 'first_response_at', type: 'date' }))
      }
      const hasInbound = dealsCol.fields.getByName('last_inbound_at')
      if (!hasInbound) {
        dealsCol.fields.add(new Field({ name: 'last_inbound_at', type: 'date' }))
      }
      const hasLoss = dealsCol.fields.getByName('loss_reason')
      if (!hasLoss) {
        dealsCol.fields.add(
          new Field({
            name: 'loss_reason',
            type: 'select',
            maxSelect: 1,
            values: [
              'preco',
              'distancia',
              'concorrencia',
              'sem_vaga',
              'nao_retornou',
              'mudou_de_ideia',
              'outro',
            ],
          }),
        )
      }
      app.save(dealsCol)

      // Índice de busca por telefone (não único: base atual pode ter duplicatas)
      const idxName = 'idx_deals_contact_phone'
      const existingIdx = dealsCol.indexes || []
      const hasIdx = existingIdx.some((i) => i.indexOf(idxName) !== -1)
      if (!hasIdx) {
        dealsCol.indexes = existingIdx.concat([
          'CREATE INDEX `' + idxName + '` ON `deals` (contact_phone)',
        ])
        app.save(dealsCol)
      }
    } catch (err) {
      console.log('0022: erro ao ajustar campos de deal:', err.message)
    }
  },
  (app) => {
    // Sem reversão destrutiva: os dados reais devem permanecer.
  },
)
