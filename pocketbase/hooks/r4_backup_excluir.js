// ============================================================================
// R4 — EXCLUIR BACKUP COM TRAVA DOS 5 MAIS RECENTES
// ============================================================================
//
// POST /backend/v1/backup/excluir
//   corpo: { arquivo: "pb_backup_....zip", usuario: "..." }
//
// Regras:
//   - só sessão admin do time (mesma verificação de backup_lista_r26.js);
//   - o arquivo tem de existir na listagem real do servidor;
//   - TRAVA DOS 5: recalculada A CADA requisição — os 5 backups mais recentes
//     (por modTime, com o timestamp do nome como desempate) são permanentemente
//     protegidos e a rota RECUSA a exclusão deles (409);
//   - nenhuma exclusão em lote: uma chamada por arquivo — o frontend faz a
//     seleção múltipla chamando a rota uma vez por arquivo;
//   - cada exclusão gera registro em historico (colecao "backups_arquivo",
//     campo "arquivo", valor_anterior = nome, valor_novo = "<excluido> -
//     tamanho_bytes", origem "importacao", usuario).
//
// Runtime JSVM: as entradas de $app.newBackupsFilesystem().list() têm
// PROPRIEDADES key/size/modTime — NÃO métodos (provado na sonda r26).
// ============================================================================
routerAdd('POST', '/backend/v1/backup/excluir', (e) => {
  if (!e.auth || !e.auth.id) return e.unauthorizedError('Faça login para excluir um backup')

  // ---------------- papel admin no time ------------------------------------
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
      error: 'Falha ao verificar o papel do usuário: ' + errV.message,
    })
  }
  if (!isAdmin) return e.forbiddenError('Somente a direção da escola exclui backups')

  // ---------------- corpo ---------------------------------------------------
  const body = e.requestInfo().body || {}
  let nome = String(body.arquivo || '').trim()
  const usuario = String(body.usuario || '').trim()
  try {
    nome = decodeURIComponent(nome)
  } catch (_) {}
  if (
    !nome ||
    nome.indexOf('pb_backup_') !== 0 ||
    !/[.]zip$/.test(nome) ||
    nome.indexOf('/') >= 0 ||
    nome.indexOf('..') >= 0
  ) {
    return e.badRequestError('Nome de arquivo inválido')
  }

  // ---------------- lista real do servidor ----------------------------------
  // Ordem decrescente por modTime (desempate pelo timestamp do nome): os
  // primeiros 5 são os protegidos. A trava é recalculada a cada requisição —
  // nunca uma lista congelada.
  const itens = []
  let fsys = null
  try {
    fsys = $app.newBackupsFilesystem()
    const raw = fsys.list()
    for (let i = 0; i < raw.length; i++) {
      const it = raw[i]
      const nm = String(it.key || '')
      if (nm.indexOf('pb_backup_') !== 0) continue
      if (nm.indexOf('.zip') < 0) continue
      itens.push({ key: nm, size: Number(it.size || 0), modTime: String(it.modTime || '') })
    }
  } catch (err) {
    return e.json(500, {
      success: false,
      error: 'Falha ao listar os backups: ' + (err.message || String(err)),
    })
  } finally {
    if (fsys) {
      try {
        fsys.close()
      } catch (_) {}
    }
  }

  const tsNome = function (nm) {
    const m = nm.match(/pb_backup_(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})[.]zip$/)
    if (!m) return 0
    return Number(m[1] + m[2] + m[3] + m[4] + m[5] + m[6])
  }
  itens.sort(function (a, b) {
    const ta = Date.parse(a.modTime) || 0
    const tb = Date.parse(b.modTime) || 0
    if (tb !== ta) return tb - ta
    return tsNome(b.arquivo || b.key) - tsNome(a.arquivo || a.key)
  })

  let alvo = null
  let posicao = -1
  for (let i = 0; i < itens.length; i++) {
    if (itens[i].key === nome) {
      alvo = itens[i]
      posicao = i
      break
    }
  }
  if (!alvo) return e.notFoundError('Backup não encontrado no servidor')

  // ---------------- TRAVA DOS 5 MAIS RECENTES -------------------------------
  if (posicao < 5) {
    return e.json(409, {
      success: false,
      protegido: true,
      posicao: posicao + 1,
      error:
        'Os 5 backups mais recentes são permanentemente protegidos — "' +
        nome +
        '" é o ' +
        (posicao + 1) +
        'º mais recente. A exclusão só é permitida a partir do sexto.',
    })
  }

  // ---------------- exclusão -------------------------------------------------
  let fsysD = null
  try {
    fsysD = $app.newBackupsFilesystem()
    if (!fsysD.exists(nome)) {
      return e.notFoundError('Backup não encontrado no servidor')
    }
    fsysD.delete(nome)
  } catch (err) {
    return e.json(500, {
      success: false,
      error: 'Falha ao excluir o backup: ' + (err.message || String(err)),
    })
  } finally {
    if (fsysD) {
      try {
        fsysD.close()
      } catch (_) {}
    }
  }

  // ---------------- registro em historico ------------------------------------
  try {
    const col = $app.findCollectionByNameOrId('historico')
    const h = new Record(col)
    h.set('colecao', 'backups_arquivo')
    h.set('registro_id', nome)
    h.set('campo', 'arquivo')
    h.set('valor_anterior', nome)
    h.set('valor_novo', '<excluido> · ' + Number(alvo.size || 0) + ' bytes')
    h.set('origem', 'importacao')
    h.set('usuario', 'R4 excluir backup' + (usuario ? ' · ' + usuario : ''))
    $app.save(h)
  } catch (errH) {
    console.log('r4 backup excluir: falha ao gravar historico: ' + errH.message)
  }

  return e.json(200, {
    success: true,
    arquivo: nome,
    tamanho_bytes: Number(alvo.size || 0),
    posicao: posicao + 1,
  })
})
