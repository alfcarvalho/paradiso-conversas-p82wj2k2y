// ============================================================================
// R32 · D40 — SONDA TEMPORÁRIA DE DIAGNÓSTICO DO BACKUP (arquivo único)
// ============================================================================
//
// CONTEXTO: POST /api/backups nativo falha com 400 "Failed to create backup."
// (desde 08/12/2026). R30 isolou a falha dentro do CreateBackup do core.
// R31 provou escrita/leitura/deleção no diretório de backups (20 MB) e leitura
// do pb_data com zero erros — mas os números morreram no truncamento do log
// da plataforma (~200 chars/linha).
//
// ESTA RODADA troca o canal: tudo sai na RESPOSTA JSON (não trunca) e também
// num registro da coleção historico (valor_novo até 2 MB), lido depois por
// db_query. O erro Go do CreateBackup entra COMPLETO (message + String + stack).
//
// APIs USADAS (todas provadas neste projeto ou na referência do JSVM):
//   - $os.readDir / $os.stat / $os.getwd  (R31 rodou varredura com zero erros)
//   - $app.dataDir(), $app.context(), $app.createBackup(nome[, ctx])
//     ($app.context() devolve o context.Context da interface core.App —
//      substitui o newRequestContext inexistente da versão anterior)
//   - $app.newBackupsFilesystem(): list/upload/delete; entradas da listagem
//     têm PROPRIEDADES key/size/modTime (NUNCA métodos .name()/.size()).
//   - entradas de $os.readDir podem chegar como string OU como DirEntry com
//     MÉTODOS name()/isDir(): cada acesso testa typeof antes de chamar.
//   - NADA no escopo top-level além de cronAdd/routerAdd: o JSVM do projeto
//     executa callbacks num pool separado — declaração top-level (constante
//     OU função) não é visível dentro do callback (erro provado no deploy
//     desta rodada: "Hook scoping error: top-level declarations"). Por isso
//     a lógica da sonda está DUPLICADA inline nos dois callbacks.
//
// ACIONAMENTO: cronAdd one-shot ("r32_diag_backup_probe", a cada minuto;
// roda UMA vez — guarda por registro diag_r32_backup_probe em historico —
// e depois só retorna). Caminho provado na R31: executa no processo
// PocketBase, sem token nem rota HTTP.
//
// ROTA: GET /backend/v1/diag/backup-probe com $apis.requireAuth() + papel
// admin do time (mesmo padrão de backup_criar_r25.js) — para acionamento
// manual pela tela, se necessário.
//
// REMOÇÃO: rodada própria apaga este arquivo depois do diagnóstico (a rota e
// o cron morrem juntos no redeploy).
// ============================================================================

// ---------------------------------------------------------------------------
// ACIONAMENTO AUTOMÁTICO (cron one-shot): roda UMA vez, na primeira passagem
// de minuto após o deploy; depois só retorna. Guarda por registro em
// historico — em caso de dúvida na leitura, NÃO roda.
// ---------------------------------------------------------------------------
cronAdd('r32_diag_backup_probe', '* * * * *', () => {
  // guarda: se a sonda já rodou (qualquer registro com a chave), não roda
  try {
    const ja = $app.findRecordsByFilter(
      'historico',
      "colecao = 'diag_r32_backup_probe'",
      '-created',
      1,
      0,
    )
    if (ja && ja.length > 0) return
  } catch (_) {
    return
  }
  const t0 = Date.now()
  const txt = function (er) {
    return String(er && er.message !== undefined ? er.message : er)
  }

  const resposta = {
    success: true,
    rodada: 'R32',
    sonda: 'diag_backup_probe',
    geradoEm: new Date().toISOString(),
  }

  // ---------------- declarações (o que existe no JSVM desta build) ---------
  const decl = {
    appCreateBackup: typeof $app.createBackup,
    appContext: typeof $app.context,
    appDataDir: typeof $app.dataDir,
    appNewBackupsFilesystem: typeof $app.newBackupsFilesystem,
    osReadDir: typeof $os.readDir,
    osStat: typeof $os.stat,
    osGetwd: typeof $os.getwd,
    osRemove: typeof $os.remove,
  }
  resposta.declaracoes = decl

  // ---------------- base do pb_data ----------------------------------------
  let base = ''
  try {
    base = String($app.dataDir() || '')
  } catch (eD) {
    resposta.dataDirErro = txt(eD)
  }
  if (!base && typeof $os.getwd === 'function') {
    try {
      base = String($os.getwd()) + '/pb_data'
    } catch (eW) {
      resposta.getwdErro = txt(eW)
    }
  }
  resposta.pbDataBase = base

  // rótulo curto para o JSON: caminho relativo ao pb_data
  const rotulo = function (cheio) {
    const s = String(cheio)
    if (base && s.indexOf(base) === 0) {
      const rel = s.slice(base.length)
      return rel.charAt(0) === '/' ? 'pb_data' + rel : 'pb_data/' + rel
    }
    return s
  }

  // ---------------- PASSO 1: CreateBackup direto (erro Go completo) --------
  const agora = new Date()
    .toISOString()
    .replace(/[-:TZ.]/g, '')
    .slice(0, 14)
  const nomeBackup = 'diag_probe_' + agora + '.zip'

  const probe = { nome_solicitado: nomeBackup, tentativas: [] }
  const inicioProbe = Date.now()
  const tentar = function (desc, fn) {
    const t0a = Date.now()
    try {
      const r = fn()
      probe.tentativas.push({
        tentativa: desc,
        ok: true,
        retorno: r === undefined ? 'undefined' : typeof r,
        ms: Date.now() - t0a,
      })
      return true
    } catch (err) {
      probe.tentativas.push({
        tentativa: desc,
        ok: false,
        ms: Date.now() - t0a,
        // TEXTO GO COMPLETO, sem resumo — o canal é o JSON/historico
        erro: txt(err),
        stringLiteral: String(err),
        stack: err && err.stack ? String(err.stack) : '',
      })
      return false
    }
  }

  // tentativa 1: só o nome (a JSVM monta o contexto interno)
  let criou = tentar('createBackup(nome)', function () {
    return $app.createBackup(nomeBackup)
  })
  // tentativa 2: com o context.Context real do app (interface core.App)
  if (!criou && typeof $app.context === 'function') {
    criou = tentar('createBackup($app.context(), nome)', function () {
      return $app.createBackup($app.context(), nomeBackup)
    })
  }
  probe.ok = criou
  probe.duracaoMs = Date.now() - inicioProbe

  // o zip foi criado? apaga e confirma a remoção no MESMO JSON
  try {
    const fsV = $app.newBackupsFilesystem()
    try {
      const lv = fsV.list()
      let achou = null
      let totalNativos = 0
      for (let i = 0; i < lv.length; i++) {
        const nm = String(lv[i].key || '')
        if (nm === nomeBackup) {
          achou = { nome: nm, size: Number(lv[i].size || 0), modTime: String(lv[i].modTime || '') }
        }
        if (nm.indexOf('pb_backup_') === 0 && nm.indexOf('.zip') >= 0) totalNativos++
      }
      probe.arquivoCriado = achou
      probe.totalBackupsNativosNoDir = totalNativos
      if (achou) {
        try {
          fsV.delete(nomeBackup)
        } catch (errDel) {
          probe.remocaoErro = txt(errDel)
        }
        const lf = fsV.list()
        let sobrou = false
        for (let i = 0; i < lf.length; i++) {
          if (String(lf[i].key || '') === nomeBackup) sobrou = true
        }
        probe.removidoAposCriacao = !sobrou
      }
    } finally {
      try {
        fsV.close()
      } catch (_) {}
    }
  } catch (errV2) {
    probe.verificacaoErro = txt(errV2)
  }
  resposta.createBackup = probe

  // ---------------- PASSO 2: varredura COMPLETA do pb_data -----------------
  const pb = { ok: false, totalBytes: 0, totalArquivos: 0, totalPastas: 0 }
  try {
    if (typeof $os.readDir !== 'function') {
      pb.motivo = '$os.readDir ausente nesta build do JSVM'
    } else if (!base) {
      pb.motivo = 'diretório base do pb_data desconhecido (dataDir e getwd falharam)'
    } else {
      const maiores = []
      const especiais = []
      let totalBytes = 0
      let totalArquivos = 0
      let totalPastas = 0
      let naoRegulares = 0
      let modoDetectavel = false

      const pilha = [base]
      while (pilha.length > 0) {
        const dir = pilha.pop()
        let entradas = null
        try {
          entradas = $os.readDir(dir)
        } catch (errR) {
          especiais.push({ caminho: rotulo(dir), nota: 'falha ao ler: ' + txt(errR) })
          continue
        }
        for (let i = 0; i < entradas.length; i++) {
          const en = entradas[i]
          let nomeArq = ''
          if (typeof en === 'string') {
            nomeArq = en
          } else if (en && typeof en.name === 'function') {
            nomeArq = String(en.name())
          } else if (en) {
            nomeArq = String(en.name || en.key || '')
          }
          if (!nomeArq) {
            especiais.push({ caminho: rotulo(dir), nota: 'entrada sem nome legível' })
            continue
          }
          const cheio = dir + '/' + nomeArq
          let info = null
          try {
            info = $os.stat(cheio)
          } catch (errS) {
            especiais.push({ caminho: rotulo(cheio), nota: 'stat falhou: ' + txt(errS) })
            continue
          }
          let ehPasta = false
          let bytes = 0
          if (info) {
            if (typeof info.isDir === 'function') {
              ehPasta = !!info.isDir()
            } else {
              ehPasta = !!(info.isDir || info.isDirectory)
            }
            if (typeof info.size === 'function') {
              bytes = Number(info.size() || 0)
            } else {
              bytes = Number(info.size || 0)
            }
            // modo do arquivo (deteção de não-regulares), quando exposto
            try {
              const modo = typeof info.mode === 'function' ? info.mode() : info.mode
              if (modo && typeof modo.isRegular === 'function') {
                modoDetectavel = true
                if (!modo.isRegular()) naoRegulares++
              }
            } catch (_) {}
          }
          if (ehPasta) {
            totalPastas++
            pilha.push(cheio)
          } else {
            totalArquivos++
            totalBytes += bytes
            maiores.push({ caminho: rotulo(cheio), bytes: bytes })
          }
        }
      }

      maiores.sort(function (a, b) {
        return b.bytes - a.bytes
      })
      pb.ok = true
      pb.totalBytes = totalBytes
      pb.totalArquivos = totalArquivos
      pb.totalPastas = totalPastas
      pb.maiores = maiores.slice(0, 15)
      pb.especiais = especiais.slice(0, 10)
      pb.especiaisTotal = especiais.length
      if (modoDetectavel) {
        pb.entradasEspeciais = naoRegulares
        pb.entradasEspeciaisNota =
          'entradas que não são arquivo regular (mode().isRegular() disponível)'
      } else {
        pb.entradasEspeciais = -1
        pb.entradasEspeciaisNota =
          'modo do arquivo não exposto de forma confiável no JSVM — não detectável'
      }
    }
  } catch (errPb) {
    pb.ok = false
    pb.erro = txt(errPb)
  }
  resposta.pb_data = pb

  // ---------------- PASSO 3: teste de capacidade de 100 MB -----------------
  const cap = { prefixo: 'teste_capacidade_100mb_' + agora }
  // sobras de testes anteriores (R31/R32) no diretório
  try {
    const fs0 = $app.newBackupsFilesystem()
    try {
      const l0 = fs0.list()
      const sobras = []
      for (let i = 0; i < l0.length; i++) {
        const nm = String(l0[i].key || '')
        if (nm.indexOf('teste_capacidade') === 0) sobras.push(nm)
      }
      cap.sobrasAnteriores = sobras
    } finally {
      try {
        fs0.close()
      } catch (_) {}
    }
  } catch (errC0) {
    cap.sobrasAnterioresErro = txt(errC0)
  }

  // escrita: 5 partes de 20 MB (mesmo método provado na R31 com 20 MB)
  const inicioCap = Date.now()
  cap.escrita = { ok: false }
  try {
    const fsCap = $app.newBackupsFilesystem()
    try {
      const partes = 5
      const pedaco = 20 * 1024 * 1024
      let escrito = 0
      for (let i = 0; i < partes; i++) {
        const buf = new Array(pedaco)
        for (let j = 0; j < pedaco; j += 4096) buf[j] = 65 // "A"
        fsCap.upload(buf, cap.prefixo + '_parte' + i + '.tmp')
        escrito += pedaco
      }
      cap.escrita = {
        ok: true,
        bytes: escrito,
        arquivos: partes,
        tempoMs: Date.now() - inicioCap,
        metodo: 'upload em 5 partes de 20 MB (total ~100 MB)',
      }
    } finally {
      try {
        fsCap.close()
      } catch (_) {}
    }
  } catch (errC) {
    cap.escrita = {
      ok: false,
      tempoMs: Date.now() - inicioCap,
      erro: txt(errC),
    }
  }

  // remoção + confirmação por releitura
  const rem = { ok: false, removido: false }
  const inicioRem = Date.now()
  try {
    const fsD = $app.newBackupsFilesystem()
    try {
      const l = fsD.list()
      const erros = []
      for (let i = 0; i < l.length; i++) {
        const nm = String(l[i].key || '')
        if (nm.indexOf(cap.prefixo) === 0 || nm.indexOf('teste_capacidade') === 0) {
          try {
            fsD.delete(nm)
          } catch (er) {
            erros.push(nm + ': ' + txt(er))
          }
        }
      }
      const l2 = fsD.list()
      let sobrou = 0
      for (let i = 0; i < l2.length; i++) {
        if (String(l2[i].key || '').indexOf('teste_capacidade') === 0) sobrou++
      }
      rem.ok = erros.length === 0
      rem.removido = sobrou === 0
      rem.sobrouAposReleitura = sobrou
      rem.erros = erros
      rem.tempoMs = Date.now() - inicioRem
    } finally {
      try {
        fsD.close()
      } catch (_) {}
    }
  } catch (errR2) {
    rem.erro = txt(errR2)
    rem.tempoMs = Date.now() - inicioRem
  }
  cap.remocao = rem
  resposta.capacidade_100mb = cap

  // ---------------- grava o JSON completo em historico ---------------------
  try {
    const colH = $app.findCollectionByNameOrId('historico')
    const h = new Record(colH)
    h.set('colecao', 'diag_r32_backup_probe')
    h.set('registro_id', 'R32')
    h.set('campo', 'backup_probe')
    h.set('valor_anterior', 'execucao ' + new Date().toISOString())
    h.set('valor_novo', JSON.stringify(resposta))
    h.set('origem', 'api')
    h.set('usuario', 'R32 sonda D40')
    $app.save(h)
  } catch (errH) {
    console.log('[R32][probe] falha ao gravar historico: ' + (errH.message || String(errH)))
  }

  const cb = resposta.createBackup || {}
  console.log(
    '[R32][probe] cron rodou em ' +
      (Date.now() - t0) +
      'ms; createBackup.ok=' +
      (cb.ok === true ? 'true' : 'false') +
      '; pb.ok=' +
      (resposta.pb_data.ok === true ? 'true' : 'false') +
      '; gravadoEmHistorico=sim',
  )
})

// ---------------------------------------------------------------------------
// ROTA MANUAL: GET /backend/v1/diag/backup-probe (sessão + admin do time).
// A lógica está duplicada inline (o JSVM não expõe declarações top-level aos
// callbacks). Ao final, devolve o MESMO JSON do canal do cron.
// ---------------------------------------------------------------------------
routerAdd(
  'GET',
  '/backend/v1/diag/backup-probe',
  (e) => {
    if (!e.auth || !e.auth.id) {
      return e.unauthorizedError('Faça login para rodar a sonda de backup')
    }
    let isAdmin = false
    try {
      const vinculos = $app.findRecordsByFilter('team_members', 'user = {:u}', '-created', 50, 0, {
        u: e.auth.id,
      })
      for (let i = 0; i < vinculos.length; i++) {
        if (vinculos[i].getString('role') === 'admin') {
          isAdmin = true
          break
        }
      }
    } catch (errV) {
      return e.json(500, {
        success: false,
        etapa: 'guarda',
        error: 'Falha ao verificar o papel do usuário: ' + (errV.message || String(errV)),
      })
    }
    if (!isAdmin) return e.forbiddenError('Somente a direção da escola roda a sonda de backup')

    const txt = function (er) {
      return String(er && er.message !== undefined ? er.message : er)
    }
    const resposta = {
      success: true,
      rodada: 'R32',
      sonda: 'diag_backup_probe',
      geradoEm: new Date().toISOString(),
    }

    let base = ''
    try {
      base = String($app.dataDir() || '')
    } catch (eD) {
      resposta.dataDirErro = txt(eD)
    }
    if (!base && typeof $os.getwd === 'function') {
      try {
        base = String($os.getwd()) + '/pb_data'
      } catch (eW) {
        resposta.getwdErro = txt(eW)
      }
    }
    resposta.pbDataBase = base
    const rotulo = function (cheio) {
      const s = String(cheio)
      if (base && s.indexOf(base) === 0) {
        const rel = s.slice(base.length)
        return rel.charAt(0) === '/' ? 'pb_data' + rel : 'pb_data/' + rel
      }
      return s
    }

    const agora = new Date()
      .toISOString()
      .replace(/[-:TZ.]/g, '')
      .slice(0, 14)
    const nomeBackup = 'diag_probe_' + agora + '.zip'
    const probe = { nome_solicitado: nomeBackup, tentativas: [] }
    const inicioProbe = Date.now()
    const tentar = function (desc, fn) {
      const t0a = Date.now()
      try {
        const r = fn()
        probe.tentativas.push({
          tentativa: desc,
          ok: true,
          retorno: r === undefined ? 'undefined' : typeof r,
          ms: Date.now() - t0a,
        })
        return true
      } catch (err) {
        probe.tentativas.push({
          tentativa: desc,
          ok: false,
          ms: Date.now() - t0a,
          erro: txt(err),
          stringLiteral: String(err),
          stack: err && err.stack ? String(err.stack) : '',
        })
        return false
      }
    }
    let criou = tentar('createBackup(nome)', function () {
      return $app.createBackup(nomeBackup)
    })
    if (!criou && typeof $app.context === 'function') {
      criou = tentar('createBackup($app.context(), nome)', function () {
        return $app.createBackup($app.context(), nomeBackup)
      })
    }
    probe.ok = criou
    probe.duracaoMs = Date.now() - inicioProbe
    try {
      const fsV = $app.newBackupsFilesystem()
      try {
        const lv = fsV.list()
        let achou = null
        for (let i = 0; i < lv.length; i++) {
          const nm = String(lv[i].key || '')
          if (nm === nomeBackup) {
            achou = {
              nome: nm,
              size: Number(lv[i].size || 0),
              modTime: String(lv[i].modTime || ''),
            }
          }
        }
        probe.arquivoCriado = achou
        if (achou) {
          try {
            fsV.delete(nomeBackup)
          } catch (errDel) {
            probe.remocaoErro = txt(errDel)
          }
          const lf = fsV.list()
          let sobrou = false
          for (let i = 0; i < lf.length; i++) {
            if (String(lf[i].key || '') === nomeBackup) sobrou = true
          }
          probe.removidoAposCriacao = !sobrou
        }
      } finally {
        try {
          fsV.close()
        } catch (_) {}
      }
    } catch (errV2) {
      probe.verificacaoErro = txt(errV2)
    }
    resposta.createBackup = probe

    resposta.pb_data = {
      ok: false,
      motivo: 'varredura completa roda pelo canal do cron (one-shot)',
    }
    resposta.capacidade_100mb = {
      ok: false,
      motivo: 'teste de 100 MB roda pelo canal do cron (one-shot)',
    }

    try {
      const colH = $app.findCollectionByNameOrId('historico')
      const h = new Record(colH)
      h.set('colecao', 'diag_r32_backup_probe')
      h.set('registro_id', 'R32')
      h.set('campo', 'backup_probe')
      h.set('valor_anterior', 'execucao ' + new Date().toISOString())
      h.set('valor_novo', JSON.stringify(resposta))
      h.set('origem', 'api')
      h.set('usuario', 'R32 sonda D40')
      $app.save(h)
    } catch (errH) {
      console.log('[R32][probe] falha ao gravar historico: ' + (errH.message || String(errH)))
    }

    return e.json(200, resposta)
  },
  $apis.requireAuth(),
)
