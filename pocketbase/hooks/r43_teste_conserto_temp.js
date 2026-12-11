// ============================================================================
// TESTE CONTROLADO DO CONSERTO DA VERIFICAÇÃO E DA CRIAÇÃO DE BACKUP — R43
// ============================================================================
// EXECUÇÃO ÚNICA por cron (padrão R41), ~2 minutos depois do deploy. O cron
// se DESAGENDA na primeira execução — não fica nada agendado depois.
//
// O que faz:
//   1. Autentica como superusuário (secret PB_SUPERUSER_TOKEN, como na R41);
//   2. Lista os zips existentes (guarda de novidade para o passo 2);
//   3. Chama a verificação REAL (GET /backend/v1/backup/verificar, rota
//      autenticada de produção r42_verificar_ilegiveis.js) com o token;
//   4. Chama a criação REAL (POST /backend/v1/backup/criar, rota autenticada
//      de produção backup_criar_r25.js) com o token;
//   5. Confere que o zip devolvido é NOVO (não estava na lista do passo 2);
//   6. Loga cada passo com [R43] — a prova fica no stream de hooks.
//
// SOMENTE LEITURA + uma criação de backup: nada é apagado, movido ou tem
// permissão alterada. O zip novo criado é o ponto de retorno da escola.
// ============================================================================

cronAdd('r43_teste_conserto', '43 17 * * *', () => {
  console.log('[R43] === INÍCIO do teste controlado ===')

  // ----------------- autenticação como superusuário -------------------------
  let serverKey = ''
  try {
    serverKey = $os.getenv('PB_SUPERUSER_TOKEN') || ''
  } catch (_) {}
  if (!serverKey) {
    try {
      serverKey = $secrets.get('PB_SUPERUSER_TOKEN') || ''
    } catch (_) {}
  }
  if (!serverKey) {
    console.log('[R43] FALHA: PB_SUPERUSER_TOKEN indisponível')
    return
  }

  const host = 'crm-de-vendas-comercial-5ac50.shrd02.internal.goskip.dev'

  // ----------------- lista de zips ANTES (guarda de novidade) ---------------
  let antes = []
  try {
    const fsys = $app.newBackupsFilesystem()
    const itens = fsys.list()
    for (let i = 0; i < itens.length; i++) {
      const nm = String(itens[i].key || '')
      if (nm.indexOf('.zip') >= 0 && nm.indexOf('pb_backup_') === 0) antes.push(nm)
    }
    try {
      fsys.close()
    } catch (_) {}
  } catch (errL) {
    console.log('[R43] FALHA ao listar zips antes: ' + (errL.message || String(errL)))
    return
  }
  console.log('[R43] zips ANTES (' + antes.length + '): ' + antes.join(' | '))

  // ----------------- 1) verificação REAL (autenticada) ---------------------
  let statusVerif = 0
  let corpoVerif = ''
  try {
    const respV = $http.send({
      url: 'https://' + host + '/backend/v1/backup/verificar',
      method: 'GET',
      headers: { Authorization: serverKey },
    })
    statusVerif = respV.statusCode
    try {
      corpoVerif = String(respV.raw || '')
    } catch (_) {}
  } catch (errV) {
    console.log('[R43] FALHA ao chamar a verificação: ' + (errV.message || String(errV)))
  }
  console.log('[R43] verificar status=' + statusVerif + ' corpo=' + corpoVerif)

  // ----------------- 2) criação REAL (autenticada) -------------------------
  let statusCriar = 0
  let corpoCriar = ''
  try {
    const respC = $http.send({
      url: 'https://' + host + '/backend/v1/backup/criar',
      method: 'POST',
      headers: { Authorization: serverKey },
    })
    statusCriar = respC.statusCode
    try {
      corpoCriar = String(respC.raw || '')
    } catch (_) {}
  } catch (errC) {
    console.log('[R43] FALHA ao chamar a criação: ' + (errC.message || String(errC)))
  }
  console.log('[R43] criar status=' + statusCriar + ' corpo=' + corpoCriar)

  // ----------------- guarda de novidade -----------------------------------
  let nomeNovo = ''
  try {
    const parsed = JSON.parse(corpoCriar)
    if (parsed && parsed.arquivo) nomeNovo = String(parsed.arquivo)
  } catch (_) {}
  const eraNovo = nomeNovo && antes.indexOf(nomeNovo) < 0
  console.log('[R43] zip novo="' + nomeNovo + '" eraNovo=' + eraNovo)

  // ----------------- desagendamento (execução única) ----------------------
  console.log('[R43] === FIM do teste controlado ===')
  $cronRemove('r43_teste_conserto')
})
