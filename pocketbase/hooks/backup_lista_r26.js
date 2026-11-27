// ============================================================================
// LISTAR E BAIXAR BACKUPS EXISTENTES (só admin do time) — V4, CORRIGIDO
// ============================================================================
//
// SUBSTITUI backup_download_r25.js (neutralizado). Download por SESSÃO de
// ADMIN do time (sem HMAC). Correção desta rodada (R26):
//
//   ** os metadados de $app.newBackupsFilesystem().list() são PROPRIEDADE **
//   (it.key / it.size / it.modTime) e NÃO métodos (it.name() / it.size() /
//   it.modTime()). Comprovado com despejo real em produção 27/11 (sonda
//   r26_sonda_lista_temp.js): chaves = ["key","size","modTime","updated"];
//   it0.name() → "not a function"; it0.key → nome real do zip. Era isso que
//   esvaziava a lista (o try/catch engolia o TypeError por entrada).
//
//   GET /backend/v1/backup/lista
//     → { success, backups: [{ arquivo, tamanho_bytes, modificado }] }
//       (lista REAL do diretório de backups do servidor — os mesmos itens de
//       GET /api/backups). Falha de leitura devolve 500 com o ERRO REAL no
//       corpo — nunca lista vazia com 200.
//
//   GET /backend/v1/backup/baixar/{nome}
//     → stream do zip (attachment). O nome tem de bater EXATAMENTE com um
//       backup listado pelo servidor — não é possível pedir nome arbitrário
//       nem usar path traversal.
//
// SOMENTE LEITURA: nenhuma escrita em registro, nenhum zip apagado, nada
// criado.
//
// NOTA JSVM: funções top-level não são visíveis dentro dos callbacks de rota
// (pool de VMs separado) — toda a lógica fica inline em cada handler.
// ============================================================================

routerAdd(
  'GET',
  '/backend/v1/backup/lista',
  (e) => {
    if (!e.auth || !e.auth.id) return e.unauthorizedError('Faça login para ver os backups')

    // ------- papel admin no time ------------------------------------------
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
    if (!isAdmin) return e.forbiddenError('Somente a direção da escola vê os backups')

    // ------- listagem real do diretório de backups ------------------------
    // Formato CONFIRMADO: entradas com PROPRIEDADES key (string), size
    // (number) e modTime (string). Sem try/catch engolidor: qualquer erro
    // volta como 500 com a mensagem real.
    let saida = []
    let fsys = null
    try {
      fsys = $app.newBackupsFilesystem()
      const itens = fsys.list()
      for (let i = 0; i < itens.length; i++) {
        const it = itens[i]
        const nm = String(it.key || '')
        if (nm.indexOf('.zip') < 0) continue
        // só o formato nativo do PocketBase — nada de arquivo solto no dir
        if (nm.indexOf('pb_backup_') !== 0) continue
        saida.push({
          arquivo: nm,
          tamanho_bytes: Number(it.size || 0),
          modificado: String(it.modTime || ''),
        })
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
    // mais recente primeiro (timestamp embutido no nome)
    saida.sort((a, b) => (a.arquivo < b.arquivo ? 1 : a.arquivo > b.arquivo ? -1 : 0))
    return e.json(200, { success: true, backups: saida })
  },
  $apis.requireAuth(),
)

routerAdd(
  'GET',
  '/backend/v1/backup/baixar/{nome}',
  (e) => {
    if (!e.auth || !e.auth.id) return e.unauthorizedError('Faça login para baixar o backup')

    // ------- papel admin no time ------------------------------------------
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
    if (!isAdmin) return e.forbiddenError('Somente a direção da escola baixa backups')

    // ------- nome do arquivo (exato, saneado) -----------------------------
    let nome = String(e.request.pathValue('nome') || '').trim()
    try {
      nome = decodeURIComponent(nome)
    } catch (_) {}
    // só o formato nativo pb_backup_*.zip, sem barra e sem traversal
    if (
      !nome ||
      nome.indexOf('pb_backup_') !== 0 ||
      !/[.]zip$/.test(nome) ||
      nome.indexOf('/') >= 0 ||
      nome.indexOf('..') >= 0
    ) {
      return e.badRequestError('Nome de arquivo inválido')
    }

    // ------- validação forte: nome PRECISA constar na listagem real -------
    let existe = false
    let tamanho = 0
    let fsysV = null
    try {
      fsysV = $app.newBackupsFilesystem()
      const itens = fsysV.list()
      for (let i = 0; i < itens.length; i++) {
        const nm = String(itens[i].key || '')
        if (nm === nome) {
          existe = true
          tamanho = Number(itens[i].size || 0)
          break
        }
      }
    } catch (errL) {
      return e.json(500, {
        success: false,
        error: 'Falha ao validar o backup: ' + (errL.message || String(errL)),
      })
    } finally {
      if (fsysV) {
        try {
          fsysV.close()
        } catch (_) {}
      }
    }
    if (!existe) return e.notFoundError('Backup não encontrado no servidor')

    // ------- serve o zip ---------------------------------------------------
    let fsys = null
    try {
      fsys = $app.newBackupsFilesystem()
      if (!fsys.exists(nome)) {
        return e.notFoundError('Backup não encontrado no servidor')
      }
      if (tamanho > 0) e.response.header().set('Content-Length', String(tamanho))
      e.response.header().set('Content-Disposition', 'attachment; filename="' + nome + '"')
      fsys.serve(e.response, e.request, nome, nome)
      return null
    } catch (err) {
      return e.json(500, {
        success: false,
        error: 'Falha ao baixar o backup: ' + (err.message || String(err)),
      })
    } finally {
      if (fsys) {
        try {
          fsys.close()
        } catch (_) {}
      }
    }
  },
  $apis.requireAuth(),
)
