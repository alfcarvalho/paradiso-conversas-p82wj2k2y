// 0109 — Escopo de tags (PASSO 1/2): catálogo + limpeza em students.
//
// Regra de produto:
//  - tag de PAI ("Responsável financeiro", "Pai", "Mãe") NUNCA aparece na ficha do aluno
//    → scope = 'contact' (mantém o valor já usado pelo catálogo para tags de contato/pai);
//  - tag de FILHO (turma "infantil 2-b (vespertino)", "1º ano (vespertino)", turno
//    "Vespertino"/"Matutino", "regular") → scope = 'student';
//  - demais tags → scope = 'both'.
//
// (a) Marca o escopo no catálogo `tags` (idempotente).
// (c) Limpa `students.tags`: remove tags de escopo-pais e tags de turma que não
//     correspondem à série/turno do próprio aluno (idempotente — 2ª execução não muda nada).
//
// Notas de plataforma respeitadas: migrations JSVM usam findRecordsByFilter (nunca SQL
// bruto de leitura); campo number vazio = 0.

migrate(
  (app) => {
    // ---------- helpers ----------
    const ESCOPO_PAIS = ['Responsável financeiro', 'Pai', 'Mãe']

    // Turmas: "infantil 2-b (vespertino)", "1º ano (matutino)", etc.
    const isTurma = (nome) =>
      /\((matutino|vespertino|integral)\)/i.test(nome) && /(ano|infantil)/i.test(nome)

    // Turnos e "regular" por nome exato (case-insensitive).
    const isTurnoOuRegular = (nome) =>
      ['vespertino', 'matutino', 'integral', 'regular'].includes(String(nome).trim().toLowerCase())

    const turnoNorm = (t) => {
      const v = String(t || '')
        .trim()
        .toLowerCase()
      return v === 'matutino' || v === 'vespertino' || v === 'integral' ? v : ''
    }

    // Tag de turma esperada para o aluno: class se for turma; senão grade + turno.
    const turmaDoAluno = (student) => {
      const turma = String(student.getString('class', '') || '')
      if (turma && isTurma(turma)) return turma.trim().toLowerCase()
      const serie = String(student.getString('grade', '') || '')
        .trim()
        .toLowerCase()
      if (!serie) return ''
      const turno = turnoNorm(student.getString('shift', ''))
      return turno ? serie + ' (' + turno + ')' : serie
    }

    // ---------- (a) Catálogo: escopo por nome ----------
    let paisMarcadas = 0
    let alunoMarcadas = 0
    let ambosMarcadas = 0

    const todasTags = app.findRecordsByFilter('tags', '', 'name', 500, 0)
    for (const tag of todasTags) {
      const nome = String(tag.getString('name', ''))
      let escopo = 'both'
      if (ESCOPO_PAIS.indexOf(nome) !== -1) {
        escopo = 'contact'
      } else if (isTurma(nome) || isTurnoOuRegular(nome)) {
        escopo = 'student'
      }
      if (String(tag.getString('scope', 'both') || 'both') === escopo) continue // idempotente
      tag.set('scope', escopo)
      tag.set('updated_by_name', 'Escopo de tags 0109')
      app.save(tag)
      if (escopo === 'contact') paisMarcadas++
      else if (escopo === 'student') alunoMarcadas++
      else ambosMarcadas++
    }
    console.log(
      '[0109] catálogo: ' +
        paisMarcadas +
        ' pais / ' +
        alunoMarcadas +
        ' alunos / ' +
        ambosMarcadas +
        ' ambos',
    )

    // ---------- (c) Limpeza em students ----------
    let studentsAlterados = 0
    let removidasPais = 0
    let removidasTurma = 0

    const students = app.findRecordsByFilter('students', '', '', 2000, 0)
    for (const student of students) {
      const tagIds = student.getStringSlice('tags') || []
      if (!tagIds.length) continue

      const turma = turmaDoAluno(student)

      const mantidas = []
      let mudou = false
      for (const tagId of tagIds) {
        let tag
        try {
          tag = app.findRecordById('tags', String(tagId))
        } catch (e) {
          mudou = true // tag apagada do catálogo — limpa referência órfã
          continue
        }
        const nome = String(tag.getString('name', ''))

        if (ESCOPO_PAIS.indexOf(nome) !== -1) {
          removidasPais++
          mudou = true // tag de pai nunca fica no aluno
          continue
        }
        if (isTurma(nome)) {
          // Mantém apenas a tag de turma que corresponde à série/turno do aluno.
          if (!turma || nome.trim().toLowerCase() !== turma) {
            removidasTurma++
            mudou = true
            continue
          }
        }
        mantidas.push(String(tagId))
      }

      if (mudou) {
        student.set('tags', mantidas)
        app.save(student)
        studentsAlterados++
      }
    }

    console.log(
      '[0109] students: ' +
        studentsAlterados +
        ' alterados, ' +
        removidasPais +
        ' tags de pai e ' +
        removidasTurma +
        ' tags de turma erradas removidas',
    )
  },
  (app) => {
    // down: sem reversão de dados (a limpeza é destrutiva por natureza);
    // o escopo marcado permanece (inofensivo).
  },
)
