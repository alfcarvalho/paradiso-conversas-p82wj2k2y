// Cron de follow-up: a família é quem precisa receber a mensagem.
//
// O PROBLEMA (diagnóstico de 13/11, item C4)
//
// Este cron criava uma ATIVIDADE para o responsável e uma NOTIFICAÇÃO no app —
// e parava aí. Nenhuma mensagem saía para a família. O nome da automação é
// "follow-up", mas o que ela fazia era lembrar o vendedor de fazer o follow-up
// manualmente. Se ninguém abrisse o CRM, a família nunca era procurada.
//
// Havia ainda três defeitos menores que apareceram junto:
//
//   1. `if (!ownerId) continue` — negócio sem responsável era PULADO. Como
//      2.508 de 2.509 negócios não têm dono, o cron praticamente não rodava.
//      Agora, sem dono, a atividade vai para a fila da secretaria.
//   2. `last_activity_at < cutoff` — negócio que NUNCA teve atividade tem o
//      campo vazio, e comparação com vazio não é verdadeira em SQL. Ou seja:
//      justamente o lead mais esquecido (nunca tocado) era o único que o cron
//      ignorava. Agora conta `created` nesse caso.
//   3. O texto da mensagem era fixo: não usava o template configurado em
//      `automations_config` e não preenchia os marcadores ({{familia}} etc).
//
// DECISÃO DE SEGURANÇA: o cron NÃO manda mensagem para quem já recebeu uma
// neste ciclo. O campo `followup_sent_at` no negócio marca isso e evita
// mandar a mesma coisa todo dia para a mesma família.

cronAdd('automation_followups', '0 * * * *', () => {
  try {
    const teams = $app.findRecordsByFilter('teams', 'automations_enabled = true', '', 50, 0)
    const now = new Date()

    // Rastro de execução.
    //
    // O cron quebrou duas vezes (filtro inválido) e a única forma de saber foi
    // abrir o log horas depois — o serviço reportava "ok" enquanto não fazia
    // nada. Estas linhas dão a prova de que ele rodou, achou candidatos e se
    // enviou ou não. Log curto: o painel de logs tem limite de tamanho.
    let totalParados = 0
    let totalEnviados = 0
    let totalSemTelefone = 0
    let totalErroFiltro = 0
    // Quantos foram ignorados por serem teste ou base histórica (ver FREIO 0).
    let totalPuladosPorOrigem = 0

    // Credenciais da Meta lidas uma vez por execução.
    let wppToken = ''
    let wppPhoneId = ''
    try {
      wppToken = ($secrets.get('WHATSAPP_TOKEN') || '').trim()
      wppPhoneId = ($secrets.get('WHATSAPP_PHONE_NUMBER_ID') || '').trim()
    } catch (_) {}
    if (!wppToken) wppToken = ($os.getenv('WHATSAPP_TOKEN') || '').trim()
    if (!wppPhoneId) wppPhoneId = ($os.getenv('WHATSAPP_PHONE_NUMBER_ID') || '').trim()

    const normalizarTel = (raw) => {
      let d = (raw || '').replace(/\D/g, '')
      if (!d) return ''
      if (d.length === 10 || d.length === 11) d = '55' + d
      else if (d.charAt(0) === '0') d = '55' + d.replace(/^0+/, '')
      return d
    }

    const preencher = (texto, deal) => {
      const titulo = deal.getString('title') || 'família'
      const nomeFamilia = titulo.indexOf('Família') === 0 ? titulo : titulo
      const crianca = deal.getString('child_name') || ''
      const visita = deal.getString('visit_date') || ''
      let dataVisita = ''
      if (visita) {
        const d = new Date(String(visita).replace(' ', 'T'))
        if (!isNaN(d.getTime())) {
          const pad = (n) => (n < 10 ? '0' + n : String(n))
          dataVisita =
            pad(d.getUTCDate()) + '/' + pad(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear()
        }
      }
      return (texto || '')
        .replace(/{{familia}}/g, nomeFamilia)
        .replace(/{{nome_crianca}}/g, crianca)
        .replace(/{{data_visita}}/g, dataVisita)
        .replace(/{{horario_visita}}/g, '')
        .replace(/{{familia_indicada}}/g, '')
        .replace(/{{documentos_pendentes}}/g, '')
    }

    for (let i = 0; i < teams.length; i++) {
      const team = teams[i]

      // Template de follow-up configurado pela escola (pode não existir).
      let templateTexto = ''
      try {
        const cfgs = $app.findRecordsByFilter(
          'automations_config',
          'team = {:t} && trigger_key = "post_visit" && enabled = true',
          '',
          1,
          0,
          { t: team.id },
        )
        if (cfgs.length > 0) {
          templateTexto = (cfgs[0].getString('template_whatsapp') || '').trim()
        }
      } catch (_) {}

      // Freio de mão: o envio para a família nasce DESLIGADO.
      //
      // Sem isso, a primeira execução depois do deploy mandaria mensagem para
      // centenas de famílias de uma vez, gastando crédito da Meta e alcançando
      // gente que nunca pediu contato. A escola liga quando decidir.
      const envioLigado = Boolean(team.getBool('followup_auto_send'))
      const teto = team.getInt('followup_auto_limit') || 20
      let enviadosNestaExecucao = 0

      // Fila da secretaria: usada quando o negócio não tem responsável.
      let filaSecretaria = []
      try {
        const vinculos = $app.findRecordsByFilter('team_members', 'team = {:t}', '', 200, 0, {
          t: team.id,
        })
        for (let v = 0; v < vinculos.length; v++) {
          const statusV = vinculos[v].getString('status')
          if (statusV && statusV !== 'active') continue
          const papel = vinculos[v].getString('role')
          if (papel === 'admin' || papel === 'secretaria') {
            const uid = vinculos[v].getString('user')
            if (uid) filaSecretaria.push(uid)
          }
        }
      } catch (_) {}

      const stages = $app.findRecordsByFilter(
        'pipeline_stages',
        `team = '${team.id}' && is_closed = false && follow_up_after_days > 0`,
        '',
        50,
        0,
      )

      for (let s = 0; s < stages.length; s++) {
        const stage = stages[s]
        const days = stage.getInt('follow_up_after_days')
        if (days <= 0) continue

        const cutoff = new Date(now.getTime() - days * 24 * 60 * 60 * 1000)
        const cutoffIso = cutoff.toISOString().replace('T', ' ').substring(0, 19) + 'Z'

        // Comparação SIMPLES, a que já funcionava em produção.
        //
        // DUAS ARMADILHAS que já quebraram este cron:
        //   1. `is_closed` não existe em `deals` — ele mora na etapa.
        //   2. Condição de campo vazio no filtro derrubou o cron com
        //      "invalid filter expression" às 13:00, silenciosamente.
        // Por isso o negócio nunca tocado ganhou `last_activity_at` igual à
        // data de criação (migration 0046), e aqui não sobra condição exótica.
        //
        // Etapa final já foi excluída acima (`is_closed = false` em
        // pipeline_stages), então todo negócio aqui está em andamento.
        let deals = []
        try {
          deals = $app.findRecordsByFilter(
            'deals',
            `team = '${team.id}' && stage = '${stage.id}' && last_activity_at < '${cutoffIso}'`,
            '',
            100,
            0,
          )
        } catch (errFiltro) {
          // Filtro inválido NÃO pode derrubar o cron inteiro: antes uma etapa
          // com problema impedia o trabalho de todas as outras.
          totalErroFiltro++
          console.log(
            'cron follow-up: filtro falhou na etapa ' +
              stage.getString('name') +
              ' — ' +
              errFiltro.message,
          )
          continue
        }
        totalParados += deals.length

        for (let d = 0; d < deals.length; d++) {
          const deal = deals[d]
          const ownerId = deal.getString('owner')

          // Já recebeu follow-up neste ciclo? Não repete.
          const enviadoEm = deal.getString('followup_sent_at')
          if (enviadoEm) continue

          // --- 1. Atividade para quem vai agir -------------------------
          const jaTemAtividade = $app.findRecordsByFilter(
            'activities',
            `deal = '${deal.id}' && completed = false && type = 'follow-up'`,
            '',
            1,
            0,
          )

          if (jaTemAtividade.length === 0) {
            try {
              const actCol = $app.findCollectionByNameOrId('activities')
              const act = new Record(actCol)
              act.set('deal', deal.id)
              act.set('type', 'follow-up')
              act.set(
                'title',
                '[Automático] Follow-up necessário (' + days + ' dias sem atividade)',
              )
              act.set('due_at', now.toISOString().replace('T', ' ').substring(0, 19) + 'Z')
              act.set('completed', false)
              if (ownerId) act.set('created_by', ownerId)
              $app.save(act)
            } catch (errAct) {
              console.log('cron follow-up: falha ao criar atividade: ' + errAct.message)
            }
          }

          // --- 2. Notificação para a equipe ----------------------------
          const destinatarios = ownerId ? [ownerId] : filaSecretaria
          for (let n = 0; n < destinatarios.length; n++) {
            try {
              const notifCol = $app.findCollectionByNameOrId('notifications')
              const notif = new Record(notifCol)
              notif.set('user', destinatarios[n])
              notif.set('title', 'Follow-up automático')
              notif.set(
                'message',
                'O negócio "' +
                  deal.getString('title') +
                  '" está há ' +
                  days +
                  ' dias sem atividade. ' +
                  (envioLigado
                    ? 'A mensagem automática foi enviada para a família.'
                    : 'O envio automático está DESLIGADO: procure a família manualmente.'),
              )
              notif.set('link', '/pipeline?deal=' + deal.id)
              notif.set('read', false)
              $app.save(notif)
            } catch (errNotif) {
              console.log('cron follow-up: falha ao notificar: ' + errNotif.message)
            }
          }

          // --- 3. A MENSAGEM PARA A FAMÍLIA (isto não existia) ---------
          //
          // FREIO 0 — QUEM NÃO PODE RECEBER MENSAGEM.
          //
          // ACONTECEU (14/11/2026, 14h): a primeira execução com o envio
          // ligado mandou 20 mensagens — 15 para registros [TESTE] e 5 para
          // contatos da base histórica do RD Station ("Família Um", "Família
          // Alves"…), que são recontato importado, não lead novo. O cron
          // filtrava por ETAPA e por TEMPO, e nunca olhou para a NATUREZA do
          // registro. Numa base de 3.546 importados, isso viraria 3.546
          // mensagens para gente que não pediu contato — gasto na Meta e
          // risco de denúncia de spam no número da escola.
          //
          // Duas travas:
          //   1. nome com [TESTE] / [DEMO] / "Teste" no começo;
          //   2. rastro de importação histórica nas observações.
          const tituloDeal = (deal.getString('title') || '').trim()
          const obsDeal = (deal.getString('notes') || '').toLowerCase()
          const ehTeste = /^\[(teste|demo)\]/i.test(tituloDeal) || /^teste\b/i.test(tituloDeal)
          const ehBaseHistorica =
            obsDeal.indexOf('base histórica') !== -1 ||
            obsDeal.indexOf('base historica') !== -1 ||
            obsDeal.indexOf('não é lead novo') !== -1 ||
            obsDeal.indexOf('nao e lead novo') !== -1 ||
            obsDeal.indexOf('recontato') !== -1
          if (ehTeste || ehBaseHistorica) {
            totalPuladosPorOrigem++
            continue
          }

          // FREIO 1 — interruptor: sem `followup_auto_send` ligado, não sai
          // nada para o WhatsApp da família. Atividade e aviso para a equipe
          // continuam, que é o comportamento seguro.
          if (!envioLigado) continue

          // FREIO 2 — teto por execução: mesmo ligado, no máximo `teto`
          // mensagens por hora. Sem isso, a primeira execução mandaria
          // mensagem para todas as etapas de uma vez — centenas de famílias,
          // cada uma paga na Meta, várias que nunca pediram contato.
          if (enviadosNestaExecucao >= teto) {
            console.log(
              'cron follow-up: teto de ' +
                teto +
                ' envios/hora atingido — o restante fica para a próxima execução',
            )
            continue
          }

          const telefone = normalizarTel(deal.getString('contact_phone'))
          if (!telefone) {
            totalSemTelefone++
            continue
          }
          if (!wppToken || !wppPhoneId) {
            console.log('cron follow-up: sem credencial da Meta — família não avisada')
            continue
          }

          let texto = templateTexto
          if (!texto) {
            texto =
              'Oi! Aqui é a secretaria da escola. Passando para saber se ficou alguma dúvida ' +
              'e se podemos ajudar com a matrícula. Se preferir, é só responder por aqui.'
          }
          texto = preencher(texto, deal)

          let sucesso = false
          let motivo = ''
          try {
            const res = $http.send({
              url: 'https://graph.facebook.com/v21.0/' + wppPhoneId + '/messages',
              method: 'POST',
              headers: {
                Authorization: 'Bearer ' + wppToken,
                'Content-Type': 'application/json',
                Accept: 'application/json',
              },
              body: JSON.stringify({
                messaging_product: 'whatsapp',
                recipient_type: 'individual',
                to: telefone,
                type: 'text',
                text: { preview_url: false, body: texto },
              }),
              timeout: 20,
            })
            sucesso = res.statusCode >= 200 && res.statusCode < 300
            if (!sucesso) {
              const rj = res.json || {}
              motivo = (rj.error && rj.error.message) || 'HTTP ' + res.statusCode
            }
          } catch (errSend) {
            motivo = errSend.message
          }

          // Registro honesto no log de automação.
          try {
            const logCol = $app.findCollectionByNameOrId('automations_log')
            const log = new Record(logCol)
            log.set('team', team.id)
            log.set('deal', deal.id)
            log.set('trigger_key', 'post_visit')
            log.set('recipient_name', deal.getString('title'))
            log.set('recipient_contact', telefone)
            log.set('channel', 'whatsapp')
            log.set('status', sucesso ? 'enviado' : 'falhou')
            log.set('message_preview', texto)
            if (sucesso) log.set('sent_at', new Date().toISOString())
            if (!sucesso && motivo) log.set('error_details', motivo)
            $app.save(log)
          } catch (_) {}

          if (sucesso) {
            enviadosNestaExecucao++
            totalEnviados++
            try {
              deal.set('followup_sent_at', new Date().toISOString())
              deal.set(
                'last_activity_at',
                new Date().toISOString().replace('T', ' ').substring(0, 19) + 'Z',
              )
              $app.save(deal)
            } catch (_) {}

            // Registra na conversa do WhatsApp, para a secretaria ver o que
            // foi enviado automaticamente.
            try {
              const chave = telefone.length > 9 ? telefone.slice(-9) : telefone
              const convs = $app.findRecordsByFilter(
                'whatsapp_conversations',
                'team = {:t}',
                '-created',
                300,
                0,
                { t: team.id },
              )
              for (let c = 0; c < convs.length; c++) {
                const tel = (convs[c].getString('phone_number') || '').replace(/\D/g, '')
                const chaveTel = tel.length > 9 ? tel.slice(-9) : tel
                if (chaveTel && chaveTel === chave) {
                  let hist = []
                  try {
                    const raw = convs[c].get('messages_history')
                    if (raw)
                      hist =
                        typeof raw === 'string' ? JSON.parse(raw) : JSON.parse(JSON.stringify(raw))
                  } catch (_) {
                    hist = []
                  }
                  if (!Array.isArray(hist)) hist = []
                  hist.push({
                    sender: 'bot',
                    text: texto,
                    timestamp: new Date().toISOString(),
                  })
                  if (hist.length > 60) hist = hist.slice(hist.length - 60)
                  convs[c].set('last_message', texto)
                  convs[c].set('last_message_at', new Date().toISOString())
                  convs[c].set('message_count', hist.length)
                  convs[c].set('messages_history', JSON.stringify(hist))
                  $app.save(convs[c])
                  break
                }
              }
            } catch (errConv) {
              console.log('cron follow-up: falha ao registrar na conversa: ' + errConv.message)
            }
          } else {
            console.log('cron follow-up: envio falhou para ' + telefone + ' (' + motivo + ')')
          }
        }
      }
    }
    console.log(
      'cron follow-up: ' +
        totalParados +
        ' negócio(s) parados, ' +
        totalEnviados +
        ' mensagem(ns) enviada(s), ' +
        totalSemTelefone +
        ' sem telefone, ' +
        totalPuladosPorOrigem +
        ' ignorado(s) por serem teste ou base histórica' +
        (totalErroFiltro > 0 ? ', ' + totalErroFiltro + ' etapa(s) com filtro inválido' : ''),
    )
  } catch (err) {
    console.error('Error in automation_followups cron:', err)
  }
})
