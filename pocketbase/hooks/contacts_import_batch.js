// Importação de contatos com etiquetas e carteira + recontagem de clientes.
//
// POST /backend/v1/contacts/import-batch
// Body: { team_id, wallet_name?, contacts: [{ name, phone, email?, tags?: string[], wallet?: string }] }
//   - deduplica pelos últimos 8 dígitos do telefone (o RD exporta com e sem o 9º dígito)
//   - cria o contato como deal no primeiro estágio aberto do funil
//   - aplica as etiquetas (criando as que faltarem) e a carteira
//   - no fim recalcula clients_count de etiquetas e carteiras
//
// POST /backend/v1/contacts/recount
// Body: { team_id }
//   - apenas recalcula clients_count
//
// Autorização: usuário logado ou header x-internal-key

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

// ---------------------------------------------------------------------------
// Recontagem: quantos contatos têm cada etiqueta / estão em cada carteira
// ---------------------------------------------------------------------------
const recontar = (app, teamId) => {
  const deals = app.findRecordsByFilter('deals', 'team = {:t}', '', 5000, 0, { t: teamId })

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

  // grava nos registros
  const tagsRecs = app.findRecordsByFilter('tags', 'team = {:t}', '', 500, 0, { t: teamId })
  for (let i = 0; i < tagsRecs.length; i++) {
    const rec = tagsRecs[i]
    const novo = porTag[rec.id] || 0
    if (rec.getInt('clients_count') !== novo) {
      rec.set('clients_count', novo)
      app.save(rec)
    }
  }

  const walletsRecs = app.findRecordsByFilter('wallets', 'team = {:t}', '', 500, 0, { t: teamId })
  for (let i = 0; i < walletsRecs.length; i++) {
    const rec = walletsRecs[i]
    const novo = porCarteira[rec.id] || 0
    if (rec.getInt('clients_count') !== novo) {
      rec.set('clients_count', novo)
      app.save(rec)
    }
  }

  return { tags: porTag, wallets: porCarteira }
}

// ---------------------------------------------------------------------------
// Autorização compartilhada
// ---------------------------------------------------------------------------
const autorizado = (e) => {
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
  const h = e.requestInfo().headers || {}
  const provided = h['x_internal_key'] || h['x-internal-key'] || ''
  const isInternal = Boolean(internalKey) && provided === internalKey
  const isUser = Boolean(e.auth && e.auth.id)
  return isInternal || isUser
}

// ---------------------------------------------------------------------------
// POST /backend/v1/contacts/recount
// ---------------------------------------------------------------------------
routerAdd('POST', '/backend/v1/contacts/recount', (e) => {
  try {
    if (!autorizado(e)) return e.unauthorizedError('Não autorizado')

    const body = e.requestInfo().body || {}
    const teamId = (body.team_id || '').trim()
    if (!teamId) return e.badRequestError('team_id é obrigatório')

    const r = recontar($app, teamId)

    // devolve em formato { nome: qtd } para a tela poder exibir direto
    const counts = {}
    const tagsRecs = $app.findRecordsByFilter('tags', 'team = {:t}', '', 500, 0, { t: teamId })
    for (let i = 0; i < tagsRecs.length; i++) {
      counts[tagsRecs[i].id] = r.tags[tagsRecs[i].id] || 0
    }

    return e.json(200, { success: true, counts: counts, total: Object.keys(r.tags).length })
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
    if (!autorizado(e)) return e.unauthorizedError('Não autorizado')

    const body = e.requestInfo().body || {}
    const teamId = (body.team_id || '').trim()
    const walletName = (body.wallet_name || '').trim()
    const contatos = Array.isArray(body.contacts) ? body.contacts : []

    if (!teamId) return e.badRequestError('team_id é obrigatório')
    if (contatos.length === 0) return e.badRequestError('contacts está vazio')

    // --------------------------------------------------------------
    // 1. Índices: contatos existentes e etiquetas existentes
    // --------------------------------------------------------------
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

    // Carteira de destino
    let walletId = ''
    if (walletName) {
      const w = $app.findRecordsByFilter('wallets', 'team = {:t} && name = {:n}', '', 1, 0, {
        t: teamId,
        n: walletName,
      })
      if (w.length > 0) walletId = w[0].id
    }

    // Primeiro estágio aberto do funil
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
    let comTelefoneInvalido = 0
    const erros = []

    for (let i = 0; i < contatos.length; i++) {
      const c = contatos[i]
      const nome = (c.name || '').trim()
      const tel = toE164(c.phone || '')
      const email = (c.email || '').trim()
      const tagsNomes = Array.isArray(c.tags) ? c.tags : []
      const carteiraDoContato = (c.wallet || walletName || '').trim()

      if (!tel) {
        comTelefoneInvalido++
        continue
      }

      const chave = phoneKeyOf(tel)

      // resolve ids das etiquetas, criando as que faltam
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
            continue
          }
        }
        if (id) tagIds.push(id)
      }

      // carteira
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
          // mantém o que já existe; soma etiquetas e define carteira se vazia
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

      // salva os contatos criados para a recontagem pegar: já está no banco
    }

    // ------------------------------------------------------------------
    // 3. Recontagem
    // ------------------------------------------------------------------
    const r = recontar($app, teamId)

    return e.json(200, {
      success: true,
      criados: criados,
      atualizados: atualizados,
      telefone_invalido: comTelefoneInvalido,
      total_recebido: contatos.length,
      erros: erros,
      etiquetas: Object.keys(r.tags).length,
      carteiras: Object.keys(r.wallets).length,
    })
  } catch (err) {
    console.log('import-batch erro:', err.message)
    return e.json(500, { success: false, error: err.message })
  }
})
