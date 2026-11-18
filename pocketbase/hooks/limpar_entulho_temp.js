// LIMPEZA — temporária, será neutralizada.
//
// Medido em 18/11/2026: 20.000 notificações (o teto da consulta), sendo
// **19.866 de "Follow-up automático"**, criadas de hora em hora pelo cron para
// todo negócio parado, sem deduplicação. Nada está marcado como lido — o sino
// nunca foi usado, então tudo isso é entulho que pesa em cada abertura de tela.
//
// O QUE É PRESERVADO:
//   • qualquer notificação que NÃO seja "Follow-up automático" (lead novo,
//     pré-matrícula, visita agendada, "WhatsApp precisa de você"…);
//   • o aviso mais recente de follow-up de cada negócio.
//
// O QUE SAI: os avisos repetidos de follow-up do MESMO negócio, mantendo o
// mais novo. Nenhum dado de família, negócio ou conversa é tocado.
//
// Envie {"executar": true} para apagar; sem isso, só relata.

routerAdd('POST', '/backend/v1/public/limpar-entulho-k7v2', (e) => {
  const body = e.requestInfo().body || {}
  const executar = body.executar === true
  const out = { executar: executar, por_titulo: {}, remover: 0, preservar: 0, apagadas: 0 }

  let todas = []
  try {
    todas = $app.findRecordsByFilter('notifications', '', '-created', 40000, 0)
  } catch (err) {
    return e.json(200, { falhou: err.message })
  }
  out.total_inicial = todas.length

  // Agrupa: para "Follow-up automático", guarda a MAIS RECENTE por (usuário+link).
  const vistos = {}
  const apagar = []
  for (let i = 0; i < todas.length; i++) {
    const r = todas[i]
    const titulo = r.getString('title') || ''
    out.por_titulo[titulo] = (out.por_titulo[titulo] || 0) + 1

    if (titulo !== 'Follow-up automático') {
      out.preservar += 1
      continue
    }
    // `-created` na consulta → o primeiro que aparece é o mais novo.
    const chave = r.getString('user') + '|' + r.getString('link')
    if (vistos[chave]) {
      apagar.push(r)
      out.remover += 1
    } else {
      vistos[chave] = true
      out.preservar += 1
    }
  }

  if (!executar) {
    out.aviso =
      'Nada apagado. Envie {"executar": true} para remover os avisos repetidos de follow-up.'
    return e.json(200, out)
  }

  for (let i = 0; i < apagar.length; i++) {
    try {
      $app.delete(apagar[i])
      out.apagadas += 1
    } catch (errDel) {
      out.erro = errDel.message
      break
    }
  }

  try {
    out.restantes = $app.findRecordsByFilter('notifications', '', '-created', 40000, 0).length
  } catch (_) {}

  return e.json(200, out)
})
