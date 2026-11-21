// Resolve uma segmentação em contatos reais + dispara campanha.
//
// POST /backend/v1/segments/resolve
//   Body: { team_id, filters?, segment_id?, preview?: bool }
//   Devolve a contagem e uma amostra dos contatos que casam com os filtros.
//
// POST /backend/v1/campaigns/start
//   Body: { team_id, campaign_id }
//   Materializa os destinatários (campaign_recipients) e dispara pela Graph API
//   usando TEMPLATE (não texto livre), porque fora da janela de 24h só template
//   é aceito pela Meta.
//
// Filtros aceitos em `filters`:
//   { tags: [id...], wallets: [id...], states: ['DF','SP'], cities: ['Guará'],
//     created_from: 'YYYY-MM-DD', created_to: 'YYYY-MM-DD', has_phone: true,
//     only_opt_in: true, exclude_tags: [id...], grade: 'Infantil 4' }

// ---------------------------------------------------------------------------
// resolve
// ---------------------------------------------------------------------------
routerAdd('POST', '/backend/v1/segments/resolve', (e) => {
  try {
    let internalKey = ''
    try {
      internalKey = $secrets.get('BOT_INTERNAL_KEY') || ''
    } catch (_) {
      internalKey = ''
    }
    if (!internalKey) {
      try {
        internalKey = $os.getenv('BOT_INTERNAL_KEY') || ''
      } catch (_) {}
    }
    const hh = e.requestInfo().headers || {}
    const providedKey = hh['x_internal_key'] || hh['x-internal-key'] || ''
    const isInternal = Boolean(internalKey) && providedKey === internalKey
    const isUser = Boolean(e.auth && e.auth.id)
    if (!isInternal && !isUser) return e.unauthorizedError('Não autorizado')

    const body = e.requestInfo().body || {}
    const teamId = (body.team_id || '').trim()
    if (!teamId) return e.badRequestError('team_id é obrigatório')

    const limpar = (p) => (p ? ('' + p).replace(/\D/g, '') : '')
    const toE164 = (raw) => {
      let d = limpar(raw)
      if (!d) return ''
      if (d.length === 10 || d.length === 11) d = '55' + d
      else if (d.indexOf('0') === 0) d = '55' + d.replace(/^0+/, '')
      return d
    }

    // DDD -> UF (para filtrar por estado sem depender do campo do contato)
    const DDD_UF = {
      11: 'SP',
      12: 'SP',
      13: 'SP',
      14: 'SP',
      15: 'SP',
      16: 'SP',
      17: 'SP',
      18: 'SP',
      19: 'SP',
      21: 'RJ',
      22: 'RJ',
      24: 'RJ',
      27: 'ES',
      28: 'ES',
      31: 'MG',
      32: 'MG',
      33: 'MG',
      34: 'MG',
      35: 'MG',
      37: 'MG',
      38: 'MG',
      41: 'PR',
      42: 'PR',
      43: 'PR',
      44: 'PR',
      45: 'PR',
      46: 'PR',
      47: 'SC',
      48: 'SC',
      49: 'SC',
      51: 'RS',
      53: 'RS',
      54: 'RS',
      55: 'RS',
      61: 'DF',
      62: 'GO',
      63: 'TO',
      64: 'GO',
      65: 'MT',
      66: 'MT',
      67: 'MS',
      68: 'AC',
      69: 'RO',
      71: 'BA',
      73: 'BA',
      74: 'BA',
      75: 'BA',
      77: 'BA',
      79: 'SE',
      81: 'PE',
      82: 'AL',
      83: 'PB',
      84: 'RN',
      85: 'CE',
      86: 'PI',
      87: 'PE',
      88: 'CE',
      89: 'PI',
      91: 'PA',
      92: 'AM',
      93: 'PA',
      94: 'PA',
      95: 'RR',
      96: 'AP',
      97: 'AM',
      98: 'MA',
      99: 'MA',
    }

    // filtros: explícitos ou os da segmentação salva
    let f = body.filters || null
    let segmentId = (body.segment_id || '').trim()

    // Normaliza: campo JSON do PocketBase pode chegar como objeto do Go, no qual
    // Array.isArray() devolve false — e aí os filtros seriam silenciosamente
    // ignorados, devolvendo a base inteira. Passar por JSON sempre resolve.
    // O campo JSON do PocketBase chega como []byte (array de números), não como
    // objeto: JSON.stringify produziria "[123,34,...]". Aqui decodificamos os
    // bytes (UTF-8) antes de interpretar.
    const bytesParaTexto = (arr) => {
      let s = ''
      let i = 0
      while (i < arr.length) {
        const b = arr[i]
        if (b < 0x80) {
          s += String.fromCharCode(b)
          i += 1
        } else if (b >= 0xc0 && b < 0xe0 && i + 1 < arr.length) {
          s += String.fromCharCode(((b & 0x1f) << 6) | (arr[i + 1] & 0x3f))
          i += 2
        } else if (b >= 0xe0 && b < 0xf0 && i + 2 < arr.length) {
          s += String.fromCharCode(
            ((b & 0x0f) << 12) | ((arr[i + 1] & 0x3f) << 6) | (arr[i + 2] & 0x3f),
          )
          i += 3
        } else if (b >= 0xf0 && i + 3 < arr.length) {
          const cp =
            ((b & 0x07) << 18) |
            ((arr[i + 1] & 0x3f) << 12) |
            ((arr[i + 2] & 0x3f) << 6) |
            (arr[i + 3] & 0x3f)
          const off = cp - 0x10000
          s += String.fromCharCode(0xd800 + (off >> 10), 0xdc00 + (off & 0x3ff))
          i += 4
        } else {
          i += 1
        }
      }
      return s
    }

    const normalizar = (obj) => {
      if (obj === null || obj === undefined || obj === '') return {}
      try {
        // []byte vindo do Go
        if (Array.isArray(obj)) {
          if (obj.length === 0) return {}
          let soNumeros = true
          for (let i = 0; i < obj.length; i++) {
            if (typeof obj[i] !== 'number') {
              soNumeros = false
              break
            }
          }
          if (!soNumeros) return {}
          return JSON.parse(bytesParaTexto(obj))
        }
        if (typeof obj === 'string') return JSON.parse(obj)
        return JSON.parse(JSON.stringify(obj))
      } catch (_) {
        return {}
      }
    }

    // A segmentação salva manda: se veio segment_id, os filtros dela é que valem.
    // (antes, um `filters` vazio vindo do cliente bloqueava a leitura da segmentação
    //  e a base inteira era devolvida)
    if (segmentId) {
      try {
        const seg = $app.findRecordById('segments', segmentId)
        f = normalizar(seg.get('filters'))
      } catch (_) {
        f = normalizar(f)
      }
    } else {
      f = normalizar(f)
    }

    const tagIds = Array.isArray(f.tags) ? f.tags : []
    const walletIds = Array.isArray(f.wallets) ? f.wallets : []
    const excludeTags = Array.isArray(f.exclude_tags) ? f.exclude_tags : []
    const estados = Array.isArray(f.states) ? f.states.map((x) => ('' + x).toUpperCase()) : []
    const cidades = Array.isArray(f.cities) ? f.cities.map((x) => ('' + x).toLowerCase()) : []

    const deals = $app.findRecordsByFilter('deals', 'team = {:t}', '-created', 20000, 0, {
      t: teamId,
    })

    const contatos = []
    const vistos = {}

    for (let i = 0; i < deals.length; i++) {
      const d = deals[i]
      const tel = toE164(d.getString('contact_phone'))
      if (!tel) continue

      // dedup por telefone
      const chave = tel.slice(-8)
      if (vistos[chave]) continue

      // etiquetas
      let tagsDoContato = []
      try {
        const raw = d.get('tags')
        tagsDoContato = Array.isArray(raw) ? raw : []
      } catch (_) {
        tagsDoContato = []
      }

      if (tagIds.length > 0) {
        let temAlguma = false
        for (let k = 0; k < tagIds.length; k++) {
          if (tagsDoContato.indexOf(tagIds[k]) !== -1) {
            temAlguma = true
            break
          }
        }
        if (!temAlguma) continue
      }

      if (excludeTags.length > 0) {
        let temExcluida = false
        for (let k = 0; k < excludeTags.length; k++) {
          if (tagsDoContato.indexOf(excludeTags[k]) !== -1) {
            temExcluida = true
            break
          }
        }
        if (temExcluida) continue
      }

      // carteira
      if (walletIds.length > 0) {
        let carteira = ''
        try {
          carteira = d.getString('wallet') || ''
        } catch (_) {
          carteira = ''
        }
        if (walletIds.indexOf(carteira) === -1) continue
      }

      // período de criação
      const criado = (d.getString('created') || '').substring(0, 10)
      if (f.created_from && criado < f.created_from) continue
      if (f.created_to && criado > f.created_to) continue

      // estado pelo DDD
      if (estados.length > 0) {
        const ddd = tel.substring(2, 4)
        const uf = DDD_UF[Number(ddd)] || ''
        if (estados.indexOf(uf) === -1) continue
      }

      // cidade (campo company/notes não é confiável: usa o texto do contato)
      if (cidades.length > 0) {
        const alvo = (
          (d.getString('company') || '') +
          ' ' +
          (d.getString('notes') || '') +
          ' ' +
          (d.getString('contact_name') || '')
        ).toLowerCase()
        let achou = false
        for (let k = 0; k < cidades.length; k++) {
          if (alvo.indexOf(cidades[k]) !== -1) {
            achou = true
            break
          }
        }
        if (!achou) continue
      }

      // série
      if (f.grade) {
        const g = (d.getString('grade') || '').toLowerCase()
        if (g.indexOf(('' + f.grade).toLowerCase()) === -1) continue
      }

      vistos[chave] = true
      contatos.push({
        id: d.id,
        name: d.getString('contact_name') || d.getString('title') || '',
        phone: tel,
        wallet: d.getString('wallet') || '',
        tags: tagsDoContato,
      })
    }

    // grava a contagem na segmentação, quando veio uma salva
    if (segmentId) {
      try {
        const seg = $app.findRecordById('segments', segmentId)
        seg.set('contacts_count', contatos.length)
        seg.set(
          'last_resolved_at',
          new Date().toISOString().replace('T', ' ').substring(0, 19) + 'Z',
        )
        $app.save(seg)
      } catch (_) {}
    }

    const amostra = body.preview === true ? contatos.slice(0, 200) : []

    return e.json(200, {
      success: true,
      count: contatos.length,
      sample: amostra,
    })
  } catch (err) {
    console.log('segments/resolve erro:', err.message)
    return e.json(500, { success: false, error: err.message })
  }
})

// ---------------------------------------------------------------------------
// campaigns/start — materializa destinatários e dispara por template
// ---------------------------------------------------------------------------
routerAdd('POST', '/backend/v1/campaigns/start', (e) => {
  try {
    let internalKey = ''
    try {
      internalKey = $secrets.get('BOT_INTERNAL_KEY') || ''
    } catch (_) {
      internalKey = ''
    }
    if (!internalKey) {
      try {
        internalKey = $os.getenv('BOT_INTERNAL_KEY') || ''
      } catch (_) {}
    }
    const hh = e.requestInfo().headers || {}
    const providedKey = hh['x_internal_key'] || hh['x-internal-key'] || ''
    const isInternal = Boolean(internalKey) && providedKey === internalKey
    const isUser = Boolean(e.auth && e.auth.id)
    if (!isInternal && !isUser) return e.unauthorizedError('Não autorizado')

    const body = e.requestInfo().body || {}
    const teamId = (body.team_id || '').trim()
    const campaignId = (body.campaign_id || '').trim()
    const dryRun = body.dry_run === true
    if (!teamId || !campaignId) return e.badRequestError('team_id e campaign_id são obrigatórios')

    const camp = $app.findRecordById('campaigns', campaignId)

    // template
    let tpl = null
    try {
      tpl = $app.findRecordById('message_templates', camp.getString('template'))
    } catch (_) {
      return e.badRequestError('Campanha sem template válido')
    }
    if (tpl.getString('status') !== 'approved') {
      return e.badRequestError('O template precisa estar APROVADO na Meta para ser disparado')
    }

    // credenciais
    let token = ''
    let phoneNumberId = ''
    try {
      token = $secrets.get('WHATSAPP_TOKEN') || ''
    } catch (_) {}
    if (!token) {
      try {
        token = $os.getenv('WHATSAPP_TOKEN') || ''
      } catch (_) {}
    }
    try {
      // CAMPANHA sai pelo FIXO (61 3199-9680) — ver comentário em /campaigns/test.
      phoneNumberId =
        $secrets.get('WHATSAPP_PHONE_NUMBER_ID_CAMPANHA') ||
        $secrets.get('WHATSAPP_PHONE_NUMBER_ID') ||
        ''
    } catch (_) {}
    if (!phoneNumberId) {
      try {
        phoneNumberId = $os.getenv('WHATSAPP_PHONE_NUMBER_ID') || ''
      } catch (_) {}
    }
    if (!token || !phoneNumberId) {
      try {
        const cfg = $app.findRecordsByFilter('whatsapp_settings', 'team = {:t}', '-updated', 1, 0, {
          t: teamId,
        })
        if (cfg.length > 0) {
          if (!token) token = cfg[0].getString('access_token')
          if (!phoneNumberId) phoneNumberId = cfg[0].getString('phone_number_id')
        }
      } catch (_) {}
    }
    // No modo simulação não precisa de credencial: o objetivo é só mostrar
    // quantos contatos seriam atingidos antes de qualquer envio real.
    // PAUSA GLOBAL DE AUTOMAÇÕES (0073): com automations_enabled=false no time,
    // campanha NÃO dispara — nem real, nem modo dry-run "de verdade". dry_run
    // (simulação de contagem) continua permitida: não chama a Meta.
    if (!dryRun) {
      let automacoesLigadas = false
      try {
        automacoesLigadas =
          $app.findRecordById('teams', teamId).getBool('automations_enabled') === true
      } catch (_) {
        automacoesLigadas = false
      }
      if (!automacoesLigadas) {
        console.log(
          'campaigns/start bloqueado — automations_enabled=false (pausa global) no time ' + teamId,
        )
        return e.json(403, {
          success: false,
          code: 'AUTOMATIONS_PAUSED',
          error:
            'Automações suspensas (automations_enabled=false): nenhuma campanha foi disparada.',
        })
      }
    }

    if (dryRun) {
      // segue para montar os destinatários
    } else if (!token || !phoneNumberId) {
      return e.json(400, {
        success: false,
        code: 'META_CREDENTIALS_NOT_CONFIGURED',
        error:
          'Faltam WHATSAPP_TOKEN e WHATSAPP_PHONE_NUMBER_ID nos secrets. Sem isso não há como disparar campanha.',
      })
    }

    // destinatários já materializados ou resolve a segmentação agora
    let destinatarios = $app.findRecordsByFilter(
      'campaign_recipients',
      'campaign = {:c}',
      '-created',
      50000,
      0,
      { c: campaignId },
    )

    // SEMPRE re-resolve a partir do segmento atual. Antes so resolvia quando
    // nao havia destinatarios gravados, entao mudar o filtro do segmento nao
    // tinha efeito: a campanha continuava disparando para a lista antiga
    // (mostrava 632 quando o segmento ja estava filtrado para o DF).
    // A lista anterior e apagada antes de reconstruir, para nao misturar.
    {
      if (!dryRun && destinatarios.length > 0) {
        for (let k = 0; k < destinatarios.length; k++) {
          try {
            $app.delete(destinatarios[k])
          } catch (_) {}
        }
      }
      // resolve inline (mesma lógica do /segments/resolve, simplificada)
      const limpar = (p) => (p ? ('' + p).replace(/\D/g, '') : '')
      const toE164 = (raw) => {
        let d = limpar(raw)
        if (!d) return ''
        if (d.length === 10 || d.length === 11) d = '55' + d
        else if (d.indexOf('0') === 0) d = '55' + d.replace(/^0+/, '')
        return d
      }

      let segFilters = {}
      const segId = camp.getString('segment')
      if (segId) {
        try {
          const seg = $app.findRecordById('segments', segId)
          // O campo JSON chega como []byte — decodifica os bytes UTF-8.
          const bruto = seg.get('filters')
          if (Array.isArray(bruto) && bruto.length > 0 && typeof bruto[0] === 'number') {
            let s = ''
            let i = 0
            while (i < bruto.length) {
              const b = bruto[i]
              if (b < 0x80) {
                s += String.fromCharCode(b)
                i += 1
              } else if (b >= 0xc0 && b < 0xe0 && i + 1 < bruto.length) {
                s += String.fromCharCode(((b & 0x1f) << 6) | (bruto[i + 1] & 0x3f))
                i += 2
              } else if (b >= 0xe0 && b < 0xf0 && i + 2 < bruto.length) {
                s += String.fromCharCode(
                  ((b & 0x0f) << 12) | ((bruto[i + 1] & 0x3f) << 6) | (bruto[i + 2] & 0x3f),
                )
                i += 3
              } else {
                i += 1
              }
            }
            segFilters = JSON.parse(s)
          } else if (typeof bruto === 'string') {
            segFilters = JSON.parse(bruto)
          } else {
            segFilters = JSON.parse(JSON.stringify(bruto || {}))
          }
        } catch (_) {
          segFilters = {}
        }
      }

      const tagIds = Array.isArray(segFilters.tags) ? segFilters.tags : []
      const walletIds = Array.isArray(segFilters.wallets) ? segFilters.wallets : []
      // ATENCAO: esta copia do filtro precisa acompanhar o /segments/resolve.
      // Antes ela so lia tags e wallets, entao uma segmentacao de "leads do DF"
      // disparava para o Brasil inteiro sem avisar. Mantenha os dois em sincronia.
      const excludeTags = Array.isArray(segFilters.exclude_tags) ? segFilters.exclude_tags : []
      const estados = Array.isArray(segFilters.states)
        ? segFilters.states.map((x) => ('' + x).toUpperCase())
        : []
      const cidades = Array.isArray(segFilters.cities)
        ? segFilters.cities.map((x) => ('' + x).toLowerCase())
        : []
      const DDD_UF_DISP = {
        11: 'SP',
        12: 'SP',
        13: 'SP',
        14: 'SP',
        15: 'SP',
        16: 'SP',
        17: 'SP',
        18: 'SP',
        19: 'SP',
        21: 'RJ',
        22: 'RJ',
        24: 'RJ',
        27: 'ES',
        28: 'ES',
        31: 'MG',
        32: 'MG',
        33: 'MG',
        34: 'MG',
        35: 'MG',
        37: 'MG',
        38: 'MG',
        41: 'PR',
        42: 'PR',
        43: 'PR',
        44: 'PR',
        45: 'PR',
        46: 'PR',
        47: 'SC',
        48: 'SC',
        49: 'SC',
        51: 'RS',
        53: 'RS',
        54: 'RS',
        55: 'RS',
        61: 'DF',
        62: 'GO',
        63: 'TO',
        64: 'GO',
        65: 'MT',
        66: 'MT',
        67: 'MS',
        68: 'AC',
        69: 'RO',
        71: 'BA',
        73: 'BA',
        74: 'BA',
        75: 'BA',
        77: 'BA',
        79: 'SE',
        81: 'PE',
        82: 'AL',
        83: 'PB',
        84: 'RN',
        85: 'CE',
        86: 'PI',
        87: 'PE',
        88: 'CE',
        89: 'PI',
        91: 'PA',
        92: 'AM',
        93: 'PA',
        94: 'PA',
        95: 'RR',
        96: 'AP',
        97: 'AM',
        98: 'MA',
        99: 'MA',
      }

      const deals = $app.findRecordsByFilter('deals', 'team = {:t}', '-created', 20000, 0, {
        t: teamId,
      })
      const vistos = {}
      const simulados = []
      const recCol = $app.findCollectionByNameOrId('campaign_recipients')

      for (let i = 0; i < deals.length; i++) {
        const d = deals[i]
        const tel = toE164(d.getString('contact_phone'))
        if (!tel) continue
        const chave = tel.slice(-8)
        if (vistos[chave]) continue

        let tagsDoContato = []
        try {
          const raw = d.get('tags')
          tagsDoContato = Array.isArray(raw) ? raw : []
        } catch (_) {}

        if (tagIds.length > 0) {
          let ok = false
          for (let k = 0; k < tagIds.length; k++) {
            if (tagsDoContato.indexOf(tagIds[k]) !== -1) {
              ok = true
              break
            }
          }
          if (!ok) continue
        }

        if (walletIds.length > 0) {
          if (walletIds.indexOf(d.getString('wallet')) === -1) continue
        }

        if (excludeTags.length > 0) {
          let excluido = false
          for (let k = 0; k < excludeTags.length; k++) {
            if (tagsDoContato.indexOf(excludeTags[k]) !== -1) {
              excluido = true
              break
            }
          }
          if (excluido) continue
        }

        // estado pelo DDD
        if (estados.length > 0) {
          const uf = DDD_UF_DISP[Number(tel.substring(2, 4))] || ''
          if (estados.indexOf(uf) === -1) continue
        }

        // cidade (texto do contato)
        if (cidades.length > 0) {
          const alvo = (
            (d.getString('company') || '') +
            ' ' +
            (d.getString('notes') || '') +
            ' ' +
            (d.getString('contact_name') || '')
          ).toLowerCase()
          let achou = false
          for (let k = 0; k < cidades.length; k++) {
            if (alvo.indexOf(cidades[k]) !== -1) {
              achou = true
              break
            }
          }
          if (!achou) continue
        }

        vistos[chave] = true

        // na simulacao apenas conta, nao grava
        if (dryRun) {
          simulados.push(tel)
          continue
        }

        try {
          const rec = new Record(recCol)
          rec.set('team', teamId)
          rec.set('campaign', campaignId)
          rec.set('deal', d.id)
          rec.set('phone', tel)
          rec.set('contact_name', d.getString('contact_name') || d.getString('title') || '')
          rec.set('status', 'pending')
          $app.save(rec)
        } catch (_) {}
      }

      if (dryRun) {
        destinatarios = simulados.map((t) => ({ _simulado: t }))
      } else {
        destinatarios = $app.findRecordsByFilter(
          'campaign_recipients',
          'campaign = {:c}',
          '-created',
          50000,
          0,
          { c: campaignId },
        )
      }
    }

    camp.set('total_recipients', destinatarios.length)
    if (dryRun) {
      camp.set('status', 'draft')
      $app.save(camp)
      return e.json(200, {
        success: true,
        dry_run: true,
        total_recipients: destinatarios.length,
        message:
          'Simulação: ' +
          destinatarios.length +
          ' contatos seriam disparados com o template "' +
          tpl.getString('name') +
          '".',
      })
    }

    // dispara de fato
    const tplName = tpl.getString('meta_template_name') || tpl.getString('name')
    const lang = tpl.getString('language') || 'pt_BR'
    const graphUrl = 'https://graph.facebook.com/v21.0/' + phoneNumberId + '/messages'

    // valores das variáveis {{1}}, {{2}}...
    let valores = []
    try {
      const raw = camp.get('variable_values')
      const obj = typeof raw === 'string' ? JSON.parse(raw) : raw
      if (obj && Array.isArray(obj.values)) valores = obj.values
    } catch (_) {}

    let enviados = 0
    let falhas = 0

    for (let i = 0; i < destinatarios.length; i++) {
      const r = destinatarios[i]
      if (r.getString('status') !== 'pending') continue

      const componentes = []
      if (valores.length > 0) {
        const params = []
        for (let v = 0; v < valores.length; v++) {
          params.push({ type: 'text', text: '' + valores[v] })
        }
        componentes.push({ type: 'body', parameters: params })
      }

      const payload = {
        messaging_product: 'whatsapp',
        to: r.getString('phone'),
        type: 'template',
        template: {
          name: tplName,
          language: { code: lang },
          components: componentes,
        },
      }

      try {
        const res = $http.send({
          url: graphUrl,
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + token,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
          timeout: 20,
        })
        const rj = res.json || {}
        const agora = new Date().toISOString().replace('T', ' ').substring(0, 19) + 'Z'

        if (res.statusCode >= 200 && res.statusCode < 300) {
          r.set('status', 'sent')
          r.set('sent_at', agora)
          if (rj.messages && rj.messages[0] && rj.messages[0].id) {
            r.set('meta_message_id', rj.messages[0].id)
          }
          enviados++
        } else {
          const err = (rj.error && rj.error.message) || 'HTTP ' + res.statusCode
          r.set('status', 'failed')
          r.set('error', err.substring(0, 240))
          falhas++
        }
        $app.save(r)
      } catch (errHttp) {
        r.set('status', 'failed')
        r.set('error', errHttp.message.substring(0, 240))
        $app.save(r)
        falhas++
      }
    }

    const agoraFim = new Date().toISOString().replace('T', ' ').substring(0, 19) + 'Z'
    camp.set('sent_count', enviados)
    camp.set('failed_count', falhas)
    camp.set('status', enviados > 0 ? 'sent' : 'failed')
    camp.set('finished_at', agoraFim)
    if (!camp.getString('started_at')) camp.set('started_at', agoraFim)
    $app.save(camp)

    return e.json(200, {
      success: true,
      total_recipients: destinatarios.length,
      sent: enviados,
      failed: falhas,
    })
  } catch (err) {
    console.log('campaigns/start erro:', err.message)
    return e.json(500, { success: false, error: err.message })
  }
})

// ---------------------------------------------------------------------------
// POST /backend/v1/campaigns/test — dispara 1 template para um número de teste
// ---------------------------------------------------------------------------
routerAdd('POST', '/backend/v1/campaigns/test', (e) => {
  try {
    const isUser = Boolean(e.auth && e.auth.id)
    let internalKey = ''
    try {
      internalKey = $secrets.get('BOT_INTERNAL_KEY') || ''
    } catch (_) {}
    const hh = e.requestInfo().headers || {}
    const providedKey = hh['x_internal_key'] || hh['x-internal-key'] || ''
    if (!isUser && !(internalKey && providedKey === internalKey)) {
      return e.unauthorizedError('Não autorizado')
    }

    const body = e.requestInfo().body || {}
    const teamId = (body.team_id || '').trim()
    const templateId = (body.template_id || '').trim()
    const phone = ('' + (body.phone || '')).replace(/\D/g, '')
    if (!teamId || !templateId || !phone) {
      return e.badRequestError('team_id, template_id e phone são obrigatórios')
    }

    const tpl = $app.findRecordById('message_templates', templateId)

    let token = ''
    let phoneNumberId = ''
    try {
      token = $secrets.get('WHATSAPP_TOKEN') || ''
      // CAMPANHA sai pelo FIXO (61 3199-9680).
      //
      // A escola separou as finalidades: o fixo é o número de fora — anúncio,
      // lista, base histórica. O celular é o número que a família conhece.
      // Mandar campanha pelo celular queimaria o número que atende família:
      // bloqueio por denúncia atinge os dois (mesma conta), mas o desgaste
      // recai sobre o contato que a família reconhece.
      phoneNumberId =
        $secrets.get('WHATSAPP_PHONE_NUMBER_ID_CAMPANHA') ||
        $secrets.get('WHATSAPP_PHONE_NUMBER_ID') ||
        ''
    } catch (_) {}
    if (!token || !phoneNumberId) {
      try {
        const cfg = $app.findRecordsByFilter('whatsapp_settings', 'team = {:t}', '-updated', 1, 0, {
          t: teamId,
        })
        if (cfg.length > 0) {
          if (!token) token = cfg[0].getString('access_token')
          if (!phoneNumberId) phoneNumberId = cfg[0].getString('phone_number_id')
        }
      } catch (_) {}
    }
    if (!token || !phoneNumberId) {
      return e.json(400, {
        success: false,
        code: 'META_CREDENTIALS_NOT_CONFIGURED',
        error: 'Faltam as credenciais da Meta (WHATSAPP_TOKEN / WHATSAPP_PHONE_NUMBER_ID).',
      })
    }

    let tel = phone
    if (tel.length === 10 || tel.length === 11) tel = '55' + tel

    // PAUSA GLOBAL DE AUTOMAÇÕES (0073): com automations_enabled=false no time,
    // o teste de template NÃO sai pela Meta. Fail-closed.
    let automacoesLigadasTeste = false
    try {
      automacoesLigadasTeste =
        $app.findRecordById('teams', teamId).getBool('automations_enabled') === true
    } catch (_) {
      automacoesLigadasTeste = false
    }
    if (!automacoesLigadasTeste) {
      console.log(
        'campaigns/test bloqueado — automations_enabled=false (pausa global) no time ' + teamId,
      )
      return e.json(403, {
        success: false,
        code: 'AUTOMATIONS_PAUSED',
        error: 'Automações suspensas (automations_enabled=false): nenhuma mensagem foi enviada.',
      })
    }

    const componentes = []
    let vals = []
    try {
      const raw = body.variable_values
      if (Array.isArray(raw)) vals = raw
    } catch (_) {}

    if (vals.length > 0) {
      const params = []
      for (let i = 0; i < vals.length; i++) params.push({ type: 'text', text: '' + vals[i] })
      componentes.push({ type: 'body', parameters: params })
    }

    const res = $http.send({
      url: 'https://graph.facebook.com/v21.0/' + phoneNumberId + '/messages',
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: tel,
        type: 'template',
        template: {
          name: tpl.getString('meta_template_name') || tpl.getString('name'),
          language: { code: tpl.getString('language') || 'pt_BR' },
          components: componentes,
        },
      }),
      timeout: 20,
    })

    const rj = res.json || {}
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return e.json(200, { success: true, data: rj })
    }
    return e.json(res.statusCode || 400, {
      success: false,
      error: (rj.error && rj.error.message) || 'Falha no envio',
      details: rj.error || {},
    })
  } catch (err) {
    console.log('campaigns/test erro:', err.message)
    return e.json(500, { success: false, error: err.message })
  }
})
