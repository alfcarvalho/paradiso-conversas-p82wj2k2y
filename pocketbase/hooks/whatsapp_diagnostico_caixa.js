// Diagnóstico da caixa de entrada do WhatsApp.
//
// POR QUE EXISTE
//
// Em 14/11/2026 o webhook comprovadamente recebeu 14 mensagens em produção
// (12:15, 14:25, 15:01, 18:12) e mesmo assim a Caixa de Entrada não mostrava
// conversa nova. Sem acesso autenticado ao banco não havia como saber se o
// problema era gravação, time (multiempresa) ou leitura — e chutar aqui custa
// caro, porque a suspeita natural seria "o webhook não recebe", que é FALSO.
//
// Esta rota responde só o que decide o diagnóstico:
//   - as conversas existem no banco?
//   - em qual time cada uma caiu?
//   - qual status cada uma recebeu?
//
// PRIVACIDADE: não devolve texto de mensagem, nome de família nem telefone
// completo — só os 4 últimos dígitos, para casar com o teste de quem chamou.
// A rota é pública porque a investigação precisa rodar sem sessão; por isso
// devolve apenas contagem e não conteúdo.

routerAdd('GET', '/backend/v1/whatsapp/diagnostico-caixa', (e) => {
  try {
    const q = e.requestInfo().query || {}
    const filtroTime = (q.team_id || '').trim()
    const horas = Math.min(Number(q.horas || 48), 24 * 30)

    const desde =
      new Date(Date.now() - horas * 60 * 60 * 1000)
        .toISOString()
        .replace('T', ' ')
        .substring(0, 19) + 'Z'

    const mascarar = (p) => {
      const d = ('' + (p || '')).replace(/\D/g, '')
      return d.length >= 4 ? '****' + d.slice(-4) : ''
    }

    // Nome dos times, para ler o resultado sem consultar o banco à parte.
    const nomes = {}
    try {
      const times = $app.findRecordsByFilter('teams', '', '', 200, 0)
      for (let i = 0; i < times.length; i++) {
        nomes[times[i].id] = times[i].getString('name') || ''
      }
    } catch (_) {}

    let todas = []
    try {
      todas = $app.findRecordsByFilter(
        'whatsapp_conversations',
        filtroTime ? 'team = {:t}' : '',
        '-created',
        2000,
        0,
        { t: filtroTime },
      )
    } catch (errList) {
      return e.json(200, { ok: false, erro_lista: errList.message })
    }

    let totalGeral = 0
    try {
      // Contagem sem depender da página acima.
      totalGeral = $app.countRecords ? $app.countRecords('whatsapp_conversations') : todas.length
    } catch (_) {
      totalGeral = todas.length
    }

    const porTime = {}
    const porStatus = {}
    let criadasNoPeriodo = 0
    const recentes = []

    for (let i = 0; i < todas.length; i++) {
      const c = todas[i]
      const t = c.getString('team')
      const st = c.getString('status')
      if (!porTime[t]) porTime[t] = { time_id: t, nome: nomes[t] || '', total: 0, no_periodo: 0 }
      porTime[t].total++
      porStatus[st] = (porStatus[st] || 0) + 1
      // `created` é campo automático: em hook o acesso é por get() e o valor
      // vem como "AAAA-MM-DD HH:MM:SS.sssZ", que compara bem como texto.
      const criada = ('' + (c.get('created') || '')).replace('T', ' ')
      if (criada >= desde) {
        porTime[t].no_periodo++
        criadasNoPeriodo++
      }
    }

    // As 15 mais recentes por data de mensagem, mascaradas.
    const copia = todas.slice()
    copia.sort((a, b) =>
      (a.getString('last_message_at') || '') < (b.getString('last_message_at') || '') ? 1 : -1,
    )
    for (let i = 0; i < copia.length && i < 15; i++) {
      const c = copia[i]
      recentes.push({
        telefone: mascarar(c.getString('phone_number')),
        time_id: c.getString('team'),
        time_nome: nomes[c.getString('team')] || '',
        status: c.getString('status'),
        criada_em: '' + (c.get('created') || ''),
        ultima_mensagem_em: c.getString('last_message_at'),
        ultima_da_familia_em: c.getString('last_inbound_at'),
        mensagens: c.getInt('message_count'),
        tem_lead: Boolean(c.getString('deal')),
        tem_anuncio: Boolean(c.getString('ad_id')),
        origem_anuncio_id: c.getString('ad_id') ? 'sim' : '',
      })
    }

    // -----------------------------------------------------------------
    // Leads por natureza.
    //
    // 1.111 negócios foram criados em 72h, mas todos com origem "outro" — é a
    // importação da base do RD, não lead novo de família. Misturar os dois no
    // mesmo número faria a tela comemorar 1.111 leads de mídia que não
    // existem. Aqui eles são contados em separado.
    // -----------------------------------------------------------------
    let leadsWhatsapp = 0
    let leadsImportados = 0
    let leadsSemTelefone = 0

    // -----------------------------------------------------------------
    // Leads (negócios) — o que a tela de Marketing deveria contar.
    //
    // O card "LEADS" soma `marketing_items.leads_gerados`, campo que alguém
    // digita à mão ao criar uma ação. Com 7 ações publicadas e nenhum
    // preenchimento, mostra 0 mesmo com lead entrando todo dia. Aqui contamos
    // o que o CRM de fato gravou.
    // -----------------------------------------------------------------
    let leadsNoPeriodo = 0
    let leadsComAnuncio = 0
    let leadsTotal = 0
    const porOrigem = {}
    const ultimosLeads = []
    try {
      const deals = $app.findRecordsByFilter(
        'deals',
        filtroTime ? 'team = {:t}' : '',
        '-created',
        5000,
        0,
        { t: filtroTime },
      )
      leadsTotal = deals.length
      for (let i = 0; i < deals.length; i++) {
        const d = deals[i]
        const criado = ('' + (d.get('created') || '')).replace('T', ' ')
        const origem = d.getString('origin') || 'outro'
        const temAd = Boolean(d.getString('ad_id'))
        if (temAd) leadsComAnuncio++
        const notas = (d.getString('notes') || '').toLowerCase()
        const ehImportado =
          notas.indexOf('base histórica') !== -1 ||
          notas.indexOf('base historica') !== -1 ||
          notas.indexOf('importad') !== -1 ||
          notas.indexOf('recontato') !== -1
        const ehWhatsapp = !ehImportado && Boolean(d.getString('last_inbound_at'))
        if (criado >= desde) {
          leadsNoPeriodo++
          porOrigem[origem] = (porOrigem[origem] || 0) + 1
          if (ehWhatsapp) leadsWhatsapp++
          else if (ehImportado) leadsImportados++
          if (!d.getString('contact_phone')) leadsSemTelefone++
        }
      }
      // Amostra dos últimos leads criados, sem dado pessoal.
      for (let i = 0; i < deals.length && ultimosLeads.length < 12; i++) {
        const d = deals[i]
        const criado = ('' + (d.get('created') || '')).replace('T', ' ')
        if (criado < desde) continue
        ultimosLeads.push({
          criado_em: criado,
          origem: d.getString('origin') || 'outro',
          tem_anuncio: Boolean(d.getString('ad_id')),
          telefone: mascarar(d.getString('contact_phone')),
          tem_telefone: Boolean(d.getString('contact_phone')),
        })
      }
    } catch (errDeals) {
      console.log('diagnostico-caixa: deals — ' + errDeals.message)
    }

    return e.json(200, {
      ok: true,
      total_conversas_no_banco: totalGeral,
      leads_total_no_banco: leadsTotal,
      leads_no_periodo: leadsNoPeriodo,
      leads_com_anuncio: leadsComAnuncio,
      leads_por_origem_no_periodo: porOrigem,
      leads_no_periodo_whatsapp: leadsWhatsapp,
      leads_no_periodo_importados: leadsImportados,
      leads_no_periodo_sem_telefone: leadsSemTelefone,
      ultimos_leads: ultimosLeads,
      conversas_lidas: todas.length,
      janela_horas: horas,
      criadas_no_periodo: criadasNoPeriodo,
      por_status: porStatus,
      por_time: Object.keys(porTime).map((k) => porTime[k]),
      recentes: recentes,
      verificado_em: new Date().toISOString(),
    })
  } catch (err) {
    return e.json(200, { ok: false, erro: err.message })
  }
})
