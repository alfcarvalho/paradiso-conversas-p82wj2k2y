// ============================================================================
// CRIAÇÃO DE BACKUP PELO ADMIN (roda da tela de Configurações) — V2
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
//     provado em produção nesta run e na 0.0.597:
//     "could not convert ... to context.Context"). O caminho que FUNCIONA
//     (provado: status 204 em produção, log de requests desta run) é a rota
//     nativa POST /api/backups SEM body — ela roda no handler Go e cria o zip
//     com nome automático pb_backup_YYYYMMDDHHMMSS.zip. A listagem GET
//     /api/backups devolve o arquivo novo com nome/tamanho. Zero escrita em
//     dados: a rota nativa só cria o zip em pb_data/backups.
//
//   - Nome determinístico gerado NO SERVIDOR; cliente não manda nada.
//   - (DESATIVADO nesta rodada) Token HMAC de 24h na rota de download: esse
//     mecanismo quebrava a cada re-deploy (segredo não persiste) — 403 "Token
//     inválido". A rota de download nova é /backend/v1/backup/baixar/{nome}
//     (backup_lista_r26.js), que exige sessão de admin e não usa token. O
//     url_download devolvido abaixo segue o formato antigo por compatibilidade,
//     mas o frontend ignora e baixa pela lista.
//   - SEM segredos na resposta e SEM logar segredo.
// ============================================================================

routerAdd(
  'POST',
  '/backend/v1/backup/criar',
  (e) => {
    try {
      // ------------------ autenticação ------------------------------
      if (!e.auth || !e.auth.id) {
        return e.unauthorizedError('Faça login para gerar backup')
      }

      // ------------------ papel admin no time -----------------------
      let papel = ''
      try {
        const vinculos = $app.findRecordsByFilter(
          'team_members',
          'user = {:u}',
          '-created',
          50,
          0,
          { u: e.auth.id },
        )
        for (let i = 0; i < vinculos.length; i++) {
          if (vinculos[i].getString('role') === 'admin') {
            papel = 'admin'
            break
          }
        }
      } catch (_) {}
      if (papel !== 'admin') {
        return e.forbiddenError('Somente a direção da escola gera backup')
      }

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
      // POST /api/backups sem body — provado 204 nesta run. 204 = sem corpo
      // de resposta; obtemos o nome do arquivo novo pela LISTAGEM depois.
      try {
        $http.send({
          url: 'https://' + host + '/api/backups',
          method: 'POST',
          headers: { Authorization: serverKey },
        })
      } catch (errC) {
        console.log('backup/criar: POST /api/backups falhou:', errC.message)
        return e.json(500, {
          success: false,
          error: 'Falha ao gerar o backup: ' + errC.message,
        })
      }

      // ------------------ LISTA backups (filesystem nativo) ---------
      // $app.newBackupsFilesystem().list() devolve []fsys.File com Name() e
      // Size() como MÉTODOS em goja. Escolhemos o arquivo .zip com o MAIOR
      // timestamp embutido no nome — o que o POST acabou de criar.
      let nome = ''
      let tamanhoBytes = 0
      try {
        const fsys = $app.newBackupsFilesystem()
        const itens = fsys.list()
        try {
          fsys.close()
        } catch (_) {}
        for (let i = 0; i < itens.length; i++) {
          const it = itens[i]
          let nm = ''
          let sz = 0
          try {
            nm = String(it.name() || '')
          } catch (_) {
            try {
              nm = String(it.Name() || '')
            } catch (_) {}
          }
          if (!nm || nm.indexOf('.zip') < 0) continue
          try {
            sz = Number(it.size() || 0)
          } catch (_) {
            try {
              sz = Number(it.Size() || 0)
            } catch (_) {}
          }
          // maior timestamp embutido no nome = mais recente (o recém-criado)
          if (!nome || nm > nome) {
            nome = nm
            tamanhoBytes = sz
          }
        }
      } catch (errL) {
        console.log('backup/criar: listagem via filesystem falhou:', errL.message)
      }

      if (!nome) {
        return e.json(500, {
          success: false,
          error: 'Backup não encontrado após a criação',
        })
      }

      // ------------------ token de download (24h) --------------------
      // MESMA ASSINATURA do backup_download_r25.js, com o nome do arquivo
      // embutido: {exp}.{hmac(exp+nome, chave=PB_SUPERUSER_TOKEN)}.{nome}
      const exp = Math.floor(Date.now() / 1000) + 24 * 3600
      const expStr = String(exp)
      const assinatura = $security.hs256(expStr + '.' + nome, serverKey)
      const token = expStr + '.' + assinatura + '.' + nome
      const urlDownload = 'https://' + host + '/backend/v1/backup/download/' + token

      // NÃO logamos token/segredo — só o fato de ter gerado.
      console.log('backup/criar: ok', nome, tamanhoBytes)

      return e.json(200, {
        success: true,
        arquivo: nome,
        tamanho_bytes: tamanhoBytes,
        expira_em: expStr,
        url_download: urlDownload,
      })
    } catch (err) {
      console.log('backup/criar erro:', err.message)
      return e.json(500, { success: false, error: 'Erro ao gerar backup' })
    }
  },
  $apis.requireAuth(),
)
