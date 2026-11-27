// ============================================================================
// CRIAÇÃO DE BACKUP PELO ADMIN (roda da tela de Configurações) — V3
// ============================================================================
//
// POST /backend/v1/backup/criar
//   - AUTENTICADA e SÓ ADMIN do time (mesma checagem de papel de
//     whatsapp_save_settings.js: role do registro em team_members).
//   - GERA o backup do pb_data via POST /api/backups (rota NATIVA do
//     PocketBase, só superuser) autenticado com o secret PB_SUPERUSER_TOKEN.
//
//   POR QUE NÃO $app.createBackup(e.requestInfo().context, nome):
//     na JSVM do PocketBase desta versão, o parâmetro context do handler JS é
//     um valor "default" do goja e NÃO converte para context.Context (erro
//     provado em produção nas runs 0.0.597 e 0.0.599:
//     "could not convert ... to context.Context"). O caminho que FUNCIONA
//     (provado: status 204 em produção) é a rota nativa POST /api/backups SEM
//     body — ela roda no handler Go e cria o zip com nome automático
//     pb_backup_YYYYMMDDHHMMSS.zip. Zero escrita em dados: a rota nativa só
//     cria o zip em pb_data/backups.
//
//   CORREÇÃO DESTA RODADA (R26): os metadados de
//   $app.newBackupsFilesystem().list() são PROPRIEDADE (it.key / it.size /
//   it.modTime) e NÃO métodos (it.name()/it.Size()). Despejo real em produção
//   27/11 (sonda r26_sonda_lista_temp.js): chaves = ["key","size","modTime",
//   "updated"], it0.name() → "not a function". Era isso que dava 500 depois
//   de criar o zip com sucesso (o try/catch engolia o TypeError e o nome
//   saía vazio). Agora: falha de leitura devolve 500 com o ERRO REAL — sem
//   try/catch engolidor.
//
//   - Nome determinístico gerado NO SERVIDOR; cliente não manda nada.
//   - Download SEM token: o frontend baixa por
//     GET /backend/v1/backup/baixar/{nome} com a SESSÃO de admin
//     (backup_lista_r26.js). A antiga rota HMAC /backup/download/{token}
//     foi neutralizada (404) — nenhum token é mais gerado aqui.
//   - SEM segredos na resposta e SEM logar segredo.
// ============================================================================

routerAdd(
  'POST',
  '/backend/v1/backup/criar',
  (e) => {
    // ------------------ autenticação ------------------------------
    if (!e.auth || !e.auth.id) {
      return e.unauthorizedError('Faça login para gerar backup')
    }

    // ------------------ papel admin no time -----------------------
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
        error: 'Falha ao verificar o papel do usuário: ' + (errV.message || String(errV)),
      })
    }
    if (!isAdmin) return e.forbiddenError('Somente a direção da escola gera backup')

    // ------------------ chave do superusuário ---------------------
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
      return e.json(500, {
        success: false,
        error: 'PB_SUPERUSER_TOKEN indisponível no servidor',
      })
    }

    // ------------------ host do próprio servidor ------------------
    const hh = (e.requestInfo() || {}).headers || {}
    const hostHeader = hh['host'] || hh['x_forwarded_host'] || hh['x-forwarded-host'] || ''
    const host = String(hostHeader || 'crm-de-vendas-comercial-5ac50.shrd02.internal.goskip.dev')

    // ------------------ CRIA o backup (rota nativa) ----------------
    // POST /api/backups sem body — provado 204. 204 = sem corpo de resposta;
    // obtemos o nome do arquivo novo pela LISTAGEM logo abaixo.
    let statusCriacao = 0
    try {
      const respC = $http.send({
        url: 'https://' + host + '/api/backups',
        method: 'POST',
        headers: { Authorization: serverKey },
      })
      statusCriacao = respC.statusCode
    } catch (errC) {
      console.log('backup/criar: POST /api/backups falhou:', errC.message)
      return e.json(500, {
        success: false,
        error: 'Falha ao gerar o backup: ' + (errC.message || String(errC)),
      })
    }

    // ------------------ LISTA backups (filesystem nativo) ---------
    // Formato CONFIRMADO: entradas com PROPRIEDADES key (string), size
    // (number) e modTime (string). Sem try/catch engolidor: erro real volta
    // como 500 com a mensagem.
    let nome = ''
    let tamanhoBytes = 0
    let fsys = null
    try {
      fsys = $app.newBackupsFilesystem()
      const itens = fsys.list()
      for (let i = 0; i < itens.length; i++) {
        const it = itens[i]
        const nm = String(it.key || '')
        if (nm.indexOf('.zip') < 0) continue
        if (nm.indexOf('pb_backup_') !== 0) continue
        // maior timestamp embutido no nome = mais recente (o recém-criado)
        if (!nome || nm > nome) {
          nome = nm
          tamanhoBytes = Number(it.size || 0)
        }
      }
    } catch (errL) {
      return e.json(500, {
        success: false,
        error:
          'Backup criado (POST /api/backups status ' +
          statusCriacao +
          '), mas a leitura dos metadados falhou: ' +
          (errL.message || String(errL)),
      })
    } finally {
      if (fsys) {
        try {
          fsys.close()
        } catch (_) {}
      }
    }

    if (!nome) {
      return e.json(500, {
        success: false,
        error:
          'Backup criado (POST /api/backups status ' +
          statusCriacao +
          '), mas nenhum arquivo pb_backup_*.zip apareceu na listagem do diretório',
      })
    }

    // NÃO logamos segredo — só o fato de ter gerado.
    console.log('backup/criar: ok', nome, tamanhoBytes, 'statusCriacao=' + statusCriacao)

    return e.json(200, {
      success: true,
      arquivo: nome,
      tamanho_bytes: tamanhoBytes,
      // download pela SESSÃO do admin (sem token) — rota de backup_lista_r26.js
      url_download: 'https://' + host + '/backend/v1/backup/baixar/' + encodeURIComponent(nome),
    })
  },
  $apis.requireAuth(),
)
