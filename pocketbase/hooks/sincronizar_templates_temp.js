// SINCRONIZAÇÃO — temporário, será neutralizado.
//
// A Meta já aprovou `boas_vindas_agendamento` e `pos_visita_agradecimento`,
// mas o CRM ainda os mostra como `pending`. Enquanto o status do CRM não
// bater com a Meta, a tela RECUSA o envio ("só template aprovado pode ser
// enviado") — o template está pronto e a secretaria não consegue usar.
//
// Esta rota lê o status real na Meta e corrige o CRM pelo `meta_template_id`.

routerAdd('POST', '/backend/v1/public/sincronizar-templates-c6n1', (e) => {
  const out = { atualizados: [], iguais: [], sem_par: [] }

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
  if (!waba) return e.json(200, { falhou: 'sem WABA' })

  // Mapa nome -> status na Meta
  const naMeta = {}
  try {
    const r = $http.send({
      url:
        'https://graph.facebook.com/v21.0/' +
        waba +
        '/message_templates?fields=name,status,id,category&limit=200',
      method: 'GET',
      headers: { Authorization: 'Bearer ' + token },
      timeout: 45,
    })
    const arr = (r.json || {}).data || []
    for (let i = 0; i < arr.length; i++) naMeta[arr[i].name] = arr[i]
  } catch (err) {
    return e.json(200, { falhou: 'ao ler a Meta: ' + err.message })
  }
  out.meta_lidos = Object.keys(naMeta).length

  const deMetaParaCrm = (st) => {
    const s = ('' + st).toUpperCase()
    if (s === 'APPROVED') return 'approved'
    if (s === 'REJECTED') return 'rejected'
    if (s === 'PAUSED') return 'paused'
    if (s === 'PENDING' || s === 'IN_APPEAL' || s === 'PENDING_DELETION') return 'pending'
    return 'pending'
  }

  try {
    const lista = $app.findRecordsByFilter(
      'message_templates',
      'team = "3oa9s5vp8qv4wsu"',
      '',
      100,
      0,
    )
    for (let i = 0; i < lista.length; i++) {
      const rec = lista[i]
      const nomeMetaRec = rec.getString('meta_template_name') || rec.getString('name')
      const info = naMeta[nomeMetaRec]
      if (!info) {
        out.sem_par.push({ nome: rec.getString('name') })
        continue
      }
      const novo = deMetaParaCrm(info.status)
      const atual = rec.getString('status')
      if (novo !== atual) {
        rec.set('status', novo)
        if (info.id) rec.set('meta_template_id', info.id)
        if (info.category) rec.set('meta_category', info.category)
        rec.set('synced_at', new Date().toISOString().replace('T', ' ').slice(0, 19) + 'Z')
        $app.save(rec)
        out.atualizados.push({ nome: rec.getString('name'), de: atual, para: novo })
      } else {
        out.iguais.push({ nome: rec.getString('name'), status: atual })
      }
    }
  } catch (err2) {
    out.falhou_crm = err2.message
  }

  return e.json(200, out)
})
