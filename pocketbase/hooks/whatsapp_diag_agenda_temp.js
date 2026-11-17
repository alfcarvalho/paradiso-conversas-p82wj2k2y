// DIAGNÓSTICO TEMPORÁRIO — leitura apenas, exige a chave interna.
// Mostra as visitas agendadas e as últimas mensagens da conversa do Alfredo,
// para saber por onde ele pediu o cancelamento e o que ficou preso na agenda.
// NEUTRALIZAR depois (sobrescrever com comentário, sem routerAdd).

routerAdd('POST', '/backend/v1/whatsapp/diag-agenda-n7q2', (e) => {
  try {
    let k = ''
    try {
      k = ($secrets.get('BOT_INTERNAL_KEY') || '').trim()
    } catch (_) {}
    if (!k) k = ($os.getenv('BOT_INTERNAL_KEY') || '').trim()
    const cab = e.requestInfo().headers || {}
    if ('' + (cab['x_internal_key'] || cab['x-internal-key'] || '') !== k || !k) {
      return e.unauthorizedError('Não autorizado')
    }

    const teamId = '3oa9s5vp8qv4wsu'
    const corpo = e.requestInfo().body || {}

    // 1) Visitas agendadas (o que está ocupando a agenda)
    const visitas = []
    try {
      const ds = $app.findRecordsByFilter(
        'deals',
        'team = {:t} && visit_date != ""',
        'visit_date',
        100,
        0,
        { t: teamId },
      )
      for (let i = 0; i < ds.length; i++) {
        const d = ds[i]
        visitas.push({
          deal_id: d.id,
          titulo: (d.getString('title') || '').slice(0, 40),
          contato: d.getString('contact_name') || '',
          telefone: '****' + (d.getString('contact_phone') || '').slice(-4),
          visit_date: d.getString('visit_date'),
          etapa: d.getString('stage'),
          notas_tem_cancelamento:
            (d.getString('notes') || '').toLowerCase().indexOf('cancel') !== -1,
        })
      }
    } catch (errV) {
      visitas.push({ erro: errV.message })
    }

    // 2) Conversa do número informado: últimas mensagens
    const alvo = ('' + (corpo.telefone || '5561999288607')).replace(/\D/g, '')
    const chave = alvo.length > 9 ? alvo.slice(-9) : alvo
    let conversa = null
    try {
      const cs = $app.findRecordsByFilter(
        'whatsapp_conversations',
        'team = {:t}',
        '-updated',
        200,
        0,
        {
          t: teamId,
        },
      )
      for (let i = 0; i < cs.length; i++) {
        const c = cs[i]
        const tel = (c.getString('phone_number') || '').replace(/\D/g, '')
        if ((tel.length > 9 ? tel.slice(-9) : tel) !== chave) continue

        let hist = []
        try {
          const raw = c.get('messages_history')
          if (raw)
            hist = typeof raw === 'string' ? JSON.parse(raw) : JSON.parse(JSON.stringify(raw))
        } catch (_) {}
        if (!Array.isArray(hist)) hist = []
        conversa = {
          id: c.id,
          nome: c.getString('family_name') || '',
          status: c.getString('status'),
          total: hist.length,
          mensagens: hist.slice(-10).map((m) => ({
            de: (m || {}).sender,
            texto: ('' + ((m || {}).text || '')).slice(0, 160),
          })),
        }
        break
      }
    } catch (errC) {
      conversa = { erro: errC.message }
    }

    // 3) TODOS os negócios do telefone: com e sem visita, para ver se o
    //    cancelamento limpou o registro certo (ou outro com o mesmo número).
    const dealsDoTelefone = []
    try {
      const todos = $app.findRecordsByFilter('deals', 'team = {:t}', '-updated', 3000, 0, {
        t: teamId,
      })
      for (let i = 0; i < todos.length; i++) {
        const d = todos[i]
        const tel = (d.getString('contact_phone') || '').replace(/\D/g, '')
        const t9 = tel.length > 9 ? tel.slice(-9) : tel
        if (t9 !== chave) continue
        dealsDoTelefone.push({
          id: d.id,
          titulo: (d.getString('title') || '').slice(0, 40),
          visit_date: d.getString('visit_date'),
          updated: d.getString('updated'),
          nota_cancelada: (d.getString('notes') || '').indexOf('[visita:cancelada]') !== -1,
        })
      }
    } catch (errT) {
      dealsDoTelefone.push({ erro: errT.message })
    }

    // 4) Atividades de cancelamento gravadas
    const atividadesCancel = []
    try {
      const acts = $app.findRecordsByFilter(
        'activities',
        'title ~ "VISITA CANCELADA"',
        '-created',
        10,
        0,
        {},
      )
      for (let i = 0; i < acts.length; i++) {
        atividadesCancel.push({
          title: (acts[i].getString('title') || '').slice(0, 90),
          created: acts[i].getString('created'),
        })
      }
    } catch (errA) {
      atividadesCancel.push({ erro: errA.message })
    }

    return e.json(200, {
      visitas_na_agenda: visitas,
      total_visitas: visitas.length,
      conversa: conversa,
      deals_do_telefone: dealsDoTelefone,
      atividades_cancelamento: atividadesCancel,
    })
  } catch (err) {
    return e.json(200, { ok: false, erro: err.message })
  }
})
