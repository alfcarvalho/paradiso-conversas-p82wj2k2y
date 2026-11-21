// Botão "Testar" da tela de Automações.
//
// POST /backend/v1/automations/test-trigger
// Body: { team_id, trigger_key, deal_id?, recipient_name?, recipient_contact?, channel? }
//
// O QUE ESTAVA ERRADO (13/11)
//
// A versão anterior montava o texto, gravava `status: 'enviado'` em
// `automations_log` e respondia sucesso — sem NUNCA chamar a Meta. O envio não
// existia. A direção abria o histórico e via "enviado" para uma família que
// não recebeu nada. Pior: o teste servia de prova de que a automação funcionava.
//
// O QUE ESTE ARQUIVO FAZ AGORA
//
//   1. Monta a prévia com os mesmos marcadores da automação real.
//   2. Se veio um telefone, o canal é WhatsApp e existe credencial, ENVIA de
//      verdade e registra o que a Meta respondeu.
//   3. Sem telefone ou sem credencial, registra `status: 'simulado'` — nunca
//      'enviado'. O histórico passa a distinguir "mandamos" de "só mostramos
//      o texto".
//   4. Se a Meta recusar (janela de 24h fechada, token inválido, número
//      errado), registra `status: 'falhou'` com o motivo e devolve o erro na
//      resposta, para a tela mostrar.
//
// A credencial é lida do SECRET do servidor primeiro: o token saiu do banco na
// migration 0038 e não deve voltar.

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
      const recipientContact = (body.recipient_contact || '').trim()
      const channel = body.channel || 'whatsapp'

      if (!teamId || !triggerKey) {
        return e.badRequestError('team_id e trigger_key são obrigatórios')
      }

      // Confere que quem chama é membro do time.
      let ehMembro = false
      try {
        const vincs = $app.findRecordsByFilter('team_members', 'team = {:t}', '', 200, 0, {
          t: teamId,
        })
        for (let i = 0; i < vincs.length; i++) {
          if (vincs[i].getString('user') === e.auth.id) {
            ehMembro = true
            break
          }
        }
      } catch (_) {}
      if (!ehMembro) {
        return e.forbiddenError('Você não é membro desta escola')
      }

      // ---------------------------------------------------------------
      // 1. Texto da prévia, com os mesmos marcadores da automação real
      // ---------------------------------------------------------------
      let previewText = `Mensagem automática de teste para o gatilho ${triggerKey}`
      let configEncontrada = false
      try {
        const configs = $app.findRecordsByFilter(
          'automations_config',
          'team = {:t} && trigger_key = {:k}',
          '',
          1,
          0,
          { t: teamId, k: triggerKey },
        )
        if (configs.length > 0) {
          configEncontrada = true
          const cfg = configs[0]
          previewText =
            channel === 'email'
              ? cfg.getString('template_email_body') || cfg.getString('template_whatsapp')
              : cfg.getString('template_whatsapp')
          if (!previewText) {
            previewText = `Automação "${triggerKey}" sem texto configurado`
          }
        }
      } catch (_) {}

      // Dados reais quando veio um negócio, em vez de "Pedro" fixo.
      let nomeCrianca = 'Pedro'
      let dataVisita = '25/10/2025'
      let horarioVisita = '14:30'
      let nomeFamilia = recipientName
      let docsPendentes = 'Histórico Escolar e Foto 3x4'

      if (dealId) {
        try {
          const deal = $app.findRecordById('deals', dealId)
          if (deal.getString('child_name')) nomeCrianca = deal.getString('child_name')
          if (deal.getString('title')) nomeFamilia = deal.getString('title')
          const visita = deal.getString('visit_date')
          if (visita) {
            const d = new Date(String(visita).replace(' ', 'T'))
            if (!isNaN(d.getTime())) {
              const pad = (n) => (n < 10 ? '0' + n : String(n))
              dataVisita =
                pad(d.getUTCDate()) + '/' + pad(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear()
            }
          }
        } catch (_) {}
      }

      previewText = previewText
        .replace(/{{familia}}/g, nomeFamilia)
        .replace(/{{nome_crianca}}/g, nomeCrianca)
        .replace(/{{data_visita}}/g, dataVisita)
        .replace(/{{horario_visita}}/g, horarioVisita)
        .replace(/{{familia_indicada}}/g, 'Família Oliveira')
        .replace(/{{documentos_pendentes}}/g, docsPendentes)

      // ---------------------------------------------------------------
      // 2. Envio real (só quando dá para enviar de verdade)
      // ---------------------------------------------------------------
      let status = 'simulado'
      let statusDetalhe = ''
      let enviado = false

      const temTelefone = Boolean(recipientContact.replace(/\D/g, ''))
      const canalWhats = channel === 'whatsapp'

      // PAUSA GLOBAL DE AUTOMAÇÕES (0073): mesmo sendo disparo manual do botão
      // "Testar", com automations_enabled=false NADA sai pela Meta — o teste
      // fica `status: 'simulado'` com o motivo registrado. Fail-closed: time
      // inexistente/flag não carregada também não envia.
      let automacoesLigadas = false
      try {
        automacoesLigadas =
          $app.findRecordById('teams', teamId).getBool('automations_enabled') === true
      } catch (_) {
        automacoesLigadas = false
      }
      if (!automacoesLigadas) {
        status = 'simulado'
        statusDetalhe =
          'Automações suspensas (automations_enabled=false): nenhuma mensagem foi enviada à Meta.'
        console.log(
          'automations_test_trigger: teste em modo simulado — automations_enabled=false no time ' +
            teamId,
        )
      } else if (canalWhats && temTelefone) {
        let token = ''
        let phoneNumberId = ''
        try {
          token = ($secrets.get('WHATSAPP_TOKEN') || '').trim()
          phoneNumberId = ($secrets.get('WHATSAPP_PHONE_NUMBER_ID') || '').trim()
        } catch (_) {}
        if (!token) token = ($os.getenv('WHATSAPP_TOKEN') || '').trim()
        if (!phoneNumberId) phoneNumberId = ($os.getenv('WHATSAPP_PHONE_NUMBER_ID') || '').trim()

        if (!token || !phoneNumberId) {
          status = 'simulado'
          statusDetalhe =
            'Sem credencial da Meta no servidor (WHATSAPP_TOKEN / WHATSAPP_PHONE_NUMBER_ID): nenhuma mensagem foi enviada.'
        } else {
          let digits = recipientContact.replace(/\D/g, '')
          if (digits.length === 10 || digits.length === 11) digits = '55' + digits
          else if (digits.indexOf('0') === 0) digits = '55' + digits.replace(/^0+/, '')

          try {
            const res = $http.send({
              url: 'https://graph.facebook.com/v21.0/' + phoneNumberId + '/messages',
              method: 'POST',
              headers: {
                Authorization: 'Bearer ' + token,
                'Content-Type': 'application/json',
                Accept: 'application/json',
              },
              body: JSON.stringify({
                messaging_product: 'whatsapp',
                recipient_type: 'individual',
                to: digits,
                type: 'text',
                text: { preview_url: false, body: previewText },
              }),
              timeout: 20,
            })

            const rj = res.json || {}
            if (res.statusCode >= 200 && res.statusCode < 300) {
              status = 'enviado'
              enviado = true
            } else {
              status = 'falhou'
              const errMeta = rj.error || {}
              statusDetalhe =
                (errMeta.message || 'A Meta recusou o envio') +
                (errMeta.code ? ' (código ' + errMeta.code + ')' : '')
            }
          } catch (errHttp) {
            status = 'falhou'
            statusDetalhe = 'Falha de rede ao chamar a Meta: ' + errHttp.message
          }
        }
      } else if (!canalWhats) {
        status = 'simulado'
        statusDetalhe =
          'Canal de e-mail: o teste mostra o texto renderizado e não envia e-mail. Nenhuma mensagem saiu.'
      } else {
        status = 'simulado'
        statusDetalhe =
          'Sem telefone informado: o teste apenas renderizou o texto. Nenhuma mensagem saiu.'
      }

      // ---------------------------------------------------------------
      // 3. Log honesto
      // ---------------------------------------------------------------
      let logId = null
      try {
        const logCol = $app.findCollectionByNameOrId('automations_log')
        const logRec = new Record(logCol)
        logRec.set('team', teamId)
        if (dealId) logRec.set('deal', dealId)
        logRec.set('trigger_key', triggerKey)
        logRec.set('recipient_name', recipientName)
        logRec.set('recipient_contact', recipientContact)
        logRec.set('channel', canalWhats ? 'whatsapp' : 'email')
        logRec.set('status', status)
        logRec.set('message_preview', previewText)
        if (statusDetalhe) logRec.set('error_details', statusDetalhe)
        // `sent_at` só quando a Meta aceitou. Gravar data no simulado faria o
        // histórico parecer entrega concluída — era esse o defeito original.
        if (enviado) logRec.set('sent_at', new Date().toISOString())
        $app.save(logRec)
        logId = logRec.id
      } catch (errLog) {
        console.log('test-trigger: falha ao gravar log:', errLog.message)
      }

      return e.json(200, {
        success: status !== 'falhou',
        log_id: logId,
        preview: previewText,
        status: status,
        enviado: enviado,
        detalhe: statusDetalhe,
        config_encontrada: configEncontrada,
        sent_at: enviado ? new Date().toISOString() : null,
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
