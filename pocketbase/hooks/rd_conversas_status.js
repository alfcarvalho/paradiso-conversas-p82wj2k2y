routerAdd(
  'GET',
  '/backend/v1/rd-conversas/status',
  (e) => {
    try {
      let token = ''
      try {
        token = $secrets.get('RD_CONVERSAS_TOKEN') || ''
      } catch (_) {}
      if (!token) token = $os.getenv('RD_CONVERSAS_TOKEN') || ''
      const isConfigured = Boolean(token && token.length > 20)

      if (!isConfigured) {
        return e.json(200, {
          configured: false,
          connected: false,
          message: 'Token do RD Station Conversas não configurado no backend.',
        })
      }

      // Perform a lightweight ping/check against RD Conversas API (e.g. GET /v2/employees)
      let connected = false
      let statusDetails = 'Token configurado'
      let companyId = null
      let employeeId = null

      try {
        const testRes = $http.send({
          url: 'https://api.tallos.com.br/v2/employees',
          method: 'GET',
          headers: {
            Authorization: 'Bearer ' + token,
            Accept: 'application/json',
          },
          timeout: 10,
        })

        if (testRes.statusCode >= 200 && testRes.statusCode < 300) {
          connected = true
          statusDetails = 'Conexão com a API do RD Station Conversas ativa e autenticada.'
        } else if (testRes.statusCode === 401 || testRes.statusCode === 403) {
          connected = false
          statusDetails = 'Token JWT inválido, expirado ou sem permissão na API do RD Conversas.'
        } else {
          // If the endpoint is protected or returned another status code but responded
          connected = testRes.statusCode < 500
          statusDetails = 'API do RD Conversas respondeu com status ' + testRes.statusCode
        }
      } catch (errPing) {
        connected = false
        statusDetails = 'Erro ao contactar API do RD Conversas: ' + errPing.message
      }

      // Extract metadata if JWT format is standard (without logging or exposing signature)
      try {
        const parts = token.split('.')
        if (parts.length >= 2) {
          // Basic base64 decode check
          const payloadRaw = parts[1]
          // Goja safe base64 decode check
          const decoded = $security.parseJWT ? null : null
        }
      } catch (_) {}

      return e.json(200, {
        configured: true,
        connected: connected,
        message: statusDetails,
        tested_at: new Date().toISOString(),
        provider: 'RD Station Conversas (Tallos WhatsApp API)',
      })
    } catch (err) {
      console.log('Error in rd_conversas_status endpoint:', err.message)
      return e.json(500, {
        configured: false,
        connected: false,
        error: 'Erro ao verificar status do RD Conversas',
        details: err.message,
      })
    }
  },
  $apis.requireAuth(),
)
