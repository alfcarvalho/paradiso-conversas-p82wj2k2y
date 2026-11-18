// MANUTENÇÃO — temporária, será neutralizada.
//
// O sino de notificações acumulou mais de 11 mil registros para um único
// usuário (o log mostrava paginação até page=11, de 1000 em 1000). Nada disso
// é lido: o sino mostra as 30 mais recentes. O peso estava em toda abertura de
// tela e em cada ciclo de 30 segundos.
//
// Esta rota:
//   1) conta quantas notificações existem por usuário;
//   2) apaga as LIDAS mais antigas que 7 dias (mantém as não lidas e as
//      recentes, para não perder aviso que ninguém viu);
//   3) devolve o antes/depois.
//
// Só toca em `notifications`. Nenhum dado de família, negócio ou conversa.

routerAdd('POST', '/backend/v1/public/limpar-notificacoes-k7v2', (e) => {
  const body = e.requestInfo().body || {}
  const executar = body.executar === true
  const out = { executar: executar, antes: {}, removidas: 0, depois: null }

  // 1) retrato por usuário
  try {
    const todas = $app.findRecordsByFilter('notifications', '', '-created', 20000, 0)
    out.antes.total = todas.length
    const porUsuario = {}
    let lidas = 0
    for (let i = 0; i < todas.length; i++) {
      const u = todas[i].getString('user') || '(sem usuário)'
      porUsuario[u] = (porUsuario[u] || 0) + 1
      if (todas[i].getBool('read')) lidas += 1
    }
    out.antes.por_usuario = porUsuario
    out.antes.lidas = lidas
    out.antes.nao_lidas = todas.length - lidas
  } catch (errA) {
    out.antes = { falhou: true, erro: errA.message }
    return e.json(200, out)
  }

  if (!executar) {
    out.aviso = 'Nada apagado. Envie {"executar": true} para remover as lidas com mais de 7 dias.'
    return e.json(200, out)
  }

  // 2) remove as LIDAS com mais de 7 dias
  try {
    const corte = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
      .toISOString()
      .replace('T', ' ')
      .slice(0, 19)
    const velhas = $app.findRecordsByFilter(
      'notifications',
      'read = true && created < {:corte}',
      '',
      20000,
      0,
      { corte: corte },
    )
    for (let i = 0; i < velhas.length; i++) {
      try {
        $app.delete(velhas[i])
        out.removidas += 1
      } catch (_) {}
    }
  } catch (errB) {
    out.erro_remocao = errB.message
  }

  // 3) retrato final
  try {
    const restantes = $app.findRecordsByFilter('notifications', '', '-created', 20000, 0)
    out.depois = { total: restantes.length }
  } catch (_) {}

  return e.json(200, out)
})
