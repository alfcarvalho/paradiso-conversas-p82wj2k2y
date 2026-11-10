// Importação em lotes de leads (deals) para o CRM.
// Usado uma única vez para trazer a base de contatos do RD Station (só DF).
//
// POST /backend/v1/leads/import-batch
// Body: { team_id, stage_id, leads: [{ n: nome, p: telefone, e: email }], dry_run? }
//
// Deduplica por telefone (últimos 8 dígitos): se já existe deal com o número, pula.

routerAdd('POST', '/backend/v1/leads/import-batch', (e) => {
  try {
    const body = (e.requestInfo() || {}).body || {}
    const teamId = (body.team_id || '').trim()
    let stageId = (body.stage_id || '').trim()
    const leads = Array.isArray(body.leads) ? body.leads : []
    const dryRun = body.dry_run === true

    if (!teamId) {
      return e.badRequestError('team_id é obrigatório')
    }

    // Só a equipe logada pode importar
    const keyConf = (() => {
      try {
        return $secrets.get('BOT_INTERNAL_KEY') || ''
      } catch (_) {
        return ''
      }
    })()
    const hdrs = (e.requestInfo() || {}).headers || {}
    const chave = hdrs['x_internal_key'] || hdrs['x-internal-key'] || ''
    if (!(e.auth && e.auth.id) && !(keyConf && chave === keyConf)) {
      return e.unauthorizedError('Não autorizado')
    }
    if (leads.length === 0) {
      return e.badRequestError('leads vazio')
    }

    // Sem stage informado, usa o primeiro estágio aberto do funil
    if (!stageId) {
      try {
        const stages = $app.findRecordsByFilter(
          'pipeline_stages',
          'team = {:team}',
          'position',
          10,
          0,
          { team: teamId },
        )
        for (let i = 0; i < stages.length; i++) {
          if (!stages[i].getBool('is_closed')) {
            stageId = stages[i].id
            break
          }
        }
      } catch (errSt) {
        console.log('import: erro ao resolver estágio:', errSt.message)
      }
    }
    if (!stageId) {
      return e.badRequestError('Nenhum estágio de funil encontrado para a equipe')
    }

    const digits = (p) => (p ? ('' + p).replace(/\D/g, '') : '')
    const key8 = (p) => {
      const d = digits(p)
      return d.length >= 8 ? d.slice(-8) : d
    }

    // Carrega os telefones já existentes (uma vez por lote)
    const existentes = {}
    try {
      const atuais = $app.findRecordsByFilter('deals', 'team = {:team}', '-created', 2000, 0, {
        team: teamId,
      })
      for (let i = 0; i < atuais.length; i++) {
        const k = key8(atuais[i].getString('contact_phone'))
        if (k) existentes[k] = true
      }
    } catch (errLoad) {
      console.log('import: erro ao carregar existentes:', errLoad.message)
    }

    const col = $app.findCollectionByNameOrId('deals')
    const hoje = new Date().toLocaleDateString('pt-BR')
    let criados = 0
    let pulados = 0
    const erros = []

    for (let i = 0; i < leads.length; i++) {
      const lead = leads[i] || {}
      const nome = ('' + (lead.n || '')).trim()
      const tel = digits(lead.p)
      const email = ('' + (lead.e || '')).trim()

      if (!nome || !tel) {
        pulados++
        continue
      }

      const k = key8(tel)
      if (existentes[k]) {
        pulados++
        continue
      }
      existentes[k] = true

      if (dryRun) {
        criados++
        continue
      }

      try {
        const rec = new Record(col)
        rec.set('team', teamId)
        rec.set('stage', stageId)
        // Título: "Família <último sobrenome>"
        const partes = nome.split(/\s+/).filter((x) => x.length > 1)
        const sobrenome = partes.length > 1 ? partes[partes.length - 1] : partes[0] || nome
        rec.set('title', 'Família ' + sobrenome)
        rec.set('contact_name', nome)
        rec.set('contact_phone', tel)
        if (email && email.indexOf('@') !== -1) rec.set('contact_email', email)
        rec.set('origin', 'outro')
        rec.set(
          'notes',
          'Contato importado da base histórica do RD Station Conversas em ' +
            hoje +
            '. Recontato — não é lead novo.',
        )
        $app.save(rec)
        criados++
      } catch (errSave) {
        erros.push(nome + ': ' + errSave.message)
      }
    }

    return e.json(200, {
      ok: true,
      recebidos: leads.length,
      criados: criados,
      pulados: pulados,
      erros: erros.slice(0, 5),
      total_erros: erros.length,
    })
  } catch (err) {
    console.log('Erro na importação de leads:', err.message)
    return e.json(500, { ok: false, error: err.message })
  }
})
