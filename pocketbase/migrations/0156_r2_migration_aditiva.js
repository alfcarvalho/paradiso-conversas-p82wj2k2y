/// <reference path="../pb_data/types.d.ts" />
// ============================================================================
// Rodada R2 (briefing v8, seção 8 — LISTA FECHADA) — MIGRATION ADITIVA.
// Fonte única: Briefing_Skip_v8_Paradiso-7c312.docx.
//
// Cria EXATAMENTE os 40 campos da seção 8 + coleção historico + índice único
// comum (student, enrollment_year) + semente de nivel_cadastro (D37/D20).
//
// NÃO cria: aluno em enrollments (D34 — reutiliza student), ano_letivo (D24 —
// reutiliza enrollment_year), observacoes (D21 — notes já existe), certidão/
// RG/profissão (fora da lista da seção 8), nenhum campo de origem (D8).
// NÃO remove, renomeia ou apaga nenhum campo existente (aposentadoria é R8).
// Nenhuma escrita de dados de carga nesta rodada. Sem backup aqui (D39 — R2b).
//
// Contexto JSVM deste projeto: sem helpers top-level (toda lógica inline no
// callback); sem countRecords/COUNT (contagens via listagem em memória).
//
// Idempotente: cada campo só é adicionado se ainda não existir; a semente só
// preenche registros cujo nivel_cadastro ainda esteja vazio.
// ============================================================================
migrate(
  (app) => {
    const contactsId = app.findCollectionByNameOrId('contacts').id
    const gradesId = app.findCollectionByNameOrId('school_grades').id
    const classesId = app.findCollectionByNameOrId('school_classes').id

    // ---------------------------------------------------------------- students
    // 2 campos novos: cpf (text, SEM unique — D5) e sexo (select M/F)
    const students = app.findCollectionByNameOrId('students')
    const novosStudents = [
      () => new TextField({ name: 'cpf' }),
      () => new SelectField({ name: 'sexo', values: ['M', 'F'], maxSelect: 1 }),
    ]
    for (const criar of novosStudents) {
      const campo = criar()
      if (!students.fields.getByName(campo.name)) {
        students.fields.add(campo)
      }
    }
    app.save(students)

    // ---------------------------------------------------------------- contacts
    // 9 campos novos (D20, D32, D33)
    const contacts = app.findCollectionByNameOrId('contacts')
    const novosContacts = [
      () =>
        new SelectField({
          name: 'categorias',
          values: [
            'responsavel_familiar',
            'colaborador',
            'fornecedor',
            'interessado',
            'parceiro',
            'ex_aluno',
            'outro',
          ],
          maxSelect: 7,
        }),
      () =>
        new SelectField({
          name: 'vinculo_familiar',
          values: ['mae', 'pai', 'avo', 'avo_materno', 'tio', 'tia', 'responsavel_legal', 'outro'],
          maxSelect: 1,
        }),
      () => new BoolField({ name: 'familia_fundadora' }),
      () => new SelectField({ name: 'faixa_fundadora', values: ['A', 'B', 'C'], maxSelect: 1 }),
      () => new TextField({ name: 'cpf' }),
      () => new TextField({ name: 'email_2' }),
      () =>
        new SelectField({ name: 'nivel_cadastro', values: ['simples', 'completo'], maxSelect: 1 }),
      () => new SelectField({ name: 'sexo', values: ['M', 'F'], maxSelect: 1 }),
      () => new TextField({ name: 'notes' }),
    ]
    for (const criar of novosContacts) {
      const campo = criar()
      if (!contacts.fields.getByName(campo.name)) {
        contacts.fields.add(campo)
      }
    }
    app.save(contacts)

    // -------------------------------------------------------------- enrollments
    // 29 campos novos, EXATAMENTE os da seção 8 do v8. Reutiliza student,
    // enrollment_year e notes — não cria aluno, ano_letivo nem observacoes.
    const enrollments = app.findCollectionByNameOrId('enrollments')
    const novosEnrollments = [
      () =>
        new SelectField({
          name: 'etapa_ensino',
          values: ['educacao_infantil', 'fundamental_anos_iniciais', 'fundamental_anos_finais'],
          maxSelect: 1,
        }),
      () =>
        new RelationField({
          name: 'serie',
          collectionId: gradesId,
          maxSelect: 1,
        }),
      () =>
        new RelationField({
          name: 'turma',
          collectionId: classesId,
          maxSelect: 1,
        }),
      () =>
        new SelectField({
          name: 'turno',
          values: ['matutino', 'vespertino', 'integral'],
          maxSelect: 1,
        }),
      () =>
        new SelectField({
          name: 'regime_1',
          values: ['estendido', 'semi_integral', 'integral'],
          maxSelect: 1,
        }),
      () => new NumberField({ name: 'dias_regime_1', onlyInt: true, min: 0 }),
      () =>
        new SelectField({
          name: 'regime_2',
          values: ['estendido', 'semi_integral', 'integral'],
          maxSelect: 1,
        }),
      () => new NumberField({ name: 'dias_regime_2', onlyInt: true, min: 0 }),
      () =>
        new SelectField({
          name: 'plano_financeiro',
          values: ['Padrao', 'Desconto_Padrao', 'Desconto_Extra', 'Bolsa', 'Desconto_Permuta'],
          maxSelect: 1,
        }),
      () =>
        new SelectField({
          name: 'situacao_desconto',
          values: ['ok', 'percentual_a_confirmar', 'negociado_abaixo_da_politica'],
          maxSelect: 1,
        }),
      () => new NumberField({ name: 'desconto_fundador', onlyInt: false, min: 0 }),
      () => new NumberField({ name: 'desconto_irmaos', onlyInt: false, min: 0 }),
      () => new NumberField({ name: 'desconto_adicional', onlyInt: false, min: 0 }),
      () => new NumberField({ name: 'desconto_antecipacao', onlyInt: false, min: 0 }),
      () => new NumberField({ name: 'desconto_total', onlyInt: false, min: 0 }),
      () => new NumberField({ name: 'valor_matricula_escolar', onlyInt: false, min: 0 }),
      () => new NumberField({ name: 'valor_parcela_escolar', onlyInt: false, min: 0 }),
      () => new NumberField({ name: 'numero_parcelas', onlyInt: true, min: 0 }),
      () => new TextField({ name: 'alimentacao_tipo' }),
      () => new NumberField({ name: 'alimentacao_dias', onlyInt: true, min: 0 }),
      () => new NumberField({ name: 'valor_parcela_alimentacao', onlyInt: false, min: 0 }),
      () => new NumberField({ name: 'desconto_alimentacao', onlyInt: false, min: 0 }),
      () =>
        new SelectField({ name: 'status_matricula', values: ['ativa', 'cancelada'], maxSelect: 1 }),
      () => new TextField({ name: 'motivo_cancelamento' }),
      () => new DateField({ name: 'data_matricula' }),
      () => new NumberField({ name: 'dia_vencimento', onlyInt: true, min: 0 }),
      () =>
        new RelationField({
          name: 'responsavel_financeiro',
          collectionId: contactsId,
          maxSelect: 1,
        }),
      () => new TextField({ name: 'responsavel_financeiro_nome' }),
      // arquivada (D25) — bool; sem valor gravado lê como false (nativo PocketBase)
      () => new BoolField({ name: 'arquivada' }),
    ]
    for (const criar of novosEnrollments) {
      const campo = criar()
      if (!enrollments.fields.getByName(campo.name)) {
        enrollments.fields.add(campo)
      }
    }
    app.save(enrollments)

    // ---------------------------------------------------------------- historico
    // Coleção nova (D9 + seção 11). Sem API rules para usuário comum: só
    // superuser/espaço de serviço escreve; leitura também restrita a admins.
    let historico = null
    try {
      historico = app.findCollectionByNameOrId('historico')
    } catch (_) {
      historico = null
    }
    if (!historico) {
      // Coleção NOVA usa campos como objetos planos (padrão que funciona na JSVM
      // deste projeto — ver 0115); as classes (new TextField) são para fields.add.
      historico = new Collection({
        name: 'historico',
        type: 'base',
        fields: [
          { name: 'colecao', type: 'text', required: true },
          { name: 'registro_id', type: 'text', required: true },
          { name: 'campo', type: 'text', required: true },
          { name: 'valor_anterior', type: 'text' },
          { name: 'valor_novo', type: 'text' },
          {
            name: 'origem',
            type: 'select',
            values: ['carga_inicial', 'manual', 'importacao', 'api'],
            maxSelect: 1,
            required: true,
          },
          { name: 'usuario', type: 'text' },
          { name: 'data', type: 'autodate', onCreate: true, onUpdate: false },
        ],
        indexes: ['CREATE INDEX idx_historico_rastro ON historico (colecao, registro_id, data)'],
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
      })
      app.save(historico)
    }

    // ------------------------------------------------- índice único comum (D35)
    // (student, enrollment_year) — não parcial. Diagnóstico R2: 0 duplicados.
    const enrollments2 = app.findCollectionByNameOrId('enrollments')
    let temIndiceUnico = false
    try {
      const idx = enrollments2.indexes || []
      for (let i = 0; i < idx.length; i++) {
        if (String(idx[i]).indexOf('student, enrollment_year') >= 0) temIndiceUnico = true
        if (String(idx[i]).indexOf('`student`, `enrollment_year`') >= 0) temIndiceUnico = true
      }
    } catch (_) {}
    if (!temIndiceUnico) {
      enrollments2.indexes.push(
        'CREATE UNIQUE INDEX idx_enrollments_student_year ON enrollments (student, enrollment_year)',
      )
    }
    app.save(enrollments2)

    // ------------------------------------------ semente de nivel_cadastro (D37)
    // Por condição no BANCO: children não vazio → completo; senão → simples.
    // Esperado: ~310 completo / ~89 simples. Idempotente: só preenche vazio.
    const PAGE = 3000
    let offset = 0
    let completo = 0
    let simples = 0
    for (let guard = 0; guard < 200; guard++) {
      const page = app.findRecordsByFilter('contacts', 'nivel_cadastro = ""', '', PAGE, offset, {})
      if (page.length === 0) break
      for (let i = 0; i < page.length; i++) {
        const c = page[i]
        let ch = []
        try {
          ch = c.get('children') || []
        } catch (_) {
          ch = []
        }
        if (!Array.isArray(ch)) {
          ch = String(ch || '')
            .split(',')
            .filter((x) => x)
        }
        if (ch.length > 0) {
          c.set('nivel_cadastro', 'completo')
          completo++
        } else {
          c.set('nivel_cadastro', 'simples')
          simples++
        }
        app.save(c)
      }
      if (page.length < PAGE) break
      // offset permanece 0: os registros recém-preenchidos deixam de casar com
      // o filtro, então a próxima leitura a partir de 0 pega os restantes
      offset += 0
    }
    console.log(
      '[R2 migration] nivel_cadastro semeado: completo=' + completo + ' simples=' + simples,
    )
  },
  (app) => {
    // Down: remove exatamente o que esta migration criou.
    const students = app.findCollectionByNameOrId('students')
    for (const nome of ['cpf', 'sexo']) {
      if (students.fields.getByName(nome)) students.fields.removeByName(nome)
    }
    app.save(students)

    const contacts = app.findCollectionByNameOrId('contacts')
    for (const nome of [
      'categorias',
      'vinculo_familiar',
      'familia_fundadora',
      'faixa_fundadora',
      'cpf',
      'email_2',
      'nivel_cadastro',
      'sexo',
      'notes',
    ]) {
      if (contacts.fields.getByName(nome)) contacts.fields.removeByName(nome)
    }
    app.save(contacts)

    const enrollments = app.findCollectionByNameOrId('enrollments')
    for (const nome of [
      'etapa_ensino',
      'serie',
      'turma',
      'turno',
      'regime_1',
      'dias_regime_1',
      'regime_2',
      'dias_regime_2',
      'plano_financeiro',
      'situacao_desconto',
      'desconto_fundador',
      'desconto_irmaos',
      'desconto_adicional',
      'desconto_antecipacao',
      'desconto_total',
      'valor_matricula_escolar',
      'valor_parcela_escolar',
      'numero_parcelas',
      'alimentacao_tipo',
      'alimentacao_dias',
      'valor_parcela_alimentacao',
      'desconto_alimentacao',
      'status_matricula',
      'motivo_cancelamento',
      'data_matricula',
      'dia_vencimento',
      'responsavel_financeiro',
      'responsavel_financeiro_nome',
      'arquivada',
    ]) {
      if (enrollments.fields.getByName(nome)) enrollments.fields.removeByName(nome)
    }
    try {
      enrollments.indexes = enrollments.indexes.filter(
        (ix) => String(ix).indexOf('idx_enrollments_student_year') < 0,
      )
    } catch (_) {}
    app.save(enrollments)

    try {
      const historico = app.findCollectionByNameOrId('historico')
      app.delete(historico)
    } catch (_) {}
  },
)
