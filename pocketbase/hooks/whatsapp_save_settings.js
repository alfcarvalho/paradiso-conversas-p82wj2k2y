// Endpoint para salvar os dados de configuração do WhatsApp Oficial (Meta).
//
// POST /backend/v1/whatsapp/save-settings
// Body: { team_id, phone_number_id, verify_token?, business_account_id?, access_token?, app_secret? }
//
// O QUE MUDOU (13/11) E POR QUÊ
//
// Antes, `access_token` e `app_secret` eram gravados em campos de texto da
// coleção `whatsapp_settings`. Qualquer membro da escola — e quem saísse dela
// com o login ainda válido — lia o token pela API e podia enviar mensagem em
// nome da escola. Token de terceiro não entra no banco: ele vive em secret do
// servidor (WHATSAPP_TOKEN / WHATSAPP_APP_SECRET), que só o backend lê.
//
// Agora este endpoint grava apenas o que NÃO é segredo — phone_number_id,
// verify_token, business_account_id e o estado ativo. Se alguém mandar token
// ou app_secret no corpo, ele é IGNORADO e a resposta explica onde a
// credencial deve ser configurada. A tela continua funcionando: ela mostra se
// há token no servidor pelo que a rota de status devolve, não pelo banco.

routerAdd(
  'POST',
  '/backend/v1/whatsapp/save-settings',
  (e) => {
    try {
      const body = e.requestInfo().body || {}
      const teamId = body.team_id || body.team || ''
      const phoneNumberId = (body.phone_number_id || '').trim()
      const verifyToken = (body.verify_token || 'nexo_whatsapp_token_2026').trim()
      const businessAccountId = (body.business_account_id || '').trim()

      if (!teamId) {
        return e.badRequestError('team_id é obrigatório')
      }

      // Só admin da escola grava configuração do WhatsApp.
      let papel = ''
      try {
        const vinculos = $app.findRecordsByFilter('team_members', 'team = {:t}', '', 200, 0, {
          t: teamId,
        })
        for (let i = 0; i < vinculos.length; i++) {
          if (vinculos[i].getString('user') === e.auth.id) {
            papel = vinculos[i].getString('role')
            break
          }
        }
      } catch (_) {}
      if (papel !== 'admin') {
        return e.forbiddenError('Somente a direção da escola configura o WhatsApp')
      }

      // Descarta qualquer segredo que tenha vindo no corpo.
      const tentouMandarSegredo = Boolean(
        (body.access_token || '').trim() || (body.app_secret || '').trim(),
      )

      let settingsRec = null
      try {
        const list = $app.findRecordsByFilter(
          'whatsapp_settings',
          'team = {:t}',
          '-updated',
          1,
          0,
          { t: teamId },
        )
        if (list.length > 0) settingsRec = list[0]
      } catch (_) {}

      if (!settingsRec) {
        const col = $app.findCollectionByNameOrId('whatsapp_settings')
        settingsRec = new Record(col)
        settingsRec.set('team', teamId)
      }

      if (phoneNumberId) settingsRec.set('phone_number_id', phoneNumberId)
      if (verifyToken) settingsRec.set('verify_token', verifyToken)
      if (businessAccountId) settingsRec.set('business_account_id', businessAccountId)
      settingsRec.set('is_active', true)

      $app.save(settingsRec)

      // Estado real da credencial: o que importa é o secret do servidor.
      let temToken = false
      let temAppSecret = false
      try {
        temToken = Boolean(($secrets.get('WHATSAPP_TOKEN') || '').trim())
      } catch (_) {}
      if (!temToken) temToken = Boolean(($os.getenv('WHATSAPP_TOKEN') || '').trim())
      try {
        temAppSecret = Boolean(($secrets.get('WHATSAPP_APP_SECRET') || '').trim())
      } catch (_) {}
      if (!temAppSecret) temAppSecret = Boolean(($os.getenv('WHATSAPP_APP_SECRET') || '').trim())

      return e.json(200, {
        success: true,
        message: tentouMandarSegredo
          ? 'Número salvo. O token e o App Secret NÃO são gravados no banco: eles ficam nos secrets do servidor (WHATSAPP_TOKEN e WHATSAPP_APP_SECRET). Peça à direção para configurar no painel de secrets do projeto.'
          : 'Configurações do número salvas com sucesso.',
        settings_id: settingsRec.id,
        phone_number_id: phoneNumberId || settingsRec.getString('phone_number_id'),
        has_token: temToken,
        has_app_secret: temAppSecret,
        verify_token: settingsRec.getString('verify_token'),
        token_no_banco: false,
        segredo_ignorado: tentouMandarSegredo,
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
