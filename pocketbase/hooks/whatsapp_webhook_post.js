// Webhook de recebimento do WhatsApp Cloud API (Meta).
//
// Recebe a mensagem da família, valida a assinatura HMAC-SHA256 e entrega a
// mensagem ao motor do bot (POST interno em /backend/v1/whatsapp/simulate-incoming),
// que monta a resposta e a envia de volta pelo WhatsApp.
//
// Correções em relação à versão anterior:
//  - o bot agora é CHAMADO (antes o webhook só gravava a mensagem numa nota e a
//    família nunca recebia resposta);
//  - assinatura inválida é REJEITADA também quando não há App Secret configurado
//    (antes passava com um aviso e qualquer um podia injetar lead falso);
//  - o telefone é normalizado (E.164) na entrada, para não duplicar lead.

routerAdd('POST', '/backend/v1/whatsapp/webhook', (e) => {
  try {
    const info = e.requestInfo() || {}
    const body = info.body || {}

    // -----------------------------------------------------------------
    // 1. Corpo cru, para validação da assinatura
    // -----------------------------------------------------------------
    let rawBody = ''
    let origemCorpo = 'reader'
    try {
      if (e.request && e.request.body) {
        if (typeof toString === 'function') {
          rawBody = toString(e.request.body)
        } else if (typeof readerToString === 'function') {
          rawBody = readerToString(e.request.body)
        }
      }
    } catch (_) {}

    // DIAGNÓSTICO (temporário): a assinatura HMAC depende do corpo CRU, byte a
    // byte. Se o corpo lido vier vazio ou re-serializado, o hash nunca bate —
    // mesmo com o App Secret correto. Logamos o tamanho e a origem para saber
    // sem abrir o conteúdo da mensagem.
    if (!rawBody) {
      origemCorpo = 'json_reserializado'
      try {
        rawBody = JSON.stringify(body)
      } catch (_) {
        rawBody = ''
      }
    }

    // -----------------------------------------------------------------
    // 2. App Secret — obrigatório para aceitar o webhook
    // -----------------------------------------------------------------
    let appSecret = ''
    try {
      appSecret = ($secrets.get('WHATSAPP_APP_SECRET') || '').trim()
    } catch (_) {}
    if (!appSecret) appSecret = ($os.getenv('WHATSAPP_APP_SECRET') || '').trim()
    if (!appSecret) {
      try {
        const recs = $app.findRecordsByFilter(
          'whatsapp_settings',
          "app_secret != ''",
          '-updated',
          1,
          0,
        )
        if (recs.length > 0) appSecret = (recs[0].getString('app_secret') || '').trim()
      } catch (_) {}
    }

    if (!appSecret) {
      console.log(
        'Webhook WhatsApp REJEITADO: nenhum App Secret configurado. Configure WHATSAPP_APP_SECRET nos secrets para ativar o recebimento seguro.',
      )
      return e.string(503, 'App Secret not configured')
    }

    const reqHeaders = info.headers || {}
    let signature =
      reqHeaders['x_hub_signature_256'] ||
      reqHeaders['x-hub-signature-256'] ||
      (e.request && e.request.header ? e.request.header.get('X-Hub-Signature-256') : '') ||
      ''

    if (!signature) {
      return e.string(401, 'Unauthorized: missing signature')
    }

    let expected = signature
    if (expected.indexOf('sha256=') === 0) expected = expected.substring(7)
    expected = expected.toLowerCase().trim()

    const computed = ($security.hs256(rawBody, appSecret) || '').toLowerCase()

    if (!computed || computed !== expected) {
      // DIAGNÓSTICO (temporário): sem estes números é impossível saber se o
      // problema é corpo vazio, App Secret errado ou assinatura ausente.
      // Não registra o corpo nem o segredo — só tamanhos e o prefixo do hash.
      console.log(
        'Webhook WhatsApp REJEITADO: assinatura inválida. corpo_bytes=' +
          rawBody.length +
          ' origem=' +
          origemCorpo +
          ' assinatura_recebida=' +
          (expected ? expected.substring(0, 8) + '…' : 'vazia') +
          ' assinatura_calculada=' +
          (computed ? computed.substring(0, 8) + '…' : 'vazia') +
          ' app_secret_bytes=' +
          appSecret.length,
      )
      return e.string(401, 'Unauthorized: invalid signature')
    }

    // -----------------------------------------------------------------
    // 3. Normaliza o payload
    // -----------------------------------------------------------------
    const entry = Array.isArray(body.entry) ? body.entry : []
    if (entry.length === 0) {
      return e.json(200, { status: 'ok', ignored: true })
    }

    const cleanDigits = (p) => (p ? ('' + p).replace(/\D/g, '') : '')

    const toE164 = (raw) => {
      let d = cleanDigits(raw)
      if (d.length === 10 || d.length === 11) d = '55' + d
      else if (d.indexOf('0') === 0) d = '55' + d.replace(/^0+/, '')
      return d
    }

    let processed = 0
    const results = []

    for (let i = 0; i < entry.length; i++) {
      const changes = Array.isArray(entry[i].changes) ? entry[i].changes : []

      for (let c = 0; c < changes.length; c++) {
        const val = changes[c].value || {}
        const metadata = val.metadata || {}
        const phoneNumberId = metadata.phone_number_id || ''
        const messages = Array.isArray(val.messages) ? val.messages : []
        const contacts = Array.isArray(val.contacts) ? val.contacts : []

        // Time vem do phone_number_id, nunca de fallback
        let teamId = ''
        if (phoneNumberId) {
          try {
            const cfg = $app.findRecordsByFilter(
              'whatsapp_settings',
              'phone_number_id = {:pid}',
              '-updated',
              1,
              0,
              { pid: phoneNumberId },
            )
            if (cfg.length > 0) teamId = cfg[0].getString('team')
          } catch (_) {}
        }

        if (!teamId) {
          console.log(
            'Webhook WhatsApp: ignorando mensagem — nenhum time com phone_number_id="' +
              phoneNumberId +
              '".',
          )
          continue
        }

        const profileMap = {}
        for (let k = 0; k < contacts.length; k++) {
          const ct = contacts[k]
          if (ct.wa_id && ct.profile && ct.profile.name) {
            profileMap[ct.wa_id] = ct.profile.name
          }
        }

        for (let m = 0; m < messages.length; m++) {
          const msg = messages[m]
          const fromRaw = msg.from || ''
          const base = cleanDigits(fromRaw)
          if (!base) continue

          // Extrai o texto; tipos sem texto caem numa marca legível
          let text = ''
          if (msg.type === 'text' && msg.text && msg.text.body) {
            text = (msg.text.body || '').trim()
          } else if (msg.type === 'button' && msg.button && msg.button.text) {
            text = (msg.button.text || '').trim()
          } else if (msg.type === 'interactive') {
            if (msg.interactive && msg.interactive.button_reply)
              text = msg.interactive.button_reply.title || ''
            else if (msg.interactive && msg.interactive.list_reply)
              text = msg.interactive.list_reply.title || ''
          } else if (msg.type === 'image') {
            text = 'Enviei uma imagem'
          } else if (msg.type === 'audio') {
            text = 'Enviei um áudio'
          } else if (msg.type === 'document') {
            text = 'Enviei um documento'
          } else if (msg.type === 'location') {
            text = 'Compartilhei minha localização'
          } else if (msg.type === 'sticker') {
            text = 'Enviei uma figurinha'
          } else {
            text = 'Mensagem recebida'
          }

          const profileName = profileMap[fromRaw] || profileMap[base] || ''

          // -------------------------------------------------------------
          // Anúncio de origem (Click-to-WhatsApp)
          //
          // A Meta manda o bloco `referral` SÓ na mensagem que iniciou a
          // conversa por um anúncio. Antes ele era descartado aqui, e o lead
          // entrava como "outro" — a escola não sabia de qual anúncio vinha
          // nenhuma família.
          //
          // Lido de forma tolerante: se a Meta mudar o formato ou omitir um
          // campo, a mensagem continua sendo processada normalmente.
          // -------------------------------------------------------------
          let adInfo = null
          try {
            const ref = msg.referral || {}
            const adId = (ref.source_id || '').trim()
            if (adId || ref.source_type === 'ad') {
              adInfo = {
                ad_id: adId,
                ad_headline: (ref.headline || '').trim(),
                ad_source_url: (ref.source_url || '').trim(),
                ad_body: (ref.body || '').trim(),
                // ctwa_clid é o identificador do clique: guardado para que uma
                // conversão possa ser devolvida à Meta no futuro.
                ctwa_clid: (ref.ctwa_clid || '').trim(),
                source_type: (ref.source_type || '').trim(),
                // Parâmetro `ref` configurado no link do anúncio
                // (wa.me/<numero>?ref=...): identifica a campanha/peça sem
                // depender do id numérico da Meta. Nem todo anúncio o tem.
                ref: (ref.ref || '').trim(),
              }
            }
          } catch (_) {}

          // -----------------------------------------------------------------
          // Rastro de chegada + anúncio
          //
          // Sem esta linha não havia como responder "o anúncio está chegando?"
          // sem abrir o banco: o log só mostrava o POST do webhook, igual para
          // recibo de status e para mensagem de família. Agora cada mensagem
          // recebida deixa uma linha com o telefone e se veio de anúncio.
          // Não grava conteúdo de mensagem — só o identificador do anúncio.
          // -----------------------------------------------------------------
          try {
            console.log(
              'Webhook WhatsApp: mensagem de ' +
                toE164(base) +
                ' | anuncio: ' +
                (adInfo && adInfo.ad_id ? adInfo.ad_id : 'sem referral') +
                ' | time: ' +
                teamId,
            )
          } catch (_) {}

          // -----------------------------------------------------------------
          // 4. Entrega ao motor do bot (chamada interna autenticada)
          // -----------------------------------------------------------------
          try {
            const internalKey = $secrets.get('BOT_INTERNAL_KEY') || ''
            // ARMADILHA: usar PB_INSTANCE_URL primeiro. `SITE_URL` é nome
            // reservado e aponta para o FRONTEND, onde /backend/* devolve HTML
            // (405 Method Not Allowed) — a mensagem era processada e descartada.
            const res = $http.send({
              url:
                ($os.getenv('PB_INSTANCE_URL') || $os.getenv('SITE_URL') || '') +
                '/backend/v1/whatsapp/simulate-incoming',
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-internal-key': internalKey,
              },
              body: JSON.stringify({
                team_id: teamId,
                phone_number: toE164(base),
                message: text,
                family_name: profileName ? 'Família ' + profileName.split(' ').pop() : '',
                contact_name: profileName,
                send: true,
                internal_key: internalKey,
                ad: adInfo,
              }),
              timeout: 45,
            })

            const rj = res.json || {}
            results.push({
              from: toE164(base),
              status: res.statusCode,
              sent: rj.sent === true,
              handoff: rj.handoff === true,
              deal_id: rj.deal_id || null,
            })
            if (res.statusCode >= 400) {
              console.log(
                'Webhook WhatsApp: motor do bot respondeu ' +
                  res.statusCode +
                  ' — ' +
                  (rj.error || rj.details || ''),
              )
            }
          } catch (errBot) {
            console.log('Webhook WhatsApp: erro ao chamar o motor do bot:', errBot.message)
          }

          processed++
        }
      }
    }

    // A Meta exige 200 rápido; erros internos já foram logados acima
    return e.json(200, { status: 'ok', processed: processed, results: results })
  } catch (err) {
    console.log('Erro no webhook do WhatsApp:', err.message)
    return e.json(200, { status: 'error', error: err.message })
  }
})
