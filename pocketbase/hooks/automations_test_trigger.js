routerAdd(
  'POST',
  '/backend/v1/automations/test-trigger',
  (e) => {
    try {
      const body = e.requestInfo().body || {}
      const teamId = body.team_id || ''
      const triggerKey = body.trigger_key || ''
      const dealId = body.deal_id || null
      const recipientName = body.recipient_name || 'Família de Teste'
      const recipientContact = body.recipient_contact || '(11) 99999-8888'
      const channel = body.channel || 'whatsapp'

      if (!teamId || !triggerKey) {
        return e.badRequestError('team_id e trigger_key são obrigatórios')
      }

      // Fetch trigger config
      const configs = $app.findRecordsByFilter(
        'automations_config',
        `team = '${teamId}' && trigger_key = '${triggerKey}'`,
        '',
        1,
        0,
      )

      let previewText = `Mensagem automática de teste para o gatilho ${triggerKey}`
      if (configs.length > 0) {
        const cfg = configs[0]
        previewText =
          channel === 'email'
            ? cfg.getString('template_email_body') || cfg.getString('template_whatsapp')
            : cfg.getString('template_whatsapp')
      }

      previewText = previewText
        .replace(/{{familia}}/g, recipientName)
        .replace(/{{nome_crianca}}/g, 'Pedro')
        .replace(/{{data_visita}}/g, '25/10/2025')
        .replace(/{{horario_visita}}/g, '14:30')
        .replace(/{{familia_indicada}}/g, 'Família Oliveira')
        .replace(/{{documentos_pendentes}}/g, 'Histórico Escolar e Foto 3x4')

      // Record in automations_log
      const logCol = $app.findCollectionByNameOrId('automations_log')
      const logRec = new Record(logCol)
      logRec.set('team', teamId)
      if (dealId) logRec.set('deal', dealId)
      logRec.set('trigger_key', triggerKey)
      logRec.set('recipient_name', recipientName)
      logRec.set('recipient_contact', recipientContact)
      logRec.set('channel', channel)
      logRec.set('status', 'enviado')
      logRec.set('message_preview', previewText)
      logRec.set('sent_at', new Date().toISOString())
      $app.save(logRec)

      return e.json(200, {
        success: true,
        log_id: logRec.id,
        preview: previewText,
        sent_at: logRec.getString('sent_at'),
      })
    } catch (err) {
      console.log('Error triggering test automation:', err.message)
      return e.json(500, {
        error: 'Falha ao disparar automação de teste',
        details: err.message,
      })
    }
  },
  $apis.requireAuth(),
)
