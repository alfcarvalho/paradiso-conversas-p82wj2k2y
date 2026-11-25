// Conserta o disparo em loop da automação pós-visita ("monte de tique").
//
// RELATO (16/11/2026): cada conversa no /whatsapp com dezenas de bolhas
// idênticas (message_count chegou a 60), a última sempre a mesma mensagem de
// saída da secretaria. No automations_log, às 15:00 UTC de 16/11, o gatilho
// post_visit disparou para ~10 famílias de uma vez — todas já avisadas antes
// (14/11 14:00), e a mensagem do cron ficava no HISTÓRICO DA CONVERSA mesmo
// sem deal associado (ex.: Família Fernandes, conversa de 27/08, deal sem
// data de visita).
//
// CAUSA (comprovada nos dados): o cron de follow-up marcava
// `deals.followup_sent_at` mas NUNCA checava esse campo antes de enviar, e
// não há data de visita no deal → a cada hora ele reenviava a mesma mensagem
// para todos os negócios parados, e a gravação na conversa empilhava bolhas.
// A guarda `followup_sent_at` já existia no diagnóstico
// (automations_followup_check.js) mas faltava no cron.
//
// CORREÇÃO NESTE ARQUIVO (mesmo arquivo dos crons, cron_automations.js):
//   1. post_visit (cron automation_followups): guarda ANTES de qualquer efeito
//      — pula deal com `followup_sent_at` preenchido ou `post_visit_status`
//      diferente de vazio/'pendente'. Após envio bem-sucedido grava
//      `post_visit_sent_at` + `post_visit_status = 'enviado'` (os dois
//      marcadores já existem no schema desde a migration 0004).
//   2. Reengajamento e encerramento por 24h de silêncio NÃO MUDAM: já são
//      idempotentes (`reengagement_sent_at` na conversa, 1x por conversa).
//   3. A limpeza das bolhas duplicadas (mesmo texto repetido) e o recálculo de
//      message_count ficam na migration 0054.

cronAdd('automation_followups', '0 * * * *', () => {
  try {
    // LEITURA TOLERANTE DO HISTÓRICO (18/11/2026)
    //
    // O campo json `messages_history` chega ao hook como BYTES (lista de
    // números). `JSON.parse(JSON.stringify(raw))` com bytes devolve o próprio
    // array de números — empurrar mensagem nisso e gravar de volta achatava o
    // histórico verdadeiro em bytes e empilhava bolhas repetidas (Família Voar,
    // Kênia, Souto e Sebastiana, message_count travado em 60).
    // (Dentro do callback: o JSVM do PocketBase não expõe declarações
    // top-level aos callbacks de cron.)
    const decodificarBytesCron = (h) => {
      let s = ''
      for (let i = 0; i < h.length; i++) {
        const b = h[i]
        if (b < 0x80) s += String.fromCharCode(b)
        else if (b >= 0xc0 && b < 0xe0 && i + 1 < h.length) {
          s += String.fromCharCode(((b & 0x1f) << 6) | (h[i + 1] & 0x3f))
          i += 1
        } else if (b >= 0xe0 && b < 0xf0 && i + 2 < h.length) {
          s += String.fromCharCode(
            ((b & 0x0f) << 12) | ((h[i + 1] & 0x3f) << 6) | (h[i + 2] & 0x3f),
          )
          i += 2
        } else if (b >= 0xf0 && i + 3 < h.length) {
          const cp =
            ((b & 0x07) << 18) |
            ((h[i + 1] & 0x3f) << 12) |
            ((h[i + 2] & 0x3f) << 6) |
            (h[i + 3] & 0x3f)
          const c2 = cp - 0x10000
          s += String.fromCharCode(0xd800 + (c2 >> 10), 0xdc00 + (c2 & 0x3ff))
          i += 3
        } else i += 1
      }
      return s
    }
    const lerHistCron = (bruto) => {
      let valor = bruto
      for (let tent = 0; tent < 4; tent++) {
        if (typeof valor === 'string') {
          try {
            valor = JSON.parse(valor)
            continue
          } catch (_) {
            return []
          }
        }
        if (Array.isArray(valor)) {
          let soNumeros = valor.length > 0
          for (let i = 0; i < valor.length; i++) {
            if (typeof valor[i] !== 'number') {
              soNumeros = false
              break
            }
          }
          if (soNumeros) {
            try {
              valor = JSON.parse(decodificarBytesCron(valor))
              continue
            } catch (_) {
              return []
            }
          }
          return valor
        }
        return []
      }
      return []
    }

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
    // Quantos já haviam recebido a mensagem de pós-visita (guarda nova).
    let totalJaAvisados = 0

    // Credenciais da Meta lidas uma vez por execução.
    let wppToken = ''
    let wppPhoneId = ''
    try {
      wppToken = ($secrets.get('WHATSAPP_TOKEN') || '').trim()
      // Follow-up fala com FAMÍLIA: sai pelo CELULAR (61 9888-0026).
      // O fixo (61 3199-9680) fica reservado para campanha de fora.
      wppPhoneId =
        ($secrets.get('WHATSAPP_PHONE_NUMBER_ID_FAMILIA') || '').trim() ||
        ($secrets.get('WHATSAPP_PHONE_NUMBER_ID') || '').trim()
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

          // ============================================================
          // GUARDA DE IDEMPOTÊNCIA — ANTES de qualquer efeito.
          //
          // Era AQUI que faltava a trava: o cron gravava
          // `followup_sent_at` depois do envio, mas nunca LIA o campo antes
          // de mandar. A cada execução horária, todo negócio parado
          // recebia a MESMA mensagem de novo — as "dezenas de tiques"
          // idênticas no /whatsapp de 16/11. Dois marcadores, os dois já
          // existentes no schema desde a migration 0004:
          //   • followup_sent_at — gravado por este cron desde o começo;
          //   • post_visit_status ('pendente'|'enviado'|'respondido') e
          //     post_visit_sent_at — campos do fluxo de pós-visita.
          // O diagnóstico (automations_followup_check.js) JÁ checava
          // followup_sent_at; o cron não. Falha anterior não pode travar
          // para sempre: só marca quando a Meta ACEITA (sucesso), igual
          // ao que o reengajamento já fazia com reengagement_sent_at.
          // ============================================================
          const jaRecebeu = deal.getString('followup_sent_at')
          const statusPos = (deal.getString('post_visit_status') || '').trim()
          if (jaRecebeu || (statusPos && statusPos !== 'pendente')) {
            totalJaAvisados++
            continue
          }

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
          //
          // ENTULHO CORRIGIDO (18/11/2026).
          //
          // Este bloco criava uma notificação NOVA a cada execução do cron —
          // que roda de hora em hora — para CADA negócio parado, e para cada
          // membro da fila da secretaria. Nada deduplicava. Resultado medido
          // nesta data: **19.866 notificações "Follow-up automático"**, com
          // até três do MESMO negócio no mesmo segundo. Todas não lidas.
          //
          // O dano não era só visual: o sino baixava TUDO a cada 30 segundos
          // (getFullList pagina de 1000 em 1000 → 11 requisições), em toda aba
          // aberta. Isso saturado deixava a Central lenta e o envio de anexo
          // demorava atrás da fila.
          //
          // Duas travas agora:
          //   1. só avisa UMA vez por dia por negócio (o texto fala em "dias
          //      sem atividade"; repetir de hora em hora não informa nada);
          //   2. não cria se já existe aviso NÃO LIDO para o mesmo negócio.
          const destinatarios = ownerId ? [ownerId] : filaSecretaria
          const umDiaAtras =
            new Date(Date.now() - 24 * 60 * 60 * 1000)
              .toISOString()
              .replace('T', ' ')
              .substring(0, 19) + 'Z'
          for (let n = 0; n < destinatarios.length; n++) {
            try {
              // já avisado sobre este negócio, para esta pessoa?
              const jaAvisado = $app.findRecordsByFilter(
                'notifications',
                `user = '${destinatarios[n]}' && link = '/pipeline?deal=${deal.id}'`,
                '-created',
                1,
                0,
              )
              if (jaAvisado.length > 0) {
                // não lido → não repete de jeito nenhum.
                // lido → só volta a avisar depois de 24h.
                const anterior = jaAvisado[0]
                const quando = (anterior.getString('created') || '')
                  .replace('T', ' ')
                  .replace('Z', '')
                if (!anterior.getBool('read') || quando >= umDiaAtras.replace('Z', '')) {
                  // NÃO conta em totalJaAvisados: esse número é o de negócios
                  // que já receberam a MENSAGEM. Misturar os dois estragaria
                  // a leitura do log do cron.
                  continue
                }
              }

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
            // MARCA QUE JÁ ENVIOU — o marcador que faltava LER. Só grava
            // quando a Meta aceitou: falha de rede não pode custar o único
            // contato da família.
            try {
              deal.set('followup_sent_at', new Date().toISOString())
              deal.set('post_visit_sent_at', new Date().toISOString())
              deal.set('post_visit_status', 'enviado')
              deal.set(
                'last_activity_at',
                new Date().toISOString().replace('T', ' ').substring(0, 19) + 'Z',
              )
              $app.save(deal)
            } catch (errMarca) {
              // Sem a marca, a próxima hora reenvia — registrar o erro.
              console.log(
                'cron follow-up: FALHA AO MARCAR deal ' + deal.id + ': ' + errMarca.message,
              )
            }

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
                  // LEITURA TOLERANTE (corrigido 18/11/2026): o campo json chega
                  // como BYTES; `JSON.parse(JSON.stringify(raw))` devolvia o
                  // array de números e gravava de volta — era o que corrompia
                  // o histórico (Família Voar/Kênia/Souto/Sebastiana com 60).
                  let hist = []
                  try {
                    const raw = convs[c].get('messages_history')
                    if (raw) hist = lerHistCron(raw)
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
        totalJaAvisados +
        ' já avisado(s) — pulado(s), ' +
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

// ============================================================================
// Cron de retomada: conversa parada há 2 DIAS recebe UMA mensagem.
//
// PEDIDO DO ALFREDO (17/11/2026): "retoma conversas que ficaram sem resposta
// depois de 2 dias".
//
// Antes eram 4 horas, e a conversa era ENCERRADA com 24h de silêncio — ou seja,
// encerrava antes de dar tempo de retomar. Agora:
//   - retomada em 2 dias (48h) sem resposta da família;
//   - UMA retomada por conversa, marcada em `reengagement_sent_at`;
//   - encerramento por silêncio só DEPOIS da retomada, e também em 2 dias;
//   - a família responder limpa `reengagement_sent_at` (feito no motor do bot),
//     então o ciclo recomeça.
//
// A cadência do cron (15 min) continua: ele só verifica, não envia sempre.
// ============================================================================

cronAdd('automation_reengajamento', '*/15 * * * *', () => {
  try {
    const agora = Date.now()
    const DOIS_DIAS = 2 * 24 * 60 * 60 * 1000
    // Nota: declarada DENTRO do callback — o JSVM do PocketBase executa
    // callbacks em pool separado e não enxerga declarações top-level.
    const MENSAGEM_REENGAJAMENTO =
      'Oi! Passando para saber se ficou alguma dúvida sobre a escola. ' +
      'Se quiser, eu te ajudo a marcar uma visita — é o melhor jeito de conhecer 💛'

    // Times com envio automático ligado E automação geral ativa.
    //
    // PAUSA GLOBAL (migration 0073): o filtro antigo olhava só
    // followup_auto_send e IGNORAVA teams.automations_enabled — foi assim que
    // o cron enviou em massa em 21/11/2026 com a pausa ativa (conversas
    // fvzblc8xnnms94l, 4hjysj0ckz2o1ll, r6dk9e65r3xm2vg, bwi2ag6lirmu2pm).
    // Agora o time só entra na varredura com os DOIS interruptores ligados;
    // time sem flag explícita (= false/vazia) NÃO envia nada. O filtro é
    // fail-closed: se falhar, nenhum time é carregado e o cron não envia.
    let teams = []
    try {
      teams = $app.findRecordsByFilter(
        'teams',
        'followup_auto_send = true && automations_enabled = true',
        '',
        50,
        0,
      )
    } catch (errTeams) {
      console.log('cron reengajamento: falha ao listar times: ' + errTeams.message)
      return
    }
    if (teams.length === 0) {
      console.log(
        'cron reengajamento: nenhum time com automação habilitada (pausa global, ' +
          'migration 0073) — nenhuma mensagem enviada',
      )
      return
    }

    for (let t = 0; t < teams.length; t++) {
      const team = teams[t]

      // Credenciais da Meta: secrets primeiro, fallback no whatsapp_settings
      // do time (cada escola usa o número dela).
      let wppToken = ''
      let wppPhoneId = ''
      try {
        wppToken = ($secrets.get('WHATSAPP_TOKEN') || '').trim()
        // Follow-up e reengajamento falam com FAMÍLIA: saem pelo CELULAR
        // (61 9888-0026). O fixo é reservado para campanha de fora.
        wppPhoneId =
          ($secrets.get('WHATSAPP_PHONE_NUMBER_ID_FAMILIA') || '').trim() ||
          ($secrets.get('WHATSAPP_PHONE_NUMBER_ID') || '').trim()
      } catch (_) {}
      if (!wppToken) wppToken = ($os.getenv('WHATSAPP_TOKEN') || '').trim()
      if (!wppPhoneId) wppPhoneId = ($os.getenv('WHATSAPP_PHONE_NUMBER_ID') || '').trim()
      if (!wppToken || !wppPhoneId) {
        try {
          const cfgs = $app.findRecordsByFilter(
            'whatsapp_settings',
            'team = {:t}',
            '-updated',
            1,
            0,
            { t: team.id },
          )
          if (cfgs.length > 0) {
            if (!wppToken) wppToken = (cfgs[0].getString('access_token') || '').trim()
            if (!wppPhoneId) wppPhoneId = (cfgs[0].getString('phone_number_id') || '').trim()
          }
        } catch (_) {}
      }
      if (!wppToken) continue

      let convs = []
      try {
        // Duas finalidades na mesma varredura:
        //   a) retomar quem ainda não foi retomado (reengagement_sent_at vazio);
        //   b) encerrar quem já foi retomado e continuou em silêncio.
        // Antes, o filtro excluía justamente as retomadas, então a conversa
        // retomada nunca encerrava e ficava "ativa" para sempre na Central.
        // status 'closed' NUNCA entra: encerrada é encerrada. AQUI estava o bug
        // de 19/11 — família recebia "Ficou alguma dúvida 💛" depois de o
        // atendimento já ter sido encerrado, porque as conversas fechadas
        // continuavam na varredura. Só conversa aberta/aguardando reengaja
        // (bot_active cobre aberta+aguardando; human_takeover é da pessoa).
        convs = $app.findRecordsByFilter(
          'whatsapp_conversations',
          "team = {:t} && status = 'bot_active'",
          '-last_message_at',
          200,
          0,
          { t: team.id },
        )
      } catch (errFiltro) {
        console.log('cron reengajamento: filtro falhou: ' + errFiltro.message)
        continue
      }

      let enviados = 0
      let encerradas2d = 0

      for (let c = 0; c < convs.length; c++) {
        const conv = convs[c]

        // Há quanto tempo a família não fala e o bot não fala.
        let lastInbound = 0
        let lastMessage = 0
        try {
          const li = conv.getString('last_inbound_at') || ''
          const lm = conv.getString('last_message_at') || ''
          if (li) lastInbound = new Date(li).getTime()
          if (lm) lastMessage = new Date(lm).getTime()
        } catch (_) {}

        // --- Encerramento por silêncio (2 dias sem resposta da família) ----
        // Só encerra DEPOIS de já ter retomado: encerrar antes de retomar era
        // jogar fora a chance de recuperar o lead.
        const jaRetomou = Boolean((conv.getString('reengagement_sent_at') || '').trim())
        const silencioMs = agora - (lastInbound || 0)

        // RUN 15 — TRAVA ANTI-RELÓGIO-CONGELADO: o ENCERRAMENTO só é seguro se
        // last_inbound_at estiver atualizado. Se a PRÓPRIA conversa foi tocada
        // mais de 1h DEPOIS da última fala da família, o relógio está
        // congelado ou o dado está em correção (caso Poliana 24/11: falou
        // 14:29 e foi fechada no mesmo segundo como "2 dias sem resposta") —
        // encerrar nesse estado apaga atendimento vivo. A retomada NÃO é
        // afetada (enviar mensagem não destrói nada); só o encerramento é
        // rejeitado.
        let relogioSuspeito = false
        try {
          const upd = ('' + (conv.get('updated') || '')).trim()
          if (lastInbound > 0 && upd) {
            // `updated` vem como "AAAA-MM-DD HH:MM:SS.sssZ" (com espaço) — o
            // espaço trocado por T garante parse determinístico na JSVM.
            const atualizadoMs = new Date(upd.replace(' ', 'T')).getTime()
            if (!isNaN(atualizadoMs) && atualizadoMs > lastInbound + 3600000) {
              relogioSuspeito = true
              console.log(
                'cron reengajamento: encerramento REJEITADO (relógio suspeito) — ' +
                  (conv.getString('family_name') || '') +
                  ' | updated=' +
                  upd.substring(0, 19) +
                  ' | last_inbound_at=' +
                  (conv.getString('last_inbound_at') || '').substring(0, 19),
              )
            }
          }
        } catch (_) {}
        if (
          lastInbound > 0 &&
          !relogioSuspeito &&
          lastMessage >= lastInbound &&
          jaRetomou &&
          silencioMs >= DOIS_DIAS
        ) {
          try {
            conv.set('status', 'closed')
            conv.set('handoff_reason', 'Encerrada por 2 dias sem resposta da família')
            $app.save(conv)
            encerradas2d++
          } catch (errEnc) {
            console.log('cron reengajamento: erro ao encerrar: ' + errEnc.message)
          }
          continue
        }

        // --- Retomada única (2 dias sem resposta da família) --------------
        // Condição: a ÚLTIMA mensagem é do BOT há ≥ 2 dias. Se a família falou
        // por último, o bot/atendente é quem deve responder.
        // `jaRetomou` garante UMA chance só: insistir queima o contato.
        if (jaRetomou) continue
        if (lastMessage <= 0 || lastMessage < lastInbound) continue
        const semRespostaMs = agora - lastMessage
        if (semRespostaMs < DOIS_DIAS) continue

        try {
          const telefone = (conv.getString('phone_number') || '').replace(/\D/g, '')
          if (!telefone) continue

          // Número de saída (mesma regra do send-message): o phone_number_id da
          // PRÓPRIA conversa — é o número em que a família escreveu, e a janela
          // de 24h da Meta é por número (sem isso, 131047). Secret só como fallback.
          const pidConversa = (conv.getString('phone_number_id') || '').trim()
          const pidEnvio = pidConversa || wppPhoneId
          if (!pidEnvio) continue
          console.log(
            'cron reengajamento: usando phone_number_id=' +
              pidEnvio +
              ' | destinatario ...' +
              telefone.slice(-4),
          )

          const res = $http.send({
            url: 'https://graph.facebook.com/v21.0/' + pidEnvio + '/messages',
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
              text: { preview_url: false, body: MENSAGEM_REENGAJAMENTO },
            }),
            timeout: 20,
          })
          const sucesso = res.statusCode >= 200 && res.statusCode < 300

          // Marca reengagement_sent_at SÓ no sucesso: falha de rede não pode
          // custar o único reengajamento da conversa.
          if (!sucesso) {
            const rj = res.json || {}
            console.log(
              'cron reengajamento: falhou para ' +
                telefone +
                ' — ' +
                ((rj.error && rj.error.message) || 'HTTP ' + res.statusCode),
            )
            continue
          }

          conv.set('reengagement_sent_at', new Date().toISOString())

          // Registra na conversa para a secretaria ver.
          // -----------------------------------------------------------------
          // LEITURA CORRETA DO HISTÓRICO (corrigido 17/11/2026)
          //
          // O campo json chega como BYTES. `JSON.parse(JSON.stringify(raw))`
          // com bytes devolve um array de NÚMEROS, e gravar isso inflava o
          // histórico a cada envio — era a origem das bolhas vazias com tique
          // na conversa (1.095 "mensagens" na conversa da Letticia).
          // -----------------------------------------------------------------
          const decodificarBytes = (h) => {
            let s = ''
            for (let i = 0; i < h.length; i++) {
              const bNum = h[i]
              if (bNum < 0x80) s += String.fromCharCode(bNum)
              else if (bNum >= 0xc0 && bNum < 0xe0 && i + 1 < h.length) {
                s += String.fromCharCode(((bNum & 0x1f) << 6) | (h[i + 1] & 0x3f))
                i += 1
              } else if (bNum >= 0xe0 && bNum < 0xf0 && i + 2 < h.length) {
                s += String.fromCharCode(
                  ((bNum & 0x0f) << 12) | ((h[i + 1] & 0x3f) << 6) | (h[i + 2] & 0x3f),
                )
                i += 2
              } else if (bNum >= 0xf0 && i + 3 < h.length) {
                const cp =
                  ((bNum & 0x07) << 18) |
                  ((h[i + 1] & 0x3f) << 12) |
                  ((h[i + 2] & 0x3f) << 6) |
                  (h[i + 3] & 0x3f)
                const c2 = cp - 0x10000
                s += String.fromCharCode(0xd800 + (c2 >> 10), 0xdc00 + (c2 & 0x3ff))
                i += 3
              } else i += 1
            }
            return s
          }
          const lerHist = (bruto) => {
            let valor = bruto
            for (let tent = 0; tent < 4; tent++) {
              if (typeof valor === 'string') {
                try {
                  valor = JSON.parse(valor)
                  continue
                } catch (_) {
                  return []
                }
              }
              if (Array.isArray(valor)) {
                let soNumeros = valor.length > 0
                for (let i2 = 0; i2 < valor.length; i2++) {
                  if (typeof valor[i2] !== 'number') {
                    soNumeros = false
                    break
                  }
                }
                if (soNumeros) {
                  try {
                    valor = JSON.parse(decodificarBytes(valor))
                    continue
                  } catch (_) {
                    return []
                  }
                }
                return valor
              }
              return []
            }
            return []
          }

          let hist = []
          try {
            hist = lerHist(conv.get('messages_history'))
          } catch (_) {
            hist = []
          }
          if (!Array.isArray(hist)) hist = []
          hist = hist.filter((m) => m && typeof m === 'object' && ('' + (m.text || '')).trim())
          hist.push({
            sender: 'bot',
            text: MENSAGEM_REENGAJAMENTO,
            timestamp: new Date().toISOString(),
            direction: 'out',
            status: 'sent',
            // wamid da Meta: casa os avisos sent/delivered/read do webhook
            wamid:
              (res.json && res.json.messages && res.json.messages[0] && res.json.messages[0].id) ||
              '',
          })
          if (hist.length > 60) hist = hist.slice(hist.length - 60)
          conv.set('last_message', MENSAGEM_REENGAJAMENTO)
          conv.set('last_message_at', new Date().toISOString())
          conv.set('message_count', hist.length)
          conv.set('messages_history', JSON.stringify(hist))
          $app.save(conv)
          enviados++

          // Log de automação
          try {
            const logCol = $app.findCollectionByNameOrId('automations_log')
            const log = new Record(logCol)
            log.set('team', team.id)
            log.set('trigger_key', 'reengagement')
            log.set('recipient_name', conv.getString('family_name') || telefone)
            log.set('recipient_contact', telefone)
            log.set('channel', 'whatsapp')
            log.set('status', 'enviado')
            log.set('message_preview', MENSAGEM_REENGAJAMENTO)
            log.set('sent_at', new Date().toISOString())
            $app.save(log)
          } catch (_) {}
        } catch (errConv) {
          console.log('cron reengajamento: erro na conversa: ' + errConv.message)
        }
      }

      if (convs.length > 0) {
        console.log(
          'cron reengajamento: time ' +
            team.id +
            ' — ' +
            enviados +
            ' reengajamento(s) enviado(s), ' +
            encerradas2d +
            ' encerrada(s) por 2 dias de silêncio (de ' +
            convs.length +
            ' conversa(s) ativa(s))',
        )
      }
    }
  } catch (err) {
    console.error('Error in automation_reengajamento cron:', err)
  }
})
