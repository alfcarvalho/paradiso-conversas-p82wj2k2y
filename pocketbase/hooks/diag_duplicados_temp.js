// RELATÓRIO DE DUPLICADOS — TEMPORÁRIO (23/11/2026).
//
// Complemento da migration 0106 (ano letivo aceita vazio + zerar 2027): o
// relatório de duplicados pedido para essa carga ficou invisível (log de
// migrations não aparece em nenhum stream), então o mesmo cruzamento roda
// aqui como rota GET de diagnóstico — padrão *_temp.js do projeto, sem
// auth-exempt de nada além do que já existe. NENHUM app.save: nada é
// mesclado automaticamente.
//
// Neutralizar (apagar o arquivo + deploy) depois de a escola decidir os
// mesclagens. Pode ser apagado num deploy futuro.

routerAdd('GET', '/backend/v1/public/diag-duplicados-lote1411', (e) => {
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

  const resumo = { total: 0, ano2026: 0, lote1411: 0, vazioForaLote: 0 }
  const duplicados = []
  const vistos = new Set()
  try {
    const todos = $app.findRecordsByFilter('students', '', '', 0, 0)

    const nomes2026 = new Map()
    const chaves2026 = new Map()
    for (const s of todos) {
      const ano = s.get('enrollment_year')
      if (ano === 2026) {
        resumo.ano2026++
        const n = normalizarNome(s.get('full_name'))
        if (n && !nomes2026.has(n)) nomes2026.set(n, s)
        for (const k of chavesDeAluno(s)) {
          if (!chaves2026.has(k)) chaves2026.set(k, s)
        }
        continue
      }
      resumo.total++
      if (ano === 0 || ano === null || ano === undefined || ano === '') {
        const criadoMs = Date.parse(String(s.get('created')))
        if (criadoMs >= JANELA_INICIO_MS && criadoMs <= JANELA_FIM_MS) {
          resumo.lote1411++
        } else {
          resumo.vazioForaLote++
        }
      }
    }

    for (const s of todos) {
      const ano = s.get('enrollment_year')
      if (ano === 2026) continue
      if (!(ano === 0 || ano === null || ano === undefined || ano === '')) continue
      const criadoMs = Date.parse(String(s.get('created')))
      if (criadoMs < JANELA_INICIO_MS || criadoMs > JANELA_FIM_MS) continue

      const n14 = normalizarNome(s.get('full_name'))
      const chaves14 = chavesDeAluno(s)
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
      const chavePar = s.id + '|' + par.id
      if (vistos.has(chavePar)) continue
      vistos.add(chavePar)
      duplicados.push({
        criterio: criterio,
        lote1411: {
          id: s.id,
          nome: s.get('full_name') || '',
          serie: s.get('grade') || '',
          pai: (s.get('father_name') || '') + ' ' + (s.get('father_phone') || ''),
          mae: (s.get('mother_name') || '') + ' ' + (s.get('mother_phone') || ''),
        },
        aluno2026: {
          id: par.id,
          nome: par.get('full_name') || '',
          serie: par.get('grade') || '',
          pai: (par.get('father_name') || '') + ' ' + (par.get('father_phone') || ''),
          mae: (par.get('mother_name') || '') + ' ' + (par.get('mother_phone') || ''),
        },
      })
    }
  } catch (err) {
    return e.json(500, { erro: err.message })
  }

  console.log(
    '[diag-duplicados] students: total ' +
      resumo.total +
      ' | 2026: ' +
      resumo.ano2026 +
      ' | lote 14/11: ' +
      resumo.lote1411 +
      ' | vazio fora do lote: ' +
      resumo.vazioForaLote +
      ' | duplicados: ' +
      duplicados.length,
  )
  for (const d of duplicados) {
    console.log(
      '[diag-duplicados] DUPLICADO (' +
        d.criterio +
        '): [14/11] ' +
        d.lote1411.id +
        ' "' +
        d.lote1411.nome +
        '" (série ' +
        d.lote1411.serie +
        ', ' +
        d.lote1411.pai.trim() +
        ' / ' +
        d.lote1411.mae.trim() +
        ')  x  [2026] ' +
        d.aluno2026.id +
        ' "' +
        d.aluno2026.nome +
        '" (série ' +
        d.aluno2026.serie +
        ', ' +
        d.aluno2026.pai.trim() +
        ' / ' +
        d.aluno2026.mae.trim() +
        ')',
    )
  }

  return e.json(200, { resumo: resumo, duplicados: duplicados })
})
