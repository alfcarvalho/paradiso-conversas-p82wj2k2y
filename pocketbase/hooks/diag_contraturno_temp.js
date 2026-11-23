// DIAGNÓSTICO TEMPORÁRIO — prova de idempotência da migração 0116 (23/11).
//
// Refaz a checagem da 0116 em modo SOMENTE LEITURA: para cada um dos 3 alunos
// alvo, devolve o estado atual e se diverge (ou não) do estado esperado.
// NÃO grava nada. Remover depois da conferência.

routerAdd('GET', '/backend/v1/public/diag-contraturno-q7x3', (e) => {
  const chaveNome = (nome) =>
    String(nome || '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ')

  const ALUNOS = {
    'carlo chaves lucio': 'vespertino',
    'elisa toschi ribeiro': 'matutino',
    'italo moraes levy-oliveira': 'matutino',
  }

  const saida = []
  try {
    const students = $app.findRecordsByFilter('students', '', '', 5000, 0)

    // catálogo de tags do time principal
    const tagsCat = {}
    const todas = $app.findRecordsByFilter('tags', '', '', 5000, 0)
    for (const t of todas) {
      tagsCat[String(t.id)] = {
        nome: chaveNome(t.getString('name', '')),
        team: String(t.getString('team', '') || ''),
      }
    }

    const porNome = {}
    for (const s of students) {
      const k = chaveNome(s.getString('full_name', ''))
      if (!porNome[k]) porNome[k] = []
      porNome[k].push(s)
    }

    for (const nomeAlvo in ALUNOS) {
      const turno = ALUNOS[nomeAlvo]
      const cand = porNome[nomeAlvo] || []
      if (cand.length !== 1) {
        saida.push({ aluno: nomeAlvo, candidatos: cand.length })
        continue
      }
      const s = cand[0]
      const tagIds = (s.getStringSlice('tags') || []).map((t) => String(t))
      const nomesTags = tagIds
        .map((id) => (tagsCat[id] ? tagsCat[id].nome : '?' + id))
        .filter((n) => n.indexOf('contraturno') !== -1)

      const diverge =
        s.getInt('enrollment_year', 0) !== 2026 ||
        chaveNome(s.getString('grade', '')) !== 'contraturno' ||
        String(s.getString('class', '') || '').trim() !== '' ||
        String(s.getString('shift', '') || '')
          .trim()
          .toLowerCase() !== turno ||
        nomesTags.indexOf('contraturno (' + turno + ')') === -1 ||
        nomesTags.length !== 1

      saida.push({
        aluno: nomeAlvo,
        id: s.id,
        ano: s.getInt('enrollment_year', 0),
        grade: s.getString('grade', ''),
        class: s.getString('class', ''),
        shift: s.getString('shift', ''),
        tags_contraturno: nomesTags,
        diverge: diverge,
      })
    }
  } catch (err) {
    return e.json(500, { erro: err.message })
  }

  return e.json(200, { alunos: saida })
})
