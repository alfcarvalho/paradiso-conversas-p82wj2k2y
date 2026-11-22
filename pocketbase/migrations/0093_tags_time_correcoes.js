///
/// 0093 — Tags do time + correções de dados da Run 1.
///
/// 1) Correções de dados (idempotentes):
///    a. Maria Helena de Araújo Matias: enrollment 2027 → status "desistente"
///       (ela não renovou a 2027, mas ainda pode rematricular — sem status
///       definitivo de saída).
///    b. Apagar o enrollment 2026 órfão (sem student), id
///       udndjfefpguo7t9 — lixo do modelo demo anterior.
///    c. A observação "Não renovou: 15%. Ligar terça a tarde" fica no
///       campo notes do REGISTRO do aluno (students).
/// 2) Campo `scope` (select: contact | student | both) na coleção tags.
/// 3) Tags do time: reaproveita as tags já importadas do RD Station
///    (Pai, Mãe, Colaborador, Família Matriculada, Família Fundadora) e
///    cria as que faltam (Responsável + as três de rematrícula 2027).
///    Nunca duplica: casa por nome exato dentro do time.
///
/// MEMÓRIA DE JSVM (padrão das 0088/0092): sem app.count; findRecordsByFilter
/// para tudo; sem spread/destruturação; getByName devolve null (testar retorno).
///
migrate(
  (app) => {
    const normalizar = (s) =>
      String(s || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim()

    const nomeMaria = normalizar('Maria Helena de Araújo Matias')

    // ======================================================================
    // 1. Correções de dados
    // ======================================================================
    let maria = null
    const alunos = app.findRecordsByFilter('students', '', '', 0, 0)
    for (const a of alunos) {
      if (normalizar(a.get('full_name')) === nomeMaria) {
        maria = a
        break
      }
    }

    if (maria) {
      // 1a. enrollment 2027 dela → desistente
      let ajustados2027 = 0
      const enrollsMaria = app.findRecordsByFilter(
        'enrollments',
        'student = "' + maria.id + '"',
        '',
        0,
        0,
      )
      for (const e of enrollsMaria) {
        if (Number(e.get('enrollment_year')) === 2027 && e.get('status') !== 'desistente') {
          e.set('status', 'desistente')
          app.save(e)
          ajustados2027++
        }
      }

      // 1c. observação no registro do aluno
      const obs = 'Não renovou: 15%. Ligar terça a tarde'
      if ((maria.get('notes') || '') !== obs) {
        maria.set('notes', obs)
        app.save(maria)
      }
      console.log(
        '0093: Maria Helena (' + maria.id + ') — enrollment 2027 ajustado: ' + ajustados2027 + '.',
      )
    } else {
      console.log('0093: AVISO — registro de Maria Helena não encontrado em students.')
    }

    // 1b. enrollment 2026 órfão (sem student) — lixo do modelo demo.
    // Defensivo: só apaga se de fato não tiver student vinculado.
    let orfaosApagados = 0
    const enrollsTodos = app.findRecordsByFilter('enrollments', '', '', 0, 0)
    for (const e of enrollsTodos) {
      if (e.id !== 'udndjfefpguo7t9') continue
      if (!e.get('student')) {
        app.delete(e)
        orfaosApagados++
      } else {
        console.log(
          '0093: enrollment udndjfefpguo7t9 AGORA TEM student (' +
            e.get('student') +
            ') — não apagado.',
        )
      }
      break
    }
    console.log('0093: enrollments órfãos apagados: ' + orfaosApagados + '.')

    // ======================================================================
    // 2. Campo scope na coleção tags
    // ======================================================================
    const colTags = app.findCollectionByNameOrId('tags')
    if (!colTags.fields.getByName('scope')) {
      colTags.fields.add(
        new SelectField({
          name: 'scope',
          required: false,
          maxSelect: 1,
          values: ['contact', 'student', 'both'],
        }),
      )
      app.save(colTags)
      console.log('0093: campo tags.scope criado.')
    } else {
      console.log('0093: campo tags.scope já existia.')
    }

    // ======================================================================
    // 3. Tags do time (reaproveita existentes, cria as faltantes)
    // ======================================================================
    let teamId = ''
    if (maria) teamId = maria.get('team') || ''
    if (!teamId) {
      const teams = app.findRecordsByFilter('teams', '', '', 1, 0)
      if (teams.length > 0) teamId = teams[0].id
    }
    if (!teamId) {
      console.log('0093: AVISO — nenhum team encontrado; tags do time não criadas.')
      return
    }

    const DESEJADAS = [
      { nome: 'Pai', escopo: 'contact', cor: '' },
      { nome: 'Mãe', escopo: 'contact', cor: '' },
      { nome: 'Responsável', escopo: 'contact', cor: '' },
      { nome: 'Colaborador', escopo: 'contact', cor: '' },
      { nome: 'Família Matriculada', escopo: 'both', cor: '' },
      { nome: 'Família Fundadora', escopo: 'both', cor: '' },
      { nome: 'Rematrícula 2027 Pendente', escopo: 'student', cor: '#f59e0b' },
      { nome: 'Rematriculado 2027', escopo: 'student', cor: '#22c55e' },
      { nome: 'Matriculado 2027', escopo: 'student', cor: '#3b82f6' },
    ]

    const existentes = app.findRecordsByFilter('tags', 'team = "' + teamId + '"', '', 0, 0)
    const porNome = new Map()
    for (const t of existentes) porNome.set(String(t.get('name')).trim(), t)

    let criadas = 0
    let escoposAtualizados = 0
    for (const d of DESEJADAS) {
      let tag = porNome.get(d.nome)
      if (!tag) {
        tag = new Record(colTags)
        tag.set('team', teamId)
        tag.set('name', d.nome)
        criadas++
        console.log('0093: tag criada: ' + d.nome)
      }
      let mudou = false
      if ((tag.get('scope') || '') !== d.escopo) {
        tag.set('scope', d.escopo)
        mudou = true
      }
      if (d.cor && (tag.get('color') || '') !== d.cor) {
        tag.set('color', d.cor)
        mudou = true
      }
      if (mudou || criadas > 0) {
        app.save(tag)
        if (mudou) escoposAtualizados++
      }
    }
    console.log(
      '0093: tags do time — criadas ' +
        criadas +
        ', com escopo/cor ajustados ' +
        escoposAtualizados +
        '.',
    )
  },
  (app) => {
    // down: só remove o campo scope — as tags criadas permanecem (conteúdo).
    try {
      const col = app.findCollectionByNameOrId('tags')
      if (col.fields.getByName('scope')) {
        col.fields.removeByName('scope')
        app.save(col)
      }
    } catch (_) {}
  },
)
