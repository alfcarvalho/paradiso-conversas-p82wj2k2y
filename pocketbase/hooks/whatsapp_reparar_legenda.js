// ============================================================================
// RUN 19e — REPARO 1x: MAPEAMENTO DOS NÚMEROS (CAUSA RAIZ) + DISPLAYS
//
// A CAUSA RAIZ (diagnosticada por leitura real do banco, 26/11)
//
//   Em whatsapp_settings (registro único pt5ymkq4vd9xlkj) os campos de ID
//   nasceram com os papéis TROCADOS:
//     phone_number_id          = 1486…970 → é o número dos ANÚNCIOS
//                                            (display real +55 61 3199-9680)
//     phone_number_id_familia  = 1521…979 → é o número PRINCIPAL
//                                            (display real +55 61 9888-0026)
//
//   Por isso a Run 19c (0.0.564) não pegou: ela trocou só os DISPLAYS, e a
//   rota whatsapp/numeros re-deriva os displays de cada ID pela Graph API
//   (GET /{phone_number_id}?fields=display_phone_number) a cada chamada —
//   com os IDs invertidos, ela RE-INVERTIA os displays de novo. O conserto
//   durava até a próxima visita à tela.
//
// O QUE ESTE REPARO FAZ (rota pública, padrão whatsapp_reparar_origem)
//
//   a) Corrige o MAPEAMENTO no registro único:
//        phone_number_id         = 1521…979 (Principal, 9888-0026)
//        phone_number_id_familia = 1486…970 (Anúncios, 3199-9680)
//      Troca APENAS quando o par atual está exatamente invertido
//      (idempotente: na 2ª execução nada é trocado).
//   b) Grava os displays coerentes com esse mapeamento:
//        display_phone_number_principal = +55 61 9888-0026
//        display_phone_number_anuncios  = +55 61 3199-9680
//      (a rota whatsapp/numeros continua revalidando pela Graph — agora
//      com os IDs certos ela CONFERE em vez de re-inverter).
//   c) Regrava messages_history legível (parte da 19c mantida: conversas de
//      24/11 em diante com histórico vazio/ilegível e last_message conhecido).
//
// NÃO TOCA EM: access_token, app_secret, verify_token, team, is_active —
// nem em nenhum outro campo. Motor do bot, templates, crons e tags intactos.
//
// LEITORES DOS CAMPOS (conferidos na 19e, nenhum precisa mudar):
//   - whatsapp_webhook_post.js resolve o time testando phone_number_id E
//     phone_number_id_familia → segue achando o time nos dois números;
//   - whatsapp_send_message.js / whatsapp_send_media.js: a ORIGEM da conversa
//     (phone_number_id gravado nela) tem prioridade — aprendizado da Run 18 —
//     e a config é só fallback; o comportamento de envio NÃO muda.
//
// Gate: exige {"dry_run":true} (ou ?dry_run=1) para conferir ou
// {"executar":true} (ou ?executar=1) para corrigir. Roda 1x e pode ser
// neutralizada em deploy futuro (padrão das rotas de reparo).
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

    // ---------------- (a+b) mapeamento + displays de whatsapp_settings -----
    // Mapeamento CORRETO (conferido contra a Graph API — displays reais):
    const ID_PRINCIPAL = '1521074787745979' // Principal  = +55 61 9888-0026
    const ID_ANUNCIOS = '1486911287828970' // Anúncios   = +55 61 3199-9680
    const DISPLAY_PRINCIPAL = '+55 61 9888-0026'
    const DISPLAY_ANUNCIOS = '+55 61 3199-9680'

    let cfg = null
    try {
      const cfgs = $app.findRecordsByFilter('whatsapp_settings', '', '-updated', 1, 0)
      if (cfgs.length > 0) cfg = cfgs[0]
    } catch (_) {}

    const mapeamentoCorrigido = []
    const displaysCorrigidos = []

    if (cfg) {
      const pid = (cfg.getString('phone_number_id') || '').trim()
      const pidF = (cfg.getString('phone_number_id_familia') || '').trim()
      const dispP = (cfg.getString('display_phone_number_principal') || '').trim()
      const dispA = (cfg.getString('display_phone_number_anuncios') || '').trim()

      // IDs invertidos = o par atual é exatamente o trocado. Só assim mexe:
      // se já está certo (2ª execução) ou vazio/incompleto, não inventa nada.
      const idsInvertidos = pid === ID_ANUNCIOS && pidF === ID_PRINCIPAL
      // Displays invertidos com IDs já certos (estado deixado pela 19c):
      const displaysInvertidos =
        !idsInvertidos &&
        dispP === DISPLAY_ANUNCIOS &&
        dispA === DISPLAY_PRINCIPAL &&
        pid === ID_PRINCIPAL &&
        pidF === ID_ANUNCIOS

      if (idsInvertidos || displaysInvertidos) {
        if (executar) {
          if (idsInvertidos) {
            cfg.set('phone_number_id', ID_PRINCIPAL)
            cfg.set('phone_number_id_familia', ID_ANUNCIOS)
          }
          cfg.set('display_phone_number_principal', DISPLAY_PRINCIPAL)
          cfg.set('display_phone_number_anuncios', DISPLAY_ANUNCIOS)
          try {
            $app.save(cfg)
          } catch (errSave) {
            return e.json(500, { ok: false, erro: 'settings: ' + errSave.message })
          }
        }
        if (idsInvertidos) {
          mapeamentoCorrigido.push({
            registro: cfg.id,
            campo: 'phone_number_id',
            de: mascarar(pid),
            para: mascarar(ID_PRINCIPAL) + ' (Principal, 9888-0026)',
          })
          mapeamentoCorrigido.push({
            registro: cfg.id,
            campo: 'phone_number_id_familia',
            de: mascarar(pidF),
            para: mascarar(ID_ANUNCIOS) + ' (Anúncios, 3199-9680)',
          })
        }
        displaysCorrigidos.push({
          registro: cfg.id,
          campo: 'display_phone_number_principal',
          de: dispP || '(vazio)',
          para: DISPLAY_PRINCIPAL,
        })
        displaysCorrigidos.push({
          registro: cfg.id,
          campo: 'display_phone_number_anuncios',
          de: dispA || '(vazio)',
          para: DISPLAY_ANUNCIOS,
        })
      }
    }

    // ---------------- (c) histórico ilegível → regravar ----------------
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
      mapeamento_corrigido: mapeamentoCorrigido,
      total_mapeamento_corrigido: mapeamentoCorrigido.length / 2,
      display_trocado: displaysCorrigidos,
      total_display_trocado: displaysCorrigidos.length / 2,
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
