// ============================================================================
// RUN 21 — REPARO 1x DAS DUPLICATAS POR DIVERGÊNCIA DO NONO DÍGITO
//
// Padrão: pares de conversas do MESMO time cujos telefones têm os 8 últimos
// dígitos iguais, mas divergem no nono (12 vs 13 dígitos: +556182336362 vs
// +5561982336362). A conversa antiga tem handoff_reason de absorção, mas
// deleted_at VAZIO — por isso segue visível na lista.
//
// O QUE FAZ (uma execução, varredura completa):
//   1. Varre TODAS as whatsapp_conversations, agrupa pelos 8 últimos dígitos
//      (por time) e casa pares em que uma tem handoff_reason de absorção e
//      deleted_at vazio (a ANTIGA) e a outra é viva (deleted_at vazio, sem
//      handoff de absorção) — caso Vitória Calastro e afins.
//   2. Une as bolhas: history da antiga + da viva, dedup por wamid/assino
//      (texto+remetente+timestamp), ordenado cronologicamente, recorte 60.
//   3. Atualiza a canônica: messages_history unido, message_count,
//      last_message e last_message_at coerentes (a mais recente), status
//      reaberto se estava fechada (Run 21, regra 2).
//   4. Grava na antiga: deleted_at = agora e handoff_reason
//      "Duplicata absorvida (reparo Run 21)".
//
// PROVA CONCLUÍDA (Run 21): 3 grupos reparados, incluindo Vitória Calastro —
// canônica 6ybuaejrs2oj4m8 com as 8 bolhas (5+3) unidas e antiga
// ljhidljl7s9wwj6 com deleted_at 2026-11-26 01:06:14 e handoff_reason de
// absorção. Executado em 26/11 via espelho GET; leitura real (db_query).
// Depois o arquivo fica NEUTRALIZADO (sem routerAdd) e a rota dá 404.
// ============================================================================

// ESPELHO GET TEMPORÁRIO (Run 21): a ferramenta de leitura só faz GET, então a
// mesma rotina é registrada também em GET para UMA execução. Apagado depois.
const executarReparoR21 = (e) => {
  try {
    const soDigitos = (p) => ('' + (p || '')).replace(/\D/g, '')
    const chave8 = (d) => (d.length > 8 ? d.slice(-8) : d)
    const chave9 = (d) => (d.length > 9 ? d.slice(-9) : d)

    // ---------- leitura tolerante do messages_history (bytes → objetos) ----
    const decodificarBytesUtf8 = (h) => {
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
          const c2 = cp - 0x10000
          s += String.fromCharCode(0xd800 + (c2 >> 10), 0xdc00 + (c2 & 0x3ff))
          i += 3
        } else i += 1
      }
      return s
    }
    const absorver = (valor, saida) => {
      if (valor === null || valor === undefined) return
      if (typeof valor === 'string') {
        try {
          absorver(JSON.parse(valor), saida)
        } catch (_) {}
        return
      }
      if (!Array.isArray(valor)) {
        if (typeof valor === 'object' && (valor.text || valor.sender || valor.kind)) {
          saida.push(valor)
        }
        return
      }
      let bloco = []
      const despejar = () => {
        if (!bloco.length) return
        const copia = bloco
        bloco = []
        try {
          absorver(JSON.parse(decodificarBytesUtf8(copia)), saida)
        } catch (_) {}
      }
      for (let i = 0; i < valor.length; i++) {
        const item = valor[i]
        if (typeof item === 'number') {
          bloco.push(item)
          continue
        }
        despejar()
        if (item && typeof item === 'object' && !Array.isArray(item)) saida.push(item)
        else if (typeof item === 'string') {
          try {
            absorver(JSON.parse(item), saida)
          } catch (_) {}
        } else if (Array.isArray(item)) absorver(item, saida)
      }
      despejar()
    }
    const lerHist = (bruto) => {
      const saida = []
      try {
        absorver(bruto, saida)
      } catch (_) {}
      return saida.filter((m) => m && typeof m === 'object')
    }
    const assinoMsg = (m) =>
      [
        m.wamid || '',
        m.media_id || '',
        m.id || '',
        '' + (m.text || ''),
        '' + (m.sender || ''),
        '' + (m.timestamp || ''),
      ].join('|')

    // ---------- varre TODAS as conversas (paginação) -----------------------
    const todas = []
    let offset = 0
    while (true) {
      const lote = $app.findRecordsByFilter(
        'whatsapp_conversations',
        'id != ""',
        '-created',
        400,
        offset,
      )
      if (!lote || lote.length === 0) break
      for (let i = 0; i < lote.length; i++) todas.push(lote[i])
      if (lote.length < 400) break
      offset += 400
    }

    // ---------- agrupa por time + 8 últimos dígitos ------------------------
    const grupos = {}
    for (let i = 0; i < todas.length; i++) {
      const c = todas[i]
      const tel = soDigitos(c.getString('phone_number'))
      if (tel.length < 10) continue // só pares de telefone completo (12/13)
      const t = c.getString('team') || ''
      const k = t + '|' + chave8(tel)
      if (!grupos[k]) grupos[k] = []
      grupos[k].push(c)
    }

    const agora = new Date().toISOString()
    const reparos = []

    for (const k in grupos) {
      const grupo = grupos[k]
      if (grupo.length < 2) continue

      // Antiga = tem handoff_reason de absorção mas deleted_at vazio.
      const antigas = []
      const vivas = []
      for (let i = 0; i < grupo.length; i++) {
        const c = grupo[i]
        const deletada = (c.getString('deleted_at') || '').trim() !== ''
        const absorvida = (c.getString('handoff_reason') || '').indexOf('absorvida') !== -1
        if (deletada) continue
        if (absorvida) antigas.push(c)
        else vivas.push(c)
      }
      if (antigas.length === 0 || vivas.length === 0) continue

      // Canônica: a viva com a última atividade mais recente.
      const canonica = vivas.reduce((a, b) => {
        const ta =
          new Date(
            (a.getString('last_message_at') || a.getString('created') || '').replace(' ', 'T'),
          ).getTime() || 0
        const tb =
          new Date(
            (b.getString('last_message_at') || b.getString('created') || '').replace(' ', 'T'),
          ).getTime() || 0
        return tb > ta ? b : a
      })

      // ---------- união das bolhas ------------------------------------------
      let uniao = []
      const vistos = {}
      const incluir = (hist) => {
        const msgs = lerHist(hist)
        for (let i = 0; i < msgs.length; i++) {
          const m = msgs[i]
          const s = assinoMsg(m)
          if (s && vistos[s]) continue
          vistos[s] = true
          uniao.push(m)
        }
      }
      incluir(canonica.get('messages_history'))
      for (let a = 0; a < antigas.length; a++) incluir(antigas[a].get('messages_history'))

      // Dedup por texto+remetente+timestamp (wamid vazio nas antigas).
      const dedup = []
      for (let i = 0; i < uniao.length; i++) {
        const m = uniao[i]
        const dup = dedup.some(
          (x) =>
            '' + (x.text || '') === '' + (m.text || '') &&
            '' + (x.sender || '') === '' + (m.sender || '') &&
            '' + (x.timestamp || '') === '' + (m.timestamp || ''),
        )
        if (!dup) dedup.push(m)
      }
      // Ordem cronológica (timestamp ascendente; sem data vai para o fim).
      dedup.sort((a, b) => {
        const ta = new Date(('' + (a.timestamp || '')).replace(' ', 'T')).getTime() || 0
        const tb = new Date(('' + (b.timestamp || '')).replace(' ', 'T')).getTime() || 0
        return ta - tb
      })
      const uniaoFinal = dedup.length > 60 ? dedup.slice(dedup.length - 60) : dedup

      // ---------- atualiza a canônica ---------------------------------------
      const ultimaMsg = uniaoFinal[uniaoFinal.length - 1]
      const ultimaTs = ultimaMsg ? '' + (ultimaMsg.timestamp || '') : ''
      canonica.set('messages_history', JSON.stringify(uniaoFinal))
      canonica.set('message_count', uniaoFinal.length)
      if (ultimaTs) {
        const pbTs = ultimaTs.replace('T', ' ').substring(0, 19) + 'Z'
        canonica.set('last_message_at', pbTs)
        if (('' + (ultimaMsg.text || '')).trim()) {
          canonica.set('last_message', '' + (ultimaMsg.text || ''))
        }
        // Bolha entrante reabre a conversa (Run 21, regra 2).
        if (canonica.getString('status') === 'closed') {
          canonica.set('status', 'bot_active')
          canonica.set('handoff_reason', '')
        }
      }
      $app.save(canonica)

      // ---------- arquiva as antigas ----------------------------------------
      for (let a = 0; a < antigas.length; a++) {
        const antiga = antigas[a]
        antiga.set('deleted_at', agora)
        antiga.set('handoff_reason', 'Duplicata absorvida (reparo Run 21)')
        $app.save(antiga)
      }

      reparos.push({
        canonica_id: canonica.id,
        telefone: '+' + soDigitos(canonica.getString('phone_number')),
        bolhas_unidas: uniaoFinal.length,
        antigas_arquivadas: antigas.map((x) => x.id),
      })
      console.log(
        'reparo-r21: ' +
          reparos[reparos.length - 1].telefone +
          ' — ' +
          uniaoFinal.length +
          ' bolhas unidas em ' +
          canonica.id,
      )
    }

    return e.json(200, {
      ok: true,
      varridas: todas.length,
      grupos_reparados: reparos.length,
      reparos: reparos,
    })
  } catch (err) {
    console.log('reparo-r21 erro: ' + err.message)
    return e.json(500, { ok: false, erro: err.message })
  }
}
// NEUTRALIZADO (Run 21, fechamento): os routerAdd acima foram APAGADOS depois
// da execução única e da prova por db_query. Nenhuma rota fica exposta — a
// rota passou a devolver 404. A rotina permanece documentada acima como
// registro histórico do reparo; para rodar de novo, re-adicionar um routerAdd
// em nova run, com novo sufixo aleatório.
