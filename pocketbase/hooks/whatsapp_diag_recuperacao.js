// DIAGNÓSTICO — mensagens recuperadas da fila da Meta + inventário de leads
// de teste para limpeza.
//
// PÚBLICA DE PROPÓSITO (mesmo padrão de /whatsapp/diagnostico-caixa): não
// devolve conteúdo de mensagem, nome de família completa nem telefone inteiro
// — só contagens, datas e os 4 últimos dígitos. Serve para o Alfredo e para o
// suporte olharem o estado sem sessão de usuário.

routerAdd('GET', '/backend/v1/whatsapp/diag-recuperacao', (e) => {
  try {
    const teamId = '3oa9s5vp8qv4wsu'
    const agora = new Date()

    // ------------------------------------------------------------------
    // 1. CHEGADA POR DIA
    //
    // Se a fila da Meta está descendo, aparecem mensagens com data de
    // criação recente mas `last_inbound_at` / timestamp original antigo.
    // Aqui contamos conversas e mensagens recebidas por dia nos últimos 10.
    // ------------------------------------------------------------------
    const chegadaPorDia = {}
    let totalConversas = 0
    let comDeal = 0

    try {
      const convs = $app.findRecordsByFilter(
        'whatsapp_conversations',
        'team = {:t}',
        '-last_message_at',
        2000,
        0,
        { t: teamId },
      )
      totalConversas = convs.length

      for (let i = 0; i < convs.length; i++) {
        const c = convs[i]
        if (c.getString('deal')) comDeal++

        // Histórico: quantas mensagens da FAMÍLIA existem e em que dia
        // entraram (timestamp original, não o da gravação).
        let hist = []
        try {
          const raw = c.get('messages_history')
          if (raw) hist = typeof raw === 'string' ? JSON.parse(raw) : raw
        } catch (_) {}
        if (!Array.isArray(hist)) hist = []

        for (let h = 0; h < hist.length; h++) {
          const m = hist[h]
          if (!m || typeof m !== 'object') continue
          if (m.sender !== 'family') continue
          const ts = '' + (m.timestamp || '')
          const dia = ts.substring(0, 10)
          if (!dia || dia.length !== 10) continue
          if (!chegadaPorDia[dia]) chegadaPorDia[dia] = { recebidas: 0, conversas: 0 }
          chegadaPorDia[dia].recebidas++
        }
      }
    } catch (errC) {
      chegadaPorDia._erro = errC.message
    }

    // ------------------------------------------------------------------
    // 2. MENSAGENS RECUPERADAS DA FILA
    //
    // A Meta reenvia webhook que falhou por até 7 dias. Reconhecemos o
    // reenvio pelo carimbo `msg.timestamp` antigo em relação à gravação.
    // O webhook loga "mensagem antiga (Nh)" — contamos esses no log não é
    // possível por hook, então olhamos o que ficou registrado no CRM:
    // conversas cuja `last_inbound_at` é anterior à criação do registro.
    // ------------------------------------------------------------------
    const reenvios = []
    try {
      const convs2 = $app.findRecordsByFilter(
        'whatsapp_conversations',
        'team = {:t} && last_inbound_at != ""',
        '-last_inbound_at',
        30,
        0,
        { t: teamId },
      )
      for (let i = 0; i < convs2.length; i++) {
        const c = convs2[i]
        const li = c.getString('last_inbound_at')
        const cr = c.getString('created')
        if (!li || !cr) continue
        const msLi = new Date(String(li).replace(' ', 'T')).getTime()
        const msCr = new Date(String(cr).replace(' ', 'T')).getTime()
        if (isNaN(msLi) || isNaN(msCr)) continue
        reenvios.push({
          telefone: '****' + (c.getString('phone_number') || '').slice(-4),
          status: c.getString('status'),
          ultima_entrada: li,
          conversa_criada: cr,
          // negativo = a mensagem foi enviada ANTES da conversa existir:
          // sintoma de reenvio tardio da fila.
          horas_de_atraso: Math.round(((msCr - msLi) / 3600000) * 10) / 10,
        })
      }
    } catch (errR) {
      reenvios.push({ erro: errR.message })
    }

    // ------------------------------------------------------------------
    // 3. INVENTÁRIO DE LEADS DE TESTE (não apaga nada)
    //
    // Critérios: marca [DEMO]/[TESTE] no título ou nas notas, telefone das
    // sementes das migrations (final 0001/0002/0003/0099), e números
    // sequenciais óbvios.
    // ------------------------------------------------------------------
    const teste = { total: 0, por_criterio: {}, amostra: [] }
    const idsTeste = []

    try {
      const deals = $app.findRecordsByFilter('deals', 'team = {:t}', '-created', 5000, 0, {
        t: teamId,
      })
      for (let i = 0; i < deals.length; i++) {
        const d = deals[i]
        const titulo = (d.getString('title') || '').toUpperCase()
        const notas = (d.getString('notes') || '').toUpperCase()
        const nome = (d.getString('contact_name') || '').toUpperCase()
        const fone = (d.getString('contact_phone') || '').replace(/\D/g, '')

        let criterio = ''
        if (titulo.indexOf('[DEMO]') !== -1 || notas.indexOf('[DEMO]') !== -1)
          criterio = 'marca_demo'
        else if (titulo.indexOf('[TESTE]') !== -1 || notas.indexOf('[TESTE]') !== -1)
          criterio = 'marca_teste'
        else if (notas.indexOf('TESTE AUTOMATIZADO') !== -1) criterio = 'teste_automatizado'
        else if (/0001$|0002$|0003$|0099$/.test(fone)) criterio = 'telefone_semente'
        else if (titulo.indexOf('DEMO') === 0 || nome.indexOf('TESTE') === 0)
          criterio = 'prefixo_demo'

        if (!criterio) continue
        if (!teste.por_criterio[criterio]) teste.por_criterio[criterio] = 0
        teste.por_criterio[criterio]++
        idsTeste.push(d.id)
        if (teste.amostra.length < 12) {
          teste.amostra.push({
            id: d.id,
            titulo: (d.getString('title') || '').slice(0, 30),
            telefone: '****' + fone.slice(-4),
            criterio: criterio,
            criado: d.getString('created').substring(0, 10),
          })
        }
      }
      teste.total = idsTeste.length
    } catch (errT) {
      teste.erro = errT.message
    }

    // Conversas de teste (mesmos telefones de semente)
    let convsTeste = 0
    try {
      const cs = $app.findRecordsByFilter(
        'whatsapp_conversations',
        'team = {:t}',
        '-created',
        2000,
        0,
        {
          t: teamId,
        },
      )
      for (let i = 0; i < cs.length; i++) {
        const f = (cs[i].getString('phone_number') || '').replace(/\D/g, '')
        if (/0001$|0002$|0003$|0099$/.test(f)) convsTeste++
      }
    } catch (_) {}

    return e.json(200, {
      agora: agora.toISOString(),
      conversas: { total: totalConversas, com_negocio_vinculado: comDeal },
      chegada_por_dia: chegadaPorDia,
      possiveis_reenvios_da_fila: reenvios,
      leads_de_teste: teste,
      conversas_de_teste: convsTeste,
      ids_leads_de_teste: idsTeste.length <= 400 ? idsTeste : idsTeste.slice(0, 400),
    })
  } catch (err) {
    return e.json(200, { ok: false, erro: err.message })
  }
})
