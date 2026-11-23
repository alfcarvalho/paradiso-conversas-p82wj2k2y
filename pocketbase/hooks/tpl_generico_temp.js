// CADASTRO DE TEMPLATE — temporário, será neutralizado.
//
// Template genérico para INICIAR conversa, com o texto pedido pelo Alfredo:
//
//   "Olá, {{1}}! Aqui é o {{2}}, da Escola Paradiso. Estamos entrando em
//    contato para falar sobre {{3}}. É um bom momento para conversarmos?"
//
// Cria no CRM E submete à Meta na MESMA operação — template que existe só no
// CRM é armadilha: a tela oferece, a pessoa escolhe e o envio falha porque a
// Meta não conhece o nome.
//
// CATEGORIA: MARKETING. O texto é contato ativo, não transação. Se fosse
// enviado como UTILITY, a Meta reclassificaria na análise e a rejeição viria
// como "template categorizado incorretamente".
//
// VARIÁVEIS: {{1}} nome da pessoa, {{2}} quem está falando, {{3}} assunto.

routerAdd('POST', '/backend/v1/public/tpl-generico-c2m7', (e) => {
  const body = e.requestInfo().body || {}
  const executar = body.executar === true
  const TEAM = '3oa9s5vp8qv4wsu'
  const NOME = 'contato_inicial_generico'

  const TEXTO =
    'Olá, {{1}}! Aqui é o {{2}}, da Escola Paradiso. Estamos entrando em contato ' +
    'para falar sobre {{3}}. É um bom momento para conversarmos?'

  const VARIAVEIS = [
    { index: 1, label: 'Nome da pessoa', example: 'Ana' },
    { index: 2, label: 'Quem está falando', example: 'Rafael' },
    { index: 3, label: 'Assunto', example: 'a matrícula para 2027' },
  ]

  const out = { template: NOME, executar: executar, texto: TEXTO, variaveis: VARIAVEIS }

  // ---------- já existe? ----------
  let existente = null
  try {
    const lista = $app.findRecordsByFilter(
      'message_templates',
      'team = {:t} && name = {:n}',
      '',
      1,
      0,
      { t: TEAM, n: NOME },
    )
    if (lista.length > 0) existente = lista[0]
  } catch (_) {}
  out.ja_existia = Boolean(existente)

  if (!executar) {
    out.aviso = 'Nada criado. Envie {"executar": true}.'
    return e.json(200, out)
  }

  // ---------- cria no CRM ----------
  if (!existente) {
    try {
      const catId = (() => {
        try {
          const cats = $app.findRecordsByFilter(
            'template_categories',
            'team = {:t} && name = {:n}',
            '',
            1,
            0,
            { t: TEAM, n: 'Avisos' },
          )
          return cats.length > 0 ? cats[0].id : ''
        } catch (_) {
          return ''
        }
      })()

      const col = $app.findCollectionByNameOrId('message_templates')
      const rec = new Record(col)
      rec.set('team', TEAM)
      if (catId) rec.set('category', catId)
      rec.set('name', NOME)
      rec.set('channel', 'whatsapp')
      rec.set('status', 'pending')
      rec.set('meta_category', 'MARKETING')
      rec.set('language', 'pt_BR')
      rec.set('meta_template_name', NOME)
      rec.set('header_type', 'none')
      rec.set('body', TEXTO)
      rec.set('variables', JSON.stringify(VARIAVEIS))
      rec.set('created_by_name', 'Sistemas')
      $app.save(rec)
      existente = rec
      out.criado_no_crm = { id: rec.id }
    } catch (errC) {
      out.falhou_crm = errC.message
      return e.json(200, out)
    }
  } else {
    out.criado_no_crm = { pulado: 'já existia', id: existente.id }
  }

  // ---------- credenciais e WABA ----------
  let token = ''
  let pnid = ''
  let waba = ''
  try {
    token = ($secrets.get('WHATSAPP_TOKEN') || '').trim()
    pnid = ($secrets.get('WHATSAPP_PHONE_NUMBER_ID_FAMILIA') || '').trim()
  } catch (_) {}
  if (!token) token = ($os.getenv('WHATSAPP_TOKEN') || '').trim()
  if (!pnid) pnid = ($os.getenv('WHATSAPP_PHONE_NUMBER_ID') || '').trim()

  // A WABA não está em segredo: descobre pelo número.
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
  out.waba = waba ? waba.slice(-6) : '(nao descoberta)'
  if (!waba) return e.json(200, { ...out, falhou: 'sem WABA' })

  // ---------- submete à Meta ----------
  const exemplos = VARIAVEIS.map((v) => v.example)
  try {
    const r = $http.send({
      url: 'https://graph.facebook.com/v21.0/' + waba + '/message_templates',
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: NOME,
        language: 'pt_BR',
        category: 'MARKETING',
        components: [
          {
            type: 'BODY',
            text: TEXTO,
            example: { body_text: [exemplos] },
          },
        ],
      }),
      timeout: 60,
    })
    const j = r.json || {}
    const ok = r.statusCode >= 200 && r.statusCode < 300
    out.meta = {
      status_http: r.statusCode,
      ok: ok,
      id: j.id || '',
      status: j.status || '',
      categoria: j.category || '',
      erro: j.error ? j.error.error_user_msg || j.error.message : '',
      erro_codigo: j.error ? j.error.code : '',
    }

    if (ok) {
      try {
        const rec2 = $app.findRecordById('message_templates', existente.id)
        rec2.set('meta_template_id', j.id || '')
        rec2.set('status', j.status === 'APPROVED' ? 'approved' : 'pending')
        rec2.set('meta_category', j.category || 'MARKETING')
        rec2.set('synced_at', new Date().toISOString().replace('T', ' ').slice(0, 19) + 'Z')
        $app.save(rec2)
        out.crm_atualizado = {
          status: rec2.getString('status'),
          meta_id: rec2.getString('meta_template_id'),
        }
      } catch (_) {}
    }
  } catch (errM) {
    out.meta = { falhou: errM.message }
  }

  return e.json(200, out)
})
