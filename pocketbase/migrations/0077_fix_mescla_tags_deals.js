/// <reference path="../pb_data/types.d.ts" />

// 0077 — Correção da mesclagem de tags: deals que ainda apontam para as tags
// antigas (ocultas pela 0076) passam a apontar para as novas.
//
// POR QUE EXISTE: a 0076 leu deals.tags com getStringSlice (leitor de campo
// JSON), mas deals.tags é um campo RELATION — o valor voltava sempre vazio e
// nenhum deal foi migrado. Com o id antigo ainda no deal, o inbox mostrava
// "Família da escola" (e o plural) como tag manual ao lado da nova.
//
// O QUE FAZ (por time, IDEMPOTENTE — no-op em banco vazio):
// 1. Garante as tags-alvo ("Família Matriculada", "Bolsista", "Família
//    Fundadora") — cria quando não há (ex.: banco que não passou pela 0076).
// 2. Oculta (sem apagar) QUALQUER tag com nome de mesclada que não seja a
//    própria alvo — cobre o caso de uma antiga ter sido recriada pelo
//    write-back/importação (ex. "Famílias Matriculadas" plural, criada pela
//    0074 como automática): recriada recebe o marcador de oculta e zerada.
// 3. Reescreve deals.tags trocando ids de tags ocultas pelo id da alvo (união,
//    sem duplicar); relação lida via get('tags') que devolve array de ids.
// NÃO toca em crons, agente, conversas ou automações.

migrate(
  (app) => {
    const MESCLAS = [
      ['famílias matriculadas', 'Família Matriculada', '#22C55E'],
      ['família da escola', 'Família Matriculada', '#22C55E'],
      ['pais matriculados', 'Família Matriculada', '#22C55E'],
      ['bolsistas', 'Bolsista', '#14B8A6'],
      ['família fundadora a', 'Família Fundadora', '#8B5CF6'],
      ['família fundadora b', 'Família Fundadora', '#8B5CF6'],
      ['família fundadora c', 'Família Fundadora', '#8B5CF6'],
    ]

    const times = app.findRecordsByFilter('teams', '', '', 500, 0)
    for (const t of times) {
      const teamId = t.id
      const tags = app.findRecordsByFilter('tags', 'team = {:t}', '', 500, 0, { t: teamId })
      if (tags.length === 0) continue

      const porNome = {}
      for (const tag of tags) porNome[(tag.getString('name') || '').toLowerCase()] = tag

      // 1. garante as tags-alvo (cria quando não há)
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
          rec.set('created_by_name', 'Mesclagem 0077')
          rec.set('updated_by_name', 'Mesclagem 0077')
          rec.set('clients_count', 0)
          app.save(rec)
          porNome[nomeAlvo.toLowerCase()] = rec
        }
        alvo[nomeAlvo] = rec
      }

      // ids das alvo (para comparar com os que chegam no deal)
      const idsAlvo = {}
      for (const nomeAlvo in alvo) idsAlvo[alvo[nomeAlvo].id] = true

      // 2. re-oculta antigas recriadas (marca oculta e zera contagem) — exceto
      // quando o próprio registro é a alvo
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
        }
      }

      // 3. deals: troca ids ocultos pelo da alvo (leitura RELATION correta)
      let deals = []
      let totalDeals = 0
      try {
        totalDeals = app.countRecords('deals', 'team = {:t}', { t: teamId })
      } catch (_) {}
      if (totalDeals > 0) {
        deals = app.findRecordsByFilter('deals', 'team = {:t}', '', totalDeals, 0, { t: teamId })
      }

      const contagem = {}
      let dealsAlterados = 0
      for (const deal of deals) {
        let atuais = []
        try {
          const raw = deal.get('tags')
          atuais = Array.isArray(raw) ? raw : []
        } catch (_) {
          atuais = []
        }
        if (atuais.length === 0) continue

        // mapa id → nome em minúsculas (cada laço, para cobrir tags novas)
        const nomePorId = {}
        for (const nomeLower in porNome) nomePorId[porNome[nomeLower].id] = nomeLower

        const novos = []
        let mudou = false
        for (const idTag of atuais) {
          let id = idTag
          const nome = nomePorId[idTag] || ''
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

      // contagem das alvo refletida
      for (const nomeAlvo in alvo) {
        const rec = alvo[nomeAlvo]
        if (rec.getInt('clients_count') !== (contagem[rec.id] || 0)) {
          rec.set('clients_count', contagem[rec.id] || 0)
          app.save(rec)
        }
      }

      console.log(
        '0077 team ' + teamId + ': ' + dealsAlterados + ' deals migrados das tags ocultas',
      )
    }

    console.log('0077 ok')
  },
  (app) => {
    // Reversível só na estrutura: nada a fazer — a mesclagem de deals não tem
    // caminho de volta seguro (a 0076 já documentou isso).
    try {
      app.findCollectionByNameOrId('teams')
    } catch (_) {}
  },
)
