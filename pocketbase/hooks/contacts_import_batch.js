// Importação de contatos com etiquetas e carteira + recontagem de clientes.
//
// POST /backend/v1/contacts/import-batch
// POST /backend/v1/contacts/recount
//
// IMPORTANTE: hooks do PocketBase rodam cada callback em um VM pool separado,
// então NÃO existe helper de topo — toda a lógica é inline em cada rota.

// ---------------------------------------------------------------------------
// POST /backend/v1/contacts/recount
// ---------------------------------------------------------------------------
routerAdd('POST', '/backend/v1/contacts/recount', (e) => {
  try {
    // autorização: usuário logado ou chamada interna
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

    // conta as etiquetas e carteiras de cada contato
    const deals = $app.findRecordsByFilter('deals', 'team = {:t}', '', 20000, 0, { t: teamId })
    const porTag = {}
    const porCarteira = {}

    for (let i = 0; i < deals.length; i++) {
      const d = deals[i]

      let tags = []
      try {
        const raw = d.get('tags')
        tags = Array.isArray(raw) ? raw : []
      } catch (_) {
        tags = []
      }
      for (let k = 0; k < tags.length; k++) {
        const id = tags[k]
        porTag[id] = (porTag[id] || 0) + 1
      }

      let wallet = ''
      try {
        wallet = d.getString('wallet') || ''
      } catch (_) {
        wallet = ''
      }
      if (wallet) porCarteira[wallet] = (porCarteira[wallet] || 0) + 1
    }

    const counts = {}
    const tagsRecs = $app.findRecordsByFilter('tags', 'team = {:t}', '', 500, 0, { t: teamId })
    for (let i = 0; i < tagsRecs.length; i++) {
      const rec = tagsRecs[i]
      const novo = porTag[rec.id] || 0
      counts[rec.id] = novo
      if (rec.getInt('clients_count') !== novo) {
        rec.set('clients_count', novo)
        $app.save(rec)
      }
    }

    const walletsRecs = $app.findRecordsByFilter('wallets', 'team = {:t}', '', 500, 0, {
      t: teamId,
    })
    for (let i = 0; i < walletsRecs.length; i++) {
      const rec = walletsRecs[i]
      const novo = porCarteira[rec.id] || 0
      if (rec.getInt('clients_count') !== novo) {
        rec.set('clients_count', novo)
        $app.save(rec)
      }
    }

    return e.json(200, {
      success: true,
      counts: counts,
      contatos: deals.length,
      carteiras: Object.keys(porCarteira).length,
    })
  } catch (err) {
    console.log('recount erro:', err.message)
    return e.json(500, { success: false, error: err.message })
  }
})

// ---------------------------------------------------------------------------
// POST /backend/v1/contacts/import-batch
// ---------------------------------------------------------------------------
routerAdd('POST', '/backend/v1/contacts/import-batch', (e) => {
  try {
    // ---------------- autorização ----------------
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
    const walletName = (body.wallet_name || '').trim()
    const contatos = Array.isArray(body.contacts) ? body.contacts : []
    // update_only: enriquece só quem já está no funil, sem criar contato novo.
    // Usado para trazer etiquetas de um relatório mais completo sem inflar a base.
    const somenteAtualizar = body.update_only === true

    if (!teamId) return e.badRequestError('team_id é obrigatório')
    if (contatos.length === 0) return e.badRequestError('contacts está vazio')

    // ---------------- helpers inline ----------------
    const cleanDigits = (p) => (p ? ('' + p).replace(/\D/g, '') : '')
    const phoneKeyOf = (p) => {
      const d = cleanDigits(p)
      return d.length >= 8 ? d.slice(-8) : d
    }
    const toE164 = (raw) => {
      let d = cleanDigits(raw)
      if (!d) return ''
      if (d.length === 10 || d.length === 11) d = '55' + d
      else if (d.indexOf('0') === 0) d = '55' + d.replace(/^0+/, '')
      return d
    }

    // ---------------- índices ----------------
    const existentes = {}
    let dealsAtuais = []
    try {
      dealsAtuais = $app.findRecordsByFilter('deals', 'team = {:t}', '-created', 20000, 0, {
        t: teamId,
      })
    } catch (_) {
      dealsAtuais = []
    }
    for (let i = 0; i < dealsAtuais.length; i++) {
      const k = phoneKeyOf(dealsAtuais[i].getString('contact_phone'))
      if (k && !existentes[k]) existentes[k] = dealsAtuais[i]
    }

    const tagPorNome = {}
    const tagsRecs = $app.findRecordsByFilter('tags', 'team = {:t}', '', 500, 0, { t: teamId })
    for (let i = 0; i < tagsRecs.length; i++) {
      tagPorNome[(tagsRecs[i].getString('name') || '').toLowerCase()] = tagsRecs[i].id
    }

    let walletId = ''
    if (walletName) {
      const w = $app.findRecordsByFilter('wallets', 'team = {:t} && name = {:n}', '', 1, 0, {
        t: teamId,
        n: walletName,
      })
      if (w.length > 0) walletId = w[0].id
    }

    let stageId = ''
    try {
      const st = $app.findRecordsByFilter('pipeline_stages', 'team = {:t}', 'position', 50, 0, {
        t: teamId,
      })
      for (let i = 0; i < st.length; i++) {
        if (!st[i].getBool('is_closed')) {
          stageId = st[i].id
          break
        }
      }
    } catch (_) {}
    if (!stageId) return e.badRequestError('Nenhum estágio aberto no funil')

    const dealsCol = $app.findCollectionByNameOrId('deals')
    const tagsCol = $app.findCollectionByNameOrId('tags')

    let criados = 0
    let atualizados = 0
    let semTelefone = 0
    let ignorados = 0
    const erros = []

    // ---------------- laço de importação ----------------
    for (let i = 0; i < contatos.length; i++) {
      const c = contatos[i]
      const nome = (c.name || '').trim()
      const tel = toE164(c.phone || '')
      const email = (c.email || '').trim()
      const tagsNomes = Array.isArray(c.tags) ? c.tags : []
      const carteiraDoContato = (c.wallet || walletName || '').trim()

      if (!tel) {
        semTelefone++
        continue
      }

      const chave = phoneKeyOf(tel)

      // resolve as etiquetas, criando as que faltarem
      const tagIds = []
      for (let t = 0; t < tagsNomes.length; t++) {
        const nomeTag = (tagsNomes[t] || '').trim()
        if (!nomeTag) continue
        const lower = nomeTag.toLowerCase()
        let id = tagPorNome[lower]
        if (!id) {
          try {
            const nova = new Record(tagsCol)
            nova.set('team', teamId)
            nova.set('name', nomeTag)
            nova.set('color', '#64748B')
            nova.set('created_by_name', 'Importação de contatos')
            nova.set('updated_by_name', 'Importação de contatos')
            nova.set('clients_count', 0)
            $app.save(nova)
            id = nova.id
            tagPorNome[lower] = id
          } catch (_) {
            id = ''
          }
        }
        if (id) tagIds.push(id)
      }

      // carteira do contato (pode vir na linha; senão usa a da planilha)
      let walletDoContato = walletId
      if (carteiraDoContato && carteiraDoContato !== walletName) {
        const w = $app.findRecordsByFilter('wallets', 'team = {:t} && name = {:n}', '', 1, 0, {
          t: teamId,
          n: carteiraDoContato,
        })
        if (w.length > 0) walletDoContato = w[0].id
      }

      try {
        const jaExiste = existentes[chave]

        if (jaExiste) {
          const atuais = jaExiste.get('tags')
          const listaAtual = Array.isArray(atuais) ? atuais : []
          const uniao = listaAtual.slice()
          for (let u = 0; u < tagIds.length; u++) {
            if (uniao.indexOf(tagIds[u]) === -1) uniao.push(tagIds[u])
          }
          jaExiste.set('tags', uniao)
          if (!jaExiste.getString('wallet') && walletDoContato) {
            jaExiste.set('wallet', walletDoContato)
          }
          if (!jaExiste.getString('contact_name') && nome) jaExiste.set('contact_name', nome)
          if (!jaExiste.getString('contact_email') && email) jaExiste.set('contact_email', email)
          $app.save(jaExiste)
          atualizados++
        } else if (somenteAtualizar) {
          // não cria: só enriquece quem já está no funil
          ignorados++
        } else {
          const rec = new Record(dealsCol)
          rec.set('team', teamId)
          rec.set('title', nome || 'Contato importado')
          rec.set('contact_name', nome)
          rec.set('contact_phone', tel)
          if (email) rec.set('contact_email', email)
          rec.set('stage', stageId)
          rec.set('origin', 'outro')
          rec.set('notes', 'Importado da base de carteiras do RD Station')
          if (tagIds.length > 0) rec.set('tags', tagIds)
          if (walletDoContato) rec.set('wallet', walletDoContato)
          $app.save(rec)
          existentes[chave] = rec
          criados++
        }
      } catch (err) {
        if (erros.length < 10) erros.push((nome || tel) + ': ' + err.message)
      }
    }

    // ---------------- recontagem inline ----------------
    const dealsDepois = $app.findRecordsByFilter('deals', 'team = {:t}', '', 20000, 0, {
      t: teamId,
    })
    const porTag = {}
    const porCarteira = {}
    for (let i = 0; i < dealsDepois.length; i++) {
      const d = dealsDepois[i]
      let tags = []
      try {
        const raw = d.get('tags')
        tags = Array.isArray(raw) ? raw : []
      } catch (_) {
        tags = []
      }
      for (let k = 0; k < tags.length; k++) porTag[tags[k]] = (porTag[tags[k]] || 0) + 1
      let wl = ''
      try {
        wl = d.getString('wallet') || ''
      } catch (_) {
        wl = ''
      }
      if (wl) porCarteira[wl] = (porCarteira[wl] || 0) + 1
    }

    const tagsTodos = $app.findRecordsByFilter('tags', 'team = {:t}', '', 500, 0, { t: teamId })
    for (let i = 0; i < tagsTodos.length; i++) {
      const rec = tagsTodos[i]
      const novo = porTag[rec.id] || 0
      if (rec.getInt('clients_count') !== novo) {
        rec.set('clients_count', novo)
        $app.save(rec)
      }
    }
    const walletsTodos = $app.findRecordsByFilter('wallets', 'team = {:t}', '', 500, 0, {
      t: teamId,
    })
    for (let i = 0; i < walletsTodos.length; i++) {
      const rec = walletsTodos[i]
      const novo = porCarteira[rec.id] || 0
      if (rec.getInt('clients_count') !== novo) {
        rec.set('clients_count', novo)
        $app.save(rec)
      }
    }

    return e.json(200, {
      success: true,
      criados: criados,
      atualizados: atualizados,
      ignorados: ignorados,
      sem_telefone: semTelefone,
      total_recebido: contatos.length,
      total_contatos_funil: dealsDepois.length,
      erros: erros,
    })
  } catch (err) {
    console.log('import-batch erro:', err.message)
    return e.json(500, { success: false, error: err.message })
  }
})
