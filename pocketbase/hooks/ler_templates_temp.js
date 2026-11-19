// LEITURA — temporário, será neutralizado.
//
// Antes de cadastrar qualquer template, preciso saber o que REALMENTE existe:
//   1. o que está aprovado na Meta (fonte da verdade para envio);
//   2. o que já está cadastrado no CRM e com qual status.
//
// Template cadastrado no CRM que não existe na Meta é pior que não ter: o
// seletor oferece, a pessoa escolhe, e o envio falha.

routerAdd('POST', '/backend/v1/public/ler-templates-t6k2', (e) => {
  const out = { meta: null, crm: null }

  let token = ''
  let waba = ''
  let pnid = ''
  try {
    token = ($secrets.get('WHATSAPP_TOKEN') || '').trim()
    waba = ($secrets.get('WHATSAPP_BUSINESS_ACCOUNT_ID') || '').trim()
    pnid = ($secrets.get('WHATSAPP_PHONE_NUMBER_ID_FAMILIA') || '').trim()
  } catch (_) {}
  if (!token) token = ($os.getenv('WHATSAPP_TOKEN') || '').trim()
  if (!waba) waba = ($os.getenv('WHATSAPP_BUSINESS_ACCOUNT_ID') || '').trim()
  if (!pnid) pnid = ($os.getenv('WHATSAPP_PHONE_NUMBER_ID') || '').trim()

  // O segredo com o id da conta NÃO existe neste projeto. O jeito confiável de
  // descobrir a WABA é perguntar ao próprio número: a resposta traz a entidade
  // WABA com o id real.
  if (!waba && pnid) {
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
  out.waba = waba ? waba.slice(-6) : '(nao descoberta)'

  // 1) Meta
  try {
    const r = $http.send({
      url:
        'https://graph.facebook.com/v21.0/' +
        waba +
        '/message_templates?fields=name,status,category,language,components&limit=100',
      method: 'GET',
      headers: { Authorization: 'Bearer ' + token },
      timeout: 45,
    })
    const j = r.json || {}
    if (Array.isArray(j.data)) {
      out.meta = j.data.map((t) => {
        let corpo = ''
        let cabecalho = ''
        const comps = Array.isArray(t.components) ? t.components : []
        for (let i = 0; i < comps.length; i++) {
          if (comps[i].type === 'BODY') corpo = comps[i].text || ''
          if (comps[i].type === 'HEADER') cabecalho = comps[i].text || comps[i].format || ''
        }
        return {
          name: t.name,
          status: t.status,
          category: t.category,
          language: t.language,
          cabecalho: cabecalho.slice(0, 40),
          corpo: corpo.slice(0, 160),
        }
      })
    } else {
      out.meta = { erro: j.error || j, status_http: r.statusCode }
    }
  } catch (err) {
    out.meta = { falhou: err.message }
  }

  // 2) CRM
  try {
    const lista = $app.findRecordsByFilter(
      'message_templates',
      'team = "3oa9s5vp8qv4wsu"',
      '-created',
      100,
      0,
    )
    out.crm = lista.map((t) => ({
      id: t.id,
      name: t.getString('name'),
      status: t.getString('status'),
      meta_category: t.getString('meta_category'),
      meta_template_name: t.getString('meta_template_name'),
      language: t.getString('language'),
      corpo: (t.getString('body') || '').slice(0, 100),
    }))
  } catch (err2) {
    out.crm = { falhou: err2.message }
  }

  // 3) categorias existentes
  try {
    const cats = $app.findRecordsByFilter(
      'template_categories',
      'team = "3oa9s5vp8qv4wsu"',
      '',
      50,
      0,
    )
    out.categorias = cats.map((c) => ({ id: c.id, name: c.getString('name') }))
  } catch (_) {}

  return e.json(200, out)
})
