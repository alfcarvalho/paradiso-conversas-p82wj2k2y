/// <reference path="../pb_data/types.d.ts" />
// ============================================================================
// Run 24 — Migration executora da aplicação de tags "Família Fundadora".
//
// Regras e cuidados:
// - NENHUMA escrita em conversations ou messages_history (regra absoluta).
// - Base founding_families intacta (somente leitura).
// - Varredura restrita: somente registros de contacts que casarem por telefone
//   (últimos 8 dígitos de pai ou mãe).
// - Idempotente e tolerante: resolve a tag PELO NOME ("Família Fundadora");
//   se não existir no catálogo do time, CRIA. Nunca lança por ausência de
//   registro (o findRecordById com id inexistente causava
//   "sql: no rows in result set").
// ============================================================================

migrate(
  (app) => {
    const timeId = '3oa9s5vp8qv4wsu' // time canônico Paradiso

    // --- 1. Resolver a tag pelo nome; criar se faltar -------------------
    let tagRecord = null
    try {
      tagRecord = app.findFirstRecordByFilter(
        'tags',
        "team = '" + timeId + "' && name = 'Família Fundadora'",
      )
    } catch (e) {
      tagRecord = null
    }

    if (!tagRecord) {
      const tagsCollection = app.findCollectionByNameOrId('tags')
      tagRecord = new Record(tagsCollection)
      tagRecord.set('team', timeId)
      tagRecord.set('name', 'Família Fundadora')
      tagRecord.set('color', '#8B5CF6')
      tagRecord.set(
        'description',
        'Famílias fundadoras da escola (aplicada automaticamente por telefone)',
      )
      tagRecord.set('scope', 'both')
      tagRecord.set('created_by_name', 'Run 24 (migration)')
      app.save(tagRecord)
      console.log('[FUNDADORAS MIGRATION] Tag "Família Fundadora" criada: ' + tagRecord.id)
    } else {
      console.log('[FUNDADORAS MIGRATION] Tag "Família Fundadora" encontrada: ' + tagRecord.id)
    }
    const tagId = tagRecord.id

    // --- 2. Indexar telefones das fundadoras (últimos 8 dígitos) --------
    const fundadoras = app.findRecordsByFilter('founding_families', '', '-created', 200, 0)

    function u8(tel) {
      if (!tel) return ''
      const dig = String(tel).replace(/\D+/g, '')
      return dig.length >= 8 ? dig.slice(-8) : ''
    }

    const telsFundadoras = new Map()
    for (let i = 0; i < fundadoras.length; i++) {
      const f = fundadoras[i]
      const u8Mae = u8(f.getString('mother_phone'))
      const u8Pai = u8(f.getString('father_phone'))
      const info = {
        id: f.id,
        mae: f.getString('mother_name'),
        pai: f.getString('father_name'),
        tier: f.getString('tier'),
      }
      if (u8Mae) telsFundadoras.set(u8Mae, info)
      if (u8Pai) telsFundadoras.set(u8Pai, info)
    }
    console.log(
      '[FUNDADORAS MIGRATION] Fundadoras lidas: ' +
        fundadoras.length +
        '; telefones indexados: ' +
        telsFundadoras.size,
    )

    // --- 3. Casar contacts por telefone e aplicar a tag -----------------
    const contacts = app.findRecordsByFilter('contacts', 'deleted != true', '', 1000, 0)
    let totalAtualizados = 0
    let jaTinham = 0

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

      let matchInfo = null
      for (let p = 0; p < phones.length; p++) {
        const u = u8(phones[p])
        if (u && telsFundadoras.has(u)) {
          matchInfo = telsFundadoras.get(u)
          break
        }
      }

      if (matchInfo) {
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
          '[FUNDADORAS MIGRATION] Contato ' +
            contact.id +
            ' (' +
            contact.getString('canonical_name') +
            '): ' +
            'tags antes=' +
            JSON.stringify(tagsAntes) +
            ' -> tags depois=' +
            JSON.stringify(tagsAtuais) +
            ' (match fundadora ' +
            matchInfo.id +
            ' tier ' +
            matchInfo.tier +
            ')',
        )
      }
    }
    console.log(
      '[FUNDADORAS MIGRATION] Total de contatos atualizados: ' +
        totalAtualizados +
        '; que já tinham a tag: ' +
        jaTinham,
    )
  },
  (app) => {
    // Reversão no-op para preservar tags
  },
)
