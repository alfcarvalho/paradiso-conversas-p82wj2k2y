// ============================================================================
// CONFERÊNCIA DO TEMPLATE `retomada_contato_familia` (25/11/2026)
//
// A submissão foi feita (meta_template_id 1512131994128305, PENDING). Esta
// rota só LÊ: o registro no CRM e o status real na Meta. Nada é gravado aqui
// além de `synced_at` + status, quando a Meta já tiver uma resposta nova.
//
// GET /backend/v1/public/conferir-retomada-k7f2q9?ler_meta=1
//   - sem ler_meta: devolve só o registro do CRM (id, nome, status, categoria)
//   - com ler_meta=1: consulta GET /{WABA}/message_templates e traz o status
//     atual da Meta para este template (por id), atualizando o CRM.
//
// Segurança: só lê. Nenhuma escrita de conteúdo, nenhum dado de família.
// Token fica no servidor. Neutralizar depois sobrescrevendo o arquivo.
// ============================================================================

routerAdd('GET', '/backend/v1/public/conferir-retomada-k7f2q9', (e) => {
  try {
    const TEAM_ID = '3oa9s5vp8qv4wsu'
    const NOME = 'retomada_contato_familia'
    const info = e.requestInfo()
    const q = info.query || {}
    const lerMeta = q.ler_meta === '1' || q.ler_meta === 'true'

    let lista = []
    try {
      lista = $app.findRecordsByFilter(
        'message_templates',
        'team = {:t} && meta_template_name = {:n}',
        '-created',
        5,
        0,
        { t: TEAM_ID, n: NOME },
      )
    } catch (errBusca) {
      return e.json(200, { ok: false, etapa: 'busca', erro: errBusca.message })
    }
    if (lista.length === 0) {
      return e.json(200, { ok: false, etapa: 'busca', erro: 'registro não encontrado' })
    }
    const reg = lista[0]

    const saida = {
      ok: true,
      crm: {
        id: reg.id,
        nome: reg.getString('meta_template_name'),
        status: reg.getString('status'),
        categoria: reg.getString('meta_category'),
        idioma: reg.getString('language'),
        meta_template_id: reg.getString('meta_template_id'),
        synced_at: reg.getString('synced_at'),
        corpo: reg.getString('body'),
      },
      meta: null,
    }

    if (!lerMeta) return e.json(200, saida)

    let token = ''
    let pid = ''
    try {
      token = ($secrets.get('WHATSAPP_TOKEN') || '').trim()
      pid = ($secrets.get('WHATSAPP_PHONE_NUMBER_ID') || '').trim()
    } catch (_) {}
    if (!token) token = ($os.getenv('WHATSAPP_TOKEN') || '').trim()
    if (!pid) pid = ($os.getenv('WHATSAPP_PHONE_NUMBER_ID') || '').trim()
    if (!token) {
      saida.meta = { ok: false, erro: 'WHATSAPP_TOKEN ausente' }
      return e.json(200, saida)
    }

    let waba = ($os.getenv('WHATSAPP_BUSINESS_ACCOUNT_ID') || '').trim()
    if (!waba && pid) {
      try {
        const r = $http.send({
          url: 'https://graph.facebook.com/v21.0/' + pid + '?fields=health_status',
          method: 'GET',
          headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
          timeout: 20,
        })
        const jj = r.json || {}
        const ent =
          jj.health_status && jj.health_status.entities ? jj.health_status.entities[0] : null
        if (ent && ent.entity_type === 'WABA') waba = (ent.id || ent.entity_id || '').trim()
      } catch (_) {}
    }
    if (!waba) waba = '1435566525420708'

    const idAlvo = (reg.getString('meta_template_id') || '').trim()
    const url =
      'https://graph.facebook.com/v21.0/' +
      waba +
      '/message_templates?fields=id,name,status,category,language,rejected_reason&limit=200'

    let itens = []
    try {
      const res = $http.send({
        url: url,
        method: 'GET',
        headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
        timeout: 25,
      })
      const j = res.json || {}
      if (!(res.statusCode >= 200 && res.statusCode < 300)) {
        saida.meta = {
          ok: false,
          status_http: res.statusCode,
          erro: (j.error && j.error.message) || 'a Meta recusou a leitura',
          codigo: (j.error && j.error.code) || 0,
        }
        return e.json(200, saida)
      }
      itens = Array.isArray(j.data) ? j.data : []
    } catch (errHttp) {
      saida.meta = { ok: false, erro: 'falha ao contactar a Meta: ' + errHttp.message }
      return e.json(200, saida)
    }

    // Lista compacta de tudo que a Meta tem (nome + status) — é isto que a tela
    // deveria mostrar.
    const todos = []
    let achado = null
    for (let i = 0; i < itens.length; i++) {
      const t = itens[i] || {}
      const item = {
        nome: t.name || '',
        status: t.status || '',
        categoria: t.category || '',
        idioma: t.language || '',
        motivo: t.rejected_reason || '',
        id: t.id || '',
      }
      todos.push(item)
      if ((idAlvo && item.id === idAlvo) || item.nome === NOME) achado = item
    }

    saida.meta = {
      ok: true,
      total_na_meta: itens.length,
      deste_template: achado,
      todos: todos,
    }

    // Atualiza o CRM com a resposta da Meta (status + synced_at).
    if (achado) {
      const mapa = (s) => {
        const u = ('' + (s || '')).toUpperCase()
        if (u === 'APPROVED') return 'approved'
        if (u === 'REJECTED') return 'rejected'
        if (u === 'PAUSED' || u === 'DISABLED' || u === 'LIMIT_EXCEEDED') return 'paused'
        return 'pending'
      }
      try {
        reg.set('status', mapa(achado.status))
        if (achado.categoria) reg.set('meta_category', ('' + achado.categoria).toUpperCase())
        reg.set('synced_at', new Date().toISOString())
        $app.save(reg)
        saida.crm_atualizado_para = mapa(achado.status)
      } catch (errSave) {
        saida.erro_gravacao = errSave.message
      }
    }

    return e.json(200, saida)
  } catch (err) {
    return e.json(500, { ok: false, erro: err.message })
  }
})
