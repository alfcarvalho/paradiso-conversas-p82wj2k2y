// DIAGNÓSTICO — temporário, será neutralizado.
//
// Os envios de anexo de 18/11 às 22:03 e 22:08 voltaram 200 em 2,6 s e 4,7 s,
// mas a mensagem não chegou no celular. O hook devolve 200 nos três casos
// (entregue, upload recusado, sendMessage recusado) e só registra log quando
// estoura exceção — então o log não conta a história.
//
// O que ficou gravado na bolha CONTA: `delivered`, `media_url` e o telefone da
// conversa. Esta rota lê isso e responde, sem expor telefone completo nem
// conteúdo de mensagem.

routerAdd('POST', '/backend/v1/public/diag-bolhas-m4t7', (e) => {
  const out = { conversas: [], resumo: {} }
  try {
    const convs = $app.findRecordsByFilter('whatsapp_conversations', '', '-last_message_at', 30, 0)
    let bolhasMidia = 0
    let entregues = 0
    let naoEntregues = 0

    for (let i = 0; i < convs.length; i++) {
      const c = convs[i]
      let hist = c.get('messages_history')
      // pode vir como string JSON ou como bytes
      try {
        if (typeof hist === 'string') hist = JSON.parse(hist)
      } catch (_) {
        hist = []
      }
      if (Array.isArray(hist) && hist.length > 0 && typeof hist[0] === 'number') {
        // bytes: decodifica
        let s = ''
        for (let k = 0; k < hist.length; k++) {
          const b = hist[k]
          if (b < 0x80) s += String.fromCharCode(b)
          else if (b >= 0xc0 && b < 0xe0 && k + 1 < hist.length) {
            s += String.fromCharCode(((b & 0x1f) << 6) | (hist[k + 1] & 0x3f))
            k += 1
          } else if (b >= 0xe0 && b < 0xf0 && k + 2 < hist.length) {
            s += String.fromCharCode(
              ((b & 0x0f) << 12) | ((hist[k + 1] & 0x3f) << 6) | (hist[k + 2] & 0x3f),
            )
            k += 2
          } else if (b >= 0xf0 && k + 3 < hist.length) {
            const cp =
              ((b & 0x07) << 18) |
              ((hist[k + 1] & 0x3f) << 12) |
              ((hist[k + 2] & 0x3f) << 6) |
              (hist[k + 3] & 0x3f)
            const c2 = cp - 0x10000
            s += String.fromCharCode(0xd800 + (c2 >> 10), 0xdc00 + (c2 & 0x3ff))
            k += 3
          } else k += 1
        }
        try {
          hist = JSON.parse(s)
        } catch (_) {
          hist = []
        }
      }
      if (!Array.isArray(hist)) hist = []

      const midias = []
      for (let j = 0; j < hist.length; j++) {
        const m = hist[j]
        if (!m || typeof m !== 'object') continue
        if (!m.kind) continue
        bolhasMidia += 1
        if (m.delivered === true) entregues += 1
        else naoEntregues += 1
        midias.push({
          kind: m.kind,
          filename: (m.filename || '').slice(0, 40),
          delivered: m.delivered,
          tem_url: Boolean(m.media_url),
          tem_media_id: Boolean(m.media_id),
          quando: (m.ts || '').slice(0, 19),
        })
      }
      if (midias.length > 0) {
        const tel = (c.getString('phone_number') || '').replace(/\D/g, '')
        out.conversas.push({
          conversa: c.id,
          nome: (c.getString('family_name') || '').slice(0, 24),
          // máscara: só os 4 últimos, como na rota de diagnóstico da caixa
          telefone: tel ? '...' + tel.slice(-4) : '(vazio)',
          phone_number_id: (c.getString('phone_number_id') || '(vazio)').slice(-6),
          midias: midias.slice(-6),
        })
      }
    }
    out.resumo = {
      conversas_com_midia: out.conversas.length,
      bolhas_midia: bolhasMidia,
      entregues: entregues,
      nao_entregues: naoEntregues,
    }
  } catch (err) {
    out.falhou = err.message
  }
  return e.json(200, out)
})
