/// <reference path="../pb_data/types.d.ts" />
// ============================================================================
// Run 25 — Migration executora 0154: aplicar tag "Família Fundadora" nos
// contacts correspondentes (sucessora da 0153, que consta como aplicada mas
// não gravou nada).
//
// Diferenças defensivas em relação à 0153:
// - Tag resolvida por ID CONHECIDO (i6fzxn1a4y8cydo, lida no banco em 26/11),
//   com fallback de criação se faltar — nunca resolve por filtro que pode não
//   casar silenciosamente.
// - Filtros de varredura SEM operador != (relacionais com != arremessam no
//   JSVM): founding_families e contacts varridos com filtro vazio + limite
//   alto (5000), como já funciona na rota da Run 24.
// - Contagem/log explícito em cada estágio; erro de um contato não derruba
//   o todo (try/catch por registro, com log).
//
// Regras respeitadas:
// - NENHUMA escrita em conversations ou messages_history (regra absoluta).
// - Base founding_families intacta (somente leitura).
// - Match SOMENTE por últimos 8 dígitos de pai ou mãe.
// - Idempotente: contato que já tem a tag não é regravado.
// ============================================================================

migrate(
  (app) => {
    const timeId = '3oa9s5vp8qv4wsu' // time canônico Paradiso
    const TAG_FUNDADORA_ID = 'i6fzxn1a4y8cydo'

    // --- 1. Garantir a tag ------------------------------------------------
    let tagId = TAG_FUNDADORA_ID
    try {
      const tagRec = app.findRecordById('tags', TAG_FUNDADORA_ID)
      tagId = tagRec.id
      console.log('[FUNDADORAS 0154] Tag encontrada por id: ' + tagId)
    } catch (e) {
      // Catálogo não tem a tag — cria (mesma política da 0153).
      const tagsCollection = app.findCollectionByNameOrId('tags')
      const nova = new Record(tagsCollection)
      nova.set('team', timeId)
      nova.set('name', 'Família Fundadora')
      nova.set('color', '#8B5CF6')
      nova.set('scope', 'both')
      nova.set(
        'description',
        'Famílias fundadoras da escola (aplicada automaticamente por telefone)',
      )
      app.save(nova)
      tagId = nova.id
      console.log('[FUNDADORAS 0154] Tag "Família Fundadora" criada: ' + tagId)
    }

    // --- 2. Indexar telefones das fundadoras (últimos 8 dígitos) ----------
    function u8(tel) {
      if (!tel) return ''
      const dig = String(tel).replace(/\D+/g, '')
      return dig.length >= 8 ? dig.slice(-8) : ''
    }

    const fundadoras = app.findRecordsByFilter('founding_families', '', '-created', 5000, 0)
    const telsFundadoras = new Map()
    for (let i = 0; i < fundadoras.length; i++) {
      const f = fundadoras[i]
      const u8Mae = u8(f.getString('mother_phone'))
      const u8Pai = u8(f.getString('father_phone'))
      const info = {
        id: f.id,
        nome: f.getString('mother_name') || f.getString('father_name'),
        tier: f.getString('tier'),
      }
      if (u8Mae) telsFundadoras.set(u8Mae, info)
      if (u8Pai) telsFundadoras.set(u8Pai, info)
    }
    console.log(
      '[FUNDADORAS 0154] Fundadoras lidas: ' +
        fundadoras.length +
        '; telefones indexados: ' +
        telsFundadoras.size,
    )

    // --- 3. Casar contacts e aplicar a tag --------------------------------
    const contacts = app.findRecordsByFilter('contacts', '', '-created', 10000, 0)
    console.log('[FUNDADORAS 0154] Contacts varridos: ' + contacts.length)

    let totalAtualizados = 0
    let jaTinham = 0
    let semTelefones = 0
    let erros = 0

    for (let i = 0; i < contacts.length; i++) {
      const contact = contacts[i]

      let phones = []
      try {
        const raw = contact.get('phones')
        if (Array.isArray(raw)) {
          phones = raw
        } else if (typeof raw === 'string' && raw.trim().startsWith('[')) {
          phones = JSON.parse(raw)
        } else if (raw) {
          phones = [String(raw)]
        }
      } catch (e) {
        phones = []
      }
      if (phones.length === 0) {
        semTelefones++
        continue
      }

      let matchInfo = null
      for (let p = 0; p < phones.length; p++) {
        const u = u8(phones[p])
        if (u && telsFundadoras.has(u)) {
          matchInfo = telsFundadoras.get(u)
          break
        }
      }
      if (!matchInfo) continue

      try {
        const tagsAtuais = contact.getStringSlice('tags') || []
        if (tagsAtuais.indexOf(tagId) !== -1) {
          jaTinham++
          continue
        }
        const tagsAntes = tagsAtuais.slice()
        tagsAtuais.push(tagId)
        contact.set('tags', tagsAtuais)
        app.save(contact)
        totalAtualizados++
        console.log(
          '[FUNDADORAS 0154] Contato ' +
            contact.id +
            ' (' +
            contact.getString('canonical_name') +
            '): tags antes=' +
            JSON.stringify(tagsAntes) +
            ' -> depois=' +
            JSON.stringify(tagsAtuais) +
            ' (match fundadora ' +
            matchInfo.id +
            ' tier ' +
            matchInfo.tier +
            ')',
        )
      } catch (e) {
        erros++
        console.log(
          '[FUNDADORAS 0154] ERRO no contato ' +
            contact.id +
            ': ' +
            (e && e.message ? e.message : e),
        )
      }
    }

    console.log(
      '[FUNDADORAS 0154] FIM — atualizados: ' +
        totalAtualizados +
        '; já tinham: ' +
        jaTinham +
        '; sem telefone: ' +
        semTelefones +
        '; erros: ' +
        erros,
    )
  },
  (app) => {
    // Reversão no-op: preserva as tags aplicadas
  },
)
