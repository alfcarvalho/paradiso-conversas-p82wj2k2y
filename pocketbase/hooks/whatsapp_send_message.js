// Endpoint for sending WhatsApp messages via Meta WhatsApp Cloud API
// POST /backend/v1/whatsapp/send-message
// Body: { phone: string, message: string, team_id?: string, name?: string }
routerAdd(
  'POST',
  '/backend/v1/whatsapp/send-message',
  (e) => {
    try {
      const body = e.requestInfo().body || {}
      const rawPhone = (body.phone || body.contact_phone || body.phone_number || '').trim()
      const message = (body.message || '').trim()
      const teamId = body.team_id || body.team || ''

      if (!rawPhone) {
        return e.json(400, {
          success: false,
          error: 'Número de telefone é obrigatório.',
          code: 'PHONE_REQUIRED',
        })
      }

      if (!message) {
        return e.json(400, {
          success: false,
          error: 'Mensagem de texto é obrigatória.',
          code: 'MESSAGE_REQUIRED',
        })
      }

      // 1. Resolve token and phone_number_id (env first, then whatsapp_settings)
      let token = $os.getenv('WHATSAPP_TOKEN') || ''
      let phoneNumberId = $os.getenv('WHATSAPP_PHONE_NUMBER_ID') || ''

      if (!token || !phoneNumberId) {
        try {
          let settingsRec = null
          if (teamId) {
            const list = $app.findRecordsByFilter(
              'whatsapp_settings',
              `team = '${teamId}'`,
              '-updated',
              1,
              0,
            )
            if (list.length > 0) settingsRec = list[0]
          }
          if (!settingsRec) {
            const listAll = $app.findRecordsByFilter(
              'whatsapp_settings',
              "access_token != '' && phone_number_id != ''",
              '-updated',
              1,
              0,
            )
            if (listAll.length > 0) settingsRec = listAll[0]
          }

          if (settingsRec) {
            if (!token) token = settingsRec.getString('access_token')
            if (!phoneNumberId) phoneNumberId = settingsRec.getString('phone_number_id')
          }
        } catch (_) {}
      }

      if (!token || !phoneNumberId) {
        return e.json(400, {
          success: false,
          error:
            'Credenciais do WhatsApp Oficial da Meta não configuradas no servidor (WHATSAPP_TOKEN ou WHATSAPP_PHONE_NUMBER_ID ausentes). Configure na aba WhatsApp Oficial em Configurações.',
          code: 'META_CREDENTIALS_NOT_CONFIGURED',
        })
      }

      // Helper function to clean phone number to standard digits
      const cleanDigits = (p) => {
        if (!p) return ''
        return ('' + p).replace(/\D/g, '')
      }

      let digits = cleanDigits(rawPhone)
      // Standardize Brazilian numbers with country code 55
      if (digits.length === 10 || digits.length === 11) {
        digits = '55' + digits
      } else if (digits.startsWith('0')) {
        digits = '55' + digits.replace(/^0+/, '')
      }

      // Send message via Meta Graph API v21.0
      const graphUrl = 'https://graph.facebook.com/v21.0/' + phoneNumberId + '/messages'

      const metaPayload = {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: digits,
        type: 'text',
        text: {
          preview_url: false,
          body: message,
        },
      }

      const res = $http.send({
        url: graphUrl,
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + token,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(metaPayload),
        timeout: 20,
      })

      const resJson = res.json || {}

      if (res.statusCode >= 200 && res.statusCode < 300) {
        return e.json(200, {
          success: true,
          provider: 'meta_cloud_api',
          phone_number_id: phoneNumberId,
          recipient: digits,
          data: resJson,
        })
      }

      // Analyze Meta error codes for clear messages
      const metaError = resJson.error || {}
      const metaErrCode = metaError.code
      const metaErrSubcode = metaError.error_subcode
      const metaErrMsg = metaError.message || 'Falha ao enviar mensagem pela Meta Cloud API'

      // Subcode 2494010 / 131047: 24h customer care window closed
      if (
        metaErrCode === 131047 ||
        metaErrSubcode === 2494010 ||
        metaErrMsg.indexOf('24 hour') !== -1 ||
        metaErrMsg.indexOf('window') !== -1
      ) {
        return e.json(422, {
          success: false,
          code: 'WHATSAPP_WINDOW_CLOSED',
          error:
            'A janela de 24 horas do WhatsApp está fechada para este contato (necessário envio de template aprovado ou o contato mandar mensagem primeiro).',
          details: metaErrMsg,
          meta_error: metaError,
        })
      }

      if (metaErrCode === 190 || res.statusCode === 401) {
        return e.json(401, {
          success: false,
          code: 'AUTH_ERROR',
          error:
            'Token de acesso do WhatsApp da Meta inválido ou expirado. Gere um novo token no painel da Meta Developers.',
          details: metaErrMsg,
        })
      }

      return e.json(res.statusCode || 400, {
        success: false,
        code: 'META_API_ERROR',
        error: metaErrMsg,
        details: metaError,
      })
    } catch (err) {
      console.log('Error in whatsapp send-message endpoint:', err.message)
      return e.json(500, {
        success: false,
        error: 'Erro interno ao processar envio via WhatsApp Cloud API',
        details: err.message,
      })
    }
  },
  $apis.requireAuth(),
)
