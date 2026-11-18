// LIMPEZA DE LEADS DE TESTE — dry_run por padrão.
//
// POR QUE EXISTE
// --------------
// Os testes do bot (17/11/2026 e anteriores) deixaram dezenas de negócios
// "Família [TESTE]", "[TESTE] Família Bercario" e os telefones semente das
// migrations (final 0001/0002/0003/0099) empilhados no funil. Eles aparecem
// como leads no painel e sujam qualquer contagem.
//
// REGRA DE SEGURANÇA
// ------------------
// 1. Só entra o que casar com marca explícita de teste:
//    - título começa/contém [TESTE] ou [DEMO]
//    - notas contêm [TESTE] ou [DEMO] ou "TESTE AUTOMATIZADO"
//    - telefone é semente das migrations
//    NUNCA por heurística fraca (nome parecido, telefone curto).
// 2. `dry_run: true` (padrão) só LISTA. Nada é apagado.
// 3. `dry_run: false` apaga e devolve o que apagou, para conferência.
// 4. Só toca no time da escola (3oa9s5vp8qv4wsu).
//
// O QUE APAGA JUNTO
// -----------------
// Atividade e conversa ligadas ao negócio de teste. Sem isso o banco recusa
// o delete da relação ou deixa conversa órfã na Central de Conversas.

routerAdd('POST', '/backend/v1/whatsapp/limpar-testes', (e) => {
  try {
    const teamId = '3oa9s5vp8qv4wsu'
    const body = e.requestInfo().body || {}
    const apagar = body.dry_run === false

    const ehSemente = (fone) => /0001$|0002$|0003$|0099$/.test(fone)

    const criterioDe = (d) => {
      const titulo = (d.getString('title') || '').toUpperCase()
      const notas = (d.getString('notes') || '').toUpperCase()
      const fone = (d.getString('contact_phone') || '').replace(/\D/g, '')
      if (titulo.indexOf('[TESTE]') !== -1) return 'titulo_teste'
      if (titulo.indexOf('[DEMO]') !== -1) return 'titulo_demo'
      if (titulo.indexOf('TESTE') === 0) return 'titulo_teste'
      if (notas.indexOf('[TESTE]') !== -1) return 'nota_teste'
      if (notas.indexOf('[DEMO]') !== -1) return 'nota_demo'
      if (notas.indexOf('TESTE AUTOMATIZADO') !== -1) return 'teste_automatizado'
      if (ehSemente(fone)) return 'telefone_semente'
      return ''
    }

    const lista = []
    const porCriterio = {}
    let deals = []
    try {
      deals = $app.findRecordsByFilter('deals', 'team = {:t}', '-created', 5000, 0, { t: teamId })
    } catch (errL) {
      return e.json(200, { ok: false, erro: 'listar deals: ' + errL.message })
    }

    for (let i = 0; i < deals.length; i++) {
      const d = deals[i]
      const c = criterioDe(d)
      if (!c) continue
      if (!porCriterio[c]) porCriterio[c] = 0
      porCriterio[c]++
      const fone = (d.getString('contact_phone') || '').replace(/\D/g, '')
      lista.push({
        id: d.id,
        titulo: (d.getString('title') || '').slice(0, 40),
        // Telefone mascarado: este endpoint é público de leitura.
        telefone: '****' + fone.slice(-4),
        criterio: c,
        criado: d.getString('created').substring(0, 10),
      })
    }

    // Conversas de teste (telefones semente) e conversas presas a deal de teste
    const convs = []
    try {
      const cs = $app.findRecordsByFilter(
        'whatsapp_conversations',
        'team = {:t}',
        '-created',
        3000,
        0,
        { t: teamId },
      )
      const idsDeal = {}
      for (let i = 0; i < lista.length; i++) idsDeal[lista[i].id] = true
      for (let i = 0; i < cs.length; i++) {
        const c = cs[i]
        const fone = (c.getString('phone_number') || '').replace(/\D/g, '')
        const dealId = c.getString('deal')
        if (ehSemente(fone) || (dealId && idsDeal[dealId])) {
          // Quantas mensagens REAIS da família existem nesta conversa.
          //
          // Serve de trava: conversa que tem troca de verdade com uma pessoa
          // NÃO é lixo de teste, mesmo que o negócio esteja marcado [TESTE].
          // Se aparecer `mensagens_familia > 0`, ela sai da lista de exclusão
          // e é reportada à parte para decisão humana.
          let mensagensFamilia = 0
          let historico = []
          // O campo json chega como BYTES. Ler com `: rawH` devolve lista de
          // números e a contagem sai ZERO em toda conversa — foi o que me fez
          // ver "nenhuma conversa com mensagem real" na simulação. Decodificar
          // os bytes é obrigatório antes de decidir o que apagar.
          try {
            const rawH = c.get('messages_history')
            if (rawH) {
              if (typeof rawH === 'string') historico = JSON.parse(rawH)
              else if (Array.isArray(rawH) && rawH.length && typeof rawH[0] === 'number') {
                let txt = ''
                const by = rawH
                for (let bi = 0; bi < by.length; bi++) {
                  const b = by[bi]
                  if (b < 0x80) txt += String.fromCharCode(b)
                  else if (b >= 0xc0 && b < 0xe0 && bi + 1 < by.length) {
                    txt += String.fromCharCode(((b & 0x1f) << 6) | (by[bi + 1] & 0x3f))
                    bi += 1
                  } else if (b >= 0xe0 && b < 0xf0 && bi + 2 < by.length) {
                    txt += String.fromCharCode(
                      ((b & 0x0f) << 12) | ((by[bi + 1] & 0x3f) << 6) | (by[bi + 2] & 0x3f),
                    )
                    bi += 2
                  } else if (b >= 0xf0 && bi + 3 < by.length) {
                    const cp =
                      ((b & 0x07) << 18) |
                      ((by[bi + 1] & 0x3f) << 12) |
                      ((by[bi + 2] & 0x3f) << 6) |
                      (by[bi + 3] & 0x3f)
                    const c2 = cp - 0x10000
                    txt += String.fromCharCode(0xd800 + (c2 >> 10), 0xdc00 + (c2 & 0x3ff))
                    bi += 3
                  } else bi += 1
                }
                historico = JSON.parse(txt)
              } else historico = rawH
            }
          } catch (_) {}
          if (!Array.isArray(historico)) historico = []
          for (let h = 0; h < historico.length; h++) {
            const m = historico[h]
            if (m && typeof m === 'object' && m.sender === 'family' && ('' + (m.text || '')).trim())
              mensagensFamilia++
          }
          convs.push({
            id: c.id,
            telefone: '****' + fone.slice(-4),
            nome: (c.getString('family_name') || '').slice(0, 24),
            motivo: ehSemente(fone) ? 'telefone_semente' : 'ligada_a_deal_de_teste',
            mensagens_familia: mensagensFamilia,
            total_mensagens: historico.length,
          })
        }
      }
    } catch (errC) {
      console.log('limpar-testes: listar conversas: ' + errC.message)
    }

    if (!apagar) {
      return e.json(200, {
        ok: true,
        modo: 'simulacao — nada foi apagado',
        deals_de_teste: lista.length,
        por_criterio: porCriterio,
        conversas_de_teste: convs.length,
        lista_deals: lista,
        lista_conversas: convs,
      })
    }

    // ------------------------------------------------------------- apagar
    const apagados = { atividades: 0, conversas: 0, deals: 0, falhas: [], preservadas: [] }

    // 1. Conversas
    //
    // TRAVA: só apaga conversa SEM mensagem real de família. Uma conversa de
    // teste que recebeu mensagem de uma pessoa de verdade (aconteceu: número
    // semente reaproveitado, ou o próprio Alfredo testando do celular) NÃO é
    // lixo — preservamos e reportamos para decisão dele.
    const forcar = body.incluir_com_mensagem === true
    for (let i = 0; i < convs.length; i++) {
      const cv = convs[i]
      if (cv.mensagens_familia > 0 && !forcar) {
        apagados.preservadas.push({
          id: cv.id,
          telefone: cv.telefone,
          nome: cv.nome,
          motivo: 'tem mensagem real de familia',
          mensagens_familia: cv.mensagens_familia,
        })
        continue
      }
      try {
        $app.delete($app.findRecordById('whatsapp_conversations', cv.id))
        apagados.conversas++
      } catch (err) {
        apagados.falhas.push('conversa ' + cv.id + ': ' + err.message)
      }
    }

    // 2. Atividades e notificações ligadas ao negócio de teste
    for (let i = 0; i < lista.length; i++) {
      try {
        const acts = $app.findRecordsByFilter('activities', 'deal = {:d}', '', 200, 0, {
          d: lista[i].id,
        })
        for (let a = 0; a < acts.length; a++) {
          try {
            $app.delete(acts[a])
            apagados.atividades++
          } catch (errA) {
            apagados.falhas.push('atividade ' + acts[a].id + ': ' + errA.message)
          }
        }
      } catch (_) {}
    }

    // 3. Negócios
    for (let i = 0; i < lista.length; i++) {
      try {
        $app.delete($app.findRecordById('deals', lista[i].id))
        apagados.deals++
      } catch (errD) {
        apagados.falhas.push('deal ' + lista[i].id + ': ' + errD.message)
      }
    }

    console.log(
      'limpar-testes: ' +
        apagados.deals +
        ' deal(s), ' +
        apagados.conversas +
        ' conversa(s), ' +
        apagados.atividades +
        ' atividade(s), ' +
        apagados.falhas.length +
        ' falha(s)',
    )

    return e.json(200, {
      ok: true,
      modo: 'executado',
      apagados: apagados,
      lista_apagada: lista,
    })
  } catch (err) {
    return e.json(200, { ok: false, erro: err.message })
  }
})
