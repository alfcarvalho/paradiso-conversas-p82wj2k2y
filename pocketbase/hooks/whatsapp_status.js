// Endpoint for checking status of Meta WhatsApp Cloud API integration
// GET /backend/v1/whatsapp/status?team_id=...
routerAdd(
  'GET',
  '/backend/v1/whatsapp/status',
  (e) => {
    try {
      const query = e.requestInfo().query || {}
      const teamId = query.team_id || query.team || ''

      // 1. Resolve credentials.
      //
      // ORDEM CORRETA (13/11): SECRET do servidor primeiro, depois env, e só
      // então o banco. O token e o App Secret saíram de `whatsapp_settings`
      // (eram legíveis por qualquer membro da escola); se esta rota lesse só
      // env, ela passaria a dizer "não configurado" e a tela de Configurações
      // mostraria o WhatsApp como pendente mesmo com o número funcionando.
      let token = ''
      let appSecret = ''
      let phoneNumberId = ''
      try {
        token = ($secrets.get('WHATSAPP_TOKEN') || '').trim()
        phoneNumberId = ($secrets.get('WHATSAPP_PHONE_NUMBER_ID') || '').trim()
        appSecret = ($secrets.get('WHATSAPP_APP_SECRET') || '').trim()
      } catch (_) {}
      let verifyToken = $os.getenv('WHATSAPP_VERIFY_TOKEN') || ''
      let businessAccountId = $os.getenv('WHATSAPP_BUSINESS_ACCOUNT_ID') || ''
      if (!token) token = ($os.getenv('WHATSAPP_TOKEN') || '').trim()
      if (!phoneNumberId) phoneNumberId = ($os.getenv('WHATSAPP_PHONE_NUMBER_ID') || '').trim()
      if (!appSecret) appSecret = ($os.getenv('WHATSAPP_APP_SECRET') || '').trim()

      let source = 'environment'
      let settingsRecordId = null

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
        if (!settingsRec && (!token || !phoneNumberId)) {
          const listAll = $app.findRecordsByFilter('whatsapp_settings', '', '-updated', 1, 0)
          if (listAll.length > 0) settingsRec = listAll[0]
        }

        if (settingsRec) {
          settingsRecordId = settingsRec.id
          if (!token || !phoneNumberId) source = 'database'
          if (!token) token = settingsRec.getString('access_token')
          if (!phoneNumberId) phoneNumberId = settingsRec.getString('phone_number_id')
          if (!verifyToken) verifyToken = settingsRec.getString('verify_token')
          if (!businessAccountId) businessAccountId = settingsRec.getString('business_account_id')
          if (!appSecret) appSecret = settingsRec.getString('app_secret')
        }
      } catch (_) {}

      const isConfigured = Boolean(token && phoneNumberId)

      // Compute public webhook URL
      //
      // ARMADILHA corrigida: antes usava SITE_URL primeiro, que aponta para o
      // domínio do FRONTEND. Lá, /backend/* devolve o HTML do app (200), não a
      // API — então a Meta daria "webhook verification failed" sem explicar.
      // A ordem certa é: URL do backend (PB_INSTANCE_URL) primeiro.
      // `SITE_URL` é nome reservado na plataforma e aponta para o site público.
      const pbUrl = $os.getenv('PB_INSTANCE_URL') || $os.getenv('SITE_URL') || ''
      const webhookUrl = pbUrl
        ? (pbUrl.endsWith('/') ? pbUrl.slice(0, -1) : pbUrl) + '/backend/v1/whatsapp/webhook'
        : '/backend/v1/whatsapp/webhook'

      if (!isConfigured) {
        return e.json(200, {
          configured: false,
          connected: false,
          status_code: 'PENDING',
          status_label: 'Pendente',
          message:
            'Credenciais da Cloud API da Meta ainda não configuradas. Cole o Token de Acesso e o Phone Number ID para ativar a integração.',
          webhook_url: webhookUrl,
          verify_token: verifyToken || 'nexo_whatsapp_token_2026',
          has_token: Boolean(token),
          has_phone_number_id: Boolean(phoneNumberId),
          has_app_secret: Boolean(appSecret),
          source: source,
          settings_id: settingsRecordId,
        })
      }

      // 2. Perform test ping against Graph API: GET https://graph.facebook.com/v21.0/{PHONE_NUMBER_ID}
      let connected = false
      let metaDetails = {}
      let statusDetails = 'Credenciais configuradas'
      let displayPhoneNumber = ''
      let verifiedName = ''
      let statusCode = 'CONFIGURED'
      let statusLabel = 'Configurado'

      try {
        const testRes = $http.send({
          url: 'https://graph.facebook.com/v21.0/' + phoneNumberId,
          method: 'GET',
          headers: {
            Authorization: 'Bearer ' + token,
            Accept: 'application/json',
          },
          timeout: 12,
        })

        const resData = testRes.json || {}

        if (testRes.statusCode >= 200 && testRes.statusCode < 300) {
          connected = true
          statusCode = 'ONLINE'
          statusLabel = 'Online & Autenticado'
          displayPhoneNumber = resData.display_phone_number || ''
          verifiedName = resData.verified_name || ''
          statusDetails = `Conexão ativa com WhatsApp Cloud API oficial da Meta (${displayPhoneNumber || verifiedName || 'Número validado'}).`
          metaDetails = {
            id: resData.id,
            display_phone_number: displayPhoneNumber,
            verified_name: verifiedName,
            quality_rating: resData.quality_rating,
          }
        } else if (testRes.statusCode === 401 || testRes.statusCode === 403) {
          connected = false
          statusCode = 'AUTH_ERROR'
          statusLabel = 'Token Inválido ou Expirado'
          statusDetails =
            resData.error?.message ||
            'Token de acesso da Meta expirou ou não possui as permissões necessárias (whatsapp_business_messaging).'
        } else {
          connected = false
          statusCode = 'ERROR'
          statusLabel = 'Erro de Conexão'
          statusDetails =
            resData.error?.message ||
            `A Graph API retornou status HTTP ${testRes.statusCode}. Verifique se o Phone Number ID está correto.`
        }
      } catch (errPing) {
        connected = false
        statusCode = 'NETWORK_ERROR'
        statusLabel = 'Falha de Rede'
        statusDetails = 'Erro ao contactar a Graph API da Meta: ' + errPing.message
      }

      return e.json(200, {
        configured: true,
        connected: connected,
        status_code: statusCode,
        status_label: statusLabel,
        message: statusDetails,
        phone_number_id: phoneNumberId,
        display_phone_number: displayPhoneNumber,
        verified_name: verifiedName,
        tested_at: new Date().toISOString(),
        provider: 'Meta WhatsApp Cloud API (Oficial)',
        webhook_url: webhookUrl,
        verify_token: verifyToken || 'nexo_whatsapp_token_2026',
        has_token: Boolean(token),
        has_phone_number_id: Boolean(phoneNumberId),
        has_app_secret: Boolean(appSecret),
        meta_details: metaDetails,
        source: source,
        settings_id: settingsRecordId,
      })
    } catch (err) {
      console.log('Error in whatsapp status hook:', err.message)
      return e.json(500, {
        configured: false,
        connected: false,
        error: 'Erro ao verificar status do WhatsApp Meta Cloud API',
        details: err.message,
      })
    }
  },
  $apis.requireAuth(),
)
