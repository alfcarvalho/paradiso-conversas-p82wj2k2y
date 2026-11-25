// ============================================================================
// RUN 16 — REPARO DA ORIGEM (phone_number_id) E DO HISTÓRICO, execução única.
//
// O DEFEITO (25/11/2026)
//
// Antes da Run 16, o ramo de registro do webhook usado com automações
// pausadas criava conversas SEM phone_number_id, SEM display_name/profile_name
// e (nas versões anteriores à Run 15) gravava messages_history como `[0]`
// (array com o número 0) em vez de string JSON de array de objetos — o
// frontend mostrava "Esta conversa ainda não tem mensagens" (casos Tiago
// 7p0rjinsvt8uxzn e Carolina Gianini x00kosqb46ql7qf).
//
// O QUE ESTE REPARO FAZ (janela: conversas de 24/11 em diante)
//
//   a) Preenche phone_number_id vazio com o número PRINCIPAL da escola
//      (whatsapp_settings mais recente) — as entradas de 25/11 vieram todas
//      dele (1486…970). Preenche display_name/profile_name vazios a partir de
//      family_name.
//   b) Regrava messages_history legível (JSON string de [{sender, text,
//      timestamp, direction:'in'}]) nas conversas cujo histórico atual está
//      vazio/ilegível ([0]) mas que têm last_message conhecido — mínimo:
//      bolha da família com texto e timestamp.
//   c) Devolve o relatório JSON do que corrigiu (telefones mascarados).
//
// PRIVACIDADE: o relatório só traz ids, máscara de telefone (4 últimos
// dígitos) e contagens — nenhum texto de mensagem.
//
// Rota pública de diagnóstico (padrão whatsapp_reparar_last_inbound): roda
// sem sessão, mas exige dry_run ou executar explícito. Roda 1x e pode ser
// neutralizada em deploy futuro.
// ============================================================================

const repararOrigemHandler = (e) => {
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

    // Número principal da escola (fallback das origens vazias desta janela).
    let pidPrincipal = ''
    try {
      const cfgs = $app.findRecordsByFilter(
        'whatsapp_settings',
        "phone_number_id != ''",
        '-updated',
        1,
        0,
      )
      if (cfgs.length > 0) pidPrincipal = (cfgs[0].getString('phone_number_id') || '').trim()
    } catch (_) {}

    // Interpreta o campo cru em QUALQUER um dos formatos que o projeto já
    // produziu (bytes, string JSON, array de objetos) — igual aos outros
    // reparos. `[0]` (o defeito) volta como [] aqui: decodificar bytes de
    // [0] dá um caractere nulo, JSON.parse falha e o resultado é vazio.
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

    // Janela do reparo: conversas de 24/11 em diante (os casos provados são
    // de 25/11). Amostra pelas mais recentes primeiro.
    const JANELA_MS = new Date('2026-11-24T00:00:00Z').getTime()
    let convs = []
    try {
      convs = $app.findRecordsByFilter('whatsapp_conversations', '', '-created', 500, 0)
    } catch (errLista) {
      return e.json(200, { ok: false, erro_lista: errLista.message })
    }

    const origemPreenchida = []
    const nomePreenchido = []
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

      let mudou = false

      // (a) Origem vazia → número principal da escola.
      if (!conv.getString('phone_number_id') && pidPrincipal) {
        if (executar) conv.set('phone_number_id', pidPrincipal)
        origemPreenchida.push({ id: conv.id, telefone: mascarar(conv.getString('phone_number')) })
        mudou = true
      }

      // (a) Nomes vazios → family_name (fonte que a conversa já tem).
      const famNome = conv.getString('family_name') || ''
      if (famNome) {
        if (!conv.getString('display_name')) {
          if (executar) conv.set('display_name', famNome)
          nomePreenchido.push({ id: conv.id, campo: 'display_name' })
          mudou = true
        }
        if (!conv.getString('profile_name')) {
          if (executar) conv.set('profile_name', famNome)
          nomePreenchido.push({ id: conv.id, campo: 'profile_name' })
          mudou = true
        }
      }

      // (b) Histórico ilegível/vazio com last_message conhecido → regrava
      //     no formato do frontend: JSON STRING de array de objetos.
      let hist = []
      try {
        hist = lerHist(conv.get('messages_history'))
      } catch (_) {
        hist = []
      }
      const temBolhaLegivel =
        Array.isArray(hist) &&
        hist.some((m) => m && typeof m === 'object' && ('' + (m.text || '')).trim())
      const ultimoTexto = (conv.getString('last_message') || '').trim()
      const refTs = ultimaMs
        ? new Date(ultimaMs).toISOString()
        : new Date(criadaMs || Date.now()).toISOString()
      if (!temBolhaLegivel && ultimoTexto) {
        const novoHist = [
          {
            sender: 'family',
            text: ultimoTexto,
            timestamp: refTs,
            direction: 'in',
            sender_name: famNome || '',
          },
        ]
        if (executar) {
          conv.set('messages_history', JSON.stringify(novoHist))
          conv.set('message_count', 1)
        }
        historicoRegravado.push({
          id: conv.id,
          telefone: mascarar(conv.getString('phone_number')),
          timestamp_bolha: refTs,
        })
        mudou = true
      } else if (temBolhaLegivel) {
        okJa++
      }

      if (mudou && executar) {
        try {
          $app.save(conv)
        } catch (errSave) {
          // Marca o erro em TODAS as entradas desta conversa no relatório.
          const marcar = (lista) => {
            for (let k = 0; k < lista.length; k++) {
              if (lista[k].id === conv.id) lista[k].erro = errSave.message
            }
          }
          marcar(origemPreenchida)
          marcar(nomePreenchido)
          marcar(historicoRegravado)
        }
      }
    }

    return e.json(200, {
      ok: true,
      modo: dryRun ? 'dry_run' : 'executar',
      phone_number_id_principal: pidPrincipal
        ? pidPrincipal.slice(0, 4) + '…' + pidPrincipal.slice(-3)
        : null,
      varridas: convs.length,
      fora_da_janela: foraDaJanela,
      historico_ja_legivel: okJa,
      origem_preenchida: origemPreenchida,
      total_origem_preenchida: origemPreenchida.length,
      nomes_preenchidos: nomePreenchido,
      total_nomes_preenchidos: nomePreenchido.length,
      historico_regravado: historicoRegravado,
      total_historico_regravado: historicoRegravado.length,
    })
  } catch (errGeral) {
    return e.json(500, { ok: false, erro: errGeral.message })
  }
}

routerAdd('POST', '/backend/v1/whatsapp/reparar-origem', repararOrigemHandler)
routerAdd('GET', '/backend/v1/whatsapp/reparar-origem', repararOrigemHandler)
