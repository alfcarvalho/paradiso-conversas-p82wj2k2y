// ============================================================================
// DIAGNÓSTICO TEMPORÁRIO — FASE A (somente leitura).
// *** ROTA NEUTRALIZADA EM 27/11/2026 — MANTIDA APENAS COMO REGISTRO HISTÓRICO. ***
//
// Motivo da neutralização:
// - Rota temporária de diagnóstico (somente leitura) criada para a Fase A do
//   novo modelo de students, conforme decisão do dono do projeto.
// - O JSON completo foi capturado em produção em 27/11/2026 (GET com o header
//   x-internal-key, mesma chave interna das rotas de import).
// - Missão cumprida: a rota é desligada e o arquivo permanece no repo como
//   registro, no mesmo padrão do diag_dimensionamento_temp.js (runs 20c/24)
//   e do aplicar_tags_fundadoras_r24.js (commit 0.0.589).
//
// Garantias da rota original:
// - SOMENTE LEITURA: em NENHUMA hipótese escrevia, atualizava ou apagava
//   registro. Todos os números eram calculados em memória a partir de
//   leituras (findRecordsByFilter, filtro vazio — nada de filtro relacional
//   com !=, que lança erro na JSVM deste projeto).
// - Nenhum registro do banco foi persistido ou alterado por ela.
//
// Resumo dos números capturados (27/11/2026):
//   students: 234
//   parte2.a: educacao_infantil 198 | fundamental_anos_iniciais 33 |
//             fundamental_anos_finais 0 | sem_derivacao 3
//   parte2.b: 3 não derivados (grade "Contraturno"): Italo Moraes
//             Levy-Oliveira, Elisa Toschi Ribeiro, Carlo Chaves Lucio
//   parte2.c: 9 grafias distintas de grade
//   parte3:   plan — infantil 153 | fundamental_1 49 | semi_integral 20 |
//             integral 12 (os 4 esperados; nenhum valor extra a listar)
//
// Código original preservado abaixo, 100% comentado.
// ============================================================================

// routerAdd('GET', '/backend/v1/diag/fase-a', (e) => {
//   try {
//     // ---------------- autorização: só chave interna ----------------
//     let internalKey = ''
//     try {
//       internalKey = $secrets.get('BOT_INTERNAL_KEY') || ''
//     } catch (_) {
//       internalKey = ''
//     }
//     if (!internalKey) {
//       try {
//         internalKey = $os.getenv('BOT_INTERNAL_KEY') || ''
//       } catch (_) {}
//     }
//     const hh = e.requestInfo().headers || {}
//     const providedKey = hh['x_internal_key'] || hh['x-internal-key'] || ''
//     const isInternal = Boolean(internalKey) && providedKey === internalKey
//     if (!isInternal) return e.unauthorizedError('Não autorizado')
//
//     // ---------------- helpers (inline — sem helper de topo) ----------------
//
//     // normalizar grade: minúsculas, sem acentos, espaços colapsados
//     const normalizar = (s) => {
//       let t = ('' + (s || '')).trim().toLowerCase()
//       t = t.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
//       t = t.replace(/\s+/g, ' ')
//       return t
//     }
//
//     // remover "do"/"da" isolados e sufixo "fundamental"
//     const limparConectivos = (t) => {
//       let out = (' ' + t + ' ').replace(/ (do|da|de) /g, ' ')
//       out = out.replace(/\s+fundamental\s*$/g, '').trim()
//       out = out.replace(/\s+/g, ' ')
//       return out
//     }
//
//     // extrair o número ordinal do ano (1..12) de uma grade normalizada
//     const anoDaGrade = (t) => {
//       // formatos: "1º ano", "1. ano", "1o ano", "1°", "1", "ano 1", "1º"
//       let m = t.match(/(\d{1,2})\s*(º|o|°|\.º)?\s*ano?/)
//       if (m) return parseInt(m[1], 10)
//       m = t.match(/ano\s*(\d{1,2})/)
//       if (m) return parseInt(m[1], 10)
//       m = t.match(/^(\d{1,2})$/)
//       if (m) return parseInt(m[1], 10)
//       return 0
//     }
//
//     // derivar etapa a partir da grade ORIGINAL (o normalizado é só interno)
//     const derivarEtapa = (grade) => {
//       const n = limparConectivos(normalizar(grade))
//       if (!n || n === 'sem turma') return ''
//
//       // infantil: grafias variadas
//       if (n === 'infantil' || n.indexOf('infantil') >= 0) return 'educacao_infantil'
//       if (n.indexOf('maternal') >= 0) return 'educacao_infantil'
//       if (n.indexOf('bercario') >= 0) return 'educacao_infantil'
//       // Infantil I..V (romanos ou dígitos): "infantil i", "infantil iii"...
//       let m = n.match(/infantil\s*(i{1,3}|i[vx]|[1-5])$/)
//       if (m) return 'educacao_infantil'
//
//       const ano = anoDaGrade(n)
//       if (ano >= 1 && ano <= 5) return 'fundamental_anos_iniciais'
//       if (ano >= 6 && ano <= 9) return 'fundamental_anos_finais'
//
//       return ''
//     }
//
//     // ---------------- leitura paginada (234 alunos) ----------------
//     const PAGE = 5000
//     const lerTudo = (colecao, filtro, params) => {
//       const out = []
//       let offset = 0
//       for (let guard = 0; guard < 400; guard++) {
//         const page = $app.findRecordsByFilter(colecao, filtro || '', '', PAGE, offset, params || {})
//         for (let i = 0; i < page.length; i++) out.push(page[i])
//         if (page.length < PAGE) break
//         offset += PAGE
//       }
//       return out
//     }
//
//     const students = lerTudo('students', '', {})
//
//     // ---------------- PARTE 2: derivação de etapa ----------------
//     const porEtapa = {
//       educacao_infantil: 0,
//       fundamental_anos_iniciais: 0,
//       fundamental_anos_finais: 0,
//       sem_derivacao: 0,
//     }
//     const naoDerivados = []
//     const grafias = {}
//
//     for (let i = 0; i < students.length; i++) {
//       const s = students[i]
//       let nome = ''
//       let grade = ''
//       try {
//         nome = s.getString('full_name') || ''
//       } catch (_) {}
//       try {
//         grade = s.getString('grade') || ''
//       } catch (_) {}
//
//       const chaveGrafia = grade === '' ? '(vazio)' : grade
//       if (!grafias[chaveGrafia]) grafias[chaveGrafia] = 0
//       grafias[chaveGrafia]++
//
//       const etapa = derivarEtapa(grade)
//       if (etapa) {
//         porEtapa[etapa]++
//       } else {
//         porEtapa.sem_derivacao++
//         naoDerivados.push({
//           id: s.id,
//           full_name: nome,
//           grade: grade,
//         })
//       }
//     }
//
//     // grafias distintas ordenadas por contagem desc (para leitura)
//     const grafiasLista = []
//     for (const g in grafias) grafiasLista.push({ grade: g, total: grafias[g] })
//     grafiasLista.sort(function (a, b) {
//       return b.total - a.total || (a.grade < b.grade ? -1 : 1)
//     })
//
//     // ---------------- PARTE 3: valores distintos de plan ----------------
//     const plans = {}
//     for (let i = 0; i < students.length; i++) {
//       let plan = ''
//       try {
//         plan = students[i].getString('plan') || ''
//       } catch (_) {}
//       const chave = plan === '' ? '(vazio)' : plan
//       if (!plans[chave]) plans[chave] = 0
//       plans[chave]++
//     }
//     const plansLista = []
//     for (const p in plans) plansLista.push({ plan: p, total: plans[p] })
//     plansLista.sort(function (a, b) {
//       return b.total - a.total || (a.plan < b.plan ? -1 : 1)
//     })
//
//     // ---------------- resposta ----------------
//     return e.json(200, {
//       success: true,
//       somente_leitura: true,
//       gerado_em: new Date().toISOString(),
//       totais: {
//         students: students.length,
//       },
//       parte2: {
//         a_alunos_por_etapa: porEtapa,
//         b_nao_derivados: naoDerivados,
//         c_grafias_distintas_de_grade: grafiasLista,
//       },
//       parte3: {
//         plan_distintos: plansLista,
//       },
//     })
//   } catch (err) {
//     console.log('diag/fase-a erro:', err.message)
//     return e.json(500, { success: false, error: err.message })
//   }
// })
