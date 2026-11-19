// CADASTRO DE TEMPLATES — temporário, será neutralizado.
//
// Cria 6 templates novos no CRM E os submete à Meta para aprovação, na mesma
// chamada. Motivo: template que existe só no CRM é uma armadilha — a tela
// oferece, a secretaria escolhe e o envio falha porque a Meta não conhece.
//
// JÁ EXISTE (não é tocado): aviso_financeiro, lembrete_visita,
// comunicado_geral, aviso_matricula_2027 (APPROVED) e ESCOLAPARADISO00026.
//
// TOM: o mesmo dos atuais — "Olá, {{1}}!", português do Brasil, saída clara.
// `variables` declara rótulo e exemplo: é o que faz a tela pedir um campo por
// {{n}}, e o exemplo é EXIGIDO pela Meta na criação.

routerAdd('POST', '/backend/v1/public/cadastrar-templates-h8k3', (e) => {
  const body = e.requestInfo().body || {}
  const executar = body.executar === true
  const out = { executar: executar, criados: [], pulados: [], meta: [] }

  const TEAM = '3oa9s5vp8qv4wsu'

  const catPorNome = {}
  try {
    const cats = $app.findRecordsByFilter('template_categories', 'team = {:t}', '', 50, 0, {
      t: TEAM,
    })
    for (let i = 0; i < cats.length; i++) {
      catPorNome[(cats[i].getString('name') || '').toLowerCase()] = cats[i].id
    }
  } catch (_) {}
  out.categorias_lidas = Object.keys(catPorNome)

  const templates = [
    {
      name: 'boas_vindas_agendamento',
      categoria: 'avisos',
      meta_category: 'UTILITY',
      body:
        'Olá, {{1}}! Recebemos o seu pedido de visita à Escola Paradiso. A secretaria confirmou o dia {{2}}, às {{3}}. ' +
        'A visita dura cerca de 40 minutos e você conhece as salas, o pátio e a equipe. ' +
        'Se precisar remarcar, é só responder esta mensagem.',
      variables: [
        { index: 1, label: 'Nome', example: 'Ana' },
        { index: 2, label: 'Data', example: '12/12/2026' },
        { index: 3, label: 'Horário', example: '10h20' },
      ],
    },
    {
      name: 'confirmacao_visita_amanha',
      categoria: 'avisos',
      meta_category: 'UTILITY',
      body:
        'Olá, {{1}}! Passando para confirmar a sua visita à Escola Paradiso amanhã, dia {{2}}, às {{3}}. ' +
        'Nosso endereço é QE 26, Conjunto A, casa 1 - Guará II. ' +
        'Se não puder vir, responda esta mensagem que a secretaria libera o horário.',
      variables: [
        { index: 1, label: 'Nome', example: 'Ana' },
        { index: 2, label: 'Data', example: '12/12/2026' },
        { index: 3, label: 'Horário', example: '10h20' },
      ],
    },
    {
      name: 'pos_visita_agradecimento',
      categoria: 'avisos',
      meta_category: 'MARKETING',
      body:
        'Olá, {{1}}! Foi um prazer receber você e a sua família na Escola Paradiso. ' +
        'Se ficou alguma dúvida sobre a proposta pedagógica, a rotina ou as mensalidades, é só responder esta mensagem. ' +
        'A secretaria continua o atendimento por aqui.',
      variables: [{ index: 1, label: 'Nome', example: 'Ana' }],
    },
    {
      name: 'rematricula_2027_prazo',
      categoria: 'matrículas',
      meta_category: 'UTILITY',
      body:
        'Olá, {{1}}! A rematrícula de {{2}} para 2027 está aberta e o prazo para garantir a vaga termina em {{3}}. ' +
        'Responda esta mensagem que a secretaria envia a lista de documentos e confirma os próximos passos.',
      variables: [
        { index: 1, label: 'Nome do responsável', example: 'Ana' },
        { index: 2, label: 'Nome do aluno', example: 'Laura' },
        { index: 3, label: 'Data limite', example: '05/12/2026' },
      ],
    },
    {
      name: 'documentos_pendentes',
      categoria: 'matrículas',
      meta_category: 'UTILITY',
      body:
        'Olá, {{1}}! Para concluir a matrícula de {{2}} falta apenas um documento: {{3}}. ' +
        'Você pode enviar por aqui mesmo, respondendo esta mensagem com a foto ou o arquivo. ' +
        'Assim que recebermos, a secretaria confirma a conclusão.',
      variables: [
        { index: 1, label: 'Nome do responsável', example: 'Ana' },
        { index: 2, label: 'Nome do aluno', example: 'Laura' },
        { index: 3, label: 'Documento pendente', example: 'comprovante de residência' },
      ],
    },
    {
      name: 'ausencia_e_retorno',
      categoria: 'pedagógico',
      meta_category: 'UTILITY',
      body:
        'Olá, {{1}}! Sentimos a falta de {{2}} na escola nos últimos dias. ' +
        'Se for por motivo de saúde ou viagem, é só responder esta mensagem que registramos na coordenação. ' +
        'Se pudermos ajudar em algo, estamos por aqui.',
      variables: [
        { index: 1, label: 'Nome do responsável', example: 'Ana' },
        { index: 2, label: 'Nome do aluno', example: 'Laura' },
      ],
    },
  ]

  const existentes = {}
  try {
    const lista = $app.findRecordsByFilter('message_templates', 'team = {:t}', '', 100, 0, {
      t: TEAM,
    })
    for (let i = 0; i < lista.length; i++) existentes[lista[i].getString('name')] = lista[i].id
  } catch (err) {
    return e.json(200, { falhou: 'ao ler templates: ' + err.message })
  }

  for (let i = 0; i < templates.length; i++) {
    const t = templates[i]
    if (existentes[t.name]) {
      out.pulados.push({ name: t.name, motivo: 'já existe no CRM' })
      continue
    }
    if (!executar) {
      out.criados.push({ name: t.name, previa: t.body.slice(0, 80) + '...' })
      continue
    }
    try {
      const col = $app.findCollectionByNameOrId('message_templates')
      const rec = new Record(col)
      rec.set('team', TEAM)
      const catId = catPorNome[(t.categoria || '').toLowerCase()]
      if (catId) rec.set('category', catId)
      rec.set('name', t.name)
      rec.set('channel', 'whatsapp')
      rec.set('status', 'pending')
      rec.set('meta_category', t.meta_category)
      rec.set('language', 'pt_BR')
      rec.set('meta_template_name', t.name)
      rec.set('header_type', 'none')
      rec.set('body', t.body)
      rec.set('variables', JSON.stringify(t.variables))
      rec.set('created_by_name', 'Sistemas')
      $app.save(rec)
      out.criados.push({ name: t.name, id: rec.id })
    } catch (errC) {
      out.criados.push({ name: t.name, falhou: errC.message })
    }
  }

  if (!executar) {
    out.aviso = 'Nada criado. Envie {"executar": true} para criar e submeter a Meta.'
    return e.json(200, out)
  }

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
  out.waba = waba ? waba.slice(-6) : '(nao descoberta)'

  for (let i = 0; i < templates.length; i++) {
    const t = templates[i]
    if (out.pulados.some((p) => p.name === t.name)) continue
    if (!waba) {
      out.meta.push({ name: t.name, falhou: 'sem WABA' })
      continue
    }

    const exemplos = t.variables.map((v) => v.example)
    const componentes = [{ type: 'BODY', text: t.body, example: { body_text: [exemplos] } }]

    try {
      const r = $http.send({
        url: 'https://graph.facebook.com/v21.0/' + waba + '/message_templates',
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + token,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: t.name,
          language: 'pt_BR',
          category: t.meta_category,
          components: componentes,
        }),
        timeout: 60,
      })
      const j = r.json || {}
      const okMeta = r.statusCode >= 200 && r.statusCode < 300
      out.meta.push({
        name: t.name,
        status: r.statusCode,
        ok: okMeta,
        meta_id: j.id || '',
        meta_status: j.status || '',
        erro: j.error ? j.error.error_user_msg || j.error.message : '',
      })

      if (okMeta) {
        try {
          const lista2 = $app.findRecordsByFilter(
            'message_templates',
            'team = {:t} && name = {:n}',
            '',
            1,
            0,
            { t: TEAM, n: t.name },
          )
          if (lista2.length > 0) {
            const rec2 = lista2[0]
            rec2.set('meta_template_id', j.id || '')
            rec2.set('status', j.status === 'APPROVED' ? 'approved' : 'pending')
            rec2.set('synced_at', new Date().toISOString().replace('T', ' ').slice(0, 19) + 'Z')
            $app.save(rec2)
          }
        } catch (_) {}
      }
    } catch (errM) {
      out.meta.push({ name: t.name, falhou: errM.message })
    }
  }

  return e.json(200, out)
})
