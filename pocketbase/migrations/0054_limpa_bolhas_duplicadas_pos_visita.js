// Limpa a enxurrada de bolhas duplicadas que o cron de pós-visita criou
// ("monte de tique" no /whatsapp, 16/11/2026).
//
// RELATO: cada conversa aparecia com dezenas de bolhas idênticas —
// "Oi! Aqui é a secretaria da escola. Passando para saber se ficou alguma
// dúvida…" repetida dezenas de vezes (message_count chegou a 60) porque o
// cron reenviava a cada hora sem checar `followup_sent_at`.
//
// O QUE ESTA MIGRATION FAZ
//   1. Em cada conversa, remove do histórico as repetições da MESMA mensagem
//      do bot (mesmo texto + mesmo remetente), mantendo a primeira ocorrência.
//      Toques finais são preservados; a conversa não fica vazia.
//   2. Recalcula `message_count` = tamanho real do histórico.
//   3. Recalcula `last_message` / `last_message_at` a partir do histórico.
//   4. Marca em `deals` quem já recebeu a mensagem do cron (followup_sent_at
//      preenchido), para que a guarda nova do cron nunca reenvie para quem
//      já foi avisado.
//
// Idempotente: numa segunda execução não sobra duplicata nenhuma e nada muda.
// NÃO toca em `reengagement_sent_at` (reengajamento segue 1x por conversa) e
// não altera regras de encerramento do bot.

migrate(
  (app) => {
    const MSG_SECRETARIA = 'Oi! Aqui é a secretaria da escola.'
    let convsTocadas = 0
    let bolhasRemovidas = 0
    let dealsMarcados = 0

    const lerHistorico = (raw) => {
      try {
        if (!raw) return []
        const arr = typeof raw === 'string' ? JSON.parse(raw) : JSON.parse(JSON.stringify(raw))
        return Array.isArray(arr) ? arr : []
      } catch (_) {
        return []
      }
    }

    // --- 1 e 2 e 3. Deduplica o histórico de cada conversa ------------------
    try {
      const convs = app.findRecordsByFilter(
        'whatsapp_conversations',
        'message_count > 1',
        '',
        5000,
        0,
      )
      for (let i = 0; i < convs.length; i++) {
        const conv = convs[i]
        const hist = lerHistorico(conv.get('messages_history'))
        if (hist.length <= 1) continue

        // Guarda a PRIMEIRA ocorrência de cada (sender + texto).
        const vistos = {}
        const limpo = []
        for (let m = 0; m < hist.length; m++) {
          const msg = hist[m] || {}
          const texto = String(msg.text || '').trim()
          // Só deduplica a mensagem que causou o problema (a de saída da
          // secretaria); mensagens da família nunca são descartadas.
          if (
            msg.sender !== 'family' &&
            texto &&
            texto.indexOf(MSG_SECRETARIA) === 0 &&
            vistos[texto]
          ) {
            bolhasRemovidas++
            continue
          }
          if (texto) vistos[texto] = true
          limpo.push(msg)
        }

        if (limpo.length === hist.length) continue // nada a mudar nesta conversa

        let last = ''
        let lastAt = ''
        for (let m = limpo.length - 1; m >= 0; m--) {
          if (String((limpo[m] || {}).text || '').trim()) {
            last = String(limpo[m].text)
            lastAt = String(limpo[m].timestamp || '')
            break
          }
        }
        conv.set('messages_history', JSON.stringify(limpo))
        conv.set('message_count', limpo.length)
        if (last) conv.set('last_message', last)
        if (lastAt) conv.set('last_message_at', lastAt)
        app.save(conv)
        convsTocadas++
      }
    } catch (errConv) {
      console.log('0054: erro ao deduplicar conversas: ' + errConv.message)
    }

    // --- 4. Marca em deals quem já recebeu a mensagem do cron ---------------
    try {
      // Deal com a marca já gravada: nada a fazer.
      const comMarca = app.findRecordsByFilter('deals', "followup_sent_at != ''", '', 5000, 0)
      const marcados = {}
      for (let i = 0; i < comMarca.length; i++) marcados[comMarca[i].id] = true

      const logs = app.findRecordsByFilter(
        'automations_log',
        "trigger_key = 'post_visit' && status = 'enviado' && sent_at != ''",
        '-created',
        5000,
        0,
      )
      for (let i = 0; i < logs.length; i++) {
        const dealId = logs[i].getString('deal')
        if (!dealId || marcados[dealId]) continue
        try {
          const d = app.findRecordById('deals', dealId)
          if (d.getString('followup_sent_at')) {
            marcados[dealId] = true
            continue
          }
          d.set('followup_sent_at', logs[i].getString('sent_at'))
          d.set('post_visit_sent_at', logs[i].getString('sent_at'))
          d.set('post_visit_status', 'enviado')
          app.save(d)
          marcados[dealId] = true
          dealsMarcados++
        } catch (_) {}
      }
    } catch (errDeal) {
      console.log('0054: erro ao marcar deals já avisados: ' + errDeal.message)
    }

    console.log(
      '0054: ' +
        convsTocadas +
        ' conversa(s) deduplicada(s), ' +
        bolhasRemovidas +
        ' bolha(s) repetida(s) removida(s), ' +
        dealsMarcados +
        ' negócio(s) marcado(s) como já avisado(s)',
    )
  },
  (app) => {
    // Para trás: NADA. As bolhas duplicadas foram lixo criado por um bug —
    // recriá-las de propósito não faz sentido. A migration é idempotente:
    // rodar de novo não muda nada.
    console.log('0054: down — nada a desfazer (limpeza é permanente)')
  },
)
