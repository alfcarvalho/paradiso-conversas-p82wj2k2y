/// <reference path="../pb_data/types.d.ts" />

// 0076 — Mesclagem de tags da escola + campo de regras ativas.
//
// O QUE FAZ
// ---------
// 1. Mescla (sem apagar registros): as tags antigas ficam no time, mas marcadas
//    como ocultas e zeradas — os deals passam a apontar só para a tag nova:
//      "Famílias Matriculadas" | "Família da escola" | "pais matriculados" → "Família Matriculada"
//      "bolsistas" → "Bolsista"
//      "família fundadora a|b|c" → "Família Fundadora"
//    A tag RD "leads" é arquivada (oculta, legado) — sem mesclar.
// 2. Cria o campo teams.tags_regras (json) — persiste o toggle ligado/desligado
//    de cada regra automática na tela "Regras de tags".
//
// IDEMPOTENTE: no-op em banco vazio; consultas antes de criar/salvar; deals só
// são salvos quando a lista de ids muda. NÃO toca em crons, agente ou conversas.

migrate(
  (app) => {
    // --- campo teams.tags_regras -------------------------------------------------
    let timesCol = app.findCollectionByNameOrId('teams')
    let campoCriado = false
    try {
      timesCol.fields.getByName('tags_regras')
    } catch (_) {
      timesCol.fields.add(new JSONField({ name: 'tags_regras', maxSize: 2000000 }))
      app.save(timesCol)
      campoCriado = true
    }

    // --- mesclagem por time ------------------------------------------------------
    const MESCLAS = [
      ['famílias matriculadas', 'Família Matriculada', '#22C55E'],
      ['família da escola', 'Família Matriculada', '#22C55E'],
      ['pais matriculados', 'Família Matriculada', '#22C55E'],
      ['bolsistas', 'Bolsista', '#14B8A6'],
      ['família fundadora a', 'Família Fundadora', '#8B5CF6'],
      ['família fundadora b', 'Família Fundadora', '#8B5CF6'],
      ['família fundadora c', 'Família Fundadora', '#8B5CF6'],
    ]
    const LEGADO = ['leads']

    const times = app.findRecordsByFilter('teams', '', '', 500, 0)
    for (const t of times) {
      const teamId = t.id
      const tags = app.findRecordsByFilter('tags', 'team = {:t}', '', 500, 0, { t: teamId })
      if (tags.length === 0) continue

      // tag por nome em minúsculas
      const porNome = {}
      for (const tag of tags) porNome[(tag.getString('name') || '').toLowerCase()] = tag

      // garante a existência das tags-alvo (cria quando não há)
      const alvo = {}
      for (const m of MESCLAS) {
        const nomeAlvo = m[1]
        if (alvo[nomeAlvo]) continue
        let rec = porNome[nomeAlvo.toLowerCase()]
        if (!rec) {
          rec = new Record(app.findCollectionByNameOrId('tags'))
          rec.set('team', teamId)
          rec.set('name', nomeAlvo)
          rec.set('color', m[2])
          rec.set('created_by_name', 'Mesclagem 0076')
          rec.set('updated_by_name', 'Mesclagem 0076')
          rec.set('clients_count', 0)
          app.save(rec)
          porNome[nomeAlvo.toLowerCase()] = rec
        }
        alvo[nomeAlvo] = rec
      }

      // deals do time: troca as antigas pelas novas (união, sem duplicar)
      let deals = []
      let totalDeals = 0
      try {
        totalDeals = app.countRecords('deals', 'team = {:t}', { t: teamId })
      } catch (_) {}
      if (totalDeals > 0) {
        try {
          deals = app.findRecordsByFilter('deals', 'team = {:t} && tags != ""', '', totalDeals, 0, {
            t: teamId,
          })
        } catch (_) {
          deals = app.findRecordsByFilter('deals', 'team = {:t}', '', totalDeals, 0, { t: teamId })
        }
      }

      const contagem = {}
      let dealsAlterados = 0
      for (const deal of deals) {
        const atuais = deal.getStringSlice('tags')
        if (!atuais || atuais.length === 0) continue
        const novos = []
        let mudou = false
        for (const idTag of atuais) {
          let id = idTag
          let nome = ''
          for (const nomeLower in porNome) {
            if (porNome[nomeLower].id === idTag) {
              nome = nomeLower
              break
            }
          }
          for (const m of MESCLAS) {
            if (nome && nome === m[0]) {
              const novoId = alvo[m[1]].id
              if (novoId !== idTag) mudou = true
              id = novoId
              break
            }
          }
          if (novos.indexOf(id) === -1) novos.push(id)
        }
        for (const id of novos) contagem[id] = (contagem[id] || 0) + 1
        if (mudou) {
          deal.set('tags', novos)
          app.save(deal)
          dealsAlterados++
        }
      }

      // contagem das tags-alvo refletida
      for (const nomeAlvo in alvo) {
        const rec = alvo[nomeAlvo]
        if (rec.getInt('clients_count') !== (contagem[rec.id] || 0)) {
          rec.set('clients_count', contagem[rec.id] || 0)
          app.save(rec)
        }
      }

      // oculta as antigas (mantém o registro e o histórico de criação)
      let ocultadas = 0
      for (const m of MESCLAS) {
        const velha = porNome[m[0]]
        if (!velha || velha.id === alvo[m[1]].id) continue
        const marcador = 'Oculta — mesclada em "' + m[1] + '" (migration 0076)'
        if (
          (velha.getString('description') || '') !== marcador ||
          velha.getInt('clients_count') !== 0
        ) {
          velha.set('description', marcador)
          velha.set('clients_count', 0)
          app.save(velha)
          ocultadas++
        }
      }
      for (const nome of LEGADO) {
        const velha = porNome[nome]
        if (!velha) continue
        const marcador = 'Oculta — legado RD Station, não usar (migration 0076)'
        if ((velha.getString('description') || '') !== marcador) {
          velha.set('description', marcador)
          app.save(velha)
          ocultadas++
        }
      }

      console.log(
        '0076 team ' + teamId + ': ' + dealsAlterados + ' deals, ' + ocultadas + ' tags ocultadas',
      )
    }

    console.log('0076 ok (campo tags_regras criado: ' + campoCriado + ')')
  },
  (app) => {
    // Reversível só na estrutura: o campo json é removido; tags mescladas e
    // deals permanecem (não há como desfazer a mescla com segurança).
    try {
      const col = app.findCollectionByNameOrId('teams')
      try {
        col.fields.getByName('tags_regras')
        col.fields.removeByName('tags_regras')
        app.save(col)
      } catch (_) {}
    } catch (_) {}
  },
)
