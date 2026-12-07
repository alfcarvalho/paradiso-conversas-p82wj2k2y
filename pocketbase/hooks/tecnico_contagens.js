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
// extras: contacts → semTelefone (phones vazio/nulo) e comDeleted
// (deleted=true); historico → hoje (data >= 03:00Z do dia corrente e <
// 03:00Z do dia seguinte = meia-noite America/Sao_Paulo) e janelaHoje (as
// duas datas em texto UTC-3).
// times[] devolve só id/nome/criadoEm — a chave "contagens" foi removida
// (a medida por escola agora vive em colecoes[].medida).
// ============================================================================

routerAdd(
  'GET',
  '/backend/v1/tecnico/contagens',
  (e) => {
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
      // timeAtivo — MESMA RÉGUA de antes: vínculo em team_members do usuário
      // autenticado; 0 ou 2+ vínculos = não há como escolher (null).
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
      let idTimeAtivo = null
      let timeAtivo = null
      if (meusTimes.length === 1) {
        idTimeAtivo = meusTimes[0].getString('team')
      }
      // times: try/catch PRÓPRIO — o erro não é engolido; vai para o log do
      // hook e para "erroTimes" no topo da resposta. (07/12: o trecho antigo
      // declarava `const times = []` e reatribuía dentro do try — TypeError
      // "Assignment to constant variable" engolido pelo catch vazio, o que
      // devolvia times[] sempre vazio).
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
            nome: times[i].getString('name') || '',
            criadoEm: String(times[i].get('created') || ''),
          }
          break
        }
      }
      if (meusTimes.length !== 1) {
        timeAtivo = {
          motivo:
            meusTimes.length === 0
              ? 'Usuário autenticado não tem vínculo em team_members.'
              : 'Usuário tem ' +
                meusTimes.length +
                ' vínculos em team_members; não há como escolher.',
        }
      }

      // ---------------------------------------------------------------------
      // Varredura por coleção — campo de time descoberto no próprio schema
      // (relação com teams, resolvida em runtime pelo id da coleção).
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

        // Campo de relação com teams (schema da própria coleção).
        let campoTime = null
        let tipoTime = null
        try {
          const fields = col.fields
          for (let f = 0; f < fields.length; f++) {
            const fd = fields[f]
            if (fd.type === 'relation' && fd.collectionId === idTeams) {
              campoTime = fd.name
              tipoTime = fd.maxSelect > 1 ? 'lista' : 'simples'
              break
            }
          }
        } catch (_) {}

        // Régua do total: coleção inteira do banco, sem filtro de escola.
        let total = null
        try {
          total = $app.findRecordsByFilter(nomeCol, '', '', 0, 0).length
        } catch (_) {}

        let medida = null
        if (campoTime) {
          medida = { noTimeAtivo: null, outroTime: null, semTime: null }
          try {
            const varredura = varrerColecao(nomeCol, campoTime)
            medida = classificarTime(varredura.valores, campoTime)
          } catch (errT) {
            // Falha na coleção: os três ficam null e as outras seguem.
            console.log('[tecnico_contagens] falha medindo ' + nomeCol + ': ' + String(errT))
            medida = { noTimeAtivo: null, outroTime: null, semTime: null }
          }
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

        colecoesOut.push({
          nome: nomeCol,
          campoTime: campoTime,
          tipo: tipoTime,
          total: total,
          medida: medida,
          extras: extras,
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
