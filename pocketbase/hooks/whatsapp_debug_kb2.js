// Diagnóstico temporário: por que o loop da base retorna vazio no motor do bot.
routerAdd('POST', '/backend/v1/whatsapp/debug-kb2', (e) => {
  const out = {}
  const teamId = '3oa9s5vp8qv4wsu'
  const body = (e.requestInfo() || {}).body || {}
  const allowedKbIds = body.allowed || null

  let allowedMap = null
  if (allowedKbIds && Array.isArray(allowedKbIds) && allowedKbIds.length > 0) {
    allowedMap = {}
    for (let i = 0; i < allowedKbIds.length; i++) allowedMap[allowedKbIds[i]] = true
  }
  out.allowed_map_size = allowedMap ? Object.keys(allowedMap).length : -1

  try {
    const recs = $app.findRecordsByFilter('knowledge_base', 'team = {:team}', 'order', 50, 0, {
      team: teamId,
    })
    out.count = recs.length
    out.loop = []
    let kbText = ''
    for (let k = 0; k < recs.length; k++) {
      const rec = recs[k]
      const id = rec.id
      const passes = allowedMap ? Boolean(allowedMap[rec.id]) : true
      const section = rec.getString('section')
      const content = (rec.getString('content') || '').trim()
      out.loop.push({ id: id, section: section, passes: passes, contentLen: content.length })
      if (allowedMap && !allowedMap[rec.id]) continue
      if (!content) continue
      if (section === 'handoff_rules') continue
      kbText += section
    }
    out.kbTextLen = kbText.length
  } catch (err) {
    out.error = err.message
  }

  // itens
  try {
    const items = $app.findRecordsByFilter(
      'knowledge_base_items',
      'team = {:team}',
      'order',
      100,
      0,
      { team: teamId },
    )
    out.items_count = items.length
    out.items_types = items.map((i) => i.getString('item_type'))
  } catch (err) {
    out.items_error = err.message
  }

  return e.json(200, out)
})
