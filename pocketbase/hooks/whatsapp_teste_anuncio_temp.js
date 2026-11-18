// TESTE TEMPORÁRIO do caminho real do webhook com código de anúncio.
// NEUTRALIZAR depois (sobrescrever com comentário, sem routerAdd).
//
// Assina o corpo com o WHATSAPP_APP_SECRET e chama o PRÓPRIO webhook, como a
// Meta faria. Assim o teste cobre a rota inteira: assinatura, extração do
// código no texto, criação do lead e gravação da atribuição.
//
// Usa telefone inexistente e timestamp ANTIGO de propósito: o webhook marca
// como reenvio e NÃO responde automaticamente — nenhuma mensagem sai e nenhum
// crédito é gasto.

routerAdd('POST', '/backend/v1/whatsapp/teste-anuncio-k4m8', (e) => {
  try {
    const body = e.requestInfo().body || {}
    const texto = '' + (body.mensagem || 'AD-TESTE99 oi, quero saber da escola')
    const telefone = '' + (body.telefone || '5561000000000')

    // Limpeza do que o teste criou: o lead de teste não pode ficar no funil
    // (é exatamente o tipo de lixo que limpamos hoje).
    if (body.limpar === true) {
      const apagados = { deals: 0, conversas: 0, falhas: [] }
      try {
        const ds = $app.findRecordsByFilter('deals', 'contact_phone ~ {:f}', '', 20, 0, {
          f: telefone.slice(-9),
        })
        for (let i = 0; i < ds.length; i++) {
          const idDeal = ds[i].id
          try {
            const acts = $app.findRecordsByFilter('activities', 'deal = {:d}', '', 100, 0, {
              d: idDeal,
            })
            for (let a = 0; a < acts.length; a++) {
              try {
                $app.delete(acts[a])
              } catch (_) {}
            }
          } catch (_) {}
          try {
            $app.delete(ds[i])
            apagados.deals++
          } catch (errD) {
            apagados.falhas.push('deal ' + idDeal + ': ' + errD.message)
          }
        }
      } catch (errL) {
        apagados.falhas.push('listar deals: ' + errL.message)
      }
      try {
        const cs = $app.findRecordsByFilter(
          'whatsapp_conversations',
          'phone_number ~ {:f}',
          '',
          20,
          0,
          {
            f: telefone.slice(-9),
          },
        )
        for (let i = 0; i < cs.length; i++) {
          try {
            $app.delete(cs[i])
            apagados.conversas++
          } catch (errC) {
            apagados.falhas.push('conversa: ' + errC.message)
          }
        }
      } catch (errC2) {
        apagados.falhas.push('listar conversas: ' + errC2.message)
      }
      return e.json(200, { ok: true, limpeza: apagados })
    }
    const phoneNumberId = '' + (body.phone_number_id || '1521074787745979')

    let segredo = ''
    try {
      segredo = ($secrets.get('WHATSAPP_APP_SECRET') || '').trim()
    } catch (_) {}
    if (!segredo) {
      try {
        segredo = ($os.getenv('WHATSAPP_APP_SECRET') || '').trim()
      } catch (_) {}
    }
    if (!segredo) return e.json(200, { ok: false, erro: 'sem WHATSAPP_APP_SECRET' })

    // Payload no formato da Meta. Timestamp de 30h atrás = reenvio antigo.
    const tsAntigo = Math.floor(Date.now() / 1000) - 30 * 3600
    const msgId = 'wamid.TESTE' + Date.now()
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
                  display_phone_number: '556198880026',
                  phone_number_id: phoneNumberId,
                },
                contacts: [{ profile: { name: 'Teste Anuncio' }, wa_id: telefone }],
                messages: [
                  {
                    from: telefone,
                    id: msgId,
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

    // HMAC SHA-256 com o app secret, como a Meta faz.
    const mac = $security.hs256(cru, segredo)
    const assinatura = 'sha256=' + mac

    const base = $os.getenv('PB_INSTANCE_URL') || $os.getenv('SITE_URL') || ''
    const res = $http.send({
      url: base + '/backend/v1/whatsapp/webhook',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Hub-Signature-256': assinatura,
      },
      body: cru,
      timeout: 90,
    })

    // Confere o que ficou gravado: lead e conversa deste telefone.
    let lead = null
    let conversa = null
    try {
      const deals = $app.findRecordsByFilter('deals', 'contact_phone ~ {:f}', '-created', 3, 0, {
        f: telefone.slice(-9),
      })
      if (deals.length > 0) {
        const d = deals[0]
        lead = {
          id: d.id,
          titulo: d.getString('title'),
          origin: d.getString('origin'),
          ad_ref: d.getString('ad_ref'),
          ad_id: d.getString('ad_id'),
          notes: (d.getString('notes') || '').slice(0, 160),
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
        { f: telefone.slice(-9) },
      )
      if (cs.length > 0) {
        const c = cs[0]
        conversa = {
          id: c.id,
          ad_ref: c.getString('ad_ref'),
          ad_id: c.getString('ad_id'),
          ultima_msg: (c.getString('last_message') || '').slice(0, 80),
        }
      }
    } catch (errC) {
      conversa = { erro: errC.message }
    }

    return e.json(200, {
      ok: true,
      texto_enviado: texto,
      webhook_status: res.statusCode,
      webhook_resposta: '' + (res.body || '').slice(0, 200),
      lead_criado: lead,
      conversa: conversa,
    })
  } catch (err) {
    return e.json(200, { ok: false, erro: err.message })
  }
})
