// ============================================================================
// DIAGNÓSTICO: CONVERSAS DUPLICADAS DO MESMO TELEFONE (25/11/2026)
//
// Caso que gerou esta rota: a escola enviou um template para a Vitória, a
// resposta dela abriu OUTRA conversa, e a nova aparece só parcialmente na
// lista e não abre na janela.
//
// Esta rota só LÊ e responde, para um telefone mascarado pedido:
//   - quantas conversas existem com o mesmo número (e com o 9º dígito
//     alternativo, que é a divergência clássica de celular brasileiro);
//   - para cada uma: id, telefone MASCARADO, quando nasceu, status,
//     phone_number_id, message_count, e quantas bolhas o histórico
//     realmente entrega ao frontend.
//
// PRIVACIDADE: nenhum texto de mensagem e nenhum telefone completo — só os
// 4 últimos dígitos. É diagnóstico, não leitura de conversa.
//
// GET /backend/v1/public/diag-duplicadas-e4h8w2?tel=5561...&horas=24
//   (tel aceita parcial: casa por últimos 8/9 dígitos)
// ============================================================================

routerAdd('GET', '/backend/v1/public/diag-duplicadas-e4h8w2', (e) => {
  try {
    const q = e.requestInfo().query || {}
    const telPedido = ('' + (q.tel || '')).replace(/\D/g, '')
    const horas = Math.min(Number(q.horas || 24), 24 * 30)

    const mascarar = (p) => {
      const d = ('' + (p || '')).replace(/\D/g, '')
      return d.length >= 4 ? '****' + d.slice(-4) : ''
    }
    // Chaves do telefone: é AQUI que mora o defeito dos celulares BR.
    // 61 98233-6362 (12 díg.) e 61 99823-36362 (13 díg.) são a MESMA pessoa:
    // o nono dígito aparece numa e não na outra. Comparar só 9 dígitos finais
    // não casa esses dois — por isso nasciam duas conversas.
    const chaves = (p) => {
      const d = ('' + (p || '')).replace(/\D/g, '')
      const saida = []
      if (d.length >= 8) saida.push('8:' + d.slice(-8))
      if (d.length >= 9) saida.push('9:' + d.slice(-9))
      // Sem o nono dígito (celular BR: DDD + 9 + 8 dígitos → DDD + 8 dígitos)
      if (d.length >= 12 && d.charAt(2) === '9') {
        const semNove = d.substring(0, 2) + d.substring(3)
        if (semNove.length >= 8) saida.push('8:' + semNove.slice(-8))
        if (semNove.length >= 9) saida.push('9:' + semNove.slice(-9))
      }
      return saida
    }

    // Lê o histórico em qualquer formato (o campo json chega como BYTES).
    const decodificarBytes = (h) => {
      let s = ''
      for (let i = 0; i < h.length; i++) {
        const b = h[i]
        if (b < 0x80) s += String.fromCharCode(b)
        else if (b >= 0xc0 && b < 0xe0 && i + 1 < h.length) {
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
          s += String.fromCodePoint(cp)
          i += 3
        } else i += 1
      }
      return s
    }
    const lerHist = (bruto) => {
      let valor = bruto
      for (let t = 0; t < 4; t++) {
        if (valor == null) return []
        if (typeof valor === 'string') {
          const tx = valor.trim()
          if (!tx) return []
          try {
            valor = JSON.parse(tx)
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

    const desde = new Date(Date.now() - horas * 3600 * 1000).toISOString()
    let todas = []
    try {
      todas = $app.findRecordsByFilter('whatsapp_conversations', '', '-created', 2000, 0)
    } catch (errLista) {
      return e.json(200, { ok: false, erro: errLista.message })
    }

    const alvoChaves = telPedido ? chaves(telPedido) : []
    const achadas = []
    const recentes = []

    for (let i = 0; i < todas.length; i++) {
      const c = todas[i]
      const tel = c.getString('phone_number')
      const criada = ('' + (c.get('created') || '')).replace('T', ' ')
      const hist = lerHist(c.get('messages_history'))
      const bolhas = Array.isArray(hist) ? hist.length : 0
      const bolhasComTexto = Array.isArray(hist)
        ? hist.filter((m) => m && typeof m === 'object' && ('' + (m.text || '')).trim()).length
        : 0

      // RADIOGRAFIA DO CAMPO (sem despejar o conteúdo da conversa):
      // tipo do valor cru, tamanho e os primeiros caracteres. É o que diz se
      // o histórico está vazio, duplamente codificado ou em bytes.
      let brutoTipo = typeof c.get('messages_history')
      let brutoLen = 0
      let brutoInicio = ''
      try {
        const bruto = c.get('messages_history')
        if (bruto == null) {
          brutoTipo = 'null'
        } else if (Array.isArray(bruto)) {
          brutoTipo = 'array(' + bruto.length + ')'
          brutoLen = bruto.length
        } else if (typeof bruto === 'string') {
          brutoLen = bruto.length
          brutoInicio = bruto.slice(0, 40)
        }
      } catch (_) {}

      const linha = {
        id: c.id,
        telefone: mascarar(tel),
        digitos: ('' + tel).replace(/\D/g, '').length,
        criada_em: criada,
        status: c.getString('status'),
        origem_numero: (c.getString('phone_number_id') || '').slice(-4),
        message_count: c.getInt('message_count'),
        bolhas_no_historico: bolhas,
        bolhas_com_texto: bolhasComTexto,
        tem_deal: Boolean(c.getString('deal')),
        ultima_em: c.getString('last_message_at'),
        bruto_tipo: brutoTipo,
        bruto_len: brutoLen,
        bruto_inicio: brutoInicio,
      }

      if (criada >= desde) recentes.push(linha)

      if (alvoChaves.length > 0) {
        const minhas = chaves(tel)
        let bate = false
        for (let a = 0; a < alvoChaves.length; a++) {
          if (minhas.indexOf(alvoChaves[a]) !== -1) {
            bate = true
            break
          }
        }
        if (bate) achadas.push(linha)
      }
    }

    return e.json(200, {
      ok: true,
      tel_pedido_mascarado: mascarar(telPedido),
      chaves_do_pedido: alvoChaves,
      total_no_banco: todas.length,
      conversas_deste_telefone: achadas,
      quantas_deste_telefone: achadas.length,
      criadas_nas_ultimas_horas: recentes,
      janela_horas: horas,
    })
  } catch (err) {
    return e.json(500, { ok: false, erro: err.message })
  }
})
