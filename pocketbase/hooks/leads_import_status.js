// Diagnóstico temporário: confirma a importação de leads.
routerAdd('GET', '/backend/v1/leads/import-status', (e) => {
  const TEAM = '3oa9s5vp8qv4wsu'
  const out = {}
  try {
    out.total_deals = $app.countRecords('deals')
    const comTel = $app.findRecordsByFilter('deals', "contact_phone != ''", '-created', 1, 0)
    out.ultimo = comTel.length > 0 ? comTel[0].getString('title') : ''
    const std = $app.findRecordsByFilter('deals', "notes ~ 'RD Station'", '-created', 3, 0)
    out.amostra_importados = std.map((r) => ({
      t: r.getString('title'),
      tel: r.getString('contact_phone'),
      stage: r.getString('stage'),
    }))
    const stages = $app.findRecordsByFilter(
      'pipeline_stages',
      'team = {:team}',
      'position',
      10,
      0,
      {
        team: TEAM,
      },
    )
    out.stages = stages.map((s) => s.getString('name') + ' (' + s.id + ')')
  } catch (err) {
    out.error = err.message
  }
  return e.json(200, out)
})
