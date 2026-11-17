// TESTE TEMPORÁRIO — roda a seleção e o envio real de teste.
// Exige a chave interna do servidor. NEUTRALIZAR depois.

routerAdd('POST', '/backend/v1/whatsapp/teste-final-n7q2', (e) => {
  try {
    let k = ''
    try {
      k = ($secrets.get('BOT_INTERNAL_KEY') || '').trim()
    } catch (_) {}
    if (!k) k = ($os.getenv('BOT_INTERNAL_KEY') || '').trim()
    if (!k) return e.json(200, { ok: false, erro: 'BOT_INTERNAL_KEY ausente' })

    const corpo = e.requestInfo().body || {}
    const teamId = '3oa9s5vp8qv4wsu'
    const base = $os.getenv('PB_INSTANCE_URL') || $os.getenv('SITE_URL') || ''

    const chamar = (rota, payload) =>
      $http.send({
        url: base + rota,
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-internal-key': k },
        body: JSON.stringify(Object.assign({ team_id: teamId }, payload)),
        timeout: 90,
      })

    // 1) Seleção sem filtro
    const r1 = chamar('/backend/v1/whatsapp/contatos-elegiveis', {}).json || {}

    // 2) Templates aprovados
    const tpls = []
    try {
      const ts = $app.findRecordsByFilter('message_templates', 'team = {:t}', '-created', 30, 0, {
        t: teamId,
      })
      for (let i = 0; i < ts.length; i++) {
        tpls.push({
          id: ts[i].id,
          name: ts[i].getString('name'),
          meta: ts[i].getString('meta_template_name'),
          status: ts[i].getString('status'),
          lang: ts[i].getString('language'),
          vars: ((ts[i].getString('body') || '').match(/\{\{\d+\}\}/g) || []).length,
          header: ts[i].getString('header_type'),
        })
      }
    } catch (errT) {
      tpls.push({ erro: errT.message })
    }

    // 3) Envio real de teste para o número do Alfredo, pelo template
    let envio = null
    const destino = ('' + (corpo.destino || '5561999288607')).replace(/\D/g, '')
    // Escolha do template: por id, por nome, ou o primeiro aprovado.
    let escolhido = tpls.filter((t) => t.status === 'approved' && t.id)[0]
    if (corpo.template_id) {
      const alvo = tpls.filter((t) => t.id === corpo.template_id)[0]
      if (alvo) escolhido = alvo
    } else if (corpo.template_nome) {
      const alvo = tpls.filter((t) => (t.name || '').indexOf(corpo.template_nome) !== -1)[0]
      if (alvo) escolhido = alvo
    }
    if (corpo.enviar === true && escolhido) {
      const vals = []
      for (let v = 0; v < (escolhido.vars || 0); v++) vals.push('{primeiro_nome}')
      const r2 = chamar('/backend/v1/whatsapp/nova-conversa', {
        mensagem: '',
        template_id: escolhido.id,
        template_values: vals,
        teste_phone: destino,
      })
      envio = r2.json || { status: r2.statusCode }
    }

    // Conferência: o que ficou gravado na conversa do número de teste.
    // Serve para provar a correção da bolha duplicada.
    let conversaTeste = null
    try {
      const convs = $app.findRecordsByFilter(
        'whatsapp_conversations',
        'team = {:t}',
        '-updated',
        5,
        0,
        { t: teamId },
      )
      for (let i = 0; i < convs.length; i++) {
        const c = convs[i]
        const tel = (c.getString('phone_number') || '').replace(/\D/g, '')
        if (tel.slice(-9) !== destino.slice(-9)) continue
        let hist = []
        try {
          const raw = c.get('messages_history')
          if (raw)
            hist = typeof raw === 'string' ? JSON.parse(raw) : JSON.parse(JSON.stringify(raw))
        } catch (_) {}
        if (!Array.isArray(hist)) hist = []
        const textos = hist.map((h) => ('' + ((h || {}).text || '')).slice(0, 30))
        conversaTeste = {
          id: c.id,
          status: c.getString('status'),
          total_mensagens: hist.length,
          textos: textos,
          // Quantas vezes o MESMO texto aparece: 1 = sem duplicata.
          repetidos: textos.reduce((acc, t) => {
            if (!t) return acc
            acc[t] = (acc[t] || 0) + 1
            return acc
          }, {}),
        }
        break
      }
    } catch (errC) {
      conversaTeste = { erro: errC.message }
    }

    // Formato CRU do histórico da conversa da Letticia: para saber por que as
    // bolhas aparecem vazias, com só o tique.
    let formatoCru = null
    try {
      const cs = $app.findRecordsByFilter(
        'whatsapp_conversations',
        'team = {:t}',
        '-updated',
        60,
        0,
        {
          t: teamId,
        },
      )
      for (let i = 0; i < cs.length; i++) {
        if (('' + (cs[i].getString('family_name') || '')).toLowerCase().indexOf('letticia') === -1)
          continue
        const raw = cs[i].get('messages_history')
        let tipo = typeof raw
        let primeiros = null
        let hist = null
        try {
          hist = typeof raw === 'string' ? JSON.parse(raw) : JSON.parse(JSON.stringify(raw || []))
        } catch (_) {}
        if (Array.isArray(hist)) {
          primeiros = hist.slice(0, 3).map((m) => ({
            chaves: Object.keys(m || {}),
            bruto: JSON.stringify(m).slice(0, 220),
          }))
        }
        formatoCru = {
          tipo_do_campo: tipo,
          eh_array: Array.isArray(hist),
          quantidade: Array.isArray(hist) ? hist.length : -1,
          primeiros: primeiros,
          // amostra do último também: pode ter formato diferente do primeiro
          ultimo:
            Array.isArray(hist) && hist.length > 0
              ? JSON.stringify(hist[hist.length - 1]).slice(0, 220)
              : '',
        }
        break
      }
    } catch (errF) {
      formatoCru = { erro: errF.message }
    }

    // Varredura: conversas com bolha vazia ou texto repetido (o "monte de tique").
    const sujas = []
    try {
      const todas = $app.findRecordsByFilter(
        'whatsapp_conversations',
        'team = {:t}',
        '-updated',
        60,
        0,
        { t: teamId },
      )
      for (let i = 0; i < todas.length; i++) {
        const c = todas[i]
        let h = []
        try {
          const raw = c.get('messages_history')
          if (raw) h = typeof raw === 'string' ? JSON.parse(raw) : JSON.parse(JSON.stringify(raw))
        } catch (_) {}
        if (!Array.isArray(h)) h = []
        let vazias = 0
        const cont = {}
        for (let j = 0; j < h.length; j++) {
          const t = ('' + ((h[j] || {}).text || '')).trim()
          if (!t) {
            vazias++
            continue
          }
          cont[t] = (cont[t] || 0) + 1
        }
        let repetidas = 0
        const chaves = Object.keys(cont)
        for (let j = 0; j < chaves.length; j++)
          if (cont[chaves[j]] > 1) repetidas += cont[chaves[j]] - 1
        if (vazias > 0 || repetidas > 0) {
          sujas.push({
            nome: c.getString('family_name') || '',
            telefone: '****' + (c.getString('phone_number') || '').slice(-4),
            msgs: h.length,
            bolhas_vazias: vazias,
            repeticoes: repetidas,
          })
        }
      }
    } catch (errS) {
      sujas.push({ erro: errS.message })
    }

    return e.json(200, {
      formato_historico: formatoCru,
      conversas_com_bolha_ruim: sujas.slice(0, 12),
      conversa_teste: conversaTeste,
      selecao: {
        total: r1.total,
        fontes: r1.fontes,
        erro: r1.error || '',
        amostra: (r1.amostra || []).slice(0, 6),
      },
      templates: tpls,
      template_usado: escolhido ? escolhido.name : 'nenhum aprovado',
      destino_teste: '****' + destino.slice(-4),
      envio: envio,
    })
  } catch (err) {
    return e.json(200, { ok: false, erro: err.message })
  }
})
