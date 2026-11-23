// TEMPORÁRIO — cron de diagnóstico: grava 1 registro em diag_carga_tmp a cada 2 min.
// Isola se o mecanismo de cron grava ou não. Remover no fim da tarefa.
cronAdd('recarga_ping_tmp', '*/2 * * * *', () => {
  const coll = $app.findCollectionByNameOrId('diag_carga_tmp')
  const rec = new Record(coll)
  rec.set('fase', 'ping')
  rec.set('http_status', 0)
  rec.set('ok', true)
  rec.set('erro', '')
  rec.set('payload', 'ping ' + new Date().toISOString())
  $app.save(rec)
})
