/// 0107 — Relatório de duplicados: lote da carga de 14/11 (pré-matrícula) x
/// alunos 2026 (carga "Controle de Matrículas 2026" de 22/11).
///
/// A migration 0106 zerou enrollment_year de todos os students 2027 (agora o
/// campo aceita vazio) e já reportava duplicados — mas o log foi soterrado
/// pelas linhas do hook familia_relacoes, que dispara a cada app.save da
/// própria 0106. Esta migration é SÓ de relatório: nenhum app.save, logo nada
/// de hooks no log.
///
/// Lote 14/11: registros students com enrollment_year vazio e created dentro
/// da janela da carga de pré-matrícula (14/11, 00:30–02:00 UTC). Só são
/// considerados os que têm pai/mãe preenchidos — os registros sem nome de
/// responsável (maioria do lote) não têm chave confiável de casamento.
///
/// Casamento por:
///   a) nome completo normalizado (sem acentos, caixa, espaços);
///   b) chave de telefone do pai/mãe (regra src/lib/telefone.ts: DDD+8,
///      ignora 9 do celular e 55/zeros; antigo de 8 dígitos casa pelos
///      últimos 8).
///
/// NADA é mesclado automaticamente — relatório para decisão manual.
/// Idempotente: sem escrita, 2ª execução imprime o mesmo relatório.

migrate(
  (app) => {
    const JANELA_INICIO = '2026-11-14 00:00:00.000Z'
    const JANELA_FIM = '2026-11-14 03:00:00.000Z'

    const normalizarNome = (n) =>
      String(n || '')
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, ' ')

    // Mesma regra de src/lib/telefone.ts (chaveTelefone/ultimos8)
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
        if (!k) continue
        if (chaves.indexOf(k) === -1) chaves.push(k)
        const k8 = k.length > 8 ? k.slice(-8) : ''
        if (k8 && chaves.indexOf(k8) === -1) chaves.push(k8)
      }
      return chaves
    }

    // Lote da carga de 14/11 = ano letivo vazio + created na janela.
    const lote1411 = app.findRecordsByFilter(
      'students',
      'enrollment_year = "" && created >= "' +
        JANELA_INICIO +
        '" && created <= "' +
        JANELA_FIM +
        '"',
      '',
      0,
      0,
    )
    // No JSVM o filtro de número vazio pode não casar com ""; refina em memória.
    const lote = []
    for (const s of lote1411) {
      const ano = s.get('enrollment_year')
      if (ano === 0 || ano === null || ano === undefined || ano === '') lote.push(s)
    }

    const alunos2026 = app.findRecordsByFilter('students', 'enrollment_year = 2026', '', 0, 0)

    console.log(
      '[0107] Lote 14/11 (ano vazio) com responsável: ' +
        lote.length +
        ' | alunos 2026: ' +
        alunos2026.length,
    )

    const nomes2026 = new Map()
    const chaves2026 = new Map()
    for (const s of alunos2026) {
      const n = normalizarNome(s.get('full_name'))
      if (n && !nomes2026.has(n)) nomes2026.set(n, s)
      for (const k of chavesDeAluno(s)) {
        if (!chaves2026.has(k)) chaves2026.set(k, s)
      }
    }

    const duplicados = []
    const vistos = new Set()
    for (const s14 of lote) {
      const n14 = normalizarNome(s14.get('full_name'))
      const chaves14 = chavesDeAluno(s14)
      let par = null
      let criterio = ''
      if (n14 && nomes2026.has(n14)) {
        par = nomes2026.get(n14)
        criterio = 'nome'
      }
      if (!par) {
        for (const k of chaves14) {
          if (chaves2026.has(k)) {
            par = chaves2026.get(k)
            criterio = 'telefone do responsável'
            break
          }
        }
      }
      if (!par) continue
      const chavePar = s14.id + '|' + par.id
      if (vistos.has(chavePar)) continue
      vistos.add(chavePar)
      duplicados.push({ lote: s14, aluno2026: par, criterio: criterio })
    }

    if (duplicados.length > 0) {
      console.log(
        '[0107] RELATÓRIO DE DUPLICADOS: ' +
          duplicados.length +
          ' criança(s) com um registro do lote 14/11 e outro 2026. NADA foi mesclado — decisão manual pendente.',
      )
      for (const d of duplicados) {
        console.log(
          '[0107] DUPLICADO (' +
            d.criterio +
            '): [14/11] ' +
            d.lote.id +
            ' "' +
            (d.lote.get('full_name') || '-') +
            '" (série ' +
            (d.lote.get('grade') || '-') +
            ', pai ' +
            (d.lote.get('father_name') || '-') +
            ' ' +
            (d.lote.get('father_phone') || '-') +
            ', mãe ' +
            (d.lote.get('mother_name') || '-') +
            ' ' +
            (d.lote.get('mother_phone') || '-') +
            ')  x  [2026] ' +
            d.aluno2026.id +
            ' "' +
            (d.aluno2026.get('full_name') || '-') +
            '" (série ' +
            (d.aluno2026.get('grade') || '-') +
            ', pai ' +
            (d.aluno2026.get('father_name') || '-') +
            ' ' +
            (d.aluno2026.get('father_phone') || '-') +
            ', mãe ' +
            (d.aluno2026.get('mother_name') || '-') +
            ' ' +
            (d.aluno2026.get('mother_phone') || '-') +
            ')',
        )
      }
    } else {
      console.log(
        '[0107] RELATÓRIO DE DUPLICADOS: nenhuma criança em comum entre o lote 14/11 (com responsável) e os alunos 2026.',
      )
    }
  },
  (app) => {
    // Down: migration de relatório — nada a desfazer.
  },
)
