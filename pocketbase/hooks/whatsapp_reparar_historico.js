// ============================================================================
// REPARO DO HISTÓRICO DAS CONVERSAS — execução única, protegida por chave
//
// O DEFEITO (17/11/2026, reclamação "apareceu um monte de tique")
//
// O campo `messages_history` é do tipo json. O PocketBase o entrega ao hook
// como BYTES (uma lista de números: [91,123,34,115,...]). Vários hooks liam
// assim:
//
//     const raw = conv.get('messages_history')
//     hist = typeof raw === 'string' ? JSON.parse(raw) : JSON.parse(JSON.stringify(raw))
//
// Quando o valor era bytes, `JSON.stringify(raw)` NÃO virava o JSON original:
// virava um array de números. O hook empurrava a mensagem nova nesse array de
// números e gravava de volta. Na próxima leitura, o campo era decodificado
// como texto e ficava MAIOR ainda. Cada gravação inflava a lista.
//
// Resultado na tela: a conversa da Letticia tem 1.095 "mensagens" e TODAS
// aparecem como bolha vazia com tique. Não são mensagens: são pedaços de byte
// interpretados como mensagem. É o "monte de tique".
//
// O QUE ESTE REPARO FAZ
//
//   1. Lê o campo cru.
//   2. Se for lista de números (bytes), decodifica UTF-8 e faz JSON.parse —
//      recuperando as mensagens verdadeiras que estavam lá dentro.
//   3. Descarta entrada sem texto (bolha vazia).
//   4. Remove repetição imediata da mesma mensagem.
//   5. Grava como ARRAY DE OBJETOS, que é o formato correto.
//
// Roda com ?dry_run=1 para conferir antes de gravar.
// ============================================================================

routerAdd('POST', '/backend/v1/whatsapp/reparar-historico', (e) => {
  try {
    // Só chamada interna: isto mexe em dado de conversa de família.
    let chave = ''
    try {
      chave = ($secrets.get('BOT_INTERNAL_KEY') || '').trim()
    } catch (_) {}
    if (!chave) chave = ($os.getenv('BOT_INTERNAL_KEY') || '').trim()
    const cab = e.requestInfo().headers || {}
    const recebida = cab['x_internal_key'] || cab['x-internal-key'] || ''
    if (!chave || recebida !== chave) return e.unauthorizedError('Não autorizado')

    const corpo = e.requestInfo().body || {}
    const dryRun = corpo.dry_run === true
    const equipeAlvo = ('' + (corpo.team_id || '')).trim()

    // Decodifica bytes UTF-8 em texto. O 4º byte (emoji) é o que a primeira
    // versão do decodificador do projeto esquecia, e por isso o texto saía
    // truncado em conversa com emoji.
    const decodificarBytes = (h) => {
      let s = ''
      for (let i = 0; i < h.length; i++) {
        const b = h[i]
        if (b < 0x80) {
          s += String.fromCharCode(b)
        } else if (b >= 0xc0 && b < 0xe0 && i + 1 < h.length) {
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
          const c = cp - 0x10000
          s += String.fromCharCode(0xd800 + (c >> 10), 0xdc00 + (c & 0x3ff))
          i += 3
        } else {
          i += 1
        }
      }
      return s
    }

    // -----------------------------------------------------------------
    // RECUPERAÇÃO DO CONTEÚDO REAL
    //
    // O campo corrompido não é "só lixo": ele mistura BLOCOS DE BYTES (as
    // mensagens originais, codificadas) com os objetos de mensagem que foram
    // acrescentados depois. Ler só os objetos recuperava 1 mensagem e jogava
    // fora o histórico de verdade.
    //
    // Aqui cada sequência de números é decodificada de volta para JSON e as
    // mensagens que estavam dentro dela são reintegradas na ordem original.
    // -----------------------------------------------------------------
    const mensagensDe = (valor) => {
      if (!valor || typeof valor !== 'object') return []
      if (Array.isArray(valor)) {
        const saida = []
        for (let i = 0; i < valor.length; i++) {
          const item = valor[i]
          if (item && typeof item === 'object' && !Array.isArray(item)) saida.push(item)
          else if (typeof item === 'string') {
            try {
              const p = JSON.parse(item)
              const mais = mensagensDe(p)
              for (let k = 0; k < mais.length; k++) saida.push(mais[k])
            } catch (_) {}
          }
        }
        return saida
      }
      // Objeto solto que é mensagem
      if (valor.text || valor.sender) return [valor]
      return []
    }

    // Interpreta o campo cru e devolve TODAS as mensagens recuperáveis.
    const interpretar = (bruto) => {
      const saida = []

      const absorver = (valor) => {
        if (valor === null || valor === undefined) return
        if (typeof valor === 'string') {
          try {
            absorver(JSON.parse(valor))
          } catch (_) {}
          return
        }
        if (!Array.isArray(valor)) {
          if (typeof valor === 'object' && (valor.text || valor.sender)) saida.push(valor)
          return
        }

        // Percorre em ordem, agrupando sequências de números (bytes).
        let bloco = []
        const despejarBloco = () => {
          if (bloco.length === 0) return
          const copia = bloco
          bloco = []
          try {
            const texto = decodificarBytes(copia)
            absorver(JSON.parse(texto))
          } catch (_) {
            // bloco truncado (a gravação anterior cortou no meio): descarta
          }
        }

        for (let i = 0; i < valor.length; i++) {
          const item = valor[i]
          if (typeof item === 'number') {
            bloco.push(item)
            continue
          }
          despejarBloco()
          if (item && typeof item === 'object' && !Array.isArray(item)) saida.push(item)
          else if (typeof item === 'string') {
            try {
              absorver(JSON.parse(item))
            } catch (_) {}
          } else if (Array.isArray(item)) absorver(item)
        }
        despejarBloco()
      }

      absorver(bruto)
      return mensagensDe(saida)
    }

    let filtro = 'id != ""'
    if (equipeAlvo) filtro = 'team = {:t}'
    const conversas = $app.findRecordsByFilter(
      'whatsapp_conversations',
      filtro,
      '-updated',
      500,
      0,
      equipeAlvo ? { t: equipeAlvo } : {},
    )

    const relatorio = []
    let reparadas = 0
    let totalAntes = 0
    let totalDepois = 0

    for (let i = 0; i < conversas.length; i++) {
      const conv = conversas[i]
      let bruto = null
      try {
        bruto = conv.get('messages_history')
      } catch (_) {
        continue
      }
      if (!bruto) continue

      const mensagens = interpretar(bruto)

      // Limpa: sem texto, sem objeto, e repetição imediata.
      const limpo = []
      for (let m = 0; m < mensagens.length; m++) {
        const item = mensagens[m]
        if (!item || typeof item !== 'object' || Array.isArray(item)) continue
        const texto = ('' + (item.text || '')).trim()
        if (!texto) continue
        const remetente = item.sender === 'family' || item.sender === 'bot' ? item.sender : 'human'
        const anterior = limpo.length > 0 ? limpo[limpo.length - 1] : null
        if (anterior && anterior.text === texto && anterior.sender === remetente) continue
        limpo.push({ sender: remetente, text: texto, timestamp: item.timestamp || '' })
      }

      let quantidadeCru = 0
      if (Array.isArray(bruto)) quantidadeCru = bruto.length
      totalAntes += quantidadeCru
      totalDepois += limpo.length

      const precisaReparar = limpo.length !== quantidadeCru || quantidadeCru > 60
      if (!precisaReparar) continue

      reparadas++
      if (relatorio.length < 25) {
        relatorio.push({
          nome: conv.getString('family_name') || '',
          telefone: '****' + (conv.getString('phone_number') || '').slice(-4),
          antes: quantidadeCru,
          depois: limpo.length,
        })
      }

      if (dryRun) continue

      try {
        const cortado = limpo.length > 60 ? limpo.slice(limpo.length - 60) : limpo
        conv.set('messages_history', cortado)
        conv.set('message_count', cortado.length)
        if (cortado.length > 0) {
          const ultima = cortado[cortado.length - 1]
          conv.set('last_message', ('' + (ultima.text || '')).slice(0, 500))
        }
        $app.save(conv)
      } catch (errSave) {
        relatorio.push({ erro_salvar: errSave.message })
      }
    }

    return e.json(200, {
      success: true,
      dry_run: dryRun,
      conversas_verificadas: conversas.length,
      conversas_reparadas: reparadas,
      entradas_antes: totalAntes,
      entradas_depois: totalDepois,
      relatorio: relatorio,
    })
  } catch (err) {
    console.log('reparar-historico erro: ' + err.message)
    return e.json(500, { success: false, error: err.message })
  }
})
