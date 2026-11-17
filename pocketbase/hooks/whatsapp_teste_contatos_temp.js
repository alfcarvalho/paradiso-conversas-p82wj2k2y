// TESTE TEMPORÁRIO — confere a resolução de contatos da nova conversa.
// Não envia nada: só chama /contatos-elegiveis com a chave interna.
// REMOVER depois (sobrescrever com comentário).

routerAdd('POST', '/backend/v1/whatsapp/teste-contatos-n7q2', (e) => {
  try {
    let k = ''
    try {
      k = ($secrets.get('BOT_INTERNAL_KEY') || '').trim()
    } catch (_) {}
    if (!k) k = ($os.getenv('BOT_INTERNAL_KEY') || '').trim()
    if (!k) return e.json(200, { ok: false, erro: 'BOT_INTERNAL_KEY ausente' })

    const c = e.requestInfo().body || {}
    const teamId = ('' + (c.team_id || '3oa9s5vp8qv4wsu')).trim()
    const base =
      ($os.getenv('PB_INSTANCE_URL') || $os.getenv('SITE_URL') || '') +
      '/backend/v1/whatsapp/contatos-elegiveis'

    const chamar = (filtros) =>
      $http.send({
        url: base,
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-internal-key': k },
        body: JSON.stringify(Object.assign({ team_id: teamId }, filtros)),
        timeout: 60,
      })

    const semFiltro = chamar({})
    const r1 = semFiltro.json || {}

    // Amostra das séries existentes na carteira
    let series = []
    let turnos = {}
    try {
      const ds = $app.findRecordsByFilter(
        'deals',
        'team = {:t} && contact_phone != ""',
        '-updated',
        2000,
        0,
        { t: teamId },
      )
      const set = {}
      for (let i = 0; i < ds.length; i++) {
        const g = ds[i].getString('grade')
        if (g && !set[g]) {
          set[g] = 1
          if (series.length < 12) series.push(g)
        }
        const sh = ds[i].getString('shift')
        if (sh) turnos[sh] = (turnos[sh] || 0) + 1
      }
    } catch (_) {}

    let comSerie = null
    if (series.length > 0) {
      const r2 = chamar({ serie: series[0] })
      comSerie = (r2.json && r2.json.total) || 0
    }

    return e.json(200, {
      ok: r1.success === true,
      total_sem_filtro: r1.total,
      erro: r1.error || '',
      amostra: (r1.amostra || []).slice(0, 5),
      series_encontradas: series,
      por_turno: turnos,
      total_com_primeira_serie: comSerie,
      serie_testada: series[0] || '',
    })
  } catch (err) {
    return e.json(200, { ok: false, erro: err.message })
  }
})
