// Interruptor e teto do envio automático de follow-up.
//
// POR QUE ISSO EXISTE
//
// O cron `automation_followups` passou a enviar mensagem de verdade para a
// família (era o item C4: ele avisava a equipe e não avisava a família).
// Só que o CRM tem ~2.500 negócios, muitos em etapa com `follow_up_after_days`
// ligado e sem atividade há semanas. Rodando sem freio, na primeira hora ele
// mandaria centenas de mensagens de WhatsApp para famílias reais — algumas que
// nunca pediram contato, outras de cadastro de teste.
//
// Três consequências ruins de uma vez: (1) a escola paga cada conversa na
// Meta; (2) família que não pediu contato recebe mensagem — problema de LGPD
// e de reputação do número, que pode ser bloqueado por spam; (3) uma vez
// enviado, não dá para desfazer.
//
// Por isso: o envio automático nasce DESLIGADO (`followup_auto_send = false`)
// e tem teto por execução (`followup_auto_limit = 20`). A escola liga quando
// quiser, e vê quantas famílias seriam alcançadas antes de ligar.

migrate(
  (app) => {
    const teams = app.findCollectionByNameOrId('teams')

    if (!teams.fields.getByName('followup_auto_send')) {
      teams.fields.add(new BoolField({ name: 'followup_auto_send', required: false }))
    }

    if (!teams.fields.getByName('followup_auto_limit')) {
      teams.fields.add(
        new NumberField({
          name: 'followup_auto_limit',
          required: false,
          onlyInt: true,
          min: 1,
          max: 200,
        }),
      )
    }

    app.save(teams)
    console.log('0043: teams ganhou followup_auto_send e followup_auto_limit')

    // Deixa explícito no banco: desligado, teto 20.
    try {
      const todos = app.findRecordsByFilter('teams', '', '', 200, 0)
      for (let i = 0; i < todos.length; i++) {
        const t = todos[i]
        t.set('followup_auto_send', false)
        if (!t.getInt('followup_auto_limit')) t.set('followup_auto_limit', 20)
        app.save(t)
      }
      console.log('0043: envio automático desligado em ' + todos.length + ' time(s)')
    } catch (errBackfill) {
      console.log('0043: backfill parcial: ' + errBackfill.message)
    }
  },
  (app) => {
    try {
      const teams = app.findCollectionByNameOrId('teams')
      if (teams.fields.getByName('followup_auto_send'))
        teams.fields.removeByName('followup_auto_send')
      if (teams.fields.getByName('followup_auto_limit'))
        teams.fields.removeByName('followup_auto_limit')
      app.save(teams)
    } catch (_) {}
  },
)
