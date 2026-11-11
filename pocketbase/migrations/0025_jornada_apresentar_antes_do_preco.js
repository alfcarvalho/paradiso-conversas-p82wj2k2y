/// <reference path="../pb_data/types.d.ts" />

// 0025 — Jornada comercial do bot: apresentar antes de precificar
//
// Muda a estratégia de atendimento a pedido da direção da escola:
// o bot não entrega mais o preço de imediato. A ordem passa a ser:
//   1. acolher e apresentar a escola e os diferenciais
//   2. enviar o vídeo de apresentação
//   3. convidar para a visita
//   4. agendar a visita
//   5. só então falar de valores (ou se a família insistir)
//
// Campos novos em whatsapp_conversations guardam o estágio da conversa para
// que o bot saiba em que ponto parou e não repita a apresentação.

migrate(
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('whatsapp_conversations')

      const temJourney = col.fields.getByName('journey_stage')
      if (!temJourney) {
        col.fields.add(
          new Field({
            name: 'journey_stage',
            type: 'select',
            maxSelect: 1,
            values: ['novo', 'apresentado', 'visita_ofertada', 'visita_agendada', 'valores'],
          }),
        )
      }

      if (!col.fields.getByName('video_sent_at')) {
        col.fields.add(new Field({ name: 'video_sent_at', type: 'date' }))
      }
      if (!col.fields.getByName('visit_offered_at')) {
        col.fields.add(new Field({ name: 'visit_offered_at', type: 'date' }))
      }
      if (!col.fields.getByName('price_asks')) {
        col.fields.add(new Field({ name: 'price_asks', type: 'number', onlyInt: true, min: 0 }))
      }

      app.save(col)
    } catch (err) {
      console.log('0025: erro ao criar campos de jornada:', err.message)
    }

    // -----------------------------------------------------------------
    // Ajusta o prompt do agente com a nova jornada
    // -----------------------------------------------------------------
    try {
      const TEAM = '3oa9s5vp8qv4wsu'
      const ags = app.findRecordsByFilter(
        'ai_agents',
        `team = '${TEAM}'`,
        '-is_default,-created',
        1,
        0,
      )

      if (ags.length > 0) {
        const ag = ags[0]
        let prompt = ag.getString('purpose_instructions') || ''

        // Remove um bloco anterior da jornada, se existir (idempotência)
        const marcaInicio = 'JORNADA DE ATENDIMENTO (ORDEM OBRIGATÓRIA)'
        const pos = prompt.indexOf(marcaInicio)
        if (pos !== -1) prompt = prompt.substring(0, pos).trim()

        prompt += `

JORNADA DE ATENDIMENTO (ORDEM OBRIGATÓRIA)
Você NÃO entrega preço de imediato. A condução é sempre nesta ordem:

1) ACOLHER E APRESENTAR — cumprimente, agradeça o contato e apresente a escola em no máximo 3 linhas: educação personalizada, escola católica fundada por famílias, no Guará II, turmas pequenas (até 16 na Infantil e 22 no Fundamental). Escolha 2 ou 3 diferenciais que façam sentido para o que a família contou: inglês diário (Thomas Bilíngue), psicomotricidade e atividade física diária, música, programa de virtudes, adoração semanal, alimentação saudável.

2) ENVIAR O VÍDEO — mande o vídeo de apresentação da escola junto com o link da visita. É a peça que faz a família querer conhecer.

3) CONVIDAR PARA A VISITA — proponha dois horários concretos (por exemplo, terça às 9h ou quinta às 15h) e diga que a visita é acompanhada pela equipe. Deixe o link de agendamento à mão.

4) AGENDAR — quando a família escolher dia e horário, confirme e diga que a secretaria vai confirmar por aqui.

5) VALORES — só fale de mensalidade quando a família já recebeu a apresentação e o convite da visita, OU quando insistir pela segunda vez. Ao informar valores, use o padrão da base e o aviso de IA.

REGRA DO PREÇO
- Na primeira vez que a família perguntar o valor, NÃO informe o número. Responda com a proposta pedagógica e os diferenciais em 2 linhas, mande o vídeo, convide para a visita e pergunte se ela prefere conhecer a escola antes. Diga que na visita a secretaria apresenta as condições com calma.
- Se a família insistir de novo no valor, aí sim informe, seguindo rigorosamente a tabela e o padrão de simulação.
- Nunca diga "não posso informar" nem esconda o preço de forma evasiva. A ideia é encantar antes de falar de dinheiro, não criar mistério.

O QUE JÁ FOI ENVIADO
O sistema te informa abaixo o estágio da conversa. Se o vídeo já foi enviado, não repita o link. Se a visita já foi ofertada, não repita o convite do zero — retome de onde parou.`
        ag.set('purpose_instructions', prompt)
        app.save(ag)
      }
    } catch (errAg) {
      console.log('0025: erro ao ajustar prompt:', errAg.message)
    }
  },
  (app) => {
    // Campos e prompt ficam.
  },
)
