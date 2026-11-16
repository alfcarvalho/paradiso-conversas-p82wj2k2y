// Conserta o fluxo de conversas que morria após 1 resposta do bot.
//
// DIAGNÓSTICO COMPROVADO NOS DADOS (16/11):
//   1. Conversas com apenas 2 mensagens (família + 1 resposta do bot) eram
//      fechadas à mão com "Atendimento finalizado com sucesso" — ex.:
//      9b7p132wb5de7n6, 5h5y7pf4fr54lzg, pxxh41467o0r5q9. A regra nova é:
//      encerra só com despedida explícita da família ou 24h sem resposta.
//   2. O cron de follow-up não enviava NADA porque followup_auto_send estava
//      false em todos os times (a migration 0044 rodou antes do WhatsApp
//      estar configurado, então não achou nenhum time para ligar).
//   3. O reengajamento de 4h precisa de um campo para não repetir nunca:
//      `reengagement_sent_at` na conversa (1 reengajamento por conversa).
//   4. A atribuição de anúncio guarda também o parâmetro `ref` do anúncio
//      (wa.me / Click-to-WhatsApp): `ad_ref` na conversa e no negócio.
//
// Idempotente: campos só são criados se não existirem; a reabertura só
// alcança conversas ainda fechadas com a marca errada.

migrate(
  (app) => {
    // --- 1. Campos novos -------------------------------------------------
    const convs = app.findCollectionByNameOrId('whatsapp_conversations')
    if (!convs.fields.getByName('reengagement_sent_at')) {
      convs.fields.add(new DateField({ name: 'reengagement_sent_at' }))
      console.log('0053: whatsapp_conversations ganhou reengagement_sent_at')
    }
    if (!convs.fields.getByName('ad_ref')) {
      convs.fields.add(new TextField({ name: 'ad_ref' }))
      console.log('0053: whatsapp_conversations ganhou ad_ref')
    }
    app.save(convs)

    const dealsCol = app.findCollectionByNameOrId('deals')
    if (!dealsCol.fields.getByName('ad_ref')) {
      dealsCol.fields.add(new TextField({ name: 'ad_ref' }))
      console.log('0053: deals ganhou ad_ref')
    }
    app.save(dealsCol)

    // --- 2. Reabre conversas fechadas indevidamente -----------------------
    //
    // Critério (e não lista fixa de ids): conversa fechada com a marca do
    // botão "Encerrar" E com no máximo 3 mensagens — ou seja, o atendimento
    // nem tinha começado de verdade. As 3 do diagnóstico encaixam aqui.
    try {
      const fechadas = app.findRecordsByFilter(
        'whatsapp_conversations',
        "status = 'closed' && handoff_reason = 'Atendimento finalizado com sucesso' && message_count <= 3",
        '-created',
        500,
        0,
      )
      let reabertas = 0
      for (let i = 0; i < fechadas.length; i++) {
        fechadas[i].set('status', 'bot_active')
        fechadas[i].set('handoff_reason', '')
        app.save(fechadas[i])
        reabertas++
      }
      console.log('0053: ' + reabertas + ' conversa(s) reaberta(s) indevidamente fechada(s)')
    } catch (errReabre) {
      console.log('0053: erro ao reabrir conversas: ' + errReabre.message)
    }

    // --- 3. Liga o follow-up automático onde há WhatsApp configurado ------
    //
    // Mesma lógica da 0044, agora de fato executada no momento certo: times
    // de teste continuam desligados para não gastar crédito da Meta.
    try {
      const cfg = app.findRecordsByFilter('whatsapp_settings', "phone_number_id != ''", '', 50, 0)
      const timesComWhatsapp = []
      for (let i = 0; i < cfg.length; i++) {
        const tid = cfg[i].getString('team')
        if (tid && timesComWhatsapp.indexOf(tid) === -1) timesComWhatsapp.push(tid)
      }
      for (let i = 0; i < timesComWhatsapp.length; i++) {
        try {
          const team = app.findRecordById('teams', timesComWhatsapp[i])
          if (!team.getBool('followup_auto_send')) {
            team.set('followup_auto_send', true)
            if (!team.getInt('followup_auto_limit')) team.set('followup_auto_limit', 20)
            app.save(team)
            console.log(
              '0053: follow-up ligado no time ' +
                team.getString('name') +
                ' (teto ' +
                team.getInt('followup_auto_limit') +
                '/hora)',
            )
          }
        } catch (errTeam) {
          console.log(
            '0053: falha ao ligar follow-up no time ' +
              timesComWhatsapp[i] +
              ': ' +
              errTeam.message,
          )
        }
      }
    } catch (errCfg) {
      console.log('0053: não foi possível ler whatsapp_settings: ' + errCfg.message)
    }
  },
  (app) => {
    // Para trás: remove só os campos criados aqui. Conversas reabertas e o
    // interruptor ligado ficam como estão (voltar a fechar apagaria trabalho).
    try {
      const convs = app.findCollectionByNameOrId('whatsapp_conversations')
      if (convs.fields.getByName('reengagement_sent_at'))
        convs.fields.removeByName('reengagement_sent_at')
      if (convs.fields.getByName('ad_ref')) convs.fields.removeByName('ad_ref')
      app.save(convs)
    } catch (_) {}
    try {
      const dealsCol = app.findCollectionByNameOrId('deals')
      if (dealsCol.fields.getByName('ad_ref')) dealsCol.fields.removeByName('ad_ref')
      app.save(dealsCol)
    } catch (_) {}
  },
)
