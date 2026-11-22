///
/// 0092 — Migração do modelo de alunos: matrícula anual em enrollments + tags.
///
/// Produto: a PESSOA tem 1 registro único em students, para sempre; a
/// MATRÍCULA ANUAL passa a ser um registro atrelado. A coleção `enrollments`
/// JÁ EXISTIA (modelo demo da 0005: student_name/deal/status confirmada...),
/// então esta migration EVOLUI ela in-place: adiciona os campos do novo
/// modelo (student, enrollment_year, parent_contact, plan, notes,
/// mother_phone, father_phone) e ALARGA os selects status e shift para o
/// union dos dois modelos — o frontend antigo (Rematricula/Dashboard/Loyalty)
/// continua funcionando até a run de frontend; os campos novos ficam
/// opcionais por enquanto e passam a required na run 3.
///
/// 1) Evolução da coleção enrollments (novo modelo + selects alargados).
/// 2) Campo `tags` (multi-relation → tags) em contacts e em students —
///    preenchido na run seguinte; aqui só a infraestrutura.
/// 3) Consolidação de alunos duplicados: 1 registro de aluno + 1 enrollment
///    por ano. Caso conhecido primeiro (Maria Helena de Araújo Matias),
///    depois varredura geral por nome canônico entre anos.
/// 4) Backfill idempotente: para cada registro de students cria/atualiza o
///    enrollment espelho do próprio registro (cobre 2026 E 2027).
///
/// MEMÓRIA DE ESTA JSVM (padrão das migrations 0088/0090):
/// - NÃO existe app.count — contagem é findRecordsByFilter(...).length;
/// - findFirstRecordByData é não-confiável — sempre findRecordsByFilter;
/// - campo json chega como array de NÚMEROS (bytes UTF-8) → decodificar;
/// - NUNCA usar spread/destruturação (transpilam p/ __spread* inexistentes);
/// - filtro por campo de RELAÇÃO vazio: NUNCA `!=''` (400) — trazer todos e
///   checar no código.
///
migrate(
  (app) => {
    const ANO_CORRENTE = 2027

    // ======================================================================
    // 1. Evolução da coleção enrollments
    // ======================================================================
    const colEnroll = app.findCollectionByNameOrId('enrollments')

    // getByName devolve null quando o campo não existe (padrão das 0004/0005 —
    // NÃO levanta exceção): o teste de existência tem de ser o valor de retorno.
    const garantirCampo = (col, nome, criar) => {
      if (col.fields.getByName(nome)) return
      col.fields.add(criar())
      console.log('0092: campo ' + col.name + '.' + nome + ' criado.')
    }

    // Campos criados com construtores TIPADOS — o JSVM do PocketBase não
    // materializa campos via `new Field({ type: ... })` genérico: o campo não
    // entra no schema da coleção, a tabela nunca ganha a coluna e os índices
    // criados logo depois falham ("no such column: student").
    // student: relation → students (o dono da matrícula)
    garantirCampo(
      colEnroll,
      'student',
      () =>
        new RelationField({
          name: 'student',
          required: false,
          collectionId: app.findCollectionByNameOrId('students').id,
          maxSelect: 1,
        }),
    )
    // enrollment_year: número (ano letivo da matrícula)
    garantirCampo(
      colEnroll,
      'enrollment_year',
      () => new NumberField({ name: 'enrollment_year', required: false, onlyInt: true }),
    )
    // parent_contact: relation → contacts (responsável da matrícula)
    garantirCampo(
      colEnroll,
      'parent_contact',
      () =>
        new RelationField({
          name: 'parent_contact',
          required: false,
          collectionId: app.findCollectionByNameOrId('contacts').id,
          maxSelect: 1,
        }),
    )
    // plan: select igual ao de students
    garantirCampo(
      colEnroll,
      'plan',
      () =>
        new SelectField({
          name: 'plan',
          required: false,
          maxSelect: 1,
          values: [
            'integral',
            'semi_integral',
            'medio',
            'fundamental_1',
            'fundamental_2',
            'infantil',
          ],
        }),
    )
    // notes, mother_phone, father_phone: texto
    garantirCampo(colEnroll, 'notes', () => new TextField({ name: 'notes' }))
    garantirCampo(colEnroll, 'mother_phone', () => new TextField({ name: 'mother_phone' }))
    garantirCampo(colEnroll, 'father_phone', () => new TextField({ name: 'father_phone' }))
    // student_dob: já existia no modelo demo (0005) — garantir por segurança,
    // pois o backfill preenche a partir de students.date_of_birth.
    garantirCampo(colEnroll, 'student_dob', () => new DateField({ name: 'student_dob' }))

    // status: union dos dois modelos (demo usa confirmada/cancelada/...
    // até a run 3; o novo modelo usa ativo/desistente/transferido/concluiu)
    const fStatus = colEnroll.fields.getByName('status')
    fStatus.values = [
      'ativo',
      'transferido',
      'concluiu',
      'desistente',
      'pendente_documentos',
      'confirmada',
      'cancelada',
    ]
    // shift: students também tem integral
    const fShift = colEnroll.fields.getByName('shift')
    fShift.values = ['matutino', 'vespertino', 'integral']

    // Índices de consulta do novo modelo (idempotentes)
    colEnroll.addIndex('idx_enrollments_student', false, 'student', '')
    colEnroll.addIndex('idx_enrollments_year', false, 'enrollment_year', '')
    app.save(colEnroll)
    console.log('0092: enrollments evoluída (novo modelo + selects alargados).')

    // ======================================================================
    // 2. Campo tags (multi-relation → tags) em contacts e students
    // ======================================================================
    const tagsId = app.findCollectionByNameOrId('tags').id
    const garantirTags = (nomeColecao) => {
      const col = app.findCollectionByNameOrId(nomeColecao)
      if (col.fields.getByName('tags')) {
        console.log('0092: campo tags já existia em ' + nomeColecao + '.')
        return
      }
      col.fields.add(new RelationField({ name: 'tags', collectionId: tagsId, maxSelect: 20 }))
      app.save(col)
      console.log('0092: campo tags criado em ' + nomeColecao + '.')
    }
    garantirTags('contacts')
    garantirTags('students')

    // ======================================================================
    // 3. Consolidação de duplicados (ANTES do backfill, para cada pessoa
    //    ter 1 único registro de aluno quando o enrollment for criado)
    // ======================================================================

    // Utilidades
    const normalizar = (s) =>
      String(s || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim()

    // "Completeness" de um registro: mais campos preenchidos = mais completo.
    const pontuar = (r) => {
      let p = 0
      if (r.get('date_of_birth')) p += 3
      if (r.get('mother_name')) p += 2
      if (r.get('father_name')) p += 2
      if (r.get('mother_phone')) p += 2
      if (r.get('father_phone')) p += 2
      if (r.get('family_email')) p += 2
      if (r.get('class')) p += 1
      if (r.get('notes')) p += 1
      if (r.get('parent_contact')) p += 3
      if (r.get('deal')) p += 1
      return p
    }

    // Move a matrícula de `outro` para um enrollment no registro `mantido`
    // (mesma pessoa, outro ano) e apaga o duplicado. Idempotente: se já existe
    // enrollment (mantido + ano), atualiza em vez de duplicar.
    const rematricularDoOutro = (mantido, outro) => {
      const ano = outro.get('enrollment_year')
      const existentes = app.findRecordsByFilter(
        'enrollments',
        'student = "' + mantido.id + '" && enrollment_year = ' + ano,
        '',
        1,
        0,
      )
      let reg = null
      if (existentes.length > 0) {
        reg = existentes[0]
      } else {
        reg = new Record(colEnroll)
        reg.set('team', mantido.get('team'))
        reg.set('student', mantido.id)
      }
      // Modelo demo ainda exige estes dois (até a run 3 virar required novo)
      reg.set('enrollment_type', 'rematricula')
      reg.set('student_name', mantido.get('full_name'))
      reg.set('status', outro.get('status'))
      reg.set('grade', outro.get('grade'))
      reg.set('shift', outro.get('shift'))
      reg.set('enrollment_year', ano)
      reg.set('parent_contact', mantido.get('parent_contact') || '')
      reg.set('plan', outro.get('plan'))
      reg.set('notes', outro.get('notes') || '')
      reg.set('mother_phone', outro.get('mother_phone') || '')
      reg.set('father_phone', outro.get('father_phone') || '')
      app.save(reg)
      app.delete(outro)
    }

    const alunos = app.findRecordsByFilter('students', '', '', 0, 0)
    const porId = new Map()
    for (const a of alunos) porId.set(a.id, a)

    let paresConsolidados = []

    // --- Caso conhecido: Maria Helena de Araújo Matias -------------------
    const registrosMaria = []
    for (const id of ['0agvg0m1x3u2uz5', '2rs84mkz7u2c5ti']) {
      const r = porId.get(id)
      if (r) registrosMaria.push(r)
    }
    // Segurança: se algum id sumiu, casa por nome.
    if (registrosMaria.length === 0) {
      const alvoMaria = normalizar('Maria Helena de Araújo Matias')
      for (const a of alunos) {
        if (normalizar(a.get('full_name')) === alvoMaria) registrosMaria.push(a)
      }
    }
    if (registrosMaria.length >= 1) {
      let mantida = null
      let other = null
      for (const r of registrosMaria) {
        if (r.id === '0agvg0m1x3u2uz5') mantida = r
        else other = r
      }
      if (!mantida) mantida = registrosMaria[0]
      if (!other) other = registrosMaria.find((r) => r.id !== mantida.id) || null
      if (other) {
        rematricularDoOutro(mantida, other) // cria enrollment do ano do outro
        paresConsolidados.push(
          'Maria Helena de Araújo Matias (' + other.id + ' → ' + mantida.id + ')',
        )
      }
      // Limpa o nome e fixa as notas no registro único.
      if (mantida.get('full_name') !== 'Maria Helena de Araújo Matias') {
        mantida.set('full_name', 'Maria Helena de Araújo Matias')
      }
      mantida.set('notes', 'Não renovou: 15%. Ligar terça a tarde')
      app.save(mantida)
      console.log('0092: Maria Helena consolidada em ' + mantida.id + '.')
    }

    // --- Varredura geral: mesmo nome canônico entre registros -------------
    const grupos = new Map()
    for (const a of alunos) {
      if (!porId.has(a.id)) continue // já apagado na consolidação acima
      const nome = normalizar(a.get('full_name'))
      if (!nome) continue
      if (!grupos.has(nome)) grupos.set(nome, [])
      grupos.get(nome).push(a)
    }
    for (const [nome, grupo] of grupos) {
      if (grupo.length < 2) continue
      // Só interessa quando os registros são de anos diferentes (mesma pessoa
      // matriculada em 2 anos). Mesmo ano + mesmo nome = ambíguo, não mexer.
      const anos = new Map()
      for (const r of grupo) {
        const y = r.get('enrollment_year')
        if (!anos.has(y)) anos.set(y, r)
      }
      if (anos.size < 2) continue
      let mantido = grupo[0]
      for (const r of grupo) {
        if (pontuar(r) > pontuar(mantido)) mantido = r
        else if (
          pontuar(r) === pontuar(mantido) &&
          String(r.get('updated')) > String(mantido.get('updated'))
        )
          mantido = r
      }
      let contou = false
      for (const r of grupo) {
        if (r.id === mantido.id) continue
        rematricularDoOutro(mantido, r)
        contou = true
      }
      if (contou) {
        paresConsolidados.push(nome + ' (' + grupo.length + ' registros → ' + mantido.id + ')')
      }
    }

    if (paresConsolidados.length > 0) {
      console.log('0092: pares consolidados: ' + paresConsolidados.join(' | '))
    } else {
      console.log('0092: nenhuma duplicata a consolidar.')
    }

    // ======================================================================
    // 4. Backfill de enrollments espelhando students (cobre todos os anos)
    // ======================================================================
    let criados = 0
    let atualizados = 0
    const alunosFinais = app.findRecordsByFilter('students', '', '', 0, 0)
    // Índice: id do aluno → [enrollments] para idempotência sem N consultas
    const enrollsPorAluno = new Map()
    const enrolls = app.findRecordsByFilter('enrollments', '', '', 0, 0)
    for (const e of enrolls) {
      const sid = e.get('student')
      if (!sid) continue
      if (!enrollsPorAluno.has(sid)) enrollsPorAluno.set(sid, new Map())
      const porAno = enrollsPorAluno.get(sid)
      const y = e.get('enrollment_year')
      if (y && !porAno.has(y)) porAno.set(y, e)
    }

    for (const s of alunosFinais) {
      const ano = s.get('enrollment_year')
      const dados = {
        status: s.get('status'),
        grade: s.get('grade'),
        shift: s.get('shift'),
        plan: s.get('plan'),
        notes: s.get('notes'),
        mother_phone: s.get('mother_phone'),
        father_phone: s.get('father_phone'),
      }
      const porAno = enrollsPorAluno.get(s.id)
      const existente = porAno ? porAno.get(ano) || null : null
      if (existente) {
        // Só atualiza se divergir (idempotência real, sem tocar updated à toa).
        if (
          existente.get('status') === dados.status &&
          existente.get('grade') === dados.grade &&
          existente.get('shift') === dados.shift &&
          existente.get('plan') === dados.plan &&
          (existente.get('notes') || '') === (dados.notes || '') &&
          (existente.get('mother_phone') || '') === (dados.mother_phone || '') &&
          (existente.get('father_phone') || '') === (dados.father_phone || '') &&
          (existente.get('parent_contact') || '') === (s.get('parent_contact') || '') &&
          (existente.get('student_name') || '') === (s.get('full_name') || '')
        ) {
          continue
        }
        const reg = existente
        reg.set('student_name', s.get('full_name') || '')
        reg.set('status', dados.status)
        reg.set('grade', dados.grade)
        reg.set('shift', dados.shift)
        reg.set('plan', dados.plan)
        reg.set('enrollment_year', ano)
        reg.set('parent_contact', s.get('parent_contact') || '')
        reg.set('notes', dados.notes || '')
        reg.set('mother_phone', dados.mother_phone || '')
        reg.set('father_phone', dados.father_phone || '')
        app.save(reg)
        atualizados++
      } else {
        const reg = new Record(colEnroll)
        reg.set('team', s.get('team'))
        reg.set('student', s.id)
        reg.set('student_name', s.get('full_name') || '')
        reg.set('student_dob', s.get('date_of_birth') || '')
        reg.set('enrollment_type', 'rematricula')
        reg.set('status', dados.status)
        reg.set('grade', dados.grade)
        reg.set('shift', dados.shift)
        reg.set('plan', dados.plan)
        reg.set('enrollment_year', ano)
        reg.set('parent_contact', s.get('parent_contact') || '')
        reg.set('notes', dados.notes || '')
        reg.set('mother_phone', dados.mother_phone || '')
        reg.set('father_phone', dados.father_phone || '')
        app.save(reg)
        criados++
      }
    }
    const e2026 = app.findRecordsByFilter('enrollments', 'enrollment_year = 2026', '', 0, 0).length
    const e2027 = app.findRecordsByFilter(
      'enrollments',
      'enrollment_year = ' + ANO_CORRENTE,
      '',
      0,
      0,
    ).length
    console.log(
      '0092: backfill fim — criados ' +
        criados +
        ', atualizados ' +
        atualizados +
        '; enrollments 2026 = ' +
        e2026 +
        ', ' +
        ANO_CORRENTE +
        ' = ' +
        e2027 +
        '; students = ' +
        alunosFinais.length +
        '.',
    )
  },
  (app) => {
    // down: desfaz a evolução — remove campos do novo modelo e restaura selects
    try {
      const col = app.findCollectionByNameOrId('enrollments')
      for (const nome of [
        'student',
        'enrollment_year',
        'parent_contact',
        'plan',
        'notes',
        'mother_phone',
        'father_phone',
        'student_dob',
      ]) {
        if (col.fields.getByName(nome)) col.fields.removeByName(nome)
      }
      try {
        const fStatus = col.fields.getByName('status')
        fStatus.values = ['pendente_documentos', 'confirmada', 'cancelada']
      } catch (_) {}
      try {
        const fShift = col.fields.getByName('shift')
        fShift.values = ['matutino', 'vespertino']
      } catch (_) {}
      try {
        const fDob = col.fields.getByName('student_dob')
        fDob.required = false
      } catch (_) {}
      col.removeIndex('idx_enrollments_student')
      col.removeIndex('idx_enrollments_year')
      app.save(col)
    } catch (_) {}
    for (const nome of ['contacts', 'students']) {
      try {
        const col = app.findCollectionByNameOrId(nome)
        col.fields.getByName('tags')
        col.fields.removeByName('tags')
        app.save(col)
      } catch (_) {}
    }
  },
)
