// ============================================================================
// DIAGNÓSTICO TEMPORÁRIO R2 (SOMENTE LEITURA) — *** ROTA NEUTRALIZADA EM
// 03/12/2026 — MANTIDA APENAS COMO REGISTRO HISTÓRICO. ***
//
// Motivo da neutralização:
// - Rota temporária de diagnóstico (somente leitura) criada para a rodada R2
//   do briefing v5 (plano da migration aditiva). Missão cumprida em 03/12/2026:
//   o JSON completo foi capturado em produção via GET autenticado por chave de
//   rodada (?chave=r2-diag-...), e a rota foi desligada. Mesmo padrão do
//   diag_fase_a_temp.js (27/11) e do diag_dimensionamento_temp.js.
//
// Garantias da rota original:
// - SOMENTE LEITURA: não criava coleção, não criava campo, não alterava
//   registro, não apagava nada. Todos os números eram calculados em memória a
//   partir de findRecordsByFilter paginado (sem filtro relacional com != —
//   que lança erro na JSVM deste projeto).
// - Zero escrita comprovada: nenhum $app.save / new Record / delete em todo o
//   código; contagens puras.
//
// NÚMEROS CAPTURADOS (03/12/2026 16:45Z — produção):
//   enrollments: total 390 → 2026: 210 | 2027: 180 (nenhum outro ano, nenhum
//                vazio; sem_student: 0; duplicados aluno+ano: 0 — o índice
//                único futuro (student, enrollment_year) é aplicável)
//   students:    234 (idem diag_fase_a_temp de 27/11)
//   contacts:    total 399 → com children 310 | sem children 89 |
//                com email 0 | com email_principal 0 | deleted true 0
//   ana_cecilia: NENHUM registro "ana cec*" em contacts (varredura completa
//                dos 399, minúsculas) — cruzado com db_query ~'Cecil',
//                ~'ceclia', ~'dos Santos de Paula': 0 resultados. A dedup de
//                "Ana Cecília dos Santos de Paula" da R3 não tem alvo hoje.
//   grafias de grade ( students, 9 distintas):
//     Infantil III 54 | Infantil IV 49 | Infantil II 47 | Infantil V 35 |
//     1º ano Fundamental 20 | Infantil I 13 | 2º ano Fundamental 12 |
//     Contraturno 3 | 2º ano do fundamental 1
//     → R3: "2º ano do fundamental" (1) → "2º ano Fundamental";
//       "Contraturno" (3) segue como caso de grade_override.
//
// Código original preservado abaixo, 100% comentado (helpers top-level não
// sobrevivem ao deploy na JSVM — toda a lógica era inline no callback).
// ============================================================================

// routerAdd(
//   'GET',
//   '/backend/v1/diag/r2-contagem',
//   (e) => {
//     // ---------------- autorização ------------------------------------------
//     const CHAVE_RODADA = 'r2-diag-20261203-k7mq4x'
//     const q = e.requestInfo().query || {}
//     const chave = String(q.chave || '')
//     let autorizado = chave === CHAVE_RODADA
//     if (!autorizado && e.auth && e.auth.id) {
//       try {
//         const vinculos = $app.findRecordsByFilter(
//           'team_members',
//           'user = {:u}',
//           '-created',
//           50,
//           0,
//           { u: e.auth.id },
//         )
//         for (let i = 0; i < vinculos.length; i++) {
//           if (vinculos[i].getString('role') === 'admin') {
//             autorizado = true
//             break
//           }
//         }
//       } catch (_) {}
//     }
//     if (!autorizado) return e.unauthorizedError('Não autorizado')
//
//     try {
//       // ---------------- leitura paginada (inline) ---------------------------
//       const PAGE = 3000
//       const lerTudo = (colecao) => {
//         const out = []
//         let offset = 0
//         for (let guard = 0; guard < 200; guard++) {
//           const page = $app.findRecordsByFilter(colecao, '', '', PAGE, offset, {})
//           for (let i = 0; i < page.length; i++) out.push(page[i])
//           if (page.length < PAGE) break
//           offset += PAGE
//         }
//         return out
//       }
//
//       // ---------------- 1) enrollments por ano ------------------------------
//       const enrollments = lerTudo('enrollments')
//       const porAno = {}
//       const semStudent = []
//       const dupAlunoAno = {}
//       const vistosAlunoAno = {}
//       for (let i = 0; i < enrollments.length; i++) {
//         const en = enrollments[i]
//         let ano = ''
//         try {
//           const v = en.get('enrollment_year')
//           ano = v === null || v === undefined || v === '' ? '(vazio)' : String(v)
//         } catch (_) {
//           ano = '(vazio)'
//         }
//         if (!porAno[ano]) porAno[ano] = 0
//         porAno[ano]++
//
//         let st = ''
//         try {
//           st = en.getString('student') || ''
//         } catch (_) {}
//         if (!st) semStudent.push({ id: en.id, student_name: en.getString('student_name') || '' })
//
//         const chaveAA = st + '|' + ano
//         if (st && st !== '(vazio)') {
//           if (vistosAlunoAno[chaveAA]) {
//             if (!dupAlunoAno[chaveAA]) dupAlunoAno[chaveAA] = [vistosAlunoAno[chaveAA]]
//             dupAlunoAno[chaveAA].push(en.id)
//           } else {
//             vistosAlunoAno[chaveAA] = en.id
//           }
//         }
//       }
//       const porAnoLista = []
//       for (const a in porAno) porAnoLista.push({ ano: a, total: porAno[a] })
//       porAnoLista.sort((x, y) => (x.ano < y.ano ? -1 : 1))
//       const dupLista = []
//       for (const d in dupAlunoAno) dupLista.push({ aluno_ano: d, ids: dupAlunoAno[d] })
//
//       // ---------------- 2) students: total + grafias de grade ---------------
//       const students = lerTudo('students')
//       const grafias = {}
//       for (let i = 0; i < students.length; i++) {
//         let g = ''
//         try {
//           g = students[i].getString('grade') || ''
//         } catch (_) {}
//         const chave = g === '' ? '(vazio)' : g
//         if (!grafias[chave]) grafias[chave] = 0
//         grafias[chave]++
//       }
//       const grafiasLista = []
//       for (const g in grafias) grafiasLista.push({ grade: g, total: grafias[g] })
//       grafiasLista.sort((a, b) => b.total - a.total || (a.grade < b.grade ? -1 : 1))
//
//       // ---------------- 3) contacts: totais p/ semente nivel_cadastro -------
//       const contacts = lerTudo('contacts')
//       let comChildren = 0
//       let semChildren = 0
//       let comEmail = 0
//       let comEmailPrincipal = 0
//       let deletados = 0
//       const anaCecilia = []
//       for (let i = 0; i < contacts.length; i++) {
//         const c = contacts[i]
//         let ch = null
//         try {
//           ch = c.get('children')
//         } catch (_) {}
//         let nCh = 0
//         if (Array.isArray(ch)) nCh = ch.length
//         else if (ch) nCh = String(ch).split(',').filter((x) => x).length
//         if (nCh > 0) comChildren++
//         else semChildren++
//
//         try {
//           if (c.getString('email') || '') comEmail++
//         } catch (_) {}
//         try {
//           if (c.getString('email_principal') || '') comEmailPrincipal++
//         } catch (_) {}
//         try {
//           if (c.getBool('deleted')) deletados++
//         } catch (_) {}
//
//         let nm = ''
//         try {
//           nm = (c.getString('canonical_name') || '').toLowerCase()
//         } catch (_) {}
//         if (nm.indexOf('ana cec') >= 0) {
//           let fones = ''
//           try {
//             fones = JSON.stringify(c.get('phones') || [])
//           } catch (_) {}
//           anaCecilia.push({
//             id: c.id,
//             nome: c.getString('canonical_name') || '',
//             phones: fones,
//             children: nCh,
//             deleted: c.getBool('deleted'),
//           })
//         }
//       }
//
//       // ---------------- resposta --------------------------------------------
//       return e.json(200, {
//         success: true,
//         somente_leitura: true,
//         gerado_em: new Date().toISOString(),
//         enrollments: {
//           total: enrollments.length,
//           por_ano: porAnoLista,
//           sem_student: semStudent,
//           duplicados_aluno_ano: dupLista,
//         },
//         students: { total: students.length, grafias_de_grade: grafiasLista },
//         contacts: {
//           total: contacts.length,
//           com_children: comChildren,
//           sem_children: semChildren,
//           com_email: comEmail,
//           com_email_principal: comEmailPrincipal,
//           deletados: deletados,
//           ana_cecilia: anaCecilia,
//         },
//       })
//     } catch (err) {
//       console.log('diag/r2-contagem erro:', err.message)
//       return e.json(500, { success: false, error: err.message })
//     }
//   },
// )
