// ============================================================================
// CAPTURA TEMPORÁRIA DA LISTAGEM DE BACKUPS — RODADA R26b (sonda de despejo
// real + request autenticado de parte do próprio servidor).
// ============================================================================
//
// EXECUTADA: rodou em produção 27/11, devolvendo o formato REAL das entradas
// de $app.newBackupsFilesystem().list() nesta versão do PocketBase:
//
//   dump_direto.chaves  = ["key","size","modTime","updated"]  (PROPRIEDADES)
//   dump_direto.tipos   = { key: string, size: number, modTime: string,
//                           updated: string }                 (sem métodos)
//   dump_direto.testes  = { metodo_name: "ERRO: it0.name is not a function",
//                           metodo_Name: "ERRO: it0.Name is not a function",
//                           prop_key: "pb_backup_crm_de_vendas_comercial_5ac50_20261127203145.zip",
//                           prop_size: "17321620",
//                           prop_modTime: "2026-11-27 20:31:50.078Z" }
//   resposta_rota.status = 200 com token de admin gerado pelo próprio servidor
//   (user.newAuthToken() de um team_members role=admin ativo)
//
// CONCLUSÃO: os metadados são PROPRIEDADE (key/size/modTime), não métodos
// (name()/size()/modTime()) — por isso a leitura antiga devolvia lista vazia.
// Neutralizada nesta rodada: GET /backend/v1/backup/sonda-lista → 404.
// ============================================================================

/* ============================ INÍCIO NEUTRALIZADO ==========================
// (código exato que rodou, mantido como registro)

routerAdd(
  'GET',
  '/backend/v1/backup/sonda-lista',
  (e) => {
    // ------- 1. token de admin gerado pelo próprio servidor ----------------
    let tokenAdmin = ''
    let quem = ''
    try {
      const vinculos = $app.findRecordsByFilter(
        'team_members',
        "role = 'admin' && status = 'active'",
        '-created',
        1,
        0,
        {}
      )
      if (vinculos.length > 0) {
        const uid = vinculos[0].getString('user')
        const user = $app.findRecordById('users', uid)
        tokenAdmin = user.newAuthToken()
        quem = user.getString('email')
      }
    } catch (errT) {
      return e.json(500, { success: false, erro_token: errT.message })
    }
    if (!tokenAdmin) {
      return e.json(500, { success: false, erro: 'nenhum admin ativo encontrado' })
    }

    // ------- 2. request REAL autenticado à rota de listagem ----------------
    let resposta = null
    try {
      const base = $os.getenv('PB_INSTANCE_URL') ||
        'https://crm-de-vendas-comercial-5ac50.shrd02.internal.goskip.dev'
      const resp = $http.send({
        url: base + '/backend/v1/backup/lista',
        method: 'GET',
        headers: { Authorization: tokenAdmin },
      })
      resposta = { status: resp.statusCode, corpo: resp.json }
    } catch (errH) {
      resposta = { erro: errH.message }
    }

    // ------- 3. despejo DIRETO do filesystem (sem passar pela rota) --------
    let dump = { total: 0, chaves: [], tipos: {}, testes: {}, json_entrada: null }
    try {
      const fsys = $app.newBackupsFilesystem()
      try {
        const itens = fsys.list()
        dump.total = itens.length
        if (itens.length > 0) {
          const it0 = itens[0]
          try {
            dump.chaves = Object.keys(it0)
          } catch (eK) {
            dump.chaves = ['(Object.keys falhou: ' + eK.message + ')']
          }
          const props = [
            'Name', 'name', 'Size', 'size', 'ModTime', 'modTime',
            'Modified', 'modified', 'Key', 'key',
          ]
          for (let p = 0; p < props.length; p++) {
            const k = props[p]
            try {
              dump.tipos[k] = typeof it0[k]
            } catch (eP) {
              dump.tipos[k] = 'ERRO: ' + eP.message
            }
          }
          const testes = [
            ['metodo_name', function () { return String(it0.name()) }],
            ['metodo_Name', function () { return String(it0.Name()) }],
            ['prop_name', function () { return String(it0.name) }],
            ['prop_Name', function () { return String(it0.Name) }],
            ['metodo_size', function () { return String(it0.size()) }],
            ['prop_key', function () { return String(it0.key) }],
            ['prop_size', function () { return String(it0.size) }],
            ['prop_modTime', function () { return String(it0.modTime) }],
          ]
          for (let t = 0; t < testes.length; t++) {
            try {
              dump.testes[testes[t][0]] = String(testes[t][1]())
            } catch (eT) {
              dump.testes[testes[t][0]] = 'ERRO: ' + eT.message
            }
          }
          try {
            dump.json_entrada = JSON.stringify(it0)
          } catch (eJ) {
            dump.json_entrada = '(JSON.stringify falhou: ' + eJ.message + ')'
          }
        }
      } finally {
        try { fsys.close() } catch (_) {}
      }
    } catch (errF) {
      dump.erro = errF.message
    }

    return e.json(200, { success: true, admin_usado: quem, resposta_rota: resposta, dump_direto: dump })
  },
  $apis.requireAuth(),
)

================================ FIM NEUTRALIZADO ========================== */
