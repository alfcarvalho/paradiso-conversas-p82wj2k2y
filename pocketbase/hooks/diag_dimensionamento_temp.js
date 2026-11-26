// ============================================================================
// DIAGNÓSTICO TEMPORÁRIO — dimensionamento de dados para migração futura.
// *** ROTA NEUTRALIZADA EM 26/11/2026 — MANTIDA APENAS COMO REGISTRO HISTÓRICO. ***
//
// Motivo da neutralização:
// - Rota temporária de diagnóstico (somente leitura) criada para dimensionar
//   os dados antes de uma migração futura, conforme decisão do dono do projeto.
// - O JSON completo foi capturado em produção em 26/11/2026 (GET com o header
//   x-internal-key, mesma chave interna das rotas de import).
// - Missão cumprida: a rota é desligada e o arquivo permanece no repo como
//   registro, no mesmo padrão dos hooks neutralizados nas runs 20c/24 e do
//   aplicar_tags_fundadoras_r24.js (commit 0.0.589).
//
// Garantias da rota original:
// - SOMENTE LEITURA: em NENHUMA hipótese escrevia, atualizava ou apagava
//   registro. Todos os números eram calculados em memória a partir de
//   leituras (findRecordsByFilter / findRecordsByExpr).
// - Nenhum registro do banco foi persistido ou alterado por ela.
//
// Código original preservado abaixo, 100% comentado.
// ============================================================================

// // DIAGNÓSTICO TEMPORÁRIO — dimensionamento de dados para migração futura.
// //
// // GET /backend/v1/diag/dimensionamento
// //
// // SOMENTE LEITURA: esta rota em NENHUMA hipótese escreve, atualiza ou apaga
// // registro. Todos os números são calculados em memória a partir de leituras
// // (findRecordsByFilter / findRecordsByExpr). Se algum número não puder ser
// // calculado sem escrita, é devolvido como null com o motivo.
// //
// // Proteção: MESMA chave interna das rotas de import (BOT_INTERNAL_KEY via
// // header x-internal-key), mesmo mecanismo de contacts_import_batch.js.
// //
// // IMPORTANTE: hooks do PocketBase rodam cada callback em um VM pool separado,
// // então NÃO existe helper de topo — toda a lógica é inline na rota.
// //
// // Números devolvidos (letras conforme pedido):
// //   a) total de registros em deals
// //   b) deals com contact_phone preenchido
// //   c) desses (com phone), quantos casam com contacts.phones pelos últimos 8 dígitos
// //   d) deals SEM correspondência em contacts
// //   e) desses sem correspondência, quantos têm ao menos uma conversa em whatsapp_conversations
// //   f) contacts com o campo deal preenchido vs. contacts criados direto (os dois números)
// //   g) deal_children com correspondente em students por nome completo (match exato, case-insensitive)
// //   h) founding_families únicas após deduplicar por telefone (qualquer campo de telefone)
// //   + "totais_colecoes": total de registros de cada coleção consultada.
//
// routerAdd('GET', '/backend/v1/diag/dimensionamento', (e) => {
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
//     const cleanDigits = (p) => (p ? ('' + p).replace(/\D/g, '') : '')
//     // Convenção do projeto: comparar últimos 8 dígitos (ignora 9 nono dígito e prefixos).
//     const phoneKeyOf = (p) => {
//       const d = cleanDigits(p)
//       return d.length >= 8 ? d.slice(-8) : d
//     }
//     // Normalização de nome para match exato case-insensitive (só trim + lower).
//     const nomeKey = (n) => ('' + (n || '')).trim().toLowerCase()
//
//     // ---------------- leituras ----------------
//     const PAGE = 5000
//
//     const lerTudo = (colecao, filtro, params) => {
//       const out = []
//       let offset = 0
//       // laço de paginação defensivo: para se uma página vier vazia
//       for (let guard = 0; guard < 400; guard++) {
//         const page = $app.findRecordsByFilter(colecao, filtro || '', '', PAGE, offset, params || {})
//         for (let i = 0; i < page.length; i++) out.push(page[i])
//         if (page.length < PAGE) break
//         offset += PAGE
//       }
//       return out
//     }
//
//     const deals = lerTudo('deals', '', {})
//     const contacts = lerTudo('contacts', '', {})
//     const dealChildren = lerTudo('deal_children', '', {})
//     const students = lerTudo('students', '', {})
//     const conversas = lerTudo('whatsapp_conversations', '', {})
//     const fundadoras = lerTudo('founding_families', '', {})
//
//     // ---------------- índice de telefones de contacts ----------------
//     // contacts.phones é json (lista de strings). Chave = últimos 8 dígitos.
//     const chavesContacts = {}
//     for (let i = 0; i < contacts.length; i++) {
//       let phones = []
//       try {
//         const raw = contacts[i].get('phones')
//         phones = Array.isArray(raw) ? raw : []
//       } catch (_) {
//         phones = []
//       }
//       for (let k = 0; k < phones.length; k++) {
//         const chave = phoneKeyOf(phones[k])
//         if (chave) chavesContacts[chave] = true
//       }
//     }
//
//     // ---------------- índice de conversas por deal ----------------
//     const dealIdsComConversa = {}
//     for (let i = 0; i < conversas.length; i++) {
//       let dealId = ''
//       try {
//         dealId = conversas[i].getString('deal') || ''
//       } catch (_) {
//         dealId = ''
//       }
//       if (dealId) dealIdsComConversa[dealId] = true
//     }
//
//     // ---------------- a) b) c) d) e) deals ----------------
//     let a_totalDeals = 0
//     let b_dealsComPhone = 0
//     let c_dealsPhoneCasam = 0
//     let d_dealsSemCorrespondencia = 0
//     let e_dealsSemCorrespondenciaComConversa = 0
//
//     a_totalDeals = deals.length
//     for (let i = 0; i < deals.length; i++) {
//       const d = deals[i]
//       const phone = (() => {
//         try {
//           return d.getString('contact_phone') || ''
//         } catch (_) {
//           return ''
//         }
//       })()
//       const temPhone = Boolean(cleanDigits(phone))
//       if (temPhone) b_dealsComPhone++
//
//       // correspondência com contacts pelos últimos 8 dígitos
//       let casa = false
//       if (temPhone) {
//         const chavesDoDeal = {}
//         chavesDoDeal[phoneKeyOf(phone)] = true
//         // também considera telefones alternativos gravados no deal (papel de pai/mãe)
//         try {
//           const fp = d.getString('father_phone') || ''
//           if (cleanDigits(fp)) chavesDoDeal[phoneKeyOf(fp)] = true
//         } catch (_) {}
//         try {
//           const mp = d.getString('mother_phone') || ''
//           if (cleanDigits(mp)) chavesDoDeal[phoneKeyOf(mp)] = true
//         } catch (_) {}
//         for (const chave in chavesDoDeal) {
//           if (chavesContacts[chave]) {
//             casa = true
//             break
//           }
//         }
//       }
//
//       if (temPhone && casa) {
//         c_dealsPhoneCasam++
//       } else if (!casa) {
//         // d) SEM correspondência em contacts (com ou sem phone — sem phone nunca casa)
//         d_dealsSemCorrespondencia++
//         if (dealIdsComConversa[d.id]) e_dealsSemCorrespondenciaComConversa++
//       }
//     }
//
//     // ---------------- f) contacts com deal vs. criados direto ----------------
//     let f_contactsComDeal = 0
//     let f_contactsCriadosDireto = 0
//     for (let i = 0; i < contacts.length; i++) {
//       let dealId = ''
//       try {
//         dealId = contacts[i].getString('deal') || ''
//       } catch (_) {
//         dealId = ''
//       }
//       if (dealId) f_contactsComDeal++
//       else f_contactsCriadosDireto++
//     }
//
//     // ---------------- g) deal_children ↔ students por nome completo ----------------
//     const nomesStudents = {}
//     for (let i = 0; i < students.length; i++) {
//       let nome = ''
//       try {
//         nome = students[i].getString('full_name') || ''
//       } catch (_) {
//         nome = ''
//       }
//       const chave = nomeKey(nome)
//       if (chave) nomesStudents[chave] = true
//     }
//     let g_dealChildrenComMatchNome = 0
//     let g_dealChildrenSemMatchNome = 0
//     for (let i = 0; i < dealChildren.length; i++) {
//       let nome = ''
//       try {
//         nome = dealChildren[i].getString('full_name') || ''
//       } catch (_) {
//         nome = ''
//       }
//       if (nomesStudents[nomeKey(nome)]) g_dealChildrenComMatchNome++
//       else g_dealChildrenSemMatchNome++
//     }
//
//     // ---------------- h) founding_families únicas por telefone ----------------
//     // Cada família contribui com TODOS os telefones que tem (mãe e pai).
//     // Uma família é "única" se NENHUM dos seus telefones aparece em outra família.
//     const telefonesPorFamilia = []
//     for (let i = 0; i < fundadoras.length; i++) {
//       const f = fundadoras[i]
//       const chaves = {}
//       const campos = ['mother_phone', 'father_phone']
//       for (let c = 0; c < campos.length; c++) {
//         let valor = ''
//         try {
//           valor = f.getString(campos[c]) || ''
//         } catch (_) {
//           valor = ''
//         }
//         const chave = phoneKeyOf(valor)
//         if (chave) chaves[chave] = true
//       }
//       telefonesPorFamilia.push(chaves)
//     }
//     // mapa: telefone -> famílias que o têm
//     const donosDoTelefone = {}
//     for (let i = 0; i < telefonesPorFamilia.length; i++) {
//       const chaves = telefonesPorFamilia[i]
//       for (const chave in chaves) {
//         if (!donosDoTelefone[chave]) donosDoTelefone[chave] = []
//         donosDoTelefone[chave].push(i)
//       }
//     }
//     // união-find simples: agrupa famílias que compartilham qualquer telefone
//     const grupo = []
//     for (let i = 0; i < fundadoras.length; i++) grupo.push(i)
//     const achar = (x) => {
//       while (grupo[x] !== x) {
//         grupo[x] = grupo[grupo[x]]
//         x = grupo[x]
//       }
//       return x
//     }
//     const unir = (x, y) => {
//       const rx = achar(x)
//       const ry = achar(y)
//       if (rx !== ry) grupo[ry] = rx
//     }
//     for (const chave in donosDoTelefone) {
//       const donos = donosDoTelefone[chave]
//       for (let i = 1; i < donos.length; i++) unir(donos[0], donos[i])
//     }
//     const gruposUnicos = {}
//     for (let i = 0; i < fundadoras.length; i++) gruposUnicos[achar(i)] = true
//     const h_fundadorasUnicas = Object.keys(gruposUnicos).length
//
//     // ---------------- resposta ----------------
//     return e.json(200, {
//       success: true,
//       somente_leitura: true,
//       gerado_em: new Date().toISOString(),
//       metricas: {
//         a_total_deals: a_totalDeals,
//         b_deals_com_contact_phone: b_dealsComPhone,
//         c_deals_com_phone_que_casam_com_contacts: c_dealsPhoneCasam,
//         d_deals_sem_correspondencia_em_contacts: d_dealsSemCorrespondencia,
//         e_deals_sem_correspondencia_com_conversa: e_dealsSemCorrespondenciaComConversa,
//         f_contacts_com_deal: f_contactsComDeal,
//         f_contacts_criados_direto: f_contactsCriadosDireto,
//         g_deal_children_com_match_nome_em_students: g_dealChildrenComMatchNome,
//         g_deal_children_sem_match_nome: g_dealChildrenSemMatchNome,
//         h_founding_families_unicas_por_telefone: h_fundadorasUnicas,
//       },
//       totais_colecoes: {
//         deals: deals.length,
//         contacts: contacts.length,
//         deal_children: dealChildren.length,
//         students: students.length,
//         whatsapp_conversations: conversas.length,
//         founding_families: fundadoras.length,
//       },
//     })
//   } catch (err) {
//     console.log('diag/dimensionamento erro:', err.message)
//     return e.json(500, { success: false, error: err.message })
//   }
// })
