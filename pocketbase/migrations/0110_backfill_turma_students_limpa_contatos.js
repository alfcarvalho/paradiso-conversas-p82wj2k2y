// 0110 — Backfill de tag de turma em students + limpeza de escopo em contacts.
//
// A migration 0109 limpou tags de turma erradas dos students, mas não ADICIONOU
// a tag certa a quem não tinha. Esta migration:
//   1. Para cada student com grade + shift preenchidos: garante que exista a tag de
//      turma correspondente no catálogo `tags` (scope 'student'; cria se não existir,
//      nome minúsculo no padrão do catálogo — ex. "infantil 3-a (matutino)") e a
//      adiciona ao array `tags` do student se ausente. Usa `class` (letra) quando
//      preenchida ("A" → "infantil 3-a"); sem class, série+turno ("infantil 3 (vespertino)").
//   2. Limpa `contacts.tags`: remove toda tag cujo id tenha scope 'student' no catálogo
//      (resíduos de espelho antigo gravados no próprio contato). Não toca em contact/both.
//
// Idempotente: 2ª execução não altera nenhum registro.
// Notas de plataforma respeitadas: findRecordsByFilter (nunca SQL de leitura);
// Record não tem getArray — getStringSlice; filtro relacional com !='' lança erro.

migrate(
  (app) => {
    // ---------- helpers ----------
    const ROMANOS = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10 }

    // "Infantil III" → "infantil 3"; "2º ano" → "2º ano".
    const serieNorm = (grade) => {
      let s = String(grade || '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, ' ')
      const m = s.match(/^(.*\S)\s+([ivx]+)$/)
      if (m && ROMANOS[m[2]]) s = m[1] + ' ' + ROMANOS[m[2]]
      return s
    }

    const turnoNorm = (t) => {
      const v = String(t || '')
        .trim()
        .toLowerCase()
      return v === 'matutino' || v === 'vespertino' || v === 'integral' ? v : ''
    }

    // Tag de turma do catálogo (scope student/both) por nome normalizado + time.
    const chaveNome = (nome) =>
      String(nome || '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, ' ')

    // ---------- catálogo em memória ----------
    const porNomeETeam = {} // chave "team|nome" → { id, scope, nome }
    const escopoPorId = {} // tagId → scope
    const todasTags = app.findRecordsByFilter('tags', '', '', 1000, 0)
    for (const tag of todasTags) {
      const id = String(tag.id)
      const escopo = String(tag.getString('scope', 'both') || 'both')
      escopoPorId[id] = escopo
      const team = String(tag.getString('team', '') || '')
      porNomeETeam[team + '|' + chaveNome(tag.getString('name', ''))] = {
        id: id,
        scope: escopo,
      }
    }

    const buscarTag = (team, nome) => {
      const achou = porNomeETeam[String(team || '') + '|' + chaveNome(nome)]
      if (!achou) return null
      if (achou.scope === 'contact') return null // tag de pai nunca vai para o aluno
      return achou.id
    }

    const criarTag = (team, nome) => {
      const rec = new Record(app.findCollectionByNameOrId('tags'))
      rec.set('team', String(team || ''))
      rec.set('name', chaveNome(nome))
      rec.set('color', '#64748B')
      rec.set('scope', 'student')
      rec.set('created_by_name', 'Backfill turmas 0110')
      rec.set('updated_by_name', 'Backfill turmas 0110')
      rec.set('clients_count', 0)
      app.save(rec)
      const id = String(rec.id)
      escopoPorId[id] = 'student'
      porNomeETeam[String(team || '') + '|' + chaveNome(nome)] = { id: id, scope: 'student' }
      return id
    }

    // ---------- 1. backfill em students ----------
    let studentsOk = 0
    let studentsAlterados = 0
    let tagsCriadas = 0
    let tagsAdicionadas = 0
    let puladosSemTurma = 0

    const students = app.findRecordsByFilter('students', '', '', 2000, 0)
    for (const student of students) {
      const serie = serieNorm(student.getString('grade', ''))
      const turno = turnoNorm(student.getString('shift', ''))
      if (!serie || !turno) {
        puladosSemTurma++
        continue
      }

      // candidatos: com letra de class primeiro; depois série+turno sem letra
      const letra = String(student.getString('class', '') || '')
        .trim()
        .toLowerCase()
      const candidatos = []
      if (letra) candidatos.push(serie + '-' + letra + ' (' + turno + ')')
      candidatos.push(serie + ' (' + turno + ')')

      const team = String(student.getString('team', '') || '')
      let tagId = null
      for (let i = 0; i < candidatos.length; i++) {
        tagId = buscarTag(team, candidatos[i])
        if (tagId) break
      }

      // nada no catálogo: cria com o candidato mais específico (com letra, se houver)
      let criado = false
      if (!tagId) {
        tagId = criarTag(team, candidatos[0])
        criado = true
        tagsCriadas++
      }

      const tagIds = (student.getStringSlice('tags') || []).map((t) => String(t))
      if (tagIds.indexOf(tagId) !== -1) {
        studentsOk++
        continue // já tem a tag certa — idempotente
      }

      tagIds.push(tagId)
      student.set('tags', tagIds)
      app.save(student)
      studentsAlterados++
      tagsAdicionadas++
      console.log(
        '[0110] ' +
          student.getString('full_name', '') +
          ' ← ' +
          candidatos[0] +
          (criado ? ' (tag criada)' : ''),
      )
    }

    // ---------- 2. limpeza de contacts ----------
    let contactsAlterados = 0
    let removidasStudent = 0

    const contacts = app.findRecordsByFilter('contacts', '', '', 5000, 0)
    for (const contato of contacts) {
      const tagIds = (contato.getStringSlice('tags') || []).map((t) => String(t))
      if (!tagIds.length) continue

      const mantidas = []
      let mudou = false
      for (const tagId of tagIds) {
        if (escopoPorId[tagId] === 'student') {
          // resíduo de espelho antigo — tag de FILHO não fica no contato
          removidasStudent++
          mudou = true
          continue
        }
        if (!escopoPorId[tagId])
          mudou = true // referência órfã — limpa
        else mantidas.push(tagId)
      }

      if (mudou) {
        contato.set('tags', mantidas)
        app.save(contato)
        contactsAlterados++
      }
    }

    console.log(
      '[0110] students: ' +
        studentsAlterados +
        ' alterados (' +
        tagsAdicionadas +
        ' tags adicionadas, ' +
        tagsCriadas +
        ' criadas), ' +
        studentsOk +
        ' já ok, ' +
        puladosSemTurma +
        ' sem grade/turno; contacts: ' +
        contactsAlterados +
        ' alterados, ' +
        removidasStudent +
        ' tags de aluno removidas',
    )
  },
  (app) => {
    // down: sem reversão de dados (backfill/limpeza são idempotentes e não destrutivos
    // para tags contact/both); tags criadas permanecem no catálogo (inofensivo).
  },
)
