///
/// 0096 — Espelho final das tags de deals nos registros canônicos (pessoas).
///
/// Completa a 0095: deals ganaram tags DEPOIS do backfill original (uso antigo
/// do sistema gravava manualmente em deals.tags). Para cada deal com tags:
///   - contato canônico via contacts.deal = deal.id → escopo contact/both
///   - alunos via students.deal = deal.id → escopo student/both
/// Respeita o escopo da tag na coleção `tags` e NUNCA copia tags ocultas
/// (description com "Oculta"). Idempotente: id já presente no array `tags` do
/// registro não é duplicado — rodar 2x é no-op.
///
/// MEMÓRIA DE JSVM (padrão das 0095): sem app.count; sem spread; sem
/// destruturação; findRecordsByFilter para tudo; try/catch em find que pode
/// não achar (throws, nunca devolve null).
///
migrate(
  (app) => {
    // Índice de tags: id → { escopo, oculta }.
    const infoTag = new Map()
    let todasTags = []
    try {
      todasTags = app.findRecordsByFilter('tags', '', '', 0, 0)
    } catch (_) {}
    for (const t of todasTags) {
      const desc = String(t.get('description') || '').toLowerCase()
      const oculta = desc.indexOf('oculta') !== -1
      infoTag.set(t.id, { escopo: String(t.get('scope') || 'both'), oculta: oculta })
    }

    // Contatos e alunos indexados por deal — UMA varredura cada (getFullList
    // por deal dentro do loop estouraria o tempo do JSVM).
    const contatosPorDeal = new Map()
    const contatos = app.findRecordsByFilter('contacts', '', '', 0, 0)
    for (const c of contatos) {
      const dealId = String(c.get('deal') || '')
      if (!dealId) continue
      if (!contatosPorDeal.has(dealId)) contatosPorDeal.set(dealId, [])
      contatosPorDeal.get(dealId).push(c)
    }
    const alunosPorDeal = new Map()
    const alunos = app.findRecordsByFilter('students', '', '', 0, 0)
    for (const s of alunos) {
      const dealId = String(s.get('deal') || '')
      if (!dealId) continue
      if (!alunosPorDeal.has(dealId)) alunosPorDeal.set(dealId, [])
      alunosPorDeal.get(dealId).push(s)
    }

    // Aplica ids de tag num registro canônico, sem duplicar (união de array).
    const aplicarTags = (registro, idsCandidatos) => {
      if (idsCandidatos.length === 0) return 0
      const atuais = registro.get('tags') || []
      const presentes = new Map()
      for (const id of atuais) presentes.set(String(id), true)
      let incluiu = 0
      for (const idTag of idsCandidatos) {
        if (presentes.has(String(idTag))) continue
        presentes.set(String(idTag), true)
        atuais.push(idTag)
        incluiu++
      }
      if (incluiu > 0) {
        registro.set('tags', atuais)
        app.save(registro)
      }
      return incluiu
    }

    const deals = app.findRecordsByFilter('deals', '', '', 0, 0)
    let dealsComTags = 0
    let tagsContatos = 0
    let tagsAlunos = 0
    for (const d of deals) {
      const idsDeal = d.get('tags') || []
      if (!idsDeal || idsDeal.length === 0) continue
      dealsComTags++

      const idsContato = []
      const idsAluno = []
      for (const idTag of idsDeal) {
        const info = infoTag.get(String(idTag))
        if (!info || info.oculta) continue
        if (info.escopo === 'contact' || info.escopo === 'both') idsContato.push(String(idTag))
        if (info.escopo === 'student' || info.escopo === 'both') idsAluno.push(String(idTag))
      }

      for (const c of contatosPorDeal.get(String(d.id)) || []) {
        tagsContatos += aplicarTags(c, idsContato)
      }
      for (const s of alunosPorDeal.get(String(d.id)) || []) {
        tagsAlunos += aplicarTags(s, idsAluno)
      }
    }
    console.log(
      '0096: espelho — deals com tags: ' +
        dealsComTags +
        '; ids aplicados em contacts: ' +
        tagsContatos +
        '; em students: ' +
        tagsAlunos +
        '.',
    )
  },
  (app) => {
    // down: no-op — espelho de dados não tem reverso seguro (remover tags
    // espelhadas apagaria tags aplicadas manualmente depois).
  },
)
