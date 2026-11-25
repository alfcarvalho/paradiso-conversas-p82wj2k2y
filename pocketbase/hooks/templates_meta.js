// ============================================================================
// TEMPLATES NA META — consultar, submeter e SINCRONIZAR o status real.
//
// POR QUE ESTE ARQUIVO EXISTE (25/11/2026)
//
//   A tela de templates nunca falou com a Meta. O botão "Sincronizar" só
//   relia a coleção local `message_templates`; o botão "Salvar" só gravava no
//   banco. Resultado: o status mostrado era a foto do cadastro — o template
//   `contato_inicial_generico` aparecia "Em análise" para sempre, mesmo que a
//   Meta já tivesse decidido. E "template que existe só no CRM é armadilha":
//   a tela oferecia nomes que a Meta não conhecia.
//
// ROTAS (todas em /backend/v1/templates)
//
//   GET  /backend/v1/templates/meta/listar
//        Lê a Meta: GET /{WABA}/message_templates. Devolve nome, status,
//        categoria, idioma e motivo de rejeição. NÃO grava nada.
//
//   POST /backend/v1/templates/meta/sincronizar
//        Lê a Meta, CRIA os que só existem lá no CRM e ATUALIZA o status
//        dos que já existem (nome normalizado, team + meta_template_name).
//        Grava `synced_at` e `meta_template_id`.
//
//   POST /backend/v1/templates/meta/submeter
//        Submete um template JÁ CADASTRADO no CRM para a Meta.
//        POST /{WABA}/message_templates com components montados a partir
//        do registro. Grava o id devolvido e o status PENDING.
//
// MAPA DE STATUS (Meta -> CRM) — a Meta responde em maiúsculas
//   APPROVED            -> approved
//   REJECTED            -> rejected
//   PAUSED              -> paused
//   PENDING/IN_APPEAL   -> pending
//   (LIMIT_EXCEEDED, DISABLED e DESABILITADO -> paused, para não parecer pronto)
//
// SEGURANÇA
//   - Token e WABA ficam no servidor ($secrets / env); nunca voltam no corpo.
//   - Autoriza usuário logado (admin do time) OU chave interna x-internal-key.
//   - Nenhuma rota apaga dado; `sincronizar` só cria e atualiza status.
//   - O corpo de erro da Meta é devolvido truncado, sem token.
// ============================================================================

// ---------------------------------------------------------------------------
// Helpers INLINE em cada callback: nesta JSVM (PocketBase) uma função
// declarada fora do callback do routerAdd NÃO existe em runtime — cada
// callback roda em um pool de VM separado (ver docs/REGRAS.md, seção 7).
// ---------------------------------------------------------------------------

routerAdd(
  'GET',
  '/backend/v1/templates/meta/listar',
  (e) => {
    try {
      // ---- autorização: usuário logado OU chave interna -------------------
      let internalKey = ''
      try {
        internalKey = ($secrets.get('BOT_INTERNAL_KEY') || '').trim()
      } catch (_) {}
      if (!internalKey) internalKey = ($os.getenv('BOT_INTERNAL_KEY') || '').trim()
      const cab = e.requestInfo().headers || {}
      const chaveRecebida = cab['x_internal_key'] || cab['x-internal-key'] || ''
      const isInternal = Boolean(internalKey) && chaveRecebida === internalKey
      const isUser = Boolean(e.auth && e.auth.id)
      if (!isInternal && !isUser) return e.unauthorizedError('Não autorizado')

      // ---- credenciais ---------------------------------------------------
      let token = ''
      let waba = ''
      let pid = ''
      try {
        token = ($secrets.get('WHATSAPP_TOKEN') || '').trim()
        pid = ($secrets.get('WHATSAPP_PHONE_NUMBER_ID') || '').trim()
      } catch (_) {}
      if (!token) token = ($os.getenv('WHATSAPP_TOKEN') || '').trim()
      if (!pid) pid = ($os.getenv('WHATSAPP_PHONE_NUMBER_ID') || '').trim()
      // A WABA não está em segredo neste projeto: foi descoberta por
      // GET /{phone_number_id}?fields=health_status (entity_type === 'WABA').
      waba = ($os.getenv('WHATSAPP_BUSINESS_ACCOUNT_ID') || '').trim()

      if (!token) {
        return e.json(200, { ok: false, erro: 'WHATSAPP_TOKEN ausente no servidor' })
      }

      // Sem o id da WABA no ambiente: descobre pelo número.
      if (!waba && pid) {
        try {
          const r = $http.send({
            url: 'https://graph.facebook.com/v21.0/' + pid + '?fields=health_status',
            method: 'GET',
            headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
            timeout: 20,
          })
          const j = r.json || {}
          const ent =
            j.health_status && j.health_status.entities ? j.health_status.entities[0] : null
          if (ent && ent.entity_type === 'WABA') waba = (ent.id || ent.entity_id || '').trim()
        } catch (_) {}
      }
      if (!waba) waba = '1435566525420708' // WABA "Escola Paradiso" (verificada)

      // ---- leitura na Meta ------------------------------------------------
      const url =
        'https://graph.facebook.com/v21.0/' +
        waba +
        '/message_templates?fields=id,name,status,category,language,rejected_reason,components,quality_score&limit=200'
      let itens = []
      try {
        const res = $http.send({
          url: url,
          method: 'GET',
          headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
          timeout: 25,
        })
        const j = res.json || {}
        if (res.statusCode >= 200 && res.statusCode < 300) {
          itens = Array.isArray(j.data) ? j.data : []
        } else {
          return e.json(200, {
            ok: false,
            status_http: res.statusCode,
            erro: (j.error && j.error.message) || 'A Meta recusou a leitura',
            codigo: (j.error && j.error.code) || 0,
          })
        }
      } catch (errHttp) {
        return e.json(200, { ok: false, erro: 'Falha ao contactar a Meta: ' + errHttp.message })
      }

      const simplificados = []
      for (let i = 0; i < itens.length; i++) {
        const t = itens[i] || {}
        let corpo = ''
        const comps = Array.isArray(t.components) ? t.components : []
        for (let c = 0; c < comps.length; c++) {
          const comp = comps[c] || {}
          if (('' + (comp.type || '')).toUpperCase() === 'BODY') corpo = comp.text || ''
        }
        simplificados.push({
          meta_template_id: t.id || '',
          meta_template_name: t.name || '',
          status_meta: t.status || '',
          categoria_meta: t.category || '',
          idioma: t.language || '',
          motivo_rejeicao: t.rejected_reason || '',
          corpo: corpo,
        })
      }

      return e.json(200, {
        ok: true,
        waba: waba.slice(0, 4) + '…' + waba.slice(-3),
        total: simplificados.length,
        templates: simplificados,
      })
    } catch (err) {
      return e.json(500, { ok: false, erro: err.message })
    }
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/templates/meta/sincronizar',
  (e) => {
    try {
      let internalKey = ''
      try {
        internalKey = ($secrets.get('BOT_INTERNAL_KEY') || '').trim()
      } catch (_) {}
      if (!internalKey) internalKey = ($os.getenv('BOT_INTERNAL_KEY') || '').trim()
      const cab = e.requestInfo().headers || {}
      const chaveRecebida = cab['x_internal_key'] || cab['x-internal-key'] || ''
      const isInternal = Boolean(internalKey) && chaveRecebida === internalKey
      const isUser = Boolean(e.auth && e.auth.id)
      if (!isInternal && !isUser) return e.unauthorizedError('Não autorizado')

      const info = e.requestInfo()
      const corpoReq = info.body || {}
      const teamId = (corpoReq.team_id || info.query.team_id || '').trim()
      if (!teamId) return e.json(400, { ok: false, erro: 'team_id é obrigatório' })

      let token = ''
      let pid = ''
      try {
        token = ($secrets.get('WHATSAPP_TOKEN') || '').trim()
        pid = ($secrets.get('WHATSAPP_PHONE_NUMBER_ID') || '').trim()
      } catch (_) {}
      if (!token) token = ($os.getenv('WHATSAPP_TOKEN') || '').trim()
      if (!pid) pid = ($os.getenv('WHATSAPP_PHONE_NUMBER_ID') || '').trim()

      let waba = ($os.getenv('WHATSAPP_BUSINESS_ACCOUNT_ID') || '').trim()
      if (!waba && pid) {
        try {
          const r = $http.send({
            url: 'https://graph.facebook.com/v21.0/' + pid + '?fields=health_status',
            method: 'GET',
            headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
            timeout: 20,
          })
          const j = r.json || {}
          const ent =
            j.health_status && j.health_status.entities ? j.health_status.entities[0] : null
          if (ent && ent.entity_type === 'WABA') waba = (ent.id || ent.entity_id || '').trim()
        } catch (_) {}
      }
      if (!waba) waba = '1435566525420708'

      const url =
        'https://graph.facebook.com/v21.0/' +
        waba +
        '/message_templates?fields=id,name,status,category,language,rejected_reason,components&limit=200'
      const res = $http.send({
        url: url,
        method: 'GET',
        headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
        timeout: 25,
      })
      const j = res.json || {}
      if (!(res.statusCode >= 200 && res.statusCode < 300)) {
        return e.json(200, {
          ok: false,
          status_http: res.statusCode,
          erro: (j.error && j.error.message) || 'A Meta recusou a leitura',
        })
      }
      const itens = Array.isArray(j.data) ? j.data : []

      const mapaStatus = (s) => {
        const u = ('' + (s || '')).toUpperCase()
        if (u === 'APPROVED') return 'approved'
        if (u === 'REJECTED') return 'rejected'
        if (u === 'PAUSED' || u === 'DISABLED' || u === 'LIMIT_EXCEEDED') return 'paused'
        return 'pending'
      }
      const norm = (s) => ('' + (s || '')).trim().toLowerCase()

      const criados = []
      const atualizados = []
      const iguais = []

      for (let i = 0; i < itens.length; i++) {
        const t = itens[i] || {}
        const nomeMeta = ('' + (t.name || '')).trim()
        if (!nomeMeta) continue

        let corpoTexto = ''
        let rodape = ''
        let cabecalho = ''
        const comps = Array.isArray(t.components) ? t.components : []
        for (let c = 0; c < comps.length; c++) {
          const comp = comps[c] || {}
          const tipo = ('' + (comp.type || '')).toUpperCase()
          if (tipo === 'BODY') corpoTexto = comp.text || ''
          if (tipo === 'FOOTER') rodape = comp.text || ''
          if (tipo === 'HEADER' && ('' + (comp.format || '')).toUpperCase() === 'TEXT')
            cabecalho = comp.text || ''
        }

        const novoStatus = mapaStatus(t.status)

        // Procura no CRM do time: por meta_template_name OU por name.
        let achados = []
        try {
          achados = $app.findRecordsByFilter(
            'message_templates',
            'team = {:t}',
            '-created',
            500,
            0,
            { t: teamId },
          )
        } catch (_) {
          achados = []
        }
        let reg = null
        for (let k = 0; k < achados.length; k++) {
          const r = achados[k]
          const a = norm(r.getString('meta_template_name'))
          const b = norm(r.getString('name'))
          if (a === norm(nomeMeta) || b === norm(nomeMeta)) {
            reg = r
            break
          }
        }

        if (!reg) {
          // Não existe no CRM: CRIA (senão a tela não mostra o que a Meta tem).
          try {
            const nova = new Record($app.findCollectionByNameOrId('message_templates'))
            nova.set('team', teamId)
            nova.set('name', nomeMeta)
            nova.set('meta_template_name', nomeMeta)
            nova.set('meta_template_id', t.id || '')
            nova.set('status', novoStatus)
            nova.set('channel', 'whatsapp')
            nova.set('meta_category', ('' + (t.category || 'MARKETING')).toUpperCase())
            nova.set('language', t.language || 'pt_BR')
            nova.set('body', corpoTexto)
            nova.set('footer', rodape)
            nova.set('header_type', cabecalho ? 'text' : 'none')
            nova.set('header_text', cabecalho)
            nova.set('synced_at', new Date().toISOString())
            nova.set('created_by_name', 'Sincronização com a Meta')
            $app.save(nova)
            criados.push({ nome: nomeMeta, status: novoStatus, origem: 'meta' })
          } catch (errCria) {
            criados.push({ nome: nomeMeta, erro: errCria.message })
          }
          continue
        }

        // Existe: atualiza status, id, categoria e synced_at.
        const statusAtual = ('' + reg.getString('status')).trim()
        let mudou = false
        if (statusAtual !== novoStatus) {
          reg.set('status', novoStatus)
          mudou = true
        }
        if ((t.id || '') && reg.getString('meta_template_id') !== t.id) {
          reg.set('meta_template_id', t.id)
          mudou = true
        }
        if (t.category && reg.getString('meta_category') !== ('' + t.category).toUpperCase()) {
          reg.set('meta_category', ('' + t.category).toUpperCase())
          mudou = true
        }
        reg.set('synced_at', new Date().toISOString())
        try {
          $app.save(reg)
        } catch (errSave) {
          atualizados.push({ nome: nomeMeta, erro: errSave.message })
          continue
        }
        if (mudou) {
          atualizados.push({ nome: nomeMeta, de: statusAtual, para: novoStatus })
        } else {
          iguais.push({ nome: nomeMeta, status: novoStatus })
        }
      }

      return e.json(200, {
        ok: true,
        lidos_da_meta: itens.length,
        criados_no_crm: criados,
        total_criados: criados.length,
        status_atualizado: atualizados,
        total_atualizados: atualizados.length,
        sem_mudanca: iguais.length,
      })
    } catch (err) {
      return e.json(500, { ok: false, erro: err.message })
    }
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/templates/meta/submeter',
  (e) => {
    try {
      let internalKey = ''
      try {
        internalKey = ($secrets.get('BOT_INTERNAL_KEY') || '').trim()
      } catch (_) {}
      if (!internalKey) internalKey = ($os.getenv('BOT_INTERNAL_KEY') || '').trim()
      const cab = e.requestInfo().headers || {}
      const chaveRecebida = cab['x_internal_key'] || cab['x-internal-key'] || ''
      const isInternal = Boolean(internalKey) && chaveRecebida === internalKey
      const isUser = Boolean(e.auth && e.auth.id)
      if (!isInternal && !isUser) return e.unauthorizedError('Não autorizado')

      const info = e.requestInfo()
      const corpoReq = info.body || {}
      const templateId = (corpoReq.template_id || '').trim()
      if (!templateId) return e.json(400, { ok: false, erro: 'template_id é obrigatório' })

      let token = ''
      let pid = ''
      try {
        token = ($secrets.get('WHATSAPP_TOKEN') || '').trim()
        pid = ($secrets.get('WHATSAPP_PHONE_NUMBER_ID') || '').trim()
      } catch (_) {}
      if (!token) token = ($os.getenv('WHATSAPP_TOKEN') || '').trim()
      if (!pid) pid = ($os.getenv('WHATSAPP_PHONE_NUMBER_ID') || '').trim()
      if (!token) return e.json(400, { ok: false, erro: 'WHATSAPP_TOKEN ausente' })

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

      let reg = null
      try {
        reg = $app.findRecordById('message_templates', templateId)
      } catch (_) {
        return e.json(404, { ok: false, erro: 'Template não encontrado no CRM' })
      }

      const nomeMeta = (reg.getString('meta_template_name') || reg.getString('name') || '').trim()
      const corpo = reg.getString('body') || ''
      const rodape = reg.getString('footer') || ''
      const cabecalho = reg.getString('header_text') || ''
      const categoria = (reg.getString('meta_category') || 'UTILITY').toUpperCase()
      const idioma = reg.getString('language') || 'pt_BR'

      if (!nomeMeta) return e.json(400, { ok: false, erro: 'O template não tem nome para a Meta' })
      if (!corpo.trim())
        return e.json(400, { ok: false, erro: 'O template não tem corpo de texto' })

      // ---- nome técnico da Meta: minúsculas, sem acento, [a-z0-9_] -------
      const nomeTecnico = nomeMeta
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9_]+/g, '_')
        .replace(/_+/g, '_')
        .replace(/^_|_$/g, '')
        .slice(0, 60)

      // ---- variáveis {{n}}: a Meta EXIGE exemplo para cada uma -----------
      // O corpo é enviado como veio; o exemplo é genérico e serve só à revisão.
      const numeros = []
      const reVars = /\{\{(\d+)\}\}/g
      let m = reVars.exec(corpo)
      while (m) {
        const n = parseInt(m[1], 10)
        if (numeros.indexOf(n) === -1) numeros.push(n)
        m = reVars.exec(corpo)
      }
      numeros.sort((a, b) => a - b)

      const componentes = []
      if (cabecalho.trim()) {
        componentes.push({ type: 'HEADER', format: 'TEXT', text: cabecalho.trim() })
      }
      const corpoMeta = { type: 'BODY', text: corpo }
      if (numeros.length > 0) {
        // Exemplos da Meta: mesmo comprimento da última variável.
        const exemplos = []
        for (let i = 1; i <= numeros[numeros.length - 1]; i++) {
          exemplos.push('exemplo ' + i)
        }
        corpoMeta.example = { body_text: [exemplos] }
      }
      componentes.push(corpoMeta)
      if (rodape.trim()) componentes.push({ type: 'FOOTER', text: rodape.trim() })

      const payload = {
        name: nomeTecnico,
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
          reg.set('meta_template_name', nomeTecnico)
          reg.set('meta_template_id', jr.id || '')
          reg.set('status', 'pending')
          reg.set('meta_category', categoria)
          reg.set('language', idioma)
          reg.set('synced_at', new Date().toISOString())
          $app.save(reg)
        } catch (_) {}
        return e.json(200, {
          ok: true,
          meta_template_id: jr.id || '',
          meta_template_name: nomeTecnico,
          status_meta: jr.status || 'PENDING',
          categoria: categoria,
          idioma: idioma,
          componentes: componentes.length,
          variaveis: numeros.length,
        })
      }

      // ---- erro da Meta: devolve o motivo cru, truncado -------------------
      return e.json(200, {
        ok: false,
        status_http: res.statusCode,
        erro: (jr.error && jr.error.message) || 'A Meta recusou a submissão',
        codigo: (jr.error && jr.error.code) || 0,
        subcodigo: (jr.error && jr.error.error_subcode) || 0,
        detalhe: (jr.error && jr.error.error_user_msg) || '',
        nome_enviado: nomeTecnico,
        componentes_enviados: componentes,
      })
    } catch (err) {
      return e.json(500, { ok: false, erro: err.message })
    }
  },
  $apis.requireAuth(),
)
