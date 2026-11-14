// Coerência de desfecho e data de fechamento no negócio.
//
// DOIS DEFEITOS REAIS
//
// 1. `closed_at` NUNCA ERA LIMPO (item 6 do diagnóstico).
//    A tela gravava a data quando o negócio entrava numa etapa final e não
//    fazia nada ao sair. Negócio reaberto continuava com data de fechamento
//    no passado — e relatório que filtra "fechados no mês" contava negócio
//    vivo como fechado.
//
// 2. NÃO HAVIA DESFECHO (item 5).
//    "Ganho" e "perdido" só existiam como nome de etapa. Este hook olha a
//    etapa de destino, lê o `outcome` dela (`won`/`lost`) e grava o desfecho
//    no negócio — mantendo os dois em sincronia sem depender da tela.
//
// ONDE ESTE HOOK AGE: na criação e na atualização do negócio, no servidor.
// Regra que vive só na interface não é regra — qualquer chamada direta à API
// passaria por cima. Aqui não passa.

onRecordAfterCreateRequest((e) => {
  try {
    const deal = e.record
    const stageId = deal.getString('stage')
    if (!stageId) return e.next()

    let etapaOut = ''
    let fechada = false
    try {
      const st = $app.findRecordById('pipeline_stages', stageId)
      etapaOut = st.getString('outcome')
      fechada = st.getBool('is_closed')
    } catch (_) {}

    let mudou = false

    // Desfecho a partir da etapa declarada.
    if (etapaOut === 'won' && deal.getString('outcome') !== 'ganho') {
      deal.set('outcome', 'ganho')
      mudou = true
    } else if (etapaOut === 'lost' && deal.getString('outcome') !== 'perdido') {
      deal.set('outcome', 'perdido')
      mudou = true
    } else if (!etapaOut && !deal.getString('outcome')) {
      deal.set('outcome', 'em_andamento')
      mudou = true
    }

    // Data de fechamento acompanha a etapa final.
    if (fechada && !deal.getString('closed_at')) {
      deal.set('closed_at', new Date().toISOString().replace('T', ' ').substring(0, 19) + 'Z')
      mudou = true
    }

    if (mudou) $app.save(deal)
  } catch (err) {
    console.log('outcome(create): ' + err.message)
  }
  return e.next()
})

onRecordAfterUpdateRequest((e) => {
  try {
    const deal = e.record
    const stageId = deal.getString('stage')
    if (!stageId) return e.next()

    let etapaOut = ''
    let fechada = false
    try {
      const st = $app.findRecordById('pipeline_stages', stageId)
      etapaOut = st.getString('outcome')
      fechada = st.getBool('is_closed')
    } catch (_) {}

    let mudou = false

    if (etapaOut === 'won') {
      if (deal.getString('outcome') !== 'ganho') {
        deal.set('outcome', 'ganho')
        mudou = true
      }
      if (!deal.getString('closed_at')) {
        deal.set('closed_at', new Date().toISOString().replace('T', ' ').substring(0, 19) + 'Z')
        mudou = true
      }
    } else if (etapaOut === 'lost') {
      if (deal.getString('outcome') !== 'perdido') {
        deal.set('outcome', 'perdido')
        mudou = true
      }
      if (!deal.getString('closed_at')) {
        deal.set('closed_at', new Date().toISOString().replace('T', ' ').substring(0, 19) + 'Z')
        mudou = true
      }
    } else {
      // Etapa em andamento: o negócio está VIVO.
      //
      // Aqui está a correção do item 6. Antes a data ficava para sempre e o
      // negócio reaberto continuava contando como fechado nos relatórios.
      if (deal.getString('outcome') === 'ganho' || deal.getString('outcome') === 'perdido') {
        deal.set('outcome', 'em_andamento')
        mudou = true
      }
      if (deal.getString('closed_at')) {
        deal.set('closed_at', '')
        mudou = true
      }
    }

    if (mudou) $app.save(deal)
  } catch (err) {
    console.log('outcome(update): ' + err.message)
  }
  return e.next()
})
