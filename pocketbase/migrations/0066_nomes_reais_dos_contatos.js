// 0066 — Nome real do contato + agrupamento por família + preservação do perfil.
//
// POR QUE
// -------
// Na lista do inbox todo contato aparecia como "Família <perfil do WhatsApp>"
// ("Família ✨", "Família .") — o campo `family_name` era montado com a última
// palavra do perfil. A equipe não sabe com quem fala.
//
// O QUE ESTA MIGRATION FAZ
// ------------------------
// 1. Três campos novos em whatsapp_conversations (com construtores tipados —
//    coleção já existe, campos text novos via TextField idempotente):
//      • display_name  — o nome REAL da pessoa (editável pela equipe);
//      • profile_name  — o nome do perfil do WhatsApp, PRESERVADO sempre;
//      • family_key    — id do registro da família na base de contatos, para
//        o inbox agrupar as conversas da mesma família.
// 2. Backfill (só a base atual, founding_families — a base RD completa entra
//    depois pelo mesmo algoritmo, no hook de inbound e nesta mesma leitura):
//    casa o telefone da conversa (últimos 8 dígitos, mesmo padrão do resto do
//    projeto) com mother_phone/father_phone. Casou → display_name é o nome da
//    pessoa correspondente (mãe ou pai) e family_key = id da família.
//    Não casou → display_name = profile_name (o que já se via antes).
// 3. profile_name recebe o family_name antigo sem o prefixo "Família " —
//    melhor aproximação do perfil que gravávamos.

migrate(
  (app) => {
    const convs = app.findCollectionByNameOrId('whatsapp_conversations')

    if (!convs.fields.getByName('display_name')) {
      convs.fields.add(new TextField({ name: 'display_name', required: false, max: 200 }))
    }
    if (!convs.fields.getByName('profile_name')) {
      convs.fields.add(new TextField({ name: 'profile_name', required: false, max: 200 }))
    }
    if (!convs.fields.getByName('family_key')) {
      convs.fields.add(new TextField({ name: 'family_key', required: false, max: 40 }))
    }
    app.save(convs)
    console.log('0066: whatsapp_conversations ganhou display_name, profile_name e family_key')

    const soDigitos = (p) => ('' + (p || '')).replace(/\D/g, '')
    // Chave de comparação: últimos 8 dígitos (número sem DDD). O mesmo celular
    // aparece nas bases com e sem o nono dígito e com/sem +55 — igual ao padrão
    // dos hooks (phoneKey).
    const chave8 = (p) => {
      const d = soDigitos(p)
      return d.length >= 8 ? d.slice(-8) : d
    }

    // Base de telefones → nome. REUTILIZÁVEL: quando a base RD completa for
    // importada, ela entra aqui (mesma leitura feita no hook de inbound).
    const porTelefone = {}
    let familias = []
    try {
      familias = app.findRecordsByFilter('founding_families', '', '', 1000, 0)
    } catch (errBase) {
      console.log('0066: base founding_families indisponível — ' + errBase.message)
    }
    for (let f = 0; f < familias.length; f++) {
      const fam = familias[f]
      const nomeMae = (fam.getString('mother_name') || '').trim()
      const telMae = (fam.getString('mother_phone') || '').trim()
      const nomePai = (fam.getString('father_name') || '').trim()
      const telPai = (fam.getString('father_phone') || '').trim()
      if (nomeMae && chave8(telMae)) porTelefone[chave8(telMae)] = { nome: nomeMae, fam: fam.id }
      if (nomePai && chave8(telPai)) porTelefone[chave8(telPai)] = { nome: nomePai, fam: fam.id }
    }

    let lista = []
    try {
      lista = app.findRecordsByFilter('whatsapp_conversations', '', '', 5000, 0)
    } catch (errConvs) {
      console.log('0066: conversas indisponíveis — ' + errConvs.message)
    }
    let comNome = 0
    for (let i = 0; i < lista.length; i++) {
      const conv = lista[i]

      if (!(conv.getString('profile_name') || '').trim()) {
        const nomeAntigo = conv.getString('family_name') || ''
        conv.set('profile_name', nomeAntigo.replace(/^Fam[íi]lia\s+/i, ''))
      }

      if (!(conv.getString('display_name') || '').trim()) {
        const hit = porTelefone[chave8(conv.getString('phone_number'))]
        if (hit) {
          conv.set('display_name', hit.nome)
          conv.set('family_key', hit.fam)
          comNome++
        } else {
          conv.set(
            'display_name',
            conv.getString('profile_name') || conv.getString('family_name') || '',
          )
        }
      }
      app.save(conv)
    }
    console.log(
      '0066: ' + comNome + ' conversa(s) casaram com a base de famílias e ganharam nome real',
    )
  },
  (app) => {
    try {
      const convs = app.findCollectionByNameOrId('whatsapp_conversations')
      if (convs.fields.getByName('display_name')) convs.fields.removeByName('display_name')
      if (convs.fields.getByName('profile_name')) convs.fields.removeByName('profile_name')
      if (convs.fields.getByName('family_key')) convs.fields.removeByName('family_key')
      app.save(convs)
    } catch (_) {}
  },
)
