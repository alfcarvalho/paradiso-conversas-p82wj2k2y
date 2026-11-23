/// 0108 — Relatório de duplicados, corretiva da 0107.
///
/// A 0107 usava `enrollment_year = ""` no filtro de findRecordsByFilter e
/// pode ter registrado a versão sem rodar (quirk conhecido do JSVM/Skip
/// Cloud: filtro inválido → versão aplicada sem execução). Esta corretiva
/// carrega TODOS os students uma única vez (sem filtro que possa falhar) e
/// faz o corte do lote 14/11 em memória:
///
///   lote 14/11 = enrollment_year vazio (0/null/'') E created em
///   2026-11-14 00:00–03:00 UTC (janela da carga de pré-matrícula)
///
/// e cruza com os alunos 2026 por:
///   a) nome completo normalizado (sem acentos, caixa, espaços);
///   b) chave de telefone do pai/mãe (regra src/lib/telefone.ts: DDD+8
///      dígitos, ignora 9 do celular e 55/zeros; antigo de 8 dígitos casa
///      pelos últimos 8).
///
/// Só-relatório: NENHUM app.save (nada é mesclado automaticamente), logo
/// nenhum hook dispara e o log fica limpo. Idempotente: sem escrita, a 2ª
/// execução imprime o mesmo relatório.

migrate(
  (app) => {
    const JANELA_INICIO_MS = Date.parse('2026-11-14T00:00:00Z')
    const JANELA_FIM_MS = Date.parse('2026-11-14T03:00:00Z')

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

    const todos = app.findRecordsByFilter('students', '', '', 0, 0)

    let n2026 = 0
    let nVazioForaLote = 0
    const lote1411 = []
    for (const s of todos) {
      const ano = s.get('enrollment_year')
      const criadoMs = Date.parse(String(s.get('created')))
      if (ano === 2026) {
        n2026++
        continue
      }
      if (ano === 0 || ano === null || ano === undefined || ano === '') {
        if (criadoMs >= JANELA_INICIO_MS && criadoMs <= JANELA_FIM_MS) {
          lote1411.push(s)
        } else {
          nVazioForaLote = nVazioForaLote + 1
        }
      }
    }

    console.log(
      '[0108] students: total ' +
        todos.length +
        ' | 2026: ' +
        n2026 +
        ' | ano vazio no lote 14/11: ' +
        lote1411.length +
        ' | ano vazio fora do lote: ' +
        nVazioForaLote,
    )

    const nomes2026 = new Map()
    const chaves2026 = new Map()
    for (const s of todos) {
      if (s.get('enrollment_year') !== 2026) continue
      const n = normalizarNome(s.get('full_name'))
      if (n && !nomes2026.has(n)) nomes2026.set(n, s)
      for (const k of chavesDeAluno(s)) {
        if (!chaves2026.has(k)) chaves2026.set(k, s)
      }
    }

    const duplicados = []
    const vistos = new Set()
    for (const s14 of lote1411) {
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
        '[0108] RELATÓRIO DE DUPLICADOS: ' +
          duplicados.length +
          ' criança(s) com um registro do lote 14/11 (pré-matrícula, ano vazio) e outro 2026 (Controle de Matrículas 2026). NADA foi mesclado — decisão manual pendente.',
      )
      for (const d of duplicados) {
        console.log(
          '[0108] DUPLICADO (' +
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
        '[0108] RELATÓRIO DE DUPLICADOS: nenhuma criança em comum entre o lote 14/11 (com responsável identificado) e os alunos 2026.',
      )
    }
  },
  (app) => {
    // Down: migration de relatório — nada a desfazer.
  },
)
