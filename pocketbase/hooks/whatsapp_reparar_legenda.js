// ============================================================================
// RUN 19c — REPARO 1x: DISPLAYS INVERTIDOS + HISTÓRICO ILEGÍVEL ([0])
//
// O DEFEITO (25/11 e anteriores)
//
//   1) whatsapp_settings (registro único pt5ymkq4vd9xlkj) tinha os telefones
//      de exibição TROCADOS:
//        display_phone_number_principal = "+55 61 3199-9680"
//        display_phone_number_anuncios = "+55 61 9888-0026"
//      O correto (ordem confirmada pela rota whatsapp_numeros, 26/11):
//        phone_number_id (principal)  = 1486…970 → display +55 61 3199-9680
//        phone_number_id_familia      = 1521…979 → display +55 61 9888-0026
//   2) Conversas criadas pelo ramo de pausa do webhook nasceram com
//      messages_history ilegível ("[0]") — o frontend mostrava "Esta conversa
//      ainda não tem mensagens" (caso Bruna Rodrigues vcid9hovb4uknyl).
//
// O QUE ESTE REPARO FAZ (janela: conversas de 24/11 em diante)
//
//   a) Troca os DOIS displays no registro único de whatsapp_settings —
//      NÃO toca em nenhum campo phone_number_id (só se um dos displays já
//      estiver certo, troca apenas o outro). Idempotente: numa 2ª execução
//      não troca nada.
//   b) Regrava messages_history legível (JSON string de [{sender, text,
//      timestamp, direction:'in', sender_name}]) nas conversas cujo
//      histórico está vazio/ilegível mas que têm last_message conhecido —
//      mínimo: bolha da família com texto e timestamp.
//   c) Devolve o relatório JSON do que corrigiu (telefones mascarados,
//      textos das bolhas gravadas).
//
// Rota pública de reparo (padrão whatsapp_reparar_origem): roda sem sessão,
// mas exige dry_run ou executar explícito. Roda 1x e pode ser neutralizada
// em deploy futuro.
// ============================================================================

const repararLegendaHandler = (e) => {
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

    const mascarar = (p) => {
      const d = ('' + (p || '')).replace(/\D/g, '')
      return d.length >= 4 ? '****' + d.slice(-4) : ''
    }
    const paraMs = (s) => {
      const t = ('' + (s || '')).trim()
      if (!t) return 0
      const ms = new Date(t.replace(' ', 'T')).getTime()
      return isNaN(ms) ? 0 : ms
    }

    // ---------------- (a) displays de whatsapp_settings ----------------
    const CORRETO_PRINCIPAL = '+55 61 9888-0026' // phone_number_id_familia (1521…979)
    const CORRETO_ANUNCIOS = '+55 61 3199-9680' // phone_number_id (1486…970)
    const trocasDisplay = []

    let cfg = null
    try {
      const cfgs = $app.findRecordsByFilter('whatsapp_settings', '', '-updated', 1, 0)
      if (cfgs.length > 0) cfg = cfgs[0]
    } catch (_) {}

    if (cfg) {
      const atualPrincipal = (cfg.getString('display_phone_number_principal') || '').trim()
      const atualAnuncios = (cfg.getString('display_phone_number_anuncios') || '').trim()

      // Só troca quando o valor atual está INVERTIDO (idempotente: já corrigido
      // → nada a fazer; vazio → também não inventa valor).
      const principalErrado = atualPrincipal === CORRETO_ANUNCIOS
      const anunciosErrado = atualAnuncios === CORRETO_PRINCIPAL
      if (principalErrado || anunciosErrado) {
        if (executar) {
          if (principalErrado) cfg.set('display_phone_number_principal', CORRETO_PRINCIPAL)
          if (anunciosErrado) cfg.set('display_phone_number_anuncios', CORRETO_ANUNCIOS)
          try {
            $app.save(cfg)
          } catch (errSave) {
            return e.json(500, { ok: false, erro: 'settings: ' + errSave.message })
          }
        }
        trocasDisplay.push({
          registro: cfg.id,
          campo: 'display_phone_number_principal',
          de: atualPrincipal || '(vazio)',
          para: CORRETO_PRINCIPAL,
        })
        trocasDisplay.push({
          registro: cfg.id,
          campo: 'display_phone_number_anuncios',
          de: atualAnuncios || '(vazio)',
          para: CORRETO_ANUNCIOS,
        })
      }
    }

    // ---------------- (b) histórico ilegível → regravar ----------------
    // Interpreta o campo cru em QUALQUER formato que o projeto já produziu
    // (bytes, string JSON, array de objetos). `[0]` (o defeito) volta como []:
    // decodificar bytes de [0] dá um caractere nulo, JSON.parse falha e o
    // resultado é vazio.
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

    const JANELA_MS = new Date('2026-11-24T00:00:00Z').getTime()
    let convs = []
    try {
      convs = $app.findRecordsByFilter('whatsapp_conversations', '', '-created', 500, 0)
    } catch (errLista) {
      return e.json(200, { ok: false, erro_lista: errLista.message })
    }

    const historicoRegravado = []
    let foraDaJanela = 0
    let okJa = 0

    for (let i = 0; i < convs.length; i++) {
      const conv = convs[i]
      const criadaMs = paraMs(conv.getString('created'))
      const ultimaMs = paraMs(conv.getString('last_message_at'))
      const refMs = Math.max(criadaMs, ultimaMs)
      if (!refMs || refMs < JANELA_MS) {
        foraDaJanela++
        continue
      }

      let hist = []
      try {
        hist = lerHist(conv.get('messages_history'))
      } catch (_) {
        hist = []
      }
      const temBolhaLegivel =
        Array.isArray(hist) &&
        hist.some((m) => m && typeof m === 'object' && ('' + (m.text || '')).trim())
      if (temBolhaLegivel) {
        okJa++
        continue
      }

      const ultimoTexto = (conv.getString('last_message') || '').trim()
      if (!ultimoTexto) continue // sem fonte conhecida: não inventa conteúdo

      const famNome = (conv.getString('family_name') || '').trim()
      const refTs = ultimaMs
        ? new Date(ultimaMs).toISOString()
        : new Date(criadaMs || Date.now()).toISOString()
      const novoHist = [
        {
          sender: 'family',
          text: ultimoTexto,
          timestamp: refTs,
          direction: 'in',
          sender_name: famNome,
        },
      ]
      if (executar) {
        conv.set('messages_history', JSON.stringify(novoHist))
        conv.set('message_count', 1)
        try {
          $app.save(conv)
        } catch (errSave) {
          historicoRegravado.push({
            id: conv.id,
            nome: famNome,
            telefone: mascarar(conv.getString('phone_number')),
            texto_gravado: ultimoTexto,
            erro: errSave.message,
          })
          continue
        }
      }
      historicoRegravado.push({
        id: conv.id,
        nome: famNome,
        telefone: mascarar(conv.getString('phone_number')),
        timestamp_bolha: refTs,
        texto_gravado: ultimoTexto,
      })
    }

    return e.json(200, {
      ok: true,
      modo: dryRun ? 'dry_run' : 'executar',
      display_trocado: trocasDisplay,
      total_display_trocado: trocasDisplay.length / 2,
      historico_regravado: historicoRegravado,
      total_historico_regravado: historicoRegravado.length,
      historico_ja_legivel: okJa,
      fora_da_janela: foraDaJanela,
    })
  } catch (errGeral) {
    return e.json(500, { ok: false, erro: errGeral.message })
  }
}

routerAdd('POST', '/backend/v1/whatsapp/reparar-legenda', repararLegendaHandler)
routerAdd('GET', '/backend/v1/whatsapp/reparar-legenda', repararLegendaHandler)
