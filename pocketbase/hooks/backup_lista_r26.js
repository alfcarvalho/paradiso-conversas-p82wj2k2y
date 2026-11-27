// ============================================================================
// LISTAR E BAIXAR BACKUPS EXISTENTES (só admin do time) — V3, sem HMAC
// ============================================================================
//
// SUBSTITUI backup_download_r25.js (neutralizado nesta mesma rodada). Nada de
// token assinado: o download passa a exigir SESSÃO VÁLIDA de ADMIN do time
// (mesma checagem de papel de backup_criar_r25.js / whatsapp_save_settings.js).
//
//   GET /backend/v1/backup/lista
//     → { success, backups: [{ arquivo, tamanho_bytes, modificado }] }
//       (lista REAL do diretório de backups do servidor — os mesmos itens de
//       GET /api/backups)
//
//   GET /backend/v1/backup/baixar/{nome}
//     → stream do zip (attachment). O nome tem de bater EXATAMENTE com um
//       backup listado pelo servidor (mesma lista de /api/backups) — não é
//       possível pedir nome arbitrário nem usar path traversal, porque a rota
//       não usa o nome para compor caminho: ela PROCURA o nome na listagem e
//       só serve o que existir lá.
//
// SOMENTE LEITURA: nenhuma escrita em registro, nenhum zip apagado, nada
// criado. A listagem usa o filesystem de backups do próprio PocketBase
// ($app.newBackupsFilesystem().list()), o mesmo da rota nativa /api/backups.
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
    } catch (_) {}
    if (!isAdmin) return e.forbiddenError('Somente a direção da escola vê os backups')

    // ------- listagem real do diretório de backups ------------------------
    // DIAGNÓSTICO (temporário, Parte 1): despeja o formato real de UMA
    // entrada do diretório, para confirmar se os metadados são MÉTODO
    // (it.name()) ou PROPRIEDADE (it.Name) na JSVM desta versão.
    let dump = { total_entradas: 0, primeira_entrada: null, chaves: [], tipos: {}, testes: {} }
    let saida = []
    try {
      const fsys = $app.newBackupsFilesystem()
      try {
        const itens = fsys.list()
        dump.total_entradas = itens.length
        if (itens.length > 0) {
          const it0 = itens[0]
          try {
            dump.chaves = Object.keys(it0)
          } catch (eK) {
            dump.chaves = ['(Object.keys falhou: ' + eK.message + ')']
          }
          const props = [
            'Name',
            'name',
            'Size',
            'size',
            'ModTime',
            'modTime',
            'Modified',
            'modified',
          ]
          for (let p = 0; p < props.length; p++) {
            const k = props[p]
            try {
              const v = it0[k]
              dump.tipos[k] = typeof v
            } catch (eP) {
              dump.tipos[k] = 'ERRO: ' + eP.message
            }
          }
          // tenta as duas formas e registra o que acontece
          const testes = [
            [
              'metodo_lower',
              function () {
                return String(it0.name())
              },
            ],
            [
              'metodo_upper',
              function () {
                return String(it0.Name())
              },
            ],
            [
              'prop_lower',
              function () {
                return String(it0.name)
              },
            ],
            [
              'prop_upper',
              function () {
                return String(it0.Name)
              },
            ],
          ]
          for (let t = 0; t < testes.length; t++) {
            try {
              dump.testes[testes[t][0]] = String(testes[t][1]())
            } catch (eT) {
              dump.testes[testes[t][0]] = 'ERRO: ' + eT.message
            }
          }
          try {
            dump.primeira_entrada = JSON.stringify(it0)
          } catch (eJ) {
            dump.primeira_entrada = '(JSON.stringify falhou: ' + eJ.message + ')'
          }
        }
        for (let i = 0; i < itens.length; i++) {
          const it = itens[i]
          let nm = ''
          let sz = 0
          let mod = ''
          try {
            nm = String(it.name() || '')
          } catch (_) {
            try {
              nm = String(it.Name() || '')
            } catch (_) {}
          }
          if (!nm || nm.indexOf('.zip') < 0) continue
          // só o formato nativo do PocketBase — nada de arquivo solto no dir
          if (nm.indexOf('pb_backup_') !== 0) continue
          try {
            sz = Number(it.size() || 0)
          } catch (_) {
            try {
              sz = Number(it.Size() || 0)
            } catch (_) {}
          }
          try {
            mod = String(it.modTime() || '')
          } catch (_) {
            try {
              mod = String(it.ModTime() || '')
            } catch (_) {}
          }
          saida.push({ arquivo: nm, tamanho_bytes: sz, modificado: mod })
        }
      } finally {
        try {
          fsys.close()
        } catch (_) {}
      }
      // mais recente primeiro (timestamp embutido no nome)
      saida.sort((a, b) => (a.arquivo < b.arquivo ? 1 : a.arquivo > b.arquivo ? -1 : 0))
    } catch (err) {
      console.log('backup/lista erro:', err.message)
      return e.json(500, { success: false, error: 'Falha ao listar os backups', dump: dump })
    }
    // DIAGNÓSTICO: devolve o despejo junto com a lista (remover depois)
    return e.json(200, { success: true, backups: saida, diagnostico: dump })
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
    } catch (_) {}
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
    try {
      const fsysV = $app.newBackupsFilesystem()
      try {
        const itens = fsysV.list()
        for (let i = 0; i < itens.length; i++) {
          const it = itens[i]
          let nm = ''
          try {
            nm = String(it.name() || '')
          } catch (_) {
            try {
              nm = String(it.Name() || '')
            } catch (_) {}
          }
          if (nm === nome) {
            existe = true
            try {
              tamanho = Number(it.size() || 0)
            } catch (_) {
              try {
                tamanho = Number(it.Size() || 0)
              } catch (_) {}
            }
            break
          }
        }
      } finally {
        try {
          fsysV.close()
        } catch (_) {}
      }
    } catch (errL) {
      console.log('backup/baixar: listagem de validação falhou:', errL.message)
      return e.json(500, { success: false, error: 'Falha ao validar o backup' })
    }
    if (!existe) return e.notFoundError('Backup não encontrado no servidor')

    // ------- serve o zip ---------------------------------------------------
    try {
      const fsys = $app.newBackupsFilesystem()
      try {
        if (!fsys.exists(nome)) {
          return e.notFoundError('Backup não encontrado no servidor')
        }
        if (tamanho > 0) e.response.header().set('Content-Length', String(tamanho))
        e.response.header().set('Content-Disposition', 'attachment; filename="' + nome + '"')
        fsys.serve(e.response, e.request, nome, nome)
        return null
      } finally {
        try {
          fsys.close()
        } catch (_) {}
      }
    } catch (err) {
      console.log('backup/baixar erro:', err.message)
      return e.json(500, { success: false, error: 'Falha ao baixar o backup' })
    }
  },
  $apis.requireAuth(),
)
