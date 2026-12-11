// ============================================================================
// CRIAÇÃO DE BACKUP PELO ADMIN (roda da tela de Configurações) — V5 (R42)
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
//     "could not convert ... to context.Context"). O caminho que FUNCIONOU
//     em 27/11 (status 204) é a rota nativa POST /api/backups SEM body —
//     ela roda no handler Go e cria o zip com nome automático
//     pb_backup_YYYYMMDDHHMMSS.zip. Zero escrita em dados: a rota nativa só
//     cria o zip em pb_data/backups.
//
//   CORREÇÃO DA R26: os metadados de $app.newBackupsFilesystem().list() são
//   PROPRIEDADE (it.key / it.size / it.modTime) e NÃO métodos.
//
//   CORREÇÃO DA R29 (D40): o hook respondia SUCESSO mesmo quando o
//   POST /api/backups falhava (400 "Failed to create backup." em 11/12, log
//   da R28): pegava o status, ignorava o corpo, seguia para a listagem e
//   devolvia como "criado" o zip de MAIOR TIMESTAMP que sobrou no diretório —
//   um arquivo antigo que o usuário acabara de excluir. A partir daqui:
//     1) o status da rota nativa decide: sem 2xx, a rota responde erro ao
//        cliente com o CORPO da resposta nativa incluído, e não toca na
//        listagem;
//     2) GUARDA anti-arquivo-antigo: antes do POST capturamos os nomes já
//        existentes; só respondemos sucesso se o nome escolhido NÃO estiver
//        nesse conjunto — um zip pré-existente nunca mais volta como
//        "criado";
//     3) o corpo completo da resposta de erro do POST vai para o log do
//        hook, para a causa do 400 ficar registrada.
//
//   NOVO DA R42 (D43): VERIFICAÇÃO DE ARQUIVOS ILEGÍVEIS, SOMENTE LEITURA,
//   rodada ANTES de acionar a compactação (o POST /api/backups). Um resíduo
//   com permissão 000 aborta o zip ("open r12i_*.json: permission denied")
//   e até aqui a tela só dizia "falhou no servidor". Agora:
//     - a verificação percorre a pasta de dados (recursiva, com limites) e
//       testa ABRIR cada arquivo ($os.openInRoot + .open()), a MESMA
//       operação que a compactação nativa faz ao falhar num 000;
//     - se houver ilegível, a criação é RECUSADA ANTES do POST e a resposta
//       409 nomeia os arquivos (campo arquivos_ilegiveis com caminho
//       relativo, tamanho e erro exato) — nada é apagado, movido ou tem
//       permissão alterada: só leitura;
//     - se a própria verificação falhar (ex.: openInRoot indisponível nesta
//       versão), o backup segue o caminho NORMAL e a falha da verificação
//       fica registrada no log do hook — verificação com defeito nunca
//       impede um backup que funcionaria (regra 2.4 da rodada).
//   - A mesma função de verificação existe como rota de depuração
//     GET /backend/v1/backup/verificar em r42_verificar_ilegiveis.js.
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

    // ------------------ R43 (conserto da R42/D43): VERIFICAÇÃO DE ILEGÍVEIS
    // Percorre a pasta de dados SOMENTE LEITURA e testa LER cada arquivo com
    // $os.readFile (openInRoot(...).open() NÃO existe nesta JSVM e marcava
    // tudo como ilegível). Se houver arquivo que não lê, a criação é RECUSADA
    // ANTES do POST /api/backups e a lista de arquivos vai nomeada na resposta.
    // Nada é apagado, movido ou tem permissão alterada aqui. Arquivo acima de
    // 64 MB não é lido (readFile carrega o inteiro): fica só com aviso no log,
    // NUNCA marcado ilegível. Se a verificação em si falhar, o backup segue o
    // caminho normal (2.4) e a falha fica no log do hook.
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
            // entradas de $os.readDir: name() e isDir() são MÉTODOS Go (provado
            // no teste de caminho da R42: it.name devolve a função, não a string)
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
            let tamanho = 0
            try {
              const st = $os.stat(raiz + '/' + rel)
              tamanho = Number(st.size || 0)
            } catch (_) {}
            const LIMITE_LEITURA = 64 * 1024 * 1024
            if (tamanho > LIMITE_LEITURA) {
              console.log(
                'backup/criar: arquivo grande não testado por leitura (' +
                  tamanho +
                  ' bytes): ' +
                  rel,
              )
              continue
            }
            try {
              $os.readFile(raiz + '/' + rel)
            } catch (errF) {
              problemas.push({
                caminho: rel,
                tamanho: tamanho,
                erro: String(errF.message || errF),
              })
            }
          }
        }
        if (vistos > 20000) {
          falha = 'varredura interrompida por limite de 20000 entradas'
        }
      } catch (errG) {
        falha = 'verificação interrompida: ' + (errG.message || String(errG))
      }
      return { problemas: problemas, arquivos: arquivos, falha: falha }
    }

    let verif = null
    try {
      // RAIZ ABSOLUTA: 'pb_data' relativo varre 0 arquivos porque o CWD
      // do processo é a raiz do projeto (provado R42).
      verif = VERIFICAR_ILEGIVEIS(String($os.getwd()) + '/pb_data')
    } catch (errVx) {
      console.log(
        'backup/criar: verificação de ilegíveis não pôde ser executada — o backup segue o caminho normal: ' +
          (errVx.message || String(errVx)),
      )
      verif = { problemas: [], arquivos: [], falha: errVx.message || String(errVx) }
    }
    if (verif && verif.problemas.length > 0) {
      const nomes = []
      for (let i = 0; i < verif.problemas.length; i++) {
        nomes.push(verif.problemas[i].caminho)
      }
      console.log(
        'backup/criar: CRIAÇÃO RECUSADA — ' +
          verif.problemas.length +
          ' arquivo(s) ilegível(is) na pasta de dados: ' +
          nomes.join(', '),
      )
      return e.json(409, {
        success: false,
        error:
          'Backup não criado: ' +
          verif.problemas.length +
          ' arquivo' +
          (verif.problemas.length === 1 ? '' : 's') +
          ' ilegível' +
          (verif.problemas.length === 1 ? '' : 'eis') +
          ' na pasta de dados — ' +
          nomes.join(', ') +
          '. Nenhum backup foi gerado. Resolva o arquivo (permissão/conteúdo) antes de gerar o backup.',
        arquivos_ilegiveis: verif.problemas,
      })
    }
    if (verif && verif.falha) {
      console.log(
        'backup/criar: verificação terminou COM FALHA (backup segue o caminho normal): ' +
          verif.falha,
      )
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

    // ------------------ leitura do diretório de backups -----------
    // Formato CONFIRMADO (R26): entradas com PROPRIEDADES key (string),
    // size (number) e modTime (string). Sem try/catch engolidor: erro real
    // volta como 500 com a mensagem.
    // R29: a leitura acontece DUAS vezes — antes do POST (guarda anti-
    // arquivo-antigo) e depois do POST (escolha do arquivo novo).
    const listarZips = function () {
      const nomes = []
      let fsys = null
      try {
        fsys = $app.newBackupsFilesystem()
        const itens = fsys.list()
        for (let i = 0; i < itens.length; i++) {
          const it = itens[i]
          const nm = String(it.key || '')
          if (nm.indexOf('.zip') < 0) continue
          if (nm.indexOf('pb_backup_') !== 0) continue
          nomes.push({ nome: nm, tamanho: Number(it.size || 0) })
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

    let antes = null
    try {
      antes = listarZips()
    } catch (errL0) {
      return e.json(500, {
        success: false,
        error:
          'Falha ao listar o diretório de backups antes de criar: ' +
          (errL0.message || String(errL0)),
      })
    }
    const existentes = {}
    for (let i = 0; i < antes.length; i++) {
      existentes[antes[i].nome] = true
    }

    // ------------------ CRIA o backup (rota nativa) ----------------
    // POST /api/backups sem body. R29: o status decide. Sem 2xx, respondemos
    // erro ao cliente COM O CORPO da resposta nativa incluído e não tocamos
    // na listagem — nunca mais devolvemos sucesso com arquivo antigo.
    let statusCriacao = 0
    let corpoCriacao = ''
    try {
      const respC = $http.send({
        url: 'https://' + host + '/api/backups',
        method: 'POST',
        headers: { Authorization: serverKey },
      })
      statusCriacao = respC.statusCode
      try {
        corpoCriacao = String(respC.raw || '')
      } catch (_) {}
      if (statusCriacao < 200 || statusCriacao >= 300) {
        console.log(
          'backup/criar: POST /api/backups FALHOU status=' +
            statusCriacao +
            ' corpo=' +
            corpoCriacao,
        )
        return e.json(502, {
          success: false,
          error:
            'A criação do backup falhou no servidor (POST /api/backups retornou status ' +
            statusCriacao +
            '). Nenhum backup novo foi gerado.',
          status_nativo: statusCriacao,
          corpo_nativo: corpoCriacao,
        })
      }
    } catch (errC) {
      console.log(
        'backup/criar: POST /api/backups FALHOU (exceção): ' + (errC.message || String(errC)),
      )
      return e.json(502, {
        success: false,
        error:
          'Falha ao gerar o backup: ' +
          (errC.message || String(errC)) +
          (corpoCriacao ? ' — resposta: ' + corpoCriacao : ''),
      })
    }

    // ------------------ LISTA backups (filesystem nativo) ---------
    let nome = ''
    let tamanhoBytes = 0
    let depois = null
    try {
      depois = listarZips()
    } catch (errL) {
      return e.json(500, {
        success: false,
        error:
          'Backup criado (POST /api/backups status ' +
          statusCriacao +
          '), mas a leitura dos metadados falhou: ' +
          (errL.message || String(errL)),
      })
    }

    // maior timestamp embutido no nome = mais recente (o recém-criado)
    for (let i = 0; i < depois.length; i++) {
      const d = depois[i]
      if (existentes[d.nome]) continue // R29: guarda — pré-existente nunca é "criado"
      if (!nome || d.nome > nome) {
        nome = d.nome
        tamanhoBytes = d.tamanho
      }
    }

    if (!nome) {
      console.log(
        'backup/criar: POST /api/backups status=' +
          statusCriacao +
          ' mas NENHUM arquivo novo no diretório (antes=' +
          antes.length +
          ' zips, depois=' +
          depois.length +
          ' zips)',
      )
      return e.json(502, {
        success: false,
        error:
          'A rota nativa respondeu ' +
          statusCriacao +
          ', mas nenhum arquivo pb_backup_*.zip novo apareceu no diretório. Nenhum backup foi criado.',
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
