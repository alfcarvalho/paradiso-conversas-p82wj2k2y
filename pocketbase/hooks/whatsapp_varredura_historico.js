// ============================================================================
// RUN 19f — VARREDURA GERAL: message_count × BOLHAS LEGÍVEIS
//
// Rota pública TEMPORÁRIA, SÓ LEITURA (padrão das rotas de reparo anteriores,
// mas sem escrever NADA): varre whatsapp_conversations e, para cada conversa,
// compara message_count com o nº de bolhas legíveis em messages_history lido
// com o leitor tolerante (bytes → string JSON → array).
//
//   bolhas  = total de entradas objeto do array parseado
//   legiveis = entradas objeto com texto não-vazio OU mídia (kind/media/file)
//   divergente = message_count !== legiveis
//
// Nada é gravado, nada é consertado aqui — apenas REPORTAR (reparo de dado
// seria run separada). Neutralizar em deploy futuro.
// JSVM: sem spread de objeto (usar Object.assign se precisar); dbx .all()
// exige slice de saída — aqui usamos findRecordsByFilter.
// ============================================================================

const varreduraHandler = (e) => {
  try {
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
    const lerHist = (bruto) => {
      let valor = bruto
      for (let tent = 0; tent < 4; tent++) {
        if (valor == null) return []
        if (typeof valor === 'string') {
          const t = valor.trim()
          if (!t) return []
          try {
            valor = JSON.parse(t)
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

    const mascarar = (p) => {
      const d = ('' + (p || '')).replace(/\D/g, '')
      return d.length >= 4 ? '****' + d.slice(-4) : ''
    }
    const temMidia = (m) => !!((m.kind && m.kind !== 'text') || m.media || m.file || m.url_midia)

    let convs = []
    try {
      convs = $app.findRecordsByFilter('whatsapp_conversations', '', '-created', 500, 0)
    } catch (errLista) {
      return e.json(200, { ok: false, erro_lista: errLista.message })
    }

    const linhas = []
    let divergentes = 0
    let ilegiveis = 0

    for (let i = 0; i < convs.length; i++) {
      const conv = convs[i]
      const mc = Number(conv.get('message_count') || 0)
      let hist = []
      try {
        hist = lerHist(conv.get('messages_history'))
      } catch (_) {
        hist = []
      }
      let bolhas = 0
      let legiveis = 0
      for (let j = 0; j < hist.length; j++) {
        const m = hist[j]
        if (!m || typeof m !== 'object' || Array.isArray(m)) continue
        bolhas++
        if (('' + (m.text || '')).trim() || temMidia(m)) legiveis++
      }
      const divergente = mc !== legiveis
      const ilegivel = bolhas > 0 && legiveis === 0
      if (divergente) divergentes++
      if (ilegivel) ilegiveis++
      linhas.push({
        id: conv.id,
        nome:
          (conv.getString('family_name') || '').trim() ||
          (conv.getString('display_name') || '').trim(),
        telefone: mascarar(conv.getString('phone_number')),
        status: conv.getString('status'),
        message_count: mc,
        bolhas: bolhas,
        legiveis: legiveis,
        divergente: divergente,
        ilegivel: ilegivel,
        updated: conv.getString('last_message_at') || '',
      })
    }

    linhas.sort((a, b) => (b.divergente === a.divergente ? 0 : b.divergente ? 1 : -1))

    return e.json(200, {
      ok: true,
      modo: 'somente_leitura',
      total_conversas: linhas.length,
      total_divergentes: divergentes,
      total_ilegiveis: ilegiveis,
      conversas: linhas,
    })
  } catch (errGeral) {
    return e.json(500, { ok: false, erro: errGeral.message })
  }
}

routerAdd('GET', '/backend/v1/whatsapp/varredura-historico', varreduraHandler)
routerAdd('POST', '/backend/v1/whatsapp/varredura-historico', varreduraHandler)
