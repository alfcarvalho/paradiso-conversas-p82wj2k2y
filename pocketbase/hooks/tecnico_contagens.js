// Painel técnico — contagens somente leitura (GET /backend/v1/tecnico/contagens)
// Mesmo padrão de rota/autenticação de r4_carga_contacts.js:60 (routerAdd +
// $apis.requireAuth() + papel admin verificado no handler). Nenhuma escrita.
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
      // Ids de um campo de relação (string, lista ou bytes) — só leitura.
      const idsDe = (valor) => {
        if (valor === null || valor === undefined) return []
        if (Array.isArray(valor)) {
          const s = []
          for (let k = 0; k < valor.length; k++) if (valor[k]) s.push(String(valor[k]))
          return s
        }
        if (typeof valor === 'string') return valor ? [valor] : []
        try {
          return valor ? [String(valor)] : []
        } catch (_) {
          return []
        }
      }
      const times = $app.findRecordsByFilter('teams', '', '', 200, 0)
      const teamMembers = $app.findRecordsByFilter('team_members', '', '', 500, 0)
      const usuarios = $app.findRecordsByFilter('users', '', '', 1000, 0)
      const idTeams = $app.findCollectionByNameOrId('teams').id
      const comTime = {}
      const meusTimes = []
      for (let i = 0; i < teamMembers.length; i++) {
        comTime[teamMembers[i].getString('user')] = true
        if (teamMembers[i].getString('user') === auth.id) meusTimes.push(teamMembers[i])
      }
      let timeAtivo = null
      if (meusTimes.length !== 1) {
        timeAtivo = {
          motivo:
            meusTimes.length === 0
              ? 'Usuário autenticado não tem vínculo em team_members.'
              : 'Usuário tem ' +
                meusTimes.length +
                ' vínculos em team_members; não há como escolher.',
        }
      } else {
        const idTime = meusTimes[0].getString('team')
        let nome = ''
        let criadoEm = ''
        for (let i = 0; i < times.length; i++) {
          if (times[i].id === idTime) {
            nome = times[i].getString('name') || ''
            criadoEm = String(times[i].get('created') || '')
            break
          }
        }
        timeAtivo = { id: idTime, nome: nome, criadoEm: criadoEm }
      }
      const colecoes = $app.findAllCollections()
      const timesOut = []
      const idxTime = {}
      for (let i = 0; i < times.length; i++) {
        idxTime[times[i].id] = i
        timesOut.push({
          id: times[i].id,
          nome: times[i].getString('name') || '',
          criadoEm: String(times[i].get('created') || ''),
          contagens: {},
        })
      }
      const colecoesOut = []
      for (let c = 0; c < colecoes.length; c++) {
        const col = colecoes[c]
        const nomeCol = col.name
        if (!nomeCol || nomeCol.charAt(0) === '_') continue
        // Campo de relação com teams, descoberto no schema da própria coleção.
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
        // Total da coleção: falha em UMA não aborta o bloco (total: null).
        let total = null
        try {
          total = $app.findRecordsByFilter(nomeCol, '', '', 0, 0).length
        } catch (_) {}
        if (campoTime) {
          for (let i = 0; i < timesOut.length; i++) timesOut[i].contagens[nomeCol] = null
          // Varredura com contenção em JS: filtro relacional de lista não casa
          // na API de leitura deste ambiente (armadilha conhecida).
          try {
            const regs = $app.findRecordsByFilter(nomeCol, '', '', 0, 0)
            for (let r = 0; r < regs.length; r++) {
              const ids = idsDe(regs[r].get(campoTime))
              for (let k = 0; k < ids.length; k++) {
                const ti = idxTime[ids[k]]
                if (ti !== undefined) {
                  const atual = timesOut[ti].contagens[nomeCol]
                  timesOut[ti].contagens[nomeCol] = (typeof atual === 'number' ? atual : 0) + 1
                }
              }
            }
          } catch (errT) {
            const motivo = String((errT && errT.message) || errT)
            for (let i = 0; i < timesOut.length; i++)
              timesOut[i].contagens[nomeCol] = { erro: motivo }
          }
        }
        colecoesOut.push({ nome: nomeCol, campoTime: campoTime, tipo: tipoTime, total: total })
      }
      let semTime = 0
      for (let i = 0; i < usuarios.length; i++) if (!comTime[usuarios[i].id]) semTime++
      return e.json(200, {
        lidoEm: new Date().toISOString(),
        timeAtivo: timeAtivo,
        colecoes: colecoesOut,
        times: timesOut,
        usuariosSemTime: semTime,
      })
    } catch (errG) {
      return e.json(500, { erro: String((errG && errG.message) || errG) })
    }
  },
  $apis.requireAuth(),
)
