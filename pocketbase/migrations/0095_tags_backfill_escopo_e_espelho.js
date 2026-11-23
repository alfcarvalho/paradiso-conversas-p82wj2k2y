///
/// 0095 — Tags: backfill de escopo + espelho das tags de deals nos canônicos.
///
/// 1) Backfill idempotente na coleção `tags`: todo registro com `scope`
///    vazio/undefined passa a `scope = 'both'`. Quem já tem escopo
///    (contact/student/both) não é tocado — rodar de novo é no-op.
///    Com isso o popover "Aplicar tag" lista todas as tags antigas da
///    importação (o frontend também trata vazio como both, mas o banco
///    fica explícito).
/// 2) Espelho das tags de importação: as tags da base histórica foram
///    aplicadas em `deals.tags`, não nos registros canônicos — os contatos
///    e alunos ficaram com `tags: []` e as fichas mostravam "Nenhuma tag
///    aplicada". Para cada deal com tags: aplica as MESMAS tags (com escopo
///    compatível) no contato canônico vinculado (`contacts.deal = deal.id`)
///    e nos students vinculados (`students.deal = deal.id`, só escopo
///    student/both). Tags ocultas (description com "Oculta — mesclada" ou
///    "Oculta — legado") NÃO são copiadas. Idempotente: nunca duplica id
///    já presente no array do registro.
///
/// MEMÓRIA DE JSVM (padrão das 0088/0092/0093): sem app.count; sem spread/
/// destruturação; findRecordsByFilter para tudo; try/catch em find que pode
/// não achar (eles THROWS, nunca devolvem null).
///
migrate(
  (app) => {
    // ======================================================================
    // 1. Backfill de scope vazio → 'both'
    // ======================================================================
    let escoposPreenchidos = 0
    const todasTags = app.findRecordsByFilter('tags', '', '', 0, 0)
    for (const t of todasTags) {
      const escopo = String(t.get('scope') || '').trim()
      if (escopo) continue // já definido — nunca sobrescrever
      t.set('scope', 'both')
      app.save(t)
      escoposPreenchidos++
    }
    console.log('0095: tags com scope vazio preenchidas com both: ' + escoposPreenchidos + '.')

    // ======================================================================
    // 2. Espelho das tags de deals → contacts / students canônicos
    // ======================================================================
    // Índice de tags: id → { escopo, oculta } (oculta = não copiar).
    const infoTag = new Map()
    for (const t of todasTags) {
      const desc = String(t.get('description') || '').toLowerCase()
      const oculta = desc.indexOf('oculta') !== -1
      infoTag.set(t.id, { escopo: String(t.get('scope') || 'both'), oculta: oculta })
    }

    // Aplica ids de tag num registro canônico, sem duplicar.
    const aplicarTags = (registro, idsCandidatos, escopoAlvo) => {
      const atuais = registro.get('tags') || []
      const conjunto = new Map()
      for (const id of atuais) conjunto.set(String(id), true)
      let incluiu = 0
      for (const idTag of idsCandidatos) {
        if (conjunto.has(String(idTag))) continue
        registro.set('tags', atuais.concat([idTag]))
        app.save(registro)
        conjunto.set(String(idTag), true)
        incluiu++
      }
      return incluiu
    }

    // Contatos e alunos por deal — indexados uma vez (getFullList por deal
    // dentro do loop estouraria o tempo do JSVM com centenas de deals).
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

    const deals = app.findRecordsByFilter('deals', '', '', 0, 0)
    let dealsComTags = 0
    let tagsContatos = 0
    let tagsAlunos = 0
    for (const d of deals) {
      const idsDeal = d.get('tags') || []
      if (!idsDeal || idsDeal.length === 0) continue
      dealsComTags++

      // Tags copiáveis para contatos: escopo contact/both, não ocultas.
      const idsContato = []
      // Tags copiáveis para alunos: escopo student/both, não ocultas.
      const idsAluno = []
      for (const idTag of idsDeal) {
        const info = infoTag.get(String(idTag))
        if (!info || info.oculta) continue
        if (info.escopo === 'contact' || info.escopo === 'both') idsContato.push(String(idTag))
        if (info.escopo === 'student' || info.escopo === 'both') idsAluno.push(String(idTag))
      }

      for (const c of contatosPorDeal.get(String(d.id)) || []) {
        tagsContatos += aplicarTags(c, idsContato, 'contact')
      }
      for (const s of alunosPorDeal.get(String(d.id)) || []) {
        tagsAlunos += aplicarTags(s, idsAluno, 'student')
      }
    }
    console.log(
      '0095: espelho — deals com tags: ' +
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
