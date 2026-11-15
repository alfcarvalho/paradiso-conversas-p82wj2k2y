// PREVIEW DO BOT — testa a resposta sem enviar nada para a família.
//
// POR QUE EXISTE
//
// Em 14/11/2026 o bot respondeu a uma família: "Quinta-feira às 14h está
// disponível. Posso confirmar sua visita para esse horário?". Era invenção — o
// bot não consulta agenda — e tomava para si a confirmação, que é da
// secretaria. A família podia aparecer na escola num horário sem vaga.
//
// Testar isso exigia mandar mensagem de verdade para um WhatsApp, porque o
// motor do bot só respondia pelo caminho do webhook. Teste que envia mensagem
// é teste que incomoda família e gasta crédito — então ninguém testava, e o
// defeito ficou.
//
// Esta rota roda o MESMO motor com `send: false`: monta a resposta inteira,
// aplica as travas e devolve o texto para quem está logado. Nada é enviado,
// nenhum lead é criado e nenhuma conversa é alterada.
//
// POST /backend/v1/whatsapp/bot-preview
// Body: { team_id, message, nome? }
// Somente admin/secretaria/coordenação da escola.

routerAdd(
  'POST',
  '/backend/v1/whatsapp/bot-preview',
  (e) => {
    try {
      const body = e.requestInfo().body || {}
      const teamId = (body.team_id || '').trim()
      const mensagem = (body.message || '').trim()
      const nome = (body.nome || 'Família Teste').trim()

      if (!teamId) return e.badRequestError('team_id é obrigatório')
      if (!mensagem) return e.badRequestError('message é obrigatório')

      // Só quem atende/pode decidir testa o bot.
      let autorizado = false
      try {
        const vincs = $app.findRecordsByFilter('team_members', 'team = {:t}', '', 200, 0, {
          t: teamId,
        })
        for (let i = 0; i < vincs.length; i++) {
          if (vincs[i].getString('user') === e.auth.id) {
            const papel = vincs[i].getString('role')
            if (papel === 'admin' || papel === 'secretaria' || papel === 'coordenacao') {
              autorizado = true
            }
            break
          }
        }
      } catch (_) {}
      if (!autorizado) {
        return e.forbiddenError('Apenas direção, secretaria ou coordenação podem testar o bot')
      }

      const internalKey = ($secrets.get('BOT_INTERNAL_KEY') || '').trim()
      if (!internalKey) {
        return e.json(500, {
          success: false,
          error: 'BOT_INTERNAL_KEY não configurada no servidor.',
        })
      }

      // Telefone FIXO de preview. Nunca é de uma família: o corpo termina em
      // zeros, que não formam número válido — nem se alguém esquecer o
      // send:false sai mensagem para alguém.
      //
      // O DDD é parametrizável (`ddd`, 2 dígitos) porque o bot responde
      // diferente para família de fora do DF. Sem isso não dá para testar a
      // regra de localização: o padrão "5561..." caía justamente no DDD 61 e
      // o teste passava sem exercitar o caso.
      const dddPedido = ('' + (body.ddd || '')).replace(/\D/g, '')
      const dddPreview = dddPedido.length === 2 ? dddPedido : '61'
      const telefonePreview = '55' + dddPreview + '000000000'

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
          phone_number: telefonePreview,
          message: mensagem,
          family_name: nome,
          send: false,
          internal_key: internalKey,
          preview: true,
        }),
        timeout: 60,
      })

      const rj = res.json || {}

      if (res.statusCode >= 400) {
        return e.json(502, {
          success: false,
          error: 'O motor do bot recusou o preview.',
          status: res.statusCode,
          detalhe: rj.error || rj.message || '',
        })
      }

      return e.json(200, {
        success: true,
        enviado: false,
        pergunta: mensagem,
        resposta: rj.reply || rj.message || '(o bot não respondeu)',
        etapa_jornada: rj.journey_stage || rj.etapa || null,
        handoff: rj.handoff === true,
        observacao: 'Nada foi enviado e nenhum lead foi criado: é só simulação.',
      })
    } catch (err) {
      console.log('bot-preview: ' + err.message)
      return e.json(500, { success: false, error: err.message })
    }
  },
  $apis.requireAuth(),
)
