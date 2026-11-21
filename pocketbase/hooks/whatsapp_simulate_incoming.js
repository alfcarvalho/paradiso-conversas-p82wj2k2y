// Motor de resposta do bot de WhatsApp da escola.
//
// Esta rota é o ÚNICO lugar que decide o que o bot responde. Serve dois chamadores:
//   1. A tela "WhatsApp" do CRM (usuário autenticado) — modo teste, sem enviar.
//   2. O webhook da Meta (chamada interna, header x-internal-key) — modo real, envia.
//
// POST /backend/v1/whatsapp/simulate-incoming
// Body: { team_id, phone_number, message, family_name?, send?: bool }
//
// Correções que este arquivo introduz sobre a versão anterior:
//  - o histórico real da conversa vai para a IA (antes a IA era chamada sem contexto,
//    por isso repetia e "esquecia" o que já tinha sido dito);
//  - o menu numérico rígido (1/2/3/4) foi removido: ele travava a conversa quando a
//    família escrevia qualquer coisa diferente de um número;
//  - o primeiro atendimento é detectado pela quantidade de mensagens DA FAMÍLIA,
//    não pelo total (antes o bot contava as próprias mensagens e se confundia);
//  - credenciais lidas de secrets do servidor primeiro.

routerAdd('POST', '/backend/v1/whatsapp/simulate-incoming', (e) => {
  try {
    const info = e.requestInfo() || {}
    const body = info.body || {}
    const headers = info.headers || {}

    // -------------------------------------------------------------------
    // 0. Autorização: usuário logado OU chamada interna do webhook
    // -------------------------------------------------------------------
    let internalKey = ''
    try {
      internalKey = $secrets.get('BOT_INTERNAL_KEY') || ''
    } catch (_) {
      internalKey = ''
    }
    if (!internalKey) {
      try {
        internalKey = $os.getenv('BOT_INTERNAL_KEY') || ''
      } catch (_) {}
    }

    const providedKey =
      headers['x_internal_key'] || headers['x-internal-key'] || body.internal_key || ''
    const isInternal = Boolean(internalKey) && providedKey === internalKey
    const isUser = Boolean(e.auth && e.auth.id)

    if (!isInternal && !isUser) {
      return e.unauthorizedError('Não autorizado')
    }

    const teamId = (body.team_id || '').trim()
    const phoneNumber = (body.phone_number || '').trim()
    const message = (body.message || '').trim()
    // -------------------------------------------------------------------
    // MÍDIA RECEBIDA DA FAMÍLIA (imagem/áudio/documento)
    //
    // Duas origens:
    //   - webhook da Meta: body.media = { kind, media_id, mime_type, filename }
    //   - simulador do frontend: body.kind / body.mime / body.filename
    //     (+ body.data_base64 opcional para persistir o binário)
    // Sem fonte de binário a bolha nasce com media_url VAZIO — a tela mostra
    // "indisponível para tocar". NUNCA erro 500.
    // -------------------------------------------------------------------
    const midiaEntrada = body.media && typeof body.media === 'object' ? body.media : {}
    const entradaKind = ('' + (body.kind || midiaEntrada.kind || '')).trim()
    const entradaMime = (
      '' + (body.mime || midiaEntrada.mime_type || midiaEntrada.mime || '')
    ).trim()
    const entradaFilename = ('' + (body.filename || midiaEntrada.filename || '')).trim()
    const entradaMediaIdMeta = ('' + (midiaEntrada.media_id || '')).trim()
    const entradaBase64 = ('' + (body.data_base64 || body.dataBase64 || '')).trim()
    // O simulador da tela de Conversas NAO manda `send`, entao nada saia de
    // verdade: o agente gerava a resposta, gravava na conversa e a mensagem
    // nunca chegava ao celular do contato. Para testar de verdade (e para o
    // botao "Cenario" servir de teste), mandamos quando o pedido vem de um
    // usuario logado e a conversa nao esta em atendimento humano.
    const sendWhatsapp = body.send === true || (body.send !== false && body.simulate_send === true)
    let familyName = (body.family_name || '').trim()
    // NOME DO PERFIL COMO PADRÃO (pedido do dono, 20/11/2026): contato/conversa
    // NOVOS assumem o nome do perfil do WhatsApp (contacts[0].profile.name, que
    // o webhook manda em contact_name/profile_name) — não mais rótulo genérico
    // "Lead WhatsApp +55…". Só preenche o vazio: quando o chamador manda
    // family_name (ou a conversa já tem um no banco, linha abaixo), esse vence —
    // contatos e conversas EXISTENTES não são alterados. Nomes da base do CRM
    // continuam prevalecendo na tela (enriquecimento do frontend, sem gravação).
    const nomePerfilEntrada = (body.contact_name || body.profile_name || '').trim()
    if (!familyName && nomePerfilEntrada) familyName = nomePerfilEntrada

    // MODO PREVIEW (rota /backend/v1/whatsapp/bot-preview)
    //
    // Gera a resposta com as mesmas regras e travas, mas NÃO grava conversa,
    // NÃO cria lead, NÃO mexe na jornada e NÃO envia nada. Serve para testar o
    // comportamento do bot sem sujar o CRM e sem incomodar família.
    //
    // A trava de verdade é aqui no motor, e não só em quem chama: se alguém
    // mandar send:true junto de preview:true, o preview vence.
    const ehPreview = body.preview === true
    if (ehPreview && (!teamId || !message)) {
      return e.badRequestError('team_id e message são obrigatórios')
    }

    // Mídia de entrada dispensa texto: imagem/áudio/documento não tem caption
    // obrigatória. `message` só é obrigatório quando NÃO há mídia.
    const temMidiaEntrada =
      entradaKind === 'image' || entradaKind === 'audio' || entradaKind === 'document'
    if (!teamId || !phoneNumber || (!message && !temMidiaEntrada)) {
      if (!ehPreview) {
        return e.badRequestError('team_id, phone_number e message são obrigatórios')
      }
    }

    // -------------------------------------------------------------------
    // Helpers (inline — hooks da plataforma não permitem helper de topo)
    // -------------------------------------------------------------------
    const cleanDigits = (p) => (p ? ('' + p).replace(/\D/g, '') : '')

    // Chave de comparação de telefone: últimos 8 dígitos.
    const phoneKey = (p) => {
      const d = cleanDigits(p)
      return d.length >= 8 ? d.slice(-8) : d
    }

    const inputKey = phoneKey(phoneNumber)
    const inputDigits = cleanDigits(phoneNumber)

    let e164 = inputDigits
    if (e164.length === 10 || e164.length === 11) e164 = '55' + e164
    else if (e164.startsWith('0')) e164 = '55' + e164.replace(/^0+/, '')

    const nowIso = new Date().toISOString()
    const pbDate = nowIso.replace('T', ' ').substring(0, 19) + 'Z'
    const nowBr = new Date().toLocaleDateString('pt-BR')

    // -------------------------------------------------------------------
    // DE ONDE A FAMÍLIA FALA
    //
    // PEDIDO DO ALFREDO (14/11/2026): "quando for de outro estado, pergunta se
    // o interesse é na escola localizada no Guará".
    //
    // Por que importa: a escola tem UMA sede, no Guará II. Família de fora do
    // DF que chega pelo site ou por anúncio costuma estar procurando algo
    // perto de casa — ou confundiu com outra unidade. Sem essa pergunta o bot
    // convida para uma visita presencial que não vai acontecer, e a secretaria
    // gasta tempo com quem não tem como matricular.
    //
    // O DDD 61 cobre DF e Entorno (Águas Lindas, Valparaíso, Cidade Ocidental,
    // Luziânia, Formosa, Planaltina de Goiás). Quem está no Entorno CONSEGUE
    // vir para o Guará, então NÃO entra na pergunta.
    //
    // É uma PERGUNTA, nunca uma recusa: a família "de fora" pode ter acabado
    // de se mudar, ter parentes aqui ou querer a escola assim mesmo. O bot não
    // decide pelo cliente.
    // -------------------------------------------------------------------
    let dddFamilia = ''
    try {
      const soNum = ('' + e164).replace(/\D/g, '')
      if (soNum.indexOf('55') === 0 && soNum.length >= 12) dddFamilia = soNum.substring(2, 4)
    } catch (_) {}
    const foraDoDf = Boolean(dddFamilia) && dddFamilia !== '61'

    // -------------------------------------------------------------------
    // 1. Configuração da equipe, agente e base de conhecimento
    // -------------------------------------------------------------------
    let teamName = 'Escola Paradiso'
    try {
      const t = $app.findRecordById('teams', teamId)
      teamName = t.getString('name') || teamName
    } catch (_) {}

    let agentPurpose = ''
    let semAgenteAtivo = false
    let agentFallback =
      'Desculpe, não consegui te responder agora. Já pedi para a secretaria continuar o atendimento 💛'
    let allowedKbIds = null

    // -------------------------------------------------------------------
    // QUEM ESTÁ ESCREVENDO: família já matriculada ou interessado novo?
    //
    // Pedido do Alfredo (18/11/2026): família matriculada precisa de outro
    // atendimento — não do roteiro de captação. O bot de captação apresenta a
    // escola e convida para visita, o que é constrangedor para quem já paga, e
    // ainda criava um negócio no funil (147 casos medidos em 18/11).
    //
    // O reconhecimento é por TELEFONE contra o cadastro de alunos ativos
    // (`mother_phone` / `father_phone`). Compara os 8 últimos dígitos porque o
    // mesmo celular aparece na base com e sem o nono dígito.
    //
    // Nasce DESLIGADO (teams.familia_bot_enabled): ligar muda o atendimento de
    // centenas de famílias de uma vez, e isso é decisão do dono da escola.
    // -------------------------------------------------------------------
    let familiaMatriculada = false
    let familiaAluno = ''
    let familiaSecretaria = ''
    let familiaBotLigado = false
    // FREIO CENTRAL: teams.automations_enabled=false (pausa global, migration
    // 0073) impede QUALQUER envio automático do motor — nem resposta do bot,
    // nem do webhook, nem de chamador interno. A mensagem recebida continua
    // sendo registrada (conversa/histórico/handoff) normalmente; só o envio
    // pela Meta é cortado. Fail-closed: sem time ou sem flag carregada, NÃO
    // envia.
    let automacoesLigadas = false

    try {
      const tCfg = $app.findRecordById('teams', teamId)
      familiaBotLigado = tCfg.getBool('familia_bot_enabled') === true
      familiaSecretaria = (tCfg.getString('familia_secretaria_whatsapp') || '').trim()
      automacoesLigadas = tCfg.getBool('automations_enabled') === true
    } catch (_) {}

    if (familiaBotLigado) {
      try {
        const chaveTel = ('' + phoneNumber).replace(/\D/g, '')
        const chave8 = chaveTel.length > 8 ? chaveTel.slice(-8) : chaveTel
        const alunos = $app.findRecordsByFilter(
          'students',
          'team = {:t} && status = "ativo"',
          '',
          5000,
          0,
          { t: teamId },
        )
        for (let i = 0; i < alunos.length; i++) {
          const mae = (alunos[i].getString('mother_phone') || '').replace(/\D/g, '')
          const pai = (alunos[i].getString('father_phone') || '').replace(/\D/g, '')
          const bateMae = mae.length >= 8 && mae.slice(-8) === chave8
          const batePai = pai.length >= 8 && pai.slice(-8) === chave8
          if (!bateMae && !batePai) continue
          familiaMatriculada = true
          // ATENÇÃO: o campo é `full_name` (não `name`). Com o nome errado a
          // detecção lia vazio e o bot de família nunca era acionado.
          familiaAluno = alunos[i].getString('full_name') || ''
          break
        }
      } catch (errFam) {
        // Falha ao consultar não pode derrubar o atendimento: segue no bot de
        // captação, que é o comportamento antigo.
        console.log('bot familia: consulta falhou: ' + errFam.message)
      }
    }

    try {
      const agents = $app.findRecordsByFilter(
        'ai_agents',
        'team = {:team} && is_active = true',
        '-is_default,-created',
        1,
        0,
        { team: teamId },
      )
      if (agents.length > 0) {
        const ag = agents[0]
        const purp = (ag.getString('purpose_instructions') || '').trim()
        if (purp) agentPurpose = purp
        const fb = (ag.getString('fallback_message') || '').trim()
        if (fb) agentFallback = fb

        // O filtro por knowledge_base_ids se mostrou instável (chegava como string
        // serializada e derrubava a base inteira). Como a equipe tem uma única base
        // — a da própria escola — carregamos todas as seções do time.
      }
    } catch (_) {}

    // SEM AGENTE ATIVO = BOT MUDO (A2): antes um prompt genérico ("atendente
    // virtual da secretaria") assumia o atendimento mesmo com o agente da
    // escola desativado (is_active=false), gerando resposta errada. Agora o
    // motor NÃO responde: a mensagem entra na conversa, a conversa vai para
    // humano (human_takeover) e a secretaria é notificada — mesmo fluxo do
    // handoff existente.
    if (!agentPurpose) semAgenteAtivo = true

    // Seções da base, com as P&R anexadas
    let kbText = ''
    let qaPool = []

    try {
      const kbRecords = $app.findRecordsByFilter(
        'knowledge_base',
        'team = {:team}',
        'order',
        50,
        0,
        { team: teamId },
      )
      for (let k = 0; k < kbRecords.length; k++) {
        const rec = kbRecords[k]
        const section = rec.getString('section')
        let content = (rec.getString('content') || '').trim()
        if (!content) continue

        // Seções que NÃO entram neste prompt:
        // - handoff_rules: regra interna, não é conhecimento.
        // - familia_escola: conteúdo do bot de FAMÍLIA MATRICULADA (cantata,
        //   calendário 2027, rotina). Se entrasse aqui, o bot de captação
        //   passaria a falar de cantata para quem ainda nem conhece a escola.
        if (section === 'handoff_rules') continue
        if (section === 'familia_escola') continue

        try {
          const items = $app.findRecordsByFilter(
            'knowledge_base_items',
            'knowledge_base = {:kb}',
            'order',
            100,
            0,
            { kb: rec.id },
          )
          for (let i = 0; i < items.length; i++) {
            const it = items[i]
            if (it.getString('item_type') === 'qa') {
              const q = it.getString('question')
              const a = it.getString('answer')
              if (q && a) qaPool.push({ q: q, a: a })
            } else {
              const c = it.getString('content')
              if (c) content += '\n' + c.substring(0, 600)
            }
          }
        } catch (_) {}

        kbText += '\n\n### ' + rec.getString('title') + '\n' + content
      }
    } catch (errKb) {
      console.log('bot: erro ao carregar base:', errKb.message)
    }

    // Seleciona as P&R mais relevantes para esta mensagem (busca por palavra)
    const lower = message.toLowerCase()
    const norm = (s) =>
      (s || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')

    const msgNorm = norm(message)
    const stop = {
      a: 1,
      o: 1,
      e: 1,
      de: 1,
      da: 1,
      do: 1,
      que: 1,
      para: 1,
      com: 1,
      um: 1,
      uma: 1,
      os: 1,
      as: 1,
      ao: 1,
      na: 1,
      no: 1,
      em: 1,
      se: 1,
      por: 1,
      mais: 1,
      como: 1,
      eu: 1,
      meu: 1,
      minha: 1,
      tem: 1,
      ter: 1,
      gostaria: 1,
      queria: 1,
      quero: 1,
      voces: 1,
      escola: 1,
      filho: 1,
      filha: 1,
      crianca: 1,
    }
    const msgWords = msgNorm.split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !stop[w])

    const scored = []
    for (let i = 0; i < qaPool.length; i++) {
      const item = qaPool[i]
      const target = norm(item.q)
      let score = 0
      for (let w = 0; w < msgWords.length; w++) {
        if (target.indexOf(msgWords[w]) !== -1) score += 2
      }
      if (score > 0 || msgWords.length === 0) scored.push({ score: score, item: item })
    }
    scored.sort((x, y) => y.score - x.score)

    let relevantQa = ''
    for (let i = 0; i < scored.length && i < 3; i++) {
      if (scored[i].score === 0 && i > 0) break
      relevantQa += '\nP: ' + scored[i].item.q + '\nR: ' + scored[i].item.a
    }

    const allQa = qaPool.map((x) => '\nP: ' + x.q + '\nR: ' + x.a).join('')

    // -------------------------------------------------------------------
    // 2. Encontra a conversa e o lead pelo telefone
    // -------------------------------------------------------------------
    let conv = null
    let history = []

    // A tela do CRM envia conversation_id; respeitar quando vier
    const bodyConvId = (body.conversation_id || '').trim()
    if (bodyConvId) {
      try {
        const c = $app.findRecordById('whatsapp_conversations', bodyConvId)
        if (c.getString('team') === teamId) conv = c
      } catch (_) {}
    }

    if (!conv) {
      try {
        const found = $app.findRecordsByFilter(
          'whatsapp_conversations',
          'team = {:team}',
          '-created',
          300,
          0,
          { team: teamId },
        )
        for (let i = 0; i < found.length; i++) {
          if (phoneKey(found[i].getString('phone_number')) === inputKey) {
            conv = found[i]
            break
          }
        }
      } catch (_) {}
    }

    // Le o historico em qualquer formato que o PocketBase devolva.
    //
    // ARMADILHA GRAVE: num campo JSON, `conv.get()` pode devolver o valor como
    // []byte (array de numeros). O codigo antigo fazia JSON.parse(JSON.stringify(raw)),
    // que devolvia o proprio array de numeros e o tratava como historico. A partir
    // dai cada mensagem era empurrada dentro desse array de bytes e a conversa
    // virava lixo: o bot perdia o contexto, se achava em atendimento humano e
    // parava de responder. Era isso que fazia o lead novo "sumir".
    const bytesParaTexto = (arr) => {
      let s = ''
      let i = 0
      while (i < arr.length) {
        const b = arr[i]
        if (b < 0x80) {
          s += String.fromCharCode(b)
          i += 1
        } else if (b >= 0xc0 && b < 0xe0 && i + 1 < arr.length) {
          s += String.fromCharCode(((b & 0x1f) << 6) | (arr[i + 1] & 0x3f))
          i += 2
        } else if (b >= 0xe0 && b < 0xf0 && i + 2 < arr.length) {
          s += String.fromCharCode(
            ((b & 0x0f) << 12) | ((arr[i + 1] & 0x3f) << 6) | (arr[i + 2] & 0x3f),
          )
          i += 3
        } else if (b >= 0xf0 && i + 3 < arr.length) {
          const cp =
            ((b & 0x07) << 18) |
            ((arr[i + 1] & 0x3f) << 12) |
            ((arr[i + 2] & 0x3f) << 6) |
            (arr[i + 3] & 0x3f)
          s += String.fromCodePoint(cp)
          i += 4
        } else {
          i += 1
        }
      }
      return s
    }

    const lerHistorico = (raw) => {
      if (!raw) return []
      try {
        if (typeof raw === 'string') {
          const p = JSON.parse(raw)
          return Array.isArray(p) ? p : []
        }
        if (Array.isArray(raw)) {
          // array de objetos = historico valido
          if (raw.length > 0 && typeof raw[0] === 'object' && raw[0] !== null) return raw
          // array de numeros = bytes JSON do Go
          if (raw.length > 0 && typeof raw[0] === 'number') {
            const p = JSON.parse(bytesParaTexto(raw))
            return Array.isArray(p) ? p : []
          }
          return []
        }
        if (typeof raw === 'object') {
          return Array.isArray(raw) ? raw : []
        }
      } catch (_) {
        return []
      }
      return []
    }

    if (conv) {
      history = lerHistorico(conv.get('messages_history'))
      // saneia: so mensagens com texto valido (bolha de mídia também tem text)
      history = history.filter((m) => m && typeof m === 'object' && typeof m.text === 'string')
      if (!familyName) familyName = conv.getString('family_name') || ''
    }

    // -----------------------------------------------------------------
    // PERSISTÊNCIA DA MÍDIA RECEBIDA
    //
    // Mesmo padrão do send-media: binário gravado em whatsapp_media_files
    // (criada pela 0063, reparada pela 0064/0065) e URL pública devolvida
    // na bolha. Fontes possíveis:
    //   1. data_base64 → grava direto (simulador);
    //   2. media_id da Meta + token → baixa da Graph API (webhook real);
    //   3. nada → media_url vazio, bolha "indisponível para tocar".
    // -----------------------------------------------------------------
    let entradaKindFinal = entradaKind
    if (!entradaKindFinal && entradaMime) {
      entradaKindFinal =
        entradaMime.indexOf('image/') === 0
          ? 'image'
          : entradaMime.indexOf('audio/') === 0
            ? 'audio'
            : 'document'
    }
    let entradaMimeFinal = entradaMime
    if (entradaKindFinal && !entradaMimeFinal) {
      entradaMimeFinal =
        entradaKindFinal === 'image'
          ? 'image/jpeg'
          : entradaKindFinal === 'audio'
            ? 'audio/ogg'
            : 'application/pdf'
    }
    let entradaMediaId = ''
    let entradaMediaUrl = ''
    try {
      const temFonte = Boolean(entradaBase64) || Boolean(entradaMediaIdMeta)
      if (entradaKindFinal && temFonte && teamId) {
        const nomeArq = entradaFilename || 'midia-familia'
        const colMidia = $app.findCollectionByNameOrId('whatsapp_media_files')
        const recMidia = new Record(colMidia)
        recMidia.set('team', teamId)
        if (conv) recMidia.set('conversation', conv.id)
        recMidia.set('mime', entradaMimeFinal)
        recMidia.set('filename', nomeArq)
        recMidia.set('direction', 'in')
        if (entradaMediaIdMeta) recMidia.set('meta_media_id', entradaMediaIdMeta)
        let temBinario = false
        // Converte string binária (1 char por byte, charCode 0–255) em
        // Uint8Array. NUNCA passar string ao fileFromBytes: o goja recodifica
        // string em UTF-8 e todo byte >= 128 vira 2 bytes (arquivo corrompido —
        // PDF em branco, JPEG que não abre). Uint8Array nativo preserva 0–255.
        const bytesDeBinaria = (s) => {
          const b = new Uint8Array(s.length)
          for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 0xff
          return b
        }
        const logPrimeirosBytes = (b) => {
          const n = Math.min(16, b.length)
          const part = []
          for (let i = 0; i < n; i++) part.push('' + b[i])
          console.log(
            'midia recebida: primeiros bytes=' + part.join(',') + ' (total=' + b.length + ')',
          )
        }
        if (entradaBase64) {
          const b64 = atob(entradaBase64)
          const bytesIn = bytesDeBinaria(b64)
          logPrimeirosBytes(bytesIn)
          recMidia.set('file', $filesystem.fileFromBytes(bytesIn, nomeArq))
          temBinario = true
        } else if (entradaMediaIdMeta) {
          // Token: secrets → env → coleção whatsapp_settings (padrão send-media)
          let tokenMidia = ''
          try {
            tokenMidia = ($secrets.get('WHATSAPP_TOKEN') || '').trim()
          } catch (_) {}
          if (!tokenMidia) tokenMidia = ($os.getenv('WHATSAPP_TOKEN') || '').trim()
          try {
            const listaS = $app.findRecordsByFilter(
              'whatsapp_settings',
              "access_token != ''",
              '-updated',
              1,
              0,
            )
            if (!tokenMidia && listaS.length > 0) tokenMidia = listaS[0].getString('access_token')
          } catch (_) {}
          if (tokenMidia) {
            const infoRes = $http.send({
              url: 'https://graph.facebook.com/v21.0/' + entradaMediaIdMeta,
              method: 'GET',
              headers: { Authorization: 'Bearer ' + tokenMidia },
              timeout: 30,
            })
            let urlDownload = ''
            try {
              urlDownload = '' + ((infoRes.json || {}).url || '')
            } catch (_) {}
            if (urlDownload) {
              const binRes = $http.send({
                url: urlDownload,
                method: 'GET',
                headers: { Authorization: 'Bearer ' + tokenMidia },
                timeout: 60,
              })
              // -----------------------------------------------------------------
              // BINÁRIO REAL, 0–255 preservado. Quando `binRes.body` chega como
              // ARRAY de bytes, `'' + body` virava a STRING "37,80,68,70,...".
              // E quando se monta uma STRING JS via String.fromCharCode, o
              // goja recodifica em UTF-8 ao gravar: todo byte >= 128 virava 2
              // bytes (PDF em branco, JPEG que não abre — comprovado em 20/11,
              // registros com meta_media_id preenchido e arquivo quebrado).
              // Solução: Uint8Array NATIVO byte a byte (mesmo padrão do
              // whatsapp_send_media.js, que grava íntegro).
              // -----------------------------------------------------------------
              let bytesBin = null
              if (
                binRes.body &&
                typeof binRes.body === 'object' &&
                binRes.body.length !== undefined &&
                typeof binRes.body !== 'string'
              ) {
                const n = binRes.body.length | 0
                bytesBin = new Uint8Array(n)
                for (let i = 0; i < n; i++) bytesBin[i] = binRes.body[i] & 0xff
              } else if (typeof binRes.body === 'string') {
                // já veio como string binária (1 char por byte) — converte
                bytesBin = bytesDeBinaria(binRes.body)
              }
              if (bytesBin && bytesBin.length > 0) {
                // VERIFICAÇÃO OBRIGATÓRIA: primeiros 16 bytes como códigos.
                // JPEG válido: 255,216,255,... | PDF válido: 37,80,68,70,...
                logPrimeirosBytes(bytesBin)
                // Validação anti-corrupção: se os primeiros bytes forem
                // dígitos ASCII separados por vírgulas (0x30–0x39 e 0x2C), a
                // conversão falhou — NÃO grava e loga erro para investigação.
                const iniciaCorrompido =
                  bytesBin.length > 3 &&
                  bytesBin[0] >= 0x30 &&
                  bytesBin[0] <= 0x39 &&
                  bytesBin[1] === 0x2c &&
                  bytesBin[2] >= 0x30 &&
                  bytesBin[2] <= 0x39 &&
                  bytesBin[3] === 0x2c
                if (iniciaCorrompido) {
                  console.log(
                    'simulate-incoming: midia recebida corrompida (conteudo binario virou texto de numeros) — arquivo descartado: ' +
                      nomeArq,
                  )
                } else {
                  recMidia.set('file', $filesystem.fileFromBytes(bytesBin, nomeArq))
                  temBinario = true
                }
              }
            }
          }
        }
        if (temBinario) {
          $app.save(recMidia)
          entradaMediaId = recMidia.id
          // `meta.appUrl` vem VAZIO neste projeto: chamar `.replace()` nele
          // estourava "Cannot read property 'replace' of undefined or null"
          // (log de 19/11 14:10) e a mídia recebida da família ficava sem URL.
          // Usa o appUrl quando existir e, senão, o endereço do backend.
          let baseMidia = ''
          try {
            baseMidia = ($app.settings().meta.appUrl || '').replace(/\/+$/, '')
          } catch (_) {
            baseMidia = ''
          }
          if (!baseMidia)
            baseMidia = 'https://crm-de-vendas-comercial-5ac50.shrd02.internal.goskip.dev'
          // Nome REAL gravado: o PocketBase renomeia o arquivo ao salvar (sufixo
          // aleatório). Usar `nomeArq` montava uma URL que não existia (404).
          const nomeGravado = recMidia.getString('file') || nomeArq
          entradaMediaUrl =
            baseMidia +
            '/api/files/' +
            colMidia.id +
            '/' +
            recMidia.id +
            '/' +
            encodeURIComponent(nomeGravado)
        }
      }
    } catch (errMidia) {
      // Falhou a persistência: bolha nasce com media_url vazio ("indisponível
      // para tocar" na tela). O atendimento NUNCA cai por causa de mídia.
      console.log('simulate-incoming: mídia recebida sem persistência: ' + errMidia.message)
      entradaMediaId = ''
      entradaMediaUrl = ''
    }

    // Bolha de família com mídia — usada nos DOIS pontos que gravam a mensagem
    // da família: human_takeover e fluxo normal do bot.
    const bolhaMidiaFamilia = () => {
      if (!entradaKindFinal) return { sender: 'family', text: message, timestamp: nowIso }
      return {
        sender: 'family',
        text: message,
        timestamp: nowIso,
        direction: 'in',
        kind: entradaKindFinal,
        mime: entradaMimeFinal,
        filename: entradaFilename,
        media_id: entradaMediaId,
        media_url: entradaMediaUrl,
      }
    }

    // Mensagens enviadas pela FAMÍLIA (não pelo bot) definem se é o primeiro contato
    let familyMsgs = 0
    for (let i = 0; i < history.length; i++) {
      if (history[i] && history[i].sender === 'family') familyMsgs++
    }
    const isFirstContact = familyMsgs === 0

    // -------------------------------------------------------------------
    // TRAVA: conversa já está com a secretaria
    //
    // Se a conversa está em `human_takeover`, uma pessoa assumiu o
    // atendimento. O bot NÃO pode responder — senão brigaria com a atendente,
    // mandando apresentação e vídeo no meio de uma negociação humana.
    //
    // Aqui só registramos que a família escreveu (para o relógio de espera
    // aparecer na Central) e devolvemos sem gerar resposta.
    // -------------------------------------------------------------------
    let jaEhHumano = false
    if (conv) {
      try {
        jaEhHumano = conv.getString('status') === 'human_takeover'
      } catch (_) {}
    }

    if (jaEhHumano) {
      try {
        // Tique honesto: estas tres variaveis PRECISAM existir antes da bolha do
        // bot logo abaixo. Estavam sendo declaradas so na secao 7 (envio), DEPOIS
        // deste ponto, e ler `sent` em `delivered: Boolean(sent)` estourava TDZ —
        // "Cannot access a variable before initialization" — matando o motor
        // inteiro com 500: a mensagem da familia nao era gravada, o inbox ficava
        // mudo e ninguem recebia resposta (falha vista em 19/11/2026 ~11:56).
        let sent = false
        let sendError = ''
        let wamidEnviado = ''

        history.push(bolhaMidiaFamilia())
        if (history.length > 60) history = history.slice(history.length - 60)
        conv.set('last_message', message)
        conv.set('last_message_at', nowIso)
        // Relógio de espera: a família falou e ninguém respondeu. Sem este
        // campo a conversa parada fica invisível na lista — foi assim que a
        // mensagem do Alfredo entrou e morreu sem ninguém notar.
        conv.set('last_inbound_at', pbDate)
        conv.set('message_count', history.length)
        // Sem JSON.stringify: o campo e JSON e o PocketBase serializa sozinho.
        // Stringificar aqui gravava texto dentro do JSON ("[[{\"sen...") e na
        // releitura virava array de bytes, corrompendo a conversa.
        conv.set('messages_history', history)
        $app.save(conv)
      } catch (errSave) {
        console.log('bot: erro ao registrar mensagem em conversa humana:', errSave.message)
      }
      return e.json(200, {
        reply: '',
        status: 'human_takeover',
        handoff: true,
        handoff_reason: conv ? conv.getString('handoff_reason') : '',
        conversation_id: conv ? conv.id : null,
        deal_id: conv ? conv.getString('deal') : null,
        first_contact: false,
        sent: false,
        send_error: '',
        messages: history,
        bot_silent: true,
        note: 'Conversa em atendimento humano: o agente não responde.',
      })
    }

    // -------------------------------------------------------------------
    // CONVERSA FECHADA VOLTA A VIVER quando a família escreve de novo.
    //
    // Antes, uma conversa fechada (à mão, pelo botão "Encerrar") ficava
    // muda para sempre: a família pedia informação de novo e o bot nunca
    // respondia. Agora só human_takeover silencia o bot — conversa closed
    // reabre com a mensagem da família e o atendimento continua.
    // -------------------------------------------------------------------
    let reabertaAgora = false
    if (conv) {
      try {
        if (conv.getString('status') === 'closed') {
          conv.set('status', 'bot_active')
          conv.set('handoff_reason', '')
          reabertaAgora = true
          console.log('bot: conversa reaberta pela mensagem da família: ' + conv.id)
        }
      } catch (_) {}
    }

    // -------------------------------------------------------------------
    // DESPEDIDA EXPLÍCITA: a única fala da família que encerra a conversa.
    //
    // O motor NUNCA encerra sozinho (nem após a 1ª resposta). Só encerra
    // quando a família agradece/se despede numa mensagem curta — ou por
    // silêncio de 24h, o que é papel do cron de reengajamento.
    // -------------------------------------------------------------------
    const msgCurta = (message || '').trim().length <= 80
    const despedida =
      msgCurta &&
      /(obrigad[oa]s?\b|valeu|tchau|ate logo|até logo|ate mais|até mais|adeus|ja resolvi|já resolvi)/i.test(
        (message || '').toLowerCase(),
      )

    // -------------------------------------------------------------------
    // Jornada: apresentar → vídeo → visita → só então valores
    // -------------------------------------------------------------------
    const VIDEO_URL = 'https://www.facebook.com/reel/1110949175021977'
    // LINK DE AGENDAMENTO DA ESCOLA (14/11/2026 — dia da virada).
    //
    // Antes era https://calendar.app.google/... — um link do Google que NÃO
    // funciona: a família abria e não conseguia marcar nada, e o bot ainda
    // dizia "escolha o horário na agenda". Era o pior tipo de falha, porque a
    // família acreditava que já tinha marcado.
    //
    // Agora é a página do próprio CRM: mostra os horários reais da escola
    // (grade + bloqueios da secretaria), grava a visita no funil e avisa a
    // equipe. O slug vem do cadastro da escola.
    const VISITA_SLUG = 'paradiso'
    const VISITA_URL = 'https://crm-de-vendas-comercial-5ac50.goskip.app/visita/' + VISITA_SLUG
    // O link de agendamento nunca vai cru na mensagem: a família recebe a
    // página pelo nome (a própria página se intitula "Agendamento <Escola>").
    const NOME_AGENDA = 'Agendamento ' + VISITA_SLUG.charAt(0).toUpperCase() + VISITA_SLUG.slice(1)

    let etapa = 'novo'
    let videoEnviado = false
    let visitaOfertada = false
    let priceAsks = 0

    if (conv) {
      try {
        etapa = conv.getString('journey_stage') || 'novo'
        videoEnviado = Boolean(conv.getString('video_sent_at'))
        visitaOfertada = Boolean(conv.getString('visit_offered_at'))
        priceAsks = conv.getInt('price_asks') || 0
      } catch (_) {}
    }

    // -------------------------------------------------------------------
    // A família está pedindo PREÇO? (e não qualquer outra pergunta)
    //
    // O regex anterior tinha `quanto` e `qual` soltos, então "atendem bebê a
    // partir de quantos anos?", "qual a data de nascimento?" e "quantos alunos
    // por turma?" contavam como pedido de valor. Isso inflava price_asks e
    // liberava a tabela de preços sem a família ter perguntado nada — foi o
    // caso real da Vanessa em 14/11/2026.
    //
    // Agora o pedido precisa de uma expressão de dinheiro de verdade.
    // -------------------------------------------------------------------
    const PEDE_PRECO =
      /(quanto\s+(custa|custam|custaria|custariam|fica|ficam|sai|sairia|e\s+o\s+valor|eh\s+o\s+valor|é\s+o\s+valor)|qual\s+(e\s+|é\s+)?(o\s+)?(valor|preco|preço|mensalidade|investimento|tabela)|(valor|valores|preco|preço|preços|mensalidade|mensalidades|investimento|tabela)\s*(d[ao]s?\s*)?(mensalidade|escola|matricula|matrícula|mensal)?|(quanto|qto)\s*(e\s+|é\s+)?(a\s+|o\s+)?(mensalidade|matricula|matrícula|anuidade)|tabela\s+de\s+precos|tabela\s+de\s+preços|quanto\s+vai\s+ficar|quanto\s+ficaria)/
    const pedePreco = PEDE_PRECO.test(lower.replace(/\s+/g, ' '))

    // Pergunta de ELEGIBILIDADE, não de dinheiro: "a partir de quantos anos?",
    // "aceitam de 1 ano?", "qual a idade mínima?". Aqui o bot responde a idade
    // e JÁ convida para a visita — sem falar de valor.
    const perguntaIdade =
      /(a\s+partir\s+de\s+quantos|quantos\s+anos|qual\s+a\s+idade|idade\s+minima|idade\s+mínima|aceita\w*\s+(bebe|bebê|crianca|criança)\s+de|atende\w*\s+(bebe|bebê|crianca|criança)\s+de)/.test(
        lower,
      )

    // Conta o pedido — só conta pedido de preço de verdade
    if (pedePreco) priceAsks = priceAsks + 1

    // Já houve apresentação nesta conversa?
    let jaApresentou = videoEnviado || visitaOfertada || etapa !== 'novo'
    if (!jaApresentou) {
      for (let i = 0; i < history.length; i++) {
        const h = history[i]
        if (h && h.sender === 'bot' && h.text && h.text.indexOf('Educação Personalizada') !== -1) {
          jaApresentou = true
          break
        }
      }
    }

    // -------------------------------------------------------------------
    // A FAMÍLIA QUER DESMARCAR A VISITA?
    //
    // PROBLEMA (17/11/2026, relatado pelo Alfredo): "pedi para desmarcar e ele
    // não tirou da agenda". Não existia cancelamento em lugar nenhum: nem no
    // bot, nem na agenda, nem na página pública. O bot respondia como se nada
    // tivesse acontecido e a visita continuava ocupando horário.
    //
    // A detecção é conservadora de propósito: "não vou poder ir" cancela,
    // mas "não quero desmarcar, só confirmar" NÃO cancela. Cancelar a visita
    // de alguém por engano é pior que pedir confirmação.
    // -------------------------------------------------------------------
    const NEGA_CANCELAMENTO =
      /(nao|não)\s+(quero|preciso|vou|desejo)\s+(desmarcar|cancelar)|(nao|não)\s+.*(desmarcar|cancelar)/.test(
        lower,
      )
    const PEDE_CANCELAMENTO =
      /(desmarcar|desmarca|desmarque|desmarcar\s+a\s+visita|desmarcar\s+visita|cancelar\s+a\s+visita|cancelar\s+visita|cancelar\s+o\s+agendamento|cancelar\s+agendamento|cancelamento\s+da\s+visita|quero\s+cancelar|cancela\s+a\s+visita|preciso\s+cancelar|vou\s+precisar\s+cancelar|nao\s+vou\s+(mais\s+)?(poder\s+)?ir|não\s+vou\s+(mais\s+)?(poder\s+)?ir|nao\s+consigo\s+(mais\s+)?ir|não\s+consigo\s+(mais\s+)?ir|nao\s+vou\s+(mais\s+)?conseguir|não\s+vou\s+(mais\s+)?conseguir|nao\s+poderei\s+(ir|comparecer)|não\s+poderei\s+(ir|comparecer)|nao\s+vamos\s+(mais\s+)?ir|não\s+vamos\s+(mais\s+)?ir|deixa\s+pra\s+depois|deixa\s+para\s+depois|desisto\s+da\s+visita)/.test(
        lower,
      )
    const querDesmarcar = PEDE_CANCELAMENTO && !NEGA_CANCELAMENTO

    // A visita marcada deste negócio (se houver). A agenda da escola lê
    // `deals.visit_date` — é ele que precisa ser limpo.
    let visitaMarcadaMs = 0
    let visitaMarcadaTxt = ''
    let visitaMarcadaDealId = ''
    // Todos os negócios desta família que estão ocupando a agenda.
    const visitasDoTelefone = []
    if (conv) {
      // 1º caminho: o negócio vinculado à conversa.
      try {
        const dealIdConv = conv.getString('deal')
        if (dealIdConv) {
          const dc = $app.findRecordById('deals', dealIdConv)
          const vdTxt = dc.getString('visit_date')
          if (vdTxt) {
            const ms = new Date(String(vdTxt).replace(' ', 'T')).getTime()
            if (!isNaN(ms)) {
              visitaMarcadaMs = ms
              visitaMarcadaTxt = vdTxt
              visitaMarcadaDealId = dc.id
            }
          }
        }
      } catch (_) {}

      // 2º caminho: pelo TELEFONE, entre os negócios que TÊM visita.
      //
      // A conversa nem sempre tem `deal` preenchido, e no teste de 17/11 o bot
      // respondeu "desmarquei" sem desmarcar nada por causa disso. Aqui a
      // busca é barata e certeira: filtra `visit_date != ""` no banco (são
      // poucos registros) em vez de varrer milhares de negócios e cortar no
      // limite — era por isso que o registro certo não aparecia.
      //
      // Acha TODOS os que casam: a mesma família pode ter dois registros com
      // visita (irmãos, reimportação) e os dois ocupam a agenda.
      try {
        const chaveConv = ('' + phoneNumber).replace(/\D/g, '')
        const chave9 = chaveConv.length > 9 ? chaveConv.slice(-9) : chaveConv
        // Os últimos 8 dígitos ignoram o nono dígito do celular.
        //
        // O MESMO celular brasileiro aparece de duas formas na base: com o 9
        // (5561999288607) e sem ele (556199288607). No teste de 17/11 essa
        // diferença fez o bot limpar um registro e deixar outro igual na
        // agenda — ele dizia "desmarquei" e a visita continuava lá.
        const chave8 = chaveConv.length > 8 ? chaveConv.slice(-8) : chaveConv
        const ds = $app.findRecordsByFilter(
          'deals',
          'team = {:t} && visit_date != ""',
          'visit_date',
          500,
          0,
          { t: teamId },
        )
        for (let i = 0; i < ds.length; i++) {
          const telDeal = (ds[i].getString('contact_phone') || '').replace(/\D/g, '')
          const tel9 = telDeal.length > 9 ? telDeal.slice(-9) : telDeal
          const tel8 = telDeal.length > 8 ? telDeal.slice(-8) : telDeal
          const casa = (tel9 && tel9 === chave9) || (tel8 && tel8 === chave8)
          if (!casa) continue
          const msD = new Date(String(ds[i].getString('visit_date')).replace(' ', 'T')).getTime()
          if (isNaN(msD)) continue
          // Guarda todos os ids com visita desta família.
          if (!visitasDoTelefone.length) {
            visitaMarcadaMs = msD
            visitaMarcadaTxt = ds[i].getString('visit_date')
          }
          visitasDoTelefone.push({ id: ds[i].id, ms: msD })
        }
      } catch (errBusca) {
        console.log('cancelamento: busca por telefone falhou: ' + errBusca.message)
      }
    }

    // Já falaram de visita?
    const falaDeVisita = /visita|visitar|conhecer|agendar|agendamento|tour/.test(lower)
    const diaDaSemana = /(segunda|terca|terça|quarta|quinta|sexta|sabado|sábado)/.test(lower)
    const horaCitada = /(as |às |hora|manha|manhã|tarde|\d{1,2}h)/.test(lower)

    // Informar o preço só quando a VISITA JÁ ESTIVER AGENDADA
    // (a família escolheu dia/horário) OU quando já insistiu (2º pedido em diante).
    // Ter recebido a apresentação, o vídeo ou o convite NÃO libera o preço.
    // Basta a família citar dia da semana + horário ("quarta às 10h") —
    // ela costuma responder assim, sem repetir a palavra "visita".
    const visitaAgendada = etapa === 'visita_agendada' || (diaDaSemana && horaCitada)

    // A família já viu números nesta conversa? Então ela pode continuar vendo —
    // travamos só o PRIMEIRO contato com o preço, não a conversa inteira.
    let viuValorAntes = false
    for (let i = 0; i < history.length; i++) {
      const h = history[i]
      if (h && h.sender === 'bot' && h.text && /R\$\s*[\d.]/.test(h.text)) {
        viuValorAntes = true
        break
      }
    }

    // -------------------------------------------------------------------
    // Quando o bot PODE falar de dinheiro
    //
    // Ordem da direção da escola: primeiro a família conhece a proposta
    // pedagógica e a visita; o valor vem depois. Critério objetivo:
    //   1. visita agendada de fato (dia + horário); ou
    //   2. o convite da visita já foi enviado E a família insistiu de novo
    //      (3º pedido em diante, não o 2º); ou
    //   3. a conversa já mostrou números antes — não se esconde o que já foi dito.
    // Ter recebido a apresentação ou o vídeo NÃO libera o preço.
    // -------------------------------------------------------------------
    const jaConvidouVisita =
      visitaOfertada || etapa === 'visita_ofertada' || etapa === 'visita_agendada'
    const podeInformarPreco =
      visitaAgendada || (jaConvidouVisita && priceAsks >= 3) || viuValorAntes

    // Rematrícula: a família já é da casa. NÃO convidar para visita nem
    // perguntar se quer conhecer a escola — ela já conhece.
    const ehRematricula =
      /rematric|rematrícul|rematricula|ja sou aluno|já sou aluno|meu filho estuda|minha filha estuda|sou mae de aluno|sou mãe de aluno|aluno do|aluna do|veteran/.test(
        lower,
      ) || etapa === 'rematricula'

    // Lead vinculado
    let dealId = conv ? conv.getString('deal') : ''
    let dealOwner = ''
    let dealChildName = ''
    let dealStageName = ''

    const findDealByPhone = () => {
      try {
        const deals = $app.findRecordsByFilter('deals', 'team = {:team}', '-created', 300, 0, {
          team: teamId,
        })
        for (let i = 0; i < deals.length; i++) {
          if (phoneKey(deals[i].getString('contact_phone')) === inputKey) return deals[i]
        }
      } catch (_) {}
      return null
    }

    let deal = null
    if (dealId) {
      try {
        deal = $app.findRecordById('deals', dealId)
      } catch (_) {}
    }
    if (!deal) deal = findDealByPhone()

    if (deal) {
      dealId = deal.id
      dealOwner = deal.getString('owner')
      dealChildName = deal.getString('child_name')
      try {
        const st = $app.findRecordById('pipeline_stages', deal.getString('stage'))
        dealStageName = st.getString('name')
      } catch (_) {}
    }

    // -------------------------------------------------------------------
    // 2c. MATRÍCULA CONCLUÍDA (deal won) -> tom de fidelização.
    //
    // Pedido do Alfredo (18/11/2026): o sistema respondia a família que já
    // fechou matrícula como se fosse fazer uma nova — oferta de visita, link
    // do Agendamento Paradiso, apresentação da escola. Constrangedor para
    // quem já é cliente e passa imagem de escola que não sabe quem é dela.
    //
    // A matrícula concluída está no FUNIL: deal com outcome = "won". Com ela
    // em mãos o bot troca de roteiro: acolhe, reforça que a família já faz
    // parte da escola e resolve dúvida de rotina — NUNCA oferece matrícula,
    // visita ou link de agendamento.
    // -------------------------------------------------------------------
    let dealWon = false
    if (deal) {
      try {
        dealWon = deal.getString('outcome') === 'won'
      } catch (_) {}
    }
    // Sem deal: um aluno ativo no cadastro com este telefone também prova que
    // a família já é da casa.
    //
    // CORRIGIDO 18/11/2026: esta checagem estava presa ao interruptor
    // `familia_bot_enabled`. Como esse interruptor nasce DESLIGADO (decisão do
    // Alfredo em 18/11, às 13:33), o bot NÃO reconhecia família matriculada —
    // e seguia o roteiro de captação: apresentava a escola, oferecia visita e
    // insistia em matrícula com quem já é cliente. Foi exatamente o que ele
    // relatou à noite ("uma família da escola mandou mensagem e ele ficou
    // insistindo em matrícula").
    //
    // Reconhecer quem já é da casa NÃO é recurso novo — é o mínimo para não
    // constranger a família. O interruptor continua controlando o ROTEIRO
    // completo do bot de família (promptFamilia), não o reconhecimento.
    if (!dealWon && !familiaMatriculada) {
      try {
        const chaveWon = ('' + phoneNumber).replace(/\D/g, '')
        const chaveWon8 = chaveWon.length > 8 ? chaveWon.slice(-8) : chaveWon
        const alunosWon = $app.findRecordsByFilter(
          'students',
          'team = {:t} && status = "ativo"',
          '',
          5000,
          0,
          { t: teamId },
        )
        for (let i = 0; i < alunosWon.length; i++) {
          const maeW = (alunosWon[i].getString('mother_phone') || '').replace(/\D/g, '')
          const paiW = (alunosWon[i].getString('father_phone') || '').replace(/\D/g, '')
          if (
            (maeW.length >= 8 && maeW.slice(-8) === chaveWon8) ||
            (paiW.length >= 8 && paiW.slice(-8) === chaveWon8)
          ) {
            dealWon = true
            break
          }
        }
      } catch (_) {}
    }

    // -------------------------------------------------------------------
    // 2b. Família JÁ MATRICULADA -> atendimento direto com a secretaria
    //
    // A escola separa os contatos em carteiras e etiquetas. Quem está em
    // "Pais matriculados" (ou tem etiqueta de turma) já é da casa: não deve
    // receber apresentação da escola, vídeo nem convite para visita.
    // Aqui a conversa é marcada como human_takeover e o bot responde uma única
    // vez, curta, avisando que a secretaria continua — identificando a turma.
    // -------------------------------------------------------------------
    let ehMatriculado = false
    let turmaDoAluno = ''
    let alunoNome = ''

    // a) pela etiqueta "pais matriculados" no contato
    if (deal) {
      try {
        const tagIds = deal.get('tags')
        const lista = Array.isArray(tagIds) ? tagIds : []
        for (let i = 0; i < lista.length; i++) {
          try {
            const tagRec = $app.findRecordById('tags', lista[i])
            const nomeTag = (tagRec.getString('name') || '').toLowerCase()
            if (nomeTag === 'pais matriculados') ehMatriculado = true
            if (/infantil|ano\s*\(/.test(nomeTag)) turmaDoAluno = tagRec.getString('name')
          } catch (_) {}
        }
      } catch (_) {}
    }

    // b) pela carteira "Pais matriculados"
    if (deal && !ehMatriculado) {
      try {
        const walletId = deal.getString('wallet')
        if (walletId) {
          const w = $app.findRecordById('wallets', walletId)
          if ((w.getString('name') || '').toLowerCase() === 'pais matriculados')
            ehMatriculado = true
        }
      } catch (_) {}
    }

    // c) pela base de alunos (telefone do pai ou da mãe)
    if (!ehMatriculado) {
      try {
        const alunos = $app.findRecordsByFilter('students', 'team = {:t}', '', 2000, 0, {
          t: teamId,
        })
        for (let i = 0; i < alunos.length; i++) {
          const al = alunos[i]
          const telPai = phoneKey(al.getString('father_phone'))
          const telMae = phoneKey(al.getString('mother_phone'))
          if ((telPai && telPai === inputKey) || (telMae && telMae === inputKey)) {
            ehMatriculado = true
            alunoNome = al.getString('full_name')
            turmaDoAluno = al.getString('grade') || ''
            const turmaExtra = al.getString('class')
            if (turmaExtra) turmaDoAluno = turmaDoAluno + ' · ' + turmaExtra
            const turno = al.getString('shift')
            if (turno) turmaDoAluno = turmaDoAluno + ' (' + turno + ')'
            break
          }
        }
      } catch (_) {}
    }

    // O tom de fidelização vale também para quem veio pela etiqueta/carteira
    // "pais matriculados" ou pela base de alunos — mesma família, mesmo
    // roteiro.
    //
    // AQUI, DEPOIS de `ehMatriculado` existir. Antes esta linha estava ~10
    // linhas ACIMA da declaração (`let ehMatriculado = false`), o que em
    // JavaScript é erro de TDZ: "Cannot access a variable before
    // initialization". O motor inteiro estourava e a família não recebia
    // resposta nenhuma (500 no webhook). Foi o que derrubou o atendimento em
    // 18/11 à noite.
    if (ehMatriculado) dealWon = true
    // Pedido explicito de falar com uma pessoa.
    //
    // ANTES a regex aceitava qualquer mensagem que contivesse "responsavel",
    // "secretaria" ou "direcao" — palavras que aparecem o tempo todo numa
    // conversa de escola ("sou o responsavel pela minha filha", "vi na
    // secretaria"). Resultado: o bot transferia quase todo mundo no primeiro
    // "oi" e a conversa morria. Agora exige VERBO de pedido + PESSOA.
    const verboHumano =
      '(falar|falo|chamar|chama|passar|passe|atender|atende|quero|queria|preciso|gostaria|pode)'
    const pessoaHumano =
      '(atendente|humano|humana|pessoa( de verdade)?|alguem|alguém|secretaria|secretario|secretária|coordenacao|coordenação|coordenador|direcao|direção|responsavel pelo atendimento)'
    const askHuman =
      new RegExp(verboHumano + '.{0,25}' + pessoaHumano).test(lower) ||
      /(nao quero falar com (bot|robo|robô|maquina|máquina))|(atendimento humano)|(pessoa de verdade)/.test(
        lower,
      )
    const negative =
      /horrivel|horrível|pessimo|péssimo|absurdo|recla|processar|procon|raiva|incompetente|descaso|nao respondem|não respondem/.test(
        lower,
      )
    // Pedido de desconto NÃO é motivo de transferência: o documento manda
    // simular (irmãos, pontualidade, anuidade) antes de qualquer transbordo.
    // Só transfere quando a família pede algo fora da tabela.
    const wantsOffTable =
      /bolsa|bolsa de estudo|desconto especial|condicao especial|condição especial|negociar valor|abater|abatimento|descontinho/.test(
        lower,
      )

    // Transferencia para humano.
    //
    // Ser familia matriculada NAO transfere mais sozinho: o bot reconhece a
    // familia, oferece as duas saidas (seguir por aqui ou falar com a
    // secretaria) e sO transfere se ela pedir. Antes, reconhecer a familia ja
    // marcava human_takeover — e a conversa terminava na primeira mensagem,
    // mesmo quando a familia queria so tirar uma duvida simples.
    let needsHandoff = askHuman || negative || wantsOffTable
    let handoffReason = ''
    if (semAgenteAtivo) {
      needsHandoff = true
      handoffReason =
        'Atendimento automático indisponível — nenhum agente ativo no time (aguardando humano)'
    }
    if (!semAgenteAtivo && ehMatriculado && needsHandoff)
      handoffReason =
        'Família já matriculada' +
        (turmaDoAluno ? ' (' + turmaDoAluno + ')' : '') +
        (askHuman
          ? ' — pediu atendimento com a secretaria'
          : negative
            ? ' — demonstrou insatisfação'
            : ' — pedido fora da tabela')
    else if (askHuman) handoffReason = 'Família pediu para falar com uma pessoa da secretaria'
    else if (negative) handoffReason = 'Família demonstrou insatisfação — atendimento prioritário'
    else if (wantsOffTable)
      handoffReason =
        'Família pediu condição fora da tabela (bolsa/negociação) — decisão da secretaria'

    // -------------------------------------------------------------------
    // 4. Monta a resposta
    // -------------------------------------------------------------------
    let reply = ''
    const firstName = familyName ? familyName.replace(/^Fam[íi]lia\s+/i, '').split(' ')[0] : ''

    if (semAgenteAtivo) {
      // BOT MUDO: sem agente ativo, nenhuma resposta automática — nem canned
      // de transbordo. Só a bolha da família entra no histórico; o aviso
      // para a secretaria é o handoff da seção 8.
      reply = ''
    } else if (dealWon && !askHuman && !negative && !wantsOffTable) {
      // Familia ja matriculada (etiqueta/carteira, aluno ativo ou deal won):
      // NAO transfere na hora.
      //
      // Antes, reconhecer a familia bastava para cair em human_takeover e a
      // conversa morria ali. Agora o bot cumprimenta, mostra que reconheceu a
      // familia e DA A OPCAO: seguir por aqui ou falar com a secretaria. Se ela
      // pedir a secretaria, a proxima mensagem dispara o transbordo normal.
      reply =
        'Oi! Que bom falar com você 💛 Reconheci aqui que você já é da nossa família Paradiso' +
        (turmaDoAluno ? ' (' + turmaDoAluno + ')' : '') +
        '. Posso te ajudar por aqui mesmo, ou, se preferir, chamo a secretaria para continuar o atendimento. O que fica melhor para você?'
    } else if (needsHandoff && !semAgenteAtivo) {
      if (askHuman) {
        reply =
          'Claro! Já chamei a secretaria para continuar o atendimento com você. ' +
          'Eles respondem por aqui mesmo, tá bom? 💛'
      } else if (negative) {
        reply =
          'Sinto muito por isso, de verdade. Já sinalizei para a secretaria, ' +
          'que vai te responder com prioridade 💛'
      } else {
        reply =
          'Para bolsa de estudo ou uma condição fora da nossa tabela, quem trata é a secretaria — ' +
          'já pedi que continuem o atendimento com você por aqui. Enquanto isso, posso te ajudar em outra dúvida?'
      }
    } else {
      // ---- Contexto de conversa para a IA (últimas 12 mensagens) ----
      const convoLines = []
      const startAt = Math.max(0, history.length - 12)
      for (let i = startAt; i < history.length; i++) {
        const h = history[i]
        if (!h || !h.text) continue
        convoLines.push((h.sender === 'family' ? 'Família' : 'Atendente') + ': ' + h.text)
      }
      const convoText = convoLines.length > 0 ? convoLines.join('\n') : '(primeira mensagem)'

      // -----------------------------------------------------------------
      // DE ONDE VEM O NOME QUE O BOT USA
      //
      // ACONTECEU (17/11/2026): o bot cumprimentou por "Vanessa" uma pessoa
      // que nunca disse esse nome. O nome vinha do campo `family_name` da
      // conversa — um registro que pode ser de outro uso do mesmo número, ou
      // de um contato importado. O bot tratava isso como fato.
      //
      // Regra nova: o nome só é usado quando vem do PERFIL DO WHATSAPP desta
      // mensagem (o que a própria pessoa tem no aparelho). O `family_name`
      // gravado continua servindo para a secretaria identificar a conversa na
      // Central, mas NÃO entra na boca do bot.
      // -----------------------------------------------------------------
      const displayName = (body.contact_name || body.profile_name || '').trim()
      const nomeDoPerfil = displayName.replace(/^Fam[íi]lia\s+/i, '').split(' ')[0]
      const greeting = nomeDoPerfil
        ? 'A família já é conhecida: ' + nomeDoPerfil + '.'
        : 'NAO use nenhum nome para chamar a familia: voce nao sabe o nome dela. Se precisar, pergunte.'

      // A família falou de família fundadora? (regra 1.1 do manual)
      const falouFundadora = /fundadora/.test(lower)
      const regraFundadora = falouFundadora
        ? 'A família CITOU família fundadora. Pode falar do benefício, mas confirme a categoria (A 15%, B 10% ou C 5%) antes de simular.'
        : 'A família NAO citou família fundadora. E PROIBIDO mencionar, sugerir, oferecer ou perguntar sobre desconto de família fundadora ' +
          'nesta resposta e em qualquer outra. Ao falar de descontos, cite APENAS pontualidade (5%), antecipação de anuidade (12%/10%) e desconto progressivo de irmãos.'

      // Link do vídeo: só inclui se ainda não foi enviado
      const linkVideo = videoEnviado
        ? 'O video JA foi enviado nesta conversa. NAO repita o link do video.'
        : 'Inclua o link do video de apresentacao exatamente assim: ' + VIDEO_URL

      // -----------------------------------------------------------------
      // PRIMEIRO CONTATO: CONVERSA, NÃO FORMULÁRIO
      //
      // Antes, a primeira resposta já vinha com apresentação, vídeo e link da
      // agenda — três coisas de uma vez, o que parece robô e queima o contato
      // inicial. Agora o primeiro contato é só conversa: acolhe, responde o que
      // a família perguntou e faz uma pergunta simples.
      // -----------------------------------------------------------------
      const regraPrimeiroContato = isFirstContact
        ? '\n\nPRIMEIRO CONTATO — REGRAS QUE VALEM MAIS QUE AS OUTRAS NESTA MENSAGEM:' +
          '\n- NAO envie NENHUM link nesta mensagem. Nem video, nem agendamento. Nenhum.' +
          '\n- NAO apresente a escola em bloco, NAO liste diferenciais em tópicos e NAO convide para visita ainda.' +
          '\n- Escreva como uma pessoa da secretaria escreveria no WhatsApp: 2 ou 3 linhas, tom de conversa, sem formalidade de e-mail.' +
          '\n- Acolha o que ela disse e responda a pergunta dela, se houver.' +
          '\n- Termine com UMA pergunta simples e humana — o nome dela, ou a idade da criança, ou o que ela procura. Escolha uma só.' +
          '\n- Se ela só disse "oi", responda no mesmo nível: cumprimente, diga que fica à disposição e pergunte como pode chamá-la.'
        : ''

      // -------------------------------------------------------------------
      // PROMPT DO BOT DE FAMÍLIA MATRICULADA
      //
      // Roteiro completamente diferente do de captação: nada de apresentar a
      // escola, nada de vídeo, nada de convite para visita. A família já é da
      // casa — o que ela precisa é de resposta de rotina e, quando o assunto
      // exigir uma pessoa, da secretaria.
      // -------------------------------------------------------------------
      const promptFamilia =
        'Você atende o WhatsApp da secretaria da ' +
        teamName +
        ', falando com família que JÁ TEM ALUNO MATRICULADO na escola.' +
        '\n\n' +
        'REGRA QUE VALE MAIS QUE TODAS: esta família já é da casa. NUNCA apresente a escola,' +
        ' NUNCA ofereça vídeo, NUNCA convide para visita e NUNCA fale de matrícula ou preço de mensalidade.' +
        '\n\n' +
        'COMO COMEÇAR' +
        '\n- Se for a primeira mensagem da conversa, cumprimente pelo nome e pergunte em que você pode ajudar.' +
        '\n- Se a pessoa já disse o que quer, responda direto o que ela perguntou.' +
        '\n- Sempre ofereça a opção de falar com a secretaria, em uma frase curta.' +
        (familiaAluno
          ? '\n- O aluno desta família no cadastro é ' +
            familiaAluno +
            '. Use o nome apenas se fizer sentido na conversa.'
          : '') +
        '\n\n' +
        'REGRAS OBRIGATÓRIAS DE FORMATO' +
        '\n- Português do Brasil, no máximo 4 linhas, tom de conversa no WhatsApp.' +
        '\n- Sem "prezado", sem lista de tópicos, sem markdown com asteriscos duplos.' +
        '\n- Uma única pergunta ao final, e só se fizer sentido.' +
        '\n- Não se apresente como IA: você atende pela secretaria.' +
        '\n\n' +
        'NUNCA INVENTE DATA, HORÁRIO OU PREÇO' +
        '\n- Use apenas o que estiver na base de conhecimento abaixo.' +
        '\n- Se a informação não estiver lá, diga que a secretaria confirma esse ponto — sem prometer prazo de retorno.' +
        '\n- Calendário 2027, cantata e ingressos: se as datas não estiverem na base, NÃO invente. Diga que a secretaria envia.' +
        '\n- Ingressos da cantata são vendidos pela AgendaEdu: informe isso, e não tente vender nem reservar por aqui.' +
        '\n\n' +
        'QUANDO PASSAR PARA A SECRETARIA' +
        '\nAssuntos que precisam de uma pessoa: boleto e pagamento, rematrícula, vaga de irmão,' +
        ' ocorrência ou saúde do aluno, documento, reclamação. Diga que a secretaria continua por aqui e encerre sem prometer horário.' +
        (familiaSecretaria
          ? '\nSe a família pedir um telefone, informe que a secretaria atende também pelo ' +
            familiaSecretaria +
            '.'
          : '')

      const systemPrompt =
        familiaMatriculada || dealWon
          ? promptFamilia + '\n\nBASE DE CONHECIMENTO:\n' + kbText
          : agentPurpose +
            '\n\n' +
            'REGRAS OBRIGATÓRIAS DE FORMATO:\n' +
            '- Responda em português do Brasil, no máximo 4 linhas.\n' +
            '- RESPONDA à pergunta da família usando a base de conhecimento acima: mandar só o link de agendamento NUNCA é resposta.\n' +
            '- Escreva como gente conversando no WhatsApp: frases curtas, diretas, sem "prezado", sem "venho por meio desta", sem lista de tópicos na maioria das mensagens.\n' +
            '- Todo link vem no fim, precedido de texto, chamando a página de agendamento de "' +
            NOME_AGENDA +
            '" — nunca a URL crua.\n' +
            '- Uma única pergunta ao final, e só se fizer sentido.\n' +
            '- Sem markdown com asteriscos duplos. Para negrito use *texto*.\n' +
            '- Não se apresente como IA. Você atende pela secretaria.\n' +
            '- Nunca invente valores, datas ou condições. Use só o que está na base abaixo.\n' +
            // ANTES: "Se a informação não estiver na base, diga que vai confirmar com
            // a secretaria." Essa instrução parecia prudente e produzia o defeito
            // mais caro do atendimento: 7 de 78 respostas empurraram a família para
            // a secretaria ("vou confirmar e te retorno"), a pessoa ficava esperando,
            // ninguém voltava, e ela concluía que a escola não a queria.
            //
            // A regra nova não proíbe passar para humano — proíbe PROMETER retorno
            // que o atendimento não controla. E manda resolver com o que se sabe.
            '- Se a resposta NAO estiver na base, NAO prometa retorno ("vou confirmar e te aviso", "vou verificar com a secretaria"). ' +
            'Em vez disso: (1) ofereça o que voce sabe sobre o assunto; (2) diga que a secretaria confirma esse ponto na visita; (3) termine convidando para a visita ou pedindo o dado que falta. ' +
            'Promessa de retorno sem data e o que mais faz a familia desistir.\n' +
            // A conversa tem UM objetivo declarado, mas a instrução antiga dizia só
            // "levar a agendar" — e a IA, para cumprir, empurrava o link em toda
            // mensagem, inclusive na primeira, antes de saber o nome da criança.
            // A meta continua a mesma; o que muda é que ela é alcançada em etapas.
            '- Objetivo da conversa: levar a família a agendar uma visita, em etapas — primeiro entender quem é a criança, depois apresentar o que faz sentido para ela, e só então convidar para a visita.\n' +
            '- NUNCA invente links. O único link de video permitido é ' +
            VIDEO_URL +
            ' e o de agendamento é ' +
            VISITA_URL +
            '. Qualquer outro link e proibido.\n' +
            '- NUNCA diga que o video foi enviado se voce nao colou o link dele nesta mensagem.\n' +
            '- ' +
            regraFundadora +
            '\n' +
            '- ' +
            linkVideo +
            '\n' +
            (greeting ? '- ' + greeting + '\n' : '') +
            regraPrimeiroContato

      // Estado da jornada, para a IA saber de onde retomar
      let estadoJornada =
        'ETAPA ATUAL: primeiro contato. A família ainda NAO recebeu apresentacao nem video.'
      if (etapa !== 'novo' || jaApresentou) {
        estadoJornada =
          'ETAPA ATUAL: a escola JA foi apresentada.' +
          (videoEnviado ? ' O video ja foi enviado.' : ' O video ainda NAO foi enviado.') +
          (visitaOfertada
            ? ' O convite para a visita ja foi feito.'
            : ' A visita ainda NAO foi convidada.')
      }

      // A família já respondeu que quer a escola do Guará?
      // Detecta pela própria conversa, para não virar um robô que repete a
      // mesma pergunta a cada mensagem — o que é pior que não perguntar.
      let jaFalouDeLocal = false
      try {
        for (let i = 0; i < history.length; i++) {
          const h = history[i]
          if (h && h.sender === 'family' && h.text) {
            const tx = ('' + h.text).toLowerCase()
            if (
              /(guar[áa]|bras[íi]lia|distrito federal|\bdf\b|mudando|mudar para|vou me mudar|me mudei|morar em bras|estou no df|sou de bras)/.test(
                tx,
              )
            ) {
              jaFalouDeLocal = true
              break
            }
          }
        }
      } catch (_) {}

      // -----------------------------------------------------------------
      // A família já respondeu à pergunta de localização? (critério por
      // CONVERSA, não por palavra-chave)
      //
      // O bloco acima só reconhece quem ESCREVE "Guará", "Brasília" ou "DF".
      // Mas a resposta mais comum de todas é "sim" — e "sim" não casa com
      // nenhum daqueles termos. Resultado: o bot perguntava, a família
      // confirmava, e ele perguntava de novo, palavra por palavra, o que faz
      // a família concluir que está falando com robô quebrado.
      //
      // Caso real (17/11/2026, Família Almeida): o bot perguntou "Só
      // confirmando: o seu interesse é na nossa escola no Guará II?"; a
      // família respondeu "sim"; na mensagem seguinte o bot repetiu a mesma
      // pergunta, letra por letra.
      //
      // Regra nova, que é como uma pessoa conversa: se o BOT já fez a
      // pergunta e a família disse QUALQUER COISA depois dela, está
      // respondida. Não se pergunta duas vezes a mesma coisa. Vale inclusive
      // para resposta negativa — o objetivo é não repetir, e o prompt já
      // proíbe recusar a família.
      // -----------------------------------------------------------------
      try {
        let ultimaPerguntaLocal = -1
        for (let i = 0; i < history.length; i++) {
          const h = history[i]
          if (!h || h.sender !== 'bot' || !h.text) continue
          const txBot = '' + h.text
          if (
            /(guar[áa]|bras[íi]lia)/i.test(txBot) &&
            /\?/.test(txBot) &&
            /(interesse|confirma|mesmo|seria essa)/i.test(txBot)
          ) {
            ultimaPerguntaLocal = i
          }
        }
        if (ultimaPerguntaLocal >= 0) {
          for (let j = ultimaPerguntaLocal + 1; j < history.length; j++) {
            const hj = history[j]
            if (!hj || hj.sender !== 'family') continue
            if (('' + (hj.text || '')).trim().length > 0) {
              jaFalouDeLocal = true
              break
            }
          }
        }
      } catch (errJaLocal) {
        console.log('detecção de resposta de localização: ' + errJaLocal.message)
      }

      // Regra de localização: precede o convite da visita quando a família
      // fala de outro DDD. Sem isso o bot convida para o Guará uma família do
      // Rio ou de Goiânia e a conversa morre ali.
      let regraLocal = ''
      if (foraDoDf && !jaFalouDeLocal) {
        regraLocal =
          '\n\nATENCAO A LOCALIZACAO: o telefone desta familia e do DDD ' +
          dddFamilia +
          ', ou seja, de FORA do Distrito Federal. A escola tem UMA unidade, no Guara II (Brasilia-DF). ' +
          '\nANTES de convidar para a visita presencial, pergunte em UMA linha se o interesse e mesmo na escola do Guara II, DF. ' +
          '\nExemplo de como perguntar: "Só confirmando: o seu interesse é na nossa escola no Guará II, aqui no Distrito Federal?" ' +
          '\nNAO presuma que a familia nao pode vir. Pode ser que esteja se mudando, tenha parentes aqui ou queira a escola mesmo de longe. ' +
          '\nSe a familia ja confirmou que quer a escola do Guara, ou se ela mesma falou que vai se mudar para Brasilia, NAO pergunte de novo: siga a conversa normalmente. ' +
          '\nNAO diga que a escola "nao atende" esse estado e NAO recuse a familia.'
      }

      let regraPreco = ''
      if (pedePreco && !podeInformarPreco) {
        regraPreco =
          '\n\nREGRA DURA SOBRE PRECO: a familia pediu valor, mas ainda NAO recebeu o convite da visita. ' +
          'E PROIBIDO escrever qualquer numero de mensalidade, qualquer valor em reais e qualquer percentual de desconto nesta resposta. ' +
          'Nao escreva a palavra R$ em nenhuma hipotese. ' +
          // ANTES dizia "(3) o convite para a visita com dois horarios concretos".
          // Isso mandava a IA inventar horário — exatamente o que a trava de
          // disponibilidade precisa apagar depois. Instrução e trava brigavam, e
          // a família recebia "quinta às 14h está disponível" para um horário
          // que talvez não exista.
          'Em vez disso, responda assim: (1) duas linhas com os diferenciais da escola ligados ao que a familia contou; ' +
          '(2) o convite para a visita, dizendo que ela escolhe o dia e o horario na pagina de agendamento; ' +
          '(3) UMA pergunta curta. ' +
          'NUNCA cite dia, data ou horario de visita: voce nao tem a agenda. Quem mostra o que esta livre e a pagina. ' +
          'Se a familia perguntou o preco, diga que na visita a secretaria apresenta as condicoes com calma, e siga para o convite.'
      } else if (pedePreco && podeInformarPreco) {
        regraPreco =
          '\n\nATENCAO: a familia ja recebeu o convite da visita e insistiu no valor. Agora informe o valor, ' +
          'seguindo a tabela e o padrao de simulacao, com o aviso de IA. ' +
          'Depois do valor, retome o convite da visita — o valor nao substitui a visita.'
      } else if (perguntaIdade && !podeInformarPreco) {
        regraPreco =
          '\n\nPERGUNTA DE IDADE (nao e pergunta de preco): responda a partir de qual idade a escola atende ' +
          '(1 ano completo) em UMA linha, confirme que ha turma para a idade que a familia citou ' +
          'e JA convide para a visita na mesma mensagem, com o link da agenda. ' +
          'E PROIBIDO escrever qualquer valor, R$ ou percentual nesta resposta. ' +
          'Em vez do preco, diga que na visita a secretaria mostra as condicoes com calma.'
      }

      // O valor nunca abre a conversa.
      if (!podeInformarPreco) {
        regraPreco +=
          '\n\nVALOR NAO ABRE CONVERSA: nenhuma mensagem traz preco, mensalidade, R$ ou percentual de ' +
          'desconto enquanto a visita nao estiver agendada. Primeiro a proposta pedagogica e a visita.'
      }

      // Rematrícula: nada de vídeo, nada de convite para visita.
      let regraVideo = ''
      if (ehRematricula) {
        regraVideo =
          '\n\nREMATRICULA: NAO envie video, NAO apresente a escola, NAO convide para visita. ' +
          'A familia ja e da casa. Va direto a prazos, valores, condicoes e documentos.'
      } else if (isFirstContact) {
        // Primeiro contato: o vídeo NÃO vai junto. Ele entra depois, quando a
        // conversa já começou e a família demonstrou interesse.
        regraVideo =
          '\n\nNAO envie o video nesta primeira mensagem. O video entra na proxima troca.'
      } else if (reply && false) {
        // (ramo inalcancavel: mantido so para deixar a cadeia explicita)
        regraVideo = ''
      } else if (!videoEnviado) {
        regraVideo =
          '\n\nVIDEO — PASSO 2 DA JORNADA: inclua o link do video de apresentacao ' +
          'no fim da mensagem, exatamente assim: Veja um pouco da nossa escola: ' +
          VIDEO_URL +
          '\nSe a familia ainda nao viu o video, NAO convide para visita sem antes mandar o video.' +
          '\nNUNCA pergunte se ela quer ver o video: se perguntar, mande na mesma mensagem sem pedir permissao. ' +
          'Perguntar e mandar junto e contraditorio — o certo e escolher um: mandar o video, ou so perguntar e esperar.'
      }

      // Horários: o bot NÃO pode inventar. A agenda real é a página da escola
      // (/visita/<slug>), que já mostra só o que está livre.
      // Oferecer "terça às 10h" quando na terça não há vaga gera frustração.
      //
      // A REGRA DO ALFREDO (14/11/2026): "envie link de agendamento para os
      // novos leads ou para quem pedir".
      //   - lead novo (primeira conversa, jornada em 'novo') → o link vai já na
      //     apresentação, junto do vídeo, porque é o convite que a escola quer;
      //   - quem PEDE para agendar → o link vai na hora, sem esperar o passo 2
      //     da jornada (antes o bot só convidava sem link até ter mandado o
      //     vídeo, e quem pedia horário ficava sem o link);
      //   - rematrícula → nunca, a família já é da casa.
      const ehLeadNovo = !visitaOfertada && !videoEnviado && etapa === 'novo'
      const pedeAgendar =
        /(como|onde|quando)\s+(eu\s+)?(agendo|agendar|marco|marcar|posso\s+agendar)|(quero|gostaria)\s+(de\s+)?(agendar|marcar|visitar)|(tem|ha|há)\s+(horario|horário|vaga)|quais\s+(os\s+)?(horarios|horários)|disponibilidade/.test(
          lower,
        )
      let regraVisita = ''
      if (ehRematricula) {
        regraVisita =
          '\n\nNAO convide para visita e NAO pergunte se a familia quer conhecer a escola — ela ja conhece.'
      } else if (pedeAgendar) {
        // Pedido explícito: o link é a resposta principal da mensagem.
        //
        // ACONTECEU (14/11/2026, conversa de teste): a família escreveu "pode
        // ser quinta às 14h?" e o bot respondeu "Quinta-feira às 14h está
        // disponível. Posso confirmar sua visita para esse horário?". Era
        // MENTIRA — ele não consulta agenda nenhuma — e pior: tomou para si a
        // confirmação, que é da secretaria. Se a família acreditasse, apareceria
        // na escola num horário que talvez não exista.
        //
        // A regra agora é explícita sobre isso, porque instrução vaga a IA
        // contorna: ela cita o dia que a família propôs e inventa a vaga.
        regraVisita =
          '\n\nA FAMILIA QUER AGENDAR AGORA. Coloque o link ja nesta mensagem, em linha propria, apresentando a pagina como "' +
          NOME_AGENDA +
          '", e diga que ela escolhe o horario que ficar melhor: ' +
          VISITA_URL +
          '\nPROIBIDO ABSOLUTAMENTE: dizer que um dia/horario "esta disponivel", "tem vaga", "esta livre" ou "posso confirmar". Voce NAO tem a agenda. ' +
          '\nSe a familia propuser um dia e horario, NAO confirme e NAO negue: diga apenas que a pagina mostra os horarios realmente livres e que, depois de escolher, a visita aparece na agenda da escola. ' +
          '\nNAO peca desculpas e NAO diga que vai verificar disponibilidade.'
      } else if (ehLeadNovo) {
        // Lead novo: conversa primeiro, convite depois.
        //
        // Antes esta regra mandava apresentação + vídeo + link numa mensagem
        // só. A família nova recebia três coisas de uma vez, sem ter pedido
        // nenhuma delas — era o que mais parecia robô no primeiro contato.
        // Agora o primeiro contato é só conversa; o convite vem na troca
        // seguinte, quando ela já respondeu algo.
        regraVisita =
          '\n\nLEAD NOVO: NAO envie o link da agenda nesta mensagem e NAO convide para visita ainda. ' +
          '\nConverse: acolha, responda o que ela perguntou e faça UMA pergunta simples. ' +
          '\nO convite para a visita e o link da agenda entram na PROXIMA mensagem, depois que ela responder.'
      } else if (!visitaOfertada || falaDeVisita) {
        regraVisita =
          '\n\nVISITA: convide a familia para conhecer a escola e envie o link da agenda para ela escolher o horario: ' +
          VISITA_URL +
          '\nApresente o link pelo nome, como "' +
          NOME_AGENDA +
          '" — nunca jogue a URL crua.' +
          '\nPROIBIDO inventar dia e horario ("terca as 10h", "quinta as 15h"). Voce NAO sabe a disponibilidade. ' +
          'Diga que ela escolhe o melhor horario direto no link, e que a secretaria confirma.'
      }

      const userPrompt =
        'BASE DE CONHECIMENTO DA ESCOLA:' +
        kbText +
        (relevantQa ? '\n\nPERGUNTAS E RESPOSTAS PERTINENTES:\n' + relevantQa : '') +
        (allQa ? '\n\nOUTRAS PERGUNTAS FREQUENTES:\n' + allQa : '') +
        '\n\n' +
        estadoJornada +
        regraLocal +
        regraPreco +
        regraVideo +
        regraVisita +
        '\n\nDIFERENCIAIS PARA CITAR (escolha 2 ou 3, os que combinam com o que a familia contou): ' +
        'educacao personalizada (cada crianca unica, com plano de aprendizagem individualizado) · ' +
        'escola catolica fundada por familias, sob Sao Felipe Neri · ' +
        'ingles diario em parceria com a Thomas Bilíngue · ' +
        'psicomotricidade e atividade fisica diaria · ' +
        'musica com repertorio classico e popular brasileiro · ' +
        'programa de virtudes · ' +
        'adoracao semanal · ' +
        'turmas pequenas (ate 16 na Educacao Infantil e 22 no Fundamental) · ' +
        'alimentacao saudavel · ' +
        'preceptorias individuais com a familia.' +
        '\n\nCONVERSA ATÉ AGORA:\n' +
        convoText +
        '\n\nNOVA MENSAGEM DA FAMÍLIA' +
        (displayName ? ' (' + displayName + ')' : '') +
        ':\n' +
        message +
        '\n\nResponda apenas com a mensagem que será enviada no WhatsApp.'

      let aiText = ''
      try {
        const aiReply = $ai.chat({
          model: 'fast',
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        })
        aiText =
          (aiReply &&
            aiReply.choices &&
            aiReply.choices[0] &&
            aiReply.choices[0].message &&
            aiReply.choices[0].message.content) ||
          ''
      } catch (errAi) {
        console.log('bot: erro na IA:', errAi.message)
      }

      reply = (aiText || '').trim()
      if (!reply) reply = agentFallback
      if (semAgenteAtivo) reply = '' // bot mudo: nunca há fallback sem agente ativo

      // Primeiro contato: garante a saudação e o pedido do nome/idade
      if (isFirstContact) {
        const hasHello = /^(oi|ola|olá|bom dia|boa tarde|boa noite|que bom|seja)/i.test(reply)
        if (!hasHello) {
          // "Olá!" com "Q" maiúsculo parecia certo, mas a limpeza de nome
          // logo abaixo removia a palavra seguinte e a frase saía
          // "Olá! bom ter você por aqui" — sem o "Que", parecendo truncada.
          // Frase curta e sem dependência do resto:
          reply = 'Olá! Tudo bem? Aqui é a secretaria da ' + teamName + ' 💛 ' + reply
        }
      }

      // ---------------------------------------------------------------
      // NOME NA SAUDAÇÃO: só quando é o nome que a própria família deu.
      //
      // ACONTECEU (17/11/2026, teste do Alfredo): ele mandou "oi" para o
      // celular da escola e o bot respondeu "Oi, Vanessa!". O campo
      // `family_name` daquela conversa guardava "Vanessa" — de um uso anterior
      // do número. O bot cumprimentou por um nome que ninguém confirmou, na
      // PRIMEIRA mensagem de uma família nova.
      //
      // Regra: no primeiro contato (família nunca escreveu nesta conversa) o
      // bot NÃO usa nome nenhum; ele pergunta como pode chamar a família.
      // ---------------------------------------------------------------
      if (isFirstContact) {
        const antes = reply
        reply = reply
          .replace(
            /^(\s*(oi|ola|olá|bom dia|boa tarde|boa noite))[,!.\s]+([A-ZÀ-Ý][a-zà-ÿ]{2,})(?=[,!.?\s])/i,
            '$1',
          )
          .trim()
        // Se o nome foi removido, a frase ficou começando com vírgula ou com
        // "Oi, bem?" — reescreve a abertura para algo que soe humano.
        if (antes !== reply) {
          reply = reply
            .replace(/^(\s*(oi|ola|olá|bom dia|boa tarde|boa noite))[\s,!.]+/i, '$1! ')
            // Sobrou fragmento da saudação ("Oi! bem?"): repara para uma
            // abertura inteira, em vez de deixar a frase pela metade.
            .replace(/^(oi|olá|ola)[!,.]?\s*(bem|tudo bem)\s*\?/i, 'Oi! Tudo bem?')
            .replace(/^(bom dia|boa tarde|boa noite)[!,.]?\s*(bem|tudo bem)\s*\?/i, '$1! Tudo bem?')
            .replace(/\s{2,}/g, ' ')
            .trim()
        }
        if (!reply || reply.length < 8) {
          reply = 'Como posso te chamar?'
        }
      }

      // Normaliza a formatação para o padrão do WhatsApp
      reply = reply
        .replace(/\*\*(.*?)\*\*/g, '*$1*')
        .replace(/^[ \t]*[-*][ \t]+/gm, '• ')
        .replace(/\n{3,}/g, '\n\n')
        .trim()

      // ---------------------------------------------------------------
      // ANTI-ALUCINAÇÃO DE LINKS
      // A IA inventa URLs de vídeo ("youtu.be/ExemploVideo", "example.com").
      // Só sobrevivem as URLs oficiais; qualquer outra é removida.
      // ---------------------------------------------------------------
      const urlsPermitidas = [VIDEO_URL, VISITA_URL, 'escolaparadiso.com.br']
      try {
        const achadas = reply.match(/https?:\/\/[^\s)\]]+/g) || []
        for (let i = 0; i < achadas.length; i++) {
          const u = achadas[i]
          let ok = false
          for (let p = 0; p < urlsPermitidas.length; p++) {
            if (u.indexOf(urlsPermitidas[p]) !== -1) {
              ok = true
              break
            }
          }
          if (!ok) {
            reply = reply.split(u).join('')
          }
        }
        reply = reply
          .replace(/[ \t]{2,}/g, ' ')
          .replace(/[ \t]+([,.;!?])/g, '$1')
          .replace(/\n{3,}/g, '\n\n')
          .trim()
      } catch (errUrl) {
        console.log('anti-alucinação de URL:', errUrl.message)
      }

      // ---------------------------------------------------------------
      // PRIMEIRO CONTATO NUNCA LEVA LINK
      //
      // Instrução no prompt a IA quase sempre cumpre, mas "quase" não serve:
      // aqui o link é REMOVIDO de qualquer forma na primeira mensagem, seja
      // qual for o motivo que o tenha colocado lá. A família nova recebe
      // conversa, não endereço.
      // ---------------------------------------------------------------
      // Remove a FRASE que anunciava o link, não só a URL.
      //
      // DEFEITO VISTO EM PRODUÇÃO (18/11/2026): a família mandava "quero
      // agendar uma visita" e recebia:
      //
      //   "Claro, vamos agendar sua visita!
      //    Você pode escolher o melhor horário no"
      //
      // A remoção apagava o endereço e deixava a frase pendurada no "no",
      // porque o texto que introduzia o link não era removido. Além de feio,
      // a família não recebia convite nenhum — só um defeito.
      //
      // Agora: tira a sentença inteira quando ela só existia para apresentar
      // o link. Se a frase tiver conteúdo próprio (um dia, um horário), o
      // link sai e o resto fica.
      const removerFraseDoLink = (texto) => {
        const frases = texto.split(/(?<=[.!?])\s+/)
        const mantidas = []
        for (let f = 0; f < frases.length; f++) {
          const frase = frases[f]
          const temLink =
            frase.indexOf(VISITA_URL) !== -1 ||
            frase.indexOf(VIDEO_URL) !== -1 ||
            frase.toLowerCase().indexOf(NOME_AGENDA.toLowerCase()) !== -1
          if (!temLink) {
            mantidas.push(frase)
            continue
          }
          // Sem o link, a frase ainda diz algo útil?
          const semLink = frase
            .split(VISITA_URL)
            .join('')
            .split(VIDEO_URL)
            .join('')
            .replace(new RegExp(NOME_AGENDA + '\\s*:?', 'gi'), '')
            .replace(/https?:\/\/\S+/g, '')
            .replace(/\s{2,}/g, ' ')
            .trim()
          // Termina em preposição/artigo solto = frase quebrada: descarta.
          const pendurada =
            /(?:\b(no|na|em|de|do|da|para|pra|pelo|pela|com|a|o|e|ou)|\/)\s*[.!?]?$/i.test(semLink)
          const poucaCoisa = semLink.replace(/[^a-zA-ZÀ-ÿ]/g, '').length < 25
          if (pendurada || poucaCoisa) continue
          mantidas.push(semLink)
        }
        return mantidas.join(' ').trim()
      }

      if (isFirstContact && !ehRematricula) {
        try {
          reply = removerFraseDoLink(reply)
            .replace(/[ \t]{2,}/g, ' ')
            .replace(/[ \t]+([,.;!?])/g, '$1')
            .replace(/\n{3,}/g, '\n\n')
            .trim()
        } catch (errLink1) {
          console.log('primeiro contato sem link: ' + errLink1.message)
        }
      }

      // ---------------------------------------------------------------
      // ANTI-ALUCINAÇÃO DE HORÁRIO
      // A IA inventa dia e hora de visita ("terca as 10h", "quinta as 15h")
      // e depois a secretaria nao tem aquela vaga. Removemos o trecho com
      // horario inventado e deixamos o link da agenda, que e onde a familia
      // escolhe um horario que existe de verdade.
      // ---------------------------------------------------------------
      if (reply.indexOf(VISITA_URL) !== -1 || falaDeVisita) {
        try {
          const DIAS = 'segunda|terca|terça|quarta|quinta|sexta|sabado|sábado|domingo'
          const HORA = '\\d{1,2}(:\\d{2})?\\s*(h|hs|horas)?'
          // "terca as 10h", "quinta-feira as 15h", "dia 20 as 9h"
          const reDataHora = new RegExp(
            '\\b(dia\\s+\\d{1,2}|(' +
              DIAS +
              ')(-feira)?)\\s*(,|às|as|a\\s+partir\\s+das)?\\s*' +
              HORA +
              '\\b',
            'gi',
          )
          // so age em frases que falam de horario de visita
          const frases = reply.split(/(?<=[.!?])/)
          const limpas = frases.map((f) => {
            if (!/(visita|agendar|horario|horário|atende|vaga|conhecer)/i.test(f)) return f
            const semHorario = f.replace(reDataHora, '')
            // se a frase ficou sem sentido, descarta
            if (semHorario.replace(/[^a-zA-ZÀ-ÿ]/g, '').length < 12) return ''
            return semHorario
          })
          const nova = limpas
            .join('')
            .replace(/[ \t]{2,}/g, ' ')
            .replace(/\s+([,.;!?])/g, '$1')
            .replace(/\(\s*\)/g, '')
            .replace(/\n{3,}/g, '\n\n')
            .trim()
          if (nova.length > 40) reply = nova
        } catch (errHora) {
          console.log('anti-alucinação de horario:', errHora.message)
        }

        // Se a resposta convida para visita mas nao traz a agenda, acrescenta.
        // Sem isso a familia fica sem saber onde marcar, e a IA tende a
        // preencher o vazio inventando um horario.
        // No PRIMEIRO contato isso NAO vale: ali a conversa nao convida para
        // visita, entao nao ha o que completar.
        if (
          !isFirstContact &&
          !ehRematricula &&
          reply.indexOf(VISITA_URL) === -1 &&
          /visita|agendar|conhecer/i.test(reply)
        ) {
          // O link nunca vai cru: apresenta com texto antes, pelo nome que a
          // família reconhece (a própria página se intitula "Agendamento ...").
          reply =
            reply.trim() +
            '\n\nVocê pode escolher o melhor horário no ' +
            NOME_AGENDA +
            ': ' +
            VISITA_URL
        }
      }

      // ---------------------------------------------------------------
      // TRAVA DE LOCALIZAÇÃO
      //
      // Instrução no prompt a IA cumpre quase sempre, mas "quase" não serve
      // quando custa conversa: se a família é de outro estado e a resposta já
      // empurra o link da visita sem confirmar que é o Guará, a dúvida fica no
      // ar e ela simplesmente não responde.
      //
      // Aqui a pergunta é INSERIDA na resposta, uma única vez, quando ainda
      // não foi feita. Não reescreve o resto da mensagem: acrescenta.
      // ---------------------------------------------------------------
      if (foraDoDf && !jaFalouDeLocal) {
        try {
          const jaPerguntou =
            /(guar[áa]|bras[íi]lia|distrito federal)/i.test(reply) &&
            /\?/.test(reply) &&
            /(interesse|confirma|mesmo|é essa|seria essa|se refere|se refere|qual escola|unidade)/i.test(
              reply,
            )
          if (!jaPerguntou) {
            reply =
              reply.trim() +
              '\n\nSó confirmando: o seu interesse é na nossa escola no Guará II, aqui no Distrito Federal?' +
              ''
          }
        } catch (errLocal) {
          console.log('trava de localização: ' + errLocal.message)
        }
      }

      // ---------------------------------------------------------------
      // TRAVA DE DISPONIBILIDADE
      //
      // O bloco acima remove "quinta às 14h" de frases sobre visita, mas deixa
      // a AFIRMAÇÃO passar quando o horário aparece de outro jeito ("às 14h
      // está disponível", "confirmo para quinta"). Foi exatamente o que
      // aconteceu em 14/11 e a família quase ficou com uma visita fantasma.
      //
      // Ordem importa: só mexe se a mensagem realmente afirma vaga.
      // ---------------------------------------------------------------
      try {
        // Cobre também a forma no plural e com sujeito oculto ("temos vaga",
        // "há vagas", "sobrou horário") — a primeira versão deixava passar
        // "Temos vaga na quinta de manhã, quer que eu reserve?".
        // SEGUNDA FALHA (17/11/2026, teste do Alfredo): o padrão exigia
        // "temos" COLADO em "disponível". O bot escreveu "Temos quinta-feira
        // às 14h disponível" — com o dia e a hora no meio — e passou direto.
        // Agora as pontas são procuradas de forma independente na mesma frase.
        const reVaga =
          /(esta|está|ta|tá|estao|estão|temos|tenho|sobrou|sobraram|fica|ficam|tem|há|ha)\b[^.!?\n]{0,60}?\b(disponivel|disponível|disponiveis|disponíveis|livre|livres|vaga|vagas|aberto|aberta|horario|horário|horarios|horários)\b|(tem|há|ha|existe|existem)\s+(vaga|vagas|horario|horário|horarios|horários|disponibilidade)|posso\s+confirmar\s+(o\s+|a\s+|sua\s+)?(visita|horario|horário|presenca|presença)|confirma(r|do|mos)?\s+(esse|este|o|a|sua)?\s*(horario|horário|dia|visita|presenca|presença)|fico\s+aguardando\s+a\s+confirmacao|reserv(ei|ado|ar)|garanto\s+(a\s+)?vaga|agendei|marquei\s+(a\s+)?visita/i
        const afirmaVaga = reVaga.test(reply)
        if (afirmaVaga) {
          // Troca a frase que promete vaga por um encaminhamento honesto.
          const frases = reply.split(/(?<=[.!?\n])/)
          const trocadas = frases.map((f) => {
            if (!reVaga.test(f)) return f
            // Frase que só fala do link não precisa de troca
            if (f.indexOf(VISITA_URL) !== -1) return f
            return ''
          })
          let nova = trocadas
            .join('')
            .replace(/[ \t]{2,}/g, ' ')
            .replace(/\n{3,}/g, '\n\n')
            .trim()
          const aviso = 'Você pode escolher o melhor horário no ' + NOME_AGENDA + ': ' + VISITA_URL
          if (nova.length < 30) {
            // A resposta inteira foi removida por prometer vaga: sai um texto
            // completo e honesto — NUNCA só o link (era isso que a família
            // recebia: uma URL crua no lugar da resposta à pergunta dela).
            // Quando a base tem P&R pertinente, a resposta vem DE LÁ — a
            // pergunta da família continua sendo respondida.
            let respostaBase = ''
            try {
              const mResp = relevantQa.match(/R: ([^\n]+)/)
              if (mResp && mResp[1]) respostaBase = mResp[1].trim()
            } catch (_) {}
            nova =
              (respostaBase ? respostaBase + '\n\n' : '') +
              (respostaBase
                ? ''
                : 'Não quero te passar um horário que já possa ter sido ocupado. ') +
              'Você pode escolher o melhor horário no ' +
              NOME_AGENDA +
              ': ' +
              VISITA_URL +
              ' — lá aparecem só os horários realmente livres.'
          } else if (nova.indexOf(VISITA_URL) === -1) {
            nova = nova + '\n\n' + aviso
          }
          reply = nova
          console.log('trava de disponibilidade: afirmação de vaga removida')
        }
      } catch (errVaga) {
        console.log('trava de disponibilidade: ' + errVaga.message)
      }

      // Trava de segurança: se o preço ainda não podia ser informado,
      // remove qualquer valor em reais que a IA tenha escrito por conta própria.
      if (pedePreco && !podeInformarPreco) {
        reply = reply
          .replace(/R\$\s*[\d.,]+(\s*(mil|reais))?/gi, '')
          .replace(/\d{1,3}(\.\d{3})*,\d{2}/g, '')
          .replace(/\(\s*\)/g, '')
          .replace(/[ \t]{2,}/g, ' ')
          .replace(/\s+([,.;!?])/g, '$1')
          .replace(/\n{3,}/g, '\n\n')
          .trim()
      }

      // Aviso obrigatório de IA só quando a mensagem traz valor em R$.
      // A IA às vezes cola o aviso em respostas que não têm número nenhum.
      const AVISO =
        'Esta é uma simulação realizada por IA; os valores deverão ser confirmados com a secretaria no momento do fechamento da matrícula.'
      const temValor = /R\$\s*[\d.]/.test(reply)
      const temAviso = reply.indexOf('simulação realizada por IA') !== -1

      if (temAviso && !temValor) {
        // Remove o aviso (com a formatação que vier) de respostas sem valores
        reply = reply
          .replace(/\n*\**\s*Esta é uma simulação realizada por IA[^\n]*/gi, '')
          .replace(/\s*Esta é uma simulação realizada por IA[\s\S]*$/i, '')
          .replace(/\n{3,}/g, '\n\n')
          .trim()
      } else if (temValor && !temAviso) {
        // Garante o aviso quando há valor e a IA esqueceu
        reply = reply + '\n\n' + AVISO
      }

      // ---------------------------------------------------------------
      // NUNCA RESPONDER SÓ COM O LINK
      // Depois das travas, a resposta pode ter virado apenas a URL da
      // agenda. A família perguntou algo: mantém um texto que faz sentido
      // e o link entra apresentado pelo nome da página.
      // ---------------------------------------------------------------
      try {
        const semLink = reply
          .split(VISITA_URL)
          .join(' ')
          .replace(/[^a-zA-ZÀ-ÿ]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
        if (reply.indexOf(VISITA_URL) !== -1 && semLink.length < 25) {
          reply =
            'Para eu não te passar um horário que já possa ter sido ocupado: quem mostra os horários realmente livres é a escola, no ' +
            NOME_AGENDA +
            ' — ' +
            VISITA_URL +
            '. Lá mesmo a visita já fica marcada. Posso ajudar em outra dúvida?'
        }
      } catch (errSoLink) {
        console.log('trava so-link: ' + errSoLink.message)
      }

      // ---------------------------------------------------------------
      // ÚLTIMA CHECAGEM: PRIMEIRO CONTATO SEM LINK
      //
      // As travas acima podem REINTRODUZIR o link (a de disponibilidade e a
      // de "nunca responder só com link" acrescentam a agenda de propósito).
      // No primeiro contato isso desfaz o que pedimos, então a remoção é
      // refeita aqui, depois de todas elas.
      // ---------------------------------------------------------------
      if (isFirstContact && !ehRematricula) {
        try {
          reply = reply
            .split(VISITA_URL)
            .join('')
            .split(VIDEO_URL)
            .join('')
            .replace(new RegExp(NOME_AGENDA + '\\s*:?', 'gi'), '')
            .replace(/[ \t]{2,}/g, ' ')
            .replace(/[ \t]+([,.;!?])/g, '$1')
            .replace(/\(\s*\)/g, '')
            .replace(/\n{3,}/g, '\n\n')
            .trim()
          if (reply.replace(/[^a-zA-ZÀ-ÿ]/g, '').length < 20) {
            reply = 'Como posso te chamar? Fico à disposição para ajudar com o que você precisar 💛'
          }
        } catch (errLink2) {
          console.log('primeiro contato sem link (final): ' + errLink2.message)
        }
      }
    }

    // -------------------------------------------------------------------
    // 4b. DESMARCAR VISITA — ação de verdade, não só resposta
    //
    // O Alfredo pediu para desmarcar e nada saiu da agenda (17/11/2026).
    // Não existia cancelamento em nenhum lugar do sistema. Aqui o pedido
    // VIRA AÇÃO: limpa a data no negócio (é o que a agenda lê), guarda o
    // motivo em `activities` e responde à família com a data que foi
    // liberada, para ela não ficar na dúvida.
    //
    // Só age quando existe visita marcada. Se a família pede para desmarcar
    // algo que não existe, a resposta é honesta em vez de "cancelei".
    // -------------------------------------------------------------------
    if (querDesmarcar && !ehPreview) {
      let cancelou = false
      let dataLiberada = ''

      // Limpa TODOS os negócios desta família que têm visita marcada.
      //
      // No teste de 17/11 o bot dizia "desmarquei" e a agenda continuava com
      // a visita: o código limpava UM registro, e a família tinha mais de um
      // com data marcada (o `deal` da conversa apontava para um deles). Cada
      // registro com `visit_date` ocupa horário na agenda, então todos saem.
      const idsCancelar = []
      if (visitasDoTelefone.length > 0) {
        for (let v = 0; v < visitasDoTelefone.length; v++) idsCancelar.push(visitasDoTelefone[v].id)
      } else {
        const idFallback = visitaMarcadaDealId || (conv ? conv.getString('deal') : '')
        if (idFallback) idsCancelar.push(idFallback)
      }

      for (let ix = 0; ix < idsCancelar.length; ix++) {
        try {
          const dealIdCancelar = idsCancelar[ix]
          if (dealIdCancelar) {
            const dc = $app.findRecordById('deals', dealIdCancelar)

            // Guarda a data que está saindo: depois de limpar, esse número
            // não existe mais em lugar nenhum e a secretaria perde o rastro.
            //
            // FUSO: o horário é gravado como a hora LOCAL da escola (a agenda
            // mostra 08h15 para o valor 08:15Z). Subtrair 3h aqui fazia o bot
            // dizer "desmarquei a visita de 05h15" para uma visita das 08h15.
            const emBrCancel = new Date(visitaMarcadaMs)
            dataLiberada =
              String(emBrCancel.getUTCDate()).padStart(2, '0') +
              '/' +
              String(emBrCancel.getUTCMonth() + 1).padStart(2, '0') +
              ' às ' +
              String(emBrCancel.getUTCHours()).padStart(2, '0') +
              'h' +
              String(emBrCancel.getUTCMinutes()).padStart(2, '0')

            try {
              const actCol = $app.findCollectionByNameOrId('activities')
              const act = new Record(actCol)
              act.set('deal', dc.id)
              act.set('type', 'meeting')
              act.set(
                'title',
                'VISITA CANCELADA PELA FAMÍLIA: ' + dataLiberada + ' — horário liberado na agenda',
              )
              act.set('completed', true)
              act.set('completed_at', new Date().toISOString())
              $app.save(act)
            } catch (errAct) {
              console.log('cancelamento: falha ao registrar atividade: ' + errAct.message)
            }

            // Limpa a data: é este campo que a agenda e o cron leem.
            dc.set('visit_date', '')
            const notasCanc = dc.getString('notes') || ''
            dc.set(
              'notes',
              (notasCanc ? notasCanc + '\n' : '') +
                '[visita:cancelada] ' +
                dataLiberada +
                ' — pedido da família pelo WhatsApp em ' +
                new Date().toISOString().substring(0, 10),
            )
            $app.save(dc)
            // -----------------------------------------------------------------
            // CONFERIR DEPOIS DE SALVAR
            //
            // O bot NUNCA pode dizer "desmarquei" sem a data ter saído. Aqui
            // relê o registro do banco e só considera cancelado o que ficou
            // realmente sem data marcada.
            // -----------------------------------------------------------------
            try {
              const conferido = $app.findRecordById('deals', dc.id)
              if (!(conferido.getString('visit_date') || '').trim()) cancelou = true
              else console.log('cancelamento: visit_date continuou preenchido: ' + dc.id)
            } catch (_) {
              cancelou = true
            }

            // Se o funil tinha avançado só por causa da visita, ele volta.
            //
            // DEFEITO CORRIGIDO EM 18/11/2026 ("o da Paula continua aparecendo
            // como lead agendado"): esta etapa existia, mas o recuo usava
            // `position < atual` sem olhar se a etapa ANTERIOR era de
            // encerramento — podia jogar o negócio para "Perdido". E não
            // conferia o resultado: o cartão continuava na coluna "Visita
            // Agendada" sem data, que na tela parece visita marcada.
            //
            // Agora: acha a maior position menor que a atual, ignora etapa que
            // encerra, salva e RELÊ para confirmar que a etapa mudou.
            try {
              const stVisita = dc.getString('stage')
              if (stVisita) {
                const stAtual = $app.findRecordById('pipeline_stages', stVisita)
                const nmEtapa = (stAtual.getString('name') || '').toLowerCase()
                const posAtual = stAtual.getInt('position')
                if (nmEtapa.indexOf('visita') !== -1) {
                  const todas = $app.findRecordsByFilter(
                    'pipeline_stages',
                    'team = {:t}',
                    'position',
                    50,
                    0,
                    { t: dc.getString('team') },
                  )
                  let alvo = null
                  for (let e = 0; e < todas.length; e++) {
                    const et = todas[e]
                    let encerra = false
                    try {
                      encerra = et.getString('outcome') !== ''
                    } catch (_) {}
                    if (encerra) continue
                    const posEt = et.getInt('position')
                    if (posEt >= posAtual) continue
                    if (!alvo || posEt > alvo.getInt('position')) alvo = et
                  }
                  if (alvo) {
                    dc.set('stage', alvo.id)
                    const notasRec = dc.getString('notes') || ''
                    if (notasRec.indexOf('[funil:recuado-por-cancelamento]') === -1) {
                      dc.set(
                        'notes',
                        (notasRec ? notasRec + '\n' : '') +
                          '[funil:recuado-por-cancelamento] visita cancelada sem data — ' +
                          'voltou de "' +
                          stAtual.getString('name') +
                          '" para "' +
                          alvo.getString('name') +
                          '"',
                      )
                    }
                    $app.save(dc)
                    const confEtapa = $app.findRecordById('deals', dc.id)
                    if (confEtapa.getString('stage') !== alvo.id) {
                      console.log('cancelamento: etapa nao recuou no negocio ' + dc.id)
                    }
                  }
                }
              }
            } catch (errEtapa) {
              console.log('cancelamento: recuo de etapa falhou: ' + errEtapa.message)
            }
          }
        } catch (errCanc) {
          console.log('cancelamento: falhou: ' + errCanc.message)
        }
      }

      // -----------------------------------------------------------------
      // ÚLTIMA CONFERÊNCIA NA AGENDA
      //
      // Depois de limpar, conta quantas visitas AINDA existem para este
      // telefone. Se sobrou alguma, o bot NÃO diz que desmarcou: avisa que
      // a secretaria está confirmando. Mentir para a família é pior que
      // admitir que falta um passo.
      // -----------------------------------------------------------------
      let sobrouVisita = 0
      if (cancelou) {
        try {
          const chaveC = ('' + phoneNumber).replace(/\D/g, '')
          const c9 = chaveC.length > 9 ? chaveC.slice(-9) : chaveC
          const c8 = chaveC.length > 8 ? chaveC.slice(-8) : chaveC
          const resto = $app.findRecordsByFilter(
            'deals',
            'team = {:t} && visit_date != ""',
            'visit_date',
            500,
            0,
            { t: teamId },
          )
          for (let i = 0; i < resto.length; i++) {
            const tD = (resto[i].getString('contact_phone') || '').replace(/\D/g, '')
            const t9 = tD.length > 9 ? tD.slice(-9) : tD
            const t8 = tD.length > 8 ? tD.slice(-8) : tD
            if ((t9 && t9 === c9) || (t8 && t8 === c8)) sobrouVisita++
          }
        } catch (_) {}
      }

      if (cancelou && sobrouVisita === 0) {
        reply =
          'Claro, já desmarquei a visita de ' +
          dataLiberada +
          ' — o horário voltou a ficar livre na agenda 💛 ' +
          'Se quiser marcar outro dia, é só me dizer que eu te mando os horários.'
      } else if (cancelou && sobrouVisita > 0) {
        // Cancelou o que achou, mas ainda há registro ocupando horário.
        console.log('cancelamento: ainda restam ' + sobrouVisita + ' visita(s) deste telefone')
        reply =
          'Anotei aqui o cancelamento da visita de ' +
          dataLiberada +
          ' e já pedi para a secretaria conferir a agenda e liberar o horário 💛 ' +
          'Se preferir, posso te passar os horários para marcar outro dia.'
      } else {
        reply =
          'Verifiquei aqui e não encontrei visita marcada no seu nome, então não há nada a desmarcar 💛 ' +
          'Se você quer marcar uma visita, me diga que eu te ajudo.'
      }
    } else if (querDesmarcar && ehPreview) {
      reply =
        visitaMarcadaMs > 0
          ? 'Claro! Vou desmarcar a sua visita e liberar o horário na agenda 💛'
          : 'Verifiquei aqui e não encontrei visita marcada no seu nome 💛'
    }

    // -------------------------------------------------------------------
    // 4c. ESTADO DO ENVIO — DECLARADO ANTES DE QUALQUER USO
    //
    // BUG CORRIGIDO (19/11/2026): estas três variáveis nasciam lá embaixo, na
    // seção 7 ("Envia de verdade"), mas a bolha do bot é montada aqui em cima
    // e já lia `sent` e `wamidEnviado`. Como são `let`, isso é TDZ:
    //
    //   Erro no motor do bot: Cannot access a variable before initialization
    //
    // O motor estourava 500 em TODA mensagem de família — de 19/11 12:59 até
    // 15:01 foram várias famílias diferentes sem resposta nenhuma. O erro só
    // aparecia quando a conversa chegava ao ponto de gravar a resposta, e por
    // isso o aviso no log vinha depois do "mensagem de ...".
    //
    // Agora nascem aqui, na seção 4c. A seção 7 apenas ATRIBUI a elas.
    // -------------------------------------------------------------------
    let sent = false
    let sendError = ''
    let wamidEnviado = ''

    // -------------------------------------------------------------------
    // 5. Grava o histórico
    // -------------------------------------------------------------------
    // Preview para aqui: devolve a resposta sem tocar em nada.
    if (ehPreview) {
      return e.json(200, {
        ok: true,
        preview: true,
        reply: reply,
        journey_stage: 'preview',
        handoff: Boolean(needsHandoff),
        sent: false,
        gravado: false,
      })
    }

    history.push(bolhaMidiaFamilia())
    // BOT MUDO (A2): sem agente ativo, reply vem vazio e NENHUMA bolha do bot
    // entra no histórico — só a mensagem da família. A seção 8 cuida do aviso
    // (human_takeover + notificação da secretaria).
    if (reply) {
      // Tique honesto na bolha do BOT: delivered=true SÓ quando a Meta aceitou
      // (200 + wamid). Sem token, a resposta do bot é registrada como pendente
      // (relógio âmbar) — nunca dois tiques de sucesso falso.
      history.push({
        sender: 'bot',
        text: reply,
        timestamp: new Date().toISOString(),
        direction: 'out',
        delivered: Boolean(sent),
        wamid: wamidEnviado || '',
      })
    }

    // Teto de segurança: o campo messages_history aceita no máximo 1 MB.
    // Conversas longas estouravam esse limite e a resposta saía vazia.
    // Mantém as últimas 60 mensagens (a IA só usa as 12 últimas de contexto).
    if (history.length > 60) {
      history = history.slice(history.length - 60)
    }

    if (!conv) {
      const convCol = $app.findCollectionByNameOrId('whatsapp_conversations')
      conv = new Record(convCol)
      conv.set('team', teamId)
      conv.set('phone_number', e164 ? '+' + e164 : phoneNumber)
      conv.set('family_name', familyName || nomePerfilEntrada || 'Contato +' + inputDigits)
      conv.set('status', 'bot_active')
    }
    if (familyName) conv.set('family_name', familyName)
    // -----------------------------------------------------------------
    // NOME REAL DO CONTATO (0066) — função reutilizável whatsapp_contatos_nomes.
    //
    // Casa o telefone da conversa com a base de contatos (hoje
    // founding_families; amanhã a base completa do RD Station entra pelo
    // MESMO caminho — nada para reescrever aqui). Casou → display_name é o
    // nome da pessoa (mãe ou pai) e family_key agrupa a família no inbox.
    // Não casou → display_name = perfil do WhatsApp.
    //
    // Nunca pisa numa edição da equipe: se o display_name já diverge do
    // perfil E do nome resolvido, alguém da secretaria nomeou este contato —
    // preserva.
    // -----------------------------------------------------------------
    try {
      const nomePerfilEntrada = (body.contact_name || body.profile_name || '').trim()
      if (nomePerfilEntrada && !(conv.getString('profile_name') || '').trim()) {
        conv.set('profile_name', nomePerfilEntrada)
      }
      // O algoritmo é o de whatsapp_contatos_nomes.js / migration 0066 —
      // repetido aqui PORQUE o JSVM não expõe declaração de topo a callbacks.
      const digitosConv = ('' + (conv.getString('phone_number') || '')).replace(/\D/g, '')
      const chaveConv = digitosConv.length >= 8 ? digitosConv.slice(-8) : digitosConv
      const dddConv = digitosConv.length >= 10 ? digitosConv.substring(0, 2) : ''
      let nomeResolvido = ''
      let familiaResolvida = ''
      if (chaveConv) {
        const familiasBase = $app.findRecordsByFilter('founding_families', '', '', 2000, 0)
        let melhorNome = ''
        let melhorFam = ''
        for (let fb = 0; fb < familiasBase.length; fb++) {
          const fam = familiasBase[fb]
          const famTeam = fam.getString('team') || ''
          if (famTeam && famTeam !== (conv.getString('team') || teamId)) continue
          const pares = [
            { nome: fam.getString('mother_name'), tel: fam.getString('mother_phone') },
            { nome: fam.getString('father_name'), tel: fam.getString('father_phone') },
          ]
          for (let p = 0; p < pares.length; p++) {
            const nomePar = (pares[p].nome || '').trim()
            const telPar = ('' + (pares[p].tel || '')).replace(/\D/g, '')
            if (!nomePar || telPar.length < 8) continue
            if (telPar.slice(-8) !== chaveConv) continue
            const dddTel = telPar.length >= 10 ? telPar.substring(0, 2) : ''
            if (dddConv && dddTel === dddConv) {
              melhorNome = nomePar
              melhorFam = fam.id
              break
            }
            if (!melhorNome) {
              melhorNome = nomePar
              melhorFam = fam.id
            }
          }
          if (melhorNome && dddConv) break
        }
        if (melhorNome) {
          nomeResolvido = melhorNome
          familiaResolvida = melhorFam
        }
      }
      const atualNome = (conv.getString('display_name') || '').trim()
      const perfilAtualNome = (conv.getString('profile_name') || '').trim()
      // Flag gravada pelo CRM quando a equipe edita o nome (DealDetailDrawer →
      // whatsappService.updateConversation): com ela, o perfil do WhatsApp
      // jamais sobrescreve o nome escolhido. A heurística antiga (nome diverge
      // do perfil E do resolvido) continua como rede de segurança.
      const foiEditadoPelaEquipe =
        conv.getBool('name_edited') ||
        (Boolean(atualNome) && atualNome !== perfilAtualNome && atualNome !== nomeResolvido)
      if (!foiEditadoPelaEquipe) {
        if (nomeResolvido) {
          conv.set('display_name', nomeResolvido)
          if (familiaResolvida) conv.set('family_key', familiaResolvida)
        } else if (!atualNome) {
          conv.set('display_name', perfilAtualNome || conv.getString('family_name') || '')
        }
      }
    } catch (errNome) {
      console.log('bot: nome do contato não resolvido: ' + errNome.message)
    }
    // Por qual número a família escreveu. A resposta já sai por ele; gravado
    // aqui, a secretaria também passa a ver de qual número veio — e uma
    // mensagem futura dessa conversa continua saindo pelo mesmo caminho.
    const viaNumero = (body.via_phone_number_id || '').trim()
    // SEMPRE atualiza, não só quando vazio: a família pode migrar de número
    // (do fixo de campanha para o celular ou vice-versa). Sem isto, uma
    // conversa antiga gravava o número errado para sempre — e a resposta
    // saía pelo número em que a janela de 24h já estava fechada (131047).
    if (viaNumero && conv.getString('phone_number_id') !== viaNumero) {
      conv.set('phone_number_id', viaNumero)
      console.log('bot: phone_number_id da conversa ' + conv.id + ' atualizado para ' + viaNumero)
    }
    // BOT MUDO: sem resposta, a última mensagem visível é a da família.
    conv.set('last_message', reply || message)
    conv.set('last_message_at', new Date().toISOString())
    // Marca a mensagem da família (não a resposta): é o que alimenta o aviso
    // de espera na lista de conversas.
    conv.set('last_inbound_at', pbDate)

    // -----------------------------------------------------------------
    // A FAMÍLIA RESPONDEU: o ciclo de retomada recomeça.
    //
    // `reengagement_sent_at` marca "já retomei esta conversa uma vez". Sem
    // limpar isso quando a família volta a falar, o bot nunca mais retomaria
    // e o cron nunca encerraria por silêncio (o encerramento só acontece
    // depois de uma retomada).
    // -----------------------------------------------------------------
    try {
      if ((conv.getString('reengagement_sent_at') || '').trim()) {
        conv.set('reengagement_sent_at', '')
      }
    } catch (_) {}
    // Anúncio de origem gravado também na conversa: a secretaria precisa ver
    // de onde veio a família mesmo antes de o lead existir.
    // Captura do anúncio é UMA VEZ SÓ.
    //
    // A Meta manda o bloco `referral` na PRIMEIRA mensagem de uma conversa que
    // nasce de um anúncio Click-to-WhatsApp, e não repete depois. Se a conversa
    // já tem o anúncio de origem, não sobrescreve: uma captura posterior (ou
    // uma mensagem sem referral) apagaria a atribuição original e o lead
    // ficaria sem campanha para sempre.
    if (body.ad && (body.ad.ad_id || body.ad.ref)) {
      if (!conv.getString('ad_id') || !conv.getString('ad_ref')) {
        if (!conv.getString('ad_id')) {
          conv.set('ad_id', body.ad.ad_id || '')
          conv.set('ad_headline', body.ad.ad_headline || '')
          conv.set('ctwa_clid', body.ad.ctwa_clid || '')
        }
        // Parâmetro ref do anúncio (wa.me / Click-to-WhatsApp)
        if (!conv.getString('ad_ref')) conv.set('ad_ref', body.ad.ref || '')
      }
    }
    conv.set('message_count', history.length)
    // Array puro: deixa o PocketBase serializar o campo JSON.
    conv.set('messages_history', history)

    // Atualiza o estágio da jornada
    try {
      const enviouVideoAgora = reply.indexOf(VIDEO_URL) !== -1
      const ofertouVisitaAgora = /visita|agendar|conhecer/i.test(reply)
      const informouPreco = /R\$\s*[\d.]/.test(reply)

      if (enviouVideoAgora || videoEnviado) conv.set('video_sent_at', new Date().toISOString())
      if ((ofertouVisitaAgora && !visitaOfertada) || visitaOfertada)
        conv.set('visit_offered_at', new Date().toISOString())
      if (pedePreco) conv.set('price_asks', priceAsks)

      let novaEtapa = etapa
      if (informouPreco) novaEtapa = 'valores'
      else if (ofertouVisitaAgora || visitaOfertada) novaEtapa = 'visita_ofertada'
      else if (enviouVideoAgora || videoEnviado) novaEtapa = 'apresentado'
      else if (etapa === 'novo') novaEtapa = 'apresentado'

      // A FAMÍLIA CITAR DIA E HORA NÃO É VISITA AGENDADA.
      //
      // Antes: `if (diaDaSemana && horaCitada) novaEtapa = 'visita_agendada'`.
      // Bastava a família escrever "pode ser quinta às 14h?" para o CRM marcar
      // a jornada como agendada — sem ninguém ter conferido vaga e sem a visita
      // existir na agenda. A secretaria abria o funil, via "visita agendada" e
      // não achava nada marcado.
      //
      // Quem marca visita agora é SÓ a página /visita/<slug>, que confere a
      // grade e ocupa o horário. Aqui no chat o máximo é 'visita_ofertada'.
      // A etapa 'visita_agendada' só permanece se já estava lá.
      if (etapa === 'visita_agendada') novaEtapa = 'visita_agendada'

      conv.set('journey_stage', novaEtapa)
    } catch (errJourney) {
      console.log('jornada: erro ao gravar estágio:', errJourney.message)
    }
    if (needsHandoff) {
      conv.set('status', 'human_takeover')
      conv.set('handoff_reason', handoffReason)
    } else if (despedida && !jaEhHumano) {
      // Encerramento SÓ aqui: a família se despediu explicitamente. A outra
      // saída possível (24h sem resposta) é o cron de reengajamento quem faz.
      // NUNCA se encerra após a 1ª resposta do bot sem despedida.
      conv.set('status', 'closed')
      conv.set('handoff_reason', 'Atendimento finalizado com sucesso')
      console.log('bot: conversa encerrada por despedida explícita da família: ' + conv.id)
    }
    if (dealId) conv.set('deal', dealId)
    $app.save(conv)

    // -------------------------------------------------------------------
    // 6. Lead: cria se não existir, atualiza o relógio se existir
    // -------------------------------------------------------------------
    // -------------------------------------------------------------------
    // FAMÍLIA JÁ MATRICULADA NÃO VIRA NEGÓCIO NO FUNIL.
    //
    // O funil existe para transformar desconhecido em matrícula. Criar um
    // negócio "Contato Inicial" para pai de aluno é dado falso: medimos 147
    // famílias nessa situação em 18/11/2026, e todas precisaram ser arquivadas
    // à mão. Este corte impede que o problema volte.
    //
    // A conversa continua sendo registrada e a família é atendida — só não
    // entra no funil de captação.
    // -------------------------------------------------------------------
    if (!deal && (familiaMatriculada || dealWon)) {
      console.log(
        'bot familia: familia ja matriculada atendida sem criar negocio (' +
          (familiaAluno || 'aluno nao identificado') +
          ')',
      )
    } else if (!deal) {
      try {
        let stageId = ''
        try {
          const stages = $app.findRecordsByFilter(
            'pipeline_stages',
            'team = {:team}',
            'position',
            1,
            0,
            { team: teamId },
          )
          if (stages.length > 0) stageId = stages[0].id
        } catch (_) {}

        if (stageId) {
          const dealsCol = $app.findCollectionByNameOrId('deals')
          const novo = new Record(dealsCol)
          novo.set('team', teamId)
          novo.set(
            'title',
            familyName
              ? familyName.indexOf('Família') === 0
                ? familyName
                : 'Família ' + familyName.split(' ').pop()
              : nomePerfilEntrada
                ? 'Família ' + nomePerfilEntrada.split(' ').pop()
                : 'Contato +' + inputDigits,
          )
          novo.set('stage', stageId)
          novo.set('contact_phone', e164 ? '+' + e164 : phoneNumber)
          // Nome COMPLETO do perfil no contato novo: é o que a tela de
          // conversas mostra (useNomesContatos casa deal ↔ conversa pelo
          // telefone e prefere o nome da base ao rótulo). Sem perfil, fica
          // vazio — nunca rótulo inventado.
          if (nomePerfilEntrada) novo.set('contact_name', nomePerfilEntrada)

          // Origem REAL. Antes era 'outro' fixo: todo lead de anúncio entrava
          // como "Outro" e a escola não conseguia medir mídia paga. Se veio
          // anúncio, a origem é `anuncio_meta` e os dados do anúncio ficam
          // no próprio lead.
          const anuncio = body.ad && (body.ad.ad_id || body.ad.ref) ? body.ad : null
          novo.set('origin', anuncio ? 'anuncio_meta' : 'outro')
          if (anuncio) {
            novo.set('ad_id', anuncio.ad_id || '')
            novo.set('ad_headline', anuncio.ad_headline || '')
            novo.set('ad_source_url', anuncio.ad_source_url || '')
            novo.set('ctwa_clid', anuncio.ctwa_clid || '')
            novo.set('ad_ref', anuncio.ref || '')
          }
          novo.set(
            'notes',
            'Lead criado automaticamente pelo WhatsApp em ' +
              nowBr +
              (anuncio
                ? ' — veio do anúncio' +
                  (anuncio.ad_headline ? ' "' + anuncio.ad_headline + '"' : '') +
                  (anuncio.ad_id
                    ? ' (id ' + anuncio.ad_id + ')'
                    : anuncio.ref
                      ? ' (código do link: ' + anuncio.ref + ')'
                      : '')
                : ''),
          )
          novo.set('last_inbound_at', pbDate)
          $app.save(novo)
          deal = novo
          dealId = novo.id
          conv.set('deal', dealId)
          $app.save(conv)

          // -----------------------------------------------------------
          // LEAD NOVO ENTRA MUDO NO CRM.
          //
          // O bot respondia a família e criava o lead, mas NINGUÉM na escola
          // ficava sabendo. O único aviso que existia era o de "precisa de
          // humano" (handoff), então um lead bem atendido pelo bot — que é o
          // caso bom — passava despercebido até alguém abrir o funil por
          // conta própria. Na prática: "não estamos recebendo lead nenhum",
          // mesmo com lead chegando.
          //
          // Agora todo lead novo gera um aviso para a secretaria e a direção,
          // com o nome, o primeiro interesse da família e o link para abrir a
          // conversa.
          // -----------------------------------------------------------
          try {
            const notifCol = $app.findCollectionByNameOrId('notifications')
            const fila = []
            try {
              const vinculos = $app.findRecordsByFilter('team_members', 'team = {:t}', '', 100, 0, {
                t: teamId,
              })
              for (let v = 0; v < vinculos.length; v++) {
                const st = vinculos[v].getString('status')
                if (st && st !== 'active') continue
                const papel = vinculos[v].getString('role')
                if (papel === 'admin' || papel === 'secretaria') {
                  const uid = vinculos[v].getString('user')
                  if (uid && fila.indexOf(uid) === -1) fila.push(uid)
                }
              }
            } catch (errFila) {
              console.log('bot: fila da secretaria para aviso de lead: ' + errFila.message)
            }

            const primeiroTexto = ('' + (body.message || '')).replace(/\s+/g, ' ').trim()
            const resumo =
              primeiroTexto.length > 120 ? primeiroTexto.substring(0, 120) + '…' : primeiroTexto

            for (let f = 0; f < fila.length; f++) {
              try {
                const n = new Record(notifCol)
                n.set('user', fila[f])
                n.set('title', 'Lead novo no WhatsApp: ' + (familyName || 'sem nome'))
                n.set('message', resumo || 'Família iniciou conversa no WhatsApp.')
                n.set('link', '/whatsapp')
                n.set('read', false)
                $app.save(n)
              } catch (_) {}
            }
            if (!fila.length)
              console.log('bot: lead novo sem destinatário (time sem admin/secretaria)')
          } catch (errAviso) {
            console.log('bot: erro ao avisar lead novo: ' + errAviso.message)
          }
        }
      } catch (errDeal) {
        console.log('bot: erro ao criar lead:', errDeal.message)
      }
    } else {
      try {
        deal.set('last_inbound_at', pbDate)
        // Marca o primeiro atendimento (SLA) na primeira resposta
        if (!deal.getString('first_response_at')) {
          deal.set('first_response_at', pbDate)
        }
        // Atribuição do anúncio no negócio JÁ existente: só preenche se ainda
        // está vazio, para nunca sobrescrever a origem original do lead.
        if (body.ad && (body.ad.ad_id || body.ad.ref) && !deal.getString('ad_id')) {
          deal.set('ad_id', body.ad.ad_id || '')
          deal.set('ad_headline', body.ad.ad_headline || '')
          deal.set('ad_source_url', body.ad.ad_source_url || '')
          deal.set('ctwa_clid', body.ad.ctwa_clid || '')
          deal.set('ad_ref', body.ad.ref || '')
          if (deal.getString('origin') !== 'anuncio_meta') deal.set('origin', 'anuncio_meta')
        }
        $app.save(deal)
      } catch (_) {}
    }

    // -------------------------------------------------------------------
    // 7. Envia de verdade pelo WhatsApp (só no fluxo do webhook)
    //
    // `sent`, `sendError` e `wamidEnviado` já foram declaradas na seção 4c —
    // aqui só são atribuídas. NÃO redeclare com `let` (era isso que causava o
    // TDZ que derrubava o motor em toda mensagem).
    // -------------------------------------------------------------------
    // BOT MUDO (A2): reply vazio = nada é enviado à Meta (texto vazio seria
    // rejeitado pela API de qualquer forma).
    // PAUSA GLOBAL: automations_enabled=false no time bloqueia o envio mesmo
    // com reply pronto — o motor grava tudo, mas nada sai pela Meta.
    if (sendWhatsapp && reply) {
      if (!automacoesLigadas) {
        console.log(
          'bot: envio bloqueado — automations_enabled=false (pausa global) no time ' + teamId,
        )
      }
      try {
        let token = ''
        let phoneNumberId = ''
        try {
          token = $secrets.get('WHATSAPP_TOKEN') || ''
          // Resposta para FAMÍLIA sai pelo CELULAR (61 9888-0026).
          //
          // O parâmetro via_phone_number_id, mandado pelo webhook, é o número
          // em que a família escreveu: ele tem prioridade. Sem ele (chamada
          // interna, teste), cai no celular — nunca no fixo de campanha.
          phoneNumberId =
            (body.via_phone_number_id || '').trim() ||
            $secrets.get('WHATSAPP_PHONE_NUMBER_ID_FAMILIA') ||
            $secrets.get('WHATSAPP_PHONE_NUMBER_ID') ||
            ''
        } catch (_) {}
        if (!token) token = $os.getenv('WHATSAPP_TOKEN') || ''
        if (!phoneNumberId) phoneNumberId = $os.getenv('WHATSAPP_PHONE_NUMBER_ID') || ''

        if (!token || !phoneNumberId) {
          try {
            const cfg = $app.findRecordsByFilter(
              'whatsapp_settings',
              'team = {:team}',
              '-updated',
              1,
              0,
              { team: teamId },
            )
            if (cfg.length > 0) {
              if (!token) token = cfg[0].getString('access_token')
              if (!phoneNumberId) phoneNumberId = cfg[0].getString('phone_number_id')
            }
          } catch (_) {}
        }

        if (token && phoneNumberId && e164) {
          const res = $http.send({
            url: 'https://graph.facebook.com/v21.0/' + phoneNumberId + '/messages',
            method: 'POST',
            headers: {
              Authorization: 'Bearer ' + token,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              messaging_product: 'whatsapp',
              recipient_type: 'individual',
              to: e164,
              type: 'text',
              text: { preview_url: true, body: reply },
            }),
            timeout: 20,
          })
          sent = res.statusCode >= 200 && res.statusCode < 300
          try {
            const msgsMeta = res.json || {}
            const arrMeta = msgsMeta.messages
            if (sent && Array.isArray(arrMeta) && arrMeta[0] && arrMeta[0].id)
              wamidEnviado = arrMeta[0].id
          } catch (_) {}
          if (!sent) {
            const rj = res.json || {}
            sendError = (rj.error && rj.error.message) || 'HTTP ' + res.statusCode
            console.log('bot: falha ao enviar pelo WhatsApp:', sendError)
          }
        } else {
          sendError = 'Credenciais do WhatsApp ausentes no servidor'
        }
      } catch (errSend) {
        sendError = errSend.message
        console.log('bot: erro ao enviar:', errSend.message)
      }
    }

    // -------------------------------------------------------------------
    // 8b. Tique honesto da bolha do BOT — só AGORA sabemos se a Meta aceitou.
    //
    // A conversa foi gravada antes do envio (seção 6), quando `sent` ainda
    // era false. Sem esta atualização, a resposta do bot ficaria com relógio
    // mesmo tendo saído de verdade. Atualiza a ÚLTIMA bolha do bot e regrava.
    // -------------------------------------------------------------------
    try {
      for (let i = history.length - 1; i >= 0; i--) {
        const bh = history[i]
        if (bh && bh.sender === 'bot') {
          bh.delivered = Boolean(sent)
          bh.wamid = wamidEnviado || ''
          if (!sent && sendError) bh.falha = sendError
          break
        }
      }
      if (conv && conv.id) {
        conv.set('messages_history', history)
        conv.set('message_count', history.length)
        $app.save(conv)
      }
    } catch (errTick) {
      console.log('bot: falha ao atualizar tique da resposta:', errTick.message)
    }

    // -------------------------------------------------------------------
    // 8. Avisa a equipe quando precisa de humano
    //
    // ANTES: só notificava se o deal já tivesse dono (`dealOwner`). Como 2.508
    // de 2.509 deals não têm responsável, o handoff era SILENCIOSO — a família
    // era transferida e ninguém ficava sabendo.
    //
    // AGORA: com dono, notifica o dono; sem dono, notifica a fila da secretaria
    // (admins e secretarias ativos do time). Assim toda transferência chega em
    // alguém.
    // -------------------------------------------------------------------
    if (needsHandoff) {
      try {
        const notifCol = $app.findCollectionByNameOrId('notifications')
        const destinatarios = []

        if (dealOwner) {
          destinatarios.push(dealOwner)
        } else {
          // fila da secretaria: admin e secretaria ativos do time
          try {
            const vinculos = $app.findRecordsByFilter('team_members', 'team = {:t}', '', 100, 0, {
              t: teamId,
            })
            for (let v = 0; v < vinculos.length; v++) {
              const status = vinculos[v].getString('status')
              if (status && status !== 'active') continue
              const papel = vinculos[v].getString('role')
              if (papel === 'admin' || papel === 'secretaria') {
                const uid = vinculos[v].getString('user')
                if (uid) destinatarios.push(uid)
              }
            }
          } catch (errFila) {
            console.log('bot: erro ao montar fila da secretaria:', errFila.message)
          }
        }

        for (let d = 0; d < destinatarios.length; d++) {
          try {
            const n = new Record(notifCol)
            n.set('user', destinatarios[d])
            n.set('title', 'WhatsApp precisa de você')
            n.set('message', handoffReason + ' — ' + (familyName || '+ ' + inputDigits))
            n.set('link', '/whatsapp')
            n.set('read', false)
            $app.save(n)
          } catch (errNotif) {
            console.log('bot: erro ao notificar:', errNotif.message)
          }
        }

        if (!destinatarios.length) {
          console.log('bot: handoff sem destinatário — time sem admin/secretaria ativo')
        }
      } catch (_) {}
    }

    return e.json(200, {
      reply: reply,
      status: needsHandoff ? 'human_takeover' : 'bot_active',
      handoff: needsHandoff,
      handoff_reason: handoffReason,
      conversation_id: conv.id,
      deal_id: dealId || null,
      first_contact: isFirstContact,
      sent: sent,
      send_error: sendError,

      messages: history,
    })
  } catch (err) {
    console.log('Erro no motor do bot:', err.message)
    return e.json(500, {
      error: 'Falha ao processar a mensagem do WhatsApp',
      details: err.message,
    })
  }
})
