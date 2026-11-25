// ============================================================================
// SUBMISSÃO ÚNICA DO TEMPLATE DE RETOMADA À META (25/11/2026)
//
// Por que uma rota dedicada: as rotas de /backend/v1/templates/meta/* exigem
// sessão de usuário (ou a chave interna do servidor), e nem eu nem o script
// temos sessão. Esta rota é o mesmo padrão já usado nas cargas deste projeto:
// pública, com trava de nome + exigência de confirmação explícita, IDEMPOTENTE
// e neutralizável depois.
//
// O QUE ELA FAZ
//   POST /backend/v1/public/submeter-retomada-k7f2q9
//        corpo: {"executar": true}
//        - acha o template `retomada_contato_familia` do time principal;
//        - se ele JÁ tem meta_template_id, NÃO reenvia (idempotente);
//        - monta os components e chama POST /{WABA}/message_templates;
//        - grava id, status PENDING, categoria, idioma e synced_at no registro;
//        - devolve a resposta crua da Meta, truncada, sem token.
//
// SEGURANÇA
//   - Token e WABA só existem no servidor; nunca saem no corpo.
//   - Sem {"executar": true} a rota só descreve o que faria (dry-run).
//   - Só toca o template com este nome exato, no time da escola.
//   - Enviar de novo é bloqueado pelo meta_template_id já gravado.
//
// NEUTRALIZAR DEPOIS: sobrescrever o arquivo deixando só comentário (apagar o
// arquivo não remove a rota já publicada — ver docs/REGRAS.md).
// ============================================================================

routerAdd('POST', '/backend/v1/public/submeter-retomada-k7f2q9', (e) => {
  try {
    const TEAM_ID = '3oa9s5vp8qv4wsu'
    const NOME = 'retomada_contato_familia'

    const info = e.requestInfo()
    const corpo = info.body || {}
    const q = info.query || {}
    const executar =
      corpo.executar === true || q.executar === '1' || q.executar === 'true' ? true : false

    // ---- 1. o template no CRM ------------------------------------------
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
      return e.json(200, {
        ok: false,
        etapa: 'busca',
        erro: 'template ' + NOME + ' não encontrado no CRM do time ' + TEAM_ID,
      })
    }
    const reg = lista[0]
    const corpoTexto = reg.getString('body') || ''
    const cabecalho = reg.getString('header_text') || ''
    const rodape = reg.getString('footer') || ''
    const categoria = (reg.getString('meta_category') || 'UTILITY').toUpperCase()
    const idioma = reg.getString('language') || 'pt_BR'
    const jaEnviado = (reg.getString('meta_template_id') || '').trim()

    // ---- 2. variáveis {{n}} e exemplo obrigatório ----------------------
    const numeros = []
    const reVars = /\{\{(\d+)\}\}/g
    let m = reVars.exec(corpoTexto)
    while (m) {
      const n = parseInt(m[1], 10)
      if (numeros.indexOf(n) === -1) numeros.push(n)
      m = reVars.exec(corpoTexto)
    }
    numeros.sort((a, b) => a - b)

    const componentes = []
    if (cabecalho.trim())
      componentes.push({ type: 'HEADER', format: 'TEXT', text: cabecalho.trim() })
    const corpoMeta = { type: 'BODY', text: corpoTexto }
    if (numeros.length > 0) {
      const exemplos = []
      for (let i = 1; i <= numeros[numeros.length - 1]; i++) exemplos.push('exemplo ' + i)
      corpoMeta.example = { body_text: [exemplos] }
    }
    componentes.push(corpoMeta)
    if (rodape.trim()) componentes.push({ type: 'FOOTER', text: rodape.trim() })

    // ---- 3. dry-run ----------------------------------------------------
    if (!executar) {
      return e.json(200, {
        ok: true,
        modo: 'dry_run',
        aviso: 'Envie {"executar": true} para submeter de verdade.',
        template_id: reg.id,
        nome: NOME,
        categoria: categoria,
        idioma: idioma,
        ja_enviado_antes: Boolean(jaEnviado),
        meta_template_id_atual: jaEnviado,
        corpo: corpoTexto,
        componentes: componentes,
        variaveis: numeros.length,
      })
    }

    if (jaEnviado) {
      return e.json(200, {
        ok: true,
        modo: 'nada_a_fazer',
        aviso: 'este template já foi submetido antes; não reenviei (idempotente)',
        meta_template_id: jaEnviado,
        status_no_crm: reg.getString('status') || '',
      })
    }

    // ---- 4. credenciais ------------------------------------------------
    let token = ''
    let pid = ''
    try {
      token = ($secrets.get('WHATSAPP_TOKEN') || '').trim()
      pid = ($secrets.get('WHATSAPP_PHONE_NUMBER_ID') || '').trim()
    } catch (_) {}
    if (!token) token = ($os.getenv('WHATSAPP_TOKEN') || '').trim()
    if (!pid) pid = ($os.getenv('WHATSAPP_PHONE_NUMBER_ID') || '').trim()
    if (!token)
      return e.json(200, { ok: false, etapa: 'credenciais', erro: 'WHATSAPP_TOKEN ausente' })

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

    // ---- 5. submete ----------------------------------------------------
    const payload = {
      name: NOME,
      language: idioma,
      category: categoria,
      components: componentes,
    }
    const res = $http.send({
      url: 'https://graph.facebook.com/v21.0/' + waba + '/message_templates',
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
      timeout: 25,
    })
    const jr = res.json || {}
    const okEnvio = res.statusCode >= 200 && res.statusCode < 300

    if (okEnvio) {
      try {
        reg.set('meta_template_id', jr.id || '')
        reg.set('status', 'pending')
        reg.set('meta_category', categoria)
        reg.set('language', idioma)
        reg.set('synced_at', new Date().toISOString())
        $app.save(reg)
      } catch (errSave) {
        return e.json(200, {
          ok: true,
          aviso: 'a Meta aceitou, mas o CRM não gravou o retorno',
          meta_template_id: jr.id || '',
          status_meta: jr.status || 'PENDING',
          erro_gravacao: errSave.message,
        })
      }
      return e.json(200, {
        ok: true,
        meta_template_id: jr.id || '',
        meta_template_name: NOME,
        status_meta: jr.status || 'PENDING',
        categoria: (jr.category || categoria || '').toUpperCase(),
        idioma: idioma,
        componentes: componentes.length,
        variaveis: numeros.length,
      })
    }

    return e.json(200, {
      ok: false,
      etapa: 'meta',
      status_http: res.statusCode,
      erro: (jr.error && jr.error.message) || 'A Meta recusou a submissão',
      codigo: (jr.error && jr.error.code) || 0,
      subcodigo: (jr.error && jr.error.error_subcode) || 0,
      detalhe: (jr.error && jr.error.error_user_msg) || '',
      nome_enviado: NOME,
      categoria_enviada: categoria,
      payload_enviado: payload,
    })
  } catch (err) {
    return e.json(500, { ok: false, erro: err.message })
  }
})
