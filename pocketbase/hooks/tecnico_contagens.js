// ============================================================================
// PAINEL TÉCNICO — CONTAGENS POR ESCOLA (GET /backend/v1/tecnico/contagens)
// ============================================================================
// Somente leitura. Mesmo padrão de rota/autenticação de r4_carga_contacts.js
// (routerAdd + $apis.requireAuth() + papel admin verificado no handler).
//
// MEDIDA POR ESCOLA (07/12): para cada coleção com campo de relação com
// teams, a varredura lê os registros (findRecordsByFilter, assinatura do
// projeto: colecao, filtro, sort, limit, offset, params) e conta em
// JavaScript — SEM filtro relacional em nenhum ponto: filtro relacional
// ?=/= não casa em leitura neste ambiente, e relacional com !='' lança
// exceção (armadilhas já provadas em rodadas anteriores).
//   Coleção acima de 5000 registros é paginada em blocos de 500 (limit=500
//   com offset avançando; blocos vazios encerram o loop).
// Resposta por coleção: noTimeAtivo / outroTime / semTime. Não medível →
// null, nunca zero. Falha em uma coleção deixa os três campos null e não
// derruba as outras.
//
// 07/12 (tarde) — DERIVAÇÃO DO TIME ATIVO: o bloco anterior calculava
// idTimeAtivo a partir de meusTimes (team_members do usuário) mas NUNCA
// avançava para a varredura de medida quando o time não era encontrado na
// lista times — e, com meusTimes.length === 1, nenhum motivo era gravado
// (só gravava motivo nos casos 0 e 2+). Resultado: timeAtivo null SEM
// motivo e, pior, o loop de medida rodava com idTimeAtivo null → tudo
// virava "outroTime". CORREÇÃO: com exatamente 1 vínculo, timeAtivo é
// { id, nome } direto do registro de team_members (get('name') no próprio
// registro); motivo em texto (com o nº de vínculos) só quando 0 ou 2+.
// A varredura de medida não depende mais da lista `times`: roda SEMPRE
// que haja idTimeAtivo. medidaErro por coleção com a mensagem da falha,
// try/catch próprio por coleção (não derruba as outras).
// extras: contacts → semTelefone (phones vazio/nulo) e comDeleted
// (deleted=true); historico → hoje (data >= 03:00Z do dia corrente e <
// 03:00Z do dia seguinte = meia-noite America/Sao_Paulo) e janelaHoje (as
// duas datas em texto UTC-3).
// times[] devolve só id/nome/criadoEm — a chave "contagens" foi removida
// (a medida por escola agora vive em colecoes[].medida).
//
// 07/12 (noite) — CAMPO DE TIME DECLARADO NO CÓDIGO: o debug da rodada
// anterior provou que o hook lê 419 contatos mas a detecção automática do
// campo (comparação fd.type === 'relation' && fd.collectionId === idTeams)
// falha neste ambiente → medida saía nula. A medição passa a usar a
// constante CAMPO_TIME (nome verificado no schema de contacts); a detecção
// automática segue APENAS como verificação secundária registrada no debug
// (campoTime), nunca como condição de cálculo. O debug de contacts expõe
// agora também: chaves (nomes de campo do 1º registro), direto (quantos
// contatos têm CAMPO_TIME preenchido), campoNoPayload e diagnostico.
// ============================================================================

routerAdd(
  'GET',
  '/backend/v1/tecnico/contagens',
  (e) => {
    // Nome do campo de relação com teams, verificado no schema de contacts (src/lib/pocketbase/schema.json).
    // Declarado AQUI dentro (JSVM: const top-level referenciada em callback não resolve — QA 07/12).
    const CAMPO_TIME = 'team'
    try {
      const info = e.requestInfo()
      const auth = info.auth
      if (!auth || !auth.id) return e.json(401, { erro: 'Sessão ausente' })
      let papel = ''
      try {
        papel = auth.get('role') || ''
      } catch (_) {}
      if (papel !== 'admin' && papel !== 'superadmin') {
        return e.json(403, { erro: 'Somente administrador.' })
      }

      // ---------------------------------------------------------------------
      // timeAtivo — MESMA RÉGUA: vínculo em team_members do usuário
      // autenticado. Exatamente 1 vínculo → { id, nome }. 0 ou 2+ →
      // timeAtivo = { motivo } com o NÚMERO de vínculos; nunca escolhe por
      // conta própria. timeAtivo DEPENDENCIA de toda a medição por escola.
      // ---------------------------------------------------------------------
      let teamMembers = []
      try {
        teamMembers = $app.findRecordsByFilter('team_members', '', '', 500, 0)
      } catch (_) {}
      const comTime = {}
      const meusTimes = []
      for (let i = 0; i < teamMembers.length; i++) {
        comTime[teamMembers[i].getString('user')] = true
        if (teamMembers[i].getString('user') === auth.id) meusTimes.push(teamMembers[i])
      }
      const totalVinculos = meusTimes.length
      let idTimeAtivo = null
      let timeAtivo = null
      let motivoTimeAtivo = ''
      if (totalVinculos === 1) {
        idTimeAtivo = meusTimes[0].getString('team')
        let nomeTime = ''
        try {
          nomeTime = meusTimes[0].getString('name') || ''
        } catch (_) {}
        timeAtivo = { id: idTimeAtivo, nome: nomeTime }
      } else {
        timeAtivo = { motivo: 'timeAtivo não derivado' }
        motivoTimeAtivo =
          totalVinculos === 0
            ? 'timeAtivo null: usuário autenticado não tem vínculo em team_members (0 vínculos).'
            : 'timeAtivo null: usuário tem ' +
              totalVinculos +
              ' vínculos em team_members; não há como escolher.'
        timeAtivo.motivo = motivoTimeAtivo
        console.log('[tecnico_contagens] timeAtivo: ' + motivoTimeAtivo)
      }

      // times: try/catch PRÓPRIO — o erro não é engolido; vai para o log do
      // hook e para "erroTimes" no topo da resposta. (07/12: o trecho antigo
      // declarava `const times = []` e reatribuía dentro do try — TypeError
      // "Assignment to constant variable" engolido pelo catch vazio, o que
      // devolvia times[] sempre vazio.)
      let times = []
      let erroTimes = ''
      try {
        times = $app.findRecordsByFilter('teams', '', '', 200, 0)
      } catch (errTimes) {
        erroTimes = String((errTimes && errTimes.message) || errTimes)
        console.log('[tecnico_contagens] times: ' + erroTimes)
        times = []
      }
      for (let i = 0; i < times.length; i++) {
        if (idTimeAtivo && times[i].id === idTimeAtivo) {
          timeAtivo = {
            id: times[i].id,
            nome: times[i].getString('name') || timeAtivo.nome,
            criadoEm: String(times[i].get('created') || ''),
          }
          break
        }
      }
      // Se times falhou ou não contém o time ativo, timeAtivo preserva o
      // { id, nome } derivado do team_members — nunca é anulado aqui.

      // ---------------------------------------------------------------------
      // Varredura por coleção — o campo de time é a constante CAMPO_TIME
      // ('team', verificado no schema de contacts); a detecção automática da
      // relação com teams segue como verificação secundária no debug.
      // ---------------------------------------------------------------------
      const idTeams = $app.findCollectionByNameOrId('teams').id
      const colecoes = $app.findAllCollections()
      const timesOut = []
      for (let i = 0; i < times.length; i++) {
        timesOut.push({
          id: times[i].id,
          nome: times[i].getString('name') || '',
          criadoEm: String(times[i].get('created') || ''),
        })
      }
      const colecoesOut = []

      // ---------------------------------------------------------------------
      // classificarTime — conta noTimeAtivo/outroTime/semTime de um bloco de
      // registros; get(campo) devolve a id da relação como string. Usada
      // dentro do loop de coleções, sempre inline no callback (JSVM).
      // ---------------------------------------------------------------------
      const classificarTime = (regs, campo) => {
        let noTimeAtivo = 0
        let outroTime = 0
        let semTime = 0
        for (let r = 0; r < regs.length; r++) {
          let valor = ''
          try {
            valor = String(regs[r].get(campo) || '')
          } catch (_) {}
          if (valor === '') {
            semTime++
          } else if (idTimeAtivo && valor === idTimeAtivo) {
            noTimeAtivo++
          } else {
            outroTime++
          }
        }
        return { noTimeAtivo: noTimeAtivo, outroTime: outroTime, semTime: semTime }
      }

      // ---------------------------------------------------------------------
      // varrerColecao — lê TODOS os registros em blocos de 500 (offset), por
      // página; devolve um array com o valor do campo pedido por registro.
      // Falha no 1º bloco lança (quem chamou decide null); bloco seguinte
      // com falha para a varredura e devolve o que já tem (incompleto=true).
      // ---------------------------------------------------------------------
      const varrerColecao = (nome, campo) => {
        const valores = []
        let offset = 0
        let incompleto = false
        while (true) {
          let regs = []
          try {
            regs = $app.findRecordsByFilter(nome, '', '', 500, offset)
          } catch (errL) {
            if (offset === 0) throw errL
            incompleto = true
            break
          }
          if (!regs || regs.length === 0) break
          for (let r = 0; r < regs.length; r++) {
            let v = null
            try {
              v = regs[r].get(campo)
            } catch (_) {}
            valores.push(v)
          }
          if (regs.length < 500) break
          offset = offset + 500
          if (offset > 100000) break // trava de segurança
        }
        return { valores: valores, incompleto: incompleto }
      }

      for (let c = 0; c < colecoes.length; c++) {
        const col = colecoes[c]
        const nomeCol = col.name
        if (!nomeCol || nomeCol.charAt(0) === '_') continue

        // Campo de time (07/12, noite): a CONDIÇÃO de cálculo é a presença do
        // campo CAMPO_TIME no schema da coleção — nunca a detecção da relação.
        // A detecção (fd.type === 'relation' && fd.collectionId === idTeams)
        // é verificação SECUNDÁRIA: quando confirma, alimenta campoTime, que
        // o debug registra; quando falha (como provado com contacts na rodada
        // anterior), a medição continua, com CAMPO_TIME.
        let temCampoTime = false
        let campoTime = null
        let tipoTime = null
        try {
          const fields = col.fields
          for (let f = 0; f < fields.length; f++) {
            const fd = fields[f]
            if (fd && fd.name === CAMPO_TIME) {
              temCampoTime = true
              if (fd.type === 'relation') {
                tipoTime = fd.maxSelect > 1 ? 'lista' : 'simples'
                if (fd.collectionId === idTeams) {
                  campoTime = fd.name
                }
              }
              break
            }
          }
        } catch (_) {
          temCampoTime = false
        }

        // Régua do total: coleção inteira do banco, sem filtro de escola.
        let total = null
        try {
          total = $app.findRecordsByFilter(nomeCol, '', '', 0, 0).length
        } catch (_) {}

        // -------------------------------------------------------------------
        // MEDIDA (07/12, noite): roda SEMPRE que haja time ativo derivado
        // (idTimeAtivo) e a coleção tenha o campo CAMPO_TIME — a detecção
        // automática da relação NÃO é mais condição. Sem time ativo → medida
        // null com o motivo em medidaErro. Falha de UMA coleção →
        // medidaErro próprio, try/catch isolado, as outras seguem.
        // -------------------------------------------------------------------
        let medida = null
        let medidaErro = ''
        if (temCampoTime && idTimeAtivo) {
          medida = { noTimeAtivo: null, outroTime: null, semTime: null }
          try {
            const varredura = varrerColecao(nomeCol, CAMPO_TIME)
            medida = classificarTime(varredura.valores, CAMPO_TIME)
            if (varredura.incompleto) {
              medidaErro =
                'varredura incompleta de ' + nomeCol + ' (falha depois do 1º bloco de 500)'
              console.log('[tecnico_contagens] ' + medidaErro)
            }
          } catch (errT) {
            medidaErro = 'falha ao medir ' + nomeCol + ': ' + String((errT && errT.message) || errT)
            console.log('[tecnico_contagens] ' + medidaErro)
            medida = { noTimeAtivo: null, outroTime: null, semTime: null }
          }
        } else if (temCampoTime && !idTimeAtivo) {
          medidaErro = motivoTimeAtivo || 'sem time ativo para medir'
        }

        // -------------------------------------------------------------------
        // EXTRAS de contacts (régua declarada no nome do campo): phones vazio
        // (lista vazia, string vazia ou nulo) e deleted=true. Varredura
        // própria registro a registro (phones é json — filtro não é confiável
        // neste ambiente); falha não derruba o bloco: fica null.
        // -------------------------------------------------------------------
        let extras = null
        if (nomeCol === 'contacts') {
          extras = { semTelefone: null, comDeleted: null }
          try {
            let semTelefone = 0
            let comDeleted = 0
            let offset = 0
            let medidaOk = true
            while (true) {
              let regs = []
              try {
                regs = $app.findRecordsByFilter('contacts', '', '', 500, offset)
              } catch (errC) {
                if (offset === 0) throw errC
                medidaOk = false
                break
              }
              if (!regs || regs.length === 0) break
              for (let r = 0; r < regs.length; r++) {
                const rec = regs[r]
                // phones: lista vazia, string vazia ou nulo = sem telefone.
                let ph = null
                try {
                  ph = rec.get('phones')
                } catch (_) {}
                if (ph === null || ph === undefined || ph === '') {
                  semTelefone++
                } else {
                  // bytes-slice da Goja responde typeof 'object' — testar
                  // bytes ANTES do branch de objeto (regra da R5D).
                  let texto = null
                  if (typeof ph === 'string') texto = ph
                  else if (
                    ph &&
                    typeof ph === 'object' &&
                    typeof ph.length === 'number' &&
                    ph.length > 0
                  ) {
                    let s = ''
                    let okBytes = true
                    try {
                      for (let b = 0; b < ph.length; b++) {
                        const item = ph[b]
                        if (typeof item !== 'number' || item < 0 || item > 255) {
                          okBytes = false
                          break
                        }
                        s += String.fromCharCode(item)
                      }
                    } catch (_) {
                      okBytes = false
                    }
                    if (okBytes) texto = s
                    else texto = String(ph)
                  } else if (Array.isArray(ph)) {
                    if (ph.length > 0) texto = 'cheio'
                  } else if (typeof ph === 'object') {
                    const chaves = Object.keys(ph)
                    if (chaves.length > 0) texto = 'cheio'
                  } else {
                    texto = String(ph)
                  }
                  const aparado = texto === null ? '' : String(texto).trim()
                  if (
                    aparado === '' ||
                    aparado === '[]' ||
                    aparado === '{}' ||
                    aparado === 'null'
                  ) {
                    semTelefone++
                  }
                }
                // deleted: só true conta.
                let del = null
                try {
                  del = rec.get('deleted')
                } catch (_) {}
                if (del === true || del === 'true') comDeleted++
              }
              if (regs.length < 500) break
              offset = offset + 500
              if (offset > 100000) break
            }
            if (medidaOk) {
              extras.semTelefone = semTelefone
              extras.comDeleted = comDeleted
            }
          } catch (errX) {
            console.log('[tecnico_contagens] extras de contacts: ' + String(errX))
            extras = { semTelefone: null, comDeleted: null }
          }
        }

        // -------------------------------------------------------------------
        // DEBUG (07/12): instrumentação da medição por escola, SOMENTE para
        // contacts. Expõe o campo de time detectado como relação com teams
        // (verificação secundária), quantos registros foram lidos e a amostra
        // dos 3 primeiros valores CRUS — cada um como { tipo, valor }.
        // 07/12 (noite): chaves = nomes de campo do 1º registro (somente
        // nomes, via exportAllData); direto = quantos contatos têm
        // CAMPO_TIME preenchido, pela MESMA varredura de leitura; e
        // campoNoPayload = CAMPO_TIME aparece nas chaves do 1º registro.
        // campoNoPayload && direto === 0 → diagnostico fixo. Nenhum telefone,
        // CPF, e-mail ou nome de pessoa entra aqui. Falha do debug não
        // derruba a coleção: lidos null, amostra vazia.
        // -------------------------------------------------------------------
        let debug = null
        if (nomeCol === 'contacts') {
          debug = {
            campoTime: campoTime,
            lidos: null,
            amostra: [],
            chaves: null,
            direto: null,
            campoNoPayload: null,
            diagnostico: '',
          }
          try {
            // chaves do 1º registro — somente NOMES de campo.
            const primeiro = $app.findRecordsByFilter('contacts', '', '', 1, 0)
            let campoNoPayload = false
            if (primeiro && primeiro.length > 0) {
              const dados = primeiro[0].exportAllData()
              const chaves = Object.keys(dados)
              debug.chaves = chaves
              campoNoPayload = chaves.indexOf(CAMPO_TIME) !== -1
              debug.campoNoPayload = campoNoPayload
            }
            // direto: mesma varredura já usada, sobre CAMPO_TIME.
            const varreduraDebug = varrerColecao(nomeCol, CAMPO_TIME)
            debug.lidos = varreduraDebug.valores.length
            const amostra = []
            let direto = 0
            for (let i = 0; i < varreduraDebug.valores.length; i++) {
              const v = varreduraDebug.valores[i]
              if (i < 3) {
                amostra.push({ tipo: typeof v, valor: String(v) })
              }
              if (v !== null && v !== undefined && String(v) !== '') direto++
            }
            debug.amostra = amostra
            debug.direto = direto
            if (campoNoPayload && direto === 0) {
              debug.diagnostico = 'campo existe no payload e está vazio nos registros'
            }
          } catch (errD) {
            console.log('[tecnico_contagens] debug de contacts: ' + String(errD))
            debug.lidos = null
            debug.amostra = []
          }
        }

        colecoesOut.push({
          nome: nomeCol,
          campoTime: campoTime,
          tipo: tipoTime,
          total: total,
          medida: medida,
          medidaErro: medidaErro,
          extras: extras,
          debug: debug,
        })
      }

      // ---------------------------------------------------------------------
      // historico — hoje = registros com data >= 03:00Z do dia corrente e
      // < 03:00Z do dia seguinte (meia-noite America/Sao_Paulo, UTC-3).
      // Filtro por data simples (autodate "data" — r4_carga_contacts.js:223 já
      // provou que funciona); contagem em JS sobre o resultado.
      // ---------------------------------------------------------------------
      let historico = { hoje: null, janelaHoje: null }
      try {
        const TRES_H = 3 * 60 * 60 * 1000
        const diaLocal = new Date(Date.now() - TRES_H).toISOString().substring(0, 10)
        const diaSeg = new Date(Date.now() + 86400000 - TRES_H).toISOString().substring(0, 10)
        const inicio = diaLocal + ' 03:00:00.000Z'
        const fim = diaSeg + ' 03:00:00.000Z'
        historico.janelaHoje = 'de ' + inicio + ' a ' + fim + ' (00:00 às 00:00 UTC-3)'
        const hoje = $app.findRecordsByFilter(
          'historico',
          'data >= {:ini} && data < {:fim}',
          '',
          0,
          0,
          { ini: inicio, fim: fim },
        ).length
        historico.hoje = hoje
      } catch (errH) {
        console.log('[tecnico_contagens] historico: ' + String(errH))
        historico = { hoje: null, janelaHoje: null }
      }

      // usuariosSemTime — régua preservada: total de users sem vínculo em
      // team_members, varridos em blocos de 500; falha → null.
      let usuariosSemTime = null
      try {
        let offset = 0
        let semTimeUsuarios = 0
        while (true) {
          const regs = $app.findRecordsByFilter('users', '', '', 500, offset)
          if (!regs || regs.length === 0) break
          for (let i = 0; i < regs.length; i++) {
            if (!comTime[regs[i].id]) semTimeUsuarios++
          }
          if (regs.length < 500) break
          offset = offset + 500
          if (offset > 100000) break
        }
        usuariosSemTime = semTimeUsuarios
      } catch (errU) {
        console.log('[tecnico_contagens] usuariosSemTime: ' + String(errU))
        usuariosSemTime = null
      }

      return e.json(200, {
        erroTimes: erroTimes,
        lidoEm: new Date().toISOString(),
        timeAtivo: timeAtivo,
        colecoes: colecoesOut,
        times: timesOut,
        usuariosSemTime: usuariosSemTime,
        historico: historico,
      })
    } catch (errG) {
      return e.json(500, { erro: String((errG && errG.message) || errG) })
    }
  },
  $apis.requireAuth(),
)
