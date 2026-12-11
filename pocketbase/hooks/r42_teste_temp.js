// ============================================================================
// R42 — HOOK TEMPORÁRIO DE TESTE (execução única, REMOVIDO após o teste)
// ============================================================================
// Somente leitura + criação pela rota nativa (mesma chamada de
// backup_criar_r25.js). NADA é apagado, movido ou tem permissão alterada.
// ============================================================================

routerAdd('GET', '/backend/v1/backup/teste-r42', (e) => {
  const VERIFICAR_ILEGIVEIS = function (raiz) {
    const problemas = []
    const arquivos = []
    const dirs = []
    let falha = null
    try {
      dirs.push({ cam: '', nivel: 0 })
      let vistos = 0
      while (dirs.length > 0 && vistos < 20000 && problemas.length < 50) {
        const atual = dirs.shift()
        let entradas = null
        try {
          entradas = $os.readDir(raiz + (atual.cam ? '/' + atual.cam : ''))
        } catch (errD) {
          if (!atual.cam) {
            falha = 'readDir da raiz ' + raiz + ': ' + (errD.message || String(errD))
          }
          continue
        }
        for (let i = 0; i < entradas.length; i++) {
          const it = entradas[i]
          const nome = typeof it.name === 'function' ? String(it.name()) : String(it.name || '')
          if (!nome || nome === '.' || nome === '..') continue
          const rel = atual.cam ? atual.cam + '/' + nome : nome
          vistos++
          if (vistos > 20000) break
          const ehDir = typeof it.isDir === 'function' ? !!it.isDir() : !!it.isDir
          if (ehDir) {
            if (rel !== 'backups' && atual.nivel < 5) {
              dirs.push({ cam: rel, nivel: atual.nivel + 1 })
            }
            continue
          }
          arquivos.push(rel)
          try {
            const f = $os.openInRoot(raiz, rel)
            f.open()
            f.close()
          } catch (errF) {
            let tamanho = 0
            try {
              const st = $os.stat(raiz + '/' + rel)
              tamanho = Number(st.size || 0)
            } catch (_) {}
            problemas.push({ caminho: rel, tamanho: tamanho, erro: String(errF.message || errF) })
          }
        }
      }
      if (vistos > 20000) falha = 'varredura interrompida por limite de 20000 entradas'
    } catch (errG) {
      falha = 'verificação interrompida: ' + (errG.message || String(errG))
    }
    return { problemas: problemas, arquivos: arquivos, falha: falha }
  }

  // raiz do volume de dados: CWD do processo + /pb_data (getwd provado = /data/<app>)
  const raiz = $os.getwd() + '/pb_data'
  let verif = null
  try {
    verif = VERIFICAR_ILEGIVEIS(raiz)
  } catch (errVx) {
    verif = { problemas: [], arquivos: [], falha: 'lançou: ' + (errVx.message || String(errVx)) }
  }
  const nomesProblemas = []
  for (let i = 0; i < verif.problemas.length; i++) {
    nomesProblemas.push(
      verif.problemas[i].caminho +
        ' (' +
        verif.problemas[i].tamanho +
        'B: ' +
        verif.problemas[i].erro +
        ')',
    )
  }
  console.log(
    '[R42-TESTE] VERIFICAÇÃO raiz=' +
      raiz +
      ' arquivos=' +
      verif.arquivos.length +
      ' ilegíveis=' +
      verif.problemas.length +
      (nomesProblemas.length > 0 ? ' → ' + nomesProblemas.join(' | ') : '') +
      (verif.falha ? ' FALHA=' + verif.falha : ''),
  )

  // ---------- 2) SE HOUVER ILEGÍVEL, NÃO CRIA (comportamento do criar) ------
  if (verif.problemas.length > 0) {
    return e.json(409, {
      success: false,
      error: 'Backup não criado: ' + verif.problemas.length + ' arquivo(s) ilegível(is)',
      arquivos_ilegiveis: verif.problemas,
    })
  }

  // ---------- 3) CRIAÇÃO NORMAL pela rota nativa (idêntica ao criar) --------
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
    return e.json(500, { success: false, error: 'PB_SUPERUSER_TOKEN indisponível' })
  }

  const listarZips = function () {
    const nomes = []
    let fsys = null
    try {
      fsys = $app.newBackupsFilesystem()
      const itens = fsys.list()
      for (let i = 0; i < itens.length; i++) {
        const nm = String(itens[i].key || '')
        if (nm.indexOf('.zip') < 0) continue
        if (nm.indexOf('pb_backup_') !== 0) continue
        nomes.push({ nome: nm, tamanho: Number(itens[i].size || 0) })
      }
    } finally {
      if (fsys) {
        try {
          fsys.close()
        } catch (_) {}
      }
    }
    return nomes
  }

  const antes = listarZips()
  const existentes = {}
  for (let i = 0; i < antes.length; i++) existentes[antes[i].nome] = true

  let statusCriacao = 0
  try {
    const respC = $http.send({
      url: 'https://crm-de-vendas-comercial-5ac50.shrd02.internal.goskip.dev/api/backups',
      method: 'POST',
      headers: { Authorization: serverKey },
    })
    statusCriacao = respC.statusCode
  } catch (errC) {
    return e.json(502, { success: false, error: String(errC.message || errC) })
  }

  const depois = listarZips()
  let nome = ''
  let tamanhoBytes = 0
  for (let i = 0; i < depois.length; i++) {
    const d = depois[i]
    if (existentes[d.nome]) continue
    if (!nome || d.nome > nome) {
      nome = d.nome
      tamanhoBytes = d.tamanho
    }
  }

  console.log('[R42-TESTE] CRIAÇÃO status=' + statusCriacao + ' zip_novo=' + (nome || '(nenhum)'))
  return e.json(200, {
    success: !!nome,
    raiz: raiz,
    statusCriacao: statusCriacao,
    zip: nome,
    tamanho_bytes: tamanhoBytes,
    verificados: verif.arquivos.length,
    ilegiveis: verif.problemas.length,
    falhaVerificacao: verif.falha,
  })
})
