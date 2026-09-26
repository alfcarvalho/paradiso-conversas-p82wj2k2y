// Endpoint to save or update WhatsApp credentials for a team
// POST /backend/v1/whatsapp/save-settings
// Body: { team_id: string, access_token: string, phone_number_id: string, verify_token?: string, business_account_id?: string, app_secret?: string }
routerAdd(
  'POST',
  '/backend/v1/whatsapp/save-settings',
  (e) => {
    try {
      const body = e.requestInfo().body || {}
      const teamId = body.team_id || body.team || ''
      const accessToken = (body.access_token || '').trim()
      const phoneNumberId = (body.phone_number_id || '').trim()
      const verifyToken = (body.verify_token || 'nexo_whatsapp_token_2026').trim()
      const businessAccountId = (body.business_account_id || '').trim()
      const appSecret =
        body.app_secret !== undefined && body.app_secret !== null
          ? ('' + body.app_secret).trim()
          : null

      if (!teamId) {
        return e.badRequestError('team_id é obrigatório')
      }

      // Find existing settings for team or create new record
      let settingsRec = null
      try {
        const list = $app.findRecordsByFilter(
          'whatsapp_settings',
          `team = '${teamId}'`,
          '-updated',
          1,
          0,
        )
        if (list.length > 0) {
          settingsRec = list[0]
        }
      } catch (_) {}

      if (!settingsRec) {
        const col = $app.findCollectionByNameOrId('whatsapp_settings')
        settingsRec = new Record(col)
        settingsRec.set('team', teamId)
      }

      if (accessToken) settingsRec.set('access_token', accessToken)
      if (phoneNumberId) settingsRec.set('phone_number_id', phoneNumberId)
      if (verifyToken) settingsRec.set('verify_token', verifyToken)
      if (businessAccountId) settingsRec.set('business_account_id', businessAccountId)
      if (appSecret !== null && appSecret !== '') {
        settingsRec.set('app_secret', appSecret)
      }
      settingsRec.set('is_active', true)

      $app.save(settingsRec)

      return e.json(200, {
        success: true,
        message: 'Configurações do WhatsApp Oficial salvas com sucesso!',
        settings_id: settingsRec.id,
        phone_number_id: phoneNumberId || settingsRec.getString('phone_number_id'),
        has_token: Boolean(accessToken || settingsRec.getString('access_token')),
        has_app_secret: Boolean(settingsRec.getString('app_secret')),
        verify_token: verifyToken,
      })
    } catch (err) {
      console.log('Error saving whatsapp settings:', err.message)
      return e.json(500, {
        success: false,
        error: 'Erro ao salvar configurações do WhatsApp Oficial',
        details: err.message,
      })
    }
  },
  $apis.requireAuth(),
)
