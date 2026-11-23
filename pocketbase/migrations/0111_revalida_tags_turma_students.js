// 0111 — Revalidação das tags de turma em students (após a recarga da aba Matrícula).
//
// Para cada student com grade + shift preenchidos:
//   1. Garante no catálogo `tags` a tag de turma correspondente (scope 'student'; cria se
//      não existir, nome minúsculo — ex. "infantil 2-b (vespertino)", "1º ano fundamental (matutino)")
//      e a adiciona ao array `tags` do student se ausente.
//   2. Remove de `students.tags` qualquer outra tag de turma (nome no padrão série + turno entre
//      parênteses, escopo student/both) que não corresponda mais à série/turno/letra atuais.
//      Tags de contato (scope contact) e tags de outro tipo nunca são tocadas.
//
// Idempotente: 2ª execução não altera nenhum registro.
// Notas de plataforma: findRecordsByFilter (sem SQL); Record não tem getArray — getStringSlice;
// filtro relacional com !='' lança erro, por isso tudo é filtrado em memória.

migrate(
  (app) => {
    const ROMANOS = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10 }

    // "Infantil III" → "infantil 3"; "1º ano Fundamental" → "1º ano fundamental".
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

    const chaveNome = (nome) =>
      String(nome || '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, ' ')

    // Nome de tag de turma: começa com série ("infantil ..." ou "1º ano ...") e termina com turno.
    const pareceTagTurma = (nome) =>
      /^(infantil \d|\d+\s*[º°o]\s*ano)/.test(nome) &&
      /\((matutino|vespertino|integral)\)$/.test(nome)

    // ---------- catálogo em memória ----------
    const porNomeETeam = {} // "team|nome" → { id, scope }
    const infoPorId = {} // id → { scope, nome }
    const todasTags = app.findRecordsByFilter('tags', '', '', 5000, 0)
    for (const tag of todasTags) {
      const id = String(tag.id)
      const escopo = String(tag.getString('scope', 'both') || 'both')
      const nome = chaveNome(tag.getString('name', ''))
      infoPorId[id] = { scope: escopo, nome: nome }
      const team = String(tag.getString('team', '') || '')
      porNomeETeam[team + '|' + nome] = { id: id, scope: escopo }
    }

    const buscarTag = (team, nome) => {
      const achou = porNomeETeam[String(team || '') + '|' + chaveNome(nome)]
      if (!achou) return null
      if (achou.scope === 'contact') return null
      return achou.id
    }

    const criarTag = (team, nome) => {
      const rec = new Record(app.findCollectionByNameOrId('tags'))
      rec.set('team', String(team || ''))
      rec.set('name', chaveNome(nome))
      rec.set('color', '#64748B')
      rec.set('scope', 'student')
      rec.set('created_by_name', 'Revalidação turmas 0111')
      rec.set('updated_by_name', 'Revalidação turmas 0111')
      rec.set('clients_count', 0)
      app.save(rec)
      const id = String(rec.id)
      infoPorId[id] = { scope: 'student', nome: chaveNome(nome) }
      porNomeETeam[String(team || '') + '|' + chaveNome(nome)] = { id: id, scope: 'student' }
      return id
    }

    // ---------- students ----------
    let alterados = 0
    let tagsAdicionadas = 0
    let tagsRemovidas = 0
    let tagsCriadas = 0
    let jaOk = 0
    let semTurma = 0

    const students = app.findRecordsByFilter('students', '', '', 5000, 0)
    for (const student of students) {
      const serie = serieNorm(student.getString('grade', ''))
      const turno = turnoNorm(student.getString('shift', ''))
      if (!serie || !turno) {
        semTurma++
        continue
      }

      const letra = String(student.getString('class', '') || '')
        .trim()
        .toLowerCase()
      const candidatos = []
      if (letra) candidatos.push(serie + '-' + letra + ' (' + turno + ')')
      candidatos.push(serie + ' (' + turno + ')')

      const team = String(student.getString('team', '') || '')
      let tagId = null
      for (const nomeCand of candidatos) {
        tagId = buscarTag(team, nomeCand)
        if (tagId) break
      }
      if (!tagId) {
        tagId = criarTag(team, candidatos[0])
        tagsCriadas++
      }

      const atuais = (student.getStringSlice('tags') || []).map((t) => String(t))
      const mantidas = []
      let mudou = false
      for (const id of atuais) {
        const info = infoPorId[id]
        const ehTurmaErrada =
          info &&
          (info.scope === 'student' || info.scope === 'both') &&
          pareceTagTurma(info.nome) &&
          id !== tagId
        if (ehTurmaErrada) {
          mudou = true
          tagsRemovidas++
          continue
        }
        mantidas.push(id)
      }
      if (mantidas.indexOf(tagId) === -1) {
        mantidas.push(tagId)
        mudou = true
        tagsAdicionadas++
      }

      if (!mudou) {
        jaOk++
        continue
      }
      student.set('tags', mantidas)
      app.save(student)
      alterados++
    }

    console.log(
      '[0111] students alterados: ' +
        alterados +
        ' (tags adicionadas: ' +
        tagsAdicionadas +
        ', removidas: ' +
        tagsRemovidas +
        ', catálogo criadas: ' +
        tagsCriadas +
        '); já ok: ' +
        jaOk +
        '; sem grade/turno: ' +
        semTurma,
    )
  },
  (app) => {
    // down: sem reversão (tags de turma são recalculáveis e a limpeza é idempotente).
  },
)
