// SIMULADOR DO LEAD NOVO — testa o caminho completo do webhook SEM enviar
// mensagem e SEM deixar lixo, e apaga tudo o que criou no fim.
//
// POR QUE EXISTE
//
// Em 14/11/2026 um lead real chegou (Família Antônio, 20:26). O bot respondeu
// bem, com o link da agenda — mas NINGUÉM da escola foi avisado. O único aviso
// do sistema era o de "precisa de humano", então um lead bem atendido pelo bot
// (o caso bom) passava despercebido. A impressão na direção foi a pior
// possível: "não estamos recebendo lead nenhum", com lead chegando.
//
// Testar esse caminho exigia mandar mensagem para um número real, porque o
// motor do bot só rodava pelo webhook. Este atalho resolve: roda o motor do
// jeito que o webhook roda, confere o aviso, e desfaz tudo.
//
// POST /backend/v1/whatsapp/lead-simulado
// Body: { team_id, message?, nome? }
// Somente direção/secretaria. NÃO envia WhatsApp (send:false) e APAGA o lead,
// a conversa e o aviso que criou antes de responder.

routerAdd(
  'POST',
  '/backend/v1/whatsapp/lead-simulado',
  (e) => {
    let convId = ''
    let dealId = ''
    const notificacoesCriadas = []
    try {
      const body = e.requestInfo().body || {}
      const teamId = (body.team_id || '').trim()
      const mensagem = (body.message || 'Olá! Quero conhecer a escola.').trim()
      const nome = (body.nome || 'Família Teste Interno').trim()
      if (!teamId) return e.badRequestError('team_id é obrigatório')

      let autorizado = false
      try {
        const vincs = $app.findRecordsByFilter('team_members', 'team = {:t}', '', 200, 0, {
          t: teamId,
        })
        for (let i = 0; i < vincs.length; i++) {
          if (vincs[i].getString('user') === e.auth.id) {
            const papel = vincs[i].getString('role')
            if (papel === 'admin' || papel === 'secretaria') autorizado = true
            break
          }
        }
      } catch (_) {}
      if (!autorizado) return e.forbiddenError('Apenas direção ou secretaria')

      const internalKey = ($secrets.get('BOT_INTERNAL_KEY') || '').trim()
      if (!internalKey) {
        return e.json(500, { success: false, error: 'BOT_INTERNAL_KEY ausente no servidor.' })
      }

      // Marca de tempo para achar e apagar exatamente o que ESTA chamada criou.
      const marca = 'SIMULACAO-INTERNA-' + Date.now()
      const telefone = '5561' + String(Date.now()).slice(-8)
      const nomeFinal = nome + ' [' + marca + ']'

      const res = $http.send({
        url:
          ($os.getenv('PB_INSTANCE_URL') || $os.getenv('SITE_URL') || '') +
          '/backend/v1/whatsapp/simulate-incoming',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-internal-key': internalKey,
        },
        body: JSON.stringify({
          team_id: teamId,
          phone_number: telefone,
          message: mensagem,
          family_name: nomeFinal,
          send: false,
          internal_key: internalKey,
        }),
        timeout: 90,
      })

      const rj = res.json || {}
      if (res.statusCode >= 400) {
        return e.json(502, {
          success: false,
          error: 'O motor do bot recusou a simulação.',
          status: res.statusCode,
          detalhe: rj.error || rj.message || '',
        })
      }

      // O que o webhook/motor criou
      try {
        const convs = $app.findRecordsByFilter(
          'whatsapp_conversations',
          'team = {:t}',
          '-created',
          40,
          0,
          { t: teamId },
        )
        for (let i = 0; i < convs.length; i++) {
          const tel = (convs[i].getString('phone_number') || '').replace(/\D/g, '')
          if (tel && tel.indexOf(telefone) !== -1) {
            convId = convs[i].id
            break
          }
        }
      } catch (_) {}

      try {
        const ds = $app.findRecordsByFilter('deals', 'team = {:t}', '-created', 40, 0, {
          t: teamId,
        })
        for (let i = 0; i < ds.length; i++) {
          const tel = (ds[i].getString('contact_phone') || '').replace(/\D/g, '')
          const tit = ds[i].getString('title') || ''
          if ((tel && tel.indexOf(telefone) !== -1) || tit.indexOf(marca) !== -1) {
            dealId = ds[i].id
            break
          }
        }
      } catch (_) {}

      try {
        const notifs = $app.findRecordsByFilter(
          'notifications',
          'title ~ "Lead novo"',
          '-created',
          30,
          0,
        )
        for (let i = 0; i < notifs.length; i++) {
          // as desta simulação falam do nome que acabamos de usar
          const msg = notifs[i].getString('message') || ''
          const tit = notifs[i].getString('title') || ''
          if (tit.indexOf(nome) !== -1 || msg.indexOf(mensagem.substring(0, 40)) !== -1) {
            notificacoesCriadas.push(notifs[i].id)
          }
        }
      } catch (_) {}

      const achouAviso = notificacoesCriadas.length > 0

      // ------------------------------------------------ desfaz a simulação
      let apagados = []
      for (let i = 0; i < notificacoesCriadas.length; i++) {
        try {
          $app.delete($app.findRecordById('notifications', notificacoesCriadas[i]))
          apagados.push('aviso')
        } catch (_) {}
      }
      if (dealId) {
        try {
          $app.delete($app.findRecordById('deals', dealId))
          apagados.push('lead')
        } catch (_) {}
      }
      if (convId) {
        try {
          $app.delete($app.findRecordById('whatsapp_conversations', convId))
          apagados.push('conversa')
        } catch (_) {}
      }

      return e.json(200, {
        success: true,
        enviado_whatsapp: false,
        resposta_do_bot: rj.reply || rj.message || '(sem resposta)',
        lead_criado: Boolean(dealId),
        conversa_criada: Boolean(convId),
        equipe_avisada: achouAviso,
        avisos: notificacoesCriadas.length,
        limpeza: apagados,
        observacao:
          'Simulação do caminho do webhook. Nada foi enviado ao WhatsApp e tudo o que foi criado já foi apagado.',
      })
    } catch (err) {
      // Se algo falhar no meio, tenta limpar mesmo assim.
      try {
        if (dealId) $app.delete($app.findRecordById('deals', dealId))
      } catch (_) {}
      try {
        if (convId) $app.delete($app.findRecordById('whatsapp_conversations', convId))
      } catch (_) {}
      console.log('lead-simulado: ' + err.message)
      return e.json(500, { success: false, error: err.message })
    }
  },
  $apis.requireAuth(),
)
