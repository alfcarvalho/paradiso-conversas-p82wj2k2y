// 0068 — Reexecuta o backfill de nomes da 0067 com a base de casamento certa.
//
// POR QUÊ
// -------
// A 0067 rodou primeiro casando com founding_families — mas a base que
// prevalece no produto é `deals` (contact_phone/contact_name), a mesma que o
// frontend usa em useNomesContatos. Com a base certa, conversas que a 0067
// pulou por achar que casavam com a base (e não casavam) agora ganham o nome
// do perfil do WhatsApp.
//
// O QUE FAZ
// ---------
// Exatamente o mesmo algoritmo da 0067 (função ehGenerico, chave = últimos 8
// dígitos, pular name_edited e pular casadas com deals com contact_name
// legível), agora sobre a base `deals`. Idempotente: nomes já corrigidos pela
// 0067 não são mexidos (não são mais genéricos).

migrate(
  (app) => {
    const soDigitos = (p) => ('' + (p || '')).replace(/\D/g, '')
    const chave8 = (p) => {
      const d = soDigitos(p)
      return d.length >= 8 ? d.slice(-8) : d
    }

    // Mesma base do useNomesContatos: deals, últimos 8 dígitos, só com
    // contact_name legível — é o nome que prevalece na tela via frontend.
    const telefonesBase = {}
    let dealsBase = []
    try {
      dealsBase = app.findRecordsByFilter('deals', '', '', 20000, 0)
    } catch (errBase) {
      console.log('0068: base de deals indisponível — ' + errBase.message)
    }
    for (let f = 0; f < dealsBase.length; f++) {
      const nome = (dealsBase[f].getString('contact_name') || '').trim()
      if (!nome || /^Lead WhatsApp/i.test(nome)) continue
      const tel = chave8(dealsBase[f].getString('contact_phone'))
      if (tel) telefonesBase[tel] = true
    }

    const ehGenerico = (nome) => {
      const n = ('' + (nome || '')).trim()
      if (!n) return true
      if (/^Lead WhatsApp/i.test(n)) return true
      if (/^Contato\s*\+/i.test(n)) return true
      if (!/[a-zA-ZÀ-ÿ0-9]/.test(n)) return true
      return false
    }

    let lista = []
    try {
      lista = app.findRecordsByFilter('whatsapp_conversations', '', '', 10000, 0)
    } catch (errConvs) {
      console.log('0068: conversas indisponíveis — ' + errConvs.message)
    }

    let atualizadas = 0
    let puladasBase = 0
    let puladasEditadas = 0
    for (let i = 0; i < lista.length; i++) {
      const conv = lista[i]

      if (conv.getBool('name_edited')) {
        puladasEditadas++
        continue
      }
      if (telefonesBase[chave8(conv.getString('phone_number'))]) {
        puladasBase++
        continue
      }

      const display = (conv.getString('display_name') || '').trim()
      const perfil = (conv.getString('profile_name') || '').trim()

      if (!ehGenerico(display)) continue
      if (ehGenerico(perfil) && perfil === display) continue

      let novo = ''
      if (!ehGenerico(perfil)) {
        novo = perfil
      } else {
        novo = 'Contato +' + soDigitos(conv.getString('phone_number'))
      }
      if (!novo || novo === display) continue

      conv.set('display_name', novo)
      app.save(conv)
      atualizadas++
    }

    console.log(
      '0068: ' +
        atualizadas +
        ' conversa(s) atualizada(s) com o nome do perfil; ' +
        puladasBase +
        ' pulada(s) por casar com a base de contatos (deals); ' +
        puladasEditadas +
        ' pulada(s) com name_edited',
    )
  },
  (app) => {},
)
