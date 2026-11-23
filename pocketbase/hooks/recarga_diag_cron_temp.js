// TEMPORÁRIO — dispara a carga real e grava o relatório em diag_carga_tmp (leitura via db_query).
// A fase vem de config_carga (chave FASE_CARGA): 'sim' = simulação, 'aplicar' = grava.
// Remover no fim da tarefa. Toda a lógica inline (callbacks JSVM não veem escopo top-level).
cronAdd('recarga_diag_tmp', '*/2 * * * *', () => {
  let fase = ''
  try {
    const cfg = $app.findFirstRecordByFilter('config_carga', "chave = 'FASE_CARGA'")
    fase = cfg.getString('valor') || ''
  } catch (err) {
    fase = ''
  }
  if (!fase) return
  if (fase === 'final') return
  const base = $os.getenv('PB_INSTANCE_URL')
  const token = $os.getenv('PB_SUPERUSER_TOKEN')
  if (!base || !token) return
  const resp = $http.send({
    url: base + '/backend/v1/recarga-matriculas' + (fase === 'aplicar' ? '?aplicar=1' : ''),
    method: 'GET',
    headers: { Authorization: token },
    timeout: 120,
  })
  let ok = false
  let erro = ''
  let payload = ''
  try {
    const j = JSON.parse(resp.body)
    ok = true
    payload = JSON.stringify(j).slice(0, 8000)
  } catch (err) {
    erro = String(resp.body).slice(0, 500)
  }
  const coll = $app.findCollectionByNameOrId('diag_carga_tmp')
  const rec = new Record(coll)
  rec.set('fase', fase)
  rec.set('http_status', resp.statusCode)
  rec.set('ok', ok)
  rec.set('erro', erro)
  rec.set('payload', payload)
  $app.save(rec)
})
