// Cria o registro de configuração do WhatsApp que o webhook precisa.
//
// ONDE ESTAVA O BURACO:
// `whatsapp_webhook_post.js` resolve o time pelo `phone_number_id` que vem no
// corpo da Meta, procurando em `whatsapp_settings`. Essa coleção estava VAZIA,
// então o webhook respondia `processed: 0` e descartava TODA mensagem que
// chegava — a família escrevia e nada aparecia no CRM.
//
// O envio funcionava porque lê o token dos secrets. O recebimento não, porque
// dependia só do banco.

migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('whatsapp_settings')

    // se já existe alguma configuração, não mexe
    let existentes = []
    try {
      existentes = app.findRecordsByFilter('whatsapp_settings', '', '', 1, 0)
    } catch (_) {}
    if (existentes.length > 0) {
      console.log('whatsapp_settings: já configurado, nada a fazer')
      return
    }

    // descobre o time da Escola Paradiso pelo nome
    let teamId = ''
    try {
      const t = app.findFirstRecordByData('teams', 'name', 'Escola Paradiso')
      if (t) teamId = t.id
    } catch (_) {
      // fallback: primeiro time com deals
      try {
        const times = app.findRecordsByFilter('teams', '', '-created', 20, 0)
        for (let i = 0; i < times.length; i++) {
          try {
            const n = app.findRecordsByFilter('deals', 'team = {:t}', '', 1, 0, { t: times[i].id })
            if (n.length > 0) {
              teamId = times[i].id
              break
            }
          } catch (_) {}
        }
      } catch (_) {}
    }

    if (!teamId) {
      console.log('whatsapp_settings: nenhum time encontrado, abortando')
      return
    }

    const rec = new Record(col)
    rec.set('team', teamId)
    // token e app_secret ficam nos secrets do servidor, não no banco.
    // Aqui vai só o suficiente para o webhook achar o time pelo número.
    rec.set('phone_number_id', '1496649650190542')
    rec.set('business_account_id', '1166517846315649')
    rec.set('verify_token', 'nexo_whatsapp_token_2026')
    rec.set('is_active', true)
    app.save(rec)

    console.log('whatsapp_settings: criado para o time ' + teamId)
  },
  (app) => {
    try {
      const recs = app.findRecordsByFilter('whatsapp_settings', '', '', 10, 0)
      for (let i = 0; i < recs.length; i++) {
        if (recs[i].getString('phone_number_id') === '1496649650190542') {
          app.delete(recs[i])
        }
      }
    } catch (_) {}
  },
)
