/// <reference path="../pb_data/types.d.ts" />
// ============================================================================
// Run 24 — Rota 1x: Aplicar tag "Família Fundadora" nos contacts correspondentes.
// *** ROTA NEUTRALIZADA EM 26/11/2026 — MANTIDA APENAS COMO REGISTRO HISTÓRICO. ***
//
// Motivo da neutralização:
// - A tag hardcoded 9tq1z9a0vhygq45 ("Família Fundadora") NÃO existe mais na
//   coleção tags — foi fundida na migration 0076.
// - Se executada hoje, a rota gravaria um id de tag fantasma em contacts.tags.
// - Decisão do dono do projeto: neutralizar a rota e manter o arquivo como registro.
//
// Regras e cuidados originais:
// - NENHUMA escrita em conversations ou messages_history (regra absoluta).
// - Base founding_families intacta (somente leitura).
// - Varredura restrita: somente registros de contacts que casarem por telefone
//   (últimos 8 dígitos de pai ou mãe).
// - Log antes/depois de cada gravação.
// ============================================================================

// routerAdd('POST', '/backend/v1/crm/fundadoras/aplicar-tags', (c) => {
//   const token = c.request.header.get('x-exec-token')
//   if (token !== 'run24-fundadoras-exec-987123') {
//     return c.json(403, { error: 'Não autorizado.' })
//   }
//
//   const tagId = '9tq1z9a0vhygq45' // Tag "Família Fundadora"
//   const tagRecord = $app.findRecordById('tags', tagId)
//   if (!tagRecord) {
//     return c.json(500, { error: 'Tag Família Fundadora não encontrada.' })
//   }
//
//   // 1. Carregar founding_families
//   const fundadoras = $app.findRecordsByFilter('founding_families', '', '-created', 200, 0)
//
//   // Função para extrair últimos 8 dígitos numéricos
//   function u8(tel) {
//     if (!tel) return ''
//     const dig = String(tel).replace(/\D+/g, '')
//     return dig.length >= 8 ? dig.slice(-8) : ''
//   }
//
//   // Montar conjunto dos últimos 8 dígitos das fundadoras
//   const telsFundadoras = new Map() // u8 -> { familyId, nome, tier }
//   for (let i = 0; i < fundadoras.length; i++) {
//     const f = fundadoras[i]
//     const u8Mae = u8(f.getString('mother_phone'))
//     const u8Pai = u8(f.getString('father_phone'))
//     const info = {
//       id: f.id,
//       mae: f.getString('mother_name'),
//       pai: f.getString('father_name'),
//       tier: f.getString('tier'),
//     }
//     if (u8Mae) telsFundadoras.set(u8Mae, info)
//     if (u8Pai) telsFundadoras.set(u8Pai, info)
//   }
//
//   // 2. Carregar contacts
//   const contacts = $app.findRecordsByFilter('contacts', '', '-created', 1000, 0)
//   const atualizados = []
//   const jaTinham = []
//
//   for (let i = 0; i < contacts.length; i++) {
//     const contact = contacts[i]
//     let phones = []
//     try {
//       const raw = contact.get('phones')
//       if (Array.isArray(raw)) {
//         phones = raw
//       } else if (typeof raw === 'string' && raw.trim().startsWith('[')) {
//         phones = JSON.parse(raw)
//       } else if (raw) {
//         phones = [String(raw)]
//       }
//     } catch (e) {
//       phones = []
//     }
//
//     let matchInfo = null
//     for (let p = 0; p < phones.length; p++) {
//       const u = u8(phones[p])
//       if (u && telsFundadoras.has(u)) {
//         matchInfo = telsFundadoras.get(u)
//         break
//       }
//     }
//
//     if (matchInfo) {
//       const tagsAtuais = contact.getStringSlice('tags') || []
//       if (tagsAtuais.includes(tagId)) {
//         jaTinham.push({
//           id: contact.id,
//           nome: contact.getString('canonical_name'),
//           phones,
//           tags: tagsAtuais,
//         })
//       } else {
//         const tagsAntes = [...tagsAtuais]
//         tagsAtuais.push(tagId)
//         contact.set('tags', tagsAtuais)
//         $app.save(contact)
//
//         console.log(
//           `[FUNDADORAS] Contato ${contact.id} (${contact.getString('canonical_name')}): ` +
//             `tags antes=${JSON.stringify(tagsAntes)} -> tags depois=${JSON.stringify(tagsAtuais)} ` +
//             `(match fundadora ${matchInfo.id} tier ${matchInfo.tier})`,
//         )
//
//         atualizados.push({
//           id: contact.id,
//           nome: contact.getString('canonical_name'),
//           phones,
//           matchFundadora: matchInfo,
//           tagsAntes,
//           tagsDepois: tagsAtuais,
//         })
//       }
//     }
//   }
//
//   return c.json(200, {
//     ok: true,
//     totalFundadorasLidas: fundadoras.length,
//     telsFundadorasIndexados: telsFundadoras.size,
//     totalContactsAnalisados: contacts.length,
//     atualizadosQtd: atualizados.length,
//     jaTinhamQtd: jaTinham.length,
//     atualizados,
//     jaTinham,
//   })
// })
