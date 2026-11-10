// Endpoint temporário de diagnóstico: mostra o que o bot realmente enxerga da base.
routerAdd('GET', '/backend/v1/whatsapp/debug-kb', (e) => {
  const out = { sections: [], qa_count: 0, total_chars: 0, errors: [] }
  try {
    const teamId = '3oa9s5vp8qv4wsu'
    const recs = $app.findRecordsByFilter('knowledge_base', 'team = {:team}', 'order', 50, 0, {
      team: teamId,
    })
    out.sections_found = recs.length
    for (let i = 0; i < recs.length; i++) {
      const r = recs[i]
      const c = r.getString('content') || ''
      out.sections.push({
        section: r.getString('section'),
        title: r.getString('title'),
        chars: c.length,
        head: c.substring(0, 120),
      })
      out.total_chars += c.length
    }

    const items = $app.findRecordsByFilter(
      'knowledge_base_items',
      'team = {:team}',
      'order',
      200,
      0,
      {
        team: teamId,
      },
    )
    out.qa_count = items.length
    out.qa_sample = []
    for (let i = 0; i < items.length && i < 3; i++) {
      out.qa_sample.push(items[i].getString('question'))
    }

    // agente
    const ags = $app.findRecordsByFilter('ai_agents', 'team = {:team}', '-is_default', 5, 0, {
      team: teamId,
    })
    out.agents = ags.map((a) => ({
      name: a.getString('name'),
      active: a.getBool('is_active'),
      purpose_chars: (a.getString('purpose_instructions') || '').length,
      kb_ids: a.get('knowledge_base_ids'),
    }))
  } catch (err) {
    out.errors.push(err.message)
  }
  return e.json(200, out)
})
