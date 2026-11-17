// ============================================================================
// NOVA CONVERSA — A ESCOLA INICIA O CONTATO COM A FAMÍLIA
//
// O QUE ESTAVA ERRADO (17/11/2026, reclamação do Alfredo)
//
// O botão "Iniciar Nova Conversa WhatsApp" chamava
// /backend/v1/whatsapp/simulate-incoming — o motor que processa mensagem QUE
// A FAMÍLIA ENVIOU. Ou seja: a secretaria escrevia "Olá, gostaríamos de
// falar", o sistema gravava essa mensagem como se tivesse vindo da família,
// o bot acordava e respondia, e a conversa caía na caixa da escola como
// atendimento RECEBIDO. Não era envio: era simulação de recebimento.
//
// O QUE ESTE ARQUIVO FAZ
//
//   POST /backend/v1/whatsapp/contatos-elegiveis
//     Resolve QUEM receberia, sem enviar nada: devolve contagem e amostra,
//     para a secretaria conferir antes de disparar.
//
//   POST /backend/v1/whatsapp/nova-conversa
//     Envia de verdade, da escola para a família, pelo número de FAMÍLIA.
//     A conversa nasce em human_takeover: quem escreveu foi uma pessoa da
//     secretaria, então o bot NÃO entra respondendo por cima.
//
// DE ONDE VEM O CONTATO
//
// Dos negócios (deals) da escola, que é a carteira de contato real:
// contact_phone, contact_name, grade, shift e wallet. É a mesma fonte que a
// campanha usa, então a contagem bate com a de Marketing.
//   carteira → deals.wallet · série → deals.grade · turno → deals.shift
// Também aceita telefone avulso, para falar com uma família específica.
//
// REGRA DA META QUE NÃO DÁ PARA IGNORAR
//
// Texto livre só chega a quem falou com a escola nas últimas 24 horas. Fora
// disso a Meta recusa (131047) e a mensagem NÃO é entregue. Aqui o erro volta
// por contato, com o motivo em português, em vez de fingir sucesso. Para quem
// está fora da janela existe o caminho de template aprovado (aba Campanhas);
// este endpoint também aceita template_name quando a secretaria escolher um.
//
// NOTA TÉCNICA: os auxiliares são declarados DENTRO de cada handler. No JSVM
// do PocketBase os callbacks rodam em pool separado e não enxergam funções de
// nível de arquivo — usá-las daria "is not a function" em produção.
// ============================================================================

// ---------------------------------------------------------------------------
// POST /backend/v1/whatsapp/contatos-elegiveis — só conta, não envia
// ---------------------------------------------------------------------------
routerAdd('POST', '/backend/v1/whatsapp/contatos-elegiveis', (e) => {
  try {
    // Autorização: usuário logado OU chamada interna do servidor.
    // Mesmo padrão do whatsapp_simulate_incoming: a chave interna
    // (BOT_INTERNAL_KEY) vive só nos segredos do servidor e permite
    // conferir a seleção sem depender de uma sessão no navegador.
    let internalKey = ''
    try {
      internalKey = ($secrets.get('BOT_INTERNAL_KEY') || '').trim()
    } catch (_) {}
    if (!internalKey) internalKey = ($os.getenv('BOT_INTERNAL_KEY') || '').trim()
    const cab = e.requestInfo().headers || {}
    const chaveRecebida = cab['x_internal_key'] || cab['x-internal-key'] || ''
    const isInternal = Boolean(internalKey) && chaveRecebida === internalKey
    const isUser = Boolean(e.auth && e.auth.id)
    if (!isInternal && !isUser) return e.unauthorizedError('Não autorizado')

    const LIMITE_VARREDURA = 5000

    const normalizarTelefone = (bruto) => {
      let d = ('' + (bruto || '')).replace(/\D/g, '')
      if (!d) return ''
      if (d.length === 10 || d.length === 11) d = '55' + d
      else if (d.length > 13) d = d.slice(-13)
      return d
    }
    const chaveTelefone = (tel) => {
      const d = ('' + (tel || '')).replace(/\D/g, '')
      return d.length > 9 ? d.slice(-9) : d
    }
    const normTexto = (s) =>
      ('' + (s || ''))
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()

    const body = e.requestInfo().body || {}
    const teamId = ('' + (body.team_id || '')).trim()
    if (!teamId) return e.json(400, { success: false, error: 'team_id é obrigatório.' })

    const carteiras = Array.isArray(body.carteiras) ? body.carteiras : []
    const serie = normTexto(body.serie)
    const turno = ('' + (body.turno || '')).trim().toLowerCase()
    const busca = normTexto(body.busca)
    const telefoneAvulso = ('' + (body.telefone || '')).replace(/\D/g, '')

    const contatos = []
    const vistos = {}

    // --- Telefone avulso: falar com uma família específica --------------
    if (telefoneAvulso) {
      const tel = normalizarTelefone(telefoneAvulso)
      if (tel) {
        let nome = ''
        try {
          const achados = $app.findRecordsByFilter(
            'deals',
            'team = {:t} && contact_phone != ""',
            '-updated',
            500,
            0,
            { t: teamId },
          )
          const chave = chaveTelefone(tel)
          for (let i = 0; i < achados.length; i++) {
            if (chaveTelefone(achados[i].getString('contact_phone')) === chave) {
              nome = achados[i].getString('contact_name') || achados[i].getString('title') || ''
              break
            }
          }
        } catch (_) {}
        contatos.push({
          nome: nome || 'Contato +' + tel,
          telefone: tel,
          serie: '',
          turno: '',
        })
      }
      return e.json(200, {
        success: true,
        total: contatos.length,
        amostra: contatos.map((c) => ({
          nome: c.nome,
          telefone: '•••••' + c.telefone.slice(-4),
          serie: '',
          turno: '',
        })),
        tem_mais: false,
      })
    }

    // --- Carteira de contato: negócios da escola ------------------------
    let deals = []
    try {
      deals = $app.findRecordsByFilter(
        'deals',
        'team = {:t} && contact_phone != ""',
        '-updated',
        LIMITE_VARREDURA,
        0,
        { t: teamId },
      )
    } catch (err) {
      console.log('contatos-elegiveis: falha ao listar negócios: ' + err.message)
      return e.json(500, { success: false, error: err.message })
    }

    for (let i = 0; i < deals.length; i++) {
      const d = deals[i]

      const carteiraDeal = d.getString('wallet') || ''
      if (carteiras.length > 0 && carteiras.indexOf(carteiraDeal) === -1) continue

      if (serie) {
        const g = normTexto(d.getString('grade'))
        if (!g || g.indexOf(serie) === -1) continue
      }

      if (turno) {
        const t = (d.getString('shift') || '').toLowerCase()
        if (t !== turno) continue
      }

      const nome =
        d.getString('contact_name') || d.getString('title') || d.getString('child_name') || ''

      if (busca) {
        const alvo = normTexto(nome + ' ' + (d.getString('child_name') || ''))
        if (alvo.indexOf(busca) === -1) continue
      }

      // Nunca dispara para registro de teste: gastaria mensagem paga sem
      // nenhuma chance de retorno.
      if (normTexto(nome).indexOf('[teste]') !== -1) continue

      const tel = normalizarTelefone(d.getString('contact_phone'))
      if (!tel) continue

      // Uma mensagem por telefone: irmãos costumam ter dois negócios e
      // receberiam a mesma mensagem duas vezes.
      const chave = chaveTelefone(tel)
      if (vistos[chave]) continue
      vistos[chave] = true

      contatos.push({
        nome: nome || 'Contato +' + tel,
        telefone: tel,
        serie: d.getString('grade') || '',
        turno: d.getString('shift') || '',
      })
    }

    const amostra = contatos.slice(0, 15).map((c) => ({
      nome: c.nome,
      // Mascarado: a prévia serve para conferir a seleção, não para copiar
      // a carteira da escola pela tela.
      telefone: '•••••' + c.telefone.slice(-4),
      serie: c.serie,
      turno: c.turno,
    }))

    return e.json(200, {
      success: true,
      total: contatos.length,
      amostra: amostra,
      tem_mais: contatos.length > amostra.length,
    })
  } catch (err) {
    console.log('contatos-elegiveis erro: ' + err.message)
    return e.json(500, { success: false, error: err.message })
  }
})

// ---------------------------------------------------------------------------
// POST /backend/v1/whatsapp/nova-conversa — envia da escola para a família
// ---------------------------------------------------------------------------
routerAdd('POST', '/backend/v1/whatsapp/nova-conversa', (e) => {
  try {
    // Autorização: usuário logado OU chamada interna do servidor.
    let internalKey = ''
    try {
      internalKey = ($secrets.get('BOT_INTERNAL_KEY') || '').trim()
    } catch (_) {}
    if (!internalKey) internalKey = ($os.getenv('BOT_INTERNAL_KEY') || '').trim()
    const cab = e.requestInfo().headers || {}
    const chaveRecebida = cab['x_internal_key'] || cab['x-internal-key'] || ''
    const isInternal = Boolean(internalKey) && chaveRecebida === internalKey
    const isUser = Boolean(e.auth && e.auth.id)
    if (!isInternal && !isUser) return e.unauthorizedError('Não autorizado')

    const LIMITE_VARREDURA = 5000

    const normalizarTelefone = (bruto) => {
      let d = ('' + (bruto || '')).replace(/\D/g, '')
      if (!d) return ''
      if (d.length === 10 || d.length === 11) d = '55' + d
      else if (d.length > 13) d = d.slice(-13)
      return d
    }
    const chaveTelefone = (tel) => {
      const d = ('' + (tel || '')).replace(/\D/g, '')
      return d.length > 9 ? d.slice(-9) : d
    }
    const normTexto = (s) =>
      ('' + (s || ''))
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()

    const body = e.requestInfo().body || {}
    const teamId = ('' + (body.team_id || '')).trim()
    const mensagem = ('' + (body.mensagem || '')).trim()
    const templateName = ('' + (body.template_name || '')).trim()
    const templateLang = ('' + (body.template_lang || 'pt_BR')).trim()

    if (!teamId) return e.json(400, { success: false, error: 'team_id é obrigatório.' })
    if (!mensagem && !templateName) {
      return e.json(400, {
        success: false,
        error: 'Escreva a mensagem ou escolha um template aprovado.',
      })
    }
    if (mensagem.length > 4000) {
      return e.json(400, { success: false, error: 'Mensagem acima de 4.000 caracteres.' })
    }

    // --- Credenciais: família recebe pelo CELULAR da escola -------------
    let token = ''
    let phoneNumberId = ''
    try {
      token = ($secrets.get('WHATSAPP_TOKEN') || '').trim()
      phoneNumberId =
        ($secrets.get('WHATSAPP_PHONE_NUMBER_ID_FAMILIA') || '').trim() ||
        ($secrets.get('WHATSAPP_PHONE_NUMBER_ID') || '').trim()
    } catch (_) {}
    if (!token) token = ($os.getenv('WHATSAPP_TOKEN') || '').trim()
    if (!phoneNumberId) phoneNumberId = ($os.getenv('WHATSAPP_PHONE_NUMBER_ID') || '').trim()

    if (!token || !phoneNumberId) {
      return e.json(400, {
        success: false,
        error:
          'O WhatsApp Oficial da escola não está configurado no servidor. Configure em Configurações → WhatsApp Oficial.',
      })
    }

    // --- Quem recebe (mesma lógica do contador) -------------------------
    const carteiras = Array.isArray(body.carteiras) ? body.carteiras : []
    const serie = normTexto(body.serie)
    const turno = ('' + (body.turno || '')).trim().toLowerCase()
    const busca = normTexto(body.busca)
    const telefoneAvulso = ('' + (body.telefone || '')).replace(/\D/g, '')

    const contatos = []
    const vistos = {}

    if (telefoneAvulso) {
      const tel = normalizarTelefone(telefoneAvulso)
      if (tel) {
        let nome = ''
        try {
          const chave = chaveTelefone(tel)
          const achados = $app.findRecordsByFilter(
            'deals',
            'team = {:t} && contact_phone != ""',
            '-updated',
            500,
            0,
            { t: teamId },
          )
          for (let i = 0; i < achados.length; i++) {
            if (chaveTelefone(achados[i].getString('contact_phone')) === chave) {
              nome = achados[i].getString('contact_name') || achados[i].getString('title') || ''
              break
            }
          }
        } catch (_) {}
        contatos.push({
          nome: nome || 'Contato +' + tel,
          telefone: tel,
          deal_id: '',
        })
      }
    } else {
      let deals = []
      try {
        deals = $app.findRecordsByFilter(
          'deals',
          'team = {:t} && contact_phone != ""',
          '-updated',
          LIMITE_VARREDURA,
          0,
          { t: teamId },
        )
      } catch (errD) {
        console.log('nova-conversa: falha ao listar negócios: ' + errD.message)
      }

      for (let i = 0; i < deals.length; i++) {
        const d = deals[i]
        const carteiraDeal = d.getString('wallet') || ''
        if (carteiras.length > 0 && carteiras.indexOf(carteiraDeal) === -1) continue

        if (serie) {
          const g = normTexto(d.getString('grade'))
          if (!g || g.indexOf(serie) === -1) continue
        }
        if (turno) {
          const t = (d.getString('shift') || '').toLowerCase()
          if (t !== turno) continue
        }

        const nome =
          d.getString('contact_name') || d.getString('title') || d.getString('child_name') || ''
        if (busca) {
          const alvo = normTexto(nome + ' ' + (d.getString('child_name') || ''))
          if (alvo.indexOf(busca) === -1) continue
        }
        if (normTexto(nome).indexOf('[teste]') !== -1) continue

        const tel = normalizarTelefone(d.getString('contact_phone'))
        if (!tel) continue

        const chave = chaveTelefone(tel)
        if (vistos[chave]) continue
        vistos[chave] = true

        contatos.push({
          nome: nome || 'Contato +' + tel,
          telefone: tel,
          deal_id: d.id,
        })
      }
    }

    if (contatos.length === 0) {
      return e.json(200, {
        success: true,
        total: 0,
        enviados: 0,
        falhas: 0,
        message: 'Nenhum contato encontrado com esses filtros.',
        resultados: [],
      })
    }

    // Teto de segurança: um clique errado com milhares de famílias custa
    // caro e não tem volta. Acima do teto, exige confirmação explícita.
    const limite = Number(body.limite) > 0 ? Number(body.limite) : 200
    const confirmar = body.confirmar === true
    if (contatos.length > limite && !confirmar) {
      return e.json(200, {
        success: true,
        requer_confirmacao: true,
        total: contatos.length,
        limite: limite,
        message:
          'A seleção tem ' +
          contatos.length +
          ' contatos, acima do teto de ' +
          limite +
          ' por envio. Confirme para enviar para todos.',
      })
    }

    const graphUrl = 'https://graph.facebook.com/v21.0/' + phoneNumberId + '/messages'
    const resultados = []
    let enviados = 0
    let falhas = 0
    let foraDaJanela = 0

    for (let i = 0; i < contatos.length; i++) {
      const c = contatos[i]

      let payload
      if (templateName) {
        payload = {
          messaging_product: 'whatsapp',
          to: c.telefone,
          type: 'template',
          template: { name: templateName, language: { code: templateLang } },
        }
      } else {
        payload = {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: c.telefone,
          type: 'text',
          text: { preview_url: false, body: mensagem },
        }
      }

      let enviadoOk = false
      let motivo = ''

      try {
        const res = $http.send({
          url: graphUrl,
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + token,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify(payload),
          timeout: 20,
        })
        const rj = res.json || {}
        const err = rj.error || {}

        if (res.statusCode >= 200 && res.statusCode < 300) {
          enviadoOk = true
        } else if (err.code === 131047 || err.error_subcode === 2494010) {
          // Janela de 24h fechada: só template aprovado passa.
          motivo = 'janela de 24h fechada — precisa de template aprovado'
          foraDaJanela++
        } else if (err.code === 190 || res.statusCode === 401) {
          motivo = 'credencial do WhatsApp inválida'
        } else {
          motivo = err.message || 'HTTP ' + res.statusCode
        }
      } catch (errHttp) {
        motivo = errHttp.message
      }

      if (enviadoOk) {
        enviados++
        // --- Registra a conversa -----------------------------------------
        // Nasce em human_takeover: quem escreveu foi a secretaria, então o
        // bot não pode entrar respondendo por cima.
        try {
          const chave = chaveTelefone(c.telefone)
          let conv = null
          const existentes = $app.findRecordsByFilter(
            'whatsapp_conversations',
            'team = {:t}',
            '-created',
            300,
            0,
            { t: teamId },
          )
          for (let k = 0; k < existentes.length; k++) {
            if (chaveTelefone(existentes[k].getString('phone_number')) === chave) {
              conv = existentes[k]
              break
            }
          }

          const convCol = $app.findCollectionByNameOrId('whatsapp_conversations')
          if (!conv) {
            conv = new Record(convCol)
            conv.set('team', teamId)
            conv.set('phone_number', '+' + c.telefone)
            conv.set('family_name', c.nome)
            conv.set('status', 'human_takeover')
            conv.set('handoff_reason', 'Contato iniciado pela secretaria')
          }
          if (c.deal_id && !conv.getString('deal')) conv.set('deal', c.deal_id)

          let hist = []
          try {
            const raw = conv.get('messages_history')
            if (raw) {
              hist = typeof raw === 'string' ? JSON.parse(raw) : JSON.parse(JSON.stringify(raw))
            }
          } catch (_) {
            hist = []
          }
          if (!Array.isArray(hist)) hist = []
          const agora = new Date().toISOString()
          const textoGravado = mensagem || '[template] ' + templateName
          hist.push({ sender: 'human', text: textoGravado, timestamp: agora })
          if (hist.length > 60) hist = hist.slice(hist.length - 60)

          conv.set('last_message', textoGravado)
          conv.set('last_message_at', agora)
          conv.set('message_count', hist.length)
          conv.set('messages_history', JSON.stringify(hist))
          $app.save(conv)
        } catch (errConv) {
          // A mensagem já saiu: falhar o registro não desfaz o envio.
          console.log('nova-conversa: falha ao gravar conversa: ' + errConv.message)
        }
      } else {
        falhas++
      }

      resultados.push({
        nome: c.nome,
        telefone: '•••••' + c.telefone.slice(-4),
        ok: enviadoOk,
        motivo: motivo,
      })
    }

    return e.json(200, {
      success: true,
      total: contatos.length,
      enviados: enviados,
      falhas: falhas,
      fora_da_janela: foraDaJanela,
      message:
        enviados +
        ' de ' +
        contatos.length +
        ' enviada(s).' +
        (foraDaJanela > 0
          ? ' ' +
            foraDaJanela +
            ' não recebeu(aram) porque a janela de 24h do WhatsApp está fechada — para essas famílias é preciso um template aprovado.'
          : ''),
      resultados: resultados.slice(0, 40),
    })
  } catch (err) {
    console.log('nova-conversa erro: ' + err.message)
    return e.json(500, { success: false, error: err.message })
  }
})
