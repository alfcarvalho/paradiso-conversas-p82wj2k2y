/// 0106 — Ano letivo aceita vazio + zerar 2027 remanescente + relatório de duplicados.
///
/// Contexto: os alunos da carga "Controle de Matrículas 2026" (22/11) já estão
/// com enrollment_year=2026 — intocados. Os que continuam com 2027 vieram da
/// carga antiga de 14/11 (pré-matrícula). Decisão do usuário: ex-alunos e
/// alunos novos ficam com o campo VAZIO por enquanto (regra do projeto: ano
/// corrente 2026 rege turmas/identidade; 2027 é dado do enrollment, nunca
/// identidade do aluno).
///
/// [1/3] students.enrollment_year: number deixa de ser required (aceita vazio)
/// [2/3] students com enrollment_year=2027 → campo VAZIO (2026 não é tocado)
/// [3/3] Duplicados da mesma criança (um registro 2027 + outro 2026, casados
///       por nome completo normalizado OU por chave de telefone do pai/mãe)
///       são REPORTADOS em log — NADA é mesclado automaticamente.
///
/// Idempotente: [1] já-vazio é no-op; [2] só grava registro com 2027 (2ª
/// execução não grava nada — por isso as contagens com filtro != 2027 são
/// tiradas ANTES da zerada); [3] reporta o estado atual — na 2ª execução a
/// lista fica vazia porque não sobra mais nenhum 2027.
///
/// JSVM: leitura SEMPRE por findRecordsByFilter (nunca SQL bruto, filtro != ''
/// quebra). app.save por registro. Não mexe em hook familia_relacoes, dedup
/// por telefone, crons, automações, motor do bot, editor do agente, bases de
/// conhecimento, tags, enrollments, permissões, nem em nenhum campo além de
/// students.enrollment_year.

migrate(
  (app) => {
    const ANO_2026 = 2026
    const ANO_2027 = 2027

    // -------- [1/3] enrollment_year aceita vazio ------------------------------
    const colStudents = app.findCollectionByNameOrId('students')
    const campoAno = colStudents.fields.getByName('enrollment_year')
    if (campoAno && campoAno.required === true) {
      campoAno.required = false
      app.save(colStudents)
      console.log('[0106] students.enrollment_year: required removido (aceita vazio).')
    } else {
      console.log('[0106] students.enrollment_year já aceitava vazio — nada a fazer.')
    }

    // -------- [3/3] Relatório de duplicados (ANTES da zerada, para enxergar
    // os pares 2027 x 2026 do jeito que estavam) ------------------------------
    // Mesma criança casada por:
    //   a) nome completo normalizado (acentos/espaços/caixa);
    //   b) chave de telefone do pai/mãe (regra src/lib/telefone.ts: DDD + 8
    //      dígitos, ignora 9 do celular, 55/zeros; antigo de 8 dígitos casa
    //      pelos últimos 8).
    const normalizarNome = (n) =>
      String(n || '')
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, ' ')

    const chaveTelefone = (valor) => {
      let d = String(valor || '').replace(/\D/g, '')
      if (d.startsWith('55') && d.length > 11) d = d.slice(2)
      d = d.replace(/^0+/, '')
      if (d.length === 11 && d.charAt(2) === '9') d = d.slice(0, 2) + d.slice(3)
      return d
    }
    const chavesDeAluno = (s) => {
      const chaves = []
      for (const tel of [s.get('father_phone'), s.get('mother_phone')]) {
        const k = chaveTelefone(tel)
        if (k && chaves.indexOf(k) === -1) chaves.push(k)
      }
      return chaves
    }

    const alunos2026 = app.findRecordsByFilter('students', 'enrollment_year = 2026', '', 0, 0)
    const alunos2027 = app.findRecordsByFilter('students', 'enrollment_year = 2027', '', 0, 0)

    const nomes2026 = new Map()
    const chaves2026 = new Map()
    for (const s of alunos2026) {
      const n = normalizarNome(s.get('full_name'))
      if (n && !nomes2026.has(n)) nomes2026.set(n, s)
      for (const k of chavesDeAluno(s)) {
        if (!chaves2026.has(k)) chaves2026.set(k, s)
      }
    }

    const duplicados = [] // cada item: { aluno2027, aluno2026, criterio }
    const jaReportado = new Set()
    for (const s27 of alunos2027) {
      const n27 = normalizarNome(s27.get('full_name'))
      const chaves27 = chavesDeAluno(s27)
      let par = null
      let criterio = ''
      if (n27 && nomes2026.has(n27)) {
        par = nomes2026.get(n27)
        criterio = 'nome'
      }
      if (!par) {
        for (const k of chaves27) {
          if (chaves2026.has(k)) {
            par = chaves2026.get(k)
            criterio = 'telefone do responsável'
            break
          }
        }
      }
      if (!par) continue
      // Par de nomes normalizados (garante 1 linha por par de registros)
      const chavePar = s27.id + '|' + par.id
      if (jaReportado.has(chavePar)) continue
      jaReportado.add(chavePar)
      duplicados.push({ a2027: s27, a2026: par, criterio: criterio })
    }

    if (duplicados.length > 0) {
      console.log(
        '[0106] RELATÓRIO DE DUPLICADOS: ' +
          duplicados.length +
          ' criança(s) com um registro 2027 (carga 14/11) e outro 2026 (carga 22/11). NADA foi mesclado — decisão manual pendente.',
      )
      for (const d of duplicados) {
        console.log(
          '[0106] DUPLICADO (' +
            d.criterio +
            '): [2027] ' +
            d.a2027.id +
            ' "' +
            d.a2027.get('full_name') +
            '" (série ' +
            (d.a2027.get('grade') || '-') +
            ', pai ' +
            (d.a2027.get('father_phone') || '-') +
            ', mãe ' +
            (d.a2027.get('mother_phone') || '-') +
            ')  x  [2026] ' +
            d.a2026.id +
            ' "' +
            d.a2026.get('full_name') +
            '" (série ' +
            (d.a2026.get('grade') || '-') +
            ', pai ' +
            (d.a2026.get('father_phone') || '-') +
            ', mãe ' +
            (d.a2026.get('mother_phone') || '-') +
            ')',
        )
      }
    } else {
      console.log(
        '[0106] RELATÓRIO DE DUPLICADOS: nenhuma criança comum entre os registros 2027 e 2026.',
      )
    }

    // -------- [2/3] Zerar 2027 (2026 intocado) --------------------------------
    let zerados = 0
    for (const s of alunos2027) {
      s.set('enrollment_year', null)
      app.save(s)
      zerados++
    }
    console.log(
      '[0106] enrollment_year=2027 zerado: ' +
        zerados +
        ' aluno(s). Registros 2026: ' +
        alunos2026.length +
        ' (intocados).',
    )

    console.log(
      '[0106] RESUMO: 2027→vazio ' +
        zerados +
        ' | 2026 preservados ' +
        alunos2026.length +
        ' | duplicados reportados ' +
        duplicados.length +
        ' | idempotente: 2ª execução não muda nada.',
    )
  },
  (app) => {
    // Down: recriar o required devolveria a quebrar gravações com campo vazio
    // (diretriz: o campo passa a aceitar vazio). Os dados zerados não voltam —
    // a origem (carga 14/11) foi classificada como não confiável pelo usuário.
    const colStudents = app.findCollectionByNameOrId('students')
    const campoAno = colStudents.fields.getByName('enrollment_year')
    if (campoAno && campoAno.required === false) {
      campoAno.required = true
      app.save(colStudents)
      console.log('[0106] down: required restaurado (dados zerados não são refeitos).')
    }
  },
)
