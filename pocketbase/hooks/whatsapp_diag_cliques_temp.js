// DIAGNÓSTICO — clique no anúncio x conversa que chega. NEUTRALIZAR depois.
//
// Pergunta do Alfredo (18/11/2026): "muitos cliques nos anúncios, mas não
// chegaram conversas no CRM".
//
// O que mede:
//   1. Mensagens recebidas por NÚMERO da escola (fixo x celular), por dia.
//      Se o anúncio aponta para o fixo e o fixo não recebe nada, o clique não
//      está virando mensagem — ou está indo para outro lugar.
//   2. Quantas conversas nasceram por dia.
//   3. Quantas conversas ficaram sem resposta nossa (indício de falha do bot).
//   4. Respostas de fallback (quando a IA falha, o bot manda a mensagem padrão).
//
// Só lê. Telefone mascarado.

routerAdd('POST', '/backend/v1/whatsapp/diag-cliques-w5k2', (e) => {
  try {
    const teamId = '3oa9s5vp8qv4wsu'
    const FIXO = '1486911287828970'
    const CELULAR = '1521074787745979'

    const porNumero = {}
    const porDia = {}
    const semResposta = []
    let total = 0

    let convs = []
    try {
      convs = $app.findRecordsByFilter(
        'whatsapp_conversations',
        'team = {:t}',
        '-created',
        2000,
        0,
        {
          t: teamId,
        },
      )
    } catch (errC) {
      return e.json(200, { ok: false, erro: 'conversas: ' + errC.message })
    }

    for (let i = 0; i < convs.length; i++) {
      const c = convs[i]
      total++
      const pnid = c.getString('phone_number_id') || '(vazio)'
      const rotulo =
        pnid === FIXO
          ? 'FIXO 61 3199-9680 (anuncio)'
          : pnid === CELULAR
            ? 'CELULAR 61 9888-0026 (familia)'
            : pnid
      if (!porNumero[rotulo]) porNumero[rotulo] = 0
      porNumero[rotulo]++

      const dia = c.getString('created').substring(0, 10)
      if (!porDia[dia]) porDia[dia] = { conversas: 0 }
      porDia[dia].conversas++

      // Conversa sem nenhuma mensagem nossa = mensagem chegou e ninguém
      // respondeu. É o sintoma de "chegou mas não aparece".
      let hist = []
      try {
        const raw = c.get('messages_history')
        if (raw) hist = typeof raw === 'string' ? JSON.parse(raw) : raw
      } catch (_) {}
      if (!Array.isArray(hist)) hist = []
      let deFamilia = 0
      let nossas = 0
      for (let h = 0; h < hist.length; h++) {
        const m = hist[h]
        if (!m || typeof m !== 'object') continue
        if (m.sender === 'family') deFamilia++
        else nossas++
      }

      if (deFamilia > 0 && nossas === 0 && semResposta.length < 25) {
        semResposta.push({
          telefone: '****' + (c.getString('phone_number') || '').slice(-4),
          numero_que_recebeu: rotulo,
          status: c.getString('status'),
          criada: c.getString('created').substring(0, 16),
          mensagens_da_familia: deFamilia,
        })
      }
    }

    // Respostas de fallback no histórico = a IA falhou naquele momento.
    let fallbacks = 0
    for (let i = 0; i < convs.length; i++) {
      let hist = []
      try {
        const raw = convs[i].get('messages_history')
        if (raw) hist = typeof raw === 'string' ? JSON.parse(raw) : raw
      } catch (_) {}
      if (!Array.isArray(hist)) continue
      for (let h = 0; h < hist.length; h++) {
        const m = hist[h]
        if (
          m &&
          typeof m === 'object' &&
          ('' + (m.text || '')).indexOf('não consegui te responder') !== -1
        )
          fallbacks++
      }
    }

    // ------------------------------------------------------------------
    // CONVERSAS INVISÍVEIS NA TELA
    //
    // A lista de Conversas mostra só: status = human_takeover OU
    // message_count > 0. Conversa com message_count = 0 (histórico não gravado)
    // existe no banco e NÃO aparece para ninguém. Este bloco conta quantas
    // estão nessa situação — é a explicação mais provável para "chegou e eu
    // não vi".
    // ------------------------------------------------------------------
    const invisiveis = []
    let contagemZero = 0
    for (let i = 0; i < convs.length; i++) {
      const c = convs[i]
      const mc = c.getInt('message_count') || 0
      const status = c.getString('status')
      if (mc > 0 || status === 'human_takeover') continue
      contagemZero++
      if (invisiveis.length < 25) {
        invisiveis.push({
          telefone: '****' + (c.getString('phone_number') || '').slice(-4),
          numero: c.getString('phone_number_id') === FIXO ? 'fixo (anuncio)' : 'celular',
          status: status,
          message_count: mc,
          criada: c.getString('created').substring(0, 16),
          ultima_msg: (c.getString('last_message') || '').substring(0, 40),
        })
      }
    }

    // Conversas criadas HOJE com o detalhe que a tela usa.
    const hojeStr = new Date().toISOString().substring(0, 10)
    const hoje = []
    for (let i = 0; i < convs.length; i++) {
      const c = convs[i]
      if (c.getString('created').substring(0, 10) !== hojeStr) continue
      hoje.push({
        telefone: '****' + (c.getString('phone_number') || '').slice(-4),
        numero: c.getString('phone_number_id') === FIXO ? 'fixo' : 'celular',
        status: c.getString('status'),
        message_count: c.getInt('message_count') || 0,
        aparece_na_tela:
          c.getInt('message_count') > 0 || c.getString('status') === 'human_takeover',
        criada: c.getString('created').substring(11, 16),
      })
    }

    return e.json(200, {
      ok: true,
      hoje: hojeStr,
      conversas_de_hoje: hoje,
      conversas_invisiveis_na_tela: contagemZero,
      lista_invisiveis: invisiveis,
      conversas_total: total,
      por_numero_que_recebeu: porNumero,
      conversas_por_dia: porDia,
      conversas_com_mensagem_da_familia_sem_resposta: semResposta.length,
      lista_sem_resposta: semResposta,
      respostas_de_fallback_no_historico: fallbacks,
    })
  } catch (err) {
    return e.json(200, { ok: false, erro: err.message })
  }
})
