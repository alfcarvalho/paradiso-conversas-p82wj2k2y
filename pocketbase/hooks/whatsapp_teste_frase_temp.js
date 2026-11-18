// TESTE DA FRASE DO ANÚNCIO EM PRODUÇÃO — NEUTRALIZAR depois.
//
// Assina o corpo com o WHATSAPP_APP_SECRET e chama o PRÓPRIO webhook, como a
// Meta faria. Prova a correção de ponta a ponta: assinatura, leitura da frase,
// criação do lead e gravação da origem.
//
// Timestamp de 30h atrás de propósito: o webhook marca como reenvio e NÃO
// responde automaticamente — nenhuma mensagem sai e nenhum crédito é gasto.
// `limpar: true` apaga o que o teste criou.

routerAdd('POST', '/backend/v1/whatsapp/teste-frase-anuncio-p2j7', (e) => {
  try {
    const body = e.requestInfo().body || {}
    const texto =
      '' + (body.mensagem || 'Olá! Vim pelo anúncio e quero conhecer a Escola Paradiso.')
    const telefone = '' + (body.telefone || '5561900000999')
    const phoneNumberId = '' + (body.phone_number_id || '1486911287828970')

    const limpar = (foneFinal) => {
      const apagados = { deals: 0, conversas: 0 }
      try {
        const ds = $app.findRecordsByFilter('deals', 'contact_phone ~ {:f}', '', 20, 0, {
          f: foneFinal,
        })
        for (let i = 0; i < ds.length; i++) {
          try {
            $app.delete(ds[i])
            apagados.deals++
          } catch (_) {}
        }
      } catch (_) {}
      try {
        const cs = $app.findRecordsByFilter(
          'whatsapp_conversations',
          'phone_number ~ {:f}',
          '',
          20,
          0,
          {
            f: foneFinal,
          },
        )
        for (let i = 0; i < cs.length; i++) {
          try {
            $app.delete(cs[i])
            apagados.conversas++
          } catch (_) {}
        }
      } catch (_) {}
      return apagados
    }

    if (body.limpar === true) {
      return e.json(200, { ok: true, limpeza: limpar(telefone.slice(-9)) })
    }

    let segredo = ''
    try {
      segredo = ($secrets.get('WHATSAPP_APP_SECRET') || '').trim()
    } catch (_) {}
    if (!segredo) return e.json(200, { ok: false, erro: 'sem WHATSAPP_APP_SECRET' })

    const tsAntigo = Math.floor(Date.now() / 1000) - 30 * 3600
    const payload = {
      object: 'whatsapp_business_account',
      entry: [
        {
          id: '1435566525420708',
          changes: [
            {
              field: 'messages',
              value: {
                messaging_product: 'whatsapp',
                metadata: {
                  display_phone_number: '556131999680',
                  phone_number_id: phoneNumberId,
                },
                contacts: [{ profile: { name: 'Teste Frase' }, wa_id: telefone }],
                messages: [
                  {
                    from: telefone,
                    id: 'wamid.FRASE' + Date.now(),
                    timestamp: '' + tsAntigo,
                    type: 'text',
                    text: { body: texto },
                  },
                ],
              },
            },
          ],
        },
      ],
    }

    const cru = JSON.stringify(payload)
    const res = $http.send({
      url:
        ($os.getenv('PB_INSTANCE_URL') || $os.getenv('SITE_URL') || '') +
        '/backend/v1/whatsapp/webhook',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Hub-Signature-256': 'sha256=' + $security.hs256(cru, segredo),
      },
      body: cru,
      timeout: 90,
    })

    let lead = null
    let conversa = null
    try {
      const ds = $app.findRecordsByFilter('deals', 'contact_phone ~ {:f}', '-created', 3, 0, {
        f: telefone.slice(-9),
      })
      if (ds.length > 0) {
        lead = {
          titulo: ds[0].getString('title'),
          origin: ds[0].getString('origin'),
          ad_ref: ds[0].getString('ad_ref'),
          notes: (ds[0].getString('notes') || '').slice(0, 150),
        }
      }
    } catch (errL) {
      lead = { erro: errL.message }
    }
    try {
      const cs = $app.findRecordsByFilter(
        'whatsapp_conversations',
        'phone_number ~ {:f}',
        '-created',
        3,
        0,
        {
          f: telefone.slice(-9),
        },
      )
      if (cs.length > 0) {
        conversa = {
          ad_ref: cs[0].getString('ad_ref'),
          numero: cs[0].getString('phone_number_id'),
          ultima_msg: (cs[0].getString('last_message') || '').slice(0, 90),
        }
      }
    } catch (errC) {
      conversa = { erro: errC.message }
    }

    return e.json(200, {
      ok: true,
      texto_enviado: texto,
      webhook_status: res.statusCode,
      lead_criado: lead,
      conversa: conversa,
    })
  } catch (err) {
    return e.json(200, { ok: false, erro: err.message })
  }
})
