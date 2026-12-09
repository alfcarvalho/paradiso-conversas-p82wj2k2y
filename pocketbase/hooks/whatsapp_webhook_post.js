// Webhook de recebimento do WhatsApp Cloud API (Meta).
//
// Recebe a mensagem da família, valida a assinatura HMAC-SHA256 e entrega a
// mensagem à conversa do CRM. Run 20b: o motor do bot foi REMOVIDO — nenhuma
// chamada interna, nenhuma resposta automática; só registro.
//
// Correções em relação à versão anterior:
//  - assinatura inválida é REJEITADA também quando não há App Secret configurado
//    (antes passava com um aviso e qualquer um podia injetar lead falso);
//  - o telefone é normalizado (E.164) na entrada, para não duplicar lead.
//  - um `statuses: failed` da Meta (ex. 131047, janela de 24h fechada) marca a
//    bolha de saída correspondente no messages_history com delivered:false e o
//    motivo — a tela passa a dizer a verdade (antes: dois tiques de sucesso falso).

routerAdd('POST', '/backend/v1/whatsapp/webhook', (e) => {
  // Leitor tolerante de `messages_history` — MESMA regra do send-message e do
  // send-media. O campo json do PocketBase chega ao hook como BYTES (array de
  // números) e JSON.parse(JSON.stringify(raw)) sobre bytes devolve números e
  // re-corrompe. Aqui: string → parse; array de números → decodifica UTF-8 e
  // parse; array de objetos → devolve como veio.
  //
  // DECLARADA DENTRO do callback: a JSVM do PocketBase executa callbacks num
  // pool separado — função no topo do arquivo não é visível dentro dele.
  const lerHistConv = (bruto) => {
    let valor = bruto
    const decodificarBytes = (bytes) => {
      let s = ''
      for (let i = 0; i < bytes.length; i++) {
        const bNum = bytes[i]
        if (bNum < 0x80) s += String.fromCharCode(bNum)
        else if (bNum >= 0xc0 && bNum < 0xe0 && i + 1 < bytes.length) {
          s += String.fromCharCode(((bNum & 0x1f) << 6) | (bytes[i + 1] & 0x3f))
          i += 1
        } else if (bNum >= 0xe0 && bNum < 0xf0 && i + 2 < bytes.length) {
          s += String.fromCharCode(
            ((bNum & 0x0f) << 12) | ((bytes[i + 1] & 0x3f) << 6) | (bytes[i + 2] & 0x3f),
          )
          i += 2
        } else if (bNum >= 0xf0 && i + 3 < bytes.length) {
          const cp =
            ((bNum & 0x07) << 18) |
            ((bytes[i + 1] & 0x3f) << 12) |
            ((bytes[i + 2] & 0x3f) << 6) |
            (bytes[i + 3] & 0x3f)
          const c2 = cp - 0x10000
          s += String.fromCharCode(0xd800 + (c2 >> 10), 0xdc00 + (c2 & 0x3ff))
          i += 3
        } else i += 1
      }
      return s
    }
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

  try {
    const info = e.requestInfo() || {}
    const body = info.body || {}

    // -----------------------------------------------------------------
    // 1. Corpo cru, para validação da assinatura
    // -----------------------------------------------------------------
    let rawBody = ''
    let origemCorpo = 'reader'
    try {
      if (e.request && e.request.body) {
        if (typeof toString === 'function') {
          rawBody = toString(e.request.body)
        } else if (typeof readerToString === 'function') {
          rawBody = readerToString(e.request.body)
        }
      }
    } catch (_) {}

    // A assinatura HMAC depende do corpo CRU, byte a byte. Se o corpo lido vier
    // vazio, caímos na re-serialização só para não perder o evento — mas nesse
    // caso o hash não fecha, e o log de rejeição registra `origem` para mostrar
    // que o problema é a leitura do corpo, não a chave.
    if (!rawBody) {
      origemCorpo = 'json_reserializado'
      try {
        rawBody = JSON.stringify(body)
      } catch (_) {
        rawBody = ''
      }
    }

    // -----------------------------------------------------------------
    // 2. App Secret — obrigatório para aceitar o webhook
    // -----------------------------------------------------------------
    let appSecret = ''
    try {
      appSecret = ($secrets.get('WHATSAPP_APP_SECRET') || '').trim()
    } catch (_) {}
    if (!appSecret) appSecret = ($os.getenv('WHATSAPP_APP_SECRET') || '').trim()
    if (!appSecret) {
      try {
        const recs = $app.findRecordsByFilter(
          'whatsapp_settings',
          "app_secret != ''",
          '-updated',
          1,
          0,
        )
        if (recs.length > 0) appSecret = (recs[0].getString('app_secret') || '').trim()
      } catch (_) {}
    }

    if (!appSecret) {
      console.log(
        'Webhook WhatsApp REJEITADO: nenhum App Secret configurado. Configure WHATSAPP_APP_SECRET nos secrets para ativar o recebimento seguro.',
      )
      return e.string(503, 'App Secret not configured')
    }

    const reqHeaders = info.headers || {}
    let signature =
      reqHeaders['x_hub_signature_256'] ||
      reqHeaders['x-hub-signature-256'] ||
      (e.request && e.request.header ? e.request.header.get('X-Hub-Signature-256') : '') ||
      ''

    if (!signature) {
      return e.string(401, 'Unauthorized: missing signature')
    }

    let expected = signature
    if (expected.indexOf('sha256=') === 0) expected = expected.substring(7)
    expected = expected.toLowerCase().trim()

    const computed = ($security.hs256(rawBody, appSecret) || '').toLowerCase()

    if (!computed || computed !== expected) {
      // O tamanho do corpo e a origem importam no diagnóstico: se o corpo vier
      // vazio ou re-serializado, o hash nunca fecha mesmo com o segredo certo.
      // Não registra conteúdo de mensagem nem o segredo.
      console.log(
        'Webhook WhatsApp REJEITADO: assinatura inválida. corpo_bytes=' +
          rawBody.length +
          ' origem=' +
          origemCorpo,
      )
      return e.string(401, 'Unauthorized: invalid signature')
    }

    // -----------------------------------------------------------------
    // 3. Normaliza o payload
    // -----------------------------------------------------------------
    const entry = Array.isArray(body.entry) ? body.entry : []
    if (entry.length === 0) {
      return e.json(200, { status: 'ok', ignored: true })
    }

    const cleanDigits = (p) => (p ? ('' + p).replace(/\D/g, '') : '')

    const toE164 = (raw) => {
      let d = cleanDigits(raw)
      if (d.length === 10 || d.length === 11) d = '55' + d
      else if (d.indexOf('0') === 0) d = '55' + d.replace(/^0+/, '')
      return d
    }

    let processed = 0
    const results = []

    for (let i = 0; i < entry.length; i++) {
      const changes = Array.isArray(entry[i].changes) ? entry[i].changes : []

      for (let c = 0; c < changes.length; c++) {
        const val = changes[c].value || {}
        const metadata = val.metadata || {}
        const phoneNumberId = metadata.phone_number_id || ''
        const messages = Array.isArray(val.messages) ? val.messages : []
        const contacts = Array.isArray(val.contacts) ? val.contacts : []

        // -----------------------------------------------------------------
        // AVISO DE STATUS DE TEMPLATE (25/11/2026)
        //
        // Quando a Meta aprova, reprova ou pausa um template, ela manda neste
        // MESMO webhook um evento `message_template_status_update`. Até hoje
        // ninguém escutava: a tela ficava com o status gravado no cadastro e
        // mostrava "em análise" por dias, mesmo já aprovado — foi exatamente
        // o caso do contato_inicial_generico, aprovado em 23/11 e "pendente"
        // no CRM. O usuário tinha de clicar em Sincronizar para saber a verdade.
        //
        // Aqui o evento é aplicado direto no registro do template do time,
        // pelo nome técnico (meta_template_name). Mapa de status: o mesmo da
        // rota de sincronização, para as duas fontes nunca divergirem.
        //
        // O evento NÃO tem phone_number_id: o `field` do change é
        // 'message_template_status_update' e o que identifica o template é
        // `value.message_template_name`.
        // -----------------------------------------------------------------
        const campoChange = ('' + (changes[c].field || '')).trim()
        if (campoChange === 'message_template_status_update') {
          const nomeTpl = ('' + (val.message_template_name || '')).trim()
          const evento = ('' + (val.event || '')).trim().toUpperCase()
          const motivo = ('' + (val.reason || '')).trim()
          console.log(
            'META TEMPLATE: ' +
              (evento || '?') +
              ' | ' +
              (nomeTpl || '?') +
              ' | motivo ' +
              (motivo || '-'),
          )

          const paraStatus = (ev) => {
            if (ev === 'APPROVED') return 'approved'
            if (ev === 'REJECTED') return 'rejected'
            if (ev === 'PAUSED' || ev === 'DISABLED' || ev === 'LIMIT_EXCEEDED') return 'paused'
            if (ev === 'FLAGGED' || ev === 'IN_APPEAL') return 'pending'
            return ''
          }
          const novoStatus = paraStatus(evento)

          if (nomeTpl && novoStatus) {
            // Nome comparado IGNORANDO acento, espaço, hífen e underscore:
            // o CRM pode ter "Boas-vindas agendamento" e a Meta
            // "boas_vindas_agendamento" — são o MESMO template.
            const normTpl = (s) =>
              ('' + (s || ''))
                .trim()
                .toLowerCase()
                .normalize('NFD')
                .replace(/[\u0300-\u036f]/g, '')
                .replace(/[^a-z0-9]+/g, '')

            try {
              const todosTpl = $app.findRecordsByFilter('message_templates', '', '-created', 500, 0)
              const alvoTpl = normTpl(nomeTpl)
              for (let t2 = 0; t2 < todosTpl.length; t2++) {
                const regTpl = todosTpl[t2]
                const nomeReg = normTpl(regTpl.getString('meta_template_name'))
                const nomeAlt = normTpl(regTpl.getString('name'))
                if (nomeReg === alvoTpl || nomeAlt === alvoTpl) {
                  const antes = ('' + regTpl.getString('status')).trim()
                  regTpl.set('status', novoStatus)
                  regTpl.set('synced_at', new Date().toISOString())
                  $app.save(regTpl)
                  console.log(
                    'META TEMPLATE: status no CRM ' +
                      antes +
                      ' -> ' +
                      novoStatus +
                      ' (' +
                      nomeTpl +
                      ')',
                  )
                }
              }
            } catch (errTpl) {
              console.log('META TEMPLATE: falha ao aplicar status: ' + errTpl.message)
            }
          }
          // Evento de template não traz mensagem de família: segue o laço.
        }

        // -----------------------------------------------------------------
        // AVISOS DE ENTREGA DA META (18/11/2026)
        //
        // A Meta devolve, para cada mensagem ENVIADA, um evento `statuses`
        // neste MESMO webhook: `sent`, `delivered`, `read` ou `failed` — com
        // o código do erro quando falha.
        //
        // Até hoje este arquivo lia só `value.messages` (mensagem RECEBIDA) e
        // descartava `statuses`. Consequência: o CRM dizia "enviado" porque a
        // Meta aceitou a chamada (HTTP 200), enquanto a mensagem morria na
        // entrega e ninguém aqui sabia. Era impossível explicar por que um
        // anexo "não chegava".
        //
        // Agora o aviso é REGISTRADO no log (com o código do erro) e, quando é
        // `failed`, a bolha mais recente daquela conversa é marcada como não
        // entregue, com o motivo — a tela passa a dizer a verdade.
        // -----------------------------------------------------------------
        const statuses = Array.isArray(val.statuses) ? val.statuses : []
        if (statuses.length > 0) {
          for (let st2 = 0; st2 < statuses.length; st2++) {
            const s = statuses[st2]
            const telSt = ('' + (s.recipient_id || '')).replace(/\D/g, '')
            const errosSt = Array.isArray(s.errors) ? s.errors : []
            const primeiroErro = errosSt[0] || {}
            const wamid = (s.id || '').slice(-14)
            // Id COMPLETO do evento: é a chave que casa o `failed` com a bolha
            // de saída que gravou `wamid` no histórico no momento do envio.
            const wamidCompleto = (s.id || '').trim()
            console.log(
              'META STATUS: ' +
                (s.status || '?') +
                ' | wamid ...' +
                wamid +
                ' | ...' +
                telSt.slice(-4) +
                ' | erro ' +
                (primeiroErro.code || '-') +
                ' ' +
                (primeiroErro.title || '') +
                (primeiroErro.error_data && primeiroErro.error_data.details
                  ? ' — ' + primeiroErro.error_data.details
                  : ''),
            )

            // `delivered` / `read`: a mensagem CHEGOU no aparelho. É o único
            // sinal honesto de entrega — o HTTP 200 do nosso lado só diz que a
            // Meta aceitou a chamada (e ela aceita até fora da janela de 24h,
            // recusando depois com 131047).
            // Progressão de status (padrão WhatsApp): sent < delivered < read.
            // Um aviso atrasado nunca rebaixa o status já registrado na bolha.
            // A bolha é casada pelo wamid gravado no envio; sem wamid casado,
            // usa a última bolha de saída ainda sem wamid.
            const ordemStatus = { sent: 1, delivered: 2, read: 3 }
            if (ordemStatus[s.status] && telSt) {
              try {
                // Casamento por ÚLTIMOS DÍGITOS (mesma chave do resto do
                // arquivo): há conversas com phone_number malformado (sem o
                // 9º dígito, ex. +556199288607) — a igualdade exata nunca
                // casava e o tique ficava cinza para sempre.
                const chaveD9 = telSt.length > 9 ? telSt.slice(-9) : telSt
                const chaveD8 = telSt.length > 8 ? telSt.slice(-8) : telSt
                const convD = []
                try {
                  const candidatasD = $app.findRecordsByFilter(
                    'whatsapp_conversations',
                    '',
                    '-last_message_at',
                    300,
                    0,
                  )
                  for (let cd = 0; cd < candidatasD.length; cd++) {
                    const dC = cleanDigits(candidatasD[cd].getString('phone_number'))
                    const c9 = dC.length > 9 ? dC.slice(-9) : dC
                    const c8 = dC.length > 8 ? dC.slice(-8) : dC
                    if ((c9 && c9 === chaveD9) || (c8 && c8 === chaveD8)) {
                      convD.push(candidatasD[cd])
                      break
                    }
                  }
                } catch (_) {}
                if (convD.length > 0) {
                  const cD = convD[0]
                  const histD = lerHistConv(cD.get('messages_history'))
                  if (Array.isArray(histD) && histD.length > 0) {
                    const wamidD = (s.id || '').trim()
                    let alvo = -1
                    for (let h = histD.length - 1; h >= 0; h--) {
                      const mm = histD[h]
                      if (
                        mm &&
                        typeof mm === 'object' &&
                        mm.direction === 'out' &&
                        wamidD &&
                        mm.wamid === wamidD
                      ) {
                        alvo = h
                        break
                      }
                    }
                    if (alvo < 0) {
                      for (let h = histD.length - 1; h >= 0; h--) {
                        const mm = histD[h]
                        if (mm && typeof mm === 'object' && mm.direction === 'out' && !mm.wamid) {
                          alvo = h
                          break
                        }
                      }
                    }
                    if (alvo >= 0) {
                      const mm = histD[alvo]
                      const atualSt = ordemStatus[mm.status] || 0
                      if (ordemStatus[s.status] > atualSt) {
                        mm.status = s.status
                        if (s.status !== 'sent') {
                          mm.delivered = true
                          delete mm.falha
                        }
                        cD.set('messages_history', histD)
                        $app.save(cD)
                      }
                    }
                  }
                }
              } catch (errD) {
                console.log('webhook: falha ao atualizar status da bolha:', errD.message)
              }
            }

            // `failed`: marca a bolha de saída mais recente dessa conversa.
            if (s.status === 'failed' && telSt) {
              try {
                // Mesmo casamento por últimos dígitos do bloco delivered/read:
                // sem isso o `failed` da Meta nunca chegava na bolha da
                // conversa de telefone malformado.
                const chaveSt9 = telSt.length > 9 ? telSt.slice(-9) : telSt
                const chaveSt8 = telSt.length > 8 ? telSt.slice(-8) : telSt
                const convsSt = []
                try {
                  const candidatasSt = $app.findRecordsByFilter(
                    'whatsapp_conversations',
                    '',
                    '-last_message_at',
                    300,
                    0,
                  )
                  for (let cs = 0; cs < candidatasSt.length; cs++) {
                    const dS = cleanDigits(candidatasSt[cs].getString('phone_number'))
                    const s9 = dS.length > 9 ? dS.slice(-9) : dS
                    const s8 = dS.length > 8 ? dS.slice(-8) : dS
                    if ((s9 && s9 === chaveSt9) || (s8 && s8 === chaveSt8)) {
                      convsSt.push(candidatasSt[cs])
                      break
                    }
                  }
                } catch (_) {}
                if (convsSt.length > 0) {
                  const convSt = convsSt[0]
                  // LEITOR TOLERANTE: `messages_history` chega como BYTES. O
                  // guard antigo (`typeof histSt[0] === 'number'`) descartava
                  // o histórico INTEIRO justamente no caso real — por isso o
                  // `failed` da Meta nunca era aplicado e a bolha ficava com
                  // dois tiques de sucesso falso.
                  let histSt = lerHistConv(convSt.get('messages_history'))
                  if (Array.isArray(histSt) && histSt.length > 0) {
                    let mudou = false
                    for (let h = histSt.length - 1; h >= 0; h--) {
                      const mm = histSt[h]
                      if (!(mm && typeof mm === 'object' && mm.direction === 'out')) continue
                      // Casa pela bolha certa: primeiro pelo wamid gravado no
                      // envio; sem wamid conhecido, última de saída da conversa.
                      if (wamidCompleto && mm.wamid && mm.wamid !== wamidCompleto) continue
                      mm.delivered = false
                      mm.falha =
                        (primeiroErro.code ? 'erro ' + primeiroErro.code + ' — ' : '') +
                        (primeiroErro.title || 'recusada pela Meta')
                      mm.falha = mm.falha.slice(0, 160)
                      mudou = true
                      break
                    }
                    if (mudou) {
                      convSt.set('messages_history', histSt)
                      $app.save(convSt)
                    }
                  }
                }
              } catch (errSt) {
                console.log('webhook: falha ao marcar bolha como não entregue:', errSt.message)
              }
            }
          }
          // Este evento é só aviso de status: não é mensagem recebida, então
          // a conversa não é tocada aqui.
          continue
        }

        // Time vem do phone_number_id, nunca de fallback
        //
        // DUAS COLUNAS, DOIS NÚMEROS (17/11):
        //
        // A escola passou a ter dois números na mesma conta WhatsApp: o fixo
        // (61 3199-9680, campanha) e o celular (61 9888-0026, família). Antes
        // esta busca olhava só `phone_number_id`, então toda mensagem que
        // chegava no celular caía no log como "nenhum time com
        // phone_number_id=..." e era DESCARTADA — o número novo nunca
        // funcionaria por mais que estivesse conectado na Meta.
        //
        // Agora aceita as duas colunas. A escola é a mesma nos dois casos:
        // quem escreveu no celular também é família da Escola Paradiso.
        let teamId = ''
        if (phoneNumberId) {
          try {
            let cfg = $app.findRecordsByFilter(
              'whatsapp_settings',
              'phone_number_id = {:pid}',
              '-updated',
              1,
              0,
              { pid: phoneNumberId },
            )
            if (cfg.length === 0) {
              cfg = $app.findRecordsByFilter(
                'whatsapp_settings',
                'phone_number_id_familia = {:pid}',
                '-updated',
                1,
                0,
                { pid: phoneNumberId },
              )
            }
            if (cfg.length > 0) teamId = cfg[0].getString('team')
          } catch (_) {}
        }

        if (!teamId) {
          console.log(
            'Webhook WhatsApp: ignorando mensagem — nenhum time com phone_number_id="' +
              phoneNumberId +
              '".',
          )
          continue
        }

        // ---------------------------------------------------------------
        // Run 20b — REMOÇÃO DO BOT: o motor do bot foi removido. TODA mensagem
        // recebida é apenas REGISTRADA na conversa (mesmo caminho de registro
        // de reação/tipo desconhecido), sem resposta automática. A leitura de
        // teams.automations_enabled fica apenas como log de telemetria.
        // ---------------------------------------------------------------
        try {
          const tPausa = $app.findRecordById('teams', teamId)
          if (tPausa.getBool('automations_enabled') === true) {
            console.log(
              'Webhook WhatsApp: motor do bot removido (Run 20b) — mensagem apenas ' +
                'registrada, sem resposta automática, no time ' +
                teamId +
                '.',
            )
          }
        } catch (_) {}

        const profileMap = {}
        for (let k = 0; k < contacts.length; k++) {
          const ct = contacts[k]
          if (ct.wa_id && ct.profile && ct.profile.name) {
            profileMap[ct.wa_id] = ct.profile.name
          }
        }

        // ---------------------------------------------------------------
        // CONTATO CANÔNICO (coleção contacts)
        //
        // Toda mensagem recebida garante que o número tem um contato na base
        // canônica: cria quando não existe (canonical_name = profile name do
        // WhatsApp, vazio quando não há perfil — a tela mostra o número),
        // phones = [número nacional recebido, 10-11 dígitos sem DDI 55 —
        // R12f: antes gravava a CHAVE canônica como se fosse o telefone],
        // origin = whatsapp, team = time da conversa. Se o telefone JÁ tem
        // contato (mesma pessoa em outra conversa, ou +55/máscara diferente),
        // NÃO duplica — o existente é reusado.
        // Nada mais do webhook é tocado: o registro da mensagem segue o
        // caminho único da Run 20b (sem motor, sem resposta automática).
        // ---------------------------------------------------------------
        const contatosVistosNestePayload = {}

        // Nome canônico NUNCA leva emoji (variações/ZWJ incluídos) — perfil do
        // WhatsApp tipo "Marcia👩‍👧‍👧" entra limpo ("Marcia").
        const RE_EMOJI_CONTATO = new RegExp(
          '[\\u203C-\\u3299\\u{1F000}-\\u{1FAFF}\\u{FE00}-\\u{FE0F}\\u{1F1E6}-\\u{1F1FF}]|\\u200D',
          'gu',
        )
        const limparNomeContato = (s) =>
          String(s || '')
            .replace(RE_EMOJI_CONTATO, '')
            .replace(/\s{2,}/g, ' ')
            .trim()

        // Mesmo decodificador de lerHistConv (bytes → string UTF-8). É preciso
        // uma cópia no escopo do callback: lerHistConv é um closure e os hooks
        // abaixo não a enxergam. Sem ele, o array de números do campo json é
        // confundido com a lista de telefones e o casamento falha — era a fonte
        // das duplicatas de contato (cada mensagem criava um contato novo).
        const decodificarBytesContatos = (bytes) => {
          let s = ''
          for (let i = 0; i < bytes.length; i++) {
            const b = bytes[i]
            if (b < 0x80) s += String.fromCharCode(b)
            else if (b >= 0xc0 && b < 0xe0 && i + 1 < bytes.length) {
              s += String.fromCharCode(((b & 0x1f) << 6) | (bytes[i + 1] & 0x3f))
              i += 1
            } else if (b >= 0xe0 && b < 0xf0 && i + 2 < bytes.length) {
              s += String.fromCharCode(
                ((b & 0x0f) << 12) | ((bytes[i + 1] & 0x3f) << 6) | (bytes[i + 2] & 0x3f),
              )
              i += 2
            } else if (b >= 0xf0 && i + 3 < bytes.length) {
              const cp =
                ((b & 0x07) << 18) |
                ((bytes[i + 1] & 0x3f) << 12) |
                ((bytes[i + 2] & 0x3f) << 6) |
                (bytes[i + 3] & 0x3f)
              const c2 = cp - 0x10000
              s += String.fromCharCode(0xd800 + (c2 >> 10), 0xdc00 + (c2 & 0x3ff))
              i += 3
            } else i += 1
          }
          return s
        }
        /** Lê o campo json `phones` em qualquer forma que chegue (a JSVM entrega
         * BYTES — array de números —, nunca confiar no valor cru). */
        const lerPhones = (valor) => {
          if (valor === null || valor === undefined) return []
          if (typeof valor === 'string') {
            try {
              const p = JSON.parse(valor)
              return Array.isArray(p) ? p : []
            } catch (_) {
              return []
            }
          }
          if (valor instanceof ArrayBuffer) {
            try {
              const p = JSON.parse(new TextDecoder('utf-8').decode(valor))
              return Array.isArray(p) ? p : []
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
                const p = JSON.parse(decodificarBytesContatos(valor))
                return Array.isArray(p) ? p : []
              } catch (_) {
                return []
              }
            }
            return valor.filter(function (x) {
              return typeof x === 'string'
            })
          }
          return []
        }

        // Chave canônica de telefone — cópia IDÊNTICA de src/lib/telefone.ts
        // (regra: 9 opcional no celular; prefixo do país e zeros ignorados).
        const chaveTelefone = (tel) => {
          let d = String(tel || '').replace(/\D/g, '')
          d = d.replace(/^0+/, '')
          if (d.length >= 12 && d.indexOf('55') === 0) d = d.slice(2)
          if (d.length === 11 && d.charAt(2) === '9') d = d.slice(0, 2) + d.slice(3)
          if (d.length === 9 && d.charAt(0) === '9') d = d.slice(1)
          return d
        }
        // Contato antigo gravado sem DDD (8 dígitos) casa pelos 8 últimos dígitos.
        const casaChave = (kc, k) =>
          !!kc && !!k && (kc === k || (kc.length === 8 && k.length >= 8 && k.slice(-8) === kc))

        // R12f — NÚMERO NACIONAL (sem DDI 55), o que se GRAVA em phones:
        // 10 ou 11 dígitos, MANTENDO o nono dígito do celular. Mesmo tratamento
        // de DDI/zeros da chaveTelefone (acima), sem descartar o 9. A chave
        // canônica k continua sendo a única coisa usada para casar.
        const numeroNacional = (tel) => {
          let d = String(tel || '').replace(/\D/g, '')
          d = d.replace(/^0+/, '')
          if (d.length >= 12 && d.indexOf('55') === 0) d = d.slice(2)
          return d
        }
        // R12f — contato CRIADO na iteração corrente (null = reuso/ausência).
        // Preenchido SÓ por criarContato no caminho de criação; o loop de
        // mensagens zera antes de cada garantirContato e usa para gravar o
        // vínculo com a conversa depois de a conversa passar a existir.
        let contatoCriadoAgora = null

        const criarContato = (k, nomePerfil, numNac) => {
          try {
            // DEFESA DE RECORRÊNCIA: antes de gravar, re-checa a existência por
            // chave de 8 dígitos com a leitura CORRETA de phones (lerPhones). Se
            // outro caminho criou o contato entre a checagem de cima e aqui,
            // reusa em vez de duplicar.
            let jaExiste = null
            try {
              const todosDef = $app.findRecordsByFilter('contacts', 'team = {:t}', '', 0, 0, {
                t: teamId,
              })
              for (let i = 0; i < todosDef.length; i++) {
                const phs = lerPhones(todosDef[i].get('phones'))
                for (let p = 0; p < phs.length; p++) {
                  const kc = chaveTelefone(phs[p])
                  if (casaChave(kc, k)) {
                    jaExiste = todosDef[i]
                    break
                  }
                }
                if (jaExiste) break
              }
            } catch (_) {}
            if (jaExiste) {
              contatosVistosNestePayload[k] = jaExiste
              return jaExiste
            }
            const colC = $app.findCollectionByNameOrId('contacts')
            const recC = new Record(colC)
            recC.set('team', teamId)
            recC.set('phones', [numNac || k])
            recC.set('canonical_name', limparNomeContato(nomePerfil || ''))
            recC.set('origin', 'whatsapp')
            recC.set('source_refs', [])
            $app.save(recC)
            console.log(
              'Webhook WhatsApp: contato criado em contacts (' +
                k +
                (nomePerfil ? ' — ' + nomePerfil : ' — sem perfil, só número') +
                ').',
            )
            contatoCriadoAgora = recC
            contatosVistosNestePayload[k] = recC
            return recC
          } catch (errC) {
            console.log('Webhook WhatsApp: falha ao criar contato (' + k + '): ' + errC.message)
            contatosVistosNestePayload[k] = null
            return null
          }
        }

        const garantirContato = (telBase, nomePerfil) => {
          const k = chaveTelefone(telBase)
          const numNac = numeroNacional(telBase)
          if (!k) return null
          if (contatosVistosNestePayload[k] !== undefined) {
            return contatosVistosNestePayload[k]
          }
          let achado = null
          try {
            // findRecordsByFilter + length — o padrão seguro deste projeto
            // (findFirstRecordByData é não-confiável nesta JSVM). Filtro por
            // team: escopo da escola e varredura menor.
            const todos = $app.findRecordsByFilter('contacts', 'team = {:t}', '', 0, 0, {
              t: teamId,
            })
            for (let i = 0; i < todos.length; i++) {
              // BUG CORRIGIDO (fonte das duplicatas): o campo json chega como
              // BYTES (array de números). O ramo antigo `Array.isArray(raw)
              // → phones = raw` entregava os BYTES como "telefones", o
              // casamento nunca casava e cada mensagem criava um contato novo
              // para o mesmo número. lerPhones decodifica bytes UTF-8.
              const phones = lerPhones(todos[i].get('phones'))
              if (!Array.isArray(phones)) continue
              for (let p = 0; p < phones.length; p++) {
                const kc = chaveTelefone(phones[p])
                if (casaChave(kc, k)) {
                  achado = todos[i]
                  break
                }
              }
              if (achado) break
            }
          } catch (_) {}
          if (achado) {
            // Base canônica prevalece sobre o perfil do WhatsApp: o nome do
            // contato existente NUNCA é rebaixado aqui (enriquecimento de
            // deals/students/fundadoras acontece na migração de reparo e no
            // frontend — aqui só cria quando não existe).
            contatosVistosNestePayload[k] = achado
            return achado
          }
          // CONTATO NOVO: mesma prioridade do reparo (0085) — o nome do perfil
          // do WhatsApp é a ÚLTIMA fonte, não a primeira. Antes de gravá-lo,
          // procura deals.contact_name → students (mãe/pai) → founding_families
          // pelo mesmo número; título de deal ("Família X") NUNCA vira nome.
          let nomeMelhor = ''
          try {
            let dealsNum = []
            try {
              // filtro pelos 8 últimos dígitos (tolera DDD ausente); a chave
              // canônica é conferida depois, linha a linha.
              dealsNum = $app.findRecordsByFilter(
                'deals',
                'team = {:t} && contact_phone ~ {:k}',
                '',
                0,
                0,
                { t: teamId, k: k.slice(-8) },
              )
            } catch (_) {}
            for (let i = 0; i < dealsNum.length; i++) {
              const cn = limparNomeContato(dealsNum[i].getString('contact_name'))
              if (cn && casaChave(chaveTelefone(dealsNum[i].getString('contact_phone')), k)) {
                nomeMelhor = cn
                break
              }
            }
            if (!nomeMelhor) {
              try {
                const st = $app.findRecordsByFilter('students', 'team = {:t}', '', 0, 0, {
                  t: teamId,
                })
                for (let i = 0; i < st.length; i++) {
                  const nomes = [
                    ['mother_phone', 'mother_name'],
                    ['father_phone', 'father_name'],
                  ]
                  for (let n = 0; n < nomes.length; n++) {
                    const kc = chaveTelefone(st[i].getString(nomes[n][0]))
                    const nm = limparNomeContato(st[i].getString(nomes[n][1]))
                    if (kc && casaChave(kc, k) && nm) {
                      nomeMelhor = nm
                      break
                    }
                  }
                  if (nomeMelhor) break
                }
              } catch (_) {}
            }
            if (!nomeMelhor) {
              try {
                const ff = $app.findRecordsByFilter('founding_families', 'team = {:t}', '', 0, 0, {
                  t: teamId,
                })
                for (let i = 0; i < ff.length; i++) {
                  const pares = [
                    ['mother_phone', 'mother_name'],
                    ['father_phone', 'father_name'],
                  ]
                  for (let n = 0; n < pares.length; n++) {
                    const kc = chaveTelefone(ff[i].getString(pares[n][0]))
                    const nm = limparNomeContato(ff[i].getString(pares[n][1]))
                    if (kc && casaChave(kc, k) && nm) {
                      nomeMelhor = nm
                      break
                    }
                  }
                  if (nomeMelhor) break
                }
              } catch (_) {}
            }
          } catch (_) {}
          if (!nomeMelhor) nomeMelhor = limparNomeContato(nomePerfil || '')
          return criarContato(k, nomeMelhor, numNac)
        }

        for (let m = 0; m < messages.length; m++) {
          const msg = messages[m]
          const fromRaw = msg.from || ''
          const base = cleanDigits(fromRaw)
          if (!base) continue

          // ---------------------------------------------------------------
          // TRAVA DE DUPLICIDADE
          //
          // A Meta reenvia o MESMO evento até 7 dias quando o endpoint não
          // responde 200, e documenta que os reenvios geram duplicata. Entre
          // 14/11 e 17/11 este webhook recusou tudo com 401 por causa da chave
          // errada — a fila acumulada agora está sendo entregue, e sem esta
          // trava cada família receberia a mesma resposta duas ou três vezes.
          //
          // A chave é o `wamid` da mensagem, estável entre reenvios. O índice
          // único em whatsapp_webhook_seen faz a segunda tentativa falhar na
          // gravação; aqui ela é descartada antes de qualquer efeito.
          // ---------------------------------------------------------------
          const msgId = (msg.id || '').trim()
          if (msgId) {
            try {
              const jaVista = $app.findRecordsByFilter(
                'whatsapp_webhook_seen',
                'msg_id = {:id}',
                '',
                1,
                0,
                { id: msgId },
              )
              if (jaVista.length > 0) {
                console.log('Webhook WhatsApp: reenvio ignorado (' + msgId.substring(0, 18) + '…)')
                continue
              }
              const seenCol = $app.findCollectionByNameOrId('whatsapp_webhook_seen')
              const marca = new Record(seenCol)
              marca.set('msg_id', msgId)
              marca.set('team', teamId)
              marca.set('tipo', msg.type || '')
              $app.save(marca)
            } catch (errDup) {
              // Índice único violado = outro reenvio chegou ao mesmo tempo.
              // Tratar como duplicata é a escolha segura: responder duas vezes
              // é pior do que não responder uma.
              console.log('Webhook WhatsApp: duplicata bloqueada — ' + errDup.message)
              continue
            }
          }

          // RUN 21 — kinds não textuais: marca a bolha com `kind` para a janela
          // renderizar etiqueta em vez de fala. Os kinds de MÍDIA baixável
          // (image/audio/document) são tratados pelo ramo de mídia abaixo.
          let rotuloNaoTextual = ''
          if (
            msg.type === 'sticker' ||
            msg.type === 'contacts' ||
            msg.type === 'location' ||
            msg.type === 'order' ||
            msg.type === 'video' ||
            msg.type === 'unsupported' ||
            msg.type === 'unknown'
          ) {
            rotuloNaoTextual = msg.type
          }

          // Mídia do payload da Meta (preenchido pelo ramo image/audio/document)
          let midiaRepassada = []
          // wamid da mensagem da Meta atual (id do reenvio/tique). Usado para
          // casar a bolha de família com mídia órfã gravada sem conversa.
          let wamidMsg = ''

          // Extrai o texto; tipos sem texto caem numa marca legível
          let text = ''
          if (msg.type === 'text' && msg.text && msg.text.body) {
            text = (msg.text.body || '').trim()
          } else if (msg.type === 'button' && msg.button && msg.button.text) {
            text = (msg.button.text || '').trim()
          } else if (msg.type === 'interactive') {
            if (msg.interactive && msg.interactive.button_reply)
              text = msg.interactive.button_reply.title || ''
            else if (msg.interactive && msg.interactive.list_reply)
              text = msg.interactive.list_reply.title || ''
          } else if (msg.type === 'image' || msg.type === 'audio' || msg.type === 'document') {
            // MÍDIA RECEBIDA: os metadados (media_id, mime, filename) seguem
            // para o bloco de registro, que baixa o binário da Graph API e
            // grava a bolha com URL tocável. Sem token a bolha nasce com
            // media_url vazio — nunca erro.
            const blocoMidia =
              msg.type === 'image' ? msg.image : msg.type === 'audio' ? msg.audio : msg.document
            text =
              msg.type === 'image'
                ? 'Enviei uma imagem'
                : msg.type === 'audio'
                  ? 'Enviei um áudio'
                  : 'Enviei um documento'
            // wamid desta mensagem da Meta: id do reenvio/tique, gravado na
            // bolha de família para casamentos futuros (mídia órfã,
            // entrega/read).
            wamidMsg = ('' + (msg.id || '')).trim()
            if (blocoMidia) {
              midiaRepassada.push({
                kind: msg.type,
                media_id: (blocoMidia.id || '').trim(),
                mime_type: (blocoMidia.mime_type || '').trim(),
                filename:
                  (msg.type === 'document' ? blocoMidia.filename || '' : '').trim() ||
                  (msg.type === 'image' ? 'imagem-familia.jpg' : 'audio-familia.ogg'),
              })
            }
          } else if (msg.type === 'location') {
            text = 'Localização'
          } else if (msg.type === 'sticker') {
            text = 'Figurinha'
          } else if (msg.type === 'contacts' && Array.isArray(msg.contacts)) {
            text = 'Contato'
          } else if (msg.type === 'order') {
            text = 'Pedido'
          } else if (msg.type === 'reaction' && msg.reaction) {
            // REAÇÃO (emoji numa mensagem antiga): não é fala do contato — é
            // resposta a algo que o CRM/a família já trocaram. Run 20b: NÃO
            // vai a motor algum (removido) e NÃO cria entrada de feed — o
            // emoji mora SÓ na bolha alvo, ancorado por reaction.message_id
            // no bloco de registro logo abaixo. Entradas antigas já gravadas
            // em conversas existentes NÃO são apagadas aqui.
          } else {
            // RUN 21 — TIPO NÃO TEXTUAL: rótulo legível em português em vez
            // de "mensagem não textual (unsupported)" (caso real:
            // +5511978506319, conversa 3opp892b03sxlzp, 25/11). Etiqueta
            // gerada pelo CRM nunca foi fala do contato — e `kind` marca a
            // bolha como não-textual para a janela renderizar como etiqueta,
            // não como fala.
            const rotulosR21 = {
              contacts: 'Contato',
              audio: 'Áudio',
              video: 'Vídeo',
              image: 'Imagem',
              sticker: 'Figurinha',
              location: 'Localização',
              reaction: 'Reação',
              order: 'Pedido',
              unsupported: 'Mensagem não suportada',
            }
            text = rotulosR21[msg.type] || 'Mensagem não suportada'
          }
          if (rotuloNaoTextual) {
            midiaRepassada.push({ kind: rotuloNaoTextual, media_id: '' })
          }

          // Nome do perfil do WhatsApp (contatos[0].profile.name): primeiro o
          // contato que casa com o remetente; sem casamento exato (wa_id
          // diferente do `from`), cai para o primeiro contato do payload — a
          // Meta manda um contato por mensagem. É o nome de exibição padrão
          // para conversa/lead NOVOS; nomes da base do CRM prevalecem na tela
          // (enriquecimento do frontend, sem gravação aqui).
          const perfilFallback =
            contacts.length > 0 && contacts[0].profile && contacts[0].profile.name
              ? ('' + contacts[0].profile.name).trim()
              : ''
          const profileName = profileMap[fromRaw] || profileMap[base] || perfilFallback

          // CONTATO CANÔNICO: toda mensagem recebida garante o contato na base
          // `contacts` — a mensagem, o registro e o contato vivem no mesmo
          // fluxo. Try/catch próprio: o webhook é crítico — falha na criação
          // do contato JAMAIS quebra o processamento da mensagem (o registro
          // segue normalmente sem o contato).
          contatoCriadoAgora = null
          try {
            garantirContato(base, profileName)
          } catch (errContato) {
            console.log(
              'Webhook WhatsApp: garantirContato falhou (' + base + '): ' + errContato.message,
            )
          }

          // -------------------------------------------------------------
          // Anúncio de origem (Click-to-WhatsApp)
          //
          // A Meta manda o bloco `referral` SÓ na mensagem que iniciou a
          // conversa por um anúncio. Antes ele era descartado aqui, e o lead
          // entrava como "outro" — a escola não sabia de qual anúncio vinha
          // nenhuma família.
          //
          // Lido de forma tolerante: se a Meta mudar o formato ou omitir um
          // campo, a mensagem continua sendo processada normalmente.
          // -------------------------------------------------------------
          let adInfo = null
          try {
            const ref = msg.referral || {}
            const adId = (ref.source_id || '').trim()
            if (adId || ref.source_type === 'ad') {
              adInfo = {
                ad_id: adId,
                ad_headline: (ref.headline || '').trim(),
                ad_source_url: (ref.source_url || '').trim(),
                ad_body: (ref.body || '').trim(),
                // ctwa_clid é o identificador do clique: guardado para que uma
                // conversão possa ser devolvida à Meta no futuro.
                ctwa_clid: (ref.ctwa_clid || '').trim(),
                source_type: (ref.source_type || '').trim(),
                // Parâmetro `ref` configurado no link do anúncio
                // (wa.me/<numero>?ref=...): identifica a campanha/peça sem
                // depender do id numérico da Meta. Nem todo anúncio o tem.
                ref: (ref.ref || '').trim(),
              }
            }
          } catch (_) {}

          // -----------------------------------------------------------------
          // CÓDIGO DE ANÚNCIO NO TEXTO — quando a Meta NÃO manda `referral`
          //
          // O anúncio desta escola não é Click-to-WhatsApp nativo: a Meta não
          // envia o bloco `referral`, então todo lead entrava como "outro" e a
          // mídia paga ficava invisível (medido em 14 e 18/11/2026).
          //
          // Aqui o CRM resolve sozinho, sem depender da Meta: o anúncio aponta
          // para um link wa.me com um código no texto pré-preenchido, e este
          // bloco lê o código na primeira mensagem.
          //
          // Formatos aceitos (o que a pessoa envia vem do link):
          //   AD-VERAO2027     → ad_ref = VERAO2027
          //   #VERAO2027       → ad_ref = VERAO2027
          //   ref:VERAO2027    → ad_ref = VERAO2027
          //
          // O código é REMOVIDO do texto antes de registrar: ninguém deve ver
          // "AD-VERAO2027" no histórico. Se o texto era só o código, registra
          // um "oi" — a pessoa clicou no anúncio e o primeiro contato tem de
          // ser fala real, não um eco de código.
          // -----------------------------------------------------------------
          let codigoAnuncio = ''
          let textoLimpo = text
          try {
            const padroes = [
              // Flag `i`: o link pode ir em minúsculo ("ad-verao2027") e a
              // pessoa digita como quiser. Guarda-se sempre em maiúsculo.
              /(?:^|\s)AD-([A-Za-z0-9]{2,20})(?=\s|$)/i,
              /(?:^|\s)#([A-Za-z0-9]{3,20})(?=\s|$)/,
              /(?:^|\s)ref:([A-Za-z0-9]{2,20})(?=\s|$)/i,
            ]
            for (let p = 0; p < padroes.length; p++) {
              const achou = text.match(padroes[p])
              if (achou && achou[1]) {
                codigoAnuncio = achou[1].toUpperCase()
                textoLimpo = text
                  .replace(achou[0], ' ')
                  .replace(/\s{2,}/g, ' ')
                  .trim()
                break
              }
            }
            // Texto que era só o código: registra como fala simples.
            if (codigoAnuncio && textoLimpo.length < 2) textoLimpo = 'oi'
          } catch (_) {
            codigoAnuncio = ''
            textoLimpo = text
          }

          // SEM CÓDIGO: reconhecer pela FRASE do link do anúncio
          //
          // O anúncio que já está no ar usa:
          //   wa.me/556131999680?text=Olá! Vim pelo anúncio e quero conhecer a
          //   Escola Paradiso.
          // O texto pré-preenchido não tem código nenhum, então o lead entrava
          // como "outro". Aqui a frase é reconhecida como origem de anúncio.
          //
          // Não é tão preciso quanto um código (não diz DE QUAL anúncio veio),
          // mas responde à pergunta que importa — "esse lead veio de anúncio?" —
          // e funciona para o que já está publicado, sem precisar reeditar
          // nada no gerenciador da Meta.
          //
          // A marca é gravada em `ad_ref` como "LINK-ANUNCIO" para não ser
          // confundida com código de peça específica.
          if (!adInfo && !codigoAnuncio) {
            const tMin = ('' + textoLimpo).toLowerCase()

            // Cada anúncio no ar tem a SUA frase pré-preenchida. Reconhecer a
            // frase é o que permite separar as peças sem editar nada na Meta.
            //
            // Links confirmados pelo Alfredo em 18/11/2026:
            //   Berçário   "...Tenho um bebê e quero conhecer a turma do
            //              Berçário da Escola Paradiso."
            //   Escola     "...Vim pelo anúncio e quero conhecer a Escola
            //              Paradiso."
            //
            // A ordem importa: a frase do Berçário também contém "quero
            // conhecer", então ela é testada primeiro.
            let refFrase = ''
            if (tMin.indexOf('berçário') !== -1 || tMin.indexOf('bercario') !== -1) {
              refFrase = 'LINK-BERCARIO'
            } else if (tMin.indexOf('conhecer a escola') !== -1) {
              refFrase = 'LINK-ESCOLA'
            } else if (
              tMin.indexOf('vim pelo anúncio') !== -1 ||
              tMin.indexOf('vim pelo anuncio') !== -1 ||
              tMin.indexOf('vi o anúncio') !== -1 ||
              tMin.indexOf('vi o anuncio') !== -1 ||
              tMin.indexOf('vim através do anúncio') !== -1 ||
              tMin.indexOf('vim pelo instagram') !== -1 ||
              tMin.indexOf('vim do anúncio') !== -1
            ) {
              refFrase = 'LINK-ANUNCIO'
            }

            if (refFrase) {
              adInfo = {
                ad_id: '',
                ad_headline: '',
                ad_source_url: '',
                ad_body: '',
                ctwa_clid: '',
                source_type: 'frase_do_link',
                ref: refFrase,
              }
            }
          }

          // Sem `referral` da Meta, mas com código no link: é anúncio.
          // `ad_id` fica vazio de propósito — o código é a chave, e inventar
          // um id numérico faria relatório apontar para anúncio inexistente.
          if (!adInfo && codigoAnuncio) {
            adInfo = {
              ad_id: '',
              ad_headline: '',
              ad_source_url: '',
              ad_body: '',
              ctwa_clid: '',
              source_type: 'link_codigo',
              ref: codigoAnuncio,
            }
          }

          // -----------------------------------------------------------------
          // Rastro de chegada + anúncio
          //
          // Sem esta linha não havia como responder "o anúncio está chegando?"
          // sem abrir o banco: o log só mostrava o POST do webhook, igual para
          // recibo de status e para mensagem de família. Agora cada mensagem
          // recebida deixa uma linha com o telefone e se veio de anúncio.
          // Não grava conteúdo de mensagem — só o identificador do anúncio.
          // -----------------------------------------------------------------
          try {
            console.log(
              'Webhook WhatsApp: mensagem de ' +
                toE164(base) +
                ' | anuncio: ' +
                (adInfo && adInfo.ad_id
                  ? adInfo.ad_id
                  : adInfo && adInfo.ref
                    ? 'codigo ' + adInfo.ref
                    : 'sem referral') +
                ' | time: ' +
                teamId,
            )
          } catch (_) {}

          // -----------------------------------------------------------------
          // 4. Registro na conversa (Run 20b: ramo único, SEM motor de bot)
          // -----------------------------------------------------------------
          // Mensagem recente ou reenvio antigo da fila da Meta?
          //
          // Falha de entrega pode ser reenviada por até 7 dias. Mensagem com
          // mais de 12 horas é reenvio: registra no CRM, sem resposta.
          // Timestamp da Meta vem em segundos, como texto.
          let recente = true
          try {
            const tsSeg = parseInt(('' + (msg.timestamp || '')).replace(/\D/g, ''), 10)
            if (tsSeg > 0) {
              const idadeHoras = (Date.now() / 1000 - tsSeg) / 3600
              recente = idadeHoras <= 12
              if (!recente) {
                console.log(
                  'Webhook WhatsApp: mensagem antiga (' +
                    Math.round(idadeHoras) +
                    'h) — registrada sem resposta automática.',
                )
              }
            }
          } catch (_) {}

          // REAÇÃO / TIPO DESCONHECIDO: só registro, sem resposta automática.
          // Grava no histórico da conversa e segue para a próxima mensagem.
          // Run 20b: ramo ÚNICO de registro — TODAS as mensagens recebidas
          // (texto, mídia, reação, tipo desconhecido), sem chamar motor algum.
          {
            try {
              const telReg = toE164(base)
              let convReg = null
              try {
                // -----------------------------------------------------------------
                // CASAMENTO DO TELEFONE — O NONO DÍGITO (25/11/2026)
                //
                // DEFEITO QUE CRIOU CONVERSA DUPLICADA (caso Vitória):
                // o mesmo celular aparece em DUAS grafias no banco —
                //   +55 61 98233-6362  (12 dígitos, sem o nono)   → criada 13:39
                //   +55 61 99823-36362 (13 dígitos, com o nono)   → criada 13:34
                // A escola mandou o template pela conversa de 13 dígitos; a
                // família respondeu e o webhook comparou só os 9 ÚLTIMOS
                // dígitos: "182336362" (sem nono) ≠ "982336362" (com nono).
                // Não casou, então criou OUTRA conversa — vazia, sem histórico,
                // sem vínculo: aparecia na lista e não abria na janela.
                //
                // Correção: compara 9 dígitos E 8 dígitos. Os 8 finais são
                // iguais nas duas grafias ("82336362") e é exatamente o critério
                // que o resto deste arquivo já usa nos avisos de status.
                // -----------------------------------------------------------------
                const soDigitos = (p) => ('' + (p || '')).replace(/\D/g, '')
                const chave9 = (d) => (d.length > 9 ? d.slice(-9) : d)
                const chave8 = (d) => (d.length > 8 ? d.slice(-8) : d)
                const digitosReg = soDigitos(telReg)
                const reg9 = chave9(digitosReg)
                const reg8 = chave8(digitosReg)
                const achadasReg = $app.findRecordsByFilter(
                  'whatsapp_conversations',
                  'team = {:t} && deleted_at = ""',
                  '-last_message_at',
                  300,
                  0,
                  { t: teamId },
                )
                let por8 = null
                for (let ir = 0; ir < achadasReg.length; ir++) {
                  const telC = soDigitos(achadasReg[ir].getString('phone_number'))
                  if (!telC) continue
                  // 1º critério, o mais forte: 9 dígitos iguais.
                  if (reg9 && chave9(telC) === reg9) {
                    convReg = achadasReg[ir]
                    break
                  }
                  // 2º critério: 8 dígitos iguais — pega a divergência do nono.
                  if (!por8 && reg8 && chave8(telC) === reg8) {
                    por8 = achadasReg[ir]
                  }
                }
                if (!convReg && por8) {
                  convReg = por8
                  console.log(
                    'Webhook WhatsApp: conversa casada pelos 8 últimos dígitos ' +
                      '(divergência do nono dígito) — ' +
                      convReg.id +
                      ' tel=' +
                      ('' + convReg.getString('phone_number')).replace(/\D/g, '').slice(-4),
                  )
                }
              } catch (errCasa) {
                console.log('Webhook WhatsApp: falha ao casar conversa: ' + errCasa.message)
              }
              if (!convReg && msg.type === 'reaction' && msg.reaction) {
                // Reação de número sem conversa conhecida: não há bolha
                // alguma para ancorar — não cria conversa vazia.
                console.log(
                  'Webhook WhatsApp: reação de número sem conversa — nada para ancorar (' +
                    telReg +
                    ').',
                )
                processed++
                continue
              }
              if (!convReg) {
                // Run 16 — NASCE COM ORIGEM E NOME: a Meta conta a janela de
                // 24h POR NÚMERO de WhatsApp, e a conversa criada na pausa
                // não pode nascer sem o phone_number_id de onde a mensagem
                // ENTROU (caso Tiago 25/11: conversa nova com origem vazia →
                // resposta do atendente saía pelo número da config → erro
                // 131047 "re-engagement message" com janela correta). Nomes:
                // display_name = nome da família na tela; profile_name = nome
                // do perfil do WhatsApp que a Meta mandou.
                const convColReg = $app.findCollectionByNameOrId('whatsapp_conversations')
                convReg = new Record(convColReg)
                convReg.set('team', teamId)
                convReg.set('phone_number', '+' + telReg)
                if (phoneNumberId) convReg.set('phone_number_id', phoneNumberId)
                if (profileName) convReg.set('display_name', profileName)
                if (profileName) convReg.set('profile_name', profileName)
                convReg.set('family_name', profileName || 'Contato +' + telReg)
                // 'bot' NÃO existe no select (bot_active | human_takeover |
                // closed | waiting_family): o save falhava com "Invalid value
                // bot" e a conversa nova nunca era gravada.
                convReg.set('status', 'bot_active')
                // RUN 22 — NASCE COM HISTÓRICO COMPLETO: o campo json de uma
                // conversa nova, sem valor explícito, nascia como [0] (literal)
                // — a primeira mensagem da família sobrevivia só em
                // last_message e a janela abria vazia (casos reais 25/11:
                // Maria Soledade m2a2y5cf0etxjvx, Bruno Carvalho
                // tktj1rtd62pxbgz). Aqui o histórico já nasce com a bolha da
                // primeira mensagem no formato padrão (mesmo schema das outras
                // conversas: sender, text, timestamp, direction, sender_name,
                // wamid, origem), message_count=1 e last_message consistente.
                // Nunca [0].
                convReg.set('messages_history', '[]') // valor provisório: a bolha entra logo abaixo, no histReg.push
                convReg.set('message_count', 0)
              }
              // Run 16 — CONVERSA EXISTENTE SEM ORIGEM: conversas nascidas no
              // ramo de pausa antes desta correção (e quaisquer outras sem o
              // campo) recebem agora o phone_number_id de onde a mensagem
              // ENTROU — a resposta do atendente sai por ele.
              //
              // Run 18 — APRENDIZADO DE ORIGEM: uma origem INFERIDA (reparo
              // manual, caso Tiago 25/11) nunca sobrevive a uma entrada real.
              // Se a mensagem da família entrou por número DIFERENTE do
              // gravado, o número real da entrada vence — e a correção fica
              // logada. Sem isso o envio sai pelo número errado e a Meta
              // devolve 131047 (janela de 24h é POR número).
              if (phoneNumberId) {
                const origemAtual = convReg.getString('phone_number_id') || ''
                if (!origemAtual) {
                  convReg.set('phone_number_id', phoneNumberId)
                  console.log(
                    'Webhook WhatsApp (pausa): origem preenchida com o número da entrada (' +
                      phoneNumberId +
                      ') na conversa ' +
                      convReg.id +
                      '.',
                  )
                } else if (origemAtual !== phoneNumberId) {
                  convReg.set('phone_number_id', phoneNumberId)
                  console.log(
                    'Webhook WhatsApp (pausa): origem CORRIGIDA de ' +
                      origemAtual +
                      ' para ' +
                      phoneNumberId +
                      ' (número real da entrada) na conversa ' +
                      convReg.id +
                      '.',
                  )
                }
              }
              const histReg = lerHistConv(convReg.get('messages_history'))
              if (!Array.isArray(histReg)) throw new Error('histórico inválido')
              // Run 15: a GRAVAÇÃO deste ramo agora é JSON.stringify(histRegFinal)
              // (string, como o PocketBase exige) — gravar array de objetos no
              // campo json devolvia "Must be a valid json value" e a mensagem da
              // família era PERDIDA (comprovado 25/11: 556192176217, 556196313897).
              // REAÇÃO ANCORADA NA MENSAGEM-ALVO (padrão WhatsApp): o emoji
              // mora NA bolha que foi reagida — e em mais lugar nenhum.
              // O payload da Meta traz o id da mensagem-alvo em
              // `reaction.message_id` (referência oficial do webhook de
              // reaction) — tolerância para `reaction.key.id`/`wamid`. Regras:
              // a última reação vence; reagir de novo com o MESMO emoji remove;
              // payload SEM emoji = contato removeu a reação da bolha.
              // O campo json chega como BYTES — lerHistConv já decodifica UTF-8.
              if (msg.type === 'reaction' && msg.reaction) {
                const wamidAlvo = (
                  msg.reaction.message_id ||
                  (msg.reaction.key && msg.reaction.key.id) ||
                  msg.reaction.wamid ||
                  ''
                )
                  .toString()
                  .trim()
                const emojiReacao = (msg.reaction.emoji || '').trim()
                if (wamidAlvo) {
                  const sufixo = wamidAlvo.length > 14 ? wamidAlvo.slice(-14) : ''
                  let ancorada = false
                  for (let ar = histReg.length - 1; ar >= 0; ar--) {
                    const mm = histReg[ar]
                    if (!(mm && typeof mm === 'object' && mm.wamid)) continue
                    const igual =
                      mm.wamid === wamidAlvo ||
                      (sufixo !== '' && ('' + mm.wamid).slice(-14) === sufixo)
                    if (!igual) continue
                    if (!emojiReacao) {
                      // REMOÇÃO: contato tirou a reação — some da bolha.
                      if (mm.reaction) {
                        delete mm.reaction
                        console.log(
                          'Webhook WhatsApp: reação removida da mensagem …' + sufixo + '.',
                        )
                      } else {
                        console.log(
                          'Webhook WhatsApp: remoção de reação sem reação anterior (…' +
                            sufixo +
                            ').',
                        )
                      }
                    } else if (mm.reaction === emojiReacao) {
                      delete mm.reaction
                      console.log(
                        'Webhook WhatsApp: reação ' +
                          emojiReacao +
                          ' removida (mesmo emoji de novo).',
                      )
                    } else {
                      mm.reaction = emojiReacao
                      console.log(
                        'Webhook WhatsApp: reação ' +
                          emojiReacao +
                          ' ancorada na mensagem …' +
                          sufixo,
                      )
                    }
                    ancorada = true
                    break
                  }
                  if (!ancorada) {
                    console.log(
                      'Webhook WhatsApp: mensagem-alvo da reação não achada no histórico (…' +
                        sufixo +
                        ').',
                    )
                  }
                }
              }
              // REAÇÃO: só o campo `reaction` na bolha alvo (gravado acima) —
              // nenhuma entrada nova no fim do feed e nenhum last_message.
              const ehReacaoMsg = msg.type === 'reaction' && msg.reaction
              if (!ehReacaoMsg) {
                // RUN 18b — MÍDIA RECEBIDA NA PAUSA: imagem/áudio/documento
                // chegavam aqui como bolha só de texto ("Enviei uma imagem") —
                // o download do binário morava no motor (simulate-incoming),
                // que NÃO é chamado quando automations_enabled=false (casos
                // Alfredo 5h5y7pf4fr54lzg e Jordana tr43myggjn25a2t, 25/11).
                // Mesma rotina Graph API do motor (mesmos guardas: Uint8Array
                // nativo 0–255, verificação dos primeiros 16 bytes, discard de
                // binário virado texto; falha => bolha nasce SEM media_url,
                // nunca quebra o registro).
                let bolhaReg = {
                  sender: 'family',
                  text: text,
                  timestamp: new Date().toISOString(),
                  direction: 'in',
                  sender_name: profileName || '',
                  // RUN 22 — bolha no formato padrão (mesmo schema das outras
                  // conversas): wamid para tique/casamento, origem/número e
                  // status de entrega. Antes a bolha nascia sem wamid nem
                  // origem, e a primeira mensagem sobrevivia só em
                  // last_message (casos Maria/Bruno/Camille).
                  wamid: ('' + (msg.id || '')).trim(),
                  origem: phoneNumberId || '',
                }
                const blocoMidiaReg =
                  midiaRepassada.length > 0 && midiaRepassada[0] ? midiaRepassada[0] : null
                if (blocoMidiaReg && !(blocoMidiaReg.media_id || '').trim() && blocoMidiaReg.kind) {
                  // RUN 21 — ETIQUETA NÃO TEXTUAL (Figurinha/Localização/…):
                  // sem mídia para baixar; bolha nasce com kind para a janela
                  // renderizar etiqueta, não fala do contato.
                  bolhaReg = Object.assign({}, bolhaReg, { kind: blocoMidiaReg.kind })
                }
                if (blocoMidiaReg && (blocoMidiaReg.media_id || '').trim() && teamId) {
                  const kindReg = blocoMidiaReg.kind || ''
                  const mimeReg = (blocoMidiaReg.mime_type || '').trim()
                  const nomeArqReg =
                    (blocoMidiaReg.filename || '').trim() ||
                    (kindReg === 'image'
                      ? 'imagem-familia.jpg'
                      : kindReg === 'audio'
                        ? 'audio-familia.ogg'
                        : 'documento-familia')
                  try {
                    // Token: secrets → env → whatsapp_settings (mesmo padrão do
                    // simulate-incoming e do send-media).
                    let tokenReg = ''
                    try {
                      tokenReg = ($secrets.get('WHATSAPP_TOKEN') || '').trim()
                    } catch (_) {}
                    if (!tokenReg) tokenReg = ($os.getenv('WHATSAPP_TOKEN') || '').trim()
                    if (!tokenReg) {
                      const listaTok = $app.findRecordsByFilter(
                        'whatsapp_settings',
                        "access_token != ''",
                        '-updated',
                        1,
                        0,
                      )
                      if (listaTok.length > 0) tokenReg = listaTok[0].getString('access_token')
                    }
                    if (tokenReg) {
                      // 1) GET /<media_id> → url de download (válida 5 min)
                      const infoReg = $http.send({
                        url:
                          'https://graph.facebook.com/v21.0/' +
                          ('' + blocoMidiaReg.media_id).trim(),
                        method: 'GET',
                        headers: { Authorization: 'Bearer ' + tokenReg },
                        timeout: 30,
                      })
                      let urlDownReg = ''
                      try {
                        urlDownReg = '' + ((infoReg.json || {}).url || '')
                      } catch (_) {}
                      if (urlDownReg) {
                        // 2) GET na url do binário (Authorization exigido)
                        const binReg = $http.send({
                          url: urlDownReg,
                          method: 'GET',
                          headers: { Authorization: 'Bearer ' + tokenReg },
                          timeout: 60,
                        })
                        // Uint8Array NATIVO byte a byte — string JS goja
                        // recodificava em UTF-8 e corrompia todo byte >= 128
                        // (PDF em branco, JPEG que não abre; padrão do motor).
                        let bytesReg = null
                        if (
                          binReg.body &&
                          typeof binReg.body === 'object' &&
                          binReg.body.length !== undefined &&
                          typeof binReg.body !== 'string'
                        ) {
                          const nReg = binReg.body.length | 0
                          bytesReg = new Uint8Array(nReg)
                          for (let iR = 0; iR < nReg; iR++) bytesReg[iR] = binReg.body[iR] & 0xff
                        } else if (typeof binReg.body === 'string') {
                          bytesReg = new Uint8Array(binReg.body.length)
                          for (let iR = 0; iR < binReg.body.length; iR++)
                            bytesReg[iR] = binReg.body.charCodeAt(iR) & 0xff
                        }
                        if (bytesReg && bytesReg.length > 0) {
                          // Verificação: primeiros 16 bytes (mesma do motor).
                          const partReg = []
                          const nPrev = Math.min(16, bytesReg.length)
                          for (let iR = 0; iR < nPrev; iR++) partReg.push('' + bytesReg[iR])
                          console.log(
                            'Webhook WhatsApp (pausa): midia recebida, primeiros bytes=' +
                              partReg.join(',') +
                              ' (total=' +
                              bytesReg.length +
                              ')',
                          )
                          // Anti-corrupção (mesma do motor): primeiros bytes
                          // dígito-vírgula-dígito = binário virou texto — descarta.
                          const corrompidoReg =
                            bytesReg.length > 3 &&
                            bytesReg[0] >= 0x30 &&
                            bytesReg[0] <= 0x39 &&
                            bytesReg[1] === 0x2c &&
                            bytesReg[2] >= 0x30 &&
                            bytesReg[2] <= 0x39 &&
                            bytesReg[3] === 0x2c
                          if (corrompidoReg) {
                            console.log(
                              'Webhook WhatsApp (pausa): binário corrompido (conteúdo virou texto de números) — descartado: ' +
                                nomeArqReg,
                            )
                          } else {
                            const colMidReg = $app.findCollectionByNameOrId('whatsapp_media_files')
                            const recMidReg = new Record(colMidReg)
                            recMidReg.set('team', teamId)
                            if (convReg.id) recMidReg.set('conversation', convReg.id)
                            recMidReg.set(
                              'mime',
                              mimeReg ||
                                (kindReg === 'image'
                                  ? 'image/jpeg'
                                  : kindReg === 'audio'
                                    ? 'audio/ogg'
                                    : 'application/pdf'),
                            )
                            recMidReg.set('filename', nomeArqReg)
                            recMidReg.set('direction', 'in')
                            recMidReg.set('meta_media_id', ('' + blocoMidiaReg.media_id).trim())
                            recMidReg.set('file', $filesystem.fileFromBytes(bytesReg, nomeArqReg))
                            $app.save(recMidReg)
                            // Nome REAL gravado: o PocketBase renomeia com sufixo
                            // aleatório — o nome original dava 404 na bolha.
                            const nomeGravReg = recMidReg.getString('file') || nomeArqReg
                            let baseMidReg = ''
                            try {
                              baseMidReg = ($app.settings().meta.appUrl || '').replace(/\/+$/, '')
                            } catch (_) {
                              baseMidReg = ''
                            }
                            if (!baseMidReg)
                              baseMidReg =
                                'https://crm-de-vendas-comercial-5ac50.shrd02.internal.goskip.dev'
                            const urlMidReg =
                              baseMidReg +
                              '/api/files/' +
                              colMidReg.id +
                              '/' +
                              recMidReg.id +
                              '/' +
                              encodeURIComponent(nomeGravReg)
                            bolhaReg = Object.assign({}, bolhaReg, {
                              kind: kindReg,
                              mime: mimeReg,
                              filename: nomeArqReg,
                              media_id: recMidReg.id,
                              media_url: urlMidReg,
                              wamid: wamidMsg || '',
                            })
                            console.log(
                              'Webhook WhatsApp (pausa): mídia baixada e gravada (' +
                                kindReg +
                                ') na conversa ' +
                                convReg.id +
                                ' — ' +
                                recMidReg.id,
                            )
                          }
                        }
                      }
                    } else {
                      console.log(
                        'Webhook WhatsApp (pausa): mídia recebida sem token — bolha registrada sem arquivo (' +
                          kindReg +
                          ').',
                      )
                    }
                  } catch (errMidReg) {
                    console.log(
                      'Webhook WhatsApp (pausa): falha ao baixar mídia recebida: ' +
                        errMidReg.message,
                    )
                  }
                }
                histReg.push(bolhaReg)
              }
              // Run 15 — LAST_INBOUND_AT NO RAMO DE REGISTRO: o caminho normal
              // (motor) seta, mas este ramo (automations_enabled=false) nunca
              // setava — o relógio da família congelava e o cron de reengajamento
              // encerrava conversa com fala recente (caso Poliana, 24/11).
              // Reação NÃO entra (é só bolha, não é fala da família) e
              // last_message_at já é setado adiante junto com last_message.
              // Formato = formato do motor (whatsapp_simulate_incoming.js):
              // "AAAA-MM-DD HH:MM:SSZ"; nunca regride o relógio.
              if (!ehReacaoMsg) {
                try {
                  const agoraReg = new Date().toISOString()
                  const pbAgora = agoraReg.replace('T', ' ').substring(0, 19) + 'Z'
                  const agoraMs = new Date(agoraReg).getTime()
                  const atualLi = convReg.getString('last_inbound_at') || ''
                  const tAtual = atualLi ? new Date(atualLi.replace(' ', 'T')).getTime() : 0
                  if (!tAtual || agoraMs >= tAtual) {
                    convReg.set('last_inbound_at', pbAgora)
                  }
                } catch (errRel) {
                  console.log(
                    'Webhook WhatsApp: falha ao atualizar last_inbound_at da conversa: ' +
                      errRel.message,
                  )
                }
                // RUN 21 — REABERTURA AUTOMÁTICA: conversa fechada/arquivada
                // que RECEBE mensagem da família volta a ficar aberta. Casos
                // reais (25/11): Família Voar (mensagem 19:36 gravada em
                // conversa 'closed' — ninguém viu na aba abertas) e Vitória.
                // Regra: status 'closed' → 'bot_active' com handoff_reason
                // vazio. Reação NÃO reabre (não é fala do contato).
                if (convReg.getString('status') === 'closed') {
                  convReg.set('status', 'bot_active')
                  convReg.set('handoff_reason', '')
                  console.log(
                    'Webhook WhatsApp: conversa ' +
                      convReg.id +
                      ' REABERTA (recebeu mensagem com status closed).',
                  )
                }
              }
              // MÍDIA RECEBIDA SEM VÍNCULO (backfill em linha): mídia de
              // ENTRADA gravada com conversation vazio (contato novo — a
              // conversa ainda não existia quando o arquivo foi salvo) fica
              // órfã e a bolha abria com erro. Com esta mensagem a conversa
              // já existe: casa pelo media_id da Meta gravado na bolha e
              // preenche a conversa + meta_media_id que faltaram.
              if (midiaRepassada.length > 0) {
                const bloco = midiaRepassada[0]
                const mid = (bloco.media_id || '').trim()
                if (mid) {
                  try {
                    const orphan = $app.findRecordsByFilter(
                      'whatsapp_media_files',
                      "team = {:t} && direction = 'in' && conversation = '' && meta_media_id = {:mid}",
                      '-created',
                      1,
                      0,
                      { t: teamId, mid: mid },
                    )
                    if (orphan.length > 0) {
                      const recOrphan = orphan[0]
                      recOrphan.set('conversation', convReg.id)
                      $app.save(recOrphan)
                      console.log(
                        'Webhook WhatsApp: mídia órfã ' +
                          recOrphan.id +
                          ' vinculada à conversa ' +
                          convReg.id,
                      )
                    }
                  } catch (errOrf) {
                    console.log(
                      'Webhook WhatsApp: backfill de mídia órfã falhou: ' + errOrf.message,
                    )
                  }
                }
              }
              const histRegFinal =
                histReg.length > 60 ? histReg.slice(histReg.length - 60) : histReg
              if (!ehReacaoMsg) {
                convReg.set('last_message', text)
                convReg.set('last_message_at', new Date().toISOString())
              }
              convReg.set('message_count', histRegFinal.length)
              // Run 15 — GRAVAÇÃO COMO STRING: o campo json do PocketBase só
              // aceita texto nesta JSVM; gravar o array de objetos devolvia
              // "Must be a valid json value" e a mensagem da família era
              // PERDIDA (comprovado 25/11: ...76217, ...13897). Mesmo formato
              // do caminho normal e do cron (JSON.stringify).
              convReg.set('messages_history', JSON.stringify(histRegFinal))
              $app.save(convReg)
              // R12f — VÍNCULO CONTATO↔CONVERSA: se o contato deste remetente
              // foi CRIADO nesta iteração, grava em source_refs a referência
              // da conversa de origem no MESMO formato do contatosImport.ts
              // (string "origem:refId", contatosImport.ts:96/:121) — aqui:
              // "conversa:<id>". O vínculo entra aqui e não na criação porque
              // a conversa só é casada/criada no bloco de registro, DEPOIS de
              // garantirContato. Falha aqui NUNCA derruba o registro da
              // mensagem (try/catch próprio).
              if (contatoCriadoAgora) {
                try {
                  // Ler em qualquer forma que a JSVM entregue (mesma lição do
                  // lerPhones: json pode chegar como BYTES, array de números).
                  let refsAtuais = []
                  const rawRefs = contatoCriadoAgora.get('source_refs')
                  if (
                    Array.isArray(rawRefs) &&
                    rawRefs.length > 0 &&
                    typeof rawRefs[0] === 'number'
                  ) {
                    const p = JSON.parse(decodificarBytesContatos(rawRefs))
                    if (Array.isArray(p)) refsAtuais = p
                  } else if (Array.isArray(rawRefs)) refsAtuais = rawRefs
                  else if (typeof rawRefs === 'string' && rawRefs) {
                    const p = JSON.parse(rawRefs)
                    if (Array.isArray(p)) refsAtuais = p
                  } else if (rawRefs instanceof ArrayBuffer) {
                    const p = JSON.parse(new TextDecoder('utf-8').decode(rawRefs))
                    if (Array.isArray(p)) refsAtuais = p
                  }
                  const refConv = 'conversa:' + convReg.id
                  if (refsAtuais.indexOf(refConv) === -1) {
                    contatoCriadoAgora.set('source_refs', refsAtuais.concat([refConv]))
                    $app.save(contatoCriadoAgora)
                    contatoCriadoAgora = null
                  }
                } catch (errRef) {
                  console.log(
                    'Webhook WhatsApp: falha ao gravar source_refs do contato criado: ' +
                      errRef.message,
                  )
                }
              }
            } catch (errReg) {
              console.log(
                'Webhook WhatsApp: falha ao registrar ' + (msg.type || 'evento') + ':',
                errReg.message,
              )
            }
            processed++
          }
        }
      }
    }

    // A Meta exige 200 rápido; erros internos já foram logados acima
    return e.json(200, { status: 'ok', processed: processed, results: results })
  } catch (err) {
    console.log('Erro no webhook do WhatsApp:', err.message)
    return e.json(200, { status: 'error', error: err.message })
  }
})
