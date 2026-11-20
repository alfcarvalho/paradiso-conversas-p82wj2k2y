// 0067 — Retroatividade do nome do perfil do WhatsApp + flag de nome editado.
//
// DECISÃO DO DONO DO PRODUTO
// --------------------------
// O nome do perfil do WhatsApp (contacts[0].profile.name da Meta) deve ser o
// nome de exibição padrão de TODAS as conversas — antigas incluídas — com duas
// exceções: conversa casada com contato da base do CRM (o nome da base
// prevalece via frontend, nada é gravado por cima) e conversa renomeada pela
// equipe (flag name_edited).
//
// O QUE ESTA MIGRATION FAZ
// ------------------------
// 1. Campo novo em whatsapp_conversations (construtor tipado — coleção já
//    existe; campo bool novo via BoolField idempotente):
//      • name_edited — true quando a equipe editou o nome pelo CRM; o perfil
//        do WhatsApp NUNCA sobrescreve o nome escolhido.
// 2. Backfill retroativo (idempotente — rodar de novo não mexe em nada):
//    para cada conversa cujo display_name é genérico/placeholder ("Lead
//    WhatsApp …", "Contato +55…", ".", vazio, só pontuação/emoji) E que tem
//    profile_name legível, gravar o perfil como display_name. PULA conversas
//    casadas com a base de contatos (chave = últimos 8 dígitos, padrão da
//    0066 e do useNomesContatos) e conversas com name_edited = true.
//    A base de casamento aqui é `deals` (contact_phone/contact_name) — a MESMA
//    que o frontend usa em useNomesContatos; founding_families não tem os
//    telefones atuais dos leads.
//    Nome genérico sem perfil melhor (ex.: display_name e profile_name
//    "Contato +55…" IGUAIS ao telefone) é normalizado para
//    "Contato +<número>" — nada a melhorar ali, não há perfil diferente.

migrate(
  (app) => {
    const convs = app.findCollectionByNameOrId('whatsapp_conversations')
    if (!convs.fields.getByName('name_edited')) {
      // Nunca required: bool required no PocketBase só aceita true.
      convs.fields.add(new BoolField({ name: 'name_edited', required: false }))
    }
    app.save(convs)
    console.log('0067: whatsapp_conversations ganhou o campo name_edited')

    const soDigitos = (p) => ('' + (p || '')).replace(/\D/g, '')
    const chave8 = (p) => {
      const d = soDigitos(p)
      return d.length >= 8 ? d.slice(-8) : d
    }

    // Telefones da base de contatos do CRM → SKIP: o nome da base prevalece na
    // tela (enriquecimento do frontend), a rotina não grava por cima. Mesma
    // base e mesma chave do useNomesContatos: deals, últimos 8 dígitos, só
    // deals com contact_name legível (o nome tem de existir para prevalecer).
    const telefonesBase = {}
    let dealsBase = []
    try {
      dealsBase = app.findRecordsByFilter('deals', '', '', 20000, 0)
    } catch (errBase) {
      console.log('0067: base de deals indisponível — ' + errBase.message)
    }
    for (let f = 0; f < dealsBase.length; f++) {
      const nome = (dealsBase[f].getString('contact_name') || '').trim()
      if (!nome || /^Lead WhatsApp/i.test(nome)) continue
      const tel = chave8(dealsBase[f].getString('contact_phone'))
      if (tel) telefonesBase[tel] = true
    }

    // O que conta como nome genérico/placeholder (uma única função, usada para
    // display_name E profile_name — regra decidida com o dono do produto):
    const ehGenerico = (nome) => {
      const n = ('' + (nome || '')).trim()
      if (!n) return true
      if (/^Lead WhatsApp/i.test(n)) return true
      if (/^Contato\s*\+/i.test(n)) return true
      // Só pontuação/emoji/símbolos ("." , "✨", "🤩") — nada legível.
      if (!/[a-zA-ZÀ-ÿ0-9]/.test(n)) return true
      return false
    }

    let lista = []
    try {
      lista = app.findRecordsByFilter('whatsapp_conversations', '', '', 10000, 0)
    } catch (errConvs) {
      console.log('0067: conversas indisponíveis — ' + errConvs.message)
    }

    let atualizadas = 0
    let puladasBase = 0
    let puladasEditadas = 0
    for (let i = 0; i < lista.length; i++) {
      const conv = lista[i]

      // Exceção 1: nome definido pela equipe — jamais sobrescrever.
      if (conv.getBool('name_edited')) {
        puladasEditadas++
        continue
      }

      // Exceção 2: conversa casada com a base de contatos do CRM.
      if (telefonesBase[chave8(conv.getString('phone_number'))]) {
        puladasBase++
        continue
      }

      const display = (conv.getString('display_name') || '').trim()
      const perfil = (conv.getString('profile_name') || '').trim()

      // Nada a fazer: display já é um nome legível (perfil aplicado antes, ou
      // nome real de alguém) OU não existe perfil melhor para gravar.
      if (!ehGenerico(display)) continue
      if (ehGenerico(perfil) && perfil === display) continue

      let novo = ''
      if (!ehGenerico(perfil)) {
        novo = perfil
      } else {
        // Perfil genérico: normaliza para "Contato +<número E.164>" — rótulo
        // único e estável (display vazio vira o mesmo rótulo do perfil).
        novo = 'Contato +' + soDigitos(conv.getString('phone_number'))
      }
      if (!novo || novo === display) continue

      conv.set('display_name', novo)
      app.save(conv)
      atualizadas++
    }

    console.log(
      '0067: ' +
        atualizadas +
        ' conversa(s) atualizada(s) com o nome do perfil; ' +
        puladasBase +
        ' pulada(s) por casar com a base de contatos; ' +
        puladasEditadas +
        ' pulada(s) com name_edited',
    )
  },
  (app) => {
    // Down: limpa a flag em massa (não restaura nomes antigos — não há de onde).
    try {
      app
        .db()
        .newQuery('UPDATE whatsapp_conversations SET name_edited = 0 WHERE name_edited = 1')
        .execute()
      const convs = app.findCollectionByNameOrId('whatsapp_conversations')
      if (convs.fields.getByName('name_edited')) convs.fields.removeByName('name_edited')
      app.save(convs)
    } catch (_) {}
  },
)
