// TEMPORÁRIO — dispara a rota de diagnóstico da 0116 e grava o resultado em
// diag_carga_tmp (leitura via db_query). A rota é somente leitura; este cron
// existe porque cron temporário é o padrão observável do projeto (sem fetch_url).
// Roda 1× por minuto e para sozinho na 2ª execução (grava 'final').
// Remover no fim da tarefa.
cronAdd('contraturno_diag_tmp', '* * * * *', () => {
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
    url: base + '/backend/v1/public/diag-contraturno-q7x3',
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
  const sucesso = resp.statusCode === 200 && j && j.alunos !== undefined
  // 1ª execução que chega a rodar grava 'final' → 2ª passada não roda mais (idempotente).
  try {
    const cfg2 = $app.findFirstRecordByFilter('config_carga', "chave = 'FASE_CARGA'")
    cfg2.set('valor', 'final')
    $app.save(cfg2)
  } catch (err) {
    console.log('contraturno_diag_tmp: falha ao gravar FASE_CARGA=final: ' + String(err))
  }
  const coll = $app.findCollectionByNameOrId('diag_carga_tmp')
  const rec = new Record(coll)
  rec.set('fase', 'contraturno')
  rec.set('http_status', resp.statusCode)
  rec.set('ok', sucesso)
  rec.set('erro', erro)
  rec.set('payload', j ? JSON.stringify(j).slice(0, 8000) : '')
  $app.save(rec)
})
