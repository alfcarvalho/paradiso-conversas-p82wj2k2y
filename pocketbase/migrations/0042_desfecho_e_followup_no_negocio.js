// Follow-up enviado, desfecho do negócio e etapas de ganho/perda.
//
// Três correções de modelagem, todas descobertas no diagnóstico e confirmadas
// em uso real.
//
// 1. `followup_sent_at` (deals) — o cron de follow-up não tinha como saber se
//    já procurou aquela família. Sem isso, ligar o envio real faria o cron
//    mandar a mesma mensagem todo dia para todo mundo. É o cadeado que impede
//    spam.
//
// 2. `outcome` (deals) — "Matrícula Concluída" e "Perdido" eram distinguíveis
//    APENAS pelo nome da etapa. Renomear uma etapa quebrava todo relatório
//    histórico, e etapa nova nascia sem desfecho. Um campo próprio separa a
//    REGRA (ganhou/perdeu) do RÓTULO que a escola escolhe na tela.
//
// 3. `outcome` nas etapas (pipeline_stages) — para a etapa declarar o que
//    significa: `won`, `lost` ou nada (etapa em andamento). É isso que permite
//    ao sistema fechar o negócio sozinho quando ele chega numa etapa final,
//    em vez de depender de alguém lembrar.

migrate(
  (app) => {
    const deals = app.findCollectionByNameOrId('deals')

    if (!deals.fields.getByName('followup_sent_at')) {
      deals.fields.add(new DateField({ name: 'followup_sent_at', required: false }))
    }

    if (!deals.fields.getByName('outcome')) {
      deals.fields.add(
        new SelectField({
          name: 'outcome',
          required: false,
          maxSelect: 1,
          values: ['em_andamento', 'ganho', 'perdido'],
        }),
      )
    }

    app.save(deals)
    console.log('0042: deals ganhou followup_sent_at e outcome')

    const stages = app.findCollectionByNameOrId('pipeline_stages')
    if (!stages.fields.getByName('outcome')) {
      stages.fields.add(
        new SelectField({
          name: 'outcome',
          required: false,
          maxSelect: 1,
          values: ['won', 'lost'],
        }),
      )
    }
    app.save(stages)
    console.log('0042: pipeline_stages ganhou outcome')

    // ------------------------------------------------------------------
    // Backfill: deduz o desfecho do que JÁ existe, sem inventar.
    //
    // Só age onde a resposta é segura: etapa fechada (is_closed = true) e
    // nome que diz claramente ganho ou perda. O resto fica `em_andamento`
    // — melhor um campo honesto e incompleto do que um número inventado.
    // ------------------------------------------------------------------
    const norm = (s) =>
      (s || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')

    try {
      const todasEtapas = app.findRecordsByFilter('pipeline_stages', '', '', 500, 0)
      const mapa = {}
      for (let i = 0; i < todasEtapas.length; i++) {
        const st = todasEtapas[i]
        const nome = norm(st.getString('name'))
        const fechada = st.getBool('is_closed')
        let out = ''
        if (fechada) {
          if (/perdid|cancelad|desist|sem interesse/.test(nome)) out = 'lost'
          else if (/matricul|ganho|conclu|fechad|assinad/.test(nome)) out = 'won'
        }
        if (out) {
          st.set('outcome', out)
          app.save(st)
        }
        mapa[st.id] = out
      }
      console.log('0042: ' + Object.keys(mapa).length + ' etapa(s) classificada(s)')

      // Negócios: aplica o desfecho da etapa onde ele é claro.
      const dealsTodos = app.findRecordsByFilter('deals', '', '', 5000, 0)
      let comOutcome = 0
      for (let i = 0; i < dealsTodos.length; i++) {
        const dl = dealsTodos[i]
        const etapaOut = mapa[dl.getString('stage')] || ''
        if (etapaOut === 'won') {
          dl.set('outcome', 'ganho')
          comOutcome++
        } else if (etapaOut === 'lost') {
          dl.set('outcome', 'perdido')
          comOutcome++
        } else if (!dl.getString('outcome')) {
          dl.set('outcome', 'em_andamento')
        }
        app.save(dl)
      }
      console.log('0042: ' + comOutcome + ' negócio(s) com desfecho definido')
    } catch (errBackfill) {
      console.log('0042: backfill parcial: ' + errBackfill.message)
    }
  },
  (app) => {
    try {
      const deals = app.findCollectionByNameOrId('deals')
      if (deals.fields.getByName('outcome')) deals.fields.removeByName('outcome')
      if (deals.fields.getByName('followup_sent_at')) deals.fields.removeByName('followup_sent_at')
      app.save(deals)
    } catch (_) {}
    try {
      const stages = app.findCollectionByNameOrId('pipeline_stages')
      if (stages.fields.getByName('outcome')) stages.fields.removeByName('outcome')
      app.save(stages)
    } catch (_) {}
  },
)
