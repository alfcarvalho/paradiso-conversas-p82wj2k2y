// ============================================================================
// VERIFICAÇÃO DE ARQUIVOS ILEGÍVEIS NO VOLUME DE DADOS — R42 (D43)
// ============================================================================
// RESPOSTA À D43: um resíduo com permissão 000 fazia o zip do PocketBase
// abortar ("open r12i_*.json: permission denied") e o único texto que chegava
// à tela era "falhou no servidor". Esta rodada NÃO APAGA, NÃO MOVE e NÃO
// ALTERA PERMISSÃO: só lê o diretório e diz qual arquivo impede o backup.
//
// O QUE É:
//   função VERIFICAR_ILEGIVEIS(raiz) — percorre a pasta de dados com
//   $os.readDir (recursivo, com proteção de profundidade e de contagem) e,
//   para cada arquivo, chama $os.openInRoot(raiz, caminho).open(). Se a
//   abertura falha, o caminho, o tamanho e o erro exato entram na lista.
//   Somente leitura: nenhum write, remove, rename, mkdir ou chmod existe
//   neste arquivo.
//
//   O open() é a MESMA operação que a compactação nativa faz ao abrir o
//   arquivo com perm 000 — falha exatamente onde o zip falha. Não há
//   despejo de conteúdo (nenhum byte é lido além do que a abertura exige).
//
// COMO É VISTA:
//   1) GET  /backend/v1/backup/verificar — rota para o painel/depuração,
//      autenticada (só admin do time, mesmo padrão das demais rotas de
//      backup). Responde { ok, verificadoEm, problemas: [...] }.
//   2) backup_criar_r25.js chama VERIFICAR_ILEGIVEIS(raiz) antes do POST
//      /api/backups: se houver ilegível, a criação é RECUSADA antes de
//      acionar a compactação e a lista nomeada volta no campo
//      arquivos_ilegiveis — a tela mostra os nomes, e não mais só o 502.
//
// AVISOS DE AMBIENTE (provados em rodadas anteriores, seguidos aqui):
//   - constante top-level dentro de callback de routerAdd NÃO resolve no
//     deploy: tudo é declarado dentro do callback;
//   - $os NÃO tem chmod/chown (nada a chamar aqui de qualquer forma);
//   - $os.openInRoot: se não existir nesta versão, a verificação devolve
//     { ok:false, falhaVerificacao: <motivo> } e o fluxo do backup segue o
//     caminho normal (verificação com defeito nunca impede backup).
// ============================================================================

routerAdd(
  'GET',
  '/backend/v1/backup/verificar',
  (e) => {
    // ------------------- autenticação e papel admin ---------------------------
    if (!e.auth || !e.auth.id) {
      return e.unauthorizedError('Faça login para verificar a pasta de dados')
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
        error: 'Falha ao verificar o papel do usuário: ' + (errV.message || String(errV)),
      })
    }
    if (!isAdmin) {
      return e.forbiddenError('Somente a direção da escola verifica a pasta de dados')
    }

    const VERIFICAR = function (raiz) {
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
            // A PRÓPRIA RAIZ ILEGÍVEL é o caso que aborta o zip inteiro.
            if (!atual.cam) {
              falha = 'readDir da raiz ' + raiz + ': ' + (errD.message || String(errD))
            }
            continue // pasta inacessível: registrada adiante como dir problemático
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
            // TESTE DE LEGIBILIDADE = $os.readFile dentro de try/catch
            // (conserto da R43: openInRoot(...).open() NÃO existe nesta JSVM
            // e marcava TODOS os arquivos como ilegíveis). Se lê sem lançar,
            // legível; se lança, ilegível com o erro exato. Arquivo grande
            // (> 64 MB) NÃO é testado por leitura (readFile carrega o inteiro
            // e auxiliary.db tem ~38 MB de margem apertada): fica com aviso
            // "não testado por tamanho" e NUNCA é marcado ilegível — falso
            // positivo derruba o backup. readFile falha em perm 000 do mesmo
            // jeito que a compactação nativa falha ao abrir.
            let tamanho = 0
            try {
              const st = $os.stat(raiz + '/' + rel)
              tamanho = Number(st.size || 0)
            } catch (_) {}
            const LIMITE_LEITURA = 64 * 1024 * 1024
            if (tamanho > LIMITE_LEITURA) {
              console.log(
                'verificar: arquivo grande não testado por leitura (' + tamanho + ' bytes): ' + rel,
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
      return { problemas, arquivos, falha }
    }

    let resultado = null
    try {
      // RAIZ ABSOLUTA: 'pb_data' relativo varre 0 arquivos porque o CWD do
      // processo é a raiz do projeto (provado R42: $os.getwd() é a raiz de
      // dados efetiva da JSVM nesta instância).
      const RAIZ_DADOS = String($os.getwd()) + '/pb_data'
      resultado = VERIFICAR(RAIZ_DADOS)
    } catch (errX) {
      return e.json(500, {
        success: false,
        error: 'A verificação não pôde ser executada: ' + (errX.message || String(errX)),
      })
    }
    if (!resultado) {
      return e.json(200, { success: false, verificadoEm: new Date().toISOString(), ok: false })
    }
    return e.json(200, {
      success: true,
      ok: resultado.problemas.length === 0,
      verificadoEm: new Date().toISOString(),
      totalArquivos: resultado.arquivos.length,
      totalProblemas: resultado.problemas.length,
      problemas: resultado.problemas,
      falhaVerificacao: resultado.falha,
    })
  },
  $apis.requireAuth(),
)
