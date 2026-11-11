// Recebe o snapshot de métricas de marketing (Facebook Page, Instagram, Meta Ads)
// e substitui o período inteiro, sem duplicar.
//
// POST /backend/v1/marketing/sync
// Body: {
//   team_id,
//   period: '28d',
//   metrics: [
//     { source, reference_id?, reference_name?, metric, value, unit? }
//   ]
// }
//
// POST /backend/v1/marketing/current?team_id=...&period=28d  (GET para leitura)
//
// AUTORIZAÇÃO: usuário logado OU header x-internal-key.

// ---------------------------------------------------------------------------
// sync
// ---------------------------------------------------------------------------
routerAdd('POST', '/backend/v1/marketing/sync', (e) => {
  try {
    let internalKey = ''
    try {
      internalKey = $secrets.get('BOT_INTERNAL_KEY') || ''
    } catch (_) {
      internalKey = ''
    }
    if (!internalKey) {
      try {
        internalKey = $os.getenv('BOT_INTERNAL_KEY') || ''
      } catch (_) {}
    }
    const hh = e.requestInfo().headers || {}
    const providedKey = hh['x_internal_key'] || hh['x-internal-key'] || ''
    const isInternal = Boolean(internalKey) && providedKey === internalKey
    const isUser = Boolean(e.auth && e.auth.id)
    if (!isInternal && !isUser) return e.unauthorizedError('Não autorizado')

    const body = e.requestInfo().body || {}
    const teamId = (body.team_id || '').trim()
    const period = (body.period || '28d').trim()
    const metrics = Array.isArray(body.metrics) ? body.metrics : []

    if (!teamId) return e.badRequestError('team_id é obrigatório')
    if (metrics.length === 0) return e.badRequestError('metrics está vazio')

    const col = $app.findCollectionByNameOrId('marketing_metrics')
    const agora = new Date().toISOString().replace('T', ' ').substring(0, 19) + 'Z'

    // apaga o snapshot anterior deste período/time
    let antigos = []
    try {
      antigos = $app.findRecordsByFilter(
        'marketing_metrics',
        'team = {:t} && period = {:p}',
        '',
        2000,
        0,
        { t: teamId, p: period },
      )
    } catch (_) {
      antigos = []
    }
    for (let i = 0; i < antigos.length; i++) {
      try {
        $app.delete(antigos[i])
      } catch (_) {}
    }

    let salvos = 0
    for (let i = 0; i < metrics.length; i++) {
      const m = metrics[i]
      if (!m.metric) continue
      try {
        const rec = new Record(col)
        rec.set('team', teamId)
        rec.set('source', m.source || 'meta_ads')
        rec.set('reference_id', m.reference_id || '')
        rec.set('reference_name', m.reference_name || '')
        rec.set('metric', m.metric)
        rec.set('value', Number(m.value) || 0)
        rec.set('unit', m.unit || 'count')
        rec.set('period', period)
        rec.set('captured_at', agora)
        $app.save(rec)
        salvos++
      } catch (err) {
        console.log('marketing sync: ' + m.metric + ' — ' + err.message)
      }
    }

    return e.json(200, { success: true, salvos: salvos, period: period })
  } catch (err) {
    console.log('marketing/sync erro:', err.message)
    return e.json(500, { success: false, error: err.message })
  }
})

// ---------------------------------------------------------------------------
// leitura do snapshot atual
// ---------------------------------------------------------------------------
routerAdd('GET', '/backend/v1/marketing/current', (e) => {
  try {
    const isUser = Boolean(e.auth && e.auth.id)
    let internalKey = ''
    try {
      internalKey = $secrets.get('BOT_INTERNAL_KEY') || ''
    } catch (_) {}
    const hh = e.requestInfo().headers || {}
    const providedKey = hh['x_internal_key'] || hh['x-internal-key'] || ''
    if (!isUser && !(internalKey && providedKey === internalKey)) {
      return e.unauthorizedError('Não autorizado')
    }

    const q = e.requestInfo().query || {}
    const teamId = (q.team_id || '').trim()
    const period = (q.period || '28d').trim()
    if (!teamId) return e.badRequestError('team_id é obrigatório')

    const recs = $app.findRecordsByFilter(
      'marketing_metrics',
      'team = {:t} && period = {:p}',
      'source,metric',
      2000,
      0,
      { t: teamId, p: period },
    )

    const out = []
    let capturado = ''
    for (let i = 0; i < recs.length; i++) {
      const r = recs[i]
      out.push({
        source: r.getString('source'),
        reference_id: r.getString('reference_id'),
        reference_name: r.getString('reference_name'),
        metric: r.getString('metric'),
        value: r.getFloat('value'),
        unit: r.getString('unit'),
      })
      if (!capturado) capturado = r.getString('captured_at')
    }

    return e.json(200, {
      success: true,
      period: period,
      captured_at: capturado,
      count: out.length,
      metrics: out,
    })
  } catch (err) {
    console.log('marketing/current erro:', err.message)
    return e.json(500, { success: false, error: err.message })
  }
})
