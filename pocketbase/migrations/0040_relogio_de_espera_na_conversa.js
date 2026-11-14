// Relógio de espera no atendimento humano.
//
// O PROBLEMA (14/11): o Alfredo mandou mensagem e o bot não respondeu. O
// webhook recebeu, o motor devolveu 200 em 30 ms e ficou calado — porque a
// conversa estava em `human_takeover`. Não havia erro, não havia log, e NADA
// na tela dizia há quanto tempo aquela família esperava. A mensagem entrou e
// morreu ali.
//
// O que faltava: o momento em que a FAMÍLIA falou pela última vez.
// `last_message_at` não serve — ele muda também quando o bot ou o atendente
// responde, então não diz se a última palavra foi da família.
//
// Decisão do Alfredo (14/11): NÃO reativar o bot sozinho. Em vez disso, a
// conversa aparece marcada na lista com o tempo de espera, para a secretaria
// ver quem está parado. Este campo é o que alimenta esse aviso.

migrate(
  (app) => {
    const conv = app.findCollectionByNameOrId('whatsapp_conversations')

    if (!conv.fields.getByName('last_inbound_at')) {
      conv.fields.add(new DateField({ name: 'last_inbound_at', required: false }))
      app.save(conv)
      console.log('0040: whatsapp_conversations ganhou last_inbound_at')
    }

    // Backfill honesto: só onde dá para afirmar alguma coisa.
    //
    // Para conversa em atendimento humano, o melhor palpite é o último
    // `last_message_at` — mas ele pode ter sido escrito pelo próprio
    // atendente, o que faria a espera parecer menor do que é. Preferimos um
    // valor aproximado (que a tela mostra como aproximado) a um campo vazio
    // que esconde a conversa parada.
    try {
      const pendentes = app.findRecordsByFilter(
        'whatsapp_conversations',
        "status = 'human_takeover' && last_inbound_at = null && last_message_at != null",
        '',
        500,
        0,
      )
      for (let i = 0; i < pendentes.length; i++) {
        pendentes[i].set('last_inbound_at', pendentes[i].getString('last_message_at'))
        app.save(pendentes[i])
      }
      console.log('0040: backfill de espera em ' + pendentes.length + ' conversa(s) humana(s)')
    } catch (errBackfill) {
      console.log('0040: backfill parcial: ' + errBackfill.message)
    }
  },
  (app) => {
    try {
      const conv = app.findCollectionByNameOrId('whatsapp_conversations')
      if (conv.fields.getByName('last_inbound_at')) {
        conv.fields.removeByName('last_inbound_at')
        app.save(conv)
      }
    } catch (_) {}
  },
)
