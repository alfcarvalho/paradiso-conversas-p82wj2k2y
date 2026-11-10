routerAdd(
  'POST',
  '/backend/v1/rd-conversas/send-message',
  (e) => {
    try {
      let token = ''
      try {
        token = $secrets.get('RD_CONVERSAS_TOKEN') || ''
      } catch (_) {}
      if (!token) token = $os.getenv('RD_CONVERSAS_TOKEN') || ''
      if (!token) {
        return e.json(400, {
          success: false,
          error: 'Token do RD Station Conversas não configurado no servidor.',
          code: 'TOKEN_NOT_CONFIGURED',
        })
      }

      const body = e.requestInfo().body || {}
      const rawPhone = (body.phone || body.contact_phone || body.phone_number || '').trim()
      const message = (body.message || '').trim()
      const templateId = (body.template_id || '').trim()
      const templateVariables = Array.isArray(body.template_variables)
        ? body.template_variables
        : []
      const sentBy = body.sent_by === 'operator' ? 'operator' : 'bot'

      if (!rawPhone) {
        return e.json(400, {
          success: false,
          error: 'Número de telefone do destinatário é obrigatório.',
          code: 'PHONE_REQUIRED',
        })
      }

      if (!message && !templateId) {
        return e.json(400, {
          success: false,
          error: 'Mensagem ou template_id é obrigatório.',
          code: 'MESSAGE_REQUIRED',
        })
      }

      // Helper function to clean phone number to digits only
      const cleanDigits = (p) => {
        if (!p) return ''
        return ('' + p).replace(/\D/g, '')
      }

      let digits = cleanDigits(rawPhone)
      // Ensure country code 55 for standard Brazilian numbers
      if (digits.length === 10 || digits.length === 11) {
        digits = '55' + digits
      } else if (digits.startsWith('0')) {
        digits = '55' + digits.replace(/^0+/, '')
      }

      const headers = {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      }

      // If template_id was supplied, attempt v3 template send endpoint
      if (templateId) {
        try {
          const tplRes = $http.send({
            url: 'https://api.tallos.com.br/v3/messages/template/send',
            method: 'POST',
            headers: headers,
            body: JSON.stringify({
              recipient_number: '+' + digits,
              template_message_id: templateId,
              country_code: '55',
              sent_by: sentBy,
              variables: templateVariables,
            }),
            timeout: 15,
          })

          if (tplRes.statusCode >= 200 && tplRes.statusCode < 300) {
            return e.json(200, {
              success: true,
              type: 'template',
              provider: 'rd_conversas',
              data: tplRes.json,
            })
          }
        } catch (errTpl) {
          console.log('RD Conversas template send failed:', errTpl.message)
        }
      }

      // Step 1: Check if contact exists in RD Conversas by phone (v2)
      let contactId = ''
      try {
        const lookupRes = $http.send({
          url: 'https://api.tallos.com.br/v2/contacts/' + digits + '/exists',
          method: 'GET',
          headers: headers,
          timeout: 15,
        })

        if (lookupRes.statusCode >= 200 && lookupRes.statusCode < 300) {
          const lData = lookupRes.json || {}
          if (lData._id) contactId = lData._id
          else if (lData.id) contactId = lData.id
          else if (lData.contact && (lData.contact._id || lData.contact.id)) {
            contactId = lData.contact._id || lData.contact.id
          }
        }
      } catch (errLookup) {
        console.log('RD Conversas lookup error:', errLookup.message)
      }

      // Step 2: If contact not found, attempt to create/upsert contact in RD Conversas
      if (!contactId) {
        try {
          const contactName = (
            body.name ||
            body.contact_name ||
            body.person_name ||
            'Contato CRM'
          ).trim()
          const createContactRes = $http.send({
            url: 'https://api.tallos.com.br/v2/contacts',
            method: 'POST',
            headers: headers,
            body: JSON.stringify({
              cel_phone: '+' + digits,
              full_name: contactName,
            }),
            timeout: 15,
          })

          if (createContactRes.statusCode >= 200 && createContactRes.statusCode < 300) {
            const cData = createContactRes.json || {}
            if (cData._id) contactId = cData._id
            else if (cData.id) contactId = cData.id
            else if (cData.contact && (cData.contact._id || cData.contact.id)) {
              contactId = cData.contact._id || cData.contact.id
            }
          }
        } catch (errCreate) {
          console.log('RD Conversas create contact error:', errCreate.message)
        }
      }

      // Step 3: If we have contactId, attempt standard session message send
      if (contactId) {
        const sendUrl = 'https://api.tallos.com.br/v2/messages/' + contactId + '/send'
        const sendRes = $http.send({
          url: sendUrl,
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + token,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            message: message,
            sent_by: sentBy,
          }),
          timeout: 15,
        })

        if (sendRes.statusCode >= 200 && sendRes.statusCode < 300) {
          return e.json(200, {
            success: true,
            provider: 'rd_conversas',
            contact_id: contactId,
            data: sendRes.json,
          })
        }

        // WhatsApp 24h window closed / session expired or template requirement
        if (
          sendRes.statusCode === 422 ||
          sendRes.statusCode === 400 ||
          sendRes.statusCode === 409
        ) {
          const errDetail =
            sendRes.json?.message || 'Janela de 24h do WhatsApp fechada ou contato inativo'
          return e.json(422, {
            success: false,
            code: 'WHATSAPP_WINDOW_CLOSED',
            error:
              'Não foi possível enviar a mensagem direta: a janela de 24 horas do WhatsApp está fechada para este contato ou é necessário envio de template aprovado.',
            details: errDetail,
            contact_id: contactId,
          })
        }

        if (sendRes.statusCode === 401 || sendRes.statusCode === 403) {
          return e.json(sendRes.statusCode, {
            success: false,
            code: 'AUTH_ERROR',
            error: 'Token do RD Station Conversas inválido ou sem permissão.',
          })
        }
      }

      // If contact could not be resolved or message could not be sent directly
      return e.json(422, {
        success: false,
        code: 'CONTACT_UNREACHABLE',
        error:
          'Não foi possível localizar ou iniciar sessão com o contato no RD Station Conversas. A janela de 24h do WhatsApp pode estar fechada.',
        details: 'Número consultado: +' + digits,
      })
    } catch (err) {
      console.log('Error in rd-conversas send-message endpoint:', err.message)
      return e.json(500, {
        success: false,
        error: 'Erro interno ao processar envio via RD Station Conversas',
        details: err.message,
      })
    }
  },
  $apis.requireAuth(),
)
