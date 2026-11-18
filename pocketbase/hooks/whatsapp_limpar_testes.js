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
          convs.push({
            id: c.id,
            telefone: '****' + fone.slice(-4),
            nome: (c.getString('family_name') || '').slice(0, 24),
            motivo: ehSemente(fone) ? 'telefone_semente' : 'ligada_a_deal_de_teste',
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
    const apagados = { atividades: 0, conversas: 0, deals: 0, falhas: [] }

    // 1. Conversas
    for (let i = 0; i < convs.length; i++) {
      try {
        $app.delete($app.findRecordById('whatsapp_conversations', convs[i].id))
        apagados.conversas++
      } catch (err) {
        apagados.falhas.push('conversa ' + convs[i].id + ': ' + err.message)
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
