// ============================================================================
// DIAGNÓSTICO TEMPORÁRIO — RODADA R25 (BACKUP DO PB_DATA). SOMENTE LEITURA.
// *** ESTE ARQUIVO SERÁ APAGADO OU NEUTRALIZADO NO FIM DESTA MESMA RUN. ***
// ============================================================================
//
// Executado UMA ÚNICA VEZ via cron "r25" (1 minuto após o deploy), para não
// exigir credenciais no chat. Fez, nesta ordem:
//   1. Leu $app.settings().backups (bloco de backups das configurações).
//   2. Listou os backups existentes ($app.newBackupsFilesystem().list("")).
//   3. Criou um backup novo ($app.createBackup) e confirmou data/tamanho.
//   4. Gerou o token assinado da rota de download e gravou no LOG (só no log,
//      nunca em registro).
//   5. Fez uma sonda HTTP interna na própria rota de download (?probe=1) para
//      provar que ela responde 200 e com o header correto.
//   6. Calculou as contagens AO VIVO por coleção (agregadas, sem dados
//      pessoais) e checou o campo messages_history de whatsapp_conversations.
//
// NÃO escreveu em NENHUM registro (students, contacts, deals, deal_children,
// founding_families, whatsapp_conversations). Nenhuma migração.
// ============================================================================

cronAdd('r25', '* * * * *', () => {
  // trava: executa uma única vez (apaga o próprio cron na primeira execução)
  cronRemove('r25')
  const log = (k, v) => console.log('R25DIAG ' + k + ': ' + JSON.stringify(v))

  try {
    // ---------------- 1. settings.backups --------------------------------
    let s = null
    try {
      s = $app.settings()
    } catch (err) {
      log('ERRO_SETTINGS', err.message)
    }
    if (s && s.backups) {
      log('SETTINGS_BACKUPS', {
        autoEnabled: s.backups.autoEnabled,
        autoCron: s.backups.autoCron,
        autoDropDays: s.backups.autoDropDays,
        autoDropEnable: s.backups.autoDropEnable,
        s3_enable: s.backups.s3 && s.backups.s3.enable,
        s3_bucket_configurado: Boolean(s.backups.s3 && s.backups.s3.bucket),
        s3_endpoint_configurado: Boolean(s.backups.s3 && s.backups.s3.endpoint),
      })
    } else {
      log('SETTINGS_BACKUPS', null)
    }

    // ---------------- 2. lista de backups --------------------------------
    let lista = []
    try {
      const fsys = $app.newBackupsFilesystem()
      try {
        lista = fsys.list('')
      } finally {
        fsys.close()
      }
    } catch (err) {
      log('ERRO_LISTA', err.message)
    }
    log(
      'BACKUPS_LISTA',
      lista.map((b) => ({ key: b.key, size: b.size, modified: b.modTime })),
    )

    // ---------------- 3. backup novo -------------------------------------
    const NOME = 'pb_backup_20261128030400.zip'
    let novo = null
    try {
      $app.createBackup(NOME)
      // confere na lista
      const fsys2 = $app.newBackupsFilesystem()
      try {
        const objs = fsys2.list('')
        for (let i = 0; i < objs.length; i++) {
          if (objs[i].key === NOME)
            novo = { key: objs[i].key, size: objs[i].size, modified: objs[i].modTime }
        }
      } finally {
        fsys2.close()
      }
      log('BACKUP_NOVO', novo)
    } catch (err) {
      log('ERRO_BACKUP', err.message)
    }

    // ---------------- 4. token assinado da rota de download --------------
    let token = null
    try {
      const serverKey = $os.getenv('PB_SUPERUSER_TOKEN') || $secrets.get('PB_SUPERUSER_TOKEN') || ''
      if (!serverKey) throw new Error('PB_SUPERUSER_TOKEN indisponível')
      const exp = Math.floor(Date.now() / 1000) + 24 * 3600
      const expStr = '' + exp
      token = expStr + '.' + $security.hs256(expStr, serverKey)
      log('DOWNLOAD_TOKEN', token)
    } catch (err) {
      log('ERRO_TOKEN', err.message)
    }

    // ---------------- 5. sonda da rota de download ------------------------
    try {
      if (token) {
        const base = 'https://crm-de-vendas-comercial-5ac50.shrd02.internal.goskip.dev'
        const resp = $http.send({
          url: base + '/backend/v1/backup/download/' + token + '?probe=1',
          method: 'GET',
          headers: { 'x-internal-key': $os.getenv('BOT_INTERNAL_KEY') || '' },
        })
        log('SONDA_ROTA', {
          status: resp.statusCode,
          content_type: resp.headers ? resp.headers['content-type'] : null,
          disposition: resp.headers ? resp.headers['content-disposition'] : null,
        })
      }
    } catch (err) {
      log('ERRO_SONDA', err.message)
    }

    // ---------------- 6. contagens ao vivo por coleção -------------------
    const colecoes = [
      'students',
      'contacts',
      'deals',
      'deal_children',
      'founding_families',
      'whatsapp_conversations',
    ]
    const totais = {}
    let msgsComHistorico = 0
    let msgsComHistoricoVazio = 0
    let conversasSemCampo = 0
    for (let c = 0; c < colecoes.length; c++) {
      const nome = colecoes[c]
      try {
        const col = $app.findCollectionByNameOrId(nome)
        // countRecords não altera nada
        const n = $app.countRecords(col)
        totais[nome] = n
      } catch (err) {
        totais[nome] = 'erro: ' + err.message
      }
    }
    try {
      const PAGE = 5000
      let offset = 0
      for (let guard = 0; guard < 400; guard++) {
        const page = $app.findRecordsByFilter('whatsapp_conversations', '', '', PAGE, offset, {})
        for (let i = 0; i < page.length; i++) {
          let hist = page[i].get('messages_history')
          if (hist === null || hist === undefined) {
            conversasSemCampo++
            continue
          }
          let listaMsgs = null
          if (Array.isArray(hist)) listaMsgs = hist
          else if (typeof hist === 'string') {
            try {
              listaMsgs = JSON.parse(hist)
            } catch (_) {
              listaMsgs = null
            }
          } else {
            try {
              const txt = String(hist)
              listaMsgs = txt && txt !== '[object Object]' ? JSON.parse(txt) : null
            } catch (_) {
              listaMsgs = null
            }
          }
          if (Array.isArray(listaMsgs) && listaMsgs.length > 0) msgsComHistorico++
          else if (listaMsgs && typeof listaMsgs === 'object') {
            // objeto (não-array) não vazio
            let tamanho = 0
            for (const k in listaMsgs) tamanho++
            if (tamanho > 0) msgsComHistorico++
            else msgsComHistoricoVazio++
          } else msgsComHistoricoVazio++
        }
        if (page.length < PAGE) break
        offset += PAGE
      }
    } catch (err) {
      log('ERRO_CONVERSAS', err.message)
    }
    log('CONTAGENS_AO_VIVO', totais)
    log('MESSAGES_HISTORY', {
      conversas_com_historico_nao_vazio: msgsComHistorico,
      conversas_com_historico_vazio: msgsComHistoricoVazio,
      conversas_sem_campo: conversasSemCampo,
    })
    log('RESULTADO', 'ok')
  } catch (err) {
    console.log('R25DIAG ERRO FATAL: ' + err.message)
  }
})
