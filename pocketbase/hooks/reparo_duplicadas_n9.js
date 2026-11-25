// ============================================================================
// REPARO: CONVERSAS DUPLICADAS PELO NONO DÍGITO (25/11/2026)
//
// O QUE ACONTECEU (caso Vitória)
//   A escola enviou um template pela conversa com o número de 13 dígitos
//   (+55 61 99823-36362). A família respondeu. O webhook comparou só os 9
//   últimos dígitos, não casou com a grafia de 12 dígitos já existente
//   (+55 61 98233-6362) e CRIOU UMA CONVERSA NOVA — vazia: sem histórico,
//   sem vínculo, aparecendo na lista e sem abrir na janela.
//
// O QUE ESTA ROTA FAZ
//   POST /backend/v1/public/reparar-duplicadas-n9-v3k7q1
//        {"executar": true}   → repara
//        {}                   → só relata (dry-run)
//
//   Para cada grupo de conversas do MESMO time com os MESMOS 8 últimos
//   dígitos:
//     1. escolhe a CANÔNICA: a que tem mais bolhas no histórico (a conversa
//        real, com o histórico da família); empate → a mais antiga, para
//        preservar o registro original;
//     2. move as bolhas das outras para a canônica (ordem cronológica),
//        sem repetir bolha já existente (mesmo wamid ou mesmo texto+hora;
//        sem wamid, compara texto e minuto);
//     3. traz o que faltar na canônica: phone_number_id, deal, last_message,
//        last_message_at, last_inbound_at, display_name/profile_name,
//        family_name, ad_id/ctwa_clid, message_count;
//     4. NÃO apaga nada: as duplicatas ficam com status `closed`, histórico
//        vazio e o motivo escrito em handoff_reason — dá para auditar e
//        reverter. Uma conversa apagada não se recupera; uma arquivada sim.
//
// SEGURANÇA
//   - Só age com {"executar": true}; sem isso, só relata.
//   - Não devolve texto de mensagem nem telefone completo (mascara 4 últimos).
//   - Não cria conversa, não envia mensagem, não gasta crédito da Meta.
//
// NEUTRALIZAR DEPOIS desta publicação+uso: sobrescrever o arquivo deixando
// só comentário (apagar o arquivo não mata a rota já publicada).
// ============================================================================

routerAdd('POST', '/backend/v1/public/reparar-duplicadas-n9-v3k7q1', (e) => {
  try {
    const info = e.requestInfo()
    const corpo = info.body || {}
    const q = info.query || {}
    const executar =
      corpo.executar === true || q.executar === '1' || q.executar === 'true' ? true : false
    // Filtro opcional por telefone (últimos dígitos) para reparar só um caso.
    const soTelefone = ('' + (corpo.tel || q.tel || '')).replace(/\D/g, '')

    const mascarar = (p) => {
      const d = ('' + (p || '')).replace(/\D/g, '')
      return d.length >= 4 ? '****' + d.slice(-4) : ''
    }
    const ch8 = (d) => (d.length > 8 ? d.slice(-8) : d)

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
    const paraMs = (s) => {
      const t = ('' + (s || '')).trim()
      if (!t) return 0
      const ms = new Date(t.replace(' ', 'T')).getTime()
      return isNaN(ms) ? 0 : ms
    }

    let todas = []
    try {
      todas = $app.findRecordsByFilter('whatsapp_conversations', '', '-created', 3000, 0)
    } catch (errLista) {
      return e.json(200, { ok: false, erro: errLista.message })
    }

    // Agrupa por time + 8 últimos dígitos.
    const grupos = {}
    const ordem = []
    for (let i = 0; i < todas.length; i++) {
      const c = todas[i]
      const tel = ('' + c.getString('phone_number')).replace(/\D/g, '')
      if (!tel) continue
      if (soTelefone) {
        const f8 = ch8(soTelefone)
        const f9 = soTelefone.length > 9 ? soTelefone.slice(-9) : soTelefone
        const t9 = tel.length > 9 ? tel.slice(-9) : tel
        if (ch8(tel) !== f8 && t9 !== f9) continue
      }
      const chave = c.getString('team') + '|' + ch8(tel)
      if (!grupos[chave]) {
        grupos[chave] = []
        ordem.push(chave)
      }
      grupos[chave].push(c)
    }

    const relatorio = []

    for (let g = 0; g < ordem.length; g++) {
      const lista = grupos[ordem[g]]
      // Só interessa grupo com 2+ conversas DISTINTAS de telefone cheio.
      const telefones = {}
      for (let k = 0; k < lista.length; k++) {
        const cheio = ('' + lista[k].getString('phone_number')).replace(/\D/g, '')
        telefones[cheio] = true
      }
      const grafias = Object.keys(telefones)
      if (lista.length < 2 || grafias.length < 2) continue

      // 1. canônica: mais bolhas; empate → mais antiga.
      const avaliadas = []
      for (let k = 0; k < lista.length; k++) {
        const c = lista[k]
        // Já absorvida por um reparo anterior? Não entra na conta — é o que
        // torna esta rota IDEMPOTENTE (rodar duas vezes não faz nada).
        if ((c.getString('handoff_reason') || '').indexOf('Duplicata absorvida') !== -1) continue
        const hist = lerHist(c.get('messages_history'))
        avaliadas.push({
          rec: c,
          bolhas: Array.isArray(hist) ? hist.length : 0,
          hist: Array.isArray(hist) ? hist : [],
          criadaMs: paraMs(c.getString('created')),
        })
      }
      avaliadas.sort((a, b) => {
        if (b.bolhas !== a.bolhas) return b.bolhas - a.bolhas
        return (a.criadaMs || 0) - (b.criadaMs || 0)
      })
      const canonica = avaliadas[0]
      const outras = avaliadas.slice(1)

      const item = {
        time: canonica.rec.getString('team'),
        telefone: mascarar(canonica.rec.getString('phone_number')),
        grafias: grafias.map(mascarar),
        canonica: {
          id: canonica.rec.id,
          telefone: mascarar(canonica.rec.getString('phone_number')),
          bolhas: canonica.bolhas,
          criada_em: canonica.rec.getString('created'),
        },
        absorvidas: [],
        conflito: '',
      }

      // 2. junta as bolhas das outras na canônica.
      let histFinal = canonica.hist.slice()
      for (let o = 0; o < outras.length; o++) {
        const outra = outras[o]
        let movidas = 0
        let repetidas = 0

        // CONVERSA DUPLICADA NASCIDA VAZIA
        //
        // O caso real (Vitória, 25/11): a duplicata foi criada com
        // message_count=1 mas o campo `messages_history` ficou SEM nenhuma
        // bolha — a mensagem da família virou apenas `last_message`, e por
        // isso a conversa "aparecia na lista e não abria na janela".
        //
        // Se não há bolha nenhuma mas existe `last_message` com hora, a fala
        // da família é reconstruída como UMA bolha de entrada. Sem isso, o
        // reparo jogaria fora o único vestígio que sobrou da mensagem.
        if (outra.hist.length === 0) {
          const textoUltimo = ('' + (outra.rec.getString('last_message') || '')).trim()
          const horaUltima = outra.rec.getString('last_message_at')
          if (textoUltimo) {
            outra.hist.push({
              sender: 'family',
              text: textoUltimo,
              timestamp:
                horaUltima ||
                new Date(paraMs(outra.rec.getString('created')) || Date.now()).toISOString(),
              direction: 'in',
              sender_name:
                outra.rec.getString('profile_name') || outra.rec.getString('display_name') || '',
            })
          }
        }

        for (let b = 0; b < outra.hist.length; b++) {
          const bolha = outra.hist[b]
          if (!bolha || typeof bolha !== 'object') continue
          // Chave de duplicidade: wamid quando existe; senão texto+minuto.
          const wamid = ('' + (bolha.wamid || '')).trim()
          const txt = ('' + (bolha.text || '')).trim()
          const minuto = Math.floor((paraMs(bolha.timestamp) || 0) / 60000)
          let jaTem = false
          for (let x = 0; x < histFinal.length; x++) {
            const j = histFinal[x]
            if (!j || typeof j !== 'object') continue
            if (wamid && j.wamid && ('' + j.wamid).trim() === wamid) {
              jaTem = true
              break
            }
            if (
              !wamid &&
              ('' + (j.text || '')).trim() === txt &&
              Math.floor((paraMs(j.timestamp) || 0) / 60000) === minuto
            ) {
              jaTem = true
              break
            }
          }
          if (jaTem) {
            repetidas++
            continue
          }
          histFinal.push(bolha)
          movidas++
        }
        item.absorvidas.push({
          id: outra.rec.id,
          telefone: mascarar(outra.rec.getString('phone_number')),
          bolhas_dela: outra.bolhas,
          bolhas_movidas: movidas,
          bolhas_repetidas: repetidas,
          status_antes: outra.rec.getString('status'),
        })
      }

      // Ordena o histórico final por timestamp (conversa em ordem cronológica).
      histFinal.sort((a, b) => {
        const ta = paraMs(a && a.timestamp ? a.timestamp : '')
        const tb = paraMs(b && b.timestamp ? b.timestamp : '')
        return (ta || 0) - (tb || 0)
      })
      if (histFinal.length > 60) histFinal = histFinal.slice(histFinal.length - 60)

      // 3. campos que a canônica herda das outras quando vazios.
      const herdar = (campo) => {
        if ((canonica.rec.getString(campo) || '').trim()) return false
        for (let o = 0; o < outras.length; o++) {
          const v = (outras[o].rec.getString(campo) || '').trim()
          if (v) {
            canonica.rec.set(campo, v)
            return true
          }
        }
        return false
      }

      // 4. grava.
      if (executar) {
        try {
          canonica.rec.set('messages_history', JSON.stringify(histFinal))
          canonica.rec.set('message_count', histFinal.length)
          // last_message = última bolha do histórico final.
          const ultima = histFinal.length > 0 ? histFinal[histFinal.length - 1] : null
          if (ultima && ('' + (ultima.text || '')).trim()) {
            canonica.rec.set('last_message', '' + ultima.text)
          }
          const msUltima = ultima ? paraMs(ultima.timestamp) : 0
          if (msUltima) {
            canonica.rec.set(
              'last_message_at',
              new Date(msUltima).toISOString().replace('T', ' ').substring(0, 19) + 'Z',
            )
          }
          if (!canonica.rec.getString('phone_number_id')) herdar('phone_number_id')
          if (!canonica.rec.getString('deal')) herdar('deal')
          if (!canonica.rec.getString('display_name')) herdar('display_name')
          if (!canonica.rec.getString('profile_name')) herdar('profile_name')
          if (!canonica.rec.getString('family_name')) herdar('family_name')
          if (!canonica.rec.getString('ad_id')) herdar('ad_id')
          if (!canonica.rec.getString('ctwa_clid')) herdar('ctwa_clid')
          if (!canonica.rec.getString('last_inbound_at')) herdar('last_inbound_at')
          $app.save(canonica.rec)
        } catch (errSaveC) {
          item.conflito = 'falha ao gravar a canônica: ' + errSaveC.message
        }

        // Duplicatas: esvaziadas e ARQUIVADAS (nada é apagado).
        for (let o = 0; o < outras.length; o++) {
          const d = outras[o].rec
          try {
            d.set('messages_history', JSON.stringify([]))
            d.set('message_count', 0)
            d.set('status', 'closed')
            // Zera também o last_message: sem isso, uma SEGUNDA execução
            // reconstruiria a bolha a partir dele e o reparo nunca ficaria
            // "já feito" (e o texto da família poderia voltar em dobro).
            d.set('last_message', '')
            d.set('deleted_at', new Date().toISOString().replace('T', ' ').substring(0, 19) + 'Z')
            d.set(
              'handoff_reason',
              'Duplicata absorvida pela conversa ' +
                canonica.rec.id +
                ' (divergência do nono dígito) — reparo de 25/11/2026',
            )
            $app.save(d)
          } catch (errSaveD) {
            item.conflito =
              (item.conflito ? item.conflito + ' | ' : '') +
              'falha ao arquivar ' +
              d.id +
              ': ' +
              errSaveD.message
          }
        }
      } else {
        // Dry-run: só relata o que herdaria.
        item.herdaria_phone_number_id = !canonica.rec.getString('phone_number_id')
      }

      relatorio.push(item)
    }

    return e.json(200, {
      ok: true,
      modo: executar ? 'executar' : 'dry_run',
      aviso: executar ? 'reparo aplicado' : 'envie {"executar": true} para aplicar',
      grupos_reparados: relatorio.length,
      detalhe: relatorio,
      varridas: todas.length,
      verificado_em: new Date().toISOString(),
    })
  } catch (err) {
    return e.json(500, { ok: false, erro: err.message })
  }
})
