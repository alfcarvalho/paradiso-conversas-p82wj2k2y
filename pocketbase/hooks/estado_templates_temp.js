// LEITURA — temporário, será neutralizado.
//
// Estado final dos templates: o que está aprovado na Meta (fonte da verdade
// para envio) e o que o CRM tem gravado, para conferir se os dois batem.

routerAdd('POST', '/backend/v1/public/estado-templates-z4r8', (e) => {
  const out = { meta: [], crm: [] }

  let token = ''
  let pnid = ''
  let waba = ''
  try {
    token = ($secrets.get('WHATSAPP_TOKEN') || '').trim()
    pnid = ($secrets.get('WHATSAPP_PHONE_NUMBER_ID_FAMILIA') || '').trim()
  } catch (_) {}
  if (!token) token = ($os.getenv('WHATSAPP_TOKEN') || '').trim()
  if (!pnid) pnid = ($os.getenv('WHATSAPP_PHONE_NUMBER_ID') || '').trim()

  if (pnid) {
    try {
      const rn = $http.send({
        url: 'https://graph.facebook.com/v21.0/' + pnid + '?fields=health_status',
        method: 'GET',
        headers: { Authorization: 'Bearer ' + token },
        timeout: 30,
      })
      const ent = ((rn.json || {}).health_status || {}).entities || []
      for (let i = 0; i < ent.length; i++) {
        if (ent[i].entity_type === 'WABA' && ent[i].id) {
          waba = '' + ent[i].id
          break
        }
      }
    } catch (_) {}
  }

  if (waba) {
    try {
      const r = $http.send({
        url:
          'https://graph.facebook.com/v21.0/' +
          waba +
          '/message_templates?fields=name,status,category,language&limit=100',
        method: 'GET',
        headers: { Authorization: 'Bearer ' + token },
        timeout: 45,
      })
      const arr = (r.json || {}).data || []
      out.meta = arr.map((t) => ({ name: t.name, status: t.status, category: t.category }))
    } catch (err) {
      out.erro_meta = err.message
    }
  }

  try {
    const lista = $app.findRecordsByFilter(
      'message_templates',
      'team = "3oa9s5vp8qv4wsu"',
      '-created',
      100,
      0,
    )
    out.crm = lista.map((t) => ({
      name: t.getString('name'),
      status: t.getString('status'),
      meta_template_name: t.getString('meta_template_name'),
      meta_id: t.getString('meta_template_id'),
    }))
  } catch (err2) {
    out.erro_crm = err2.message
  }

  return e.json(200, out)
})
