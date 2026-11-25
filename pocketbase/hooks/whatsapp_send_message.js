// Endpoint for sending WhatsApp messages via Meta WhatsApp Cloud API
// POST /backend/v1/whatsapp/send-message
// Body: { phone: string, message: string, team_id?: string, name?: string,
//         assinatura?: boolean }
//
// ASSINATURA DO OPERADOR: quando `assinatura: true` (SÓ o envio manual pelo
// inbox manda essa flag), o texto entregue à Meta sai como
//   `*Escola Paradiso - {nome do operador}:*\n{mensagem}`
// — o `*...*` rende negrito no WhatsApp e a quebra de linha deixa a
// assinatura na 1ª linha e a mensagem a partir da 2ª. Bot de IA, cron de
// reengajamento e demais chamadores NÃO mandam a flag e não recebem
// assinatura. O histórico (messages_history) guarda a mensagem ORIGINAL,
// sem a assinatura repetida.
routerAdd(
  'POST',
  '/backend/v1/whatsapp/send-message',
  (e) => {
    try {
      const body = e.requestInfo().body || {}
      const rawPhone = (body.phone || body.contact_phone || body.phone_number || '').trim()
      const message = (body.message || '').trim()
      const teamId = body.team_id || body.team || ''

      if (!rawPhone) {
        return e.json(400, {
          success: false,
          error: 'Número de telefone é obrigatório.',
          code: 'PHONE_REQUIRED',
        })
      }

      if (!message) {
        return e.json(400, {
          success: false,
          error: 'Mensagem de texto é obrigatória.',
          code: 'MESSAGE_REQUIRED',
        })
      }

      // 1. Resolve token and phone_number_id.
      //
      // SECRET primeiro (13/11): o token saiu de `whatsapp_settings`, onde
      // qualquer membro da escola o lia pela API. Ler só de env aqui faria o
      // envio parar de funcionar na primeira mensagem depois da migration.
      // O banco continua como último recurso, para não derrubar quem ainda
      // está migrando.
      let token = ''
      let phoneNumberId = ''
      try {
        token = ($secrets.get('WHATSAPP_TOKEN') || '').trim()
      } catch (_) {}

      // A janela de 24h da Meta é POR NÚMERO (erro 131047 quando fechada).
      // Ordem de prioridade do número por onde a resposta SAI:
      //   a) via_phone_number_id no corpo da chamada (motor do bot);
      //   b) o phone_number_id registrado na conversa — é o número que
      //      RECEBEU a última mensagem da família, então é o único em que a
      //      janela de 24h com certeza está aberta (caso Carvalho 20/11:
      //      escreveu no fixo e a resposta saía pelo celular → 131047);
      //   c) fallback atual: secret FAMILIA → secret principal → banco.
      // O casamento da conversa usa os últimos 9 dígitos, igual ao bloco de
      // histórico pós-envio (linhas ~150-172).
      if (!phoneNumberId) {
        try {
          const digitsPrioridade = ('' + rawPhone).replace(/\D/g, '')
          const chavePrioridade =
            digitsPrioridade.length > 9 ? digitsPrioridade.slice(-9) : digitsPrioridade
          if (teamId && chavePrioridade) {
            const convsPrioridade = $app.findRecordsByFilter(
              'whatsapp_conversations',
              'team = {:t}',
              '-created',
              300,
              0,
              { t: teamId },
            )
            for (let i = 0; i < convsPrioridade.length; i++) {
              const telPrioridade = (convsPrioridade[i].getString('phone_number') || '').replace(
                /\D/g,
                '',
              )
              const chaveTelPrioridade =
                telPrioridade.length > 9 ? telPrioridade.slice(-9) : telPrioridade
              if (chaveTelPrioridade && chaveTelPrioridade === chavePrioridade) {
                const pid = (convsPrioridade[i].getString('phone_number_id') || '').trim()
                if (pid) phoneNumberId = pid
                break
              }
            }
          }
        } catch (_) {}
      }
      if (!phoneNumberId) {
        try {
          phoneNumberId =
            ($secrets.get('WHATSAPP_PHONE_NUMBER_ID_FAMILIA') || '').trim() ||
            ($secrets.get('WHATSAPP_PHONE_NUMBER_ID') || '').trim()
        } catch (_) {}
      }
      if (!token) token = ($os.getenv('WHATSAPP_TOKEN') || '').trim()
      if (!phoneNumberId) phoneNumberId = ($os.getenv('WHATSAPP_PHONE_NUMBER_ID') || '').trim()

      if (!token || !phoneNumberId) {
        try {
          let settingsRec = null
          if (teamId) {
            const list = $app.findRecordsByFilter(
              'whatsapp_settings',
              `team = '${teamId}'`,
              '-updated',
              1,
              0,
            )
            if (list.length > 0) settingsRec = list[0]
          }
          if (!settingsRec) {
            const listAll = $app.findRecordsByFilter(
              'whatsapp_settings',
              "access_token != '' && phone_number_id != ''",
              '-updated',
              1,
              0,
            )
            if (listAll.length > 0) settingsRec = listAll[0]
          }

          if (settingsRec) {
            if (!token) token = settingsRec.getString('access_token')
            if (!phoneNumberId) phoneNumberId = settingsRec.getString('phone_number_id')
          }
        } catch (_) {}
      }

      if (!token || !phoneNumberId) {
        return e.json(400, {
          success: false,
          error:
            'Credenciais do WhatsApp Oficial da Meta não configuradas no servidor (WHATSAPP_TOKEN ou WHATSAPP_PHONE_NUMBER_ID ausentes). Configure na aba WhatsApp Oficial em Configurações.',
          code: 'META_CREDENTIALS_NOT_CONFIGURED',
        })
      }

      // Helper function to clean phone number to standard digits
      const cleanDigits = (p) => {
        if (!p) return ''
        return ('' + p).replace(/\D/g, '')
      }

      // ---------------------------------------------------------------------
      // ASSINATURA DO OPERADOR (só envio manual pelo inbox)
      //
      // O composer do inbox manda `assinatura: true` junto com o nome do
      // operador (sender_name). O texto ENTREGUE à Meta recebe no início
      // `*Escola Paradiso - {nome}:*` e a mensagem começa na linha seguinte
      // (`\n`) — negrito só na assinatura. O histórico do CRM continua com a
      // mensagem ORIGINAL: a bolha interna não repete a assinatura, o nome do
      // operador já aparece no rodapé dela.
      //
      // Bot de IA, cron de reengajamento e respostas automáticas não mandam
      // a flag e não são assinados. Bot antigo do cliente que já mandava
      // `sender: 'bot'` também é respeitado: sem assinatura.
      // ---------------------------------------------------------------------
      const querAssinatura =
        (body.assinatura === true || body.assinatura === 'true') &&
        (body.sender || 'human') !== 'bot'
      let textoEntregue = message
      if (querAssinatura) {
        let nomeOperador = (body.sender_name || '').trim()
        if (!nomeOperador) {
          try {
            if (e.auth && e.auth.id) nomeOperador = (e.auth.get('name') || '').trim()
          } catch (_) {}
        }
        if (!nomeOperador) {
          try {
            if (e.auth && e.auth.id) nomeOperador = (e.auth.email || '').split('@')[0].trim()
          } catch (_) {}
        }
        if (nomeOperador) {
          // Assinatura e mensagem em LINHAS SEPARADAS: assinatura na 1ª,
          // mensagem a partir da 2ª.
          textoEntregue = '*Escola Paradiso - ' + nomeOperador + ':*\n' + message
        }
      }

      let digits = cleanDigits(rawPhone)
      // Standardize Brazilian numbers with country code 55
      if (digits.length === 10 || digits.length === 11) {
        digits = '55' + digits
      } else if (digits.startsWith('0')) {
        digits = '55' + digits.replace(/^0+/, '')
      }

      // Validação por log: qual número de saída esta tentativa está usando.
      console.log(
        'send-message: usando phone_number_id=' +
          phoneNumberId +
          ' | destinatario ...' +
          digits.slice(-4) +
          ' | time=' +
          (teamId || '-'),
      )

      // Send message via Meta Graph API v21.0
      const graphUrl = 'https://graph.facebook.com/v21.0/' + phoneNumberId + '/messages'

      // TEMPLATE APROVADO (seletor da conversa): body.template = { name,
      // language, params[] }. Vai como type 'template' — funciona fora da
      // janela de 24h. Sem template, segue o envio de texto de sempre.
      const tpl = body.template && typeof body.template === 'object' ? body.template : null
      const metaPayload =
        tpl && tpl.name
          ? {
              messaging_product: 'whatsapp',
              recipient_type: 'individual',
              to: digits,
              type: 'template',
              template: {
                name: '' + tpl.name,
                language: { code: '' + (tpl.language || 'pt_BR') },
                components:
                  Array.isArray(tpl.params) && tpl.params.length > 0
                    ? [
                        {
                          type: 'body',
                          parameters: tpl.params.map((v) => ({ type: 'text', text: '' + v })),
                        },
                      ]
                    : [],
              },
            }
          : {
              messaging_product: 'whatsapp',
              recipient_type: 'individual',
              to: digits,
              type: 'text',
              text: {
                preview_url: false,
                body: textoEntregue,
              },
            }

      const res = $http.send({
        url: graphUrl,
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + token,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(metaPayload),
        timeout: 20,
      })

      const resJson = res.json || {}

      if (res.statusCode >= 200 && res.statusCode < 300) {
        // -----------------------------------------------------------------
        // GRAVA NO HISTÓRICO DO CRM
        //
        // ANTES: o envio só disparava pela Meta. A conversa não aparecia na
        // Central de Conversas — o CRM "não sabia" que a mensagem existiu.
        // Resultado: a secretaria abria a conversa e via só o lado da família.
        //
        // AGORA: toda mensagem enviada com sucesso entra no messages_history,
        // criando a conversa se ainda não existir. O `sender` distingue quem
        // falou: 'bot' (automático) ou 'human' (atendente pelo CRM).
        // -----------------------------------------------------------------
        let conversationId = null
        try {
          if (teamId) {
            const inputDigits = digits
            // CASAMENTO DO TELEFONE — O NONO DÍGITO (25/11/2026)
            //
            // O MESMO celular vive em duas grafias no banco:
            //   +55 61 98233-6362  (12 dígitos, sem o nono)
            //   +55 61 99823-36362 (13 dígitos, com o nono)
            // Comparar só os 9 últimos dígitos NÃO casa esses dois
            // ("182336362" ≠ "982336362") — e o envio então CRIAVA OUTRA
            // CONVERSA em vez de usar a que já existia. Foi assim que o
            // template saiu por uma conversa e a resposta da família abriu
            // outra (caso Vitória, 25/11). Os 8 últimos dígitos são iguais
            // nas duas grafias e resolvem a divergência.
            const ch9 = (d) => (d.length > 9 ? d.slice(-9) : d)
            const ch8 = (d) => (d.length > 8 ? d.slice(-8) : d)
            const chave = ch9(inputDigits)
            const chave8 = ch8(inputDigits)

            // procura a conversa pelo telefone (9 dígitos, caindo para 8)
            let conv = null
            try {
              const achadas = $app.findRecordsByFilter(
                'whatsapp_conversations',
                'team = {:t} && deleted_at = ""',
                '-last_message_at',
                300,
                0,
                { t: teamId },
              )
              let por8 = null
              for (let i = 0; i < achadas.length; i++) {
                const tel = (achadas[i].getString('phone_number') || '').replace(/\D/g, '')
                if (!tel) continue
                if (chave && ch9(tel) === chave) {
                  conv = achadas[i]
                  break
                }
                if (!por8 && chave8 && ch8(tel) === chave8) {
                  por8 = achadas[i]
                }
              }
              if (!conv && por8) conv = por8
            } catch (_) {}

            const convCol = $app.findCollectionByNameOrId('whatsapp_conversations')
            if (!conv) {
              conv = new Record(convCol)
              conv.set('team', teamId)
              conv.set('phone_number', '+' + inputDigits)
              const nome = (body.name || '').trim()
              conv.set('family_name', nome || 'Contato +' + inputDigits)
              conv.set('status', 'human_takeover') // criada por envio manual
            }

            // histórico atual
            // -----------------------------------------------------------------
            // LEITURA CORRETA DO HISTÓRICO (corrigido 17/11/2026)
            //
            // `messages_history` é json e o PocketBase o entrega como BYTES
            // (lista de números). A versão anterior fazia
            // `JSON.parse(JSON.stringify(raw))`, que com bytes vira um array de
            // NÚMEROS. A mensagem nova era empurrada nesse array e gravada
            // assim — cada gravação inflava o campo e a tela mostrava centenas
            // de bolhas vazias com tique na conversa.
            //
            // Agora: decodifica bytes UTF-8 (incluindo emoji, 4 bytes), e
            // grava sempre ARRAY DE OBJETOS.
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
            // Descarta entrada sem texto: era bolha vazia, só o tique.
            hist = hist.filter((m) => m && typeof m === 'object' && ('' + (m.text || '')).trim())

            const agora = new Date().toISOString()
            const quem = (body.sender || '').trim() === 'bot' ? 'bot' : 'human'
            // QUEM ENVIOU DE VERDADE (bug 18/11: toda saída aparecia no inbox
            // como "Alfredo"). O nome vem do próprio frontend, e na falta dele
            // do usuário autenticado na rota (a rota exige auth). Fallback
            // neutro "Secretaria" — nunca um nome inventado.
            let nomeRemetente = (body.sender_name || '').trim()
            if (!nomeRemetente) {
              try {
                if (e.auth && e.auth.id) nomeRemetente = (e.auth.get('name') || '').trim()
              } catch (_) {}
            }
            // wamid da Meta (quando ACEITOU o envio): chave que casa um
            // `statuses: failed` posterior do webhook com ESTA bolha — sem
            // ele, uma falha assíncrona marca a bolha errada.
            let wamidMeta = ''
            try {
              const arrM = resJson.messages
              if (Array.isArray(arrM) && arrM[0] && arrM[0].id) wamidMeta = arrM[0].id
            } catch (_) {}

            // Histórico com a mensagem ORIGINAL (sem a assinatura): a bolha do
            // CRM não repete o "Escola Paradiso - Nome:" — ele já está no
            // rodapé dela (sender_name) e o contato é quem recebe assinado.
            hist.push({
              sender: quem,
              text: message,
              timestamp: agora,
              sender_name: nomeRemetente || 'Secretaria',
              direction: 'out',
              delivered: true,
              // status de entrega (padrão WhatsApp): sent → delivered → read,
              // atualizado pelo webhook a partir dos avisos `statuses` da Meta.
              status: 'sent',
              wamid: wamidMeta,
            })

            // teto de 1 MB do campo json: mantém as últimas 60
            if (hist.length > 60) hist = hist.slice(hist.length - 60)

            conv.set('last_message', message)
            // last_message também sem assinatura: a prévia da lista mostra o
            // texto como a secretaria o escreveu.
            conv.set('last_message_at', agora)
            conv.set('message_count', hist.length)
            conv.set('messages_history', JSON.stringify(hist))
            // Só a mensagem da FAMÍLIA conta como espera. Quando é atendente
            // respondendo, o relógio NÃO anda — senão a conversa parada
            // pareceria atendida.
            if (quem === 'family') conv.set('last_inbound_at', agora)
            // Array de objetos: formato correto do campo json.
            conv.set('messages_history', hist)
            $app.save(conv)
            conversationId = conv.id
          }
        } catch (errHist) {
          // não falha o envio por causa do registro: a mensagem já saiu
          console.log('send-message: falha ao gravar histórico:', errHist.message)
        }

        return e.json(200, {
          success: true,
          provider: 'meta_cloud_api',
          phone_number_id: phoneNumberId,
          recipient: digits,
          conversation_id: conversationId,
          data: resJson,
        })
      }

      // Analyze Meta error codes for clear messages
      const metaError = resJson.error || {}
      const metaErrCode = metaError.code
      const metaErrSubcode = metaError.error_subcode
      const metaErrMsg = metaError.message || 'Falha ao enviar mensagem pela Meta Cloud API'

      // Subcode 2494010 / 131047: 24h customer care window closed
      if (
        metaErrCode === 131047 ||
        metaErrSubcode === 2494010 ||
        metaErrMsg.indexOf('24 hour') !== -1 ||
        metaErrMsg.indexOf('window') !== -1
      ) {
        return e.json(422, {
          success: false,
          code: 'WHATSAPP_WINDOW_CLOSED',
          error:
            'A janela de 24 horas do WhatsApp está fechada para este contato (necessário envio de template aprovado ou o contato mandar mensagem primeiro).',
          details: metaErrMsg,
          meta_error: metaError,
        })
      }

      if (metaErrCode === 190 || res.statusCode === 401) {
        return e.json(401, {
          success: false,
          code: 'AUTH_ERROR',
          error:
            'Token de acesso do WhatsApp da Meta inválido ou expirado. Gere um novo token no painel da Meta Developers.',
          details: metaErrMsg,
        })
      }

      return e.json(res.statusCode || 400, {
        success: false,
        code: 'META_API_ERROR',
        error: metaErrMsg,
        details: metaError,
      })
    } catch (err) {
      console.log('Error in whatsapp send-message endpoint:', err.message)
      return e.json(500, {
        success: false,
        error: 'Erro interno ao processar envio via WhatsApp Cloud API',
        details: err.message,
      })
    }
  },
  $apis.requireAuth(),
)
