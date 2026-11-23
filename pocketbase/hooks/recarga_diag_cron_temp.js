// TEMPORÁRIO — dispara a carga real e grava o relatório em diag_carga_tmp (leitura via db_query).
// A fase vem de config_carga (chave FASE_CARGA): 'sim' = simulação, 'aplicar' = grava, 'final' = para.
// Após uma aplicação bem-sucedida (200 + relatório válido), grava 'final' no config_carga e para sozinho.
// Remover no fim da tarefa. Toda a lógica inline (callbacks JSVM não veem escopo top-level).
cronAdd('recarga_diag_tmp', '*/2 * * * *', () => {
  let fase = ''
  try {
    const cfg = $app.findFirstRecordByFilter('config_carga', "chave = 'FASE_CARGA'")
    fase = cfg.getString('valor') || ''
  } catch (err) {
    fase = ''
  }
  if (!fase || fase === 'final') return
  const base = $os.getenv('PB_INSTANCE_URL')
  const token = $os.getenv('PB_SUPERUSER_TOKEN')
  if (!base || !token) return
  const resp = $http.send({
    url: base + '/backend/v1/recarga-matriculas' + (fase === 'aplicar' ? '?aplicar=1' : ''),
    method: 'GET',
    headers: { Authorization: token },
    timeout: 120,
  })
  let j = null
  let erro = ''
  try {
    j = JSON.parse(resp.body)
  } catch (err) {
    erro = ('corpo não-JSON (status ' + resp.statusCode + '): ' + String(resp.body)).slice(0, 300)
  }
  const sucesso = resp.statusCode === 200 && j && j.casados !== undefined
  if (fase === 'aplicar' && sucesso) {
    // aplicação completou com relatório válido → encerra o disparo
    try {
      const cfg = $app.findFirstRecordByFilter('config_carga', "chave = 'FASE_CARGA'")
      cfg.set('valor', 'final')
      $app.save(cfg)
    } catch (err) {
      console.log('recarga_diag_tmp: falha ao gravar FASE_CARGA=final: ' + String(err))
    }
  }
  if (j && j.erro && !sucesso) erro = String(j.erro).slice(0, 300)
  const coll = $app.findCollectionByNameOrId('diag_carga_tmp')
  const rec = new Record(coll)
  rec.set('fase', fase)
  rec.set('http_status', resp.statusCode)
  rec.set('ok', sucesso)
  rec.set('erro', erro)
  rec.set('payload', j ? JSON.stringify(j).slice(0, 8000) : '')
  $app.save(rec)
})
