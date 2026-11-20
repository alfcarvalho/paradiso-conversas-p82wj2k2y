// 0069 — Normaliza o fallback "Contato +<número>" para nomes degenerados.
//
// POR QUÊ
// -------
// A 0068 pulava conversas em que display_name E profile_name eram o MESMO
// nome genérico (ex.: ambos "."). Mas o dono do produto quer que nenhuma
// conversa exiba lixo: sem perfil legível, o fallback é "Contato +<número>"
// (mesmo padrão do webhook e da regra de exibição do inbox) — nunca "." nem
// string vazia.
//
// O QUE FAZ (idempotente)
// -----------------------
// Para cada conversa NÃO editada pela equipe (name_edited) e NÃO casada com a
// base de contatos (deals, últimos 8 dígitos, contact_name legível):
//   • display_name legível → nada (perfil já aplicado pela 0067/0068 ou nome
//     real que já estava lá);
//   • display_name genérico → perfil do WhatsApp se ele for legível; senão
//     "Contato +<dígitos>".

migrate(
  (app) => {
    const soDigitos = (p) => ('' + (p || '')).replace(/\D/g, '')
    const chave8 = (p) => {
      const d = soDigitos(p)
      return d.length >= 8 ? d.slice(-8) : d
    }

    const telefonesBase = {}
    let dealsBase = []
    try {
      dealsBase = app.findRecordsByFilter('deals', '', '', 20000, 0)
    } catch (errBase) {
      console.log('0069: base de deals indisponível — ' + errBase.message)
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
      console.log('0069: conversas indisponíveis — ' + errConvs.message)
    }

    let normalizadas = 0
    for (let i = 0; i < lista.length; i++) {
      const conv = lista[i]
      if (conv.getBool('name_edited')) continue
      if (telefonesBase[chave8(conv.getString('phone_number'))]) continue

      const display = (conv.getString('display_name') || '').trim()
      const perfil = (conv.getString('profile_name') || '').trim()
      if (!ehGenerico(display)) continue

      const novo = !ehGenerico(perfil)
        ? perfil
        : 'Contato +' + soDigitos(conv.getString('phone_number'))
      if (!novo || novo === display) continue

      conv.set('display_name', novo)
      app.save(conv)
      normalizadas++
    }

    console.log(
      '0069: ' + normalizadas + ' conversa(s) normalizada(s) para o fallback "Contato +<número>"',
    )
  },
  (app) => {},
)
