// 0121 — Campo `matriculas` em students (Run 7 — Matrículas 2027).
//
// Conceito (decisão do usuário): o aluno cursa a turma de 2026 (identidade);
// a matrícula de 2027 é DADO. `matriculas` é a lista de anos com matrícula
// conhecida (ex.: ["2026","2027"]). `enrollment_year` de NINGUÉM muda.
//
// O backfill (2026 para quem tem enrollment_year=2026; 2027 para os 153 da
// base_aux_contratos_2027) e as tags rodam na ROTA TEMPORÁRIA sob demanda —
// nunca nesta migration (não pode repetir a cada apply).
//
// Estrutura idempotente: cria o campo só se não existir.

migrate(
  (app) => {
    const coll = app.findCollectionByNameOrId('students')
    let jaTem = false
    for (const f of coll.fields) {
      if (f.name === 'matriculas') jaTem = true
    }
    if (jaTem) return
    coll.fields.add(
      new Field({
        name: 'matriculas',
        type: 'select',
        maxSelect: 3,
        values: ['2026', '2027', '2028'],
      }),
    )
    app.save(coll)
  },
  (app) => {
    const coll = app.findCollectionByNameOrId('students')
    const restantes = []
    for (const f of coll.fields) {
      if (f.name !== 'matriculas') restantes.push(f)
    }
    coll.setFields(restantes)
    app.save(coll)
  },
)
