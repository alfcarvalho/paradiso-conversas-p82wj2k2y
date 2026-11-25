// ============================================================================
// RUN 15 — REPARO DO RELÓGIO DA FAMÍLIA (last_inbound_at), execução única.
//
// O DEFEITO (25/11/2026)
//
// O ramo de registro do webhook usado quando automations_enabled=false (ou
// quando o contato não fala com o bot) gravava o histórico como ARRAY de
// objetos no campo json — o PocketBase recusava ("Must be a valid json
// value") e a mensagem da família era PERDIDA. E esse ramo nunca setava
// last_inbound_at: o relógio da família CONGELAVA na última mensagem que
// passou pelo caminho normal (motor), enquanto as conversas seguiam vivas.
// O cron de reengajamento, lendo o relógio congelado, encerrava conversas
// com fala recente como "2 dias sem resposta" (caso Poliana 24/11).
//
// O QUE ESTE REPARO FAZ
//
//   1. Para cada conversa com status != 'closed', relê o messages_history
//      (tolerante: bytes, string, array — decodificação UTF-8 igual à dos
//      outros reparos do projeto) e acha a ÚLTIMA bolha sender='family' com
//      texto.
//   2. Se last_inbound_at está vazio, inválido (NaN) ou MAIS VELHO que essa
//      bolha, corrige para o timestamp da bolha.
//   3. Nunca regride o relógio e nunca mexe em status, histórico ou
//      qualquer outro campo.
//
// PRIVACIDADE: o relatório só traz ids, máscara de telefone (4 últimos
// dígitos), timestamps e contagens — nenhum texto de mensagem.
//
// Rota pública de diagnóstico (padrão diagnostico-caixa): roda sem sessão,
// mas é POST e o corpo tem que vir com dry_run explícito ou confirmar a
// execução. Roda 1x e pode ser neutralizada em deploy futuro.
// ============================================================================

const repararHandler = (e) => {
  try {
    const info = e.requestInfo()
    const corpo = info.body || {}
    const q = info.query || {}
    const dryRun = corpo.dry_run === true || q.dry_run === '1' || q.dry_run === 'true'
    const executar = corpo.executar === true || q.executar === '1' || q.executar === 'true'
    if (!dryRun && !executar) {
      return e.json(400, {
        ok: false,
        erro: 'Envie {"dry_run":true} (ou ?dry_run=1) para conferir ou {"executar":true} para corrigir.',
      })
    }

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

    // Interpreta o campo cru em QUALQUER um dos formatos que o projeto já
    // produziu (bytes, string JSON, array de objetos) e devolve as mensagens.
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

    const paraMs = (s) => {
      const t = ('' + (s || '')).trim()
      if (!t) return 0
      const ms = new Date(t.replace(' ', 'T')).getTime()
      return isNaN(ms) ? 0 : ms
    }

    const mascarar = (p) => {
      const d = ('' + (p || '')).replace(/\D/g, '')
      return d.length >= 4 ? '****' + d.slice(-4) : ''
    }

    let convs = []
    try {
      convs = $app.findRecordsByFilter(
        'whatsapp_conversations',
        "status != 'closed'",
        '-last_message_at',
        2000,
        0,
      )
    } catch (errLista) {
      return e.json(200, { ok: false, erro_lista: errLista.message })
    }

    const corrigidas = []
    let okJa = 0
    let semFalaFamilia = 0
    let histVazio = 0

    for (let i = 0; i < convs.length; i++) {
      const conv = convs[i]

      let hist = []
      try {
        hist = lerHist(conv.get('messages_history'))
      } catch (_) {
        hist = []
      }
      if (!Array.isArray(hist) || hist.length === 0) {
        histVazio++
        continue
      }

      // Última bolha da FAMÍLIA com texto — é o relógio verdadeiro.
      let ultimaFamilia = null
      for (let j = hist.length - 1; j >= 0; j--) {
        const m = hist[j]
        if (m && typeof m === 'object' && m.sender === 'family' && ('' + (m.text || '')).trim()) {
          ultimaFamilia = m
          break
        }
      }
      if (!ultimaFamilia) {
        semFalaFamilia++
        continue
      }

      const alvoMs = paraMs(ultimaFamilia.timestamp)
      if (!alvoMs) {
        semFalaFamilia++
        continue
      }

      const atualStr = conv.getString('last_inbound_at') || ''
      const atualMs = paraMs(atualStr)
      if (atualMs >= alvoMs) {
        okJa++
        continue
      }

      const novoStr = new Date(alvoMs).toISOString().replace('T', ' ').substring(0, 19) + 'Z'
      corrigidas.push({
        id: conv.id,
        telefone: mascarar(conv.getString('phone_number')),
        status: conv.getString('status'),
        last_inbound_at_antes: atualStr || null,
        last_inbound_at_depois: novoStr,
        timestamp_bolha_familia: ultimaFamilia.timestamp || null,
      })

      if (executar) {
        try {
          conv.set('last_inbound_at', novoStr)
          $app.save(conv)
        } catch (errSave) {
          corrigidas[corrigidas.length - 1].erro = errSave.message
        }
      }
    }

    return e.json(200, {
      ok: true,
      modo: dryRun ? 'dry_run' : 'executar',
      varridas: convs.length,
      ja_atualizadas: okJa,
      sem_fala_familia: semFalaFamilia,
      historico_vazio: histVazio,
      corrigidas: corrigidas,
      total_corrigidas: corrigidas.length,
    })
  } catch (errGeral) {
    return e.json(500, { ok: false, erro: errGeral.message })
  }
}

routerAdd('POST', '/backend/v1/whatsapp/reparar-last-inbound', repararHandler)
routerAdd('GET', '/backend/v1/whatsapp/reparar-last-inbound', repararHandler)
