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

      // 1. Resolve token and phone_number_id.
      //
      // SECRET primeiro (13/11): o token saiu de `whatsapp_settings`, onde
      // qualquer membro da escola o lia pela API. Ler só de env aqui faria o
      // envio parar de funcionar na primeira mensagem depois da migration.
      // O banco continua como último recurso, para não derrubar quem ainda
      // está migrando.
      let token = ''
      let phoneNumberId = ''
      try {
        token = ($secrets.get('WHATSAPP_TOKEN') || '').trim()
        // Resposta para FAMÍLIA sai pelo CELULAR (61 9888-0026), o número que
        // ela conhece. Se a conversa registra por qual número a família
        // escreveu, esse tem prioridade — assim quem escreveu no fixo é
        // respondido no fixo, e quem escreveu no celular no celular.
        phoneNumberId =
          (body.via_phone_number_id || '').trim() ||
          ($secrets.get('WHATSAPP_PHONE_NUMBER_ID_FAMILIA') || '').trim() ||
          ($secrets.get('WHATSAPP_PHONE_NUMBER_ID') || '').trim()
      } catch (_) {}
      if (!token) token = ($os.getenv('WHATSAPP_TOKEN') || '').trim()
      if (!phoneNumberId) phoneNumberId = ($os.getenv('WHATSAPP_PHONE_NUMBER_ID') || '').trim()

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
        // -----------------------------------------------------------------
        // GRAVA NO HISTÓRICO DO CRM
        //
        // ANTES: o envio só disparava pela Meta. A conversa não aparecia na
        // Central de Conversas — o CRM "não sabia" que a mensagem existiu.
        // Resultado: a secretaria abria a conversa e via só o lado da família.
        //
        // AGORA: toda mensagem enviada com sucesso entra no messages_history,
        // criando a conversa se ainda não existir. O `sender` distingue quem
        // falou: 'bot' (automático) ou 'human' (atendente pelo CRM).
        // -----------------------------------------------------------------
        let conversationId = null
        try {
          if (teamId) {
            const inputDigits = digits
            const chave = inputDigits.length > 9 ? inputDigits.slice(-9) : inputDigits

            // procura a conversa pelo telefone (comparando os últimos 9 dígitos)
            let conv = null
            try {
              const achadas = $app.findRecordsByFilter(
                'whatsapp_conversations',
                'team = {:t}',
                '-created',
                300,
                0,
                { t: teamId },
              )
              for (let i = 0; i < achadas.length; i++) {
                const tel = (achadas[i].getString('phone_number') || '').replace(/\D/g, '')
                const chaveTel = tel.length > 9 ? tel.slice(-9) : tel
                if (chaveTel && chaveTel === chave) {
                  conv = achadas[i]
                  break
                }
              }
            } catch (_) {}

            const convCol = $app.findCollectionByNameOrId('whatsapp_conversations')
            if (!conv) {
              conv = new Record(convCol)
              conv.set('team', teamId)
              conv.set('phone_number', '+' + inputDigits)
              const nome = (body.name || '').trim()
              conv.set('family_name', nome || 'Contato +' + inputDigits)
              conv.set('status', 'human_takeover') // criada por envio manual
            }

            // histórico atual
            let hist = []
            try {
              const raw = conv.get('messages_history')
              if (raw) {
                hist = typeof raw === 'string' ? JSON.parse(raw) : JSON.parse(JSON.stringify(raw))
              }
            } catch (_) {
              hist = []
            }
            if (!Array.isArray(hist)) hist = []

            const agora = new Date().toISOString()
            const quem = (body.sender || '').trim() === 'bot' ? 'bot' : 'human'
            hist.push({ sender: quem, text: message, timestamp: agora })

            // teto de 1 MB do campo json: mantém as últimas 60
            if (hist.length > 60) hist = hist.slice(hist.length - 60)

            conv.set('last_message', message)
            conv.set('last_message_at', agora)
            conv.set('message_count', hist.length)
            conv.set('messages_history', JSON.stringify(hist))
            // Só a mensagem da FAMÍLIA conta como espera. Quando é atendente
            // respondendo, o relógio NÃO anda — senão a conversa parada
            // pareceria atendida.
            if (quem === 'family') conv.set('last_inbound_at', agora)
            $app.save(conv)
            conversationId = conv.id
          }
        } catch (errHist) {
          // não falha o envio por causa do registro: a mensagem já saiu
          console.log('send-message: falha ao gravar histórico:', errHist.message)
        }

        return e.json(200, {
          success: true,
          provider: 'meta_cloud_api',
          phone_number_id: phoneNumberId,
          recipient: digits,
          conversation_id: conversationId,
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
